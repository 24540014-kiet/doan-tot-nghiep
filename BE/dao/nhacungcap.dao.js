// DAO nhà cung cấp: nơi DUY NHẤT chứa SQL cho bảng NhaCungCap.
const pool = require('../db');
const { buildOrderBy } = require('../utils/sort');

// whitelist cột được phép sort (chặn SQL injection qua ?sort_by=)
const NCC_SORT_COLUMNS = { ma_ncc: 'ma_ncc', ten_ncc: 'ten_ncc' };

// Danh sách phân trang + tìm theo mã hoặc tên. sort = { sort_by, sort_dir }
async function findPage({ search, sort, limit, offset }) {
  const conditions = [];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(ma_ncc ILIKE $${params.length} OR ten_ncc ILIKE $${params.length})`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countResult = await pool.query(`SELECT COUNT(*) FROM NhaCungCap ${where}`, params);
  const total = Number(countResult.rows[0].count);

  const orderBy = buildOrderBy(sort, NCC_SORT_COLUMNS, 'ORDER BY ma_ncc ASC');
  const dataResult = await pool.query(
    `SELECT * FROM NhaCungCap ${where} ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { rows: dataResult.rows, total };
}

async function findAll() {
  const result = await pool.query('SELECT * FROM NhaCungCap ORDER BY ma_ncc ASC');
  return result.rows;
}

async function findByMa(ma_ncc) {
  const result = await pool.query('SELECT * FROM NhaCungCap WHERE ma_ncc = $1', [ma_ncc]);
  return result.rows[0];
}

async function create({ ma_ncc, ten_ncc }) {
  const result = await pool.query(
    'INSERT INTO NhaCungCap (ma_ncc, ten_ncc) VALUES ($1, $2) RETURNING *',
    [ma_ncc, ten_ncc]
  );
  return result.rows[0];
}

async function update(ma_ncc, { ten_ncc }) {
  const result = await pool.query(
    'UPDATE NhaCungCap SET ten_ncc = $1 WHERE ma_ncc = $2 RETURNING *',
    [ten_ncc, ma_ncc]
  );
  return result.rows[0];
}

// Có thể ném lỗi FK 23503 (nhà cung cấp đã gán cho lô) - controller bắt và đổi thành 409
async function remove(ma_ncc) {
  const result = await pool.query('DELETE FROM NhaCungCap WHERE ma_ncc = $1 RETURNING ma_ncc', [
    ma_ncc,
  ]);
  return result.rows[0];
}

module.exports = { findPage, findAll, findByMa, create, update, remove };
