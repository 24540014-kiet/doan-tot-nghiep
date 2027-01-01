// Controller vật tư: đọc req, validate, gọi DAO, trả res. Không chứa SQL.
const AppError = require('../utils/AppError');
const { NotFoundError, ValidationError } = AppError;
const { sendExcel } = require('../utils/excelExport');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const vattuDao = require('../dao/vattu.dao');

// GET /api/vattu - danh sách vật tư (mọi người đăng nhập), phân trang + tìm kiếm + lọc theo loại
// ?search= tìm theo mã hoặc tên (ILIKE có dấu)
// ?loai= lọc đúng theo loại vật tư
// ?limit=<cao> để lấy full danh sách cho dropdown/select (mặc định 15/trang cho màn hình danh sách)
const list = async (req, res) => {
  const { search, loai, sort_by, sort_dir } = req.query;
  const { page, limit, offset } = getPagination(req.query);

  const { rows, total } = await vattuDao.findPage({
    search,
    loai,
    sort: { sort_by, sort_dir },
    limit,
    offset,
  });
  res.json({ data: rows, pagination: buildPaginationMeta({ page, limit, total }) });
};

// GET /api/vattu/loai-list - danh sách các "loại" khác nhau đang có (dùng đổ vào dropdown lọc)
const loaiList = async (req, res) => {
  res.json(await vattuDao.findDistinctLoai());
};

// GET /api/vattu/thu-kho-list - danh sách các "thủ kho" khác nhau đang có (dùng đổ vào dropdown
// lọc "Tên thủ kho" ở các trang báo cáo/lô/loại lỗi/dashboard - lọc theo mã vật tư nào đã khai
// thủ kho đó trong danh mục vật tư).
const thuKhoList = async (req, res) => {
  res.json(await vattuDao.findDistinctThuKho());
};

// GET /api/vattu/export
const exportExcel = async (req, res) => {
  const rows = await vattuDao.findAll();
  await sendExcel(res, {
    sheetName: 'VatTu',
    fileName: 'danh_muc_vat_tu',
    columns: [
      { header: 'Mã vật tư', key: 'ma_vat_tu', width: 15 },
      { header: 'Tên vật tư', key: 'ten_vat_tu', width: 40 },
      { header: 'Loại', key: 'loai', width: 20 },
      { header: 'Thủ kho', key: 'thu_kho', width: 20 },
    ],
    rows,
  });
};

// GET /api/vattu/:ma_vat_tu
const getByMa = async (req, res) => {
  const vattu = await vattuDao.findByMa(req.params.ma_vat_tu);
  if (!vattu) throw new NotFoundError('Không tìm thấy vật tư');
  res.json(vattu);
};

// POST /api/vattu - admin tạo vật tư mới
const create = async (req, res) => {
  const { ma_vat_tu, ten_vat_tu, loai, thu_kho } = req.body;
  if (!ma_vat_tu || !ten_vat_tu) {
    throw new ValidationError('Thiếu ma_vat_tu hoặc ten_vat_tu');
  }
  const existed = await vattuDao.findByMa(ma_vat_tu);
  if (existed) throw new AppError(409, 'Mã vật tư đã tồn tại');

  const created = await vattuDao.create({
    ma_vat_tu,
    ten_vat_tu,
    loai: loai || null,
    thu_kho: thu_kho || null,
  });
  res.status(201).json(created);
};

// PUT /api/vattu/:ma_vat_tu - admin sửa tên/loại/thủ kho vật tư
const update = async (req, res) => {
  const { ten_vat_tu, loai, thu_kho } = req.body;
  if (!ten_vat_tu) throw new ValidationError('Thiếu ten_vat_tu');

  const updated = await vattuDao.update(req.params.ma_vat_tu, {
    ten_vat_tu,
    loai: loai || null,
    thu_kho: thu_kho || null,
  });
  if (!updated) throw new NotFoundError('Không tìm thấy vật tư');
  res.json(updated);
};

// DELETE /api/vattu/:ma_vat_tu - admin xóa vật tư (chặn nếu đã có lô/danh mục lỗi liên quan)
const remove = async (req, res) => {
  try {
    const deleted = await vattuDao.remove(req.params.ma_vat_tu);
    if (!deleted) throw new NotFoundError('Không tìm thấy vật tư');
    res.json({ message: 'Xóa vật tư thành công' });
  } catch (err) {
    // 23503 = vi phạm khóa ngoại (Postgres): vật tư còn được lô / loại lỗi tham chiếu tới
    if (err.code === '23503') {
      throw new AppError(409, 'Không thể xóa: vật tư này đã có lô hoặc danh mục lỗi liên quan');
    }
    throw err;
  }
};

module.exports = {
  list,
  loaiList,
  thuKhoList,
  exportExcel,
  getByMa,
  create,
  update,
  remove,
};
