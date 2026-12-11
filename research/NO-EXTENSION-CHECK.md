# Kiểm tra các hướng không dùng tiện ích (12/12/2026)

## Kết quả từng phần

| Hướng | Đã kiểm tra gì | Kết luận có căn cứ |
|---|---|---|
| zca-js 2.4.0 trực tiếp | Đối chiếu SDK local với nhánh main GitHub; gọi API hồ sơ và lịch sử của tool hiện tại | Cả hai bị chặn ở khôi phục phiên: “Đăng nhập thất bại”. Chưa chạy được truy vấn lịch sử/hồ sơ thực tế trong phiên này; không coi đây là bằng chứng Zalo không hỗ trợ. |
| Chrome riêng, không extension | Chạy Chrome 158 headless với profile nghiên cứu riêng và CDP pipe; mở chat.zalo.me | Đã mở được trang đăng nhập thật mà không cần extension hay cài thêm package. Đọc dữ liệu tài khoản cần người dùng đăng nhập vào profile này. Xem báo cáo runtime trong outputs/managed-web-feasibility.json. |
| Repo zalo-web-automation | Đọc bridge.js và README trực tiếp | Thực hiện list/open/read/send. Chưa có mã đọc UID người thả cảm xúc. Không thể lấy repo nguyên trạng làm bằng chứng quét đủ thành viên. |
| Repo zola-auto desktop | Đọc package.json, browser.ts, login.ts, electron-builder.yml qua GitHub | Có cấu hình Playwright persistent context và đóng gói Electron/NSIS. Không có bằng chứng ở các tệp này về lấy danh sách cảm xúc. Chưa cài dependency, build hoặc chạy EXE của repo. Đây là hướng đóng gói, không thêm quyền lấy dữ liệu. |

## Mẫu thử độc lập

`research/check-managed-web.mjs` dùng Chrome có sẵn, không thực thi mã của hai repo, không dùng profile Chrome hiện tại, không mở cổng debug TCP, không gửi tin nhắn, không tự thao tác đăng nhập.

- Chạy bình thường: mở Web và báo trạng thái đăng nhập. Khi đã đăng nhập, đọc đúng kho cảm xúc của UID nguồn bằng bộ đọc đã kiểm tra trong tool; bản xuất riêng nằm dưới sessions/research-managed-web/.
- `--wait-login`: xuất ảnh trang QR và chờ tối đa 120 giây để người dùng tự quét và xác nhận.
- `--workspace <id>`: chỉ nhập vào kho tài khoản trùng UID đã được thêm trong workspace; không tự chuyển tài khoản đang chọn trong tool.
- Luôn đóng riêng phiên Chrome do script tạo khi hoàn tất. Báo cáo chỉ chứa trạng thái/số lượng, không chứa cookie hoặc nội dung tin nhắn.
- 29 kiểm thử hiện có đã qua, gồm tách tài khoản, nguồn UID, giữ độ chính xác ID dài, chống trùng và tải hồ sơ. Các kiểm thử này không thay thế xác minh trên nhiều tài khoản thật.

## Nguồn đã đối chiếu

- https://github.com/RFS-ADRENO/zca-js/blob/main/src/apis/listen.ts
- https://github.com/VasiliyDev/zalo-web-automation/blob/main/bridge.js
- https://github.com/minhle20001998/zola-auto/blob/master/src/main/zalo/browser.ts
- https://github.com/minhle20001998/zola-auto/blob/master/src/main/zalo/login.ts
- https://github.com/minhle20001998/zola-auto/blob/master/electron-builder.yml

zalo-web-automation khai báo MIT. GitHub API của zola-auto chưa khai báo giấy phép tại lúc kiểm tra; mẫu thử tự viết, không sao chép mã triển khai của repo đó.

## Lượt xác thực thực tế

- Lượt Chrome chạy nền mở được trang QR. Người dùng báo đã xác nhận thành công trên điện thoại; cửa sổ thử vẫn ở `id.zalo.me` sau 120 giây và khi mở lại. Chưa có trạng thái Web đã đăng nhập, nên chưa có lần đọc cảm xúc mới từ lượt đó.
- Đang thử lại Chrome có giao diện hiển thị trực tiếp để tách ảnh hưởng của chế độ headless. Không tự bấm xác nhận hoặc sao chép cookie từ Chrome đang dùng.
- Kết quả mới đọc từ Web (`freshReactorUids`) tách riêng với tổng đã lưu (`savedReactorUids`), tránh lấy số UID cũ làm kết quả của lần thử mới.
