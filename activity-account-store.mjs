import fs from "node:fs";
import path from "node:path";
import { normalizeUid } from "./member-activity.mjs";
import { parseWebReactions } from "./web-reaction-import.mjs";

export function accountActivityPath(directory, accountUid) {
    const uid = normalizeUid(accountUid);
    if (!uid) throw new Error("UID tài khoản không hợp lệ.");
    return path.join(directory, "activity", uid);
}

export function readAccountActivity(directory, accountUid) {
    if (!normalizeUid(accountUid)) return { groups: {}, members: [], snapshots: [] };
    try {
        const saved = JSON.parse(fs.readFileSync(path.join(accountActivityPath(directory, accountUid), "web.json"), "utf8"));
        if (saved.accountUid !== String(accountUid)) throw new Error("Account mismatch");
        if (saved.snapshots?.length && saved.members?.some(m => !Array.isArray(m.reactionTypes))) {
            const types = new Map();
            for (const group of parseWebReactions(saved.snapshots, { selfUid: accountUid })) {
                for (const m of group.members) types.set(`${group.grid}_${m.uid}`, m.reactionTypes);
            }
            for (const m of saved.members) m.reactionTypes ??= types.get(`${m.groupId}_${m.uid}`) || [];
        }
        return saved;
    } catch { return { groups: {}, members: [], snapshots: [] }; }
}

export function validateWebSnapshot(input, expectedAccountUid) {
    const snapshot = typeof input === "string" ? JSON.parse(input.replace(/^\uFEFF/, "")) : input;
    if (snapshot?.format !== "zalo-web-activity/v1" || !normalizeUid(snapshot.accountUid)) {
        throw new Error("Dữ liệu thiếu định danh tài khoản nguồn. Hãy lấy bằng tiện ích Zalo Web của tool.");
    }
    if (expectedAccountUid && String(snapshot.accountUid) !== String(expectedAccountUid)) {
        throw new Error("Tài khoản trong dữ liệu Zalo Web khác tài khoản đã chọn. Chưa nhập dữ liệu.");
    }
    if (!Array.isArray(snapshot.reactions)) throw new Error("Thiếu bản ghi cảm xúc.");
    return snapshot;
}

export function saveWebSnapshot(directory, input, expectedAccountUid) {
    const snapshot = validateWebSnapshot(input, expectedAccountUid);
    const accountUid = String(snapshot.accountUid);
    const previous = readAccountActivity(directory, accountUid);
    const latest = new Map();
    for (const row of [...(previous.snapshots || []), ...snapshot.reactions]) {
        if (row?.msgType !== "chat.reaction" || !/^g[1-9]\d*$/.test(String(row.idTo || "")) || !normalizeUid(row.rMsgId)) continue;
        const key = `${row.idTo}:${row.rMsgId}`;
        const prior = latest.get(key);
        if (!prior || Number(row.lastUpdate || 0) >= Number(prior.lastUpdate || 0)) latest.set(key, row);
    }
    const snapshots = [...latest.values()];
    const parsed = parseWebReactions(snapshots, { selfUid: accountUid });
    const groups = {};
    const members = [];
    for (const group of parsed) {
        const supplied = (Array.isArray(snapshot.groups) ? snapshot.groups : []).find((g) => String(g.grid) === group.grid);
        const old = previous.groups?.[group.grid];
        groups[group.grid] = {
            grid: group.grid, name: supplied?.name || old?.name || `Nhóm ${group.grid}`,
            total: Number(supplied?.total) || old?.total || group.members.length,
            max: old?.max || 1000, isAdmin: old?.isAdmin || false, avatar: old?.avatar || "", link: old?.link || "",
            ownerUid: accountUid, hasImportedReactions: true, importedMessages: group.rows,
        };
        for (const member of group.members) members.push({ ...member, accountUid });
    }
    const result = {
        accountUid, groups, members, snapshots, importedAt: new Date().toISOString(),
        exportedAt: snapshot.exportedAt || null, coverage: snapshot.coverage || { source: "import" },
    };
    const target = accountActivityPath(directory, accountUid);
    fs.mkdirSync(target, { recursive: true });
    const destination = path.join(target, "web.json");
    fs.writeFileSync(destination + ".tmp", JSON.stringify(result));
    fs.renameSync(destination + ".tmp", destination);
    return result;
}
