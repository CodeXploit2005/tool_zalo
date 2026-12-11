#!/usr/bin/env node
/**
 * zalo-tool — CLI quan ly nhom Zalo + keo mem
 * Build tren zca-js (Zalo Web unofficial API).
 *
 * Lenh:
 *   node zalo-tool.mjs login              -> dang nhap bang QR, luu session
 *   node zalo-tool.mjs me                 -> thong tin tai khoan
 *   node zalo-tool.mjs groups [--csv]     -> liet ke nhom (id, ten, si so)
 *   node zalo-tool.mjs members <grid> [--csv f.csv] [--detail]
 *   node zalo-tool.mjs invite <grid> --file list.txt [--batch 3 --delay 5 --dry]
 *   node zalo-tool.mjs invite <grid> <uid1> <uid2> ...
 *   node zalo-tool.mjs create "<ten nhom>" --file list.txt
 *   node zalo-tool.mjs join <link nhom>   -> vao nhom bang link + dump mem
 *   node zalo-tool.mjs send [--group|--user] (--file list.txt | <id...>) (--msg "..." | --msg-file m.txt) [--delay 8] [--dry]
 */
import { Zalo, ThreadType, LoginQRCallbackEventType } from "zca-js";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const SESSION_FILE = path.resolve(process.cwd(), "session.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => Math.floor(a + Math.random() * (b - a));

function log(...a) {
    console.log(...a);
}

function arg(name, def = null) {
    const i = process.argv.indexOf(`--${name}`);
    if (i === -1) return def;
    const v = process.argv[i + 1];
    return v && !v.startsWith("--") ? v : true;
}
const has = (n) => process.argv.includes(`--${n}`);

/** ---------- session ---------- */
function loadSession() {
    if (!fs.existsSync(SESSION_FILE)) {
        throw new Error("Chua co session.json — chay truoc: node zalo-tool.mjs login");
    }
    return JSON.parse(fs.readFileSync(SESSION_FILE, "utf8"));
}

async function getApi() {
    const s = loadSession();
    const zalo = new Zalo({ selfListen: false, logging: false });
    const api = await zalo.login({
        imei: s.imei,
        userAgent: s.userAgent,
        language: s.language || "vi",
        cookie: { url: "https://chat.zalo.me", cookies: s.cookies },
        viewerKey: s.viewerKey,
    });
    return api;
}

/** ---------- login QR ---------- */
async function cmdLogin() {
    const zalo = new Zalo({ logging: false });
    log("[*] Dang mo QR dang nhap... (quet bang app Zalo tren dien thoai)");
    let saved = null;
    const api = await zalo.loginQR({}, (ev) => {
        switch (ev.type) {
            case LoginQRCallbackEventType.QRCodeGenerated:
                log("[+] Da sinh QR. Dang luu qr.png de quet...");
                try {
                    const b64 = (ev.data.image || "").replace(/^data:image\/png;base64,/, "");
                    if (b64) {
                        fs.writeFileSync("qr.png", Buffer.from(b64, "base64"));
                        log("    -> mo file qr.png (hoac terminal hien ASCII neu co)");
                    }
                } catch {
                    /* ignore */
                }
                break;
            case LoginQRCallbackEventType.QRCodeScanned:
                log("[+] Da quet QR. Bam Xac nhan tren dien thoai.");
                break;
            case LoginQRCallbackEventType.QRCodeExpired:
                log("[!] QR het han, mo lai lenh login.");
                break;
            case LoginQRCallbackEventType.QRCodeDeclined:
                log("[!] Bi tu choi tren dien thoai.");
                break;
            case LoginQRCallbackEventType.GotLoginInfo:
                saved = ev.data;
                break;
        }
    });

    const ctx = api.getContext();
    const cookies = ctx.cookie.serializeSync().cookies;
    const s = {
        imei: ctx.imei,
        userAgent: ctx.userAgent,
        language: ctx.language,
        uid: ctx.uid,
        cookies,
        viewerKey: ctx.loginInfo?.viewerkey || saved?.viewerkey || undefined,
        savedAt: new Date().toISOString(),
    };
    fs.writeFileSync(SESSION_FILE, JSON.stringify(s, null, 2));
    log(`[+] Dang nhap OK. UID = ${ctx.uid}`);
    log(`[+] Session luu: ${SESSION_FILE}`);
}

/** ---------- helpers ---------- */
function parseUidList(txt) {
    return txt
        .split(/[\s,;]+/)
        .map((x) => x.trim())
        .filter((x) => x && !x.startsWith("#"))
        .map((x) => x.replace(/[^\d]/g, ""))
        .filter(Boolean);
}

function readUidFile(f) {
    const p = path.resolve(process.cwd(), f);
    if (!fs.existsSync(p)) throw new Error("Khong thay file: " + p);
    const raw = fs.readFileSync(p, "utf8");
    // ho tro ca csv co header: uid,ten
    return [...new Set(parseUidList(raw))];
}

function csvEscape(v) {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeCsv(file, rows, header) {
    const lines = [header.join(","), ...rows.map((r) => r.map(csvEscape).join(","))];
    fs.writeFileSync(file, "\uFEFF" + lines.join("\n"), "utf8");
    log(`[+] Ghi file: ${file} (${rows.length} dong)`);
}

/** lay danh sach nhom: grid + ten + si so */
async function listGroups(api) {
    const res = await api.getAllGroups();
    const grids = Object.keys(res.gridVerMap || {});
    const out = [];
    for (let i = 0; i < grids.length; i += 20) {
        const chunk = grids.slice(i, i + 20);
        try {
            const info = await api.getGroupInfo(chunk);
            for (const gid of Object.keys(info.gridInfoMap || {})) {
                const g = info.gridInfoMap[gid];
                out.push({
                    grid: gid,
                    name: g.name,
                    total: g.totalMember,
                    max: g.maxMember,
                    creatorId: g.creatorId,
                    isAdmin: (g.adminIds || []).includes(String(api.getContext().uid)),
                    globalId: g.globalId,
                    link: g.globalId ? `https://zalo.me/g/${g.globalId}` : "",
                });
            }
        } catch (e) {
            log("[!] loi lay info chunk:", e.message);
        }
        await sleep(rnd(400, 900));
    }
    return out.sort((a, b) => b.total - a.total);
}

async function cmdGroups() {
    const api = await getApi();
    const gs = await listGroups(api);
    log(`\n=== ${gs.length} nhom ===`);
    gs.forEach((g, i) => {
        log(
            `${String(i + 1).padStart(2)}. ${g.name}  |  ${g.total}/${g.max} mem  |  ${g.grid}${g.isAdmin ? "  [ADMIN]" : ""}`,
        );
    });
    if (has("csv")) writeCsv("groups.csv", gs.map((g) => [g.grid, g.name, g.total, g.max, g.isAdmin ? 1 : 0, g.link]), ["grid", "name", "total_member", "max_member", "is_admin", "link"]);
}

/** dump thanh vien 1 nhom */
async function dumpMembers(api, grid, { detail = false, csv = null } = {}) {
    const info = await api.getGroupInfo([grid]);
    const g = info.gridInfoMap?.[grid];
    if (!g) throw new Error("Khong tim thay nhom " + grid);
    const memVerIds = (g.memVerList || []).map((v) => String(v).split("_")[0]).filter(Boolean);
    const ids = [...new Set([...(g.memberIds || []), ...(g.currentMems || []).map((m) => m.id), ...memVerIds])];
    const base = new Map((g.currentMems || []).map((m) => [m.id, m]));
    const rows = [];

    if (detail) {
        for (let i = 0; i < ids.length; i += 40) {
            const chunk = ids.slice(i, i + 40);
            try {
                const p = await api.getGroupMembersInfo(chunk);
                for (const id of chunk) {
                    const pr = p.profiles?.[id];
                    const b = base.get(id) || {};
                    rows.push({
                        uid: id,
                        name: pr?.displayName || b.dName || b.zaloName || "",
                        zaloName: pr?.zaloName || b.zaloName || "",
                        status: pr?.accountStatus ?? b.accountStatus ?? "",
                        isAdmin: (g.adminIds || []).includes(id) ? 1 : 0,
                        isCreator: g.creatorId === id ? 1 : 0,
                        avatar: pr?.avatar || b.avatar || "",
                    });
                }
            } catch (e) {
                log("[!] loi lay profile chunk:", e.message);
            }
            await sleep(rnd(300, 700));
        }
    } else {
        for (const id of ids) {
            const b = base.get(id) || {};
            rows.push({
                uid: id,
                name: b.dName || b.zaloName || "",
                zaloName: b.zaloName || "",
                status: b.accountStatus ?? "",
                isAdmin: (g.adminIds || []).includes(id) ? 1 : 0,
                isCreator: g.creatorId === id ? 1 : 0,
                avatar: b.avatar || "",
            });
        }
    }

    log(`\n=== ${g.name}: ${rows.length} thanh vien ===`);
    rows.slice(0, 30).forEach((r) => log(`  ${r.uid}  ${r.name}${r.isAdmin ? "  [ADMIN]" : ""}`));
    if (rows.length > 30) log(`  ... va ${rows.length - 30} nguoi nua (xem file csv)`);

    if (csv) {
        writeCsv(
            csv,
            rows.map((r) => [r.uid, r.name, r.zaloName, r.status, r.isAdmin, r.isCreator, r.avatar]),
            ["uid", "name", "zalo_name", "account_status", "is_admin", "is_creator", "avatar"],
        );
    }
    return rows;
}

async function cmdMembers() {
    const grid = process.argv[3];
    if (!grid) throw new Error("Thieu grid. Dung: members <grid> [--detail] [--csv mem.csv]");
    const api = await getApi();
    await dumpMembers(api, grid, { detail: has("detail"), csv: arg("csv", null) });
}

/** keo mem: moi hang loat vao nhom */
async function cmdInvite() {
    const grid = process.argv[3];
    if (!grid) throw new Error("Thieu grid nhom dich");

    let uids = [];
    const file = arg("file", null);
    if (file) uids = readUidFile(file);
    else uids = parseUidList(process.argv.slice(4).filter((a) => !a.startsWith("--")).join(" "));

    if (!uids.length) throw new Error("Khong co uid nao de moi");

    const batch = Number(arg("batch", 3));
    const delay = Number(arg("delay", 5));
    const dry = has("dry");
    const logFile = arg("log", `invite-${grid}-${Date.now()}.csv`);

    log(`[*] Nhom dich : ${grid}`);
    log(`[*] So uid    : ${uids.length}`);
    log(`[*] Batch     : ${batch} uid/lan, nghi ${delay}s (+-50%)`);
    log(dry ? "[*] DRY RUN — khong gui that" : "[!] CHAY THAT — se gui loi moi");

    const api = await getApi();
    const ctx = api.getContext();

    // loai nhung nguoi da o trong nhom
    let existing = new Set();
    try {
        const info = await api.getGroupInfo([grid]);
        const g = info.gridInfoMap?.[grid];
        const memVerIds = (g?.memVerList || []).map((v) => String(v).split("_")[0]).filter(Boolean);
        existing = new Set([...(g?.memberIds || []), ...((g?.currentMems || []).map((m) => m.id)), ...memVerIds]);
        log(`[*] Nhom hien co ${existing.size} mem — se bo qua trung.`);
    } catch (e) {
        log("[!] khong doc duoc nhom dich:", e.message);
    }
    const queue = uids.filter((u) => !existing.has(u) && u !== String(ctx.uid));
    log(`[*] Thuc te can moi: ${queue.length} uid`);

    const results = [];
    for (let i = 0; i < queue.length; i += batch) {
        const chunk = queue.slice(i, i + batch);
        if (dry) {
            chunk.forEach((u) => results.push([u, "dry", ""]));
            log(`[dry] ${chunk.join(", ")}`);
        } else {
            try {
                const r = await api.addUserToGroup(chunk.length === 1 ? chunk[0] : chunk, grid);
                const ok = new Set((r.sucessMembers || []).concat(chunk.filter((u) => !(r.errorMembers || []).includes(u))));
                chunk.forEach((u) => {
                    const err = (r.errorMembers || []).includes(u) ? "error" : "sent";
                    results.push([u, err, JSON.stringify(r.error_data?.[u] ?? "")]);
                });
                log(`[+] ${i + chunk.length}/${queue.length} gui ok (${chunk.join(",")})`);
            } catch (e) {
                chunk.forEach((u) => results.push([u, "exception", e.message]));
                log("[!] loi batch:", e.message);
            }
        }
        if (i + batch < queue.length) await sleep(delay * 1000 + rnd(-delay * 400, delay * 600));
    }

    writeCsv(logFile, results, ["uid", "status", "detail"]);
    const sent = results.filter((r) => r[1] === "sent").length;
    log(`\n[=] Xong. Gui ok: ${sent}/${queue.length}`);
}

async function cmdCreate() {
    const name = process.argv[3];
    if (!name) throw new Error('Dung: create "ten nhom" --file list.txt');
    const file = arg("file", null);
    const uids = file ? readUidFile(file) : parseUidList(process.argv.slice(4).join(" "));
    if (!uids.length) throw new Error("Khong co uid");
    const api = await getApi();
    log(`[*] Tao nhom "${name}" voi ${uids.length} mem...`);
    const r = await api.createGroup({ name, members: uids });
    log("[+] groupId:", r.groupId);
    log("[=] Thanh cong:", (r.sucessMembers || []).length, "| loi:", (r.errorMembers || []).length);
    if ((r.errorMembers || []).length) log("    loi:", r.errorMembers.join(", "));
}

async function cmdJoin() {
    const link = process.argv[3];
    if (!link) throw new Error("Dung: join <link nhom>");
    const api = await getApi();
    log("[*] Vao nhom bang link:", link);
    try {
        await api.joinGroupLink(link);
        log("[+] Da vao nhom.");
    } catch (e) {
        log("[!] Loi:", e.message, "(240 = nhom bat duyet thanh vien, 178 = da o trong nhom)");
    }
    await sleep(1500);
    const gs = await listGroups(api);
    const newest = gs.slice().sort((a, b) => b.total - a.total)[0];
    log(`\n[i] Nhom lon nhat hien co: ${newest?.name} (${newest?.grid})`);
    log("[i] Chay: node zalo-tool.mjs members <grid> --detail --csv mem.csv");
}

function readTargetIds(f) {
    const p = path.resolve(process.cwd(), f);
    if (!fs.existsSync(p)) throw new Error("Khong thay file: " + p);
    const raw = fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "");
    if (f.toLowerCase().endsWith(".csv")) {
        const ids = raw
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith("#"))
            .map((line) => line.split(/[,;]/)[0].replace(/[^\d]/g, ""))
            .filter(Boolean);
        return [...new Set(ids)];
    }
    return [...new Set(parseUidList(raw))];
}

