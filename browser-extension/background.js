chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.action !== "import-snapshot") return;
    if (!sender.url?.startsWith("https://chat.zalo.me/")) {
        reply({ ok: false, error: "Nguồn không phải Zalo Web." });
        return;
    }
    (async () => {
        try {
            const { pairingCode } = await chrome.storage.local.get("pairingCode");
            if (!pairingCode) throw new Error("Chưa có mã kết nối Zalo Tool.");
            const response = await fetch("http://127.0.0.1:3456/api/web-activity/import", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ pairingCode, snapshot: message.snapshot }),
                signal: AbortSignal.timeout(20000),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
            const status = { ...result, ok: true, receivedAt: new Date().toISOString() };
            await chrome.storage.local.set({ lastResult: status });
            reply(status);
        } catch (error) { reply({ ok: false, error: error.message }); }
    })();
    return true;
});
