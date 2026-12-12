const code = document.getElementById("code");
const automatic = document.getElementById("automatic");
const status = document.getElementById("status");
const show = (result) => {
    status.dataset.ok = String(Boolean(result?.ok));
    if (!result?.ok) {
        status.textContent = result?.error || "Chưa lấy dữ liệu.";
        return;
    }
    const coverage = result.coverage;
    const storage = coverage
        ? `\nKho cảm xúc: local ${coverage.localStorageRows || 0} • IndexedDB ${coverage.indexedDbRows || 0}${coverage.indexedDbSupported ? "" : " (chưa đọc được)"}${coverage.truncated ? " • chạm giới hạn đọc" : ""}${coverage.errors?.length ? ` • ${coverage.errors.length} lỗi đọc` : ""}`
        : "";
    status.textContent = `Đã nạp tài khoản ${result.accountUid}\n${result.reactorUids} UID cảm xúc • ${result.groups} nhóm • ${result.messageSnapshots} bản ghi${storage}\nChỉ gồm người Zalo Web cung cấp; không phải toàn bộ roster nhóm.`;
};
const settings = await chrome.storage.local.get(["pairingCode", "automatic", "lastResult"]);
code.value = settings.pairingCode || "";
automatic.checked = settings.automatic !== false;
if (settings.lastResult) show(settings.lastResult);
document.getElementById("save").onclick = async () => {
    await chrome.storage.local.set({ pairingCode: code.value.trim(), automatic: automatic.checked });
    status.textContent = "Đã lưu kết nối. Mở tab Zalo Web rồi bấm lấy dữ liệu.";
    status.dataset.ok = "true";
};
document.getElementById("capture").onclick = async () => {
    const button = document.getElementById("capture");
    button.disabled = true;
    try {
        await chrome.storage.local.set({ pairingCode: code.value.trim(), automatic: automatic.checked });
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.url?.startsWith("https://chat.zalo.me/")) throw new Error("Hãy mở tab https://chat.zalo.me rồi bấm tiện ích tại đó.");
        show(await chrome.tabs.sendMessage(tab.id, { action: "capture" }));
    } catch (error) { show({ ok: false, error: error.message }); }
    finally { button.disabled = false; }
};
