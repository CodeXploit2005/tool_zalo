/** Read API responses without exposing Safari's opaque JSON parse errors. */
/** @param {Response} response */
export async function readApiJson(response) {
  const text = await response.text();
  try {
    const data = JSON.parse(text);
    if (data === null || typeof data !== 'object') throw new Error('Invalid API response');
    return data;
  } catch {
    const status = response.status;
    if ([502, 503, 504].includes(status)) {
      throw new Error(`Máy chủ API chưa sẵn sàng (HTTP ${status}). Chờ một chút rồi thử kết nối lại.`);
    }
    if (status === 404) {
      throw new Error('Không tìm thấy API (HTTP 404). Kiểm tra cấu hình chuyển tiếp /api trên máy chủ.');
    }
    throw new Error(`Máy chủ trả dữ liệu không đúng định dạng JSON (HTTP ${status}). Kiểm tra backend và cấu hình chuyển tiếp /api.`);
  }
}
