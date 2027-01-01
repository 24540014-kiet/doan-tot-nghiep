// Controller dashboard: gọi DAO lấy dòng thô, rồi tính summary / sort / phân trang mảng /
// định dạng Excel. Không chứa SQL.
const { sendExcel } = require('../utils/excelExport');
const { paginateArray } = require('../utils/pagination');
const { sortRows } = require('../utils/sort');
const { dacBietToText } = require('../utils/loiDacBiet');
const dashboardDao = require('../dao/dashboard.dao');

const { SORT } = dashboardDao;

const sumBy = (rows, field) => rows.reduce((s, r) => s + Number(r[field] || 0), 0);

// ================= 1. THEO NHÂN SỰ =================
const theoNhanSu = async (req, res) => {
  const found = await dashboardDao.findTheoNhanSu(req.query);
  // summary tinh tren TOAN BO ket qua da loc (khong phai chi trang hien tai) de cac the thong ke luon dung
  const nangSuatValues = found.map((r) => r.nang_suat_tb).filter((v) => v != null).map(Number);
  const summary = {
    tong_bao_cao: found.reduce((s, r) => s + Number(r.so_bao_cao), 0),
    nang_suat_cao_nhat: nangSuatValues.length ? Math.max(...nangSuatValues) : null,
  };
  const rows = sortRows(found, req.query, SORT.theoNhanSu);
  res.json({ ...paginateArray(rows, req.query), summary });
};

const theoNhanSuExport = async (req, res) => {
  const rows = await dashboardDao.findTheoNhanSu(req.query);
  await sendExcel(res, {
    sheetName: 'NangSuatNhanSu',
    fileName: 'dashboard_nang_suat_theo_nhan_su',
    columns: [
      { header: 'ID', key: 'nhansu_id', width: 8 },
      { header: 'Họ tên', key: 'ho_ten', width: 28 },
      { header: 'Số báo cáo', key: 'so_bao_cao', width: 14 },
      { header: 'Năng suất TB (8h)', key: 'nang_suat_tb', width: 18 },
    ],
    rows,
  });
};

// GET /api/dashboard/nhansu/vattu - breakdown theo vật tư cho từng nhân sự
// (loc nguoc: chon vat tu/lo o filter chinh se chi con nhung nhan su co lam vat tu/lo do)
const nhanSuVatTu = async (req, res) => {
  const found = await dashboardDao.findNhanSuVatTuBreakdown(req.query);
  const rows = sortRows(found, req.query, SORT.nhanSuBreakdown);
  res.json(paginateArray(rows, req.query));
};

const nhanSuVatTuExport = async (req, res) => {
  const rows = await dashboardDao.findNhanSuVatTuBreakdown(req.query);
  await sendExcel(res, {
    sheetName: 'NhanSuTheoVatTu',
    fileName: 'dashboard_nhan_su_theo_vat_tu',
    columns: [
      { header: 'Nhân sự', key: 'ho_ten', width: 24 },
      { header: 'Mã vật tư', key: 'ma_vat_tu', width: 14 },
      { header: 'Tên vật tư', key: 'ten_vat_tu', width: 30 },
      { header: 'Nhà cung cấp', key: 'ten_ncc', width: 22 },
      { header: 'Số báo cáo', key: 'so_bao_cao', width: 14 },
      { header: 'Năng suất TB (8h)', key: 'nang_suat_tb', width: 18 },
    ],
    rows,
  });
};

// ================= 3. THEO LÔ =================
const theoLo = async (req, res) => {
  const found = await dashboardDao.findTheoLo(req.query);
  const rows = sortRows(found, req.query, SORT.lo);
  res.json(paginateArray(rows, req.query));
};

// Bảng chi tiết: từng báo cáo LỰA CHÍNH của 1 lô đã bấm (popup "Xem" ở Dashboard tiến độ theo lô)
const loChiTiet = async (req, res) => {
  const rows = await dashboardDao.findLoChiTiet(req.query.lo_id);
  res.json({ data: rows });
};

const theoLoExport = async (req, res) => {
  const found = await dashboardDao.findTheoLo(req.query);
  const rows = found.map((r) => ({
    ...r,
    _dac_biet_txt: dacBietToText(r.da_lua_dac_biet),
  }));
  await sendExcel(res, {
    sheetName: 'NangSuatLo',
    fileName: 'dashboard_nang_suat_theo_lo',
    columns: [
      { header: 'ID lô', key: 'lo_id', width: 8 },
      { header: 'Số lô', key: 'so_lo', width: 18 },
      { header: 'Mã vật tư', key: 'ma_vat_tu', width: 14 },
      { header: 'Tên vật tư', key: 'ten_vat_tu', width: 28 },
      { header: 'Ngày sản xuất', key: 'ngay_san_xuat', width: 16 },
      { header: 'Nhà cung cấp', key: 'ten_ncc', width: 22 },
      { header: 'Số lượng lô', key: 'so_luong_lo', width: 14 },
      { header: 'Đã lựa (không tính lỗi đặc biệt)', key: 'da_lua', width: 22 },
      { header: 'Lỗi đặc biệt (chi tiết)', key: '_dac_biet_txt', width: 32 },
      { header: 'Còn lại', key: 'con_lai', width: 14 },
      { header: 'Số báo cáo', key: 'so_bao_cao', width: 14 },
      { header: 'Năng suất TB (8h)', key: 'nang_suat_tb', width: 18 },
    ],
    rows,
  });
};

