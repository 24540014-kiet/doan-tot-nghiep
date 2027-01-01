import client from './client';

// Tải file Excel từ 1 endpoint export, kích hoạt tải xuống trên trình duyệt
export async function downloadExcel(url, params, fileName) {
  let res;
  try {
    res = await client.get(url, { params, responseType: 'blob' });
  } catch {
    alert('Không tải được file Excel. Hãy thử lại.');
    return;
  }
  const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName || 'export.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}
