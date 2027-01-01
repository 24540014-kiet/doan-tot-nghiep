// Controller loại lỗi: đọc req, validate, gọi DAO, trả res. Không chứa SQL.
const AppError = require('../utils/AppError');
const { NotFoundError, ValidationError } = AppError;
const { sendExcel } = require('../utils/excelExport');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const loailoiDao = require('../dao/loailoi.dao');

const MUC_DICH_HOP_LE = ['gan_nhan', 'tach_hu_bo', 'ca_hai'];
const MUC_DICH_LABEL = { gan_nhan: 'Gán nhãn', tach_hu_bo: 'Tách hư bỏ', ca_hai: 'Cả hai' };

function chuanHoaMucDich(v) {
  if (v === undefined || v === null || v === '') return 'gan_nhan';
  if (!MUC_DICH_HOP_LE.includes(v)) {
    throw new ValidationError("muc_dich phải là 'gan_nhan', 'tach_hu_bo' hoặc 'ca_hai'");
  }
  return v;
}

// GET /api/loailoi?ma_vat_tu=xxx - phân trang (mặc định 15/trang)
const list = async (req, res) => {
  const { ma_vat_tu, thu_kho, sort_by, sort_dir } = req.query;
  const { page, limit, offset } = getPagination(req.query);

  const { rows, total } = await loailoiDao.findPage({
    ma_vat_tu,
    thu_kho,
    sort: { sort_by, sort_dir },
    limit,
    offset,
  });
  res.json({ data: rows, pagination: buildPaginationMeta({ page, limit, total }) });
};

// GET /api/loailoi/export
const exportExcel = async (req, res) => {
  const found = await loailoiDao.findAll();
  await sendExcel(res, {
    sheetName: 'LoaiLoi',
    fileName: 'danh_muc_loi',
    columns: [
      { header: 'ID', key: 'id', width: 8 },
      { header: 'Mã vật tư', key: 'ma_vat_tu', width: 15 },
      { header: 'Tên vật tư', key: 'ten_vat_tu', width: 30 },
      { header: 'Tên lỗi', key: 'ten_loi', width: 35 },
      { header: 'Lỗi đặc biệt', key: '_dac_biet_txt', width: 12 },
      { header: 'Mục đích', key: '_muc_dich_txt', width: 16 },
    ],
    rows: found.map((r) => ({
      ...r,
      _dac_biet_txt: r.la_loi_dac_biet ? 'Có' : '',
      _muc_dich_txt: MUC_DICH_LABEL[r.muc_dich] || r.muc_dich,
    })),
  });
};

// GET /api/loailoi/:id/tac-dong - xem trước hệ quả nếu đổi mục đích loại lỗi này.
//  - so_bao_cao_chi_tiet / tong_so_luong_chi_tiet: khi chuyển sang 'gan_nhan' -> xóa bấy nhiêu
//    dòng hư bỏ chi tiết (số nhân viên đã nhập).
//  - so_bao_cao_gan_nhan: khi chuyển sang 'tach_hu_bo' -> gỡ nhãn lỗi chuẩn ở bấy nhiêu báo cáo.
const tacDong = async (req, res) => {
  res.json(await loailoiDao.countTacDong(req.params.id));
};

// GET /api/loailoi/:id
const getById = async (req, res) => {
  const loaiLoi = await loailoiDao.findById(req.params.id);
  if (!loaiLoi) throw new NotFoundError('Không tìm thấy loại lỗi');
  res.json(loaiLoi);
};

// POST /api/loailoi - tạo loại lỗi mới cho 1 vật tư
const create = async (req, res) => {
  const { ma_vat_tu, ten_loi, la_loi_dac_biet = false } = req.body;
  if (!ma_vat_tu || !ten_loi) {
    throw new ValidationError('Thiếu ma_vat_tu hoặc ten_loi');
  }
  // Lỗi đặc biệt luôn khóa muc_dich = 'gan_nhan': thao tác nội bộ, báo cáo gọi đích
  // danh, và cơ chế loại khỏi tổng lô chạy theo nhãn lỗi chuẩn.
  const muc_dich = la_loi_dac_biet ? 'gan_nhan' : chuanHoaMucDich(req.body.muc_dich);
  if (!(await loailoiDao.vatTuExists(ma_vat_tu))) {
    throw new ValidationError('Mã vật tư không tồn tại');
  }

  const created = await loailoiDao.create({
    ma_vat_tu,
    ten_loi,
    la_loi_dac_biet: !!la_loi_dac_biet,
    muc_dich,
  });
  res.status(201).json(created);
};

// PUT /api/loailoi/:id - sửa.
// Nếu đổi mục đích thì DAO tự dọn dữ liệu liên quan trong cùng transaction (xem updateWithCleanup).
const update = async (req, res) => {
  const { ten_loi, la_loi_dac_biet } = req.body;
  if (!ten_loi) throw new ValidationError('Thiếu ten_loi');
  const muc_dich = req.body.muc_dich === undefined ? null : chuanHoaMucDich(req.body.muc_dich);

  const done = await loailoiDao.updateWithCleanup(
    req.params.id,
    { ten_loi, la_loi_dac_biet: la_loi_dac_biet ?? null, muc_dich }
  );
  if (!done) throw new NotFoundError('Không tìm thấy loại lỗi');

  res.json({
    ...done.loaiLoi,
    _go_nhan_loi_chuan: done.go_nhan,
    _go_chi_tiet_hu_bo: done.go_chi_tiet,
  });
};

// DELETE /api/loailoi/:id - xóa (chặn nếu đã có báo cáo đang gán nhãn lỗi này)
const remove = async (req, res) => {
  try {
    const deleted = await loailoiDao.remove(req.params.id);
    if (!deleted) throw new NotFoundError('Không tìm thấy loại lỗi');
    res.json({ message: 'Xóa loại lỗi thành công' });
  } catch (err) {
    // 23503 = vi phạm khóa ngoại (Postgres): loại lỗi còn được báo cáo tham chiếu tới
    if (err.code === '23503') {
      throw new AppError(
        409,
        'Không thể xóa: loại lỗi này đang được dùng ở báo cáo (nhãn lỗi chuẩn hoặc hư bỏ chi tiết). Hãy gỡ ở các báo cáo liên quan trước.'
      );
    }
    throw err;
  }
};

module.exports = { list, exportExcel, tacDong, getById, create, update, remove };
