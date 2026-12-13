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
    if (!uid || !grid || !Number.isSafeInteger(content?.rType) || content.rType < 0) return null;
    const messageIds = [...new Set((Array.isArray(content.rMsg) ? content.rMsg : [])
        .map(target => normalizeUid(target?.gMsgID)).filter(Boolean))];
    // Haha is zero. Ignore empty zero placeholders without a target or icon.
    if (content.rType === 0 && !messageIds.length && content.rIcon !== ':>') return null;
    return {
        reactionTypes: [content.rType],
        uid, grid, name: typeof data.dName === 'string' ? data.dName : '',
        reactionSource: 'zalo_event', reactionMessageIds: messageIds,
        reactionEventId: normalizeUid(data.msgId),
    };
}

// Combine observations for one UID. Keep IDs as strings, including 64-bit IDs.
export function mergeActivity(a, b) {
    const union = key => [...new Set([...(a?.[key] || []), ...(b?.[key] || [])])];
    return {
        fromChat: Boolean(a?.fromChat || b?.fromChat),
        fromReaction: Boolean(a?.fromReaction || b?.fromReaction),
        reactionTypes: union('reactionTypes'),
        reactionMessageIds: union('reactionMessageIds'),
        reactionSource: b?.reactionSource || a?.reactionSource,
    };
}

export function addUniqueMember(map, member) {
    const uid = normalizeUid(member.uid);
    if (!uid) return;
    const old = map.get(uid);
    if (!old) return map.set(uid, { ...member, uid });
    const groupNames = [...new Set([...(old.groupNames || [old.groupName]), member.groupName].filter(Boolean))];
    map.set(uid, { ...old, ...mergeActivity(old, member), groupNames, groupName: groupNames.join(' · '),
        name: old.name || member.name, avatar: old.avatar || member.avatar, zaloName: old.zaloName || member.zaloName,
        isAdmin: Boolean(old.isAdmin || member.isAdmin), fromBoard: Boolean(old.fromBoard || member.fromBoard),
        fromLink: Boolean(old.fromLink || member.fromLink) });
}
