import test from "node:test";
import assert from "node:assert/strict";
import { isCloudHistoryEnd, describeCloudHistory } from "./scan-diagnostics.mjs";

test("Stop retry (-69) ends pagination without a failure warning", () => {
    assert.equal(isCloudHistoryEnd({ code: -69, message: "Stop retry" }), true);
    assert.equal(isCloudHistoryEnd(new Error("Stop retry")), true);
    const result = describeCloudHistory({ synced: true, error: { code: -69, message: "Stop retry" } });
    assert.deepEqual(result.warnings, []);
    assert.match(result.notices.join(" "), /Đã đồng bộ điện thoại/);
});

test("filtered Cloud after phone sync never instructs the user to sync again", () => {
    const result = describeCloudHistory({ synced: true, filtered: true });
    assert.equal(result.notices.length, 1);
    assert.match(result.notices[0], /dữ liệu đã đồng bộ/);
    assert.doesNotMatch(result.notices[0], /Hãy|Có thể dùng Đồng bộ/);
    assert.deepEqual(result.warnings, []);
});

test("an account without completed phone sync gets its own guidance", () => {
    const result = describeCloudHistory({ synced: false, filtered: true });
    assert.match(result.notices[0], /Có thể dùng Đồng bộ ĐT/);
    assert.doesNotMatch(result.notices[0], /Đã đồng bộ điện thoại/);
});

test("real network errors remain visible; loaded messages need no empty-history notice", () => {
    const result = describeCloudHistory({ synced: true, messages: 20, error: new Error("network timeout") });
    assert.equal(isCloudHistoryEnd(new Error("network timeout")), false);
    assert.equal(result.notices.length, 0);
    assert.match(result.warnings[0], /network timeout/);
});
