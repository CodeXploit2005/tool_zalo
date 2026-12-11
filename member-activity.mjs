// Only read identity fields; message text, sticker IDs and reaction counts are not UIDs.
export function normalizeUid(value) {
    if (typeof value === "number" && !Number.isSafeInteger(value)) return "";
    const uid = String(value ?? "");
    return /^[1-9]\d*$/.test(uid) ? uid : "";
}

export function extractIdsFromMessage(message, names, ids) {
    const d = message?.data || message || {};
    const add = (raw, name = "") => {
        const uid = normalizeUid(raw);
        if (!uid) return;
        if (!names.has(uid) || (!names.get(uid) && name)) names.set(uid, name);
        ids.add(uid);
    };
    add(d.uidFrom, d.dName);
    for (const mention of d.mentions || d.meta?.mentions || []) add(mention?.uid);
    const quote = d.quote || d.meta?.quote;
    add(quote?.ownerId || quote?.uidFrom, quote?.fromD);
    let content = d.content;
    if (typeof content === "string") {
        try { content = JSON.parse(content); } catch { return; }
    }
    if (!content || typeof content !== "object") return;
    for (const key of ["updateMembers", "uids", "memberIds", "members"]) {
        if (!Array.isArray(content[key])) continue;
        for (const member of content[key]) {
            add(member?.id || member?.uid || member, member?.dName || member?.zaloName);
        }
    }
}
