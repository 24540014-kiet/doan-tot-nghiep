// Controller báo cáo lựa: đọc req, validate, gọi DAO, trả res. Không chứa SQL.
// Với thao tác ghi nhiều bước (tạo / sửa / xóa), controller điều phối thứ tự các bước trong
// dao.withTransaction(...) - thứ tự kiểm tra quyết định thông báo lỗi người dùng thấy, đừng đảo.
const AppError = require('../utils/AppError');
const { NotFoundError, ValidationError } = AppError;
const { sendExcel } = require('../utils/excelExport');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { goiYLoi } = require('../utils/goiYLoi');
const baocaoDao = require('../dao/baocao.dao');
const loailoiDao = require('../dao/loailoi.dao');

// ================= Validate / chuẩn hóa payload (không đụng DB) =================

// Giờ làm việc: định dạng 24h "HH:MM" (00:00 - 23:59), KHÔNG dùng AM/PM.
const TIME_24H_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// Chuẩn hóa cặp giờ bắt đầu / kết thúc:
// - cho phép để trống CẢ HAI (báo cáo chưa có giờ -> không tính năng suất)
// - nếu nhập thì phải nhập đủ cả hai, đúng định dạng 24h, và kết thúc > bắt đầu
// - cùng ngày (không hỗ trợ ca qua đêm) -> so sánh chuỗi "HH:MM" là đủ
function normalizeGioLamViec(tg_bat_dau, tg_ket_thuc) {
  const bd = tg_bat_dau ? String(tg_bat_dau).trim().slice(0, 5) : '';
  const kt = tg_ket_thuc ? String(tg_ket_thuc).trim().slice(0, 5) : '';

  if (!bd && !kt) return { tg_bat_dau: null, tg_ket_thuc: null };

  if (!bd || !kt) {
    throw new ValidationError('Phải nhập cả giờ bắt đầu và giờ kết thúc, hoặc để trống cả hai');
  }
  if (!TIME_24H_RE.test(bd)) {
    throw new ValidationError('Giờ bắt đầu không hợp lệ, cần định dạng 24 giờ HH:MM (ví dụ 08:30)');
  }
  if (!TIME_24H_RE.test(kt)) {
    throw new ValidationError('Giờ kết thúc không hợp lệ, cần định dạng 24 giờ HH:MM (ví dụ 17:00)');
  }
  if (kt <= bd) {
    throw new ValidationError('Giờ kết thúc phải sau giờ bắt đầu (trong cùng một ngày)');
  }
  return { tg_bat_dau: bd, tg_ket_thuc: kt };
}

// Chuẩn hóa + validate payload nhập/sửa báo cáo
function parseReportBody(body) {
  const { ngay, lo_id, dat, hu_bo, tg_bat_dau, tg_ket_thuc, loi_nguoi_dung, la_lua_lai, ghi_chu, nhansu_ids } =
    body;

  if (!ngay) throw new ValidationError('Thiếu ngày');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ngay)) || Number.isNaN(Date.parse(ngay))) {
    throw new ValidationError('Ngày không hợp lệ (định dạng YYYY-MM-DD)');
  }
  if (!lo_id) throw new ValidationError('Thiếu lo_id');
  for (const [ten, giaTri] of [['dat', dat], ['hu_bo', hu_bo]]) {
    // chặn chữ ("abc") và "NaN" - PostgreSQL vẫn lưu được NaN, làm hỏng các phép cộng
    if (giaTri !== undefined && !Number.isFinite(Number(giaTri))) throw new ValidationError(`${ten} phải là số`);
  }
  if (dat !== undefined && Number(dat) < 0) throw new ValidationError('dat không được âm');
  if (hu_bo !== undefined && Number(hu_bo) < 0) throw new ValidationError('hu_bo không được âm');
  if (!Array.isArray(nhansu_ids) || nhansu_ids.length === 0) {
    throw new ValidationError('Phải chọn ít nhất 1 nhân viên tham gia');
  }

  const gio = normalizeGioLamViec(tg_bat_dau, tg_ket_thuc);

  return {
    ngay,
    lo_id,
    dat: dat ?? 0,
    hu_bo: hu_bo ?? 0,
    tg_bat_dau: gio.tg_bat_dau,
    tg_ket_thuc: gio.tg_ket_thuc,
    loi_nguoi_dung: loi_nguoi_dung || null,
    la_lua_lai: !!la_lua_lai,
    ghi_chu: ghi_chu || null,
    nhansu_ids: [...new Set(nhansu_ids.map(Number))],
    // hư bỏ chi tiết [{ loai_loi_id, so_luong }]: chỉ giữ dòng có số lượng > 0
    chi_tiet_loi: (Array.isArray(body.chi_tiet_loi) ? body.chi_tiet_loi : []).filter(
      (x) => Number(x?.loai_loi_id) > 0 && Number(x?.so_luong) > 0
    ),
  };
}

