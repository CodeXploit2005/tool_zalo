#!/usr/bin/env node
// @ts-nocheck
import http from "node:http";
import { resolveMemberProfiles } from "./member-profiles.mjs";
import { accountActivityPath, readAccountActivity, saveWebSnapshot, validateWebSnapshot } from "./activity-account-store.mjs";
import { createPairingCode, verifyPairingCode } from "./web-activity-pairing.mjs";
import { parseWebReactions } from "./web-reaction-import.mjs";
import { isCloudHistoryEnd, describeCloudHistory } from "./scan-diagnostics.mjs";
import { pullReactionHistory } from "./reaction-history.mjs";
import { trackConnection, syncWithConnection } from "./sync-connection.mjs";
import { extractIdsFromMessage, normalizeUid } from "./member-activity.mjs";
import fs from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { fileURLToPath } from "node:url";
import { Zalo, ThreadType, LoginQRCallbackEventType } from "zca-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSIONS_ROOT = path.resolve(__dirname, "sessions");
const PORT = Number(process.env.PORT || 3456);
const STARTED_AT = new Date().toISOString();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sleepJob = async (ms, job) => {
    const end = Date.now() + Math.max(0, ms);
    while (Date.now() < end) {
        if (job?.stopRequested) return;
        await sleep(Math.min(150, end - Date.now()));
    }
};
const rnd = (a, b) => Math.floor(a + Math.random() * (b - a));

const workspaces = new Map();
const wsStorage = new AsyncLocalStorage();

function sanitizeWid(raw) {
    const clean = String(raw || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
    return clean.length >= 4 ? clean : "default";
}

function getWorkspace(wid) {
    const id = sanitizeWid(wid);
    let ws = workspaces.get(id);
    if (!ws) {
        const sessionsDir = path.join(SESSIONS_ROOT, id);
        ws = {
            id,
            sessionsDir,
            activeFile: path.join(sessionsDir, "_active.txt"),
            apiPool: new Map(),
            groupsCache: new Map(),
            friendsCache: new Map(),
            activeUid: null,
            loginState: { status: "idle", qrDataUrl: null, uid: null, error: null },
            currentJob: null,
            multiScanJob: null,
            syncPhoneJob: null,
            listenerActive: false,
            listenerManualStop: false,
            listenerError: null,
            realtimeMap: new Map(),
            rtSaveTimer: null,
            rtLoaded: false,
            activityAccountUid: null,
            uploadedFiles: new Map(),
        };
        try {
            const initialUid = fs.readFileSync(ws.activeFile, "utf8").trim();
            if (normalizeUid(initialUid)) { ws.activeUid = initialUid; activateActivityAccount(ws, initialUid); }
        } catch { /* first use */ }
        workspaces.set(id, ws);
    }
    return ws;
}

function writeRealtimeAccount(ws, uid, members) {
    if (!normalizeUid(uid)) return;
    const directory = accountActivityPath(ws.sessionsDir, uid);
    fs.mkdirSync(directory, { recursive: true });
    const destination = path.join(directory, "realtime.json");
    fs.writeFileSync(destination + ".tmp", JSON.stringify([...members.values()].map((m) => ({ ...m, accountUid: String(uid) }))));
    fs.renameSync(destination + ".tmp", destination);
}

function loadRealtimeAccount(ws, uid) {
    try {
        const rows = JSON.parse(fs.readFileSync(path.join(accountActivityPath(ws.sessionsDir, uid), "realtime.json"), "utf8"));
        return new Map(rows.filter((m) => m.accountUid === String(uid)).map((m) => [`${m.groupId || m.groupName}_${m.uid}`, m]));
    } catch { return new Map(); }
}

function activateActivityAccount(ws, uid) {
    uid = normalizeUid(uid);
    if (ws.activityAccountUid === uid) return;
    if (ws.rtSaveTimer) { clearTimeout(ws.rtSaveTimer); ws.rtSaveTimer = null; }
    if (ws.activityAccountUid) writeRealtimeAccount(ws, ws.activityAccountUid, ws.realtimeMap);
    ws.realtimeMap = loadRealtimeAccount(ws, uid);
    ws.activityAccountUid = uid || null;
}

function activityEntriesFor(ws, uid = ws.activeUid) {
    const realtime = uid === ws.activityAccountUid ? ws.realtimeMap : loadRealtimeAccount(ws, uid);
    const merged = new Map(realtime);
    for (const member of readAccountActivity(ws.sessionsDir, uid).members) {
        const key = `${member.groupId}_${member.uid}`;
        const previous = merged.get(key);
        merged.set(key, { ...member, ...previous, accountUid: String(uid), fromReaction: true, reactionSource: "zalo_web", reactionMessageIds: member.reactionMessageIds });
    }
    try {
        const profiles = JSON.parse(fs.readFileSync(path.join(accountActivityPath(ws.sessionsDir, uid), "profiles.json"), "utf8"));
        for (const [key, member] of merged) if (profiles[member.uid]) merged.set(key, { ...member, ...profiles[member.uid] });
    } catch { /* profiles are optional */ }
    return merged;
}

function readActivityGroups(ws, uid = ws.activeUid) {
    return readAccountActivity(ws.sessionsDir, uid).groups;
}

function savedActivityResult(ws, grid, uid = ws.activeUid) {
    const group = readActivityGroups(ws, uid)[grid];
    if (!group) return null;
    const members = [...activityEntriesFor(ws, uid).values()]
        .filter((m) => String(m.groupId || m.groupName) === String(grid))
        .map((m) => ({ ...m, groupId: String(grid), groupName: group.name, avatar: m.avatar || "" }));
    return {
        accountUid: String(uid), groupName: group.name, totalMember: group.total || members.length, isHidden: group.isHidden || false,
        scannedFromChat: members.filter((m) => m.fromChat).length,
        scannedFromReactions: members.filter((m) => m.fromReaction).length,
        warnings: [], notices: ["Dữ liệu được lấy từ đúng tài khoản Zalo Web đã kết nối. Chỉ bao gồm cảm xúc có trong kho Web, chưa bảo đảm toàn bộ thành viên nhóm."], members,
    };
}

function readPhoneSyncStatus(ws, uid) {
    if (ws.syncPhoneJob?.accountUid === uid) return ws.syncPhoneJob;
    try {
        const saved = JSON.parse(fs.readFileSync(path.join(ws.sessionsDir, `sync_status_${uid}.json`), "utf8"));
        return saved.accountUid === uid ? saved : null;
    } catch { return null; }
}

function scheduleSaveRealtime(ws) {
    if (ws.rtSaveTimer) return;
    const uid = ws.activityAccountUid;
    ws.rtSaveTimer = setTimeout(() => {
        ws.rtSaveTimer = null;
        if (uid !== ws.activityAccountUid) return;
        try { writeRealtimeAccount(ws, uid, ws.realtimeMap); } catch { /* keep memory data */ }
    }, 5000);
}

function getWs() {
    return wsStorage.getStore() || getWorkspace("default");
}

function wsMap(key) {
    return new Proxy(new Map(), {
        get(_, prop) {
            const m = getWs()[key];
            const val = Reflect.get(m, prop, m);
            return typeof val === "function" ? val.bind(m) : val;
        },
    });
}

const apiPool = wsMap("apiPool");
const realtimeMap = wsMap("realtimeMap");

function ensureSessionsDir() {
    const ws = getWs();
    if (!fs.existsSync(ws.sessionsDir)) fs.mkdirSync(ws.sessionsDir, { recursive: true });
    if (!ws.activeUid && fs.existsSync(ws.activeFile)) {
        const u = fs.readFileSync(ws.activeFile, "utf8").trim();
        if (u && fs.existsSync(path.join(ws.sessionsDir, `${u}.json`))) { ws.activeUid = u; activateActivityAccount(ws, u); }
    }
}

function listAccounts() {
    const ws = getWs();
    ensureSessionsDir();
    const files = fs.readdirSync(ws.sessionsDir).filter((f) => f.endsWith(".json") && !f.startsWith("_"));
    const out = [];
    for (const f of files) {
        try {
            const d = JSON.parse(fs.readFileSync(path.join(ws.sessionsDir, f), "utf8"));
            if (d?.uid) {
                out.push({
                    uid: String(d.uid),
                    name: d.name || `UID ${d.uid}`,
                    phone: d.phone || "(ẩn)",
                    avatar: d.avatar || "",
                    savedAt: d.savedAt || "",
                });
            }
        } catch { /* ignore */ }
    }
    if (!ws.activeUid && out.length) {
        ws.activeUid = out[0].uid;
        activateActivityAccount(ws, ws.activeUid);
        fs.writeFileSync(ws.activeFile, ws.activeUid);
    }
    return out;
}

function loadSession(uid = null) {
    const ws = getWs();
    ensureSessionsDir();
    const targetUid = uid || ws.activeUid || listAccounts()[0]?.uid;
    if (!targetUid) return null;
    const fp = path.join(ws.sessionsDir, `${targetUid}.json`);
    if (!fs.existsSync(fp)) return null;
    return JSON.parse(fs.readFileSync(fp, "utf8"));
}

function saveAccountSession(sessionObj) {
    const ws = getWs();
    ensureSessionsDir();
    const uid = String(sessionObj.uid);
    fs.writeFileSync(path.join(ws.sessionsDir, `${uid}.json`), JSON.stringify(sessionObj, null, 2));
    activateActivityAccount(ws, uid);
    ws.activeUid = uid;
    fs.writeFileSync(ws.activeFile, uid);
    groupsCache.clear();
    friendsCache.clear();
}

const groupsCache = wsMap("groupsCache");
const friendsCache = wsMap("friendsCache");
const CACHE_TTL_MS = 45000;

function isRateLimitError(err) {
    const msg = String(err?.message || err || "");
    return err?.status === 429 || err?.response?.status === 429 || msg.includes("429") || msg.toLowerCase().includes("too many requests");
}

async function withRetry429(fn, retries = 2, baseMs = 1500) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            return await fn();
        } catch (e) {
            lastErr = e;
            if (!isRateLimitError(e) || attempt === retries) throw e;
            await sleep(baseMs * (attempt + 1));
        }
    }
    throw lastErr;
}

