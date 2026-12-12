import { normalizeUid } from './member-activity.mjs';

// A reaction's actor is uidFrom. Mentions, quotes, target message IDs and
// counters never establish that another person reacted.
export function reactionEvidence(event) {
    if (event?.isGroup !== true) return null;
    const data = event.data;
    const uid = normalizeUid(data?.uidFrom);
    const grid = normalizeUid(String(event.threadId || '').replace(/^g/, ''));
    let content = data?.content;
    if (typeof content === 'string') {
        try { content = JSON.parse(content); } catch { return null; }
    }
    if (!uid || !grid || !Number.isInteger(content?.rType) || content.rType <= 0) return null;
    const messageIds = [...new Set((Array.isArray(content.rMsg) ? content.rMsg : [])
        .map(target => normalizeUid(target?.gMsgID)).filter(Boolean))];
    return {
        uid, grid, name: typeof data.dName === 'string' ? data.dName : '',
        reactionSource: 'zalo_event', reactionMessageIds: messageIds,
        reactionEventId: normalizeUid(data.msgId),
    };
}
