const inflight = new WeakMap();

// The SDK exposes a replay stream, not a per-message list of all reactors.
// Serialize requests because old_reactions responses have no request identifier.
export function pullReactionHistory(listener, groupType, { maxPages = 30, timeoutMs = 3000 } = {}) {
    if (inflight.has(listener)) return inflight.get(listener);
    const task = (async () => {
        let cursor = null;
        let events = 0;
        let pages = 0;
        const seen = new Set();
        for (let page = 0; page < maxPages; page++) {
            const batch = await new Promise((resolve, reject) => {
                const cleanup = () => {
                    clearTimeout(timer);
                    listener.off("old_reactions", receive);
                    listener.off("disconnected", closed);
                };
                const receive = (items, isGroup) => {
                    if (!isGroup) return;
                    cleanup(); resolve(Array.isArray(items) ? items : []);
                };
                const closed = () => { cleanup(); reject(new Error("Kết nối bị ngắt khi tải cảm xúc.")); };
                const timer = setTimeout(() => { cleanup(); resolve(null); }, timeoutMs);
                listener.on("old_reactions", receive);
                listener.on("disconnected", closed);
                try { listener.requestOldReactions(groupType, cursor); }
                catch (error) { cleanup(); reject(error); }
            });
            if (batch === null) return { events, pages, stopped: "timeout" };
            pages++;
            let added = 0;
            const ids = [];
            for (const reaction of batch) {
                const id = String(reaction?.data?.msgId || "");
                if (!/^[1-9]\d*$/.test(id)) continue;
                ids.push(id);
                const key = `${reaction.threadId}:${id}:${reaction.data.uidFrom}`;
                if (!seen.has(key)) { seen.add(key); added++; }
            }
            events += added;
            if (!added || !ids.length) return { events, pages, stopped: "no_new_events" };
            const next = ids.reduce((a, b) => BigInt(a) < BigInt(b) ? a : b);
            if (cursor !== null && BigInt(next) >= BigInt(cursor)) return { events, pages, stopped: "repeated_cursor" };
            cursor = next;
        }
        return { events, pages, stopped: "limit" };
    })();
    inflight.set(listener, task);
    task.finally(() => { if (inflight.get(listener) === task) inflight.delete(listener); }).catch(() => {});
    return task;
}
