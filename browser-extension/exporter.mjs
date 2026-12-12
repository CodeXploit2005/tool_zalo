const uidPattern = /^[1-9]\d*$/;

// Zalo's public client maps the source UID to its numeric local-storage prefix
// using sh_user_ids. Prefix 0 is an account index, never a user UID.
export function identifyAccount(storage) {
    const raw = storage.getItem("sh_z_recentuid") || storage.getItem("z_recentuid");
    let uid = String(raw || "");
    try { const parsed = JSON.parse(uid); if (typeof parsed === "string") uid = parsed; } catch { /* plain UID */ }
    let accounts;
    try { accounts = JSON.parse(storage.getItem("sh_user_ids") || "[]"); } catch { accounts = []; }
    if (!uidPattern.test(uid) || !Array.isArray(accounts)) throw new Error("Chưa xác định được tài khoản Zalo Web đang đăng nhập.");
    const prefix = accounts.findIndex((value) => String(value) === uid);
    if (prefix < 0) throw new Error("Không tìm thấy ánh xạ kho dữ liệu của tài khoản này. Không đọc kho tài khoản khác.");
    return { accountUid: uid, prefix: String(prefix) };
}

// Zalo's IDB snowflake adapter (CGkH) stores message IDs padded with '#'
// to 24 characters. Only decode that exact storage representation; actor
// UIDs must still come from the keys of the native reactions map.
export function normalizeRow(raw, { stored = false } = {}) {
    if (!raw || raw.msgType !== "chat.reaction" || !/^g[1-9]\d*$/.test(String(raw.idTo || ""))) return null;
    if (typeof raw.rMsgId === "number" && !Number.isSafeInteger(raw.rMsgId)) return null;
    let messageId = String(raw.rMsgId || "");
    if (stored && messageId.length === 24 && /^#+[1-9]\d*$/.test(messageId)) messageId = messageId.replace(/^#+/, "");
    if (!uidPattern.test(messageId)) return null;
    let reactions = raw.reactions;
    if (typeof reactions === "string") { try { reactions = JSON.parse(reactions); } catch { return null; } }
    if (!reactions || typeof reactions !== "object" || Array.isArray(reactions)) return null;
    const actors = {};
    for (const [uid, counts] of Object.entries(reactions)) {
        if (uid !== "0" && !uidPattern.test(uid)) continue;
        if (!counts || typeof counts !== "object" || Array.isArray(counts)) continue;
        // The official cache uses '9k+' when a reaction counter saturates.
        // Preserve this explicit positive marker; never infer actors from totals.
        actors[uid] = Object.fromEntries(Object.entries(counts).filter(([type, count]) => /^\d+$/.test(type) && ((typeof count === "number" && Number.isFinite(count) && count >= 0) || count === "9k+")));
    }
    return { idTo: String(raw.idTo), msgType: "chat.reaction", rMsgId: messageId, lastUpdate: Number(raw.lastUpdate) || 0, reactions: actors };
}

export function readRecentReactions(storage, account = identifyAccount(storage)) {
    const rows = JSON.parse(storage.getItem(`${account.prefix}_react`) || "[]");
    if (!Array.isArray(rows)) throw new Error("Kho cảm xúc hiện tại có định dạng không hỗ trợ.");
    return rows.map(row => normalizeRow(row)).filter(Boolean);
}

export function matchesReactionDatabase(name, account) {
    // Recognized account partition names only. Unknown layouts are reported,
    // never opened by guessing across other accounts' databases.
    const delimiters = "[_:./-]";
    return [account.prefix, account.accountUid].some((scope) =>
        new RegExp(`(?:^|${delimiters})(?:r_db|Reaction)${delimiters}${scope}(?:$|${delimiters})`, "i").test(name) ||
        new RegExp(`(?:^|${delimiters})${scope}${delimiters}(?:r_db|Reaction)(?:$|${delimiters})`, "i").test(name));
}

async function readDatabase(indexedDB, name, rowLimit) {
    return new Promise((resolve, reject) => {
        let connection;
        const timer = setTimeout(() => { connection?.close(); reject(new Error("Đọc kho cảm xúc quá thời gian chờ.")); }, 10000);
        const done = (result, error) => { clearTimeout(timer); connection?.close(); error ? reject(error) : resolve(result); };
        const request = indexedDB.open(name);
        request.onupgradeneeded = () => { request.transaction.abort(); };
        request.onerror = () => done(null, new Error("Không mở được kho cảm xúc đã có."));
        request.onsuccess = () => {
            connection = request.result;
            const store = [...connection.objectStoreNames].find((s) => /^reaction$/i.test(s));
            if (!store) return done({ rows: [], truncated: false, supported: false });
            const tx = connection.transaction(store, "readonly");
            const rows = [];
            let truncated = false;
            let visited = 0;
            const cursor = tx.objectStore(store).openCursor();
            cursor.onsuccess = () => {
                const entry = cursor.result;
                if (!entry) return;
                if (visited++ >= rowLimit) { truncated = true; return; }
                const row = normalizeRow(entry.value, { stored: true });
                if (row) rows.push(row);
                entry.continue();
            };
            tx.oncomplete = () => done({ rows, truncated, supported: true });
            tx.onerror = tx.onabort = () => done(null, new Error("Không đọc được kho cảm xúc."));
        };
    });
}

export async function collectSnapshot({ storage, indexedDB, groups = [] }) {
    const account = identifyAccount(storage);
    const recent = readRecentReactions(storage, account);
    const coverage = { localStorageRows: recent.length, indexedDbRows: 0, indexedDbSupported: false, truncated: false, errors: [] };
    const reactions = [...recent];
    if (indexedDB?.databases) {
        const databases = await indexedDB.databases();
        for (const database of databases.filter((db) => matchesReactionDatabase(db.name || "", account))) {
            try {
                const result = await readDatabase(indexedDB, database.name, 10000);
                coverage.indexedDbSupported ||= result.supported;
                coverage.indexedDbRows += result.rows.length;
                coverage.truncated ||= result.truncated;
                reactions.push(...result.rows);
            } catch (error) { coverage.errors.push(error.message); }
        }
    }
    const after = identifyAccount(storage);
    if (after.accountUid !== account.accountUid || after.prefix !== account.prefix) throw new Error("Tài khoản Zalo Web vừa thay đổi; chưa gửi dữ liệu. Hãy lấy lại.");
    return { format: "zalo-web-activity/v1", accountUid: account.accountUid, exportedAt: new Date().toISOString(), groups, reactions, coverage };
}

// localStorage can stay unchanged while the phone sync updates IndexedDB. Use
// the collected snapshot as the cache key so automatic capture notices either.
export function snapshotSignature(snapshot) {
    const sortKeys = (value) => {
        if (Array.isArray(value)) return value.map(sortKeys);
        if (!value || typeof value !== "object") return value;
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
    };
    const reactions = [...(snapshot.reactions || [])].map(sortKeys).sort((a, b) =>
        `${a.idTo}:${a.rMsgId}:${a.lastUpdate}:${JSON.stringify(a)}`.localeCompare(`${b.idTo}:${b.rMsgId}:${b.lastUpdate}:${JSON.stringify(b)}`));
    return JSON.stringify(sortKeys({
        format: snapshot.format,
        accountUid: snapshot.accountUid,
        groups: snapshot.groups || [],
        reactions,
        coverage: snapshot.coverage || {},
    }));
}