function stopActiveListener() {
    const ws = getWs();
    try {
        if (ws.listenerApi) {
            ws.listenerApi.listener.stop();
        }
    } catch { /* ignore */ }
    ws.listenerActive = false;
    ws.listenerError = null;
}

async function imageMetadataGetter(filePath) {
    const stat = fs.statSync(filePath);
    const size = stat.size;
    let width = 800;
    let height = 800;
    try {
        const fd = fs.openSync(filePath, "r");
        const buf = Buffer.alloc(Math.min(65536, size));
        const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
        fs.closeSync(fd);
        // PNG
        if (bytesRead >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
            width = buf.readUInt32BE(16);
            height = buf.readUInt32BE(20);
        } else if (bytesRead >= 10 && buf.toString("ascii", 0, 3) === "GIF") {
            width = buf.readUInt16LE(6);
            height = buf.readUInt16LE(8);
        } else if (bytesRead >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
            let i = 2;
            while (i + 9 < bytesRead) {
                if (buf[i] !== 0xff) break;
                const marker = buf[i + 1];
                const len = buf.readUInt16BE(i + 2);
                if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
                    height = buf.readUInt16BE(i + 5);
                    width = buf.readUInt16BE(i + 7);
                    break;
                }
                if (len < 2) break;
                i += 2 + len;
            }
        } else if (bytesRead >= 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
            const chunk = buf.toString("ascii", 12, 16);
            if (chunk === "VP8X") {
                width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
                height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
            } else if (chunk === "VP8 ") {
                width = buf.readUInt16LE(26) & 0x3fff;
                height = buf.readUInt16LE(28) & 0x3fff;
            } else if (chunk === "VP8L") {
                const bits = buf.readUInt32LE(21);
                width = (bits & 0x3fff) + 1;
                height = ((bits >> 14) & 0x3fff) + 1;
            }
        }
    } catch { /* fallback 800x800 */ }
    return { width, height, size };
}

async function getApi(uid = null) {
    const ws = getWs();
    const s = loadSession(uid);
    if (!s) throw new Error("Chưa đăng nhập tài khoản nào. Hãy bấm Đăng nhập QR.");
    const targetUid = String(s.uid);
    if (apiPool.has(targetUid)) return apiPool.get(targetUid);
    const zalo = new Zalo({ selfListen: false, logging: false, imageMetadataGetter });
    const api = await zalo.login({
        imei: s.imei,
        userAgent: s.userAgent,
        language: s.language || "vi",
        cookie: { url: "https://chat.zalo.me", cookies: s.cookies },
        viewerKey: s.viewerKey,
    });
    trackConnection(api.listener);
    apiPool.set(targetUid, api);
    return api;
}

function parseIds(raw) {
    if (!raw) return [];
    const lines = String(raw).replace(/^\uFEFF/, "").split(/\r?\n/);
    const out = [];
    for (const line of lines) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const parts = t.includes(",") || t.includes(";") ? [t.split(/[,;]/)[0]] : t.split(/\s+/);
        for (const p of parts) {
            const num = p.replace(/[^\d]/g, "");
            if (num) out.push(num);
        }
    }
    return [...new Set(out)];
}

function spinText(template, name = "") {
    let text = String(template || "").replace(/\{name\}/gi, name || "bạn");
    // Replace {opt1|opt2|opt3} recursively for simple spin patterns
    let guard = 0;
    while (/\{([^{}]+)\|([^{}]+)\}/.test(text) && guard++ < 10) {
        text = text.replace(/\{([^{}]+)\}/g, (full, inner) => {
            if (!inner.includes("|")) return full;
            const opts = inner.split("|");
            return opts[Math.floor(Math.random() * opts.length)];
        });
    }
    return text;
}

function json(res, status, data) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(data));
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let data = "";
        req.on("data", (chunk) => {
            data += chunk;
            if (data.length > 100e6) {
                reject(new Error("Payload quá lớn (tối đa 50MB tệp/video)"));
                req.destroy();
            }
        });
        req.on("end", () => {
            try {
                resolve(data ? JSON.parse(data) : {});
            } catch {
                reject(new Error("JSON không hợp lệ"));
            }
        });
        req.on("error", reject);
    });
}

function pushJobLog(msg) {
    const ws = getWs();
    if (!ws.currentJob) return;
    const time = new Date().toLocaleTimeString("vi-VN", { hour12: false });
    ws.currentJob.logs.push(`[${time}] ${msg}`);
    if (ws.currentJob.logs.length > 500) ws.currentJob.logs.shift();
}

