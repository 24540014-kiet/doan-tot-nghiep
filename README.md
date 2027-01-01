# DoAn — Hệ thống báo cáo lựa vật tư & giám sát năng suất

Ứng dụng web nội bộ: nhân viên "lựa" (kiểm tra, phân loại đạt / hư bỏ) vật tư mua từ nhà cung cấp theo từng lô,
nhập báo cáo hằng ngày; hệ thống tự tính năng suất, tiến độ lô và tỷ lệ hư bỏ theo loại lỗi.

- **Frontend**: React 19 + Vite, react-router-dom, Axios, Recharts, Zustand — thư mục `FE/`
- **Backend**: Node.js + Express 5, PostgreSQL (`pg`, SQL thuần), JWT — thư mục `BE/`, kiến trúc Router → Controller → DAO
- **Database**: PostgreSQL, DB `doan`, DDL ở `taobang.sql`
