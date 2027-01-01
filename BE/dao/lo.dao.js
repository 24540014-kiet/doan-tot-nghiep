// DAO lô: nơi DUY NHẤT chứa SQL cho bảng Lo (kèm các JOIN VatTu / NhaCungCap / BaoCao để tính "đã lựa").
const pool = require('../db');
const { buildOrderBy } = require('../utils/sort');
const { LO_DA_LUA_JOIN, SUM_DA_LUA_CHUAN } = require('../utils/loiDacBiet');

// whitelist cột được phép sort (chặn SQL injection qua ?sort_by=) - key khớp với FE
const LO_SORT_COLUMNS = {
  ma_vat_tu: 'l.ma_vat_tu',
  so_lo: 'l.so_lo',
  ten_ncc: 'n.ten_ncc',
  ngay_san_xuat: 'l.ngay_san_xuat',
  so_luong_lo: 'l.so_luong_lo',
  da_lua: 'da_lua',
  con_lai: 'con_lai',
};

const LO_SELECT = `
  SELECT
    l.*,
    v.ten_vat_tu,
    n.ten_ncc,
    COALESCE(dl.da_lua, 0) AS da_lua,
    COALESCE(dl.da_lua_dac_biet, '[]') AS da_lua_dac_biet,
    l.so_luong_lo - COALESCE(dl.da_lua, 0) AS con_lai
  FROM Lo l
  JOIN VatTu v ON v.ma_vat_tu = l.ma_vat_tu
  LEFT JOIN NhaCungCap n ON n.ma_ncc = l.ma_ncc
  ${LO_DA_LUA_JOIN}
`;

// Danh sách lô phân trang, lọc theo ma_vat_tu / so_lo / thu_kho. sort = { sort_by, sort_dir }
// Lọc thu_kho nằm trên bảng VatTu -> câu COUNT cũng PHẢI JOIN VatTu (khớp với SELECT chính).
async function findPage({ ma_vat_tu, so_lo, thu_kho, sort, limit, offset }) {
  const conditions = [];
  const params = [];

  if (ma_vat_tu) {
    params.push(ma_vat_tu);
    conditions.push(`l.ma_vat_tu = $${params.length}`);
  }
  if (so_lo) {
    params.push(`%${so_lo}%`);
    conditions.push(`l.so_lo ILIKE $${params.length}`);
  }
  if (thu_kho) {
    params.push(thu_kho);
    conditions.push(`v.thu_kho = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countResult = await pool.query(
    `SELECT COUNT(*) FROM Lo l JOIN VatTu v ON v.ma_vat_tu = l.ma_vat_tu ${where}`,
    params
  );
  const total = Number(countResult.rows[0].count);

  const orderBy = buildOrderBy(sort, LO_SORT_COLUMNS, 'ORDER BY l.id DESC');
  const dataResult = await pool.query(
    `${LO_SELECT} ${where} ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { rows: dataResult.rows, total };
}

async function findAll() {
  const result = await pool.query(`${LO_SELECT} ORDER BY l.id DESC`);
  return result.rows;
}

async function findById(id) {
  const result = await pool.query(`${LO_SELECT} WHERE l.id = $1`, [id]);
  return result.rows[0];
}

async function vatTuExists(ma_vat_tu) {
  const result = await pool.query('SELECT ma_vat_tu FROM VatTu WHERE ma_vat_tu = $1', [ma_vat_tu]);
  return !!result.rows[0];
}

async function nccExists(ma_ncc) {
  const result = await pool.query('SELECT ma_ncc FROM NhaCungCap WHERE ma_ncc = $1', [ma_ncc]);
  return !!result.rows[0];
}

async function create({ so_lo, ma_vat_tu, ngay_san_xuat, so_luong_lo, ma_ncc }) {
  const result = await pool.query(
    `INSERT INTO Lo (so_lo, ma_vat_tu, ngay_san_xuat, so_luong_lo, ma_ncc)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [so_lo, ma_vat_tu, ngay_san_xuat, so_luong_lo, ma_ncc]
  );
  return result.rows[0];
}

// "Đã lựa" CHUẨN của 1 lô (đã trừ lỗi đặc biệt, bỏ báo cáo lựa lại) - khớp con số hiển thị trong danh mục lô
async function sumDaLuaChuan(lo_id) {
  const result = await pool.query(
    `SELECT COALESCE(${SUM_DA_LUA_CHUAN}, 0) AS da_lua
       FROM BaoCao bc
       LEFT JOIN LoaiLoi ll ON ll.id = bc.loi_chuan_id
       WHERE bc.lo_id = $1 AND bc.la_lua_lai = FALSE`,
    [lo_id]
  );
  return Number(result.rows[0].da_lua);
}

// true nếu lô đã có báo cáo VÀ ma_vat_tu gửi lên khác vật tư hiện tại của lô
async function doiVatTuKhiCoBaoCao(id, ma_vat_tu) {
  const result = await pool.query(
    `SELECT 1 FROM Lo l
     WHERE l.id = $1 AND l.ma_vat_tu <> $2 AND EXISTS (SELECT 1 FROM BaoCao bc WHERE bc.lo_id = l.id)`,
    [id, ma_vat_tu]
  );
  return result.rowCount > 0;
}

async function update(id, { so_lo, ma_vat_tu, ngay_san_xuat, so_luong_lo, ma_ncc }) {
  const result = await pool.query(
    `UPDATE Lo SET so_lo = $1, ma_vat_tu = $2, ngay_san_xuat = $3, so_luong_lo = COALESCE($4, so_luong_lo), ma_ncc = $5
       WHERE id = $6 RETURNING *`,
    [so_lo, ma_vat_tu, ngay_san_xuat, so_luong_lo, ma_ncc, id]
  );
  return result.rows[0];
}

// Có thể ném lỗi FK 23503 (lô đã có báo cáo) - controller bắt và đổi thành 409
async function remove(id) {
  const result = await pool.query('DELETE FROM Lo WHERE id = $1 RETURNING id', [id]);
  return result.rows[0];
}

module.exports = {
  findPage,
  findAll,
  findById,
  vatTuExists,
  nccExists,
  create,
  sumDaLuaChuan,
  doiVatTuKhiCoBaoCao,
  update,
  remove,
};
