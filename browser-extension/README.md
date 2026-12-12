# Zalo Web → Zalo Tool

1. Trong tool, vào Thành viên → Kết nối Zalo Web, lấy mã kết nối.
2. Giải nén `zalo-web-bridge.zip` vào một thư mục cố định. Trong Chrome máy tính mở `chrome://extensions`, bật Chế độ nhà phát triển, chọn **Tải tiện ích đã giải nén**, chọn thư mục có `manifest.json`.
3. Tải lại tab `https://chat.zalo.me/` đã đăng nhập. Mở tiện ích từ nút Tiện ích của Chrome, dán mã và chọn **Lưu kết nối**, rồi **Lấy dữ liệu tài khoản này**.
4. Tool tự cập nhật dữ liệu của tài khoản nguồn. Nếu Web đang ở tài khoản B còn tool chọn A, dữ liệu chỉ lưu cho B; chọn B trong tool để xem. B phải được thêm vào tool trước.
5. Dùng **Tải tên & ảnh đại diện** để lấy hồ sơ qua phiên tài khoản của tool. Nếu phiên hết hạn, đăng nhập lại đúng tài khoản; UID đã lưu vẫn còn. Zalo có thể không trả hồ sơ một số UID.

## Phạm vi

- Đọc kho cảm xúc `localStorage` của đúng tài khoản, dựa trên ánh xạ `sh_user_ids` và UID hiện hành; không mặc định prefix 0.
- Thử đọc kho IndexedDB cảm xúc có tên phân vùng tài khoản nhận diện được. Bố cục kho khác không được đoán bằng cách đọc tài khoản khác. Không bảo đảm đã đọc hết lịch sử.
- Bản 1.1.1 đọc mã tin IndexedDB được Zalo đệm `#` đủ 24 ký tự, giữ UID actor từ bản đồ cảm xúc gốc và hỗ trợ bộ đếm `9k+` của Zalo. Khi nâng cấp, tải lại tiện ích trong Chrome rồi tải lại tab Zalo Web.
- Tự nạp sau khi thay đổi tài khoản/kho localStorage, kiểm tra mỗi 20 giây. Bấm lấy thủ công để đọc lại IndexedDB khi cần.
- Đếm UID duy nhất, không dùng tổng tim/like làm số người. Bản ghi mới hơn thay thế trạng thái của cùng tin nhắn.
- Không đọc cookie/mật khẩu, không gửi tin nhắn, không tự mời nhóm. Mã kết nối cho phép ghi dữ liệu vào workspace, nên không chia sẻ mã.
- Đổi mã trong tool sẽ vô hiệu mã trước; cập nhật mã đã lưu ở tiện ích nếu tạo mã mới.

## Nhóm ẩn và điện thoại

Sau khi điện thoại hoàn tất **Đồng bộ tin nhắn sang thiết bị này**, hãy mở đúng tài khoản đó trên Zalo Web, mở tiện ích và bấm **Lấy dữ liệu tài khoản này**. Tự nạp cũng kiểm tra lại kho cảm xúc IndexedDB, vì đồng bộ điện thoại có thể cập nhật kho này mà không đổi localStorage.

Với nhóm ẩn, bridge chỉ thêm UID người thả cảm xúc mà Zalo Web thực sự lưu và trả về. Đây là những người đã tương tác, không phải danh sách đầy đủ thành viên; nó không thể tự suy ra người chưa nói/chưa thả cảm xúc hoặc những UID Zalo không cung cấp. Ảnh tiến độ chuẩn bị dữ liệu chưa xác nhận quá trình đã hoàn tất hay kho cảm xúc đã có actor cũ.

Giao diện tool có bố cục gọn cho điện thoại. Tiện ích chạy trên Chrome máy tính; Chrome điện thoại không chạy tiện ích Chrome desktop. Máy tính cần tiếp tục chạy để nhận dữ liệu. `localhost:3000` trên điện thoại trỏ tới điện thoại, không phải máy tính. Việc mở máy chủ cho điện thoại truy cập cần cấu hình địa chỉ và bảo vệ truy cập riêng; gói này chưa tự công khai máy chủ ra Internet.
