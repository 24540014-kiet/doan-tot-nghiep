// DAO dashboard: nơi DUY NHẤT chứa SQL của các báo cáo tổng hợp (năng suất, tiến độ lô, báo công,
// hư bỏ). Mỗi hàm find* chạy 1 (hoặc vài) query rồi trả về các dòng thô;
// summary / sort / phân trang mảng / định dạng Excel do controller làm.
const pool = require('../db');
const { BC_CALC_CTE } = require('../utils/productivity');
const { LO_DA_LUA_JOIN } = require('../utils/loiDacBiet');

// whitelist cột được phép sort cho từng bảng dashboard - key khớp field FE nhận trong result.data.
// Giá trị là TÊN FIELD trong dòng kết quả (sortRows sắp xếp mảng JS, không nhét vào SQL).
const SORT = {
  lo: { ma_vat_tu: 'ma_vat_tu', so_lo: 'so_lo', so_luong_lo: 'so_luong_lo', da_lua: 'da_lua', con_lai: 'con_lai', so_bao_cao: 'so_bao_cao' },
  baocongLo: { ma_vat_tu: 'ma_vat_tu', so_lo: 'so_lo', so_luong_lo: 'so_luong_lo', tong_gio_lam: 'tong_gio_lam', gio_thuong: 'gio_thuong', gio_dac_biet: 'gio_dac_biet' },
  huBo: { ma_vat_tu: 'ma_vat_tu', so_lo: 'so_lo', so_luong_lo: 'so_luong_lo', tong_hu_bo: 'tong_hu_bo', ty_le_hu_bo_pct: 'ty_le_hu_bo_pct' },
  theoNhanSu: { ho_ten: 'ho_ten', so_bao_cao: 'so_bao_cao', nang_suat_tb: 'nang_suat_tb' },
  nhanSuBreakdown: { ho_ten: 'ho_ten', ma_vat_tu: 'ma_vat_tu', ten_vat_tu: 'ten_vat_tu', so_lo: 'so_lo', ten_ncc: 'ten_ncc', ten_loi: 'ten_loi', so_bao_cao: 'so_bao_cao', nang_suat_tb: 'nang_suat_tb' },
};

// la_lua_lai: 'false' (mặc định, loại báo cáo lựa lại - đúng "dashboard chính"),
// 'true' (chỉ báo cáo lựa lại), 'all' (gộp cả hai)
function laLuaLaiClause(query, params, alias = 'bcns') {
  const val = query.la_lua_lai;
  if (val === 'all') return '';
  params.push(val === 'true');
  return `AND ${alias}.la_lua_lai = $${params.length}`;
}

function dateRangeClause(query, params, alias = 'bcns') {
  let clause = '';
  if (query.tu_ngay) {
    params.push(query.tu_ngay);
    clause += ` AND ${alias}.ngay >= $${params.length}`;
  }
  if (query.den_ngay) {
    params.push(query.den_ngay);
    clause += ` AND ${alias}.ngay <= $${params.length}`;
  }
  return clause;
}

// ================= 1. DASHBOARD THEO NHÂN SỰ =================
function buildTheoNhanSuQuery(query) {
  const params = [];
  let where = 'WHERE 1=1';
  where += ` ${laLuaLaiClause(query, params)}`;
  where += dateRangeClause(query, params);
  if (query.ma_vat_tu) {
    params.push(query.ma_vat_tu);
    where += ` AND l.ma_vat_tu = $${params.length}`;
  }
  if (query.lo_id) {
    params.push(query.lo_id);
    where += ` AND bcns.lo_id = $${params.length}`;
  }
  if (query.nhansu_id) {
    params.push(query.nhansu_id);
    where += ` AND ns.id = $${params.length}`;
  }
  if (query.loi_chuan_id) {
    params.push(query.loi_chuan_id);
    where += ` AND bcns.loi_chuan_id = $${params.length}`;
  }
  if (query.ma_ncc) {
    params.push(query.ma_ncc);
    where += ` AND l.ma_ncc = $${params.length}`;
  }

  const sql = `
    ${BC_CALC_CTE}
    SELECT
      ns.id AS nhansu_id, ns.ho_ten,
      COUNT(*) AS so_bao_cao,
      ROUND(AVG(bcns.nang_suat_8h)::numeric, 2) AS nang_suat_tb
    FROM bc_nang_suat bcns
    JOIN Lo l ON l.id = bcns.lo_id
    JOIN BaoCao_NhanSu bn ON bn.baocao_id = bcns.id
    JOIN NhanSu ns ON ns.id = bn.nhansu_id
    ${where}
    GROUP BY ns.id, ns.ho_ten
    ORDER BY nang_suat_tb DESC NULLS LAST
  `;
  return { sql, params };
}

