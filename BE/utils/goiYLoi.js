// Gợi ý LỖI CHUẨN từ câu lỗi gõ tay. Mỗi lỗi được chấm bằng 2 cách, lấy điểm cao hơn:
//  1. Logistic Regression: mô hình do AI/train.py dạy sẵn và xuất ra JSON, ở đây chỉ làm phép tính.
//  2. k-NN ("xem sổ"): tìm câu giống nhất trong các báo cáo đã gán lỗi chuẩn của cùng vật tư.
const moHinh = require('../../AI/mo_hinh.json');

const SO_GOI_Y = 3;
const DO_TIN_CAY_TOI_THIEU = 0.05; // thấp hơn thì không đáng hiện
const NGUONG_CHAC_CHAN = 0.6; // thấp hơn thì báo "AI chưa chắc, có thể là lỗi mới"
const HE_SO_KNN = 0.8; // giống y hệt câu cũ cũng chỉ được 80%, vì giống câu cũ chưa chắc đã đúng

// Giống chuan_hoa() trong AI/train.py: chữ thường, bỏ dấu câu, tách thành từng từ
const tachTu = (cau) => String(cau).normalize('NFC').toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];
const chuanHoa = (cau) => tachTu(cau).join(' ');
const daHoc = (tu) => Object.hasOwn(moHinh.tu, tu);

// Xác suất của từng lỗi máy đã học: Map { tên lỗi đã chuẩn hóa -> 0..1 }
// Mỗi lỗi là một câu hỏi có/không riêng, không cộng lại thành 100%: câu lạ thì mọi lỗi đều thấp.
function tinhXacSuat(cacTu) {
  // 1. Đếm từ đơn và cặp từ liền nhau, rồi nhân idf (từ càng hiếm càng có giá trị)
  const tfidf = {};
  cacTu.forEach((tu, i) => {
    for (const t of i + 1 < cacTu.length ? [tu, `${tu} ${cacTu[i + 1]}`] : [tu]) {
      if (daHoc(t)) tfidf[t] = (tfidf[t] || 0) + moHinh.tu[t][0];
    }
  });
  const doDai = Math.hypot(...Object.values(tfidf)) || 1;

  // 2. Điểm mỗi lỗi = hệ số tự do + tổng (TF-IDF x trọng số)
  const diem = moHinh.he_so_tu_do.map((b, k) =>
    Object.entries(tfidf).reduce((tong, [t, v]) => tong + (v / doDai) * moHinh.tu[t][k + 1], b)
  );

  // 3. Sigmoid: đổi điểm của từng lỗi thành xác suất (điểm 0 là 50%)
  return new Map(moHinh.loi.map((ten, k) => [chuanHoa(ten), 1 / (1 + Math.exp(-diem[k]))]));
}

// Độ hiếm (idf) của từ. Từ máy chưa học thì coi như hiếm nhất.
const IDF_CAO_NHAT = Object.values(moHinh.tu).reduce((max, [idf]) => Math.max(max, idf), 0);
const doHiem = (tu) => (daHoc(tu) ? moHinh.tu[tu][0] : IDF_CAO_NHAT);

// Hai câu giống nhau tới mức nào (cosine, 0..1): càng nhiều từ chung, từ chung càng hiếm thì càng giống
function doGiong(cacTuA, cacTuB) {
  const a = new Set(cacTuA);
  const b = new Set(cacTuB);
  const tong = (cacTu) => cacTu.reduce((s, tu) => s + doHiem(tu) ** 2, 0);
  const chung = tong([...a].filter((tu) => b.has(tu)));
  return chung ? chung / Math.sqrt(tong([...a]) * tong([...b])) : 0;
}

// k-NN: với mỗi lỗi, lấy độ giống của câu cũ giống nhất đã gán lỗi đó. Map { id lỗi -> 0..1 }
function xemSo(cacTu, cauDaGan) {
  const diem = new Map();
  for (const { loi_chuan_id, loi_nguoi_dung } of cauDaGan) {
    const giong = doGiong(cacTu, tachTu(loi_nguoi_dung));
    diem.set(loi_chuan_id, Math.max(diem.get(loi_chuan_id) || 0, giong));
  }
  return diem;
}

/**
 * dsLoi: các loại lỗi hợp lệ của vật tư [{ id, ten_loi }] - chỉ gợi ý trong danh sách này.
 * cauDaGan: báo cáo đã gán lỗi chuẩn của vật tư đó [{ loi_chuan_id, loi_nguoi_dung }].
 * Trả về { chac_chan, danh_sach: [{ id, ten_loi, do_tin_cay, khop_ten }] }, khả năng cao nhất đứng đầu.
 *  - do_tin_cay (0..1): điểm cao hơn giữa Logistic Regression và k-NN x HE_SO_KNN.
 *  - khop_ten: lỗi máy chưa học (quá ít mẫu), được gợi ý vì câu có đủ mọi từ trong tên lỗi.
 *  - chac_chan = false: có thể là lỗi mới, chưa có trong danh mục.
 */
function goiYLoi(loiGo, dsLoi, cauDaGan) {
  const tuTrongCau = tachTu(loiGo || '');
  const xacSuat = tinhXacSuat(tuTrongCau);
  const diemSo = xemSo(tuTrongCau, cauDaGan);

  const ketQua = dsLoi.map(({ id, ten_loi }) => {
    const ten = chuanHoa(ten_loi);
    const khop_ten = !xacSuat.has(ten) && ten.split(' ').every((tu) => tuTrongCau.includes(tu));
    const do_tin_cay = khop_ten ? 1 : Math.max(xacSuat.get(ten) || 0, (diemSo.get(id) || 0) * HE_SO_KNN);
    return { id, ten_loi, do_tin_cay, khop_ten };
  });

  // Câu toàn từ lạ và trong sổ cũng không có câu nào giống -> không có gì để đoán
  const coTrongSo = [...diemSo.values()].some((d) => d > 0);
  if (!tuTrongCau.some(daHoc) && !coTrongSo && !ketQua.some((x) => x.khop_ten)) return { chac_chan: false, danh_sach: [] };

  const danh_sach = ketQua
    .filter((x) => x.do_tin_cay >= DO_TIN_CAY_TOI_THIEU)
    .sort((a, b) => b.do_tin_cay - a.do_tin_cay)
    .slice(0, SO_GOI_Y);
  return { chac_chan: danh_sach.length > 0 && danh_sach[0].do_tin_cay >= NGUONG_CHAC_CHAN, danh_sach };
}

module.exports = { goiYLoi };
