import fs from "node:fs";
import path from "node:path";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";

export function createPairingCode(directory, workspaceId, now = Date.now()) {
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(workspaceId)) throw new Error("Workspace không hợp lệ.");
    const secret = randomBytes(24).toString("hex");
    const expiresAt = now + 90 * 86400000;
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "_web_bridge.json"), JSON.stringify({
        secretHash: createHash("sha256").update(secret).digest("hex"), expiresAt,
    }));
    return { pairingCode: `${workspaceId}.${secret}`, expiresAt: new Date(expiresAt).toISOString() };
}

export function verifyPairingCode(sessionsRoot, code, now = Date.now()) {
    const match = String(code || "").match(/^([a-zA-Z0-9_-]{4,64})\.([a-f0-9]{48})$/);
    if (!match) throw new Error("Mã kết nối không hợp lệ.");
    const [, workspaceId, secret] = match;
    let saved;
    try { saved = JSON.parse(fs.readFileSync(path.join(sessionsRoot, workspaceId, "_web_bridge.json"), "utf8")); }
    catch { throw new Error("Mã kết nối không còn hiệu lực. Lấy mã mới trong Zalo Tool."); }
    const digest = createHash("sha256").update(secret).digest();
    if (!/^[a-f0-9]{64}$/.test(saved.secretHash || "") || !timingSafeEqual(digest, Buffer.from(saved.secretHash, "hex")) || !(saved.expiresAt > now)) {
        throw new Error("Mã kết nối đã hết hạn hoặc bị thay thế. Lấy mã mới trong Zalo Tool.");
    }
    return workspaceId;
}