// 1b. Breakdown theo vật tư + lô + loại lỗi CHO TỪNG nhân sự
// Moi dong = 1 nhan su + 1 vat tu + 1 lo + 1 loai loi cu the (khong gop nhieu lo/loi lai).
// Loc nguoc: chon vat tu/lo/nhan su o filter chinh -> bang nay va bang chinh deu chi con
// nhung gi khop dieu kien, kem so lieu tuong ung.
function buildNhanSuVatTuBreakdownQuery(query) {
  const params = [];
  let where = 'WHERE 1=1';
  where += ` ${laLuaLaiClause(query, params)}`;
  where += dateRangeClause(query, params);
  if (query.ma_vat_tu) {
    params.push(query.ma_vat_tu);
    where += ` AND l.ma_vat_tu = $${params.length}`;
  }
  if (query.lo_id) {
    params.push(query.lo_id);
    where += ` AND bcns.lo_id = $${params.length}`;
  }
  if (query.nhansu_id) {
    params.push(query.nhansu_id);
    where += ` AND ns.id = $${params.length}`;
  }
  if (query.loi_chuan_id) {
    params.push(query.loi_chuan_id);
    where += ` AND bcns.loi_chuan_id = $${params.length}`;
  }
  if (query.ma_ncc) {
    params.push(query.ma_ncc);
    where += ` AND l.ma_ncc = $${params.length}`;
  }

  const sql = `
    ${BC_CALC_CTE}
    SELECT
      ns.id AS nhansu_id, ns.ho_ten,
      v.ma_vat_tu, v.ten_vat_tu,
      l.id AS lo_id, l.so_lo,
      n.ten_ncc,
      COALESCE(ll.id, 0) AS loi_chuan_id,
      COALESCE(ll.ten_loi, 'Chưa gán nhãn') AS ten_loi,
      COUNT(*) AS so_bao_cao,
      ROUND(AVG(bcns.nang_suat_8h)::numeric, 2) AS nang_suat_tb
    FROM bc_nang_suat bcns
    JOIN Lo l ON l.id = bcns.lo_id
    JOIN VatTu v ON v.ma_vat_tu = l.ma_vat_tu
    LEFT JOIN NhaCungCap n ON n.ma_ncc = l.ma_ncc
    LEFT JOIN LoaiLoi ll ON ll.id = bcns.loi_chuan_id
    JOIN BaoCao_NhanSu bn ON bn.baocao_id = bcns.id
    JOIN NhanSu ns ON ns.id = bn.nhansu_id
    ${where}
    GROUP BY ns.id, ns.ho_ten, v.ma_vat_tu, v.ten_vat_tu, l.id, l.so_lo, n.ten_ncc, ll.id, ll.ten_loi
    ORDER BY ns.ho_ten ASC, v.ma_vat_tu ASC, l.so_lo ASC, so_bao_cao DESC
  `;
  return { sql, params };
}

