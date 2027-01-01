// Error handler tập trung - PHẢI đăng ký SAU tất cả route (app.use(errorHandler) cuối cùng).
// Express nhận ra đây là error middleware nhờ đủ 4 tham số (err, req, res, next).

// Mã lỗi của PostgreSQL -> [mã HTTP, câu báo cho người dùng]
const LOI_DATABASE = {
  '22001': [400, 'Dữ liệu nhập quá dài'],
  '22003': [400, 'Số nhập vào quá lớn'],
  '22007': [400, 'Ngày giờ không đúng định dạng'],
  '22008': [400, 'Ngày giờ không hợp lệ'],
  '22P02': [400, 'Dữ liệu không đúng định dạng'],
  '23502': [400, 'Thiếu dữ liệu bắt buộc'],
  '23503': [409, 'Dữ liệu liên quan không tồn tại hoặc đang được sử dụng'],
  '23505': [409, 'Dữ liệu đã tồn tại'],
  '23514': [400, 'Giá trị không được phép'],
};

// Lỗi khi Express đọc dữ liệu gửi lên
const LOI_GUI_LEN = {
  'entity.parse.failed': 'Dữ liệu gửi lên bị hỏng',
  'entity.too.large': 'Dữ liệu hoặc file gửi lên quá lớn',
};

function errorHandler(err, req, res, next) {
  // 1. Lỗi do database báo -> dịch sang tiếng Việt
  if (LOI_DATABASE[err.code]) {
    const [status, message] = LOI_DATABASE[err.code];
    return res.status(status).json({ message });
  }

  // 2. Lỗi ngoài dự tính -> ghi chi tiết ở server, người dùng chỉ nhận câu chung
  const status = err.status || 500;
  if (status === 500) {
    console.error(err);
    return res.status(500).json({ message: 'Lỗi máy chủ' });
  }

  // 3. Lỗi mình chủ động ném (400, 401, 403, 404, 409) -> giữ câu riêng
  res.status(status).json({ message: LOI_GUI_LEN[err.type] || err.message });
}

module.exports = errorHandler;
