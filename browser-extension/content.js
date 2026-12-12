let previousSignature = "";
let collecting = false;
let exporter;

async function capture(force = false) {
    if (collecting) return { ok: false, error: "Đang đọc dữ liệu, vui lòng chờ." };
    const settings = await chrome.storage.local.get(["pairingCode", "automatic"]);
    if (!settings.pairingCode) return { ok: false, error: "Dán mã kết nối lấy từ Zalo Tool trước." };
    if (!document.querySelector("#sidebarNav")) return { ok: false, error: "Hãy đăng nhập và mở Zalo Web trước." };
    collecting = true;
    try {
        exporter ||= await import(chrome.runtime.getURL("exporter.mjs"));
        // Phone-to-PC sync can update the Reaction IndexedDB without touching
        // the localStorage cache. Collect first so both stores are fingerprinted.
        const snapshot = await exporter.collectSnapshot({ storage: localStorage, indexedDB });
        const signature = exporter.snapshotSignature(snapshot);
        if (!force && signature === previousSignature) return { ok: true, unchanged: true };
        const result = await chrome.runtime.sendMessage({ action: "import-snapshot", snapshot });
        if (result.ok) previousSignature = signature;
        return result;
    } catch (error) { return { ok: false, error: error.message }; }
    finally { collecting = false; }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.action !== "capture") return;
    capture(true).then(reply);
    return true;
});

async function automaticCapture() {
    const settings = await chrome.storage.local.get("automatic");
    if (settings.automatic !== false) {
        const result = await capture();
        if (!result.unchanged) await chrome.storage.local.set({ lastResult: result });
    }
}
setTimeout(automaticCapture, 4000);
setInterval(automaticCapture, 20000);