// ================= 3. DASHBOARD THEO LÔ =================
function buildTheoLoQuery(query) {
  // Tiến độ theo lô = TOÀN BỘ lịch sử của lô (không lọc ngày), CHỈ báo cáo lựa chính -
  // giống Báo công / Sản lượng & hư bỏ. "Đã lựa / còn lại" vốn đã xuyên suốt (LO_DA_LUA_JOIN);
  // ở đây thêm số báo cáo + năng suất TB cũng tính trên toàn bộ lô, chỉ lựa chính.
  const outerParams = [];
  const aggWhere = 'WHERE bcns.la_lua_lai = FALSE';
  let outerWhere = 'WHERE 1=1';
  if (query.ma_vat_tu) {
    outerParams.push(query.ma_vat_tu);
    outerWhere += ` AND l.ma_vat_tu = $${outerParams.length}`;
  }
  if (query.lo_id) {
    outerParams.push(query.lo_id);
    outerWhere += ` AND l.id = $${outerParams.length}`;
  }
  if (query.ma_ncc) {
    outerParams.push(query.ma_ncc);
    outerWhere += ` AND l.ma_ncc = $${outerParams.length}`;
  }
  if (query.thu_kho) {
    outerParams.push(query.thu_kho);
    outerWhere += ` AND v.thu_kho = $${outerParams.length}`;
  }

  const sql = `
    ${BC_CALC_CTE}
    SELECT
      l.id AS lo_id, l.so_lo, l.ma_vat_tu, v.ten_vat_tu, l.ngay_san_xuat, l.so_luong_lo,
      n.ten_ncc,
      COALESCE(dl.da_lua, 0) AS da_lua,
      COALESCE(dl.da_lua_dac_biet, '[]') AS da_lua_dac_biet,
      l.so_luong_lo - COALESCE(dl.da_lua, 0) AS con_lai,
      COALESCE(agg.so_bao_cao, 0) AS so_bao_cao,
      agg.nang_suat_tb
    FROM Lo l
    JOIN VatTu v ON v.ma_vat_tu = l.ma_vat_tu
    LEFT JOIN NhaCungCap n ON n.ma_ncc = l.ma_ncc
    ${LO_DA_LUA_JOIN}
    LEFT JOIN (
      SELECT lo_id, COUNT(*) AS so_bao_cao, ROUND(AVG(nang_suat_8h)::numeric, 2) AS nang_suat_tb
      FROM bc_nang_suat bcns
      ${aggWhere}
      GROUP BY lo_id
    ) agg ON agg.lo_id = l.id
    ${outerWhere}
    ORDER BY l.id DESC
  `;
  return { sql, params: outerParams };
}

// Bảng chi tiết: từng báo cáo LỰA CHÍNH của 1 lô đã bấm (gồm cả báo cáo lỗi đặc biệt,
// có đánh dấu). Dùng cho popup "Xem" ở Dashboard tiến độ theo lô.
const LO_CHI_TIET_SQL = `
      ${BC_CALC_CTE}
      SELECT
        bcns.id, bcns.ngay, bcns.dat, bcns.hu_bo, bcns.tong_lua, bcns.la_lua_lai,
        bcns.nang_suat_8h,
        COALESCE(ll.ten_loi, bcns.loi_nguoi_dung) AS ten_loi,
        (ll.ten_loi IS NOT NULL) AS da_gan_nhan,
        COALESCE(ll.la_loi_dac_biet, FALSE) AS la_loi_dac_biet,
        (
          SELECT string_agg(n2.ho_ten, ', ' ORDER BY n2.ho_ten)
          FROM BaoCao_NhanSu bn2 JOIN NhanSu n2 ON n2.id = bn2.nhansu_id
          WHERE bn2.baocao_id = bcns.id
        ) AS nhan_su_tham_gia
      FROM bc_nang_suat bcns
      LEFT JOIN LoaiLoi ll ON ll.id = bcns.loi_chuan_id
      WHERE bcns.lo_id = $1 AND bcns.la_lua_lai = FALSE
      ORDER BY bcns.ngay DESC, bcns.id DESC
    `;