async function scanSingleGroupMembers(api, grid, { detail = true, scanChat = true, maxPages = 15, onProgress = null, cacheOnly = false } = {}) {
    const info = await api.getGroupInfo([grid]);
    const g = info.gridInfoMap?.[grid];
    if (!g) throw new Error("Không tìm thấy nhóm " + grid);

    const memVerIds = (g.memVerList || []).map((v) => String(v).split("_")[0]).filter(Boolean);
    const pendingIds = (g.pendingApprove?.uids || []).map((u) => String(u)).filter(Boolean);
    const knownNormalIds = new Set([...(g.memberIds || []), ...memVerIds, ...pendingIds]);
    const baseIds = new Set([...knownNormalIds, ...(g.currentMems || []).map((m) => m.id)]);
    const base = new Map((g.currentMems || []).map((m) => [m.id, m]));

    const chatSenders = new Map();
    const warnings = [];
    const notices = [];
    const phoneSync = readPhoneSyncStatus(getWs(), String(api.getContext().uid));
    const phoneSynced = phoneSync?.status === "done" && Boolean(phoneSync.completedAt);
    let cloudFiltered = false;
    let cloudError = null;
    let chatMessages = 0;
    let chatPages = 0;
    // Merge any Realtime / cached WebSocket UIDs seen in this group
    if (scanChat && getWs().listenerApi === api && getWs().listenerActive) {
        try {
            await pullReactionHistory(api.listener, ThreadType.Group);
        } catch (error) { warnings.push(error.message || String(error)); }
    }
    const reactionIds = new Set();
    const mergeActivityCache = () => {
        for (const rm of activityEntriesFor(getWs(), String(api.getContext().uid)).values()) {
            const uid = normalizeUid(rm.uid);
            if (String(rm.groupId || rm.groupName) !== String(grid) || !uid) continue;
            baseIds.add(uid);
            if (rm.fromReaction) reactionIds.add(uid);
            if (rm.fromChat && !chatSenders.get(uid)) chatSenders.set(uid, rm.name || "");
            if (!base.has(uid) && rm.name) base.set(uid, { id: uid, dName: rm.name, zaloName: rm.zaloName });
        }
    };
    mergeActivityCache();

    const isHidden = Boolean(g.setting?.lockViewMember) || (baseIds.size <= 5 && (g.totalMember || 0) > 10);
    const linkIds = new Set();
    const boardIds = new Set();

    // 1) Try getGroupLinkInfo pagination if group has globalId and we still have fewer IDs than totalMember
    if (!cacheOnly && g.globalId && baseIds.size < (g.totalMember || 0)) {
        const link = `https://zalo.me/g/${g.globalId}`;
        for (let mp = 1; mp <= 20; mp++) {
            try {
                const li = await api.getGroupLinkInfo({ link, memberPage: mp });
                const mems = li?.currentMems || [];
                let added = 0;
                for (const m of mems) {
                    if (m?.id && !baseIds.has(m.id)) {
                        baseIds.add(m.id);
                        linkIds.add(m.id);
                        base.set(m.id, m);
                        added++;
                    }
                }
                if (!li?.hasMoreMember || mems.length === 0 || added === 0) break;
                await sleep(100);
            } catch {
                break;
            }
        }
    }

    // 2) Scan Bảng tin & Polls (getListBoard multi-page + getPollDetail + Reminders)
    if (!cacheOnly && (scanChat || isHidden)) {
        try {
            for (let bp = 1; bp <= 5; bp++) {
                const board = await api.getListBoard({ page: bp, count: 50 }, grid);
                const items = board?.items || [];
                if (!items.length) break;
                for (const item of items) {
                    const d = item?.data;
                    if (!d) continue;
                    if (d.creator) { baseIds.add(String(d.creator)); boardIds.add(String(d.creator)); }
                    if (d.creatorId) { baseIds.add(String(d.creatorId)); boardIds.add(String(d.creatorId)); }
                    if (d.editorId) { baseIds.add(String(d.editorId)); boardIds.add(String(d.editorId)); }
                    if (item.boardType === 3 && d.poll_id) {
                        let poll = d;
                        const hasVoters = Array.isArray(d.options) && d.options.some((o) => Array.isArray(o.voters) && o.voters.length > 0);
                        if (!hasVoters && !d.is_anonymous) {
                            try {
                                poll = await api.getPollDetail(d.poll_id);
                            } catch { /* ignore */ }
                        }
                        for (const opt of poll?.options || []) {
                            for (const vUid of opt?.voters || []) {
                                const u = String(vUid || "");
                                if (u && u !== "0") {
                                    baseIds.add(u);
                                    boardIds.add(u);
                                    if (!chatSenders.has(u)) chatSenders.set(u, "");
                                }
                            }
                        }
                    }
                }
                if (items.length < 50) break;
                await sleep(50);
            }
        } catch { /* ignore board errors */ }

        try {
            const reminders = await api.getListReminder({ page: 1, count: 50 }, grid);
            for (const rem of Array.isArray(reminders) ? reminders : (reminders?.items || [])) {
                if (rem?.creatorId) { baseIds.add(String(rem.creatorId)); boardIds.add(String(rem.creatorId)); }
                const remId = rem?.id || rem?.reminderId;
                if (remId) {
                    try {
                        const resp = await api.getReminderResponses(remId);
                        for (const uObj of resp?.acceptMember || resp?.rejectMember || []) {
                            const u = String(uObj?.userId || uObj?.uid || uObj || "");
                            if (u && u !== "0") {
                                baseIds.add(u);
                                boardIds.add(u);
                                if (!chatSenders.has(u)) chatSenders.set(u, "");
                            }
                        }
                    } catch { /* ignore */ }
                }
            }
        } catch { /* ignore reminder errors */ }
    }

    if (scanChat) {
        let lastMsgId = undefined;
        let isOld = false;
        const limit = maxPages === 0 ? 1000 : Math.min(1000, maxPages);
        let triedOldFallback = false;
        for (let page = 0; page < limit; page++) {
            if (onProgress && page % 5 === 0) onProgress(`Đang đọc trang chat ${page + 1}... (${chatSenders.size} người)`);
            try {
                const r = await api.getCloudMessage(grid, lastMsgId, { isOld });
                cloudError = null;
                const msgs = r.groupMsgs || [];
                chatPages++;
                chatMessages += msgs.length;
                if (r.isFiltered || r.isFilteredByPhase || r.isFilteredByTimeJoin) {
                    cloudFiltered = true;
                }
                for (const m of msgs) {
                    extractIdsFromMessage(m, chatSenders, baseIds);
                }
                if (cloudFiltered && !msgs.length) break;
                if (page === 0 && msgs.length === 0 && !isOld && !triedOldFallback) {
                    triedOldFallback = true;
                    isOld = true;
                    lastMsgId = r.lastMsgId || undefined;
                    await sleep(50);
                    continue;
                }
                if (!r.hasMore || (r.isFiltered === 1 && !msgs.length) || !r.lastMsgId || r.lastMsgId === lastMsgId) {
                    break;
                }
                lastMsgId = r.lastMsgId;
                isOld = Boolean(r.isOld);
                await sleep(50);
            } catch (error) {
                if (isCloudHistoryEnd(error)) break;
                cloudError = error;
                if (page === 0 && !isOld && !triedOldFallback) {
                    triedOldFallback = true;
                    isOld = true;
                    await sleep(50);
                    continue;
                }
                break;
            }
        }
        const diagnostics = describeCloudHistory({ synced: phoneSynced, filtered: cloudFiltered, messages: chatMessages, error: cloudError, limitReached: chatPages >= limit, limit });
        notices.push(...diagnostics.notices);
        warnings.push(...diagnostics.warnings);
    }

    // Include WebSocket batches that arrived while the Cloud/board requests ran.
    mergeActivityCache();
    const ids = [...new Set([...baseIds].map(normalizeUid).filter(Boolean))];
    const members = [];
    if ((scanChat || cacheOnly) && reactionIds.size === 0) {
        notices.push("Chưa nhận được UID từ cảm xúc của nhóm này. Lịch sử tin nhắn đã đồng bộ không kèm danh sách đầy đủ người thả tim/like; bộ đếm cảm xúc trên điện thoại không phải số UID công cụ đã nhận.");
    }

    const buildMember = (id, pr) => {
        const b = base.get(id) || {};
        const chatName = chatSenders.get(id) || "";
        const isAdmin = (g.adminIds || []).includes(id);
        const fromBoard = boardIds.has(id) && !knownNormalIds.has(id);
        const fromLink = linkIds.has(id) && !knownNormalIds.has(id);
        const fromChat = chatSenders.has(id);
        return {
            uid: id,
            name: pr?.displayName || b.dName || b.zaloName || chatName,
            zaloName: pr?.zaloName || b.zaloName || chatName,
            isAdmin,
            fromChat,
            fromReaction: reactionIds.has(id),
            groupId: String(grid),
            fromBoard,
            fromLink,
            groupName: g.name,
            avatar: pr?.avatar || b.avatar || "",
        };
    };

    if (detail && ids.length) {
        for (let i = 0; i < ids.length; i += 40) {
            const chunk = ids.slice(i, i + 40);
            try {
                const p = await api.getGroupMembersInfo(chunk);
                for (const id of chunk) {
                    members.push(buildMember(id, p.profiles?.[id]));
                }
            } catch {
                for (const id of chunk) {
                    members.push(buildMember(id, null));
                }
            }
            if (i + 40 < ids.length) await sleep(120);
        }
    } else {
        for (const id of ids) {
            members.push(buildMember(id, null));
        }
    }

    return {
        groupName: g.name,
        totalMember: g.totalMember || ids.length,
        isHidden,
        scannedFromChat: chatSenders.size,
        scannedFromReactions: reactionIds.size,
        chatMessages: cacheOnly ? undefined : chatMessages,
        chatPages: cacheOnly ? undefined : chatPages,
        warnings: [...new Set(warnings)],
        notices: [...new Set(notices)],
        phoneSynced,
        members,
    };
}

async function startQrLogin() {
    const ws = getWs();
    if (ws.loginState.status === "waiting_qr" || ws.loginState.status === "scanned") return;
    ws.loginState = { status: "waiting_qr", qrDataUrl: null, uid: null, error: null };
    stopActiveListener();
    ws.currentJob = null;
    ws.multiScanJob = null;

    wsStorage.run(ws, async () => {
        try {
            const zalo = new Zalo({ selfListen: false, logging: false, imageMetadataGetter });
            let saved = null;
            const api = await zalo.loginQR({}, (ev) => {
                switch (ev.type) {
                    case LoginQRCallbackEventType.QRCodeGenerated: {
                        const img = ev.data?.image || "";
                        const dataUrl = img.startsWith("data:") ? img : `data:image/png;base64,${img}`;
                        ws.loginState.qrDataUrl = dataUrl;
                        ws.loginState.status = "waiting_qr";
                        break;
                    }
                    case LoginQRCallbackEventType.QRCodeScanned:
                        ws.loginState.status = "scanned";
                        break;
                    case LoginQRCallbackEventType.QRCodeExpired:
                        ws.loginState.status = "error";
                        ws.loginState.error = "QR hết hạn, hãy bấm Đăng nhập QR lại.";
                        break;
                    case LoginQRCallbackEventType.QRCodeDeclined:
                        ws.loginState.status = "error";
                        ws.loginState.error = "Đã từ chối trên điện thoại.";
                        break;
                    case LoginQRCallbackEventType.GotLoginInfo:
                        saved = ev.data;
                        break;
                }
            });

            const ctx = api.getContext();
            const cookies = ctx.cookie.serializeSync().cookies;
            const info = await api.fetchAccountInfo().catch(() => null);
            const p = info?.profile || {};
            const s = {
                imei: ctx.imei,
                userAgent: ctx.userAgent,
                language: ctx.language,
                uid: String(ctx.uid),
                name: p.displayName || p.zaloName || `UID ${ctx.uid}`,
                phone: p.phoneNumber || "(ẩn)",
                avatar: p.avatar || "",
                cookies,
                viewerKey: ctx.loginInfo?.viewerkey || saved?.viewerkey || undefined,
                savedAt: new Date().toISOString(),
            };
            saveAccountSession(s);
            apiPool.set(String(ctx.uid), api);
            ws.listenerManualStop = false;
            startWorkspaceListener(ws, api);
            ws.loginState = { status: "ok", qrDataUrl: null, uid: String(ctx.uid), error: null };
        } catch (e) {
            ws.loginState = { status: "error", qrDataUrl: null, uid: null, error: e.message || String(e) };
        }
    });
}

