# DoAn — Hệ thống báo cáo lựa vật tư & giám sát năng suất

Ứng dụng web nội bộ: nhân viên "lựa" (kiểm tra, phân loại đạt / hư bỏ) vật tư mua từ nhà cung cấp theo từng lô,
nhập báo cáo hằng ngày; hệ thống tự tính năng suất, tiến độ lô và tỷ lệ hư bỏ theo loại lỗi.

- **Frontend**: React 19 + Vite, react-router-dom, Axios, Recharts, Zustand — thư mục `FE/`
- **Backend**: Node.js + Express 5, PostgreSQL (`pg`, SQL thuần), JWT — thư mục `BE/`, kiến trúc Router → Controller → DAO
- **Database**: PostgreSQL, DB `doan`, DDL ở `taobang.sql`

## Chạy local

```bash
# 1. Backend (cổng 5000) — cần BE/.env: DB_USER, DB_PASSWORD, DB_HOST, DB_PORT, DB_NAME, JWT_SECRET, JWT_EXPIRES_IN
cd BE && npm install && npm run dev

# 2. Frontend (cổng 5173) — cần FE/.env: VITE_API_BASE_URL=http://localhost:5000/api
cd FE && npm install && npm run dev
```

Tạo DB lần đầu: `CREATE DATABASE doan;` → `psql -d doan -f taobang.sql` (có sẵn tài khoản `admin` / `admin123`,
nhớ đổi mật khẩu).

Kiểm tra giao diện sau khi sửa: `cd FE && npm run lint && npm run build`.
