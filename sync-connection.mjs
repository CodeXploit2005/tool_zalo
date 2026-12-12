const states = new WeakMap();
const starts = new WeakMap();
const terminalCodes = new Set([3000, 3003]);

function socketState(listener) {
    return "ws" in listener ? listener.ws?.readyState ?? null : undefined;
}

function refreshState(listener, state) {
    const physicalState = socketState(listener);
    if (physicalState !== undefined) {
        state.ready = physicalState === 1 && Boolean(listener.cipherKey);
    }
    if (state.ready) {
        state.closeCode = null;
        state.readyAt ||= new Date().toISOString();
    }
    return state;
}

export function trackConnection(listener) {
    if (states.has(listener)) return refreshState(listener, states.get(listener));
    const state = { ready: false, closeCode: null, lastError: null, startedAt: null, readyAt: null };
    states.set(listener, state);
    listener.on("connected", () => {
        state.startedAt ||= new Date().toISOString();
        state.ready = false;
        state.readyAt = null;
    });
    listener.on("cipher_key", () => {
        state.ready = true;
        state.closeCode = null;
        state.lastError = null;
        state.readyAt = new Date().toISOString();
        refreshState(listener, state);
    });
    listener.on("error", (error) => { state.lastError = String(error?.message || error || "Lỗi kết nối Zalo"); });
    const closed = (code) => {
        state.ready = false;
        state.readyAt = null;
        state.closeCode = Number(code) || null;
    };
    listener.on("disconnected", closed);
    listener.on("closed", closed);
    return refreshState(listener, state);
}

export function connectionSnapshot(listener) {
    const state = trackConnection(listener);
    const physicalState = socketState(listener);
    return {
        ready: state.ready,
        phase: state.ready ? "ready" : terminalCodes.has(state.closeCode) ? "blocked"
            : physicalState === 0 ? "connecting" : physicalState === 1 ? "handshaking" : "disconnected",
        socketState: physicalState ?? null,
        hasCipherKey: Boolean(listener.cipherKey),
        closeCode: state.closeCode,
        lastError: state.lastError,
        startedAt: state.startedAt,
        readyAt: state.readyAt,
    };
}

export function syncConnectionError(error, state) {
    if (state?.closeCode === 3000) return "Kết nối Zalo bị thay thế bởi phiên Web/PC khác (3000). Đóng phiên đang dùng cùng tài khoản rồi đồng bộ lại.";
    if (state?.closeCode === 3003) return "Zalo đã ngắt phiên đăng nhập (3003). Hãy đăng nhập QR lại rồi đồng bộ.";
    const message = String(error?.message || error);
    if (/Connection closed|Listener is not connected/.test(message)) {
        return `Kết nối Zalo bị ngắt khi đồng bộ${state?.closeCode ? ` (mã ${state.closeCode})` : ""}. Thử đồng bộ lại để tự kết nối.`;
    }
    return message;
}

async function closeCurrentSocket(listener, timeoutMs) {
    const socket = listener.ws;
    if (!socket) return;
    if (socket.readyState === 3) {
        // There can be a stale CLOSED socket after a failed SDK start.
        listener.stop();
        return;
    }
    await new Promise((resolve, reject) => {
        let timer;
        const cleanup = () => { clearTimeout(timer); socket.off("close", closed); };
        const closed = () => { cleanup(); resolve(); };
        socket.once("close", closed);
        timer = setTimeout(() => {
            cleanup();
            reject(new Error("Chưa đóng xong kết nối Zalo cũ để kết nối lại. Hãy thử lại sau vài giây."));
        }, timeoutMs);
        try { listener.stop(); }
        catch (error) { cleanup(); reject(error); }
    });
}

export async function stopListenerSafely(listener, { closeTimeoutMs = 5000 } = {}) {
    if (starts.has(listener)) await starts.get(listener);
    await closeCurrentSocket(listener, closeTimeoutMs);
    const state = trackConnection(listener);
    state.ready = false;
    state.readyAt = null;
    state.closeCode = 1000;
    return state;
}