// ================= 4. BÁO CÔNG (GIỜ LÀM) THEO LÔ =================
const baoCongLo = async (req, res) => {
  const found = await dashboardDao.findBaoCongTheoLo(req.query);
  // summary tính trên TOÀN BỘ kết quả đã lọc (không chỉ trang hiện tại) - tính trước khi sort
  const summary = {
    so_lo: found.length,
    tong_gio_lam: sumBy(found, 'tong_gio_lam'),
    gio_thuong: sumBy(found, 'gio_thuong'),
    gio_dac_biet: sumBy(found, 'gio_dac_biet'),
    tong_bao_cao: sumBy(found, 'so_bao_cao'),
  };
  const rows = sortRows(found, req.query, SORT.baocongLo);
  res.json({ ...paginateArray(rows, req.query), summary });
};

const baoCongLoExport = async (req, res) => {
  const found = await dashboardDao.findBaoCongTheoLo(req.query);
  // Xuất phẳng: mỗi dòng = 1 (lô × người), tách giờ lỗi thường / lỗi đặc biệt.
  const rows = [];
  for (const lo of found) {
    const ct = lo.chi_tiet_nguoi || [];
    const base = {
      ma_vat_tu: lo.ma_vat_tu, ten_vat_tu: lo.ten_vat_tu, so_lo: lo.so_lo, ten_ncc: lo.ten_ncc,
      lo_gio_thuong: lo.gio_thuong, lo_gio_dac_biet: lo.gio_dac_biet, lo_tong_gio: lo.tong_gio_lam,
    };
    if (ct.length === 0) {
      rows.push({ ...base, ho_ten: '', so_bao_cao: lo.so_bao_cao, gio_thuong: null, gio_dac_biet: null, gio: null });
    } else {
      for (const p of ct) {
        rows.push({
          ...base, ho_ten: p.ho_ten, so_bao_cao: p.so_bao_cao,
          gio_thuong: p.gio_thuong, gio_dac_biet: p.gio_dac_biet, gio: p.gio,
        });
      }
    }
  }
  await sendExcel(res, {
    sheetName: 'BaoCongTheoLo',
    fileName: 'bao_cong_theo_lo',
    columns: [
      { header: 'Mã vật tư', key: 'ma_vat_tu', width: 14 },
      { header: 'Tên vật tư', key: 'ten_vat_tu', width: 28 },
      { header: 'Số lô', key: 'so_lo', width: 18 },
      { header: 'Nhà cung cấp', key: 'ten_ncc', width: 22 },
      { header: 'Họ tên', key: 'ho_ten', width: 20 },
      { header: 'Số báo cáo', key: 'so_bao_cao', width: 12 },
      { header: 'Giờ lỗi thường (người)', key: 'gio_thuong', width: 20 },
      { header: 'Giờ lỗi đặc biệt (người)', key: 'gio_dac_biet', width: 20 },
      { header: 'Giờ tổng (người)', key: 'gio', width: 16 },
      { header: 'Lô: giờ lỗi thường', key: 'lo_gio_thuong', width: 18 },
      { header: 'Lô: giờ lỗi đặc biệt', key: 'lo_gio_dac_biet', width: 18 },
      { header: 'Lô: tổng giờ', key: 'lo_tong_gio', width: 14 },
    ],
    rows,
  });
};

// ================= 6. SẢN LƯỢNG & HƯ BỎ (theo lô) =================
function huBoSummary(rows) {
  const hu = sumBy(rows, 'tong_hu_bo');
  const lua = sumBy(rows, 'tong_lua');
  return {
    so_lo: rows.length,
    so_bao_cao: sumBy(rows, 'so_bao_cao'),
    tong_dat: sumBy(rows, 'tong_dat'),
    tong_hu_bo: hu,
    tong_lua: lua,
    ty_le_hu_bo_pct: lua > 0 ? Math.round((hu / lua) * 10000) / 100 : null,
  };
}

const huBo = async (req, res) => {
  const found = await dashboardDao.findHuBo(req.query);
  const rows = sortRows(found, req.query, SORT.huBo);
  res.json({
    ...paginateArray(rows, req.query),
    summary: huBoSummary(found),
  });
};

const huBoChiTiet = async (req, res) => {
  res.json({
    data: await dashboardDao.findHuBoChiTiet(req.query),
    theo_loi: await dashboardDao.findHuBoTheoLoi(req.query),
  });
};

const huBoExport = async (req, res) => {
  const rows = await dashboardDao.findHuBo(req.query);

  await sendExcel(res, {
    sheetName: 'HuBo',
    fileName: 'dashboard_hu_bo',
    columns: [
      { header: 'Mã vật tư', key: 'ma_vat_tu', width: 14 },
      { header: 'Tên vật tư', key: 'ten_vat_tu', width: 34 },
      { header: 'Số lô', key: 'so_lo', width: 16 },
      { header: 'Nhà cung cấp', key: 'ten_ncc', width: 26 },
      { header: 'Số báo cáo', key: 'so_bao_cao', width: 12 },
      { header: 'Tổng đạt', key: 'tong_dat', width: 14 },
      { header: 'Tổng hư bỏ', key: 'tong_hu_bo', width: 14 },
      { header: 'Tổng lựa', key: 'tong_lua', width: 14 },
      { header: 'Tỷ lệ hư bỏ (%)', key: 'ty_le_hu_bo_pct', width: 16 },
    ],
    rows,
  });
};

module.exports = {
  theoNhanSu,
  theoNhanSuExport,
  nhanSuVatTu,
  nhanSuVatTuExport,
  theoLo,
  loChiTiet,
  theoLoExport,
  baoCongLo,
  baoCongLoExport,
  huBo,
  huBoChiTiet,
  huBoExport,
};
