// DAO báo cáo lựa: nơi DUY NHẤT chứa SQL cho BaoCao / BaoCao_NhanSu / BaoCao_LoiChiTiet.
// Các hàm nhận tham số `client` chạy BÊN TRONG 1 transaction do withTransaction() mở.
const pool = require('../db');
const { buildOrderBy } = require('../utils/sort');
const { BC_CALC_CTE } = require('../utils/productivity');
const { SUM_DA_LUA_CHUAN } = require('../utils/loiDacBiet');

// whitelist cột được phép sort (chặn SQL injection qua ?sort_by=)
const BAOCAO_SORT_COLUMNS = {
  id: 'bc.id',
  ngay: 'bc.ngay',
  ma_vat_tu: 'l.ma_vat_tu',
  so_lo: 'l.so_lo',
  dat: 'bc.dat',
  hu_bo: 'bc.hu_bo',
  tong_lua: 'bc.tong_lua',
  nguoi_nhap_ho_ten: 'ns.ho_ten',
  loi_chuan_ten: 'll.ten_loi',
  la_lua_lai: 'bc.la_lua_lai',
};

// dùng bc_nang_suat (từ BC_CALC_CTE) thay cho BaoCao -> có sẵn nang_suat_8h cho từng dòng
const BASE_FROM = `
  FROM bc_nang_suat bc
  JOIN Lo l ON l.id = bc.lo_id
  JOIN VatTu v ON v.ma_vat_tu = l.ma_vat_tu
  JOIN NhanSu ns ON ns.id = bc.nguoi_nhap_id
  LEFT JOIN LoaiLoi ll ON ll.id = bc.loi_chuan_id
`;

const LIST_SELECT = `
  ${BC_CALC_CTE}
  SELECT
    bc.id, bc.ngay, bc.lo_id, bc.dat, bc.hu_bo, bc.tong_lua,
    bc.tg_bat_dau, bc.tg_ket_thuc, bc.nguoi_nhap_id, bc.loi_nguoi_dung,
    bc.loi_chuan_id, bc.la_lua_lai, bc.ghi_chu, bc.created_at,
    bc.nang_suat_8h,
    l.so_lo, l.ma_vat_tu, l.so_luong_lo, v.ten_vat_tu,
    ns.ho_ten AS nguoi_nhap_ho_ten,
    ll.ten_loi AS loi_chuan_ten,
    -- "trong ngày nhập" tính theo múi giờ VN, không theo UTC của server
    ((bc.created_at::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) AS co_the_sua_xoa_hom_nay,
    (
      SELECT COALESCE(json_agg(json_build_object('id', n2.id, 'ho_ten', n2.ho_ten) ORDER BY n2.ho_ten), '[]')
      FROM BaoCao_NhanSu bcns2 JOIN NhanSu n2 ON n2.id = bcns2.nhansu_id
      WHERE bcns2.baocao_id = bc.id
    ) AS nhansu_tham_gia,
    (
      SELECT COALESCE(json_agg(json_build_object(
        'loai_loi_id', ct.loai_loi_id, 'ten_loi', llct.ten_loi, 'so_luong', ct.so_luong
      ) ORDER BY ct.so_luong DESC, llct.ten_loi), '[]')
      FROM BaoCao_LoiChiTiet ct JOIN LoaiLoi llct ON llct.id = ct.loai_loi_id
      WHERE ct.baocao_id = bc.id
    ) AS chi_tiet_loi
  ${BASE_FROM}
`;

