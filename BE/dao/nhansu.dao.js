// DAO của nhân sự: nơi DUY NHẤT chứa SQL cho bảng NhanSu (không đụng tới req/res).
const pool = require('../db');
const { buildOrderBy } = require('../utils/sort');

// Không bao giờ SELECT cột password ra ngoài
const SAFE_COLUMNS = 'id, ho_ten, username, vai_tro, created_at';

// whitelist cột được phép sort (chặn SQL injection qua ?sort_by=)
const NHANSU_SORT_COLUMNS = { id: 'id', ho_ten: 'ho_ten', username: 'username', vai_tro: 'vai_tro', created_at: 'created_at' };

// Danh sách phân trang + tìm theo ho_ten / username. sort = { sort_by, sort_dir }
async function findPage({ search, sort, limit, offset }) {
  const params = [];
  let where = '';
  if (search) {
    params.push(`%${search}%`);
    where = `WHERE ho_ten ILIKE $${params.length} OR username ILIKE $${params.length}`;
  }

  const countResult = await pool.query(`SELECT COUNT(*) FROM NhanSu ${where}`, params);
  const total = Number(countResult.rows[0].count);

  const orderBy = buildOrderBy(sort, NHANSU_SORT_COLUMNS, 'ORDER BY ho_ten ASC');
  const dataResult = await pool.query(
    `SELECT ${SAFE_COLUMNS} FROM NhanSu ${where} ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { rows: dataResult.rows, total };
}

async function findAll() {
  const result = await pool.query(`SELECT ${SAFE_COLUMNS} FROM NhanSu ORDER BY ho_ten ASC`);
  return result.rows;
}

async function findById(id) {
  const result = await pool.query(`SELECT ${SAFE_COLUMNS} FROM NhanSu WHERE id = $1`, [id]);
  return result.rows[0];
}

async function findIdByUsername(username) {
  const result = await pool.query('SELECT id FROM NhanSu WHERE username = $1', [username]);
  return result.rows[0];
}

async function create({ ho_ten, username, hashedPassword, vai_tro }) {
  const result = await pool.query(
    `INSERT INTO NhanSu (ho_ten, username, password, vai_tro)
       VALUES ($1, $2, $3, $4)
       RETURNING ${SAFE_COLUMNS}`,
    [ho_ten, username, hashedPassword, vai_tro]
  );
  return result.rows[0];
}

async function update(id, { ho_ten, vai_tro }) {
  const result = await pool.query(
    `UPDATE NhanSu SET ho_ten = $1, vai_tro = COALESCE($2, vai_tro)
       WHERE id = $3 RETURNING ${SAFE_COLUMNS}`,
    [ho_ten, vai_tro, id]
  );
  return result.rows[0];
}

async function updatePassword(id, hashedPassword) {
  const result = await pool.query(
    `UPDATE NhanSu SET password = $1 WHERE id = $2 RETURNING ${SAFE_COLUMNS}`,
    [hashedPassword, id]
  );
  return result.rows[0];
}

// Có thể ném lỗi FK 23503 (nhân sự đã có báo cáo) - để controller bắt và đổi thành 409
async function remove(id) {
  const result = await pool.query('DELETE FROM NhanSu WHERE id = $1 RETURNING id', [id]);
  return result.rows[0];
}

module.exports = {
  findPage,
  findAll,
  findById,
  findIdByUsername,
  create,
  update,
  updatePassword,
  remove,
};