// ================= Kiểm tra nghiệp vụ (cần đọc DB qua DAO) =================

// Chuẩn hóa danh sách "nhân sự tham gia": chỉ giữ người có vai trò 'nhan_vien'.
// Admin / thủ kho KHÔNG được tính là người tham gia (họ chỉ là người đại diện nhập phiếu).
async function resolveNhanVienIds(rawIds) {
  const uniq = [...new Set((rawIds || []).map(Number).filter((n) => Number.isInteger(n)))];
  if (uniq.length === 0) throw new ValidationError('Phải chọn ít nhất 1 nhân viên tham gia');

  const found = await baocaoDao.findNhanSuByIds(uniq);
  if (found.length !== uniq.length) {
    throw new ValidationError('Một hoặc nhiều nhân sự được chọn không tồn tại');
  }

  const nhanVienIds = found.filter((r) => r.vai_tro === 'nhan_vien').map((r) => r.id);
  if (nhanVienIds.length === 0) {
    throw new ValidationError('Phải chọn ít nhất 1 nhân viên tham gia');
  }
  return nhanVienIds;
}

// Kiểm tra tổng tong_lua theo lo_id không vượt so_luong_lo.
// Loại trừ: báo cáo lựa lại, chính báo cáo đang sửa, VÀ báo cáo dính loại lỗi đặc biệt
// (phần đó coi như chưa lựa xong -> vẫn nằm trong "còn lại", khớp với con số ở danh mục lô).
async function checkCapacity(client, { lo_id, dat, hu_bo, la_lua_lai, excludeBaoCaoId }) {
  if (la_lua_lai) return; // báo cáo lựa lại không tính vào giới hạn so_luong_lo

  const lo = await baocaoDao.lockLoSoLuong(client, lo_id);
  if (!lo) throw new ValidationError('lo_id không tồn tại');
  const soLuongLo = Number(lo.so_luong_lo);

  const daLua = await baocaoDao.sumDaLuaChuan(client, lo_id, excludeBaoCaoId);
  const tongMoi = Number(dat) + Number(hu_bo);

  if (daLua + tongMoi > soLuongLo) {
    const conLai = soLuongLo - daLua;
    throw new ValidationError(
      `Vượt quá số lượng lô cho phép. Đã lựa ${daLua}/${soLuongLo}, chỉ còn lại ${conLai < 0 ? 0 : conLai}.`
    );
  }
}

// Kiểm tra quyền sửa/xóa: CHỈ admin luôn được; nhân viên VÀ thủ kho chỉ được với
// báo cáo của chính mình, trong ngày nhập
async function assertCanModify(req, baocaoId) {
  const bc = await baocaoDao.findModifyInfo(baocaoId);
  if (!bc) throw new NotFoundError('Không tìm thấy báo cáo');

  if (req.user.vai_tro === 'admin') return;

  if (bc.nguoi_nhap_id !== req.user.id) {
    throw new AppError(403, 'Bạn chỉ được sửa/xóa báo cáo do chính mình nhập');
  }
  if (!bc.la_hom_nay) {
    throw new AppError(403, 'Chỉ được sửa/xóa báo cáo trong ngày nhập');
  }
}

// Ghi lại danh sách nhân sự tham gia của 1 báo cáo (gọi trong transaction)
async function insertNhanSuList(client, baocaoId, nhansuIds) {
  for (const nhansuId of nhansuIds) {
    await baocaoDao.insertNhanSu(client, baocaoId, nhansuId);
  }
}

// Ghi hư bỏ chi tiết của 1 báo cáo (gọi trong transaction)
async function insertChiTietList(client, baocaoId, loId, chiTietLoi) {
  for (const item of chiTietLoi) {
    const ok = await baocaoDao.insertChiTietLoi(client, baocaoId, loId, item);
    if (!ok) throw new ValidationError('Loại lỗi chi tiết không thuộc vật tư của lô hoặc không dùng để tách hư bỏ');
  }
}

