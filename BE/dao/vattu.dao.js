// DAO vật tư: nơi DUY NHẤT chứa SQL cho bảng VatTu.
const pool = require('../db');
const { buildOrderBy } = require('../utils/sort');

// whitelist cột được phép sort (chặn SQL injection qua ?sort_by=)
const VATTU_SORT_COLUMNS = { ma_vat_tu: 'ma_vat_tu', ten_vat_tu: 'ten_vat_tu', loai: 'loai', thu_kho: 'thu_kho' };

// Danh sách phân trang + tìm theo mã/tên (ILIKE) + lọc đúng theo loại. sort = { sort_by, sort_dir }
async function findPage({ search, loai, sort, limit, offset }) {
  const conditions = [];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(ma_vat_tu ILIKE $${params.length} OR ten_vat_tu ILIKE $${params.length})`);
  }
  if (loai) {
    params.push(loai);
    conditions.push(`loai = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countResult = await pool.query(`SELECT COUNT(*) FROM VatTu ${where}`, params);
  const total = Number(countResult.rows[0].count);

  const orderBy = buildOrderBy(sort, VATTU_SORT_COLUMNS, 'ORDER BY ma_vat_tu ASC');
  const dataResult = await pool.query(
    `SELECT * FROM VatTu ${where} ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { rows: dataResult.rows, total };
}

// Các "loại" khác nhau đang có (đổ vào dropdown lọc)
async function findDistinctLoai() {
  const result = await pool.query(
    `SELECT DISTINCT loai FROM VatTu WHERE loai IS NOT NULL AND loai != '' ORDER BY loai ASC`
  );
  return result.rows.map((r) => r.loai);
}

// Các "thủ kho" khác nhau đang có (đổ vào dropdown lọc "Tên thủ kho" ở nhiều trang)
async function findDistinctThuKho() {
  const result = await pool.query(
    `SELECT DISTINCT thu_kho FROM VatTu WHERE thu_kho IS NOT NULL AND thu_kho != '' ORDER BY thu_kho ASC`
  );
  return result.rows.map((r) => r.thu_kho);
}

async function findAll() {
  const result = await pool.query('SELECT * FROM VatTu ORDER BY ma_vat_tu ASC');
  return result.rows;
}

async function findByMa(ma_vat_tu) {
  const result = await pool.query('SELECT * FROM VatTu WHERE ma_vat_tu = $1', [ma_vat_tu]);
  return result.rows[0];
}

async function create({ ma_vat_tu, ten_vat_tu, loai, thu_kho }) {
  const result = await pool.query(
    'INSERT INTO VatTu (ma_vat_tu, ten_vat_tu, loai, thu_kho) VALUES ($1, $2, $3, $4) RETURNING *',
    [ma_vat_tu, ten_vat_tu, loai, thu_kho]
  );
  return result.rows[0];
}

async function update(ma_vat_tu, { ten_vat_tu, loai, thu_kho }) {
  const result = await pool.query(
    'UPDATE VatTu SET ten_vat_tu = $1, loai = $2, thu_kho = $3 WHERE ma_vat_tu = $4 RETURNING *',
    [ten_vat_tu, loai, thu_kho, ma_vat_tu]
  );
  return result.rows[0];
}

// Có thể ném lỗi FK 23503 (vật tư đã có lô / danh mục lỗi) - controller bắt và đổi thành 409
async function remove(ma_vat_tu) {
  const result = await pool.query('DELETE FROM VatTu WHERE ma_vat_tu = $1 RETURNING ma_vat_tu', [
    ma_vat_tu,
  ]);
  return result.rows[0];
}

module.exports = {
  findPage,
  findDistinctLoai,
  findDistinctThuKho,
  findAll,
  findByMa,
  create,
  update,
  remove,
};
