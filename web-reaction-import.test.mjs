import test from "node:test";
import assert from "node:assert/strict";
import { parseWebReactions } from "./web-reaction-import.mjs";
const row = (overrides = {}) => ({ idTo: "g123", msgType: "chat.reaction", rMsgId: "999", lastUpdate: 1, reactions: { "897231905428808355": { "5": 3 }, "456": { "3": 1 } }, ...overrides });

test("native reaction map yields actor UIDs, not counts or message IDs", () => {
    const [group] = parseWebReactions([row()]);
    assert.deepEqual(group.members.map((m) => m.uid), ["456", "897231905428808355"]);
    assert.equal(group.members.length, 2);
    assert.equal(group.members.every((m) => m.fromReaction && !m.fromChat), true);
});
test("multiple messages deduplicate people and repeated snapshots use the latest state", () => {
    const [group] = parseWebReactions([row(), row({ rMsgId: "998" }), row({ lastUpdate: 2, reactions: { "456": { "3": 0 } } })]);
    assert.equal(group.rows, 2);
    assert.equal(group.members.length, 2);
    assert.deepEqual(group.members.find((m) => m.uid === "456").reactionMessageIds, ["998"]);
});
test("group filter prevents personal and other-group reactions from being imported", () => {
    const groups = parseWebReactions([row(), row({ idTo: "g789" }), row({ idTo: "789" })], { grid: "123" });
    assert.equal(groups.length, 1);
    assert.equal(groups[0].grid, "123");
});
test("self UID is resolved explicitly; invalid and removed reactions are excluded", () => {
    const [group] = parseWebReactions([row({ reactions: { "0": { "5": 1 }, "-1": { "5": 2 }, "888": { "5": 0 }, "777": { "5": "1" } } })], { selfUid: "555" });
    assert.deepEqual(group.members.map((m) => m.uid), ["555"]);
    assert.throws(() => parseWebReactions("[{broken"));
    assert.throws(() => parseWebReactions({ other: [] }), /hợp lệ/);
});
