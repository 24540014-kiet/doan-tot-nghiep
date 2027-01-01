// Làm sạch dữ liệu gửi lên TRƯỚC khi tới controller
const { ValidationError } = require('../utils/AppError');

// Mật khẩu giữ nguyên từng ký tự (dấu cách cũng là một phần của mật khẩu)
const O_MAT_KHAU = ['password', 'mat_khau_cu', 'mat_khau_moi'];

function chuanHoaDauVao(req, res, next) {
  for (const [ten, giaTri] of Object.entries(req.body || {})) {
    if (O_MAT_KHAU.includes(ten)) {
      if (typeof giaTri !== 'string') return next(new ValidationError('Mật khẩu phải là chuỗi ký tự'));
    } else if (typeof giaTri === 'string') {
      req.body[ten] = giaTri.trim(); // "   " thành "" -> controller báo thiếu
    }
  }
  next();
}

module.exports = chuanHoaDauVao;
