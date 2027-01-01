// DAO của auth: chỉ chứa SQL, không biết gì về req/res.
const pool = require('../db');

// Lấy cả password (hash) để so khớp lúc đăng nhập
async function findByUsernameForLogin(username) {
  const result = await pool.query(
    'SELECT id, ho_ten, username, password, vai_tro FROM NhanSu WHERE username = $1',
    [username]
  );
  return result.rows[0];
}

async function findProfileById(id) {
  const result = await pool.query(
    'SELECT id, ho_ten, username, vai_tro, created_at FROM NhanSu WHERE id = $1',
    [id]
  );
  return result.rows[0];
}

async function findPasswordHashById(id) {
  const result = await pool.query('SELECT password FROM NhanSu WHERE id = $1', [id]);
  return result.rows[0];
}

async function updatePassword(id, hashedPassword) {
  await pool.query('UPDATE NhanSu SET password = $1 WHERE id = $2', [hashedPassword, id]);
}

module.exports = { findByUsernameForLogin, findProfileById, findPasswordHashById, updatePassword };
