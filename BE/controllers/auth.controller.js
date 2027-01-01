// Controller của auth: đọc req, validate, gọi DAO, trả res. Không chứa SQL.
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { NotFoundError, ValidationError, UnauthorizedError } = require('../utils/AppError');
const authDao = require('../dao/auth.dao');

// POST /api/auth/login - đăng nhập, không có tự đăng ký (admin tạo tài khoản)
const login = async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    throw new ValidationError('Thiếu username hoặc password');
  }

  const user = await authDao.findByUsernameForLogin(username);
  if (!user) {
    throw new UnauthorizedError('Sai username hoặc password');
  }

  const match = await bcrypt.compare(password, user.password);
  if (!match) {
    throw new UnauthorizedError('Sai username hoặc password');
  }

  const payload = {
    id: user.id,
    username: user.username,
    ho_ten: user.ho_ten,
    vai_tro: user.vai_tro,
  };
  const token = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });

  res.json({ token, user: payload });
};

// GET /api/auth/me - lấy thông tin người đang đăng nhập
const me = async (req, res) => {
  const profile = await authDao.findProfileById(req.user.id);
  if (!profile) {
    throw new NotFoundError('Không tìm thấy người dùng');
  }
  res.json(profile);
};

// PUT /api/auth/change-password - người dùng tự đổi mật khẩu của mình
const changePassword = async (req, res) => {
  const { mat_khau_cu, mat_khau_moi } = req.body;
  if (!mat_khau_cu || !mat_khau_moi) {
    throw new ValidationError('Thiếu mật khẩu cũ hoặc mật khẩu mới');
  }
  if (mat_khau_moi.length < 6) {
    throw new ValidationError('Mật khẩu mới phải có ít nhất 6 ký tự');
  }

  const user = await authDao.findPasswordHashById(req.user.id);
  if (!user) {
    throw new NotFoundError('Không tìm thấy người dùng');
  }

  const match = await bcrypt.compare(mat_khau_cu, user.password);
  if (!match) {
    throw new ValidationError('Mật khẩu cũ không đúng');
  }

  const hashed = await bcrypt.hash(mat_khau_moi, 10);
  await authDao.updatePassword(req.user.id, hashed);

  res.json({ message: 'Đổi mật khẩu thành công' });
};

module.exports = { login, me, changePassword };
