// Controller nhân sự: đọc req, validate, gọi DAO, trả res. Không chứa SQL.
const bcrypt = require('bcrypt');
const AppError = require('../utils/AppError');
const { NotFoundError, ValidationError } = AppError;
const { sendExcel } = require('../utils/excelExport');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const nhansuDao = require('../dao/nhansu.dao');

const VAI_TRO_HOP_LE = ['admin', 'nhan_vien', 'thu_kho'];

// GET /api/nhansu - danh sách nhân sự (mọi người đăng nhập đều xem được), phân trang (mặc định 15/trang)
// ?search= tìm theo ho_ten hoặc username
const list = async (req, res) => {
  const { search, sort_by, sort_dir } = req.query;
  const { page, limit, offset } = getPagination(req.query);

  const { rows, total } = await nhansuDao.findPage({
    search,
    sort: { sort_by, sort_dir },
    limit,
    offset,
  });
  res.json({ data: rows, pagination: buildPaginationMeta({ page, limit, total }) });
};

// GET /api/nhansu/export - xuất Excel danh sách nhân sự (admin)
const exportExcel = async (req, res) => {
  const rows = await nhansuDao.findAll();
  await sendExcel(res, {
    sheetName: 'NhanSu',
    fileName: 'danh_sach_nhan_su',
    columns: [
      { header: 'ID', key: 'id', width: 8 },
      { header: 'Họ tên', key: 'ho_ten', width: 30 },
      { header: 'Username', key: 'username', width: 20 },
      { header: 'Vai trò', key: 'vai_tro', width: 15 },
      { header: 'Ngày tạo', key: 'created_at', width: 20 },
    ],
    rows,
  });
};

// GET /api/nhansu/:id
const getById = async (req, res) => {
  const nhansu = await nhansuDao.findById(req.params.id);
  if (!nhansu) throw new NotFoundError('Không tìm thấy nhân sự');
  res.json(nhansu);
};

// POST /api/nhansu - admin tạo tài khoản mới
const create = async (req, res) => {
  const { ho_ten, username, password, vai_tro } = req.body;
  if (!ho_ten || !username || !password) {
    throw new ValidationError('Thiếu ho_ten, username hoặc password');
  }
  if (vai_tro && !VAI_TRO_HOP_LE.includes(vai_tro)) {
    throw new ValidationError('vai_tro không hợp lệ');
  }
  if (password.length < 6) {
    throw new ValidationError('Mật khẩu phải có ít nhất 6 ký tự');
  }

  const existed = await nhansuDao.findIdByUsername(username);
  if (existed) {
    throw new AppError(409, 'Username đã tồn tại');
  }

  const hashed = await bcrypt.hash(password, 10);
  const created = await nhansuDao.create({
    ho_ten,
    username,
    hashedPassword: hashed,
    vai_tro: vai_tro || 'nhan_vien',
  });
  res.status(201).json(created);
};

// PUT /api/nhansu/:id - admin sửa họ tên / vai trò
const update = async (req, res) => {
  const { ho_ten, vai_tro } = req.body;
  if (!ho_ten) throw new ValidationError('Thiếu ho_ten');
  if (vai_tro && !VAI_TRO_HOP_LE.includes(vai_tro)) {
    throw new ValidationError('vai_tro không hợp lệ');
  }

  const updated = await nhansuDao.update(req.params.id, { ho_ten, vai_tro: vai_tro || null });
  if (!updated) throw new NotFoundError('Không tìm thấy nhân sự');
  res.json(updated);
};

// PUT /api/nhansu/:id/reset-password - admin đặt lại mật khẩu cho nhân sự
const resetPassword = async (req, res) => {
  const { mat_khau_moi } = req.body;
  if (!mat_khau_moi || mat_khau_moi.length < 6) {
    throw new ValidationError('Mật khẩu mới phải có ít nhất 6 ký tự');
  }
  const hashed = await bcrypt.hash(mat_khau_moi, 10);
  const updated = await nhansuDao.updatePassword(req.params.id, hashed);
  if (!updated) throw new NotFoundError('Không tìm thấy nhân sự');
  res.json({ message: 'Đặt lại mật khẩu thành công' });
};

// DELETE /api/nhansu/:id - admin xóa tài khoản (chặn nếu đã có báo cáo liên quan)
const remove = async (req, res) => {
  if (Number(req.params.id) === req.user.id) {
    throw new ValidationError('Không thể tự xóa tài khoản của chính mình');
  }
  try {
    const deleted = await nhansuDao.remove(req.params.id);
    if (!deleted) throw new NotFoundError('Không tìm thấy nhân sự');
    res.json({ message: 'Xóa nhân sự thành công' });
  } catch (err) {
    // 23503 = vi phạm khóa ngoại (Postgres): nhân sự còn được báo cáo tham chiếu tới
    if (err.code === '23503') {
      throw new AppError(
        409,
        'Không thể xóa: nhân sự này đã có báo cáo hoặc tham gia báo cáo liên quan'
      );
    }
    throw err;
  }
};

module.exports = { list, exportExcel, getById, create, update, resetPassword, remove };
