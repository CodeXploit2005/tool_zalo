const states = new WeakMap();

export function trackConnection(listener) {
    if (states.has(listener)) return states.get(listener);
    const state = { ready: false, closeCode: null };
    states.set(listener, state);
    listener.on("cipher_key", () => { state.ready = true; state.closeCode = null; });
    listener.on("disconnected", (code) => { state.ready = false; state.closeCode = code; });
    listener.on("closed", (code) => { state.ready = false; state.closeCode = code; });
    return state;
}

export function syncConnectionError(error, state) {
    if (state?.closeCode === 3000) return "Kết nối Zalo bị thay thế bởi phiên Web/PC khác (3000). Đóng phiên đang dùng cùng tài khoản rồi bật lại Realtime và đồng bộ.";
    if (state?.closeCode === 3003) return "Zalo đã ngắt phiên đăng nhập (3003). Hãy đăng nhập QR lại rồi đồng bộ.";
    const message = String(error?.message || error);
    if (/Connection closed|Listener is not connected/.test(message)) {
        return `Kết nối Zalo bị ngắt khi đồng bộ${state?.closeCode ? ` (mã ${state.closeCode})` : ""}. Hãy bật lại Realtime rồi thử đồng bộ lại.`;
    }
    return message;
}

export function waitForConnection(listener, timeoutMs = 20000) {
    const state = trackConnection(listener);
    if ([3000, 3003].includes(state.closeCode)) return Promise.reject(new Error(syncConnectionError("", state)));
    if (state.ready) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const cleanup = () => {
            clearTimeout(timer);
            listener.off("cipher_key", ready);
            listener.off("disconnected", closed);
            listener.off("closed", closed);
        };
        const ready = () => { cleanup(); resolve(); };
        const closed = (code) => {
            if (![3000, 3003, 1000].includes(code)) return; // allow the SDK to reconnect after network loss
            cleanup();
            reject(new Error(syncConnectionError(new Error("Connection closed"), state)));
        };
        const timer = setTimeout(() => {
            cleanup();
            reject(new Error("Chưa thiết lập được kết nối Zalo để đồng bộ. Kiểm tra mạng và bật lại Realtime."));
        }, timeoutMs);
        listener.on("cipher_key", ready);
        listener.on("disconnected", closed);
        listener.on("closed", closed);
    });
}

export async function syncWithConnection(api, options, onReconnect = () => {}, timeoutMs = 20000) {
    const state = trackConnection(api.listener);
    let progressed = false;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            await waitForConnection(api.listener, timeoutMs);
            return await api.syncMessages({ ...options, onProgress: (event) => {
                progressed = true;
                options.onProgress?.(event);
            } });
        } catch (error) {
            const transient = /Connection closed before the response arrived|Listener is not connected/.test(String(error?.message));
            if (attempt === 0 && transient && !progressed && ![1000, 3000, 3003].includes(state.closeCode)) {
                onReconnect();
                continue;
            }
            throw new Error(syncConnectionError(error, state));
        }
    }
}
