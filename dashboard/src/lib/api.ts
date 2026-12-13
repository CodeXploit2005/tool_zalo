import { readApiJson } from './api-response.mjs';

function getWorkspaceId(): string {
  if (typeof window === "undefined") return "ssr";
  const key = "zalo_workspace_id";
  let wid = "";
  try {
    wid = localStorage.getItem(key) || "";
    if (!wid) {
      wid = typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(key, wid);
    }
    document.cookie = `zt_wid=${encodeURIComponent(wid)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    wid = "browser";
  }
  return wid;
}

export async function apiFetch<T>(url: string, opts: RequestInit & { isCurrent?: () => boolean } = {}): Promise<T> {
  const { isCurrent, ...request } = opts;
  const wid = getWorkspaceId();
  const res = await fetch(url, {
    ...request,
    headers: {
      "Content-Type": "application/json",
      "X-Workspace-Id": wid,
      ...(opts.headers || {}),
    },
  });
  const data = await readApiJson(res);
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && (!isCurrent || isCurrent())) {
      const queryAccount = new URL(url, window.location.origin).searchParams.get("accountUid");
      let bodyAccount: string | undefined;
      if (typeof opts.body === "string") {
        try { bodyAccount = JSON.parse(opts.body)?.accountUid; } catch { /* The API will report invalid request bodies. */ }
      }
      window.dispatchEvent(new CustomEvent("zalo-session-unavailable", {
        detail: { message: data?.error || data?.message, reason: data?.reason, accountUid: data?.accountUid || queryAccount || bodyAccount },
      }));
    }
    throw new Error(data?.error || data?.message || `Lỗi máy chủ (${res.status})`);
  }
  return data as T;
}

export async function uploadRawFile(file: File): Promise<{ fileId: string; name: string; size: number }> {
  const wid = getWorkspaceId();
  const res = await fetch("/api/upload", {
    method: "POST",
    headers: {
      "X-Workspace-Id": wid,
      "X-File-Name": encodeURIComponent(file.name),
      "Content-Type": "application/octet-stream",
    },
    body: file,
  });
  const data = await readApiJson(res);
  if (!res.ok) {
    throw new Error(data?.error || `Lỗi tải tệp (${res.status})`);
  }
  return data;
}