function getPositionalArgs(startIndex = 3) {
    const valueFlags = new Set(["--file", "--msg", "--msg-file", "--delay", "--log", "--batch", "--csv"]);
    const out = [];
    for (let i = startIndex; i < process.argv.length; i++) {
        const a = process.argv[i];
        if (a.startsWith("--")) {
            if (valueFlags.has(a)) i++;
            continue;
        }
        out.push(a);
    }
    return out;
}

/** gui tin nhan hang loat cho danh sach uid hoac group */
async function cmdSend() {
    const isGroup = has("group");
    const type = isGroup ? ThreadType.Group : ThreadType.User;
    const typeLabel = isGroup ? "group" : "user";

    let msg = arg("msg", null);
    const msgFile = arg("msg-file", null);
    if (msgFile) {
        const mp = path.resolve(process.cwd(), msgFile);
        if (!fs.existsSync(mp)) throw new Error("Khong thay file noi dung: " + mp);
        msg = fs.readFileSync(mp, "utf8").trim();
    }
    if (!msg || msg === true) {
        throw new Error('Thieu noi dung. Dung: --msg "noi dung" hoac --msg-file msg.txt');
    }

    const file = arg("file", null);
    let ids = file ? readTargetIds(file) : parseUidList(getPositionalArgs(3).join(" "));
    if (!ids.length) {
        throw new Error("Khong co ID dich. Dung: --file list.txt hoac truyen <id1> <id2>");
    }

    const delay = Number(arg("delay", 8));
    const dry = has("dry");
    const logFile = arg("log", `send-${typeLabel}-${Date.now()}.csv`);

    log(`[*] Loai dich : ${typeLabel} (${isGroup ? "nhom" : "ca nhan"})`);
    log(`[*] So luong  : ${ids.length}`);
    log(`[*] Delay     : ${delay}s (+-50%)`);
    log(`[*] Noi dung  : ${msg.length > 80 ? msg.slice(0, 80) + "..." : msg}`);
    log(dry ? "[*] DRY RUN — khong gui that" : "[!] CHAY THAT — se gui tin nhan");

    const api = await getApi();
    const selfUid = String(api.getContext().uid);
    const queue = isGroup ? ids : ids.filter((id) => id !== selfUid);
    if (!isGroup && queue.length < ids.length) {
        log("[*] Bo qua chinh ban (" + selfUid + ").");
    }

    const results = [];
    for (let i = 0; i < queue.length; i++) {
        const id = queue[i];
        if (dry) {
            results.push([id, typeLabel, "dry", ""]);
            log(`[dry] (${i + 1}/${queue.length}) -> ${id}`);
        } else {
            try {
                const r = await api.sendMessage(msg, id, type);
                const msgId = r?.message?.msgId ?? "";
                results.push([id, typeLabel, "sent", String(msgId)]);
                log(`[+] ${i + 1}/${queue.length} gui ok -> ${id} (msgId=${msgId})`);
            } catch (e) {
                results.push([id, typeLabel, "error", e.message || String(e)]);
                log(`[!] ${i + 1}/${queue.length} loi -> ${id}: ${e.message || e}`);
            }
        }
        if (i + 1 < queue.length) await sleep(delay * 1000 + rnd(-delay * 400, delay * 600));
    }

    writeCsv(logFile, results, ["id", "type", "status", "detail"]);
    const sent = results.filter((r) => r[2] === "sent").length;
    log(`\n[=] Xong. Gui ok: ${sent}/${queue.length}`);
}

