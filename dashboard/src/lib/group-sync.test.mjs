import test from "node:test";
import assert from "node:assert/strict";
import { mergeGroupActivity } from "./group-sync.mjs";

test("group activity follows the matching account when group ids overlap", () => {
  const result = mergeGroupActivity(
    [{ grid: "123", ownerUid: "200", ownerName: "Account 2" }],
    [
      { grid: "123", ownerUid: "100", hasImportedReactions: true },
      { grid: "123", ownerUid: "200", hasSavedActivity: true },
    ],
  );

  assert.equal(result.length, 1);
  assert.equal(result[0].ownerUid, "200");
  assert.equal(result[0].hasSavedActivity, true);
  assert.equal(result[0].hasImportedReactions, undefined);
});

test("ownerless legacy activity can still decorate the matching live group", () => {
  const result = mergeGroupActivity(
    [{ grid: "123", ownerUid: "200" }],
    [{ grid: "123", hasSavedActivity: true }],
  );

  assert.equal(result[0].hasSavedActivity, true);
  assert.equal(result[0].ownerUid, "200");
});

test("saved-only groups remain deduplicated by grid", () => {
  const result = mergeGroupActivity([], [
    { grid: "123", ownerUid: "100" },
    { grid: "123", ownerUid: "200" },
  ], { allowSavedOnly: true });

  assert.deepEqual(result.map(group => group.grid), ["123"]);
});
