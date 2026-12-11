import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { trackConnection, waitForConnection, syncWithConnection } from "./sync-connection.mjs";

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