// Gắn goi_y_loi (AI gợi ý lỗi chuẩn) vào các báo cáo chưa gán. Chỉ là gợi ý, người dùng bấm mới gán.
async function themGoiYLoi(rows) {
  const chuaGan = rows.filter((r) => !r.loi_chuan_id && r.loi_nguoi_dung);
  if (chuaGan.length === 0) return;

  const dsMaVatTu = [...new Set(chuaGan.map((r) => r.ma_vat_tu))];
  const [dsLoi, cauDaGan] = await Promise.all([
    loailoiDao.findGanNhanByVatTu(dsMaVatTu),
    baocaoDao.findCauDaGanByVatTu(dsMaVatTu),
  ]);
  for (const r of chuaGan) {
    const cungVatTu = (x) => x.ma_vat_tu === r.ma_vat_tu;
    r.goi_y_loi = goiYLoi(r.loi_nguoi_dung, dsLoi.filter(cungVatTu), cauDaGan.filter(cungVatTu));
  }
}

// ================= Handlers =================

// GET /api/baocao - danh sách báo cáo, có lọc + phân trang (admin / thủ kho có thêm goi_y_loi)
const list = async (req, res) => {
  const { sort_by, sort_dir } = req.query;
  const { page, limit, offset } = getPagination(req.query);

  const { rows, total } = await baocaoDao.findPage({
    query: req.query,
    sort: { sort_by, sort_dir },
    limit,
    offset,
  });
  if (['admin', 'thu_kho'].includes(req.user.vai_tro)) await themGoiYLoi(rows);
  res.json({ data: rows, pagination: buildPaginationMeta({ page, limit, total }) });
};

// GET /api/baocao/export - xuất Excel theo cùng bộ lọc với danh sách (không phân trang, tối đa 20000 dòng)
const exportExcel = async (req, res) => {
  const found = await baocaoDao.findForExport(req.query);

  const rows = found.map((r) => ({
    ...r,
    nhansu_tham_gia: (r.nhansu_tham_gia || []).map((n) => n.ho_ten).join(', '),
    la_lua_lai: r.la_lua_lai ? 'Có' : 'Không',
    // năng suất trong CTE chưa làm tròn -> làm tròn 2 số ở đây, giữ kiểu số cho Excel
    nang_suat_8h: r.nang_suat_8h == null ? null : Math.round(Number(r.nang_suat_8h) * 100) / 100,
  }));

  await sendExcel(res, {
    sheetName: 'BaoCao',
    fileName: 'danh_sach_bao_cao',
    columns: [
      { header: 'ID', key: 'id', width: 8 },
      { header: 'Ngày', key: 'ngay', width: 14 },
      { header: 'Số lô', key: 'so_lo', width: 18 },
      { header: 'Mã vật tư', key: 'ma_vat_tu', width: 14 },
      { header: 'Tên vật tư', key: 'ten_vat_tu', width: 28 },
      { header: 'Đạt', key: 'dat', width: 12 },
      { header: 'Hư bỏ', key: 'hu_bo', width: 12 },
      { header: 'Tổng lựa', key: 'tong_lua', width: 12 },
      { header: 'Giờ bắt đầu', key: 'tg_bat_dau', width: 12 },
      { header: 'Giờ kết thúc', key: 'tg_ket_thuc', width: 12 },
      { header: 'Năng suất (quy 8h)', key: 'nang_suat_8h', width: 16 },
      { header: 'Người nhập', key: 'nguoi_nhap_ho_ten', width: 22 },
      { header: 'Nhân sự tham gia', key: 'nhansu_tham_gia', width: 35 },
      { header: 'Lỗi (người dùng nhập)', key: 'loi_nguoi_dung', width: 30 },
      { header: 'Lỗi chuẩn (admin gán)', key: 'loi_chuan_ten', width: 25 },
      { header: 'Lựa lại', key: 'la_lua_lai', width: 10 },
      { header: 'Ghi chú', key: 'ghi_chu', width: 30 },
    ],
    rows,
  });
};

// GET /api/baocao/:id
const getById = async (req, res) => {
  const baocao = await baocaoDao.findById(req.params.id);
  if (!baocao) throw new NotFoundError('Không tìm thấy báo cáo');
  res.json(baocao);
};

