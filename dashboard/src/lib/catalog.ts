import { apiFetch } from "./api";
import { maskString } from "./utils";
import type { ZaloFriend, ZaloGroup } from "@/types/zalo";

type Catalogs = { groups: ZaloGroup[]; friends: ZaloFriend[] };
type CatalogStatus = {
  cached?: boolean;
  needsRefresh?: boolean;
  failedUids?: string[];
  partialUids?: string[];
  staleUids?: string[];
  retryAt?: number;
};

export function catalogWarning(status: CatalogStatus) {
  if (status.needsRefresh) return status.failedUids?.length
    ? `Đang tải thêm dữ liệu từ ${status.failedUids.length} tài khoản.`
    : "Đang hiển thị dữ liệu đã lưu trong lúc cập nhật.";
  const messages: string[] = [];
  const names = (uids: string[]) => uids.map(uid => maskString(uid)).join(", ");
  if (status.failedUids?.length) messages.push(`Chưa tải được dữ liệu của ${names(status.failedUids)}.`);
  if (status.partialUids?.length) messages.push(`Thiếu chi tiết một số nhóm của ${names(status.partialUids)}.`);
  if (status.staleUids?.length) messages.push(`Đang dùng dữ liệu cũ của ${names(status.staleUids)}.`);
  if (status.retryAt) {
    const time = new Date(status.retryAt).toLocaleTimeString("vi-VN");
    messages.push(`Zalo giới hạn tốc độ. Có thể làm mới các nguồn bị giới hạn lúc ${time}.`);
  }
  return messages.join(" ");
}

export async function loadCatalog<K extends keyof Catalogs>(
  kind: K, accountUid: string, merged: boolean, force: boolean,
  isCurrent: () => boolean, display: (data: Catalogs[K], status: CatalogStatus) => void,
) {
  const scope = merged ? "all=1" : `accountUid=${encodeURIComponent(accountUid)}`;
  const url = `/api/${kind}?${scope}`;
  const first = force ? "&force=1" : "&preferCached=1";
  for (const mode of [first, ""]) {
    const result = await apiFetch<Pick<Catalogs, K> & CatalogStatus>(url + mode, { isCurrent });
    if (!isCurrent()) return;
    if (!merged && result[kind].some(row => row.ownerUid !== accountUid)) {
      throw Error("Dữ liệu sai tài khoản nguồn. Hãy tải lại.");
    }
    display(result[kind] as Catalogs[K], result);
    if (!result.needsRefresh || force) return;
    if (!result.cached) {
      // Preserve the delay between sources when the first cold read is shown separately.
      await new Promise(resolve => setTimeout(resolve, 350));
      if (!isCurrent()) return;
    }
  }
}