// ================= 4. BÁO CÔNG (GIỜ LÀM) THEO LÔ =================
// Khác các dashboard trên (chỉ đo năng suất). Ở đây gom TỔNG GIỜ LÀM của từng lô, tách
// làm 2: giờ theo LỖI THƯỜNG (gồm cả báo cáo chưa gán nhãn) và giờ theo LỖI ĐẶC BIỆT
// (LoaiLoi.la_loi_dac_biet). Báo cáo nhiều người thì giờ chia đều cho từng người rồi
// cộng dồn -> tổng các phần chia đều = tổng giờ của lô.
// Phạm vi: TOÀN BỘ lịch sử của lô (không lọc ngày). CHỈ tính báo cáo LỰA CHÍNH
// (la_lua_lai = FALSE), có đủ giờ + có nhân sự.
function buildBaoCongTheoLoQuery(query) {
  const outerParams = [];
  let outerWhere = 'WHERE bc_agg.lo_id IS NOT NULL';
  if (query.ma_vat_tu) {
    outerParams.push(query.ma_vat_tu);
    outerWhere += ` AND l.ma_vat_tu = $${outerParams.length}`;
  }
  if (query.lo_id) {
    outerParams.push(query.lo_id);
    outerWhere += ` AND l.id = $${outerParams.length}`;
  }
  if (query.ma_ncc) {
    outerParams.push(query.ma_ncc);
    outerWhere += ` AND l.ma_ncc = $${outerParams.length}`;
  }
  if (query.thu_kho) {
    outerParams.push(query.thu_kho);
    outerWhere += ` AND v.thu_kho = $${outerParams.length}`;
  }

  // gio_lam mỗi người của 1 báo cáo = gio_lam / so_nhansu
  const gioNguoi = 'bcns.gio_lam / NULLIF(bcns.so_nhansu, 0)';
  const laDacBiet = 'll.la_loi_dac_biet IS TRUE';

  const sql = `
    ${BC_CALC_CTE}
    , per_person AS (
      SELECT bcns.lo_id, ns.id AS nhansu_id, ns.ho_ten,
        COUNT(*) AS so_bao_cao,
        SUM(${gioNguoi}) AS gio,
        SUM(${gioNguoi}) FILTER (WHERE ${laDacBiet}) AS gio_dac_biet,
        SUM(${gioNguoi}) FILTER (WHERE NOT (${laDacBiet})) AS gio_thuong
      FROM bc_nang_suat bcns
      JOIN BaoCao_NhanSu bn ON bn.baocao_id = bcns.id
      JOIN NhanSu ns ON ns.id = bn.nhansu_id
      LEFT JOIN LoaiLoi ll ON ll.id = bcns.loi_chuan_id
      WHERE bcns.gio_lam IS NOT NULL AND bcns.la_lua_lai = FALSE
      GROUP BY bcns.lo_id, ns.id, ns.ho_ten
    )
    SELECT
      l.id AS lo_id, l.so_lo, l.so_luong_lo, l.ma_vat_tu, v.ten_vat_tu, n.ten_ncc,
      bc_agg.so_bao_cao,
      ROUND(bc_agg.tong_gio_lam::numeric, 2) AS tong_gio_lam,
      ROUND(COALESCE(bc_agg.gio_thuong, 0)::numeric, 2) AS gio_thuong,
      ROUND(COALESCE(bc_agg.gio_dac_biet, 0)::numeric, 2) AS gio_dac_biet,
      COALESCE(pp.so_nguoi, 0) AS so_nguoi,
      COALESCE(pp.chi_tiet, '[]') AS chi_tiet_nguoi
    FROM Lo l
    JOIN VatTu v ON v.ma_vat_tu = l.ma_vat_tu
    LEFT JOIN NhaCungCap n ON n.ma_ncc = l.ma_ncc
    LEFT JOIN (
      SELECT bcns.lo_id, COUNT(*) AS so_bao_cao,
        SUM(bcns.gio_lam) AS tong_gio_lam,
        SUM(bcns.gio_lam) FILTER (WHERE ${laDacBiet}) AS gio_dac_biet,
        SUM(bcns.gio_lam) FILTER (WHERE NOT (${laDacBiet})) AS gio_thuong
      FROM bc_nang_suat bcns
      LEFT JOIN LoaiLoi ll ON ll.id = bcns.loi_chuan_id
      WHERE bcns.gio_lam IS NOT NULL AND bcns.so_nhansu > 0 AND bcns.la_lua_lai = FALSE
      GROUP BY bcns.lo_id
    ) bc_agg ON bc_agg.lo_id = l.id
    LEFT JOIN (
      SELECT lo_id, COUNT(*) AS so_nguoi,
        json_agg(
          json_build_object(
            'nhansu_id', nhansu_id, 'ho_ten', ho_ten, 'so_bao_cao', so_bao_cao,
            'gio', ROUND(gio::numeric, 2),
            'gio_thuong', ROUND(COALESCE(gio_thuong, 0)::numeric, 2),
            'gio_dac_biet', ROUND(COALESCE(gio_dac_biet, 0)::numeric, 2)
          )
          ORDER BY gio DESC
        ) AS chi_tiet
      FROM per_person
      GROUP BY lo_id
    ) pp ON pp.lo_id = l.id
    ${outerWhere}
    ORDER BY bc_agg.tong_gio_lam DESC NULLS LAST, l.id DESC
  `;
  return { sql, params: outerParams };
}

