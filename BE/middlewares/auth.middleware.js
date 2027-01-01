const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');
const { UnauthorizedError } = AppError;
const authDao = require('../dao/auth.dao');

// Xác thực JWT, gắn req.user = { id, username, ho_ten, vai_tro }
// Token giữ vai trò lúc đăng nhập, nên phải so lại với database: tài khoản đã bị xóa hoặc đổi vai trò
// thì trả 401, giao diện (api/client.js) tự đưa về trang đăng nhập.
async function authenticateToken(req, res, next) {
  const header = req.headers['authorization'] || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return next(new UnauthorizedError('Thiếu token xác thực'));
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return next(new UnauthorizedError('Token không hợp lệ hoặc đã hết hạn'));
  }

  const taiKhoan = await authDao.findProfileById(payload.id);
  if (!taiKhoan || taiKhoan.vai_tro !== payload.vai_tro) {
    return next(new UnauthorizedError('Tài khoản đã thay đổi, vui lòng đăng nhập lại'));
  }

  req.user = payload;
  next();
}

// Chỉ cho phép admin
function requireAdmin(req, res, next) {
  if (!req.user || req.user.vai_tro !== 'admin') {
    return next(new AppError(403, 'Chỉ admin mới có quyền thực hiện thao tác này'));
  }
  next();
}

// Cho phép admin HOẶC thủ kho (thu_kho có quyền gần như admin: dashboard, báo cáo,
// và danh mục Lô + Loại lỗi).
function requireStaff(req, res, next) {
  if (!req.user || !['admin', 'thu_kho'].includes(req.user.vai_tro)) {
    return next(new AppError(403, 'Chỉ admin hoặc thủ kho mới có quyền thực hiện thao tác này'));
  }
  next();
}

module.exports = { authenticateToken, requireAdmin, requireStaff };