async function runInviteJob({ grid, link = "", idsRaw, batch = 3, delay = 5, dry = false, maxTargets = 0 }) {
    const uids = parseIds(idsRaw);
    if (!uids.length) throw new Error("Danh sách UID trống");

    const api = await getApi();
    let targetGrid = String(grid || "").trim();
    if (!targetGrid && link && String(link).trim()) {
        const li = await api.getGroupLinkInfo({ link: String(link).trim() });
        targetGrid = String(li?.groupId || "");
    }
    if (!targetGrid) throw new Error("Thiếu nhóm đích (chọn nhóm hoặc dán link nhóm)");
    grid = targetGrid;
    const selfUid = String(api.getContext().uid);

    let existing = new Set();
    try {
        const info = await api.getGroupInfo([grid]);
        const g = info.gridInfoMap?.[grid];
        const memVerIds = (g?.memVerList || []).map((v) => String(v).split("_")[0]).filter(Boolean);
        existing = new Set([...(g?.memberIds || []), ...(g?.currentMems || []).map((m) => m.id), ...memVerIds]);
    } catch { /* ignore */ }

    const ws = getWs();
    let queue = uids.filter((u) => !existing.has(u) && u !== selfUid);
    if (Number(maxTargets) > 0) queue = queue.slice(0, Number(maxTargets));
    const job = {
        id: Date.now(),
        type: "invite",
        running: true,
        stopRequested: false,
        total: queue.length,
        done: 0,
        sent: 0,
        errors: 0,
        logs: [],
    };
    ws.currentJob = job;
    pushJobLog(`Bắt đầu mời ${queue.length} UID vào nhóm ${grid} (bỏ qua ${uids.length - queue.length} trùng/bản thân). ${dry ? "[DRY RUN]" : ""}`);

    wsStorage.run(ws, async () => {
        try {
            const bSize = Math.max(1, Number(batch) || 3);
            const dSec = Math.max(1, Number(delay) || 5);
            for (let i = 0; i < queue.length; i += bSize) {
                if (job.stopRequested) {
                    pushJobLog("Đã dừng theo yêu cầu.");
                    break;
                }
                const chunk = queue.slice(i, i + bSize);
                if (dry) {
                    job.done += chunk.length;
                    pushJobLog(`[DRY] Mời: ${chunk.join(", ")}`);
                } else {
                    try {
                        const r = await api.addUserToGroup(chunk.length === 1 ? chunk[0] : chunk, grid);
                        const errSet = new Set(r.errorMembers || []);
                        const okCount = chunk.filter((u) => !errSet.has(u)).length;
                        job.sent += okCount;
                        job.errors += chunk.length - okCount;
                        job.done += chunk.length;
                        pushJobLog(`Batch ${i + 1}-${i + chunk.length}: OK ${okCount}/${chunk.length}${errSet.size ? ` (lỗi: ${[...errSet].join(",")})` : ""}`);
                    } catch (e) {
                        job.errors += chunk.length;
                        job.done += chunk.length;
                        pushJobLog(`Lỗi batch ${i + 1}: ${e.message || e}`);
                    }
                }
                if (i + bSize < queue.length && !job.stopRequested) {
                    await sleepJob(dSec * 1000 + rnd(-dSec * 400, dSec * 600), job);
                }
            }
            pushJobLog(`Hoàn tất! Đã gửi OK: ${job.sent}/${job.total}, Lỗi: ${job.errors}`);
        } finally {
            job.running = false;
        }
    });
}

async function runJoinJob({ linksRaw, delay = 5, maxTargets = 0 }) {
    let links = [
        ...new Set(
            String(linksRaw || "")
                .split(/[\r\n\s,;]+/)
                .map((s) => s.trim())
                .filter((s) => s && (s.includes("zalo.me/g/") || s.startsWith("http")))
        ),
    ];
    if (Number(maxTargets) > 0) links = links.slice(0, Number(maxTargets));
    if (!links.length) throw new Error("Không tìm thấy link nhóm Zalo hợp lệ nào");
    const ws = getWs();
    const api = await getApi();

    const job = {
        id: Date.now(),
        type: "join",
        running: true,
        stopRequested: false,
        total: links.length,
        done: 0,
        sent: 0,
        errors: 0,
        logs: [],
    };
    ws.currentJob = job;
    pushJobLog(`Bắt đầu tham gia ${links.length} nhóm qua link...`);

    wsStorage.run(ws, async () => {
        try {
            const dSec = Math.max(1, Number(delay) || 5);
            for (let i = 0; i < links.length; i++) {
                if (job.stopRequested) {
                    pushJobLog("Đã dừng theo yêu cầu.");
                    break;
                }
                const link = links[i];
                try {
                    await api.joinGroupLink(link);
                    job.sent += 1;
                    job.done += 1;
                    pushJobLog(`OK (${i + 1}/${links.length}) Đã tham gia: ${link}`);
                } catch (e) {
                    const msg = e.message || String(e);
                    job.errors += 1;
                    job.done += 1;
                    const hint = msg.includes("240")
                        ? " (chờ admin duyệt)"
                        : msg.includes("178")
                            ? " (đã ở trong nhóm)"
                            : "";
                    pushJobLog(`Lỗi (${i + 1}/${links.length}) ${link}: ${msg}${hint}`);
                }
                if (i + 1 < links.length && !job.stopRequested) {
                    await sleepJob(dSec * 1000 + rnd(-dSec * 300, dSec * 500), job);
                }
            }
            pushJobLog(`Hoàn tất! Thành công: ${job.sent}/${job.total}, Lỗi/Chờ duyệt: ${job.errors}`);
        } finally {
            job.running = false;
        }
    });
}

async function runAddFriendJob({ idsRaw, msg = "Chào {name}, kết bạn với mình nhé!", delay = 8, dry = false, namesMap = {}, maxTargets = 0 }) {
    const ids = parseIds(idsRaw);
    if (!ids.length) throw new Error("Danh sách UID trống");
    const ws = getWs();
    const api = await getApi();
    const selfUid = String(api.getContext().uid);
    let queue = ids.filter((id) => id !== selfUid);
    if (Number(maxTargets) > 0) queue = queue.slice(0, Number(maxTargets));

    const job = {
        id: Date.now(),
        type: "addfriend",
        running: true,
        stopRequested: false,
        total: queue.length,
        done: 0,
        sent: 0,
        errors: 0,
        logs: [],
    };
    ws.currentJob = job;
    pushJobLog(`Bắt đầu gửi lời mời kết bạn tới ${queue.length} UID. ${dry ? "[DRY RUN]" : ""}`);

    wsStorage.run(ws, async () => {
        try {
            const dSec = Math.max(1, Number(delay) || 8);
            for (let i = 0; i < queue.length; i++) {
                if (job.stopRequested) {
                    pushJobLog("Đã dừng theo yêu cầu.");
                    break;
                }
                const id = queue[i];
                const finalMsg = spinText(msg, namesMap[id] || "");
                if (dry) {
                    job.done += 1;
                    pushJobLog(`[DRY] Kết bạn (${i + 1}/${queue.length}) -> ${id}: "${finalMsg.slice(0, 60)}"`);
                } else {
                    try {
                        await api.sendFriendRequest(finalMsg, id);
                        job.sent += 1;
                        job.done += 1;
                        pushJobLog(`OK (${i + 1}/${queue.length}) đã gửi kết bạn -> ${id}`);
                    } catch (e) {
                        job.errors += 1;
                        job.done += 1;
                        pushJobLog(`Lỗi (${i + 1}/${queue.length}) -> ${id}: ${e.message || e}`);
                    }
                }
                if (i + 1 < queue.length && !job.stopRequested) {
                    await sleepJob(dSec * 1000 + rnd(-dSec * 400, dSec * 600), job);
                }
            }
            pushJobLog(`Hoàn tất! Gửi kết bạn OK: ${job.sent}/${job.total}, Lỗi: ${job.errors}`);
        } finally {
            job.running = false;
        }
    });
}

async function runSendJob({ targetType, idsRaw, msg = "", delay = 8, dry = false, namesMap = {}, files = [], fileIds = [], repeatCount = 1, maxTargets = 0 }) {
    const ws = getWs();
    const ids = parseIds(idsRaw);
    if (!ids.length) throw new Error("Danh sách ID đích trống");
    const hasBase64Files = Array.isArray(files) && files.length > 0;
    const validFileIds = Array.isArray(fileIds) ? fileIds.filter((fid) => ws.uploadedFiles.has(fid)) : [];
    const hasFiles = hasBase64Files || validFileIds.length > 0;
    if ((!msg || !msg.trim()) && !hasFiles) throw new Error("Cần nhập nội dung tin nhắn hoặc chọn ít nhất 1 tệp/ảnh/video");

    const uploadDir = path.resolve(__dirname, "uploads");
    const tempFiles = [];
    for (const fid of validFileIds) {
        const fp = ws.uploadedFiles.get(fid);
        if (fp && fs.existsSync(fp)) tempFiles.push(fp);
        ws.uploadedFiles.delete(fid);
    }
    if (hasBase64Files && !dry) {
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
        for (const f of files) {
            const safeName = `${Date.now()}-${String(f.name || "file.bin").replace(/[^a-zA-Z0-9._-]/g, "_")}`;
            const fp = path.join(uploadDir, safeName);
            const b64 = String(f.base64 || "").replace(/^data:[^;]+;base64,/, "");
            fs.writeFileSync(fp, Buffer.from(b64, "base64"));
            tempFiles.push(fp);
        }
    }
    if (dry && validFileIds.length > 0) {
        for (const fp of tempFiles) {
            try { fs.unlinkSync(fp); } catch { /* ignore */ }
        }
    }

    const isGroup = targetType === "group";
    const type = isGroup ? ThreadType.Group : ThreadType.User;
    const api = await getApi();
    const selfUid = String(api.getContext().uid);
    let queue = isGroup ? ids : ids.filter((id) => id !== selfUid);
    if (Number(maxTargets) > 0) queue = queue.slice(0, Number(maxTargets));
    const repeat = Math.max(1, Math.min(200, Number(repeatCount) || 1));
    const totalTasks = queue.length * repeat;

    const totalFilesCount = Math.max(files.length, validFileIds.length);
    const job = {
        id: Date.now(),
        type: "send",
        running: true,
        stopRequested: false,
        total: totalTasks,
        done: 0,
        sent: 0,
        errors: 0,
        logs: [],
    };
    ws.currentJob = job;
    pushJobLog(`Bắt đầu gửi tới ${queue.length} ${isGroup ? "nhóm" : "cá nhân"} × ${repeat} lần = ${totalTasks} lượt${hasFiles ? ` (kèm ${totalFilesCount} tệp/ảnh/video)` : ""}. ${dry ? "[DRY RUN]" : ""}`);

    wsStorage.run(ws, async () => {
        try {
            if (tempFiles.length > 0 && !dry && !ws.listenerActive) {
                try {
                    pushJobLog("Đang mở kết nối WebSocket Zalo để xử lý tải lên video/tệp...");
                    api.listener.start({ retryOnClose: true });
                    ws.listenerActive = true;
                    await sleep(1000);
                } catch (e) {
                    if (String(e?.message || "").includes("Already started")) {
                        ws.listenerActive = true;
                    } else {
                        pushJobLog(`Cảnh báo WebSocket: ${e.message || e}`);
                    }
                }
            }
            const dSec = Math.max(1, Number(delay) || 8);
            let step = 0;
            for (let rIdx = 0; rIdx < repeat; rIdx++) {
                if (job.stopRequested) break;
                for (let i = 0; i < queue.length; i++) {
                    if (job.stopRequested) {
                        pushJobLog("Đã dừng theo yêu cầu.");
                        break;
                    }
                    step++;
                    const id = queue[i];
                    const finalMsg = msg?.trim() ? spinText(msg, namesMap[id] || "") : "";
                    if (dry) {
                        job.done += 1;
                        pushJobLog(`[DRY] (${step}/${totalTasks}) -> ${id}: "${finalMsg.slice(0, 50)}"${hasFiles ? ` + ${files.length} file` : ""}`);
                    } else {
                        try {
                            const content = tempFiles.length > 0 ? { msg: finalMsg, attachments: tempFiles } : finalMsg;
                            const sendPromise = api.sendMessage(content, id, type);
                            const r = tempFiles.length > 0
                                ? await Promise.race([
                                    sendPromise,
                                    new Promise((_, reject) => setTimeout(() => reject(new Error("Quá thời gian chờ Zalo xử lý video/tệp (90s)")), 90000)),
                                ])
                                : await sendPromise;
                            job.sent += 1;
                            job.done += 1;
                            pushJobLog(`OK (${step}/${totalTasks}) -> ${id} (msgId=${r?.message?.msgId ?? r?.attachment?.[0]?.msgId ?? ""})`);
                        } catch (e) {
                            job.errors += 1;
                            job.done += 1;
                            pushJobLog(`Lỗi (${step}/${totalTasks}) -> ${id}: ${e.message || e}`);
                        }
                    }
                    if (step < totalTasks && !job.stopRequested) {
                        await sleepJob(dSec * 1000 + rnd(-dSec * 400, dSec * 600), job);
                    }
                }
            }
            pushJobLog(`Hoàn tất! Gửi OK: ${job.sent}/${job.total}, Lỗi: ${job.errors}`);
        } finally {
            for (const fp of tempFiles) {
                try { fs.unlinkSync(fp); } catch { /* ignore */ }
            }
            job.running = false;
        }
    });
}

