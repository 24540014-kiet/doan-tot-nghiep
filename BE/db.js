// db.js - Kết nối PostgreSQL dùng chung cho toàn bộ app
const { Pool, types } = require('pg');

// Cột DATE (OID 1082): trả về NGUYÊN chuỗi 'YYYY-MM-DD', KHÔNG ép sang Date.
// Mặc định node-pg parse DATE thành Date ở nửa đêm theo múi giờ tiến trình, rồi
// res.json() lại đổi sang UTC -> nếu server chạy múi giờ +7 (máy local) thì ngày
// bị lùi 1 (vd 2026-08-31 -> "2026-08-30T17:00:00Z"). Giữ nguyên chuỗi là an toàn nhất.
types.setTypeParser(1082, (v) => v);

// Khi deploy: dùng DATABASE_URL (một chuỗi chứa đủ thông tin, có mã hóa SSL).
// Chạy local: dùng các biến DB_* trong BE/.env.
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool({
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      database: process.env.DB_NAME,
    });

// Database trên mạng có thể tự ngắt kết nối đang rảnh. Không bắt lỗi này thì cả server sẽ tắt.
pool.on('error', (err) => console.error('Mất kết nối database:', err.message));

module.exports = pool;
