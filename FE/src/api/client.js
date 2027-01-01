import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

const client = axios.create({ baseURL });

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (!location.pathname.startsWith('/login')) {
        location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

// Lấy thông báo lỗi từ response backend, có fallback
export function getErrorMessage(err) {
  // đã gửi đi nhưng không có trả lời (server tắt, mất mạng)
  if (err.request && !err.response) return 'Không kết nối được máy chủ';
  return err.response?.data?.message || err.message || 'Đã có lỗi xảy ra';
}

export default client;
