"use client";

import React, { useMemo, useState } from "react";
import { Search, RefreshCw, Download, UserCheck, Send, UserPlus, Users, ChevronLeft, ChevronRight } from "lucide-react";
import { ZaloFriend } from "@/types/zalo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { downloadCsv, filterByKeyword, maskString } from "@/lib/utils";

export function FriendsView({
  catalogLabel,
  merged,
  friends,
  loading,
  maskSensitive,
  selectedIds,
  onToggleSelect,
  onSelectMany,
  onClearSelect,
  onRefresh,
  onAction,
}: {
  catalogLabel: string;
  merged: boolean;
  friends: ZaloFriend[];
  loading: boolean;
  maskSensitive: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (uid: string) => void;
  onSelectMany: (uids: string[], checked: boolean) => void;
  onClearSelect: () => void;
  onRefresh: () => void;
  onAction: (action: "invite" | "send" | "create", uids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const filtered = useMemo(() => {
    return filterByKeyword(
      friends,
      search,
      (f) => `${f.name || ""} ${f.zaloName || ""}`,
      (f) => `${f.uid} ${f.phone || ""}`
    );
  }, [friends, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const allPageChecked = paginated.length > 0 && paginated.every((f) => selectedIds.has(f.uid));

  const handleExport = () => {
    downloadCsv(
      "friends.csv",
      ["uid", "name", "zalo_name", "phone", "avatar"],
      filtered.map((f) => [f.uid, f.name, f.zaloName, f.phone, f.avatar])
    );
  };

  return (
    <div className="space-y-4 animate-page">
      <Card className="p-0 overflow-hidden">
        <div className="p-5 border-b border-[var(--border)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Danh sách bạn bè</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {catalogLabel} · {loading && !friends.length ? "Đang tải bạn bè…" : friends.length + " bạn bè"}
                {loading && friends.length > 0 && " · Đang cập nhật…"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={onRefresh} loading={loading} icon={<RefreshCw className="w-3.5 h-3.5" />}>
                Làm mới
              </Button>
              <Button variant="secondary" size="sm" onClick={handleExport} disabled={filtered.length === 0} icon={<Download className="w-3.5 h-3.5" />}>
                Xuất CSV
              </Button>
            </div>
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tên, Zalo Name, UID hoặc SĐT..."
              className="saas-input w-full pl-9 pr-3 py-2 text-xs"
            />
          </div>

          {selectedIds.size > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-blue-600/10 border border-blue-500/25 animate-page">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-semibold">{selectedIds.size}</span>
                <span>bạn bè đã chọn</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="success" onClick={() => onAction("invite", [...selectedIds])} icon={<UserPlus className="w-3.5 h-3.5" />}>
                  Mời vào nhóm
                </Button>
                <Button size="sm" variant="primary" onClick={() => onAction("send", [...selectedIds])} icon={<Send className="w-3.5 h-3.5" />}>
                  Gửi tin nhắn
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onAction("create", [...selectedIds])} icon={<Users className="w-3.5 h-3.5" />}>
                  Tạo nhóm mới
                </Button>
                <Button size="sm" variant="ghost" onClick={onClearSelect}>
                  Bỏ chọn
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--card-elevated)]/60 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={allPageChecked}
                    onChange={(e) => onSelectMany(paginated.map((f) => f.uid), e.target.checked)}
                    className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3">Bạn bè</th>
                <th className="py-3 px-3">Zalo Name</th>
                <th className="py-3 px-4">Số điện thoại</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-xs">
              {loading && friends.length === 0 ? (
                <TableSkeleton rows={6} cols={4} />
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyState
                      icon={<UserCheck className="w-6 h-6" />}
                      title="Không tìm thấy bạn bè"
                      description="Thử tìm với tên hoặc UID khác."
                    />
                  </td>
                </tr>
              ) : (
                paginated.map((f) => {
                  const checked = selectedIds.has(f.uid);
                  return (
                    <tr
                      key={f.uid}
                      className={`transition-colors hover:bg-[var(--card-elevated)]/50 ${checked ? "bg-blue-600/5" : ""}`}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleSelect(f.uid)}
                          className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-3">
                          <Avatar src={f.avatar} name={f.name || f.zaloName} size="md" />
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">{f.name || f.zaloName}</p>
                            <p className="text-[11px] text-[var(--text-secondary)] font-mono select-all">
                              {f.uid}
                            </p>
                            {merged && f.ownerUid && <p className="mt-1 text-[11px] text-blue-500 break-words">
                              Nguồn { (f.ownerUids || [f.ownerUid]).map(uid => maskString(uid)).join(" · ") }
                            </p>}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[var(--text-secondary)]">{f.zaloName || "—"}</td>
                      <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">
                        {f.phone ? (maskSensitive ? maskString(f.phone, 3, 3) : f.phone) : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2">
            <span>Hiển thị</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="saas-input px-2 py-1 text-xs"
            >
              <option value={15}>15</option>
              <option value={30}>30</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span>dòng • Tổng {filtered.length} bạn bè</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="secondary" size="sm" disabled={safePage <= 1} onClick={() => setPage((p) => p - 1)} icon={<ChevronLeft className="w-3.5 h-3.5" />} />
            <span className="px-2.5 font-medium text-[var(--text-primary)]">
              Trang {safePage} / {totalPages}
            </span>
            <Button variant="secondary" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => p + 1)} icon={<ChevronRight className="w-3.5 h-3.5" />} />
          </div>
        </div>
      </Card>
    </div>
  );
}