function startWorkspaceListener(ws, api) {
    trackConnection(api.listener);
    if (ws.listenerApi === api && ws.listenerActive) return;
    if (ws.listenerApi && ws.listenerApi !== api) stopActiveListener();
    ws.listenerApi = api;
    ws.listenerError = null;
    const recordRt = (uid, name, groupName, fromReaction = false) => {
        if (String(api.getContext().uid) !== ws.activityAccountUid) return;
        uid = normalizeUid(uid);
        if (!uid || !groupName) return;
        const key = `${groupName || ""}_${uid}`;
        const prev = ws.realtimeMap.get(key);
        ws.realtimeMap.set(key, {
            uid,
            accountUid: ws.activityAccountUid,
            name: name || prev?.name || "",
            zaloName: name || prev?.zaloName || "",
            isAdmin: false,
            fromChat: !fromReaction || Boolean(prev?.fromChat),
            fromReaction: fromReaction || Boolean(prev?.fromReaction),
            groupId: String(groupName),
            groupName: groupName || "",
            lastSeen: new Date().toLocaleTimeString("vi-VN", { hour12: false }),
        });
        scheduleSaveRealtime(ws);
    };

    try {
        ws.configuredListeners ||= new WeakSet();
        if (!ws.configuredListeners.has(api.listener)) {
        ws.configuredListeners.add(api.listener);
        api.listener.removeAllListeners("message");
        api.listener.removeAllListeners("old_messages");
        api.listener.removeAllListeners("reaction");
        api.listener.removeAllListeners("old_reactions");
        api.listener.removeAllListeners("group_event");
        api.listener.removeAllListeners("typing");
        api.listener.removeAllListeners("error");

        // Keep connection tracking listeners used by phone sync.
        api.listener.on("cipher_key", () => {
            if (ws.listenerApi !== api) return;
            ws.listenerActive = true;
            ws.listenerError = null;
            pullReactionHistory(api.listener, ThreadType.Group).catch(() => {});
            try { api.listener.requestOldMessages(ThreadType.Group); } catch { /* ignore */ }
        });

        const recordMessage = (msg, fromReaction = false) => {
            const names = new Map();
            extractIdsFromMessage(msg, names, new Set());
            for (const [uid, name] of names) recordRt(uid, name, String(msg.threadId || ""), fromReaction);
        };
        api.listener.on("message", (msg) => {
            if (msg.type === ThreadType.Group) recordMessage(msg);
        });
        api.listener.on("old_messages", (msgs, threadType) => {
            if (threadType !== ThreadType.Group) return;
            for (const msg of msgs || []) recordMessage(msg);
        });
        api.listener.on("reaction", (rx) => {
            if (rx.isGroup === true) recordMessage(rx, true);
        });
        api.listener.on("old_reactions", (reactions, isGroup) => {
            if (!isGroup) return;
            for (const rx of reactions || []) recordMessage(rx, true);
        });
        api.listener.on("group_event", (ev) => {
            const ums = ev.data?.updateMembers || [];
            for (const um of ums) {
                recordRt(String(um?.id || ""), um?.dName || "", ev.threadId || "");
            }
        });
        api.listener.on("typing", (tp) => {
            const gid = String(tp.data?.gid || "");
            const uid = String(tp.data?.uid || "");
            if (gid && uid) recordRt(uid, "", gid);
        });
        api.listener.on("error", (err) => {
            ws.listenerError = err?.message || "Lỗi kết nối WebSocket";
        });
        api.listener.on("disconnected", (code, reason) => {
            if (ws.listenerApi !== api) return;
            ws.listenerActive = false;
            ws.listenerError = code === 3000
                ? "Bị ngắt vì đăng nhập Zalo Web ở tab/nơi khác (3000)"
                : `Ngắt kết nối (${code}${reason ? ": " + reason : ""})`;
        });
        api.listener.on("closed", (code, reason) => {
            if (ws.listenerApi !== api) return;
            ws.listenerActive = false;
            if (code !== 1000) {
                ws.listenerError = `Đã đóng kết nối (${code}${reason ? ": " + reason : ""})`;
            }
        });
        }

        try {
            api.listener.start({ retryOnClose: true });
            trackConnection(api.listener).closeCode = null;
        } catch (e) {
            if (!String(e.message || "").includes("Already started")) throw e;
        }
        ws.listenerActive = true;
    } catch (e) {
        ws.listenerError = e.message || String(e);
    }
}

