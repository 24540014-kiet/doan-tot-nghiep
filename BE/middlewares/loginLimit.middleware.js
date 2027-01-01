// Chặn dò mật khẩu: sai 5 lần liên tiếp (cùng tài khoản, cùng máy) thì khóa đăng nhập 15 phút.
// Đếm trong bộ nhớ nên khởi động lại server là đếm lại từ đầu.
const AppError = require('../utils/AppError');

const SO_LAN_TOI_DA = 5;
const THOI_GIAN_KHOA = 15 * 60 * 1000; // 15 phút

const daThu = new Map(); // "ip|username" -> { soLan, hetHan }

function loginLimit(req, res, next) {
  const bayGio = Date.now();
  for (const [khoa, x] of daThu) if (x.hetHan <= bayGio) daThu.delete(khoa); // dọn mục đã hết hạn

  const khoa = `${req.ip}|${req.body?.username}`;
  const lanThu = daThu.get(khoa) || { soLan: 0 };
  if (lanThu.soLan >= SO_LAN_TOI_DA) {
    const phut = Math.ceil((lanThu.hetHan - bayGio) / 60000);
    return next(new AppError(429, `Đăng nhập sai quá nhiều lần, thử lại sau ${phut} phút`));
  }

  // Trả lời xong mới đếm: sai (401) thì cộng 1, đúng (200) thì xóa
  res.on('finish', () => {
    if (res.statusCode === 200) daThu.delete(khoa);
    if (res.statusCode === 401) {
      daThu.set(khoa, { soLan: (daThu.get(khoa)?.soLan || 0) + 1, hetHan: Date.now() + THOI_GIAN_KHOA });
    }
  });
  next();
}

module.exports = loginLimit;
