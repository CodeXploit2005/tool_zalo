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

test("replay counts only valid group actor UIDs and can advance past malformed actors", async () => {
    const listener = new EventEmitter();
    const cursors = [];
    const batches = [
        [reaction("110", "0"), reaction("109", "not-a-uid"), { ...reaction("108"), threadId: "not-a-group-id" }],
        [reaction("99", "123")],
        [],
    ];
    listener.requestOldReactions = (_type, cursor) => {
        cursors.push(cursor);
        queueMicrotask(() => listener.emit("old_reactions", batches.shift(), true));
    };

    const result = await pullReactionHistory(listener, 1);

    assert.deepEqual(cursors, [null, "108", "99"]);
    assert.equal(result.events, 1);
    assert.equal(result.pages, 3);
    assert.equal(result.stopped, "no_new_events");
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

function socketListener(batches) {
    const listener = new EventEmitter();
    listener.ws = new EventEmitter();
    listener.cipherKey = 'fixture';
    listener.requests = [];
    listener.sendWs = request => {
        listener.requests.push(request);
        const batch = batches.shift();
        if (!batch) return;
        queueMicrotask(() => {
            const header = Buffer.alloc(4);header[0] = 1;header.writeUInt16LE(request.cmd,1);header[3] = 1;
            listener.ws.emit('message',Buffer.concat([header,Buffer.from(JSON.stringify({encrypt:0,data:JSON.stringify({data:batch})}))]));
        });
    };
    return listener;
}
const rawReaction = {uidFrom:'897231905428808355',idTo:'456',msgId:'999',content:JSON.stringify({rType:5,rMsg:[{gMsgID:'888'}]})};
test('real socket replay follows server action cursor forward and honors more instead of guessing from msgId',async()=>{
    const listener=socketListener([
        {reactGroups:[rawReaction],more:1,lastActionId:'897231905428808351'},
        {reactGroups:[{...rawReaction,msgId:'1000'}],more:0,lastActionId:'897231905428808352'},
    ]);
    const result=await pullReactionHistory(listener,1);
    assert.deepEqual(listener.requests.map(r=>r.data.lastId),['1','897231905428808351']);
    assert.deepEqual(listener.requests.map(r=>r.data.first),[true,false]);
    assert.equal(result.events,2);
    assert.equal(result.stopped,'complete');
    assert.equal(listener.ws.listenerCount('message'),0);
    assert.equal(listener.ws.listenerCount('close'),0);
});
test('socket replay advances empty pages when more is set and reports evicted queues',async()=>{
    const listener=socketListener([
        {reactGroups:[],more:1,lastActionId:'22',queueStatus:{'611_0':{evict:1}}},
        {reactGroups:[rawReaction],more:0,lastActionId:'23'},
    ]);
    const result=await pullReactionHistory(listener,1);
    assert.equal(result.events,1);
    assert.equal(result.pages,2);
    assert.equal(result.evicted,true);
});
test('socket replay rejects repeated cursors and cleans socket observers on timeout',async()=>{
    const listener=socketListener([{reactGroups:[],more:1,lastActionId:'1'}]);
    assert.equal((await pullReactionHistory(listener,1)).stopped,'invalid_cursor');
    assert.equal((await pullReactionHistory(listener,1,{timeoutMs:5})).stopped,'timeout');
    assert.equal(listener.ws.listenerCount('message'),0);
    assert.equal(listener.ws.listenerCount('close'),0);
});
