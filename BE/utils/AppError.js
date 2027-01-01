// Lỗi nghiệp vụ có mã HTTP rõ ràng, để error middleware trả về đúng status
class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Các lỗi cụ thể kế thừa AppError: mã HTTP cố định theo loại lỗi, nơi gọi chỉ cần đưa message.
class NotFoundError extends AppError {
  constructor(message = 'Không tìm thấy dữ liệu') {
    super(404, message);
  }
}

class ValidationError extends AppError {
  constructor(message = 'Dữ liệu không hợp lệ') {
    super(400, message);
  }
}

class UnauthorizedError extends AppError {
  constructor(message = 'Chưa đăng nhập hoặc thông tin đăng nhập không đúng') {
    super(401, message);
  }
}

// Giữ nguyên cách import cũ (const AppError = require(...)), các lớp con gắn thêm vào đó.
module.exports = AppError;
module.exports.NotFoundError = NotFoundError;
module.exports.ValidationError = ValidationError;
module.exports.UnauthorizedError = UnauthorizedError;
