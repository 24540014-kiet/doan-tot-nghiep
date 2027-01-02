# Dạy máy gợi ý LỖI CHUẨN từ câu lỗi gõ tay, so sánh 3 thuật toán rồi xuất mô hình ra JSON.
# Máy chỉ học câu gõ. Mã vật tư không đưa vào bài học, chỉ dùng để lọc ra các lỗi của vật tư đó.
# Chạy: python AI/train.py
# Muốn học thêm báo cáo đã gán trên web thì chạy python AI/lay_bao_cao.py trước.
import csv
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
from sklearn.model_selection import GroupKFold, KFold
from sklearn.multiclass import OneVsRestClassifier
from sklearn.naive_bayes import MultinomialNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline

THU_MUC = Path(__file__).parent
IT_MAU = 5  # lỗi có dưới 5 mẫu: không đủ để học, chuyển sang so khớp với tên lỗi

THUAT_TOAN = {
    "k-NN": lambda: KNeighborsClassifier(n_neighbors=5, weights="distance", metric="cosine"),
    "Naive Bayes": lambda: MultinomialNB(alpha=0.1),
    "Logistic Regression": lambda: LogisticRegression(alpha=0.1, max_iter=2000),
}


# ================= 1. Đọc dữ liệu =================
def doc(ten_file):
    duong_dan = THU_MUC / "data" / ten_file
    if not duong_dan.exists():
        return []
    with open(duong_dan, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def chuan_hoa(chuoi):
    """Chữ thường, bỏ dấu câu: 'Bụi,Tạp.' thành 'bụi tạp'."""
    return " ".join(re.findall(r"\w+", unicodedata.normalize("NFC", chuoi).lower()))


dong = doc("dataset.csv")  # dữ liệu gốc, đã làm sạch sẵn
so_mau_goc = len(dong)

# Thêm báo cáo đã gán trên web. Tên lỗi chỉ khác chữ hoa thì coi là một: "tét pump" = "Tét pump"
ten_loi = {chuan_hoa(d["loi_chuan"]): d["loi_chuan"] for d in dong}
for d in doc("nguon_web.csv"):
    if chuan_hoa(d["loi_go"]):
        ten = ten_loi.setdefault(chuan_hoa(d["loi_chuan"]), d["loi_chuan"])
        dong.append({"ma_vat_tu": d["ma_vat_tu"], "loi_go": chuan_hoa(d["loi_go"]), "loi_chuan": ten})
print(f"Dữ liệu gốc {so_mau_goc} mẫu + {len(dong) - so_mau_goc} báo cáo đã gán trên web")

ma = np.array([d["ma_vat_tu"] for d in dong])
cau = np.array([d["loi_go"] for d in dong])
nhan = np.array([d["loi_chuan"] for d in dong])

# Lỗi hợp lệ của từng vật tư (trên web là bảng LoaiLoi)
loi_hop_le = defaultdict(set)
for m, n in zip(ma, nhan):
    loi_hop_le[m].add(n)


# ================= 2. Huấn luyện và gợi ý =================
def huan_luyen(tao_thuat_toan, chi_so):
    """TF-IDF (từ đơn + cặp từ) rồi tới thuật toán. Bỏ các lỗi có quá ít mẫu.
    OneVsRest: mỗi lỗi một câu hỏi có/không riêng ("có phải Ba via không?")."""
    dem = Counter(nhan[chi_so])
    du_mau = [i for i in chi_so if dem[nhan[i]] >= IT_MAU]
    mo_hinh = make_pipeline(
        TfidfVectorizer(token_pattern=r"\w+", ngram_range=(1, 2)), OneVsRestClassifier(tao_thuat_toan())
    )
    return mo_hinh.fit(cau[du_mau], nhan[du_mau])


def tinh_xac_suat(mo_hinh, cac_cau):
    """Xác suất "có" của từng lỗi. Không chia lại cho đủ 100%, nên câu lạ thì mọi lỗi đều thấp."""
    tfidf, bo_phan_loai = mo_hinh[0], mo_hinh[-1]
    x = tfidf.transform(cac_cau)
    return np.column_stack([m.predict_proba(x)[:, 1] for m in bo_phan_loai.estimators_])


def goi_y(mo_hinh, chi_so):
    """Xếp hạng các lỗi hợp lệ của vật tư, lỗi khả năng cao nhất đứng đầu."""
    ket_qua = []
    for i, xac_suat in zip(chi_so, tinh_xac_suat(mo_hinh, cau[chi_so])):
        diem = dict(zip(mo_hinh.classes_, xac_suat))
        cac_tu = set(cau[i].split())

        def cham(loi):
            if loi in diem:
                return diem[loi]
            # Lỗi máy chưa học: câu có đủ mọi từ trong tên lỗi thì được 1 điểm
            return float(set(loi.lower().replace(",", "").split()) <= cac_tu)

        ket_qua.append(sorted(loi_hop_le[ma[i]], key=lambda loi: (-cham(loi), loi)))
    return ket_qua


def doan_pho_bien(hoc, thi):
    """Mốc so sánh, không dùng AI: luôn đoán lỗi hay gặp nhất của vật tư."""
    dem = defaultdict(Counter)
    for i in hoc:
        dem[ma[i]][nhan[i]] += 1
    return [sorted(loi_hop_le[ma[i]], key=lambda loi: (-dem[ma[i]][loi], loi)) for i in thi]


# ================= 3. Chấm điểm: chia 5 phần, lần lượt học 4 phần và thi phần còn lại =================
# Chỉ chấm vật tư có từ 2 lỗi trở lên; vật tư chỉ có 1 lỗi thì luôn đúng, tính vào sẽ làm điểm cao ảo.
can_chon = np.array([len(loi_hop_le[m]) > 1 for m in ma])


def cham_diem(cach_chia):
    bang, da_doan = {}, {}
    for ten in ["Đoán lỗi phổ biến", *THUAT_TOAN]:
        xep_hang = [None] * len(dong)
        for hoc, thi in cach_chia:
            if ten in THUAT_TOAN:
                kq = goi_y(huan_luyen(THUAT_TOAN[ten], hoc), thi)
            else:
                kq = doan_pho_bien(hoc, thi)
            for i, r in zip(thi, kq):
                xep_hang[i] = r
        that = nhan[can_chon]
        hang = [r for r, c in zip(xep_hang, can_chon) if c]
        doan = da_doan[ten] = [r[0] for r in hang]
        bang[ten] = {
            "accuracy": accuracy_score(that, doan),
            "macro_f1": f1_score(that, doan, average="macro", zero_division=0),
            "top3": float(np.mean([t in r[:3] for t, r in zip(that, hang)])),
        }
    return bang, da_doan


def in_bang(tieu_de, bang):
    print(f"\n{tieu_de}\n{'':22}{'Accuracy':>10}{'Macro-F1':>10}{'Top-3':>10}")
    for ten, d in bang.items():
        print(f"{ten:22}{d['accuracy']:>10.1%}{d['macro_f1']:>10.1%}{d['top3']:>10.1%}")


print(f"{len(dong)} mẫu, {len(loi_hop_le)} vật tư, {len(set(nhan))} lỗi chuẩn")
print(f"Chấm trên {can_chon.sum()} mẫu của {len(set(ma[can_chon]))} vật tư có từ 2 lỗi trở lên")

ngau_nhien = list(KFold(5, shuffle=True, random_state=42).split(cau))
cau_moi = list(GroupKFold(5, shuffle=True, random_state=42).split(cau, groups=cau))
diem_ngau_nhien, _ = cham_diem(ngau_nhien)
diem_cau_moi, doan_cau_moi = cham_diem(cau_moi)
in_bang("A. Chia ngẫu nhiên (câu thi có thể trùng câu đã học, giống dùng thực tế)", diem_ngau_nhien)
in_bang("B. Câu mới (câu thi chưa từng xuất hiện lúc học, ở bất kỳ vật tư nào, khó hơn)", diem_cau_moi)


# ================= 4. Học lại trên toàn bộ dữ liệu rồi xuất JSON =================
# Chọn theo Macro-F1 ở bảng B. k-NN phải mang theo cả bộ dữ liệu nên không xuất, chỉ để so sánh.
tot_nhat = max(["Naive Bayes", "Logistic Regression"], key=lambda t: diem_cau_moi[t]["macro_f1"])

# Bảng nhầm lẫn (confusion matrix) của thuật toán được chọn, trên câu mới: dòng = lỗi đúng, cột = máy đoán
ten_cot = sorted(set(nhan[can_chon]) | set(doan_cau_moi[tot_nhat]))
nham = confusion_matrix(nhan[can_chon], doan_cau_moi[tot_nhat], labels=ten_cot)
with open(THU_MUC / "bang_nham_lan.csv", "w", encoding="utf-8-sig", newline="") as f:
    csv.writer(f).writerows([["Đúng / Đoán", *ten_cot], *([t, *d] for t, d in zip(ten_cot, nham.tolist()))])
cap_nham = [(nham[i, j], a, b) for i, a in enumerate(ten_cot) for j, b in enumerate(ten_cot) if i != j]
print(f"\nHay nhầm nhất ({tot_nhat}, câu mới), bảng đầy đủ ở bang_nham_lan.csv")
for so, dung, sai in sorted(cap_nham, reverse=True)[:8]:
    print(f"{so:>4}  {dung} -> đoán thành {sai}")

mo_hinh = huan_luyen(THUAT_TOAN[tot_nhat], np.arange(len(dong)))
tfidf, bo_phan_loai = mo_hinh[0], mo_hinh[-1]
cac_may = bo_phan_loai.estimators_  # mỗi lỗi một máy có/không
if tot_nhat == "Naive Bayes":  # điểm = điểm "có" trừ điểm "không"
    trong_so = np.array([m.feature_log_prob_[1] - m.feature_log_prob_[0] for m in cac_may])
    he_so_tu_do = np.array([m.class_log_prior_[1] - m.class_log_prior_[0] for m in cac_may])
else:
    trong_so = np.vstack([m.coef_[0] for m in cac_may])
    he_so_tu_do = np.array([m.intercept_[0] for m in cac_may])

# Cả hai thuật toán đều tính: điểm mỗi lỗi = tổng (TF-IDF x trọng số) + hệ số tự do, rồi sigmoid ra xác suất
noi_dung = {
    "thuat_toan": tot_nhat,
    "so_mau": len(dong),
    "danh_gia": {"ngau_nhien": diem_ngau_nhien, "cau_moi": diem_cau_moi},
    "loi": bo_phan_loai.classes_.tolist(),
    "he_so_tu_do": np.round(he_so_tu_do, 4).tolist(),
    # mỗi từ: [idf, trọng số cho từng lỗi...]
    "tu": {
        tu: [round(float(tfidf.idf_[j]), 4), *np.round(trong_so[:, j], 4).tolist()]
        for tu, j in sorted(tfidf.vocabulary_.items())
    },
}
dich = THU_MUC / "mo_hinh.json"
dich.write_text(json.dumps(noi_dung, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"\nChọn {tot_nhat}. Đã ghi {dich.name}: {len(noi_dung['loi'])} lỗi, "
      f"{len(noi_dung['tu'])} từ/cặp từ, {dich.stat().st_size / 1024:.0f} KB")
