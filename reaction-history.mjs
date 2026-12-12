import { normalizeUid } from "./member-activity.mjs";
import { reactionEvidence } from "./reaction-evidence.mjs";

const inflight = new WeakMap();

// Official Web offline queues advance using the response's lastActionId,
// not the oldest reaction message ID. The SDK event omits this metadata.
async function pullSocketQueue(listener, groupType, { maxPages, timeoutMs }) {
    const { decodeEventData } = await import(new URL('./utils.js', import.meta.resolve('zca-js')));
    const socket = listener.ws;
    const cmd = groupType === 1 ? 611 : 610;
    let cursor = '1', pages = 0, events = 0, evicted = false;
    const seen = new Set();
    for (let page = 0; page < maxPages; page++) {
        const batch = await new Promise((resolve, reject) => {
            const cleanup = () => { clearTimeout(timer); socket.off('message', packet); socket.off('close', closed); };
            const closed = () => { cleanup(); reject(new Error('Kết nối bị ngắt khi tải cảm xúc.')); };
            const packet = async bytes => {
                if (!Buffer.isBuffer(bytes) || bytes.length < 5 || bytes[0] !== 1 || bytes.readUInt16LE(1) !== cmd) return;
                try {
                    const decoded = await decodeEventData(JSON.parse(bytes.subarray(4).toString()), listener.cipherKey);
                    cleanup(); resolve(decoded?.data);
                } catch { cleanup(); reject(new Error('Không đọc được phản hồi hàng đợi cảm xúc Zalo.')); }
            };
            const timer = setTimeout(() => { cleanup(); resolve(null); }, timeoutMs);
            socket.on('message', packet);
            socket.on('close', closed);
            try { listener.sendWs({ version: 1, cmd, subCmd: 1, data: { first: page === 0, lastId: cursor, preIds: [] } }); }
            catch (error) { cleanup(); reject(error); }
        });
        if (!batch) return { events, pages, stopped: 'timeout', evicted, protocol: 'offline_action_cursor' };
        pages++;
        evicted ||= Number(batch.queueStatus?.[`${cmd}_0`]?.evict) === 1;
        for (const data of batch[groupType === 1 ? 'reactGroups' : 'reacts'] || []) {
            const proof = reactionEvidence({ isGroup: groupType === 1, threadId: data.idTo, data });
            if (!proof) continue;
            const key = `${proof.grid}:${proof.reactionEventId}:${proof.uid}`;
            if (!seen.has(key)) { seen.add(key); events++; }
        }
        const summary = { events, pages, evicted, protocol: 'offline_action_cursor' };
        if (!batch.more) return { ...summary, stopped: 'complete' };
        const next = normalizeUid(batch.lastActionId);
        if (!next || next === cursor) return { ...summary, stopped: 'invalid_cursor' };
        cursor = next;
    }
    return { events, pages, stopped: 'limit', evicted, protocol: 'offline_action_cursor' };
}

// The SDK exposes a replay stream, not a per-message list of all reactors.
// Serialize requests because old_reactions responses have no request identifier.
export function pullReactionHistory(listener, groupType, { maxPages = 30, timeoutMs = 3000 } = {}) {
    if (inflight.has(listener)) return inflight.get(listener);
    const task = (async () => {
        if (listener.ws?.on && typeof listener.sendWs === 'function') return pullSocketQueue(listener, groupType, { maxPages, timeoutMs });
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
                const uid = normalizeUid(reaction?.data?.uidFrom);
                const threadId = normalizeUid(String(reaction?.threadId || "").replace(/^g/, ""));
                if (!uid || !threadId) continue;
                const key = `${threadId}:${id}:${uid}`;
                if (!seen.has(key)) { seen.add(key); added++; }
            }
            if (!ids.length) return { events, pages, stopped: "no_new_events" };
            const next = ids.reduce((a, b) => BigInt(a) < BigInt(b) ? a : b);
            if (cursor !== null && BigInt(next) >= BigInt(cursor)) return { events, pages, stopped: "repeated_cursor" };
            events += added;
            cursor = next;
        }
        return { events, pages, stopped: "limit" };
    })();
    inflight.set(listener, task);
    task.finally(() => { if (inflight.get(listener) === task) inflight.delete(listener); }).catch(() => {});
    return task;
}
