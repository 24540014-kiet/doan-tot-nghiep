// app.js - khai báo backend làm gì khi có yêu cầu gửi tới. Express chạy từ TRÊN XUỐNG DƯỚI.
const express = require('express');
const cors = require('cors');

const app = express();
app.disable('x-powered-by'); // không để lộ đang dùng Express

// 1. Chuẩn bị cho mọi yêu cầu
// Chỉ giao diện của mình được gọi sang backend (nhiều địa chỉ thì cách nhau bằng dấu phẩy)
app.use(cors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',') }));
app.use(express.json()); // đọc dữ liệu JSON gửi lên, đặt vào req.body
app.use(require('./middlewares/input.middleware')); // cắt dấu cách thừa, kiểm tra kiểu mật khẩu

// 2. Chia yêu cầu theo đường dẫn, mỗi nhóm chức năng một file trong routes/
app.use('/api/auth', require('./routes/auth.routes')); // đăng nhập, đổi mật khẩu
app.use('/api/nhansu', require('./routes/nhansu.routes')); // nhân sự
app.use('/api/vattu', require('./routes/vattu.routes')); // vật tư
app.use('/api/lo', require('./routes/lo.routes')); // lô
app.use('/api/nhacungcap', require('./routes/nhacungcap.routes')); // nhà cung cấp
app.use('/api/loailoi', require('./routes/loailoi.routes')); // loại lỗi
app.use('/api/baocao', require('./routes/baocao.routes')); // báo cáo lựa
app.use('/api/dashboard', require('./routes/dashboard.routes')); // thống kê

// 3. Xử lý khi có sự cố (phải đặt sau cùng)
app.use('/api', require('./middlewares/notFound.middleware')); // đường dẫn không tồn tại -> 404
app.use(require('./middlewares/error.middleware')); // mọi lỗi đều dồn về đây

module.exports = app;
