import test from "node:test";
import assert from "node:assert/strict";
import { extractIdsFromMessage } from "./member-activity.mjs";

const collect = (message) => {
    const names = new Map();
    const ids = new Set();
    extractIdsFromMessage(message, names, ids);
    return { ids: [...ids], names };
};

test("text, emoji and sticker senders are collected independently of content", () => {
    for (const content of ["xin chào", "❤️👍", { id: "987", catId: 4 }]) {
        assert.deepEqual(collect({ data: { uidFrom: "123", content } }).ids, ["123"]);
    }
});

test("cloud and phone quotes use ownerId; @All is excluded", () => {
    for (const message of [
        { data: { uidFrom: "123", quote: { ownerId: "456", fromD: "An" }, mentions: [{ uid: "789" }, { uid: "-1" }] } },
        { uidFrom: "123", meta: { quote: { ownerId: "456", fromD: "An" }, mentions: [{ uid: "789" }, { uid: "-1" }] } },
    ]) {
        const result = collect(message);
        assert.deepEqual(new Set(result.ids), new Set(["123", "456", "789"]));
        assert.equal(result.names.get("456"), "An");
    }
});

test("reaction uses actor UID, never target message IDs or counts", () => {
    assert.deepEqual(collect({ data: { uidFrom: "123", content: { rMsg: [{ gMsgID: "999" }], rType: 5, count: 26 } } }).ids, ["123"]);
});

test("system members are validated and long UIDs keep precision", () => {
    const uid = "897231905428808355";
    assert.deepEqual(collect({ content: JSON.stringify({ updateMembers: [{ id: uid }, { id: "0" }, { id: "-1" }, {}, { id: 897231905428808355 }] }) }).ids, [uid]);
    assert.deepEqual(collect({ content: "UID 123 mentioned in ordinary text" }).ids, []);
});
