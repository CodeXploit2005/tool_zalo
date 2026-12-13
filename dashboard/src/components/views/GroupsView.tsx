"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  Download,
  Lock,
  Unlock,
  Crown,
  Users,
  Send,
  UserPlus,
  ChevronLeft,
  ChevronRight,
  Layers,
} from "lucide-react";
import { ZaloGroup } from "@/types/zalo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { Select } from "@/components/ui/Select";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { downloadCsv, filterByKeyword, maskString } from "@/lib/utils";

type FilterMode = "all" | "admin" | "hidden" | "public" | "big";
type SortMode = "total_desc" | "total_asc" | "name_asc" | "name_desc";

export function GroupsView({
  catalogLabel,
  merged,
  groups,
  loading,
  selectedIds,
  onToggleSelect,
  onSelectMany,
  onClearSelect,
  onRefresh,
  onScanGroup,
  onScanMulti,
  onInviteToGroup,
  onSendToSelected,
}: {
  catalogLabel: string;
  merged: boolean;
  groups: ZaloGroup[];
  loading: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (grid: string) => void;
  onSelectMany: (grids: string[], checked: boolean) => void;
  onClearSelect: () => void;
  onRefresh: () => void;
  onScanGroup: (grid: string) => void;
  onScanMulti: (grids: string[]) => void;
  onInviteToGroup: (grid: string) => void;
  onSendToSelected: (grids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [sort, setSort] = useState<SortMode>("total_desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = useMemo(() => {
    const list = groups.filter((g) => {
      if (filter === "admin" && !g.isAdmin) return false;
      if (filter === "hidden" && !g.isHidden) return false;
      if (filter === "public" && g.isHidden) return false;
      if (filter === "big" && (g.total || 0) < 100) return false;
      return true;
    });
    list.sort((a, b) => {
      if (sort === "total_asc") return a.total - b.total;
      if (sort === "name_asc") return (a.name || "").localeCompare(b.name || "");
      if (sort === "name_desc") return (b.name || "").localeCompare(a.name || "");
      return b.total - a.total;
    });
    return filterByKeyword(list, search, (g) => g.name || "", (g) => g.grid);
  }, [groups, search, filter, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const allPageChecked = paginated.length > 0 && paginated.every((g) => selectedIds.has(g.grid));

  const handleExport = () => {
    downloadCsv(
      "groups.csv",
      ["grid", "name", "total_member", "max_member", "is_admin", "is_hidden", "link"],
      filtered.map((g) => [g.grid, g.name, g.total, g.max, g.isAdmin ? 1 : 0, g.isHidden ? 1 : 0, g.link])
    );
  };

  return (
    <div className="space-y-4 animate-page">
      <Card className="p-0 overflow-hidden">
        {/* Header & Controls */}
        <div className="p-5 border-b border-[var(--border)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Danh sách nhóm Zalo</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {catalogLabel} · {loading && !groups.length ? "Đang tải nhóm…" : groups.length + " nhóm"}
                {loading && groups.length > 0 && " · Đang cập nhật…"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={onRefresh} loading={loading} icon={<RefreshCw className="w-3.5 h-3.5" />}>
                Làm mới dữ liệu
              </Button>
              <Button variant="secondary" size="sm" onClick={handleExport} disabled={filtered.length === 0} icon={<Download className="w-3.5 h-3.5" />}>
                Xuất CSV
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm kiếm theo tên nhóm hoặc ID nhóm..."
                className="saas-input w-full pl-9 pr-3 py-2 text-xs"
              />
            </div>

            <Select
              value={filter}
              onChange={(val) => {
                setFilter(val);
                setPage(1);
              }}
              className="w-full sm:w-auto min-w-[175px]"
              options={[
                { value: "all", label: "Trạng thái: Tất cả" },
                { value: "admin", label: "Quyền Admin" },
                { value: "hidden", label: "Nhóm ẩn thành viên" },
                { value: "public", label: "Nhóm công khai" },
                { value: "big", label: "Quy mô ≥ 100 thành viên" },
              ]}
            />

            <Select
              value={sort}
              onChange={(val) => setSort(val)}
              className="w-full sm:w-auto min-w-[180px]"
              options={[
                { value: "total_desc", label: "Sĩ số: Cao đến thấp" },
                { value: "total_asc", label: "Sĩ số: Thấp đến cao" },
                { value: "name_asc", label: "Tên nhóm: A → Z" },
                { value: "name_desc", label: "Tên nhóm: Z → A" },
              ]}
            />
          </div>

          {/* Contextual Toolbar when >= 1 group selected */}
          {selectedIds.size > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-blue-600/10 border border-blue-500/25 animate-page">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-semibold">{selectedIds.size}</span>
                <span>nhóm đang được chọn</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="warning" onClick={() => onScanMulti([...selectedIds])} icon={<Layers className="w-3.5 h-3.5" />}>
                  Quét gộp thành viên
                </Button>
                <Button size="sm" variant="success" onClick={() => onSendToSelected([...selectedIds])} icon={<Send className="w-3.5 h-3.5" />}>
                  Gửi thông báo tới nhóm đã chọn
                </Button>
                <Button size="sm" variant="ghost" onClick={onClearSelect}>
                  Bỏ chọn
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--card-elevated)]/60 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={allPageChecked}
                    onChange={(e) => onSelectMany(paginated.map((g) => g.grid), e.target.checked)}
                    className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3">Nhóm</th>
                <th className="py-3 px-3 min-w-[180px]">Thành viên / Sức chứa</th>
                <th className="py-3 px-3">Trạng thái & Quyền</th>
                <th className="py-3 px-4 text-right">Thao tác nhanh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-xs">
              {loading && groups.length === 0 ? (
                <TableSkeleton rows={6} cols={5} />
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      icon={<Users className="w-6 h-6" />}
                      title="Không tìm thấy nhóm phù hợp"
                      description="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái."
                    />
                  </td>
                </tr>
              ) : (
                paginated.map((g) => {
                  const checked = selectedIds.has(g.grid);
                  const pct = g.max ? Math.min(100, Math.round((g.total / g.max) * 100)) : 0;
                  return (
                    <tr
                      key={g.grid}
                      className={`transition-colors hover:bg-[var(--card-elevated)]/50 ${
                        checked ? "bg-blue-600/5" : ""
                      }`}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleSelect(g.grid)}
                          className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-3">
                          <Avatar src={g.avatar} name={g.name} size="md" />
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--text-primary)] truncate max-w-[280px] sm:max-w-[360px]">
                              {g.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <p className="text-[11px] text-[var(--text-secondary)] font-mono">{g.grid}</p>
                              {merged && g.ownerUid ? (
                                <span className="px-1.5 py-0.5 rounded bg-blue-600/10 text-blue-500 text-[11px] font-medium break-words">
                                  Nguồn {(g.ownerUids || [g.ownerUid]).map(uid => maskString(uid)).join(" · ")}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="space-y-1.5 max-w-[190px]">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {g.total} <span className="text-[var(--text-secondary)] font-normal">/ {g.max}</span>
                            </span>
                            <span className="text-[var(--text-secondary)]">{pct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[var(--card-elevated)] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                pct >= 90 ? "bg-amber-500" : "bg-blue-600"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {g.isAdmin ? (
                            <Badge variant="success">
                              <Crown className="w-3 h-3" /> Quản trị viên
                            </Badge>
                          ) : (
                            <Badge>Thành viên</Badge>
                          )}
                          {g.isHidden ? (
                            <Badge variant="warning">
                              <Lock className="w-3 h-3" /> Ẩn mem
                            </Badge>
                          ) : (
                            <Badge variant="info">
                              <Unlock className="w-3 h-3" /> Công khai
                            </Badge>
                          )}
                          {g.isReadOnly ? <Badge variant="danger">Chỉ Admin nhắn</Badge> : null}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button variant="secondary" size="sm" onClick={() => onScanGroup(g.grid)}>
                            Quét mem
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onInviteToGroup(g.grid)}
                            title="Mời thành viên vào nhóm này"
                            icon={<UserPlus className="w-3.5 h-3.5" />}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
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
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span>
              dòng • Tổng {filtered.length} nhóm
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              icon={<ChevronLeft className="w-3.5 h-3.5" />}
            />
            <span className="px-2.5 font-medium text-[var(--text-primary)]">
              Trang {safePage} / {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              icon={<ChevronRight className="w-3.5 h-3.5" />}
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
