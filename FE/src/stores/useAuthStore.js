import { create } from 'zustand';
import * as authApi from '../api/authApi';

// Store đăng nhập (Zustand). user khởi tạo ĐỒNG BỘ từ localStorage -> F5 vẫn còn đăng nhập,
// không nháy trang / không bị đá ra /login.
// Giữ đúng 2 key 'token' và 'user' trong localStorage vì api/client.js (interceptor gắn
// Authorization + xử lý 401) cũng đọc/xóa chính 2 key này.
export const useAuthStore = create((set) => ({
  user: (() => {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  })(),

  async login(username, password) {
    const { token, user: u } = await authApi.login(username, password);
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(u));
    set({ user: u });
    return u;
  },

  logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    set({ user: null });
  },
}));
