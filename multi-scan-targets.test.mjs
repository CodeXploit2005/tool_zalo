import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMultiScanTargets } from "./multi-scan-targets.mjs";

const accounts = [{ uid: "10001" }, { uid: "20002" }];

test("legacy grid-only targets use the active account", () => {
    assert.deepEqual(normalizeMultiScanTargets(["30003"], "10001", accounts), [
        { grid: "30003", accountUid: "10001" },
    ]);
});

test("account-aware targets keep each group's source account", () => {
    assert.deepEqual(normalizeMultiScanTargets([
        { grid: "30003", accountUid: "10001" },
        { grid: "40004", accountUid: "20002" },
    ], "10001", accounts), [
        { grid: "30003", accountUid: "10001" },
        { grid: "40004", accountUid: "20002" },
    ]);
});

test("exact duplicate targets are removed while same group from different accounts can be scanned", () => {
    assert.deepEqual(normalizeMultiScanTargets([
        { grid: "30003", accountUid: "10001" },
        { grid: "30003", accountUid: "10001" },
        { grid: "30003", accountUid: "20002" },
    ], "10001", accounts), [
        { grid: "30003", accountUid: "10001" },
        { grid: "30003", accountUid: "20002" },
    ]);
});

test("invalid groups and accounts are rejected instead of scanning with the active account", () => {
    assert.throws(() => normalizeMultiScanTargets(["bad-grid"], "10001", accounts), /Mã nhóm/);
    assert.throws(() => normalizeMultiScanTargets([
        { grid: "30003", accountUid: "99999" },
    ], "10001", accounts), /tài khoản nguồn/);
});
