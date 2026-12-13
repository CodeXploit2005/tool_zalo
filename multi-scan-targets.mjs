import { normalizeUid } from "./member-activity.mjs";

/**
 * Resolve legacy grid-only requests and account-aware multi-scan requests to
 * explicit, validated account/group pairs.
 */
export function normalizeMultiScanTargets(rawTargets, activeUid, accounts) {
    if (!Array.isArray(rawTargets)) throw new TypeError("Danh sách nhóm không hợp lệ.");

    const availableAccounts = new Set((accounts || []).map(account => normalizeUid(account?.uid)).filter(Boolean));
    const fallbackUid = normalizeUid(activeUid);
    const targets = [];
    const seen = new Set();

    for (const raw of rawTargets) {
        const target = typeof raw === "string" ? { grid: raw } : raw;
        const grid = normalizeUid(target?.grid);
        if (!grid) throw new TypeError("Mã nhóm không hợp lệ.");

        const hasRequestedAccount = target?.accountUid !== undefined && target?.accountUid !== null && target.accountUid !== "";
        const accountUid = hasRequestedAccount ? normalizeUid(target.accountUid) : fallbackUid;
        if (!accountUid || !availableAccounts.has(accountUid)) {
            throw new TypeError("Không tìm thấy tài khoản nguồn của một nhóm đã chọn. Hãy tải lại danh sách nhóm.");
        }

        const key = `${grid}\u0000${accountUid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        targets.push({ grid, accountUid });
    }

    if (!targets.length) throw new TypeError("Chưa chọn nhóm nào");
    return targets;
}
