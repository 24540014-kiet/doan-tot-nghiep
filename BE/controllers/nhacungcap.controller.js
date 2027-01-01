// Controller nhà cung cấp: đọc req, validate, gọi DAO, trả res. Không chứa SQL.
const AppError = require('../utils/AppError');
const { NotFoundError, ValidationError } = AppError;
const { sendExcel } = require('../utils/excelExport');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const nhacungcapDao = require('../dao/nhacungcap.dao');

// GET /api/nhacungcap - danh sách nhà cung cấp (mọi người đăng nhập), phân trang + tìm kiếm
// ?search= tìm theo mã hoặc tên
// ?limit=<cao> để lấy full danh sách cho dropdown/select
const list = async (req, res) => {
  const { search, sort_by, sort_dir } = req.query;
  const { page, limit, offset } = getPagination(req.query);

  const { rows, total } = await nhacungcapDao.findPage({
    search,
    sort: { sort_by, sort_dir },
    limit,
    offset,
  });
  res.json({ data: rows, pagination: buildPaginationMeta({ page, limit, total }) });
};

// GET /api/nhacungcap/export
const exportExcel = async (req, res) => {
  const rows = await nhacungcapDao.findAll();
  await sendExcel(res, {
    sheetName: 'NhaCungCap',
    fileName: 'danh_muc_nha_cung_cap',
    columns: [
      { header: 'Mã nhà cung cấp', key: 'ma_ncc', width: 20 },
      { header: 'Tên nhà cung cấp', key: 'ten_ncc', width: 40 },
    ],
    rows,
  });
};

// GET /api/nhacungcap/:ma_ncc
const getByMa = async (req, res) => {
  const ncc = await nhacungcapDao.findByMa(req.params.ma_ncc);
  if (!ncc) throw new NotFoundError('Không tìm thấy nhà cung cấp');
  res.json(ncc);
};

// POST /api/nhacungcap - admin tạo nhà cung cấp mới
const create = async (req, res) => {
  const { ma_ncc, ten_ncc } = req.body;
  if (!ma_ncc || !ten_ncc) {
    throw new ValidationError('Thiếu ma_ncc hoặc ten_ncc');
  }
  const existed = await nhacungcapDao.findByMa(ma_ncc);
  if (existed) throw new AppError(409, 'Mã nhà cung cấp đã tồn tại');

  const created = await nhacungcapDao.create({ ma_ncc, ten_ncc });
  res.status(201).json(created);
};

// PUT /api/nhacungcap/:ma_ncc - admin sửa tên nhà cung cấp
const update = async (req, res) => {
  const { ten_ncc } = req.body;
  if (!ten_ncc) throw new ValidationError('Thiếu ten_ncc');

  const updated = await nhacungcapDao.update(req.params.ma_ncc, { ten_ncc });
  if (!updated) throw new NotFoundError('Không tìm thấy nhà cung cấp');
  res.json(updated);
};

// DELETE /api/nhacungcap/:ma_ncc - admin xóa (chặn nếu đã có lô liên quan)
const remove = async (req, res) => {
  try {
    const deleted = await nhacungcapDao.remove(req.params.ma_ncc);
    if (!deleted) throw new NotFoundError('Không tìm thấy nhà cung cấp');
    res.json({ message: 'Xóa nhà cung cấp thành công' });
  } catch (err) {
    // 23503 = vi phạm khóa ngoại (Postgres): nhà cung cấp còn được lô tham chiếu tới
    if (err.code === '23503') {
      throw new AppError(409, 'Không thể xóa: nhà cung cấp này đã được gán cho lô');
    }
    throw err;
  }
};

module.exports = { list, exportExcel, getByMa, create, update, remove };