// ================= 6. SẢN LƯỢNG & HƯ BỎ (theo lô) =================
// Chỉ số CHẤT LƯỢNG (đạt / hư bỏ / tổng lựa / tỷ lệ hư bỏ), tách khỏi dashboard năng suất.
// 1 bảng phẳng: mỗi dòng = 1 lô. Bấm dòng -> popup liệt kê từng báo cáo của lô đó.
// Phạm vi: TOÀN BỘ lịch sử của lô (KHÔNG lọc theo ngày, giống Báo công), CHỈ báo cáo lựa chính.
// Tỷ lệ hư bỏ = SUM(hu_bo) / SUM(tong_lua) (có trọng số), không phải TB các tỷ lệ dòng.
// Không cần BC_CALC_CTE: dat/hu_bo/tong_lua là cột thô của BaoCao.
// LOẠI báo cáo dính loại lỗi đặc biệt (LoaiLoi.la_loi_dac_biet): đó là thao tác xử lý nội
// bộ (cắt ty, gắn ron...), không phải khuyết tật -> không tính ở đây (khớp "đã lựa" của lô).

const HU_BO_JOINS = `
  FROM BaoCao bc
  JOIN Lo l ON l.id = bc.lo_id
  JOIN VatTu v ON v.ma_vat_tu = l.ma_vat_tu
  LEFT JOIN NhaCungCap n ON n.ma_ncc = l.ma_ncc
  LEFT JOIN LoaiLoi ll ON ll.id = bc.loi_chuan_id
`;

// WHERE dùng chung cho bảng lô và bảng chi tiết (drill-down).
function huBoWhere(query) {
  const params = [];
  let where = "WHERE 1=1 AND (ll.la_loi_dac_biet IS NOT TRUE) AND bc.la_lua_lai = FALSE";
  if (query.ma_vat_tu) {
    params.push(query.ma_vat_tu);
    where += ` AND l.ma_vat_tu = $${params.length}`;
  }
  if (query.lo_id) {
    params.push(query.lo_id);
    where += ` AND l.id = $${params.length}`;
  }
  if (query.ma_ncc) {
    params.push(query.ma_ncc);
    where += ` AND l.ma_ncc = $${params.length}`;
  }
  if (query.loi_chuan_id) {
    params.push(query.loi_chuan_id);
    where += ` AND bc.loi_chuan_id = $${params.length}`;
  }
  if (query.thu_kho) {
    params.push(query.thu_kho);
    where += ` AND v.thu_kho = $${params.length}`;
  }
  return { where, params };
}

