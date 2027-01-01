import { useAuthStore } from '../stores/useAuthStore';

// Lớp mỏng trên useAuthStore: giữ nguyên hình dạng trả về cũ để các component không phải đổi.
export function useAuth() {
  const user = useAuthStore((s) => s.user);
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);

  const isAdmin = user?.vai_tro === 'admin';
  const isThuKho = user?.vai_tro === 'thu_kho';
  const isNhanVien = user?.vai_tro === 'nhan_vien';
  // Nhóm "quyền như admin" (admin + thủ kho): dashboard năng suất / hư bỏ, thao tác
  // báo cáo, danh mục Lô + Loại lỗi. Các danh mục còn lại vẫn chỉ admin.
  const isStaff = isAdmin || isThuKho;

  return { user, login, logout, isAdmin, isThuKho, isNhanVien, isStaff };
}
