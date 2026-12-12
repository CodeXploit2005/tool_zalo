import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { trackConnection, connectionSnapshot, ensureListenerStarted, ensureConnection, waitForConnection, syncWithConnection } from "./sync-connection.mjs";

test("sync waits for cipher key instead of a fixed delay", async () => {
    const listener = new EventEmitter();
    let calls = 0;
    const api = { listener, syncMessages: async () => { calls++; return { conversations: [] }; } };
    const pending = syncWithConnection(api, {}, () => {}, 100);
    assert.equal(calls, 0);
    listener.emit("connected");
    assert.equal(calls, 0);
    listener.emit("cipher_key", "test");
    await pending;
    assert.equal(calls, 1);
});

test("cmd 590 network closure waits for reconnect then retries once", async () => {
    const listener = new EventEmitter();
    trackConnection(listener);
    listener.emit("cipher_key", "test");
    let calls = 0;
    let retries = 0;
    const api = { listener, syncMessages: async () => {
        if (++calls === 1) {
            listener.emit("disconnected", 1006);
            setImmediate(() => listener.emit("cipher_key", "new-test"));
            throw new Error("Connection closed before the response arrived (cmd 590)");
        }
        return { conversations: [] };
    } };
    await syncWithConnection(api, {}, () => retries++, 100);
    assert.equal(calls, 2);
    assert.equal(retries, 1);
});

test("duplicate connection is explained without retrying", async () => {
    const listener = new EventEmitter();
    trackConnection(listener);
    listener.emit("cipher_key", "test");
    let calls = 0;
    const api = { listener, syncMessages: async () => {
        calls++;
        listener.emit("disconnected", 3000);
        throw new Error("Connection closed before the response arrived (cmd 590)");
    } };
    await assert.rejects(syncWithConnection(api, {}), /phiên Web\/PC khác \(3000\)/);
    assert.equal(calls, 1);
});

test("timeout cleans up temporary event handlers", async () => {
    const listener = new EventEmitter();
    trackConnection(listener);
    await assert.rejects(waitForConnection(listener, 5), /Chưa thiết lập/);
    assert.equal(listener.listenerCount("cipher_key"), 1);
    assert.equal(listener.listenerCount("closed"), 1);
});

test("does not replay a sync after phone progress", async () => {
    const listener = new EventEmitter();
    trackConnection(listener);
    listener.emit("cipher_key", "test");
    let calls = 0;
    const api = { listener, syncMessages: async (options) => {
        calls++;
        options.onProgress({ type: "messages", messages: 10 });
        listener.emit("disconnected", 1006);
        throw new Error("Connection closed before the response arrived (cmd 590)");
    } };
    await assert.rejects(syncWithConnection(api, {}), /Kết nối Zalo bị ngắt/);
    assert.equal(calls, 1);
});

function sdkListener({ readyState = null, key, onStart = () => {} } = {}) {
    const listener = new EventEmitter();
    listener.ws = readyState === null ? null : Object.assign(new EventEmitter(), { readyState });
    listener.cipherKey = key;
    listener.starts = 0;
    listener.start = () => {
        assert.equal(listener.ws, null, "The old SDK socket must be cleared before a new start");
        listener.starts++;
        listener.ws = Object.assign(new EventEmitter(), { readyState: 0 });
        onStart(listener);
    };
    listener.stop = () => {
        const previous = listener.ws;
        listener.ws = null;
        listener.cipherKey = undefined;
        if (previous?.readyState !== 3) setImmediate(() => {
            // SDK onclose runs reset() before notifying listeners. Starting earlier would erase the new socket.
            listener.ws = null;
            listener.cipherKey = undefined;
            previous.readyState = 3;
            listener.emit("disconnected", 1000);
            previous.emit("close");
        });
    };
    return listener;
}

