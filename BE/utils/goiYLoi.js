// Gợi ý LỖI CHUẨN từ mã vật tư + câu lỗi gõ tay. Mô hình do AI/train.py dạy sẵn và xuất ra JSON,
// ở đây chỉ làm phép tính: TF-IDF của câu x trọng số của từng lỗi -> xác suất.
const moHinh = require('../../AI/mo_hinh.json');

const SO_GOI_Y = 3;
const DO_TIN_CAY_TOI_THIEU = 0.05; // thấp hơn thì không đáng hiện
const NGUONG_CHAC_CHAN = 0.5; // thấp hơn thì báo "AI chưa chắc, có thể là lỗi mới"

// Giống chuan_hoa() trong AI/train.py: chữ thường, bỏ dấu câu, tách thành từng từ
const tachTu = (cau) => String(cau).normalize('NFC').toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];
const chuanHoa = (cau) => tachTu(cau).join(' ');
const daHoc = (tu) => Object.hasOwn(moHinh.tu, tu);

// Xác suất của từng lỗi máy đã học: Map { tên lỗi đã chuẩn hóa -> 0..1 }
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

  // 3. Softmax: đổi điểm thành xác suất
  const lonNhat = Math.max(...diem);
  const mu = diem.map((d) => Math.exp(d - lonNhat));
  const tong = mu.reduce((a, b) => a + b, 0);
  return new Map(moHinh.loi.map((ten, k) => [chuanHoa(ten), mu[k] / tong]));
}

/**
 * dsLoi: các loại lỗi hợp lệ của vật tư [{ id, ten_loi }] - chỉ gợi ý trong danh sách này.
 * Trả về { chac_chan, danh_sach: [{ id, ten_loi, do_tin_cay, khop_ten }] }, khả năng cao nhất đứng đầu.
 *  - do_tin_cay (0..1): so với MỌI lỗi máy đã học, không chỉ lỗi của vật tư này. Nhờ vậy câu lạ sẽ có điểm
 *    thấp, kể cả khi vật tư chỉ có 1-2 lỗi để chọn.
 *  - khop_ten: lỗi máy chưa học (quá ít mẫu), được gợi ý vì câu có đủ mọi từ trong tên lỗi.
 *  - chac_chan = false: có thể là lỗi mới, chưa có trong danh mục.
 */
function goiYLoi(maVatTu, loiGo, dsLoi) {
  const tuTrongCau = tachTu(loiGo || '');
  const xacSuat = tinhXacSuat([...tachTu(maVatTu), ...tuTrongCau]);

  const ketQua = dsLoi.map(({ id, ten_loi }) => {
    const ten = chuanHoa(ten_loi);
    const khop_ten = !xacSuat.has(ten) && ten.split(' ').every((tu) => tuTrongCau.includes(tu));
    return { id, ten_loi, do_tin_cay: khop_ten ? 1 : xacSuat.get(ten) || 0, khop_ten };
  });

  // Câu toàn từ lạ -> không đoán bừa theo mã vật tư
  if (!tuTrongCau.some(daHoc) && !ketQua.some((x) => x.khop_ten)) return { chac_chan: false, danh_sach: [] };

  const danh_sach = ketQua
    .filter((x) => x.do_tin_cay >= DO_TIN_CAY_TOI_THIEU)
    .sort((a, b) => b.do_tin_cay - a.do_tin_cay)
    .slice(0, SO_GOI_Y);
  return { chac_chan: danh_sach.length > 0 && danh_sach[0].do_tin_cay >= NGUONG_CHAC_CHAN, danh_sach };
}

module.exports = { goiYLoi };