export async function ensureListenerStarted(listener, { restart = false, closeTimeoutMs = 5000 } = {}) {
    if (starts.has(listener)) return starts.get(listener);
    const work = (async () => {
        const state = trackConnection(listener);
        if (terminalCodes.has(state.closeCode)) throw new Error(syncConnectionError("", state));
        if (typeof listener.start !== "function") return state; // Event-only adapters are started by their owner.
        const physicalState = socketState(listener);
        if (!restart && (physicalState === 0 || physicalState === 1 || (physicalState === undefined && state.ready))) return state;
        // The SDK schedules its own start after abnormal closure. Give that retry
        // time to run; an immediate start here would collide with its timer.
        if (!restart && physicalState === null && state.closeCode && state.closeCode !== 1000) return state;
        if (listener.ws) await closeCurrentSocket(listener, closeTimeoutMs);
        state.ready = false;
        state.readyAt = null;
        state.lastError = null;
        listener.start({ retryOnClose: true });
        // Only an actual new start clears a prior manual/network closure.
        state.closeCode = null;
        state.startedAt = new Date().toISOString();
        return refreshState(listener, state);
    })();
    starts.set(listener, work);
    try { return await work; }
    finally { starts.delete(listener); }
}

export function waitForConnection(listener, timeoutMs = 20000) {
    const state = trackConnection(listener);
    if (terminalCodes.has(state.closeCode)) return Promise.reject(new Error(syncConnectionError("", state)));
    if (state.ready) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const cleanup = () => {
            clearTimeout(timer);
            listener.off("cipher_key", ready);
            listener.off("disconnected", closed);
            listener.off("closed", closed);
        };
        const ready = () => {
            if (!trackConnection(listener).ready) return;
            cleanup(); resolve();
        };
        const closed = (code) => {
            if (![3000, 3003, 1000].includes(Number(code))) return; // Let the SDK retry an abnormal network closure.
            cleanup();
            reject(new Error(syncConnectionError(new Error("Connection closed"), state)));
        };
        const timer = setTimeout(() => {
            cleanup();
            const snapshot = connectionSnapshot(listener);
            const error = new Error(snapshot.phase === "handshaking"
                ? "Zalo đã mở kết nối nhưng chưa cấp khóa đồng bộ. Đang kết nối lại chưa thành công; hãy thử đồng bộ lại."
                : "Chưa thiết lập được kết nối Zalo để đồng bộ. Kiểm tra mạng rồi thử đồng bộ lại.");
            error.code = "ZALO_CONNECTION_TIMEOUT";
            reject(error);
        }, timeoutMs);
        listener.on("cipher_key", ready);
        listener.on("disconnected", closed);
        listener.on("closed", closed);
        // Cover an already-ready SDK socket, including a cipher event before tracking was attached.
        ready();
    });
}

export async function ensureConnection(listener, { timeoutMs = 20000, onReconnect = () => {} } = {}) {
    await ensureListenerStarted(listener);
    try { await waitForConnection(listener, timeoutMs); }
    catch (error) {
        const state = trackConnection(listener);
        if (error.code !== "ZALO_CONNECTION_TIMEOUT" || terminalCodes.has(state.closeCode) || typeof listener.start !== "function") throw error;
        onReconnect(connectionSnapshot(listener));
        await ensureListenerStarted(listener, { restart: true });
        await waitForConnection(listener, timeoutMs);
    }
}

export async function syncWithConnection(api, options, onReconnect = () => {}, timeoutMs = 20000) {
    const state = trackConnection(api.listener);
    let progressed = false;
    await ensureConnection(api.listener, { timeoutMs, onReconnect });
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
                onReconnect(connectionSnapshot(api.listener));
                await ensureConnection(api.listener, { timeoutMs });
                continue;
            }
            throw new Error(syncConnectionError(error, state));
        }
    }
}
