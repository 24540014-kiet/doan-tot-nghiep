// Controller lô: đọc req, validate, gọi DAO, trả res. Không chứa SQL.
const AppError = require('../utils/AppError');
const { NotFoundError, ValidationError } = AppError;
const { sendExcel } = require('../utils/excelExport');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { dacBietToText } = require('../utils/loiDacBiet');
const loDao = require('../dao/lo.dao');

// Kiểm tra dùng chung cho tạo / sửa lô: field bắt buộc, số lượng không âm, vật tư + NCC phải tồn tại
async function validateLoBody({ so_lo, ma_vat_tu, so_luong_lo, ma_ncc }) {
  if (!so_lo || !ma_vat_tu) {
    throw new ValidationError('Thiếu so_lo hoặc ma_vat_tu');
  }
  if (so_luong_lo !== undefined && !Number.isFinite(Number(so_luong_lo))) {
    throw new ValidationError('so_luong_lo phải là số');
  }
  if (so_luong_lo !== undefined && Number(so_luong_lo) < 0) {
    throw new ValidationError('so_luong_lo không được âm');
  }
  if (!(await loDao.vatTuExists(ma_vat_tu))) {
    throw new ValidationError('Mã vật tư không tồn tại');
  }
  if (ma_ncc && !(await loDao.nccExists(ma_ncc))) {
    throw new ValidationError('Mã nhà cung cấp không tồn tại');
  }
}

// GET /api/lo - danh sách lô, lọc theo ma_vat_tu / so_lo / thu_kho, phân trang (mặc định 15/trang)
const list = async (req, res) => {
  const { ma_vat_tu, so_lo, thu_kho, sort_by, sort_dir } = req.query;
  const { page, limit, offset } = getPagination(req.query);

  const { rows, total } = await loDao.findPage({
    ma_vat_tu,
    so_lo,
    thu_kho,
    sort: { sort_by, sort_dir },
    limit,
    offset,
  });
  res.json({ data: rows, pagination: buildPaginationMeta({ page, limit, total }) });
};

// GET /api/lo/export
const exportExcel = async (req, res) => {
  const found = await loDao.findAll();
  const rows = found.map((r) => ({
    ...r,
    _dac_biet_txt: dacBietToText(r.da_lua_dac_biet),
  }));
  await sendExcel(res, {
    sheetName: 'Lo',
    fileName: 'danh_sach_lo',
    columns: [
      { header: 'ID', key: 'id', width: 8 },
      { header: 'Số lô', key: 'so_lo', width: 20 },
      { header: 'Mã vật tư', key: 'ma_vat_tu', width: 15 },
      { header: 'Tên vật tư', key: 'ten_vat_tu', width: 30 },
      { header: 'Ngày sản xuất', key: 'ngay_san_xuat', width: 18 },
      { header: 'Nhà cung cấp', key: 'ten_ncc', width: 25 },
      { header: 'Số lượng lô', key: 'so_luong_lo', width: 15 },
      { header: 'Đã lựa (không tính lỗi đặc biệt)', key: 'da_lua', width: 22 },
      { header: 'Lỗi đặc biệt (chi tiết)', key: '_dac_biet_txt', width: 32 },
      { header: 'Còn lại', key: 'con_lai', width: 15 },
    ],
    rows,
  });
};

// GET /api/lo/:id
const getById = async (req, res) => {
  const lo = await loDao.findById(req.params.id);
  if (!lo) throw new NotFoundError('Không tìm thấy lô');
  res.json(lo);
};

// POST /api/lo - admin / thủ kho tạo lô mới
const create = async (req, res) => {
  const { so_lo, ma_vat_tu, ngay_san_xuat, so_luong_lo, ma_ncc } = req.body;
  await validateLoBody({ so_lo, ma_vat_tu, so_luong_lo, ma_ncc });

  const created = await loDao.create({
    so_lo,
    ma_vat_tu,
    ngay_san_xuat: ngay_san_xuat || null,
    so_luong_lo: so_luong_lo ?? 0,
    ma_ncc: ma_ncc || null,
  });
  res.status(201).json(created);
};

// PUT /api/lo/:id - admin / thủ kho sửa lô
const update = async (req, res) => {
  const { so_lo, ma_vat_tu, ngay_san_xuat, so_luong_lo, ma_ncc } = req.body;
  await validateLoBody({ so_lo, ma_vat_tu, so_luong_lo, ma_ncc });

  // Lỗi chuẩn và hư bỏ chi tiết của báo cáo gắn với vật tư -> lô đã có báo cáo thì không cho đổi vật tư.
  if (await loDao.doiVatTuKhiCoBaoCao(req.params.id, ma_vat_tu)) {
    throw new AppError(409, 'Lô đã có báo cáo, không thể đổi vật tư');
  }

  // Không cho hạ so_luong_lo xuống thấp hơn số đã lựa thực tế (tránh dữ liệu vô lý).
  // Dùng "đã lựa" CHUẨN (đã trừ lỗi đặc biệt) cho khớp con số hiển thị trong danh mục lô.
  const daLua = await loDao.sumDaLuaChuan(req.params.id);
  if (so_luong_lo !== undefined && Number(so_luong_lo) < daLua) {
    throw new ValidationError(
      `so_luong_lo (${so_luong_lo}) không được nhỏ hơn số đã lựa hiện tại (${daLua})`
    );
  }

  const updated = await loDao.update(req.params.id, {
    so_lo,
    ma_vat_tu,
    ngay_san_xuat: ngay_san_xuat || null,
    so_luong_lo,
    ma_ncc: ma_ncc || null,
  });
  if (!updated) throw new NotFoundError('Không tìm thấy lô');
  res.json(updated);
};

// DELETE /api/lo/:id - admin / thủ kho xóa lô (chặn nếu đã có báo cáo liên quan)
const remove = async (req, res) => {
  try {
    const deleted = await loDao.remove(req.params.id);
    if (!deleted) throw new NotFoundError('Không tìm thấy lô');
    res.json({ message: 'Xóa lô thành công' });
  } catch (err) {
    // 23503 = vi phạm khóa ngoại (Postgres): lô còn được báo cáo tham chiếu tới
    if (err.code === '23503') {
      throw new AppError(409, 'Không thể xóa: lô này đã có báo cáo liên quan');
    }
    throw err;
  }
};

module.exports = { list, exportExcel, getById, create, update, remove };
