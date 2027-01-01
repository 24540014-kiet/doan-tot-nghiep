const { NotFoundError } = require('../utils/AppError');

// 404 cho route không tồn tại - đăng ký SAU các route, TRƯỚC errorHandler.
function notFound(req, res, next) {
  next(new NotFoundError('Không tìm thấy endpoint'));
}

module.exports = notFound;