// POST /api/baocao - nhân viên nhập báo cáo (người đại diện = người đăng nhập)
const create = async (req, res) => {
  const payload = parseReportBody(req.body);

  // Người nhập là NHÂN VIÊN thì tự có mặt trong danh sách tham gia.
  // Admin / thủ kho nhập hộ thì không tự thêm (và cũng bị lọc ra ở resolveNhanVienIds).
  if (req.user.vai_tro === 'nhan_vien' && !payload.nhansu_ids.includes(req.user.id)) {
    payload.nhansu_ids.push(req.user.id);
  }

  payload.nhansu_ids = await resolveNhanVienIds(payload.nhansu_ids);

  const baocaoId = await baocaoDao.withTransaction(async (client) => {
    await checkCapacity(client, {
      lo_id: payload.lo_id,
      dat: payload.dat,
      hu_bo: payload.hu_bo,
      la_lua_lai: payload.la_lua_lai,
    });

    const id = await baocaoDao.insertBaoCao(client, payload, req.user.id);
    await insertNhanSuList(client, id, payload.nhansu_ids);
    await insertChiTietList(client, id, payload.lo_id, payload.chi_tiet_loi);
    return id;
  });

  res.status(201).json(await baocaoDao.findById(baocaoId));
};

// PUT /api/baocao/:id - sửa báo cáo.
// - loi_chuan_id: không sửa ở đây (dùng PATCH /:id/loi-chuan, admin & thủ kho).
// - loi_nguoi_dung: sửa được như mọi trường khác, miễn là còn quyền sửa phiếu
//   (nhân viên & thủ kho: phiếu của mình + trong ngày; admin: mọi lúc) - assertCanModify đã kiểm.
const update = async (req, res) => {
  const baocaoId = req.params.id;
  await assertCanModify(req, baocaoId);

  const payload = parseReportBody(req.body);
  payload.nhansu_ids = await resolveNhanVienIds(payload.nhansu_ids);

  await baocaoDao.withTransaction(async (client) => {
    await checkCapacity(client, {
      lo_id: payload.lo_id,
      dat: payload.dat,
      hu_bo: payload.hu_bo,
      la_lua_lai: payload.la_lua_lai,
      excludeBaoCaoId: baocaoId,
    });

    const updated = await baocaoDao.updateBaoCao(client, baocaoId, payload);
    if (!updated) throw new NotFoundError('Không tìm thấy báo cáo');

    await baocaoDao.deleteNhanSu(client, baocaoId);
    await insertNhanSuList(client, baocaoId, payload.nhansu_ids);

    await baocaoDao.deleteChiTietLoi(client, baocaoId);
    await insertChiTietList(client, baocaoId, payload.lo_id, payload.chi_tiet_loi);
  });

  res.json(await baocaoDao.findById(baocaoId));
};

// DELETE /api/baocao/:id
const remove = async (req, res) => {
  const baocaoId = req.params.id;
  await assertCanModify(req, baocaoId);

  await baocaoDao.withTransaction(async (client) => {
    await baocaoDao.deleteNhanSu(client, baocaoId);
    await baocaoDao.deleteBaoCao(client, baocaoId);
  });
  res.json({ message: 'Xóa báo cáo thành công' });
};

// PATCH /api/baocao/:id/loi-chuan - admin & thủ kho gán/sửa/gỡ nhãn lỗi chuẩn
const setLoiChuan = async (req, res) => {
  const { loi_chuan_id } = req.body;
  const baocaoId = req.params.id;

  const bc = await baocaoDao.findMaVatTuOfBaoCao(baocaoId);
  if (!bc) throw new NotFoundError('Không tìm thấy báo cáo');

  if (loi_chuan_id !== null && loi_chuan_id !== undefined) {
    const loaiLoi = await baocaoDao.findLoaiLoiMaVatTu(loi_chuan_id);
    if (!loaiLoi) throw new ValidationError('loi_chuan_id không tồn tại');
    if (loaiLoi.ma_vat_tu !== bc.ma_vat_tu) {
      throw new ValidationError('Loại lỗi này không thuộc vật tư của báo cáo');
    }
    if (loaiLoi.muc_dich === 'tach_hu_bo') {
      throw new ValidationError('Loại lỗi này chỉ dùng để tách hư bỏ, không gán làm lỗi chuẩn được');
    }
  }

  const updated = await baocaoDao.updateLoiChuan(baocaoId, loi_chuan_id ?? null);
  if (!updated) throw new NotFoundError('Không tìm thấy báo cáo');

  res.json(await baocaoDao.findById(baocaoId));
};

module.exports = { list, exportExcel, getById, create, update, remove, setLoiChuan };
