export function isCloudHistoryEnd(error) {
    return Number(error?.code) === -69 || /^Stop retry\.?$/i.test(String(error?.message || "").trim());
}

export function describeCloudHistory({ synced = false, filtered = false, messages = 0, error = null, limitReached = false, limit = 0 } = {}) {
    const notices = [];
    const warnings = [];
    if (filtered) {
        notices.push(synced
            ? "Đã đồng bộ điện thoại. Zalo giới hạn lịch sử Cloud của phiên này; kết quả vẫn sử dụng dữ liệu đã đồng bộ và hoạt động đã lưu."
            : "Zalo giới hạn lịch sử Cloud của phiên này. Có thể dùng Đồng bộ ĐT để bổ sung lịch sử điện thoại.");
    } else if (!messages) {
        notices.push(synced
            ? "Đã đồng bộ điện thoại. Cloud không trả thêm tin nhắn; kết quả sử dụng dữ liệu đã lưu."
            : "Cloud không trả thêm tin nhắn. Có thể dùng Đồng bộ ĐT để bổ sung lịch sử điện thoại.");
    }
    if (error && !isCloudHistoryEnd(error)) warnings.push(`Không tải thêm được lịch sử Cloud: ${error.message || error}. Dữ liệu đã lưu vẫn được giữ.`);
    if (limitReached) notices.push(`Đã đọc tới giới hạn ${limit} trang; lịch sử có thể còn tiếp.`);
    return { notices, warnings };
}
