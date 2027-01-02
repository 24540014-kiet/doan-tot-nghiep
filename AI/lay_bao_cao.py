# Lấy các báo cáo đã được gán lỗi chuẩn trên web thật (DB trên Render) ra data/nguon_web.csv để AI học thêm.
# Chỉ đọc DB, không sửa gì.
# Train lại đủ 2 bước: python AI/lay_bao_cao.py -> python AI/train.py
import csv
from pathlib import Path

import psycopg

GOC = Path(__file__).parent.parent
TU_NGAY = "2027-01-01"  # báo cáo trước ngày này đã có trong dataset.csv, lấy nữa là AI học trùng hai lần

# Link kết nối DB trên Render nằm trong BE/.env.render (file bí mật, không đưa lên GitHub)
env = {}
for dong in (GOC / "BE" / ".env.render").read_text(encoding="utf-8-sig").splitlines():
    if "=" in dong and not dong.lstrip().startswith("#"):
        ten, gia_tri = dong.split("=", 1)
        env[ten.strip()] = gia_tri.strip().strip("\"'")

with psycopg.connect(env["DATABASE_URL"], sslmode="require") as db:
    db.read_only = True
    cac_dong = db.execute("""
        SELECT l.ma_vat_tu, bc.loi_nguoi_dung, ll.ten_loi
        FROM BaoCao bc
        JOIN Lo l ON l.id = bc.lo_id
        JOIN LoaiLoi ll ON ll.id = bc.loi_chuan_id AND ll.ma_vat_tu = l.ma_vat_tu
        WHERE bc.loi_nguoi_dung IS NOT NULL AND bc.ngay >= %s
        ORDER BY bc.id
    """, (TU_NGAY,)).fetchall()

with open(Path(__file__).parent / "data" / "nguon_web.csv", "w", encoding="utf-8-sig", newline="") as f:
    ghi = csv.writer(f)
    ghi.writerow(["ma_vat_tu", "loi_go", "loi_chuan"])
    ghi.writerows(cac_dong)

print(f"Đã lấy {len(cac_dong)} báo cáo đã gán lỗi chuẩn từ web")