test("an already-open SDK listener is ready even if its cipher event preceded tracking", async () => {
    const listener = sdkListener({ readyState: 1, key: "existing-test-key" });
    listener.emit("cipher_key", listener.cipherKey);
    await ensureConnection(listener, { timeoutMs: 10 });
    assert.equal(listener.starts, 0);
    assert.equal(connectionSnapshot(listener).ready, true);
    assert.equal(connectionSnapshot(listener).hasCipherKey, true);
    assert.equal(JSON.stringify(connectionSnapshot(listener)).includes("existing-test-key"), false);
});

test("physical socket closure overrides a stale ready event", async () => {
    const listener = sdkListener({ readyState: 1, key: "test" });
    trackConnection(listener);
    listener.ws.readyState = 3;
    assert.equal(connectionSnapshot(listener).ready, false);
    await assert.rejects(waitForConnection(listener, 5), error => error.code === "ZALO_CONNECTION_TIMEOUT");
});

test("opening a socket alone does not claim readiness before a cipher key", async () => {
    const listener = sdkListener({ readyState: 1 });
    assert.equal(connectionSnapshot(listener).phase, "handshaking");
    await assert.rejects(waitForConnection(listener, 5), /chưa cấp khóa/);
});

test("a stale CLOSED SDK socket is reopened instead of treating Already started as ready", async () => {
    const listener = sdkListener({ readyState: 3, onStart: current => {
        setImmediate(() => {
            current.ws.readyState = 1;
            current.cipherKey = "new-test-key";
            current.emit("cipher_key", current.cipherKey);
        });
    } });
    await ensureConnection(listener, { timeoutMs: 100 });
    assert.equal(listener.starts, 1);
    assert.equal(connectionSnapshot(listener).ready, true);
});

test("handshake recovery waits for old socket close before starting one replacement", async () => {
    let retries = 0;
    const listener = sdkListener({ readyState: 0, onStart: current => {
        setImmediate(() => {
            current.ws.readyState = 1;
            current.cipherKey = "recovered-test-key";
            current.emit("cipher_key", current.cipherKey);
        });
    } });
    await ensureConnection(listener, { timeoutMs: 10, onReconnect: () => retries++ });
    assert.equal(retries, 1);
    assert.equal(listener.starts, 1);
    assert.equal(connectionSnapshot(listener).ready, true);
});

test("simultaneous connection starts coalesce and terminal closures never auto-retry", async () => {
    const listener = sdkListener();
    await Promise.all([ensureListenerStarted(listener), ensureListenerStarted(listener)]);
    assert.equal(listener.starts, 1);
    listener.emit("disconnected", 3003);
    await assert.rejects(ensureConnection(listener, { timeoutMs: 5 }), /3003/);
    assert.equal(listener.starts, 1);
});

test("an abnormal closure lets the SDK scheduled reconnect run before starting another socket", async () => {
    const listener = sdkListener({ readyState: 1, key: "old-key" });
    trackConnection(listener);
    listener.ws = null;
    listener.cipherKey = undefined;
    listener.emit("disconnected", 1006);
    setImmediate(() => {
        listener.ws = Object.assign(new EventEmitter(), { readyState: 1 });
        listener.cipherKey = "sdk-reconnected-key";
        listener.emit("cipher_key", listener.cipherKey);
    });
    await ensureConnection(listener, { timeoutMs: 100 });
    assert.equal(listener.starts, 0);
    assert.equal(connectionSnapshot(listener).ready, true);
});

test("a manually stopped listener can start again on an explicit sync request", async () => {
    const listener = sdkListener({ onStart: current => {
        setImmediate(() => {
            current.ws.readyState = 1;
            current.cipherKey = "new-test-key";
            current.emit("cipher_key", current.cipherKey);
        });
    } });
    trackConnection(listener);
    listener.emit("closed", 1000);
    await ensureConnection(listener, { timeoutMs: 100 });
    assert.equal(listener.starts, 1);
    assert.equal(connectionSnapshot(listener).ready, true);
});
