// server.js - chạy backend. Phần cấu hình ứng dụng (các route) nằm ở app.js.
require('dotenv').config(); // đọc file .env (thông tin database, cổng...)
const app = require('./app');

const PORT = process.env.PORT || 5000;

app.listen(PORT, (err) => {
  if (err) throw err; // ví dụ: cổng đang bị chương trình khác dùng
  console.log(`Server đang chạy tại http://localhost:${PORT}`);
});
