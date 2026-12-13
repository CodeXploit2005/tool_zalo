import { normalizeUid } from "./member-activity.mjs";

// Zalo Web Reaction cache: { idTo: "g<group>", rMsgId, reactions: { uid: { rType: count } } }.
// This is a snapshot, not a replay event and not the message sender's identity.
export function parseWebReactions(input, { grid = "", selfUid = "" } = {}) {
    if (typeof input === "string") input = JSON.parse(input.replace(/^\uFEFF/, ""));
    const rows = Array.isArray(input) ? input : input?.reactions;
    if (!Array.isArray(rows)) throw new Error("Tệp không có danh sách cảm xúc Zalo Web hợp lệ.");
    const latest = new Map();
    for (const row of rows) {
        if (row?.msgType !== "chat.reaction" || !/^g[1-9]\d*$/.test(String(row.idTo || ""))) continue;
        const groupId = String(row.idTo).slice(1);
        if (grid && groupId !== String(grid)) continue;
        const msgId = normalizeUid(row.rMsgId);
        if (!msgId || !row.reactions || typeof row.reactions !== "object" || Array.isArray(row.reactions)) continue;
        const key = `${groupId}:${msgId}`;
        const previous = latest.get(key);
        if (!previous || Number(row.lastUpdate || 0) >= Number(previous.lastUpdate || 0)) latest.set(key, row);
    }
    const groups = new Map();
    for (const row of latest.values()) {
        const groupId = String(row.idTo).slice(1);
        if (!groups.has(groupId)) groups.set(groupId, { grid: groupId, rows: 0, members: new Map() });
        const group = groups.get(groupId);
        group.rows++;
        for (const [rawUid, icons] of Object.entries(row.reactions)) {
            const uid = normalizeUid(rawUid === "0" ? selfUid : rawUid);
            if (!uid || !icons || typeof icons !== "object" || Array.isArray(icons)) continue;
            const types = Object.entries(icons).filter(([type, count]) => /^\d+$/.test(type) && Number.isSafeInteger(Number(type)) && ((typeof count === "number" && Number.isFinite(count) && count > 0) || count === "9k+"));
            if (!types.length) continue;
            if (!group.members.has(uid)) group.members.set(uid, {
                uid, name: "", zaloName: "", avatar: "", isAdmin: false,
                fromChat: false, fromReaction: true, groupId, groupName: groupId,
                reactionSource: "zalo_web", reactionMessageIds: [], reactionTypes: [],
            });
            const member = group.members.get(uid);
            for (const [type] of types) if (!member.reactionTypes.includes(Number(type))) member.reactionTypes.push(Number(type));
            member.reactionMessageIds.push(String(row.rMsgId));
        }
    }
    return [...groups.values()].map((g) => ({ grid: g.grid, rows: g.rows, members: [...g.members.values()] }));
}
