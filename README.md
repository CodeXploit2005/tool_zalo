# zalo-tool — Quản lý nhóm & kéo mem Zalo

CLI Node.js dựng trên [zca-js](https://github.com/RFS-ADRENO/zca-js) v2.4.0 (unofficial Zalo Web API).
Dùng tài khoản Zalo **của bạn** (đăng nhập QR), không cần API key, không qua server trung gian nào.

## 1. Cài

```bash
npm install
node zalo-tool.mjs
```

Yêu cầu: Node 18+ (đã test trên Node 22).

### Giao diện local và cảm xúc từ Zalo Web

```bash
npm --prefix dashboard install
npm run build:ui
npm run ui
# Chạy trong terminal khác:
npm --prefix dashboard start
```

Mở http://localhost:3000, thêm tài khoản bằng QR rồi vào màn hình thành viên và chọn **Cảm xúc từ Zalo Web → Kết nối Zalo Web**. Chrome hoặc Edge được mở với hồ sơ riêng, giữ phiên cho lần sau. Có thể cấu hình đường dẫn trình duyệt bằng `ZALO_CHROME_PATH`.

Quét QR bằng đúng tài khoản đã chọn, mở nhóm và danh sách cảm xúc trong cửa sổ riêng. Tool đọc kho Web mỗi 10 giây, lưu theo tài khoản và từ chối nhập khi tài khoản không khớp. Realtime API được tạm dừng trong lúc phiên Web riêng hoạt động. Chỉ những UID thực sự có trong kho Web được nhập; tính năng không bảo đảm khôi phục đủ lịch sử cảm xúc của nhóm.

Kiểm tra tự động: `node --test *.test.mjs browser-extension/exporter.test.mjs` và `npm run build:ui`. Việc lấy đủ 5 UID QT8 từ tài khoản thật vẫn cần kiểm chứng sau khi đăng nhập.

### Triển khai Render

Dùng thư mục gốc repository (để trống Root Directory), Build Command `npm ci && npm --prefix dashboard ci && npm run build:ui`, Start Command `npm start`. Lệnh này chạy backend nội bộ cổng 3456 trước, rồi chạy giao diện trên cổng `PORT` của Render.

Trong Environment, đặt `SESSION_SECRET` là một khóa ngẫu nhiên cố định ít nhất 32 ký tự; giữ nguyên khóa giữa các lần triển khai để đọc lại phiên đã mã hóa. Có thể tạo khóa trên máy riêng bằng `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Không đưa khóa vào Git hoặc gửi qua tin nhắn. Đặt `ZALO_DATA_DIR` vào đường dẫn disk bền vững nếu dịch vụ có disk.

Sau triển khai, `/api/health` phải trả JSON có `ok: true`, `/api/accounts` phải trả JSON thay vì HTTP 500. Nếu giao diện mở được nhưng API lỗi, xem backend log và kiểm tra Start Command cùng `SESSION_SECRET`. Tính năng cửa sổ Zalo Web riêng cần Chrome/Edge trên máy chủ; bản Render chưa cấu hình trình duyệt sẽ báo không hỗ trợ, vẫn có thể dùng tính năng này trên máy local.

## 2. Đăng nhập (1 lần)

```bash
node zalo-tool.mjs login
```

- Terminal in ra `qr.png` → mở file, quét bằng app Zalo trên điện thoại → xác nhận.
- Sau khi xong, `session.json` được lưu tại thư mục hiện tại. Các lệnh sau dùng lại session này.
- Session Zalo sống vài ngày → tuần. Hết hạn thì `login` lại.
- **Giữ `session.json` như mật khẩu.** Ai có file này là vào được acc của bạn.

Kiểm tra:

```bash
node zalo-tool.mjs me
```

## 3. Các lệnh

| Lệnh | Việc |
|---|---|
| `login` | Đăng nhập QR, lưu session |
| `me` | UID / tên / SĐT của acc đang dùng |
| `groups [--csv]` | Liệt kê toàn bộ nhóm: grid, tên, sĩ số, có phải admin không |
| `members <grid> [--detail] [--csv mem.csv]` | Dump thành viên 1 nhóm ra CSV (uid, tên, admin, avatar) |
| `invite <grid> --file list.txt [--batch 3] [--delay 5] [--dry]` | Mời hàng loạt uid vào 1 nhóm |
| `create "<tên nhóm>" --file list.txt` | Tạo nhóm mới từ danh sách uid |
| `join <link nhóm>` | Vào nhóm bằng link mời |
| `send [--group\|--user] (--file list.txt \| <id...>) (--msg "..." \| --msg-file m.txt) [--delay 8] [--dry]` | Gửi tin nhắn / rải link hàng loạt tới danh sách nhóm hoặc UID cá nhân |

`<grid>` là ID nhóm — lấy từ cột đầu của `groups`.

### Ví dụ luồng kéo mem

**A. Quét mem nhóm cũ → mời sang nhóm mới (cách phổ biến nhất)**

```bash
node zalo-tool.mjs groups                       # tìm grid nhóm nguồn + nhóm đích
node zalo-tool.mjs members 1234567890 --detail --csv mem.csv
node zalo-tool.mjs invite 9876543210 --file mem.csv --batch 3 --delay 8 --dry
node zalo-tool.mjs invite 9876543210 --file mem.csv --batch 3 --delay 8
```

`mem.csv` có header `uid,name,...` → tool tự đọc cột uid, tự bỏ người đã ở trong nhóm đích và bỏ chính bạn.
`--dry` chạy thử không gửi thật. Bỏ `--dry` mới gửi.

**B. Tạo nhóm mới từ danh sách bạn bè**

```bash
node zalo-tool.mjs create "Nhóm KH T12" --file uids.txt
```

`uids.txt` mỗi dòng 1 uid.

**C. Vào nhóm qua link rồi quét mem**

```bash
node zalo-tool.mjs join https://zalo.me/g/xxxxxxxx
node zalo-tool.mjs members <grid> --detail --csv mem.csv
```

**D. Gửi tin nhắn / rải link hàng loạt (nhóm hoặc UID cá nhân)**

```bash
# Chạy thử (--dry) trước khi gửi thật tới danh sách nhóm từ groups.csv
node zalo-tool.mjs send --group --file groups.csv --msg "Nội dung kèm https://example.com" --delay 10 --dry

# Gửi thật tới danh sách UID từ mem.csv, đọc nội dung từ file msg.txt
node zalo-tool.mjs send --user --file mem.csv --msg-file msg.txt --delay 10
```

## 4. Danh sách uid lấy từ đâu

- Từ nhóm bạn đã ở: lệnh `members`.
- Từ bạn bè: `zca-js` có `getAllFriends()` — thêm 3 dòng vào `cmdMe` hoặc viết script riêng:
  ```js
  const friends = await api.getAllFriends();
  friends.forEach(f => console.log(f.userId, f.displayName));
  ```
- Từ file CSV bạn có sẵn (xuất từ CRM, từ tool khác).

## 5. Thực tế về Zalo — đọc trước khi chạy số lớn

1. **Mời ≠ vào nhóm ngay.** `addUserToGroup` gửi lời mời; người nhận phải bấm đồng ý. Tool báo `sent` = đã gửi, không phải đã vào.
2. **Người lạ thường không nhận được.** Zalo chặn/hạn chế mời người không phải bạn bè. Muốn tỉ lệ cao: kết bạn trước → vài ngày sau mới mời.
3. **Không có giới hạn công bố.** Zalo không public rate limit. Kinh nghiệm cộng đồng: batch 3–5 uid, nghỉ 5–10s, mỗi ngày vài trăm lời mời là ngưỡng acc thường bị gắn cờ. Đây là kinh nghiệm, không phải số liệu chính thức.
4. **Acc dễ bị khóa.** Spam invite là lý do khóa phổ biến nhất. Dùng acc phụ để test, đừng dùng acc chính có nhiều khách.
5. **Sĩ số nhóm** mặc định ~1000 mem (nhóm thường), max ghi trong `groups`.
6. **Không dump được data server của VinaZalo hay tool khác** — cái đó nằm trên server họ. Tool này chạy trên acc của bạn, gọi trực tiếp Zalo.

## 6. An toàn

- `session.json` = quyền vào acc. Không commit, không gửi cho ai.
- Chạy trên VPS IP sạch tốt hơn IP nhà (nhiều acc/IP dễ bị Zalo gắn cờ).
- Đa acc: copy thư mục ra nhiều bản, mỗi bản 1 `session.json`. Proxy thì thêm `agent` vào `Zalo` options (`zca-js` nhận `agent` trong constructor).

## 7. Lỗi thường gặp

| Lỗi | Nghĩa |
|---|---|
| `Chua co session.json` | Chưa `login` |
| `Đăng nhập thất bại` | Session hết hạn → `login` lại |
| `240` khi `join` | Nhóm bật duyệt thành viên, phải chờ admin |
| `178` khi `join` | Đã ở trong nhóm rồi |
| `errorMembers` có uid | Người đó chặn mời / đã ở nhóm / không hợp lệ |

License: MIT. Dùng theo rủi ro của bạn.
