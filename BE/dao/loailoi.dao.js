// DAO loại lỗi: nơi DUY NHẤT chứa SQL cho bảng LoaiLoi (và phần dọn dữ liệu liên quan khi đổi mục đích).
const pool = require('../db');
const { buildOrderBy } = require('../utils/sort');

// whitelist cột được phép sort (chặn SQL injection qua ?sort_by=)
const LOAILOI_SORT_COLUMNS = {
  ma_vat_tu: 'v.ma_vat_tu',
  ten_vat_tu: 'v.ten_vat_tu',
  ten_loi: 'll.ten_loi',
  muc_dich: 'll.muc_dich',
  la_loi_dac_biet: 'll.la_loi_dac_biet',
};

const LOAILOI_SELECT = `
  SELECT ll.*, v.ten_vat_tu
  FROM LoaiLoi ll
  JOIN VatTu v ON v.ma_vat_tu = ll.ma_vat_tu
`;

// Danh sách phân trang, lọc theo ma_vat_tu / thu_kho. sort = { sort_by, sort_dir }
// Lọc thu_kho nằm trên bảng VatTu -> câu COUNT cũng PHẢI JOIN VatTu (khớp với SELECT chính).
async function findPage({ ma_vat_tu, thu_kho, sort, limit, offset }) {
  const params = [];
  const conditions = [];
  if (ma_vat_tu) {
    params.push(ma_vat_tu);
    conditions.push(`ll.ma_vat_tu = $${params.length}`);
  }
  if (thu_kho) {
    params.push(thu_kho);
    conditions.push(`v.thu_kho = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countResult = await pool.query(
    `SELECT COUNT(*) FROM LoaiLoi ll JOIN VatTu v ON v.ma_vat_tu = ll.ma_vat_tu ${where}`,
    params
  );
  const total = Number(countResult.rows[0].count);

  const orderBy = buildOrderBy(sort, LOAILOI_SORT_COLUMNS, 'ORDER BY v.ma_vat_tu, ll.ten_loi');
  const dataResult = await pool.query(
    `${LOAILOI_SELECT} ${where} ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { rows: dataResult.rows, total };
}

async function findAll() {
  const result = await pool.query(`${LOAILOI_SELECT} ORDER BY v.ma_vat_tu, ll.ten_loi`);
  return result.rows;
}

// Loại lỗi dùng để gán nhãn của nhiều vật tư cùng lúc (cho phần AI gợi ý lỗi chuẩn)
async function findGanNhanByVatTu(dsMaVatTu) {
  const result = await pool.query(
    `SELECT id, ma_vat_tu, ten_loi FROM LoaiLoi
     WHERE ma_vat_tu = ANY($1::text[]) AND muc_dich <> 'tach_hu_bo'`,
    [dsMaVatTu]
  );
  return result.rows;
}

async function findById(id) {
  const result = await pool.query(`${LOAILOI_SELECT} WHERE ll.id = $1`, [id]);
  return result.rows[0];
}

// Xem trước hệ quả nếu đổi mục đích loại lỗi này (số dòng chi tiết sẽ bị xóa / số nhãn sẽ bị gỡ)
async function countTacDong(id) {
  const [ct, nhan] = await Promise.all([
    pool.query(
      'SELECT COUNT(*)::int AS n, COALESCE(SUM(so_luong), 0) AS tong FROM BaoCao_LoiChiTiet WHERE loai_loi_id = $1',
      [id]
    ),
    pool.query('SELECT COUNT(*)::int AS n FROM BaoCao WHERE loi_chuan_id = $1', [id]),
  ]);
  return {
    so_bao_cao_chi_tiet: ct.rows[0].n,
    tong_so_luong_chi_tiet: Number(ct.rows[0].tong),
    so_bao_cao_gan_nhan: nhan.rows[0].n,
  };
}

async function vatTuExists(ma_vat_tu) {
  const result = await pool.query('SELECT ma_vat_tu FROM VatTu WHERE ma_vat_tu = $1', [ma_vat_tu]);
  return !!result.rows[0];
}

async function create({ ma_vat_tu, ten_loi, la_loi_dac_biet, muc_dich }) {
  const result = await pool.query(
    'INSERT INTO LoaiLoi (ma_vat_tu, ten_loi, la_loi_dac_biet, muc_dich) VALUES ($1, $2, $3, $4) RETURNING *',
    [ma_vat_tu, ten_loi, la_loi_dac_biet, muc_dich]
  );
  return result.rows[0];
}

// Sửa loại lỗi, trong 1 TRANSACTION cùng với việc dọn dữ liệu cho khớp mục đích mới:
//  - thành 'tach_hu_bo' -> gỡ nhãn lỗi chuẩn ở mọi báo cáo đang trỏ tới nó
//    (loại lỗi chỉ-để-tách không còn là nhãn hợp lệ; dropdown "gắn lỗi chuẩn" cũng ẩn nó).
//  - thành 'gan_nhan'   -> xóa các dòng hư bỏ chi tiết của nó (số lượng dồn về "chưa phân loại").
// Trả null nếu không có loại lỗi (đã ROLLBACK).
async function updateWithCleanup(id, { ten_loi, la_loi_dac_biet, muc_dich }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `UPDATE LoaiLoi
         SET ten_loi = $1,
             la_loi_dac_biet = COALESCE($2, la_loi_dac_biet),
             muc_dich = CASE
               WHEN COALESCE($2, la_loi_dac_biet) = TRUE THEN 'gan_nhan'
               ELSE COALESCE($3, muc_dich)
             END
         WHERE id = $4 RETURNING *`,
      [ten_loi, la_loi_dac_biet, muc_dich, id]
    );
    if (!result.rows[0]) {
      await client.query('ROLLBACK');
      return null;
    }

    const mucDichMoi = result.rows[0].muc_dich;
    let go_nhan = 0;
    let go_chi_tiet = 0;
    if (mucDichMoi === 'tach_hu_bo') {
      // Không còn là nhãn hợp lệ -> gỡ khỏi mọi báo cáo đang gán.
      const upd = await client.query(
        'UPDATE BaoCao SET loi_chuan_id = NULL WHERE loi_chuan_id = $1',
        [id]
      );
      go_nhan = upd.rowCount;
    }
    if (mucDichMoi === 'gan_nhan') {
      // Không còn để tách hư bỏ -> xóa các dòng chi tiết cũ.
      const del = await client.query('DELETE FROM BaoCao_LoiChiTiet WHERE loai_loi_id = $1', [id]);
      go_chi_tiet = del.rowCount;
    }

    await client.query('COMMIT');
    return { loaiLoi: result.rows[0], go_nhan, go_chi_tiet };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Có thể ném lỗi FK 23503 (loại lỗi đang được báo cáo dùng) - controller bắt và đổi thành 409
async function remove(id) {
  const result = await pool.query('DELETE FROM LoaiLoi WHERE id = $1 RETURNING id', [id]);
  return result.rows[0];
}

module.exports = {
  findPage,
  findAll,
  findById,
  findGanNhanByVatTu,
  countTacDong,
  vatTuExists,
  create,
  updateWithCleanup,
  remove,
};
