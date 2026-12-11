import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { pullReactionHistory } from "./reaction-history.mjs";

const reaction = (id, uid = "123") => ({ threadId: "456", data: { msgId: id, uidFrom: uid } });

test("reaction replay follows the oldest cursor without rounding long IDs", async () => {
    const listener = new EventEmitter();
    const cursors = [];
    const batches = [[reaction("897231905428808355"), reaction("897231905428808354")], [reaction("897231905428808353")], []];
    listener.requestOldReactions = (type, cursor) => {
        cursors.push(cursor);
        queueMicrotask(() => listener.emit("old_reactions", batches.shift(), true));
    };
    const result = await pullReactionHistory(listener, 1);
    assert.deepEqual(cursors, [null, "897231905428808354", "897231905428808353"]);
    assert.equal(result.events, 3);
    assert.equal(result.stopped, "no_new_events");
    assert.equal(listener.listenerCount("old_reactions"), 0);
});

test("repeated replay stops instead of counting the same events again", async () => {
    const listener = new EventEmitter();
    listener.requestOldReactions = () => queueMicrotask(() => listener.emit("old_reactions", [reaction("100")], true));
    const result = await pullReactionHistory(listener, 1);
    assert.equal(result.events, 1);
    assert.equal(result.pages, 2);
});

test("concurrent consumers share one replay; personal reactions are ignored", async () => {
    const listener = new EventEmitter();
    let calls = 0;
    listener.requestOldReactions = () => {
        calls++;
        queueMicrotask(() => {
            listener.emit("old_reactions", [reaction("100")], false);
            listener.emit("old_reactions", [], true);
        });
    };
    const a = pullReactionHistory(listener, 1);
    const b = pullReactionHistory(listener, 1);
    assert.equal(a, b);
    assert.equal((await a).events, 0);
    assert.equal(calls, 1);
});

test("no response is reported as timeout and cleans handlers", async () => {
    const listener = new EventEmitter();
    listener.requestOldReactions = () => {};
    const result = await pullReactionHistory(listener, 1, { timeoutMs: 5 });
    assert.equal(result.stopped, "timeout");
    assert.equal(listener.listenerCount("old_reactions"), 0);
    assert.equal(listener.listenerCount("disconnected"), 0);
});

test("disconnect does not masquerade as an empty successful replay", async () => {
    const listener = new EventEmitter();
    listener.requestOldReactions = () => queueMicrotask(() => listener.emit("disconnected", 1006));
    await assert.rejects(pullReactionHistory(listener, 1), /Kết nối bị ngắt/);
    assert.equal(listener.listenerCount("old_reactions"), 0);
});