const server = http.createServer((req, res) => {
    const cookieMatch = String(req.headers.cookie || "").match(/(?:^|;\s*)zt_wid=([^;]+)/);
    const rawWid = req.headers["x-workspace-id"] || (cookieMatch ? decodeURIComponent(cookieMatch[1]) : "");
    const ws = getWorkspace(rawWid);
    wsStorage.run(ws, async () => {
        const url = new URL(req.url, `http://localhost:${PORT}`);
        try {
            if (req.method === "GET" && url.pathname === "/api/health") {
                return json(res, 200, { ok: true, version: "account-scoped-web-bridge-v7", startedAt: STARTED_AT });
            }
            if (req.method === "GET" && url.pathname === "/") {
                res.writeHead(302, { Location: "http://localhost:3000" });
                res.end();
                return;
            }

            if (req.method === "GET" && url.pathname === "/api/accounts") {
                const accounts = listAccounts();
                return json(res, 200, { activeUid: ws.activeUid, accounts });
            }

            if (req.method === "POST" && url.pathname === "/api/accounts/check") {
                const accounts = listAccounts();
                const prevActive = ws.activeUid;
                const results = [];
                for (const acc of accounts) {
                    try {
                        const s = loadSession(acc.uid);
                        const api = await getApi(acc.uid);
                        const info = await api.fetchAccountInfo().catch(() => null);
                        const p = info?.profile || {};
                        const updated = {
                            ...s,
                            name: p.displayName || p.zaloName || acc.name,
                            phone: p.phoneNumber || acc.phone || "(ẩn)",
                            avatar: p.avatar || acc.avatar || "",
                        };
                        fs.writeFileSync(path.join(ws.sessionsDir, `${acc.uid}.json`), JSON.stringify(updated, null, 2));
                        results.push({
                            uid: acc.uid,
                            name: updated.name,
                            phone: updated.phone,
                            avatar: updated.avatar,
                            savedAt: updated.savedAt || acc.savedAt,
                            live: true,
                        });
                    } catch (e) {
                        apiPool.delete(acc.uid);
                        results.push({
                            ...acc,
                            live: false,
                            checkError: e.message || "Phiên hết hạn",
                        });
                    }
                }
                ws.activeUid = prevActive;
                return json(res, 200, { activeUid: ws.activeUid, accounts: results });
            }

            if (req.method === "POST" && url.pathname === "/api/accounts/switch") {
                if (ws.syncPhoneJob?.running) return json(res, 409, { error: "Đang đồng bộ điện thoại; chờ hoàn tất trước khi đổi tài khoản hoặc tắt kết nối." });
                const { uid } = await readBody(req);
                if (!uid) return json(res, 400, { error: "Thiếu UID tài khoản" });
                const s = loadSession(String(uid));
                if (!s) return json(res, 404, { error: "Không tìm thấy phiên của tài khoản này" });
                stopActiveListener();
                activateActivityAccount(ws, String(uid));
                groupsCache.clear();
                friendsCache.clear();
                ws.activeUid = String(uid);
                ws.listenerManualStop = false;
                fs.writeFileSync(ws.activeFile, ws.activeUid);
                return json(res, 200, { activeUid: ws.activeUid });
            }

            if (req.method === "POST" && url.pathname === "/api/logout") {
                if (ws.syncPhoneJob?.running) return json(res, 409, { error: "Đang đồng bộ điện thoại; chờ hoàn tất trước khi đổi tài khoản hoặc tắt kết nối." });
                const body = await readBody(req).catch(() => ({}));
                const targetUid = String(body?.uid || ws.activeUid || "");
                if (targetUid) {
                    if (targetUid === ws.activeUid) {
                        stopActiveListener();
                        activateActivityAccount(ws, null);
                    }
                    apiPool.delete(targetUid);
                    groupsCache.clear();
                    friendsCache.clear();
                    const fp = path.join(ws.sessionsDir, `${targetUid}.json`);
                    try { if (fs.existsSync(fp)) fs.unlinkSync(fp); } catch { /* ignore */ }
                    if (ws.activeUid === targetUid) ws.activeUid = null;
                }
                const remaining = listAccounts();
                if (ws.activeUid) {
                    fs.writeFileSync(ws.activeFile, ws.activeUid);
                } else {
                    try { if (fs.existsSync(ws.activeFile)) fs.unlinkSync(ws.activeFile); } catch { /* ignore */ }
                }
                return json(res, 200, { activeUid: ws.activeUid, accounts: remaining });
            }

            if (req.method === "GET" && url.pathname === "/api/me") {
                const s = loadSession();
                if (!s) return json(res, 200, { loggedIn: false, accounts: listAccounts() });
                try {
                    const api = await getApi(s.uid);
                    const ctx = api.getContext();
                    const info = await api.fetchAccountInfo().catch(() => null);
                    const p = info?.profile || {};
                    const updated = {
                        ...s,
                        name: p.displayName || p.zaloName || s.name || "Đã đăng nhập",
                        phone: p.phoneNumber || s.phone || "(ẩn)",
                        avatar: p.avatar || s.avatar || "",
                    };
                    saveAccountSession(updated);
                    if (!ws.listenerActive && !ws.listenerManualStop) {
                        startWorkspaceListener(ws, api);
                    }
                    return json(res, 200, {
                        loggedIn: true,
                        uid: String(ctx.uid),
                        name: updated.name,
                        phone: updated.phone,
                        avatar: updated.avatar,
                        savedAt: s.savedAt,
                        accounts: listAccounts(),
                    });
                } catch (e) {
                    if (s?.uid) apiPool.delete(String(s.uid));
                    return json(res, 200, { loggedIn: false, uid: ws.activeUid, error: e.message, accounts: listAccounts() });
                }
            }

            if (req.method === "POST" && url.pathname === "/api/login") {
                await startQrLogin();
                return json(res, 200, ws.loginState);
            }

            if (req.method === "GET" && url.pathname === "/api/login/status") {
                return json(res, 200, ws.loginState);
            }

            if (req.method === "GET" && url.pathname === "/api/groups") {
                const mergeAll = url.searchParams.get("all") === "1";
                const force = url.searchParams.get("force") === "1";
                const cacheKey = `${ws.activeUid || "default"}_${mergeAll ? "all" : "one"}`;
                const cached = groupsCache.get(cacheKey);
                if (!force && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
                    return json(res, 200, { groups: cached.data, cached: true });
                }

                const fetchGroupsForApi = async (api, ownerUid = "", ownerName = "") => {
                    const resAll = await withRetry429(() => api.getAllGroups());
                    const grids = Object.keys(resAll.gridVerMap || {});
                    const list = [];
                    for (let i = 0; i < grids.length; i += 20) {
                        const chunk = grids.slice(i, i + 20);
                        try {
                            const info = await withRetry429(() => api.getGroupInfo(chunk), 2, 1200);
                            for (const gid of Object.keys(info.gridInfoMap || {})) {
                                const g = info.gridInfoMap[gid];
                                list.push({
                                    grid: gid,
                                    name: g.name,
                                    total: g.totalMember,
                                    max: g.maxMember,
                                    avatar: g.avt || g.fullAvt || "",
                                    isHidden: Boolean(g.setting?.lockViewMember),
                                    isReadOnly: Boolean(g.setting?.lockSendMsg),
                                    isAdmin: (g.adminIds || []).includes(String(api.getContext().uid)),
                                    link: g.globalId ? `https://zalo.me/g/${g.globalId}` : "",
                                    ...(ownerUid ? { ownerUid, ownerName } : {}),
                                });
                            }
                        } catch { /* ignore chunk error */ }
                        if (i + 20 < grids.length) await sleep(350);
                    }
                    return list;
                };

                try {
                    if (!mergeAll) {
                        const api = await getApi();
                        const out = await fetchGroupsForApi(api);
                        out.sort((a, b) => b.total - a.total);
                        groupsCache.set(cacheKey, { ts: Date.now(), data: out });
                        return json(res, 200, { groups: out });
                    }

                    const accounts = listAccounts();
                    if (!accounts.length) {
                        const api = await getApi();
                        const out = await fetchGroupsForApi(api);
                        out.sort((a, b) => b.total - a.total);
                        groupsCache.set(cacheKey, { ts: Date.now(), data: out });
                        return json(res, 200, { groups: out });
                    }

                    const merged = new Map();
                    let lastErr = null;
                    for (let idx = 0; idx < accounts.length; idx++) {
                        const acc = accounts[idx];
                        try {
                            const api = await getApi(acc.uid);
                            const items = await fetchGroupsForApi(api, acc.uid, acc.name || acc.uid);
                            for (const item of items) {
                                const existing = merged.get(item.grid);
                                if (!existing || (!existing.isAdmin && item.isAdmin)) {
                                    merged.set(item.grid, item);
                                }
                            }
                        } catch (err) {
                            lastErr = err;
                        }
                        if (idx + 1 < accounts.length) await sleep(350);
                    }
                    if (merged.size === 0 && lastErr) throw lastErr;
                    const out = [...merged.values()].sort((a, b) => b.total - a.total);
                    groupsCache.set(cacheKey, { ts: Date.now(), data: out });
                    return json(res, 200, { groups: out });
                } catch (err) {
                    if (cached?.data?.length) {
                        return json(res, 200, { groups: cached.data, stale: true });
                    }
                    throw err;
                }
            }

            if (req.method === "GET" && url.pathname === "/api/find-user") {
                const phone = url.searchParams.get("phone")?.trim();
                if (!phone) return json(res, 400, { error: "Thiếu số điện thoại" });
                const api = await getApi();
                const u = await api.findUser(phone);
                if (!u || !u.uid) return json(res, 404, { error: "Không tìm thấy tài khoản Zalo với SĐT này" });
                return json(res, 200, {
                    uid: String(u.uid),
                    name: u.display_name || u.zalo_name || "",
                    zaloName: u.zalo_name || "",
                    avatar: u.avatar || "",
                    phone,
                });
            }

            if (req.method === "POST" && url.pathname === "/api/add-friends") {
                if (ws.currentJob?.running) return json(res, 409, { error: "Đang có tác vụ khác đang chạy." });
                const body = await readBody(req);
                await runAddFriendJob(body);
                return json(res, 200, { started: true, jobId: ws.currentJob.id });
            }

            if (req.method === "GET" && url.pathname === "/api/friends") {
                const mergeAll = url.searchParams.get("all") === "1";
                const force = url.searchParams.get("force") === "1";
                const cacheKey = `${ws.activeUid || "default"}_${mergeAll ? "all" : "one"}`;
                const cached = friendsCache.get(cacheKey);
                if (!force && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
                    return json(res, 200, { friends: cached.data, cached: true });
                }

                const mapFriends = (list, ownerUid = "", ownerName = "") =>
                    (list || []).map((f) => ({
                        uid: String(f.userId || f.uid || ""),
                        name: f.displayName || f.zaloName || "",
                        zaloName: f.zaloName || "",
                        phone: f.phoneNumber || "",
                        avatar: f.avatar || "",
                        ...(ownerUid ? { ownerUid, ownerName } : {}),
                    })).filter((f) => f.uid);

                try {
                    if (!mergeAll) {
                        const api = await getApi();
                        const list = await withRetry429(() => api.getAllFriends());
                        const out = mapFriends(list);
                        friendsCache.set(cacheKey, { ts: Date.now(), data: out });
                        return json(res, 200, { friends: out });
                    }

                    const accounts = listAccounts();
                    if (!accounts.length) {
                        const api = await getApi();
                        const list = await withRetry429(() => api.getAllFriends());
                        const out = mapFriends(list);
                        friendsCache.set(cacheKey, { ts: Date.now(), data: out });
                        return json(res, 200, { friends: out });
                    }

                    const merged = new Map();
                    let lastErr = null;
                    for (let idx = 0; idx < accounts.length; idx++) {
                        const acc = accounts[idx];
                        try {
                            const api = await getApi(acc.uid);
                            const list = await withRetry429(() => api.getAllFriends());
                            for (const f of mapFriends(list, acc.uid, acc.name || acc.uid)) {
                                if (!merged.has(f.uid)) merged.set(f.uid, f);
                            }
                        } catch (err) {
                            lastErr = err;
                        }
                        if (idx + 1 < accounts.length) await sleep(350);
                    }
                    if (merged.size === 0 && lastErr) throw lastErr;
                    const out = [...merged.values()];
                    friendsCache.set(cacheKey, { ts: Date.now(), data: out });
                    return json(res, 200, { friends: out });
                } catch (err) {
                    if (cached?.data?.length) {
                        return json(res, 200, { friends: cached.data, stale: true });
                    }
                    throw err;
                }
            }

            if (req.method === "GET" && url.pathname === "/api/activity/groups") {
                const groups = Object.values(readActivityGroups(ws)).map((g) => ({ ...g, hasImportedReactions: true }));
                return json(res, 200, { groups });
            }

            if (req.method === "POST" && url.pathname === "/api/web-activity/pair") {
                ensureSessionsDir();
                if (!listAccounts().length) return json(res, 400, { error: "Thêm tài khoản vào tool trước khi kết nối Zalo Web." });
                return json(res, 200, createPairingCode(ws.sessionsDir, ws.id));
            }
            if (req.method === "GET" && url.pathname === "/api/web-activity/extension.zip") {
                const archive = path.join(__dirname, "artifacts", "zalo-web-bridge.zip");
                if (!fs.existsSync(archive)) return json(res, 404, { error: "Chưa đóng gói tiện ích." });
                res.writeHead(200, { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="zalo-web-bridge.zip"' });
                return fs.createReadStream(archive).pipe(res);
            }
            if (req.method === "POST" && url.pathname === "/api/web-activity/import") {
                const { pairingCode, snapshot } = await readBody(req);
                let targetWid;
                try { targetWid = verifyPairingCode(SESSIONS_ROOT, pairingCode); }
                catch (error) { return json(res, 401, { error: error.message }); }
                const target = getWorkspace(targetWid);
                const input = validateWebSnapshot(snapshot);
                if (!fs.existsSync(path.join(target.sessionsDir, `${input.accountUid}.json`))) return json(res, 409, { error: "Tài khoản Zalo Web này chưa có trong tool. Thêm đúng tài khoản trước; chưa nhập dữ liệu sang tài khoản khác." });
                const saved = saveWebSnapshot(target.sessionsDir, input);
                return json(res, 200, { accountUid: saved.accountUid, reactorUids: new Set(saved.members.map((m) => m.uid)).size, groups: Object.keys(saved.groups).length, messageSnapshots: saved.snapshots.length, coverage: saved.coverage });
            }
            if (req.method === "POST" && url.pathname === "/api/members/import-web-reactions") {
                const { records, grid, groupName, totalMember, accountUid } = await readBody(req);
                const targetUid = normalizeUid(accountUid || ws.activeUid);
                if (!/^[1-9]\d*$/.test(String(grid || "")) || !targetUid) return json(res, 400, { error: "Chọn tài khoản và nhóm cần nhập." });
                const input = validateWebSnapshot(records, targetUid);
                if (!fs.existsSync(path.join(ws.sessionsDir, `${targetUid}.json`))) return json(res, 400, { error: "Tài khoản nguồn chưa được thêm vào tool." });
                input.groups = [...(input.groups || []).filter((g) => String(g.grid) !== String(grid)), { grid: String(grid), name: groupName, total: totalMember }];
                const incoming = parseWebReactions(input, { grid: String(grid), selfUid: targetUid }).find((g) => g.grid === String(grid));
                if (!incoming) return json(res, 400, { error: "Không có bản ghi của nhóm đã chọn trong dữ liệu nguồn." });
                saveWebSnapshot(ws.sessionsDir, input, targetUid);
                return json(res, 200, { ...savedActivityResult(ws, String(grid), targetUid), importedReactorUids: incoming.members.length, importedMessages: incoming.rows });
            }

            if (req.method === "POST" && url.pathname === "/api/members/profiles") {
                const { grid, accountUid = ws.activeUid } = await readBody(req);
                const uid = normalizeUid(accountUid);
                if (!uid || !fs.existsSync(path.join(ws.sessionsDir, `${uid}.json`))) return json(res, 400, { error: "Chọn tài khoản nguồn đã thêm vào tool." });
                const members = [...activityEntriesFor(ws, uid).values()].filter(m => String(m.groupId || m.groupName) === String(grid));
                if (!members.length) return json(res, 400, { error: "Nhóm chưa có UID để tải hồ sơ." });
                const api = await getApi(uid);
                const { profiles, errors } = await resolveMemberProfiles(api, members.map(m => m.uid));
                const directory = accountActivityPath(ws.sessionsDir, uid);
                fs.mkdirSync(directory, { recursive: true });
                const destination = path.join(directory, "profiles.json");
                let previous = {};
                try { previous = JSON.parse(fs.readFileSync(destination, "utf8")); } catch {}
                fs.writeFileSync(destination + ".tmp", JSON.stringify({ ...previous, ...profiles }));
                fs.renameSync(destination + ".tmp", destination);
                return json(res, 200, { ...savedActivityResult(ws, String(grid), uid), resolved: Object.keys(profiles).length, attempted: members.length, errors });
            }

            if (req.method === "GET" && url.pathname === "/api/members") {
                const grid = url.searchParams.get("grid");
                const detail = url.searchParams.get("detail") === "1";
                const scanChat = url.searchParams.get("chat") === "1";
                const accountUid = url.searchParams.get("accountUid") || null;
                const pagesParam = url.searchParams.get("pages");
                const maxPages = pagesParam === null || pagesParam === "0" ? 0 : Math.min(1000, Math.max(1, Number(pagesParam)));
                if (!grid) return json(res, 400, { error: "Thiếu grid" });
                const cacheOnly = url.searchParams.get("cached") === "1";
                if (cacheOnly) {
                    const saved = savedActivityResult(ws, grid, accountUid || ws.activeUid);
                    if (saved) return json(res, 200, saved);
                }
                const api = await getApi(accountUid);
                const data = await scanSingleGroupMembers(api, grid, { detail, scanChat: scanChat && !cacheOnly, maxPages, cacheOnly });
                return json(res, 200, data);
            }

            if (req.method === "POST" && url.pathname === "/api/scan-multi") {
                if (ws.multiScanJob?.running) return json(res, 409, { error: "Đang quét gộp nhóm rồi." });
                const { grids = [], detail = true, chat = true, pages = 30 } = await readBody(req);
                if (!grids.length) return json(res, 400, { error: "Chưa chọn nhóm nào" });

                const api = await getApi();
                const merged = new Map();
                const scanJob = {
                    running: true,
                    stopRequested: false,
                    totalGroups: grids.length,
                    doneGroups: 0,
                    currentGroup: "",
                    totalUnique: 0,
                    totalFromChat: 0,
                    members: [],
                };
                ws.multiScanJob = scanJob;

                wsStorage.run(ws, async () => {
                    try {
                        for (const grid of grids) {
                            if (scanJob.stopRequested) break;
                            scanJob.currentGroup = grid;
                            try {
                                const resScan = await scanSingleGroupMembers(api, grid, {
                                    detail,
                                    scanChat: chat,
                                    maxPages: Number(pages),
                                });
                                scanJob.currentGroup = resScan.groupName;
                                scanJob.totalFromChat += resScan.scannedFromChat || 0;
                                for (const m of resScan.members) {
                                    if (!merged.has(m.uid)) merged.set(m.uid, m);
                                }
                                scanJob.totalUnique = merged.size;
                            } catch { /* ignore group error */ }
                            scanJob.doneGroups += 1;
                        }
                        scanJob.members = [...merged.values()];
                    } finally {
                        scanJob.running = false;
                    }
                });

                return json(res, 200, { started: true });
            }

            if (req.method === "GET" && url.pathname === "/api/scan-multi/status") {
                return json(res, 200, ws.multiScanJob || { running: false, members: [] });
            }

            if (req.method === "POST" && url.pathname === "/api/scan-multi/stop") {
                if (ws.multiScanJob?.running) ws.multiScanJob.stopRequested = true;
                return json(res, 200, { stopping: true });
            }

            if (req.method === "POST" && url.pathname === "/api/listen/start") {
                const api = await getApi();
                ws.listenerManualStop = false;
                startWorkspaceListener(ws, api);
                return json(res, 200, { active: ws.listenerActive, count: ws.realtimeMap.size, error: ws.listenerError });
            }

            if (req.method === "POST" && url.pathname === "/api/listen/stop") {
                if (ws.syncPhoneJob?.running) return json(res, 409, { error: "Đang đồng bộ điện thoại; chờ hoàn tất trước khi đổi tài khoản hoặc tắt kết nối." });
                ws.listenerManualStop = true;
                try {
                    const api = await getApi();
                    api.listener.stop();
                } catch { /* ignore */ }
                ws.listenerActive = false;
                ws.listenerError = null;
                return json(res, 200, { active: false, count: ws.realtimeMap.size, error: null });
            }

            if (req.method === "POST" && url.pathname === "/api/listen/pull-old") {
                const api = await getApi();
                if (!ws.listenerActive) return json(res, 400, { error: "Hãy bật Bắt Realtime trước." });
                const reactionReplay = await pullReactionHistory(api.listener, ThreadType.Group);
                api.listener.requestOldMessages(ThreadType.Group);
                return json(res, 200, { ok: true, count: ws.realtimeMap.size, reactionReplay });
            }

            if (req.method === "GET" && url.pathname === "/api/listen/status") {
                const uniq = new Map();
                const activity = activityEntriesFor(ws);
                for (const m of activity.values()) {
                    if (m?.uid) uniq.set(m.uid, m);
                }
                return json(res, 200, {
                    active: ws.listenerActive,
                    count: uniq.size,
                    error: ws.listenerError,
                    members: [...activity.values()],
                });
            }

            if (req.method === "POST" && url.pathname === "/api/sync-phone") {
                if (ws.syncPhoneJob?.running) return json(res, 409, { error: "Đang đồng bộ tin nhắn từ điện thoại." });
                const { days = 30, accountUid = null } = await readBody(req).catch(() => ({}));
                const api = await getApi(accountUid);
                ws.listenerManualStop = false;
                startWorkspaceListener(ws, api);

                const job = {
                    running: true,
                    status: "waiting_confirm",
                    message: "Đang gửi yêu cầu đồng bộ... Nếu Zalo trên điện thoại hỏi xác nhận, hãy bấm Đồng ý.",
                    conversations: 0,
                    messages: 0,
                    addedUsers: 0,
                    error: null,
                    accountUid: String(api.getContext().uid),
                    days: Math.min(90, Math.max(1, Number(days) || 30)),
                };
                ws.syncPhoneJob = job;

                wsStorage.run(ws, async () => {
                    try {
                        job.status = "connecting";
                        job.message = "Đang chờ kết nối Zalo sẵn sàng để gửi yêu cầu đồng bộ...";
                        const fromMs = Date.now() - Math.min(90, Math.max(1, Number(days) || 30)) * 86400 * 1000;
                        const { conversations, errors: syncErrors } = await syncWithConnection(api, {
                            from: fromMs,
                            confirmTimeout: 90000,
                            onProgress: (p) => {
                                if (p.type === "device_status") {
                                    job.status = p.status === 3 ? "waiting_confirm" : "syncing";
                                    job.message = p.status === 3
                                        ? "Mở Zalo trên điện thoại và xác nhận yêu cầu đồng bộ."
                                        : p.status === 2
                                            ? "Đang chờ điện thoại online. Hãy mở ứng dụng Zalo trên điện thoại."
                                            : "Điện thoại đang xử lý yêu cầu đồng bộ...";
                                } else if (p.type === "conversations") {
                                    job.conversations = p.total || 0;
                                    job.message = `Đang đồng bộ ${p.total || 0} cuộc trò chuyện...`;
                                } else if (p.type === "messages") {
                                    job.messages = p.messages || 0;
                                    job.message = `Đã tải ${p.messages || 0} tin nhắn (${p.conversations}/${p.totalConversations} nhóm)...`;
                                }
                            },
                        }, () => {
                            job.status = "reconnecting";
                            job.message = "Kết nối bị ngắt; đang chờ kết nối lại để thử đồng bộ thêm một lần...";
                        });

                        const syncMap = job.accountUid === ws.activityAccountUid ? ws.realtimeMap : loadRealtimeAccount(ws, job.accountUid);
                        let added = 0;
                        for (const conv of conversations || []) {
                            if (conv.type !== ThreadType.Group || !conv.threadId) continue;
                            const gid = String(conv.threadId);
                            for (const m of conv.messages || []) {
                                const names = new Map();
                                const uids = new Set();
                                extractIdsFromMessage(m, names, uids);
                                for (const u of uids) {
                                    if (!u || u === "0") continue;
                                    const key = `${gid}_${u}`;
                                    if (!syncMap.has(key)) {
                                        added++;
                                        syncMap.set(key, {
                                            uid: u, accountUid: job.accountUid,
                                            name: names.get(u) || "",
                                            zaloName: names.get(u) || "",
                                            isAdmin: false,
                                            fromChat: true,
                                            groupName: gid,
                                            lastSeen: "Đồng bộ ĐT",
                                        });
                                    }
                                }
                            }
                        }
                        writeRealtimeAccount(ws, job.accountUid, syncMap);
                        job.addedUsers = added;
                        job.status = "loading_reactions";
                        job.message = "Đã lưu tin nhắn. Đang tải các lượt cảm xúc Zalo cung cấp...";
                        try {
                            job.reactions = await pullReactionHistory(api.listener, ThreadType.Group);
                        } catch (error) { job.reactionError = error.message || String(error); }
                        job.completedAt = new Date().toISOString();
                        job.status = "done";
                        job.message = `Đã đồng bộ ${conversations?.length || 0} hội thoại, thu thêm ${added} UID từ tin nhắn điện thoại. Dữ liệu đã lưu và sẵn sàng hiển thị.`;
                        if (syncErrors?.length) job.message += ` Có ${syncErrors.length} phần dữ liệu chưa đồng bộ được.`;
                        fs.writeFileSync(path.join(ws.sessionsDir, `sync_status_${job.accountUid}.json`), JSON.stringify({ ...job, running: false }));
                    } catch (e) {
                        job.status = "error";
                        job.error = e.message || String(e);
                        job.message = job.error;
                    } finally {
                        job.running = false;
                    }
                });

                return json(res, 200, { started: true });
            }

            if (req.method === "GET" && url.pathname === "/api/sync-phone/status") {
                ensureSessionsDir();
                const saved = readPhoneSyncStatus(ws, ws.activeUid);
                return json(res, 200, saved || { running: false, status: "idle" });
            }

            if (req.method === "POST" && url.pathname === "/api/invite") {
                if (ws.currentJob?.running) return json(res, 409, { error: "Đang có tác vụ khác đang chạy." });
                const body = await readBody(req);
                await runInviteJob(body);
                return json(res, 200, { started: true, jobId: ws.currentJob.id });
            }

            if (req.method === "POST" && url.pathname === "/api/upload") {
                const uploadDir = path.resolve(__dirname, "uploads");
                if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
                const rawName = decodeURIComponent(String(req.headers["x-file-name"] || "file.bin"));
                const safeName = `${ws.id.slice(0, 8)}-${Date.now()}-${rawName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
                const fp = path.join(uploadDir, safeName);
                const fileId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
                let totalBytes = 0;
                const MAX_BYTES = 55 * 1024 * 1024;

                await new Promise((resolve, reject) => {
                    const stream = fs.createWriteStream(fp);
                    let aborted = false;
                    req.on("data", (chunk) => {
                        totalBytes += chunk.length;
                        if (totalBytes > MAX_BYTES && !aborted) {
                            aborted = true;
                            stream.destroy();
                            try { fs.unlinkSync(fp); } catch { /* ignore */ }
                            reject(new Error("Tệp vượt quá giới hạn 50MB"));
                            req.destroy();
                        }
                    });
                    req.on("error", (err) => {
                        stream.destroy();
                        try { fs.unlinkSync(fp); } catch { /* ignore */ }
                        reject(err);
                    });
                    stream.on("error", reject);
                    stream.on("finish", () => { if (!aborted) resolve(); });
                    req.pipe(stream);
                });

                ws.uploadedFiles.set(fileId, fp);
                return json(res, 200, { fileId, name: rawName, size: totalBytes });
            }

            if (req.method === "POST" && url.pathname === "/api/send") {
                if (ws.currentJob?.running) return json(res, 409, { error: "Đang có tác vụ khác đang chạy." });
                const body = await readBody(req);
                await runSendJob(body);
                return json(res, 200, { started: true, jobId: ws.currentJob.id });
            }

            if (req.method === "GET" && url.pathname === "/api/job") {
                return json(res, 200, ws.currentJob || { running: false, logs: [] });
            }

            if (req.method === "POST" && url.pathname === "/api/job/stop") {
                if (ws.currentJob?.running && !ws.currentJob.stopRequested) {
                    ws.currentJob.stopRequested = true;
                    pushJobLog("Đang dừng tác vụ ngay lập tức...");
                }
                return json(res, 200, { stopping: true });
            }

            if (req.method === "POST" && url.pathname === "/api/create-group") {
                const { name, idsRaw } = await readBody(req);
                const uids = parseIds(idsRaw);
                if (!name?.trim()) return json(res, 400, { error: "Thiếu tên nhóm" });
                if (!uids.length) return json(res, 400, { error: "Thiếu danh sách UID" });
                const api = await getApi();
                const r = await api.createGroup({ name: name.trim(), members: uids });
                return json(res, 200, {
                    groupId: r.groupId,
                    successCount: (r.sucessMembers || []).length,
                    errorMembers: r.errorMembers || [],
                });
            }

            if (req.method === "POST" && url.pathname === "/api/join-groups") {
                if (ws.currentJob?.running) return json(res, 409, { error: "Đang có tác vụ khác đang chạy." });
                const body = await readBody(req);
                await runJoinJob(body);
                return json(res, 200, { started: true, jobId: ws.currentJob.id });
            }

            if (req.method === "POST" && url.pathname === "/api/join-group") {
                const { link } = await readBody(req);
                if (!link?.trim()) return json(res, 400, { error: "Thiếu link nhóm" });
                const api = await getApi();
                await api.joinGroupLink(link.trim());
                return json(res, 200, { ok: true });
            }

            json(res, 404, { error: "Not found" });
        } catch (e) {
            if (isRateLimitError(e)) {
                return json(res, 429, { error: "Zalo đang giới hạn tốc độ (429). Vui lòng đợi 15–30 giây rồi thử lại." });
            }
            json(res, 500, { error: e.message || String(e) });
        }
    });
});

server.listen(PORT, "127.0.0.1", () => {
    console.log(`Zalo Tool Web UI dang chay tai: http://localhost:${PORT}`);
});