// Xây where-clause dùng chung cho list và export
function buildFilters(query) {
  const {
    tu_ngay,
    den_ngay,
    ma_vat_tu,
    lo_id,
    nguoi_nhap_id,
    nhansu_id,
    la_lua_lai,
    loi_chuan_id,
    thu_kho,
  } = query;
  const conditions = [];
  const params = [];

  if (tu_ngay) {
    params.push(tu_ngay);
    conditions.push(`bc.ngay >= $${params.length}`);
  }
  if (den_ngay) {
    params.push(den_ngay);
    conditions.push(`bc.ngay <= $${params.length}`);
  }
  if (ma_vat_tu) {
    params.push(ma_vat_tu);
    conditions.push(`l.ma_vat_tu = $${params.length}`);
  }
  if (lo_id) {
    params.push(lo_id);
    conditions.push(`bc.lo_id = $${params.length}`);
  }
  if (nguoi_nhap_id) {
    params.push(nguoi_nhap_id);
    conditions.push(`bc.nguoi_nhap_id = $${params.length}`);
  }
  if (la_lua_lai !== undefined) {
    params.push(la_lua_lai === 'true');
    conditions.push(`bc.la_lua_lai = $${params.length}`);
  }
  if (loi_chuan_id) {
    params.push(loi_chuan_id);
    conditions.push(`bc.loi_chuan_id = $${params.length}`);
  }
  if (nhansu_id) {
    params.push(nhansu_id);
    conditions.push(
      `EXISTS (SELECT 1 FROM BaoCao_NhanSu bcns WHERE bcns.baocao_id = bc.id AND bcns.nhansu_id = $${params.length})`
    );
  }
  if (thu_kho) {
    params.push(thu_kho);
    conditions.push(`v.thu_kho = $${params.length}`);
  }

  return {
    where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

// ================= ĐỌC =================

// Danh sách báo cáo có lọc + phân trang. `query` = req.query (các field lọc), sort = { sort_by, sort_dir }
// Lọc thu_kho nằm trên bảng VatTu -> câu COUNT cũng PHẢI JOIN VatTu (khớp với SELECT chính).
async function findPage({ query, sort, limit, offset }) {
  const { where, params } = buildFilters(query);

  const countResult = await pool.query(
    `SELECT COUNT(*) FROM BaoCao bc JOIN Lo l ON l.id = bc.lo_id JOIN VatTu v ON v.ma_vat_tu = l.ma_vat_tu ${where}`,
    params
  );
  const total = Number(countResult.rows[0].count);

  const orderBy = buildOrderBy(sort, BAOCAO_SORT_COLUMNS, 'ORDER BY bc.ngay DESC, bc.id DESC');
  const dataResult = await pool.query(
    `${LIST_SELECT} ${where} ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { rows: dataResult.rows, total };
}

// Xuất Excel theo cùng bộ lọc với danh sách (không phân trang, tối đa 20000 dòng)
async function findForExport(query) {
  const { where, params } = buildFilters(query);
  const result = await pool.query(
    `${LIST_SELECT} ${where} ORDER BY bc.ngay DESC, bc.id DESC LIMIT 20000`,
    params
  );
  return result.rows;
}

async function findById(id) {
  const result = await pool.query(`${LIST_SELECT} WHERE bc.id = $1`, [id]);
  return result.rows[0];
}

// Thông tin để kiểm tra quyền sửa/xóa: ai nhập + có phải nhập trong ngày hôm nay (giờ VN) không.
// ::timestamptz hiểu created_at theo múi giờ của database, nên đúng cả ở máy giờ VN lẫn máy chủ giờ UTC.
async function findModifyInfo(id) {
  const result = await pool.query(
    `SELECT nguoi_nhap_id,
       ((created_at::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
         = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) AS la_hom_nay
     FROM BaoCao WHERE id = $1`,
    [id]
  );
  return result.rows[0];
}

async function findNhanSuByIds(ids) {
  const result = await pool.query('SELECT id, vai_tro FROM NhanSu WHERE id = ANY($1::int[])', [ids]);
  return result.rows;
}

// Mã vật tư của báo cáo (qua lô) - dùng khi gán lỗi chuẩn
async function findMaVatTuOfBaoCao(id) {
  const result = await pool.query(
    `SELECT l.ma_vat_tu FROM BaoCao bc JOIN Lo l ON l.id = bc.lo_id WHERE bc.id = $1`,
    [id]
  );
  return result.rows[0];
}

async function findLoaiLoiMaVatTu(loaiLoiId) {
  const result = await pool.query('SELECT ma_vat_tu, muc_dich FROM LoaiLoi WHERE id = $1', [loaiLoiId]);
  return result.rows[0];
}

// Các câu đã gán lỗi chuẩn của nhiều vật tư (cho phần AI gợi ý xem lại báo cáo cũ). Câu trùng chỉ lấy 1 lần.
async function findCauDaGanByVatTu(dsMaVatTu) {
  const result = await pool.query(
    `SELECT DISTINCT l.ma_vat_tu, bc.loi_chuan_id, bc.loi_nguoi_dung
     FROM BaoCao bc JOIN Lo l ON l.id = bc.lo_id
     WHERE l.ma_vat_tu = ANY($1::text[]) AND bc.loi_chuan_id IS NOT NULL AND bc.loi_nguoi_dung IS NOT NULL`,
    [dsMaVatTu]
  );
  return result.rows;
}

async function updateLoiChuan(id, loi_chuan_id) {
  const result = await pool.query('UPDATE BaoCao SET loi_chuan_id = $1 WHERE id = $2 RETURNING id', [
    loi_chuan_id,
    id,
  ]);
  return result.rows[0];
}

// ================= TRANSACTION =================

// Mở transaction, chạy work(client); thành công -> COMMIT, có lỗi -> ROLLBACK rồi ném lại lỗi.
async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Khóa dòng lô (FOR UPDATE) để 2 người nhập cùng lúc không cùng vượt số lượng lô
async function lockLoSoLuong(client, lo_id) {
  const result = await client.query('SELECT so_luong_lo FROM Lo WHERE id = $1 FOR UPDATE', [lo_id]);
  return result.rows[0];
}

// Tổng "đã lựa" CHUẨN của lô (bỏ lựa lại, bỏ báo cáo dính lỗi đặc biệt), có thể loại trừ 1 báo cáo đang sửa
async function sumDaLuaChuan(client, lo_id, excludeBaoCaoId) {
  const sumParams = [lo_id];
  let excludeClause = '';
  if (excludeBaoCaoId) {
    sumParams.push(excludeBaoCaoId);
    excludeClause = `AND bc.id != $${sumParams.length}`;
  }
  const result = await client.query(
    `SELECT COALESCE(${SUM_DA_LUA_CHUAN}, 0) AS da_lua
     FROM BaoCao bc
     LEFT JOIN LoaiLoi ll ON ll.id = bc.loi_chuan_id
     WHERE bc.lo_id = $1 AND bc.la_lua_lai = FALSE ${excludeClause}`,
    sumParams
  );
  return Number(result.rows[0].da_lua);
}

async function insertBaoCao(client, payload, nguoi_nhap_id) {
  const result = await client.query(
    `INSERT INTO BaoCao (ngay, lo_id, dat, hu_bo, tg_bat_dau, tg_ket_thuc, nguoi_nhap_id, loi_nguoi_dung, la_lua_lai, ghi_chu)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
    [
      payload.ngay,
      payload.lo_id,
      payload.dat,
      payload.hu_bo,
      payload.tg_bat_dau,
      payload.tg_ket_thuc,
      nguoi_nhap_id,
      payload.loi_nguoi_dung,
      payload.la_lua_lai,
      payload.ghi_chu,
    ]
  );
  return result.rows[0].id;
}

// Đổi sang lô của vật tư khác thì tự gỡ lỗi chuẩn cũ (loại lỗi riêng theo từng vật tư); cùng vật tư thì giữ nguyên.
async function updateBaoCao(client, id, payload) {
  const result = await client.query(
    `UPDATE BaoCao SET ngay = $1, lo_id = $2, dat = $3, hu_bo = $4, tg_bat_dau = $5,
           tg_ket_thuc = $6, la_lua_lai = $7, ghi_chu = $8, loi_nguoi_dung = $9,
           loi_chuan_id = (
             SELECT ll.id FROM LoaiLoi ll JOIN Lo l ON l.ma_vat_tu = ll.ma_vat_tu
             WHERE ll.id = BaoCao.loi_chuan_id AND l.id = $2
           )
         WHERE id = $10 RETURNING id`,
    [
      payload.ngay,
      payload.lo_id,
      payload.dat,
      payload.hu_bo,
      payload.tg_bat_dau,
      payload.tg_ket_thuc,
      payload.la_lua_lai,
      payload.ghi_chu,
      payload.loi_nguoi_dung,
      id,
    ]
  );
  return result.rows[0];
}

async function deleteNhanSu(client, baocaoId) {
  await client.query('DELETE FROM BaoCao_NhanSu WHERE baocao_id = $1', [baocaoId]);
}

async function insertNhanSu(client, baocaoId, nhansuId) {
  await client.query('INSERT INTO BaoCao_NhanSu (baocao_id, nhansu_id) VALUES ($1, $2)', [
    baocaoId,
    nhansuId,
  ]);
}

async function deleteChiTietLoi(client, baocaoId) {
  await client.query('DELETE FROM BaoCao_LoiChiTiet WHERE baocao_id = $1', [baocaoId]);
}

// Chỉ chèn được khi loại lỗi thuộc đúng vật tư của lô VÀ có mục đích tách hư bỏ. Trả false nếu không chèn được.
async function insertChiTietLoi(client, baocaoId, lo_id, { loai_loi_id, so_luong }) {
  const result = await client.query(
    `INSERT INTO BaoCao_LoiChiTiet (baocao_id, loai_loi_id, so_luong)
     SELECT $1::int, ll.id, $4::numeric
     FROM LoaiLoi ll JOIN Lo l ON l.ma_vat_tu = ll.ma_vat_tu
     WHERE l.id = $2 AND ll.id = $3 AND ll.muc_dich IN ('tach_hu_bo', 'ca_hai')
     ON CONFLICT (baocao_id, loai_loi_id) DO UPDATE SET so_luong = EXCLUDED.so_luong`,
    [baocaoId, lo_id, loai_loi_id, so_luong]
  );
  return result.rowCount > 0;
}

async function deleteBaoCao(client, id) {
  await client.query('DELETE FROM BaoCao WHERE id = $1', [id]);
}

module.exports = {
  findPage,
  findForExport,
  findById,
  findModifyInfo,
  findNhanSuByIds,
  findMaVatTuOfBaoCao,
  findLoaiLoiMaVatTu,
  findCauDaGanByVatTu,
  updateLoiChuan,
  withTransaction,
  lockLoSoLuong,
  sumDaLuaChuan,
  insertBaoCao,
  updateBaoCao,
  deleteNhanSu,
  insertNhanSu,
  deleteChiTietLoi,
  insertChiTietLoi,
  deleteBaoCao,
};
