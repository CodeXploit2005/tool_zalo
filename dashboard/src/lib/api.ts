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

export async function apiFetch<T>(url: string, opts: RequestInit = {}): Promise<T> {
  const wid = getWorkspaceId();
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      "X-Workspace-Id": wid,
      ...(opts.headers || {}),
    },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Lỗi máy chủ (${res.status})`);
  }
  return data as T;
}