async function cmdMe() {
    const api = await getApi();
    const ctx = api.getContext();
    let info = null;
    try {
        info = await api.fetchAccountInfo();
    } catch (e) {
        log("[!] khong lay duoc profile:", e.message);
    }
    const p = info?.profile || {};
    log(`UID      : ${ctx.uid}`);
    log(`Ten      : ${p.displayName || p.zaloName || "?"}`);
    log(`SDT      : ${p.phoneNumber || "(an)"}`);
    log(`Session  : ${loadSession().savedAt}`);
}

/** ---------- main ---------- */
const cmd = process.argv[2];
const table = {
    login: cmdLogin,
    me: cmdMe,
    groups: cmdGroups,
    members: cmdMembers,
    invite: cmdInvite,
    create: cmdCreate,
    join: cmdJoin,
    send: cmdSend,
};

try {
    if (!cmd || !table[cmd]) {
        log(`zalo-tool — quan ly nhom Zalo + keo mem

  node zalo-tool.mjs login                 dang nhap QR, luu session.json
  node zalo-tool.mjs me                    thong tin tai khoan
  node zalo-tool.mjs groups [--csv]        liet ke nhom cua ban
  node zalo-tool.mjs members <grid> [--detail] [--csv mem.csv]
                                           dump thanh vien ra csv
  node zalo-tool.mjs invite <grid> --file list.txt [--batch 3] [--delay 5] [--dry]
                                           moi hang loat vao nhom
  node zalo-tool.mjs create "<ten>" --file list.txt
                                           tao nhom moi tu danh sach uid
  node zalo-tool.mjs join <link>           vao nhom bang link
  node zalo-tool.mjs send [--group|--user] (--file list.txt | <id...>) (--msg "..." | --msg-file m.txt) [--delay 8] [--dry]
                                           gui tin nhan / rai link hang loat

Ghi chu: dung tai khoan cua ban, Zalo co the khoa acc neu spam. Chia batch nho + nghi lau.`);
        process.exit(0);
    }
    await table[cmd]();
} catch (e) {
    console.error("[x]", e.message || e);
    process.exit(1);
}
