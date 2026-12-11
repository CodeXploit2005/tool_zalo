// Read-only protocol research. Reuses the saved account for HTTP requests only;
// never starts a second WebSocket or prints credentials/message contents.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Zalo } from "zca-js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wid = process.argv[2];
if (!/^[a-zA-Z0-9_-]+$/.test(wid || "")) throw new Error("Workspace required");
const headers = { "X-Workspace-Id": wid };
const groupResponse = await fetch("http://127.0.0.1:3456/api/groups", { headers });
if (!groupResponse.ok) throw new Error(`Groups HTTP ${groupResponse.status}`);
const groups = await groupResponse.json();
const group = groups.groups?.find((g) => g.name.includes("QT Store 7"));
if (!group) throw new Error("Target group not found");
const sessionDir = path.join(root, "sessions", wid);
const uid = fs.readFileSync(path.join(sessionDir, "_active.txt"), "utf8").trim();
if (!/^\d+$/.test(uid)) throw new Error("Invalid account");
const saved = JSON.parse(fs.readFileSync(path.join(sessionDir, `${uid}.json`), "utf8"));
const api = await new Zalo({ selfListen: false, logging: false }).login({
    imei: saved.imei, userAgent: saved.userAgent, language: saved.language || "vi",
    cookie: { url: "https://chat.zalo.me", cookies: saved.cookies }, viewerKey: saved.viewerKey,
});
api.custom("researchCloudRead", async ({ utils, props }) => {
    if (!["/api/cm/mget", "/api/cm/rgetv2"].includes(props.endpoint)) throw new Error("Read endpoint not allowed");
    const url = utils.makeURL(`${api.zpwServiceMap.group_cloud_message[0]}${props.endpoint}`, {
        params: utils.encodeAES(JSON.stringify(props.params)), nretry: 0,
    });
    return utils.resolve(await utils.request(url, { method: "GET" }));
});

function shape(value, depth = 0) {
    if (value == null) return value;
    if (Array.isArray(value)) return { length: value.length, sample: depth < 3 ? shape(value[0], depth + 1) : undefined };
    if (typeof value !== "object") return typeof value;
    return Object.fromEntries(Object.entries(value).slice(0, 25).map(([key, child]) => [
        /^\d+$/.test(key) ? "<id>" : key,
        depth < 3 ? shape(child, depth + 1) : (Array.isArray(child) ? { length: child.length } : typeof child),
    ]));
}
const grid = String(group.grid).replace(/^g/, "");
for (const probe of [
    { name: "bootstrap", endpoint: "/api/cm/mget", params: { groupIds: [grid] } },
    { name: "jump", endpoint: "/api/cm/rgetv2", params: { groupId: grid, globalMsgId: "0", count: 50, msgJump: 1, msgIds: [], src: 1 } },
]) {
    try {
        let result = await api.researchCloudRead(probe);
        if (typeof result === "string") result = JSON.parse(result);
        console.log(JSON.stringify({ probe: probe.name, shape: shape(result) }));
    } catch (error) { console.log(JSON.stringify({ probe: probe.name, error: error.message, code: error.code })); }
}