function buildHuBoQuery(query) {
  const { where, params } = huBoWhere(query);
  const sql = `
    SELECT
      l.id AS lo_id, l.so_lo, l.so_luong_lo, l.ma_vat_tu, v.ten_vat_tu, n.ten_ncc,
      COUNT(*) AS so_bao_cao,
      SUM(bc.dat) AS tong_dat,
      SUM(bc.hu_bo) AS tong_hu_bo,
      SUM(bc.tong_lua) AS tong_lua,
      ROUND((SUM(bc.hu_bo) / NULLIF(SUM(bc.tong_lua), 0) * 100)::numeric, 2) AS ty_le_hu_bo_pct
    ${HU_BO_JOINS}
    ${where}
    GROUP BY l.id, l.so_lo, l.so_luong_lo, l.ma_vat_tu, v.ten_vat_tu, n.ten_ncc
    ORDER BY ty_le_hu_bo_pct DESC NULLS LAST, l.so_lo ASC
  `;
  return { sql, params };
}

// Bảng chi tiết: từng báo cáo của 1 lô đã bấm.
function buildHuBoChiTietQuery(query) {
  const { where, params } = huBoWhere(query);
  params.push(query.lo_id);
  const sql = `
    SELECT
      bc.id, bc.ngay, l.so_lo, v.ma_vat_tu, v.ten_vat_tu, n.ten_ncc,
      COALESCE(ll.ten_loi, bc.loi_nguoi_dung) AS ten_loi,
      ll.ten_loi IS NOT NULL AS da_gan_nhan,
      bc.dat, bc.hu_bo, bc.tong_lua, bc.la_lua_lai,
      ROUND((bc.hu_bo / NULLIF(bc.tong_lua, 0) * 100)::numeric, 2) AS ty_le_hu_bo_pct,
      (
        SELECT string_agg(n2.ho_ten, ', ' ORDER BY n2.ho_ten)
        FROM BaoCao_NhanSu bn2 JOIN NhanSu n2 ON n2.id = bn2.nhansu_id
        WHERE bn2.baocao_id = bc.id
      ) AS nhan_su_tham_gia
    ${HU_BO_JOINS}
    ${where} AND l.id = $${params.length}
    ORDER BY bc.ngay DESC, bc.id DESC
  `;
  return { sql, params };
}

// Tổng hư bỏ chi tiết theo loại lỗi của 1 lô đã bấm.
function buildHuBoTheoLoiQuery(query) {
  const { where, params } = huBoWhere(query);
  params.push(query.lo_id);
  const sql = `
    SELECT lld.id AS loai_loi_id, lld.ten_loi, SUM(ct.so_luong) AS so_luong
    ${HU_BO_JOINS}
    JOIN BaoCao_LoiChiTiet ct ON ct.baocao_id = bc.id
    JOIN LoaiLoi lld ON lld.id = ct.loai_loi_id
    ${where} AND l.id = $${params.length}
    GROUP BY lld.id, lld.ten_loi
    ORDER BY SUM(ct.so_luong) DESC, lld.ten_loi ASC
  `;
  return { sql, params };
}

// ================= Hàm truy vấn (controller gọi) =================

async function run({ sql, params }) {
  const result = await pool.query(sql, params);
  return result.rows;
}

const findTheoNhanSu = (query) => run(buildTheoNhanSuQuery(query));
const findNhanSuVatTuBreakdown = (query) => run(buildNhanSuVatTuBreakdownQuery(query));
const findTheoLo = (query) => run(buildTheoLoQuery(query));
const findLoChiTiet = (lo_id) => run({ sql: LO_CHI_TIET_SQL, params: [lo_id] });
const findBaoCongTheoLo = (query) => run(buildBaoCongTheoLoQuery(query));
const findHuBo = (query) => run(buildHuBoQuery(query));
const findHuBoChiTiet = (query) => run(buildHuBoChiTietQuery(query));
const findHuBoTheoLoi = (query) => run(buildHuBoTheoLoiQuery(query));

module.exports = {
  SORT,
  findTheoNhanSu,
  findNhanSuVatTuBreakdown,
  findTheoLo,
  findLoChiTiet,
  findBaoCongTheoLo,
  findHuBo,
  findHuBoChiTiet,
  findHuBoTheoLoi,
};
