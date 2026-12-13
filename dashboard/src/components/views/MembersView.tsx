"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  Download,
  ShieldCheck,
  Phone,
  Radio,
  UserPlus,
  Send,
  Users,
  Crown,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  StopCircle,
  Smartphone,
} from "lucide-react";
import { MultiScanStatus, PhoneSyncStatus, RealtimeStatus, ZaloGroup, ZaloMember, ZdbSyncStatus } from "@/types/zalo";
import { StatusIcon } from "@/components/ui/StatusIcon";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { SearchableGroupSelect } from "@/components/ui/SearchableGroupSelect";
import { Select } from "@/components/ui/Select";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { ManagedWebSync } from "@/components/views/ManagedWebSync";
import { downloadCsv, filterByKeyword, maskString } from "@/lib/utils";

const icons: Record<number, string> = { 5: "❤️ Tim", 3: "👍 Thích", 0: "😆 Haha", 32: "😮 Wow", 2: "😢 Buồn", 20: "😡 Giận", 8: "😘 Hôn", 7: "😂 Cười ra nước mắt" };
const iconLabel = (type: number) => icons[type] || `Mã ${type}`;
function activityLabel(m: ZaloMember) {
  return m.fromReaction ? (m.fromChat ? "Chat và cảm xúc" : "Chỉ cảm xúc") : m.fromChat ? "Chỉ chat" : "";
}
function reactionLabel(m: ZaloMember) {
  return m.reactionTypes?.map(iconLabel).join(" · ") || (m.fromReaction ? "Chưa rõ loại" : "");
}

export function MembersView({
  groups,
  members,
  loading,
  maskSensitive,
  selectedGrid,
  onSelectGrid,
  scanMeta,
  multiScan,
  realtime,
  selectedIds,
  onToggleSelect,
  onSelectMany,
  onClearSelect,
  onScanGroup,
  onStopMultiScan,
  onLookupPhone,
  onToggleRealtime,
  onLoadProfiles,
  sessionConnected,
  sessionMessage,
  onSyncPhone,
  onSyncZdb,
  zdbState,
  syncPhoneState,
  syncSubmitting,
  accountUid,
  onAction,
}: {
  groups: ZaloGroup[];
  members: ZaloMember[];
  loading: boolean;
  maskSensitive: boolean;
  selectedGrid: string;
  onSelectGrid: (grid: string) => void;
  scanMeta: { groupName: string; totalMember: number; isHidden: boolean; scannedFromChat: number; warnings?: string[]; notices?: string[]; chatMessages?: number; chatPages?: number; scannedFromReactions?: number } | null;
  multiScan: MultiScanStatus;
  realtime: RealtimeStatus;
  selectedIds: Set<string>;
  onToggleSelect: (uid: string) => void;
  onSelectMany: (uids: string[], checked: boolean) => void;
  onClearSelect: () => void;
  onScanGroup: (grid: string, opts: { detail: boolean; chat: boolean; pages: number }) => void;
  onStopMultiScan: () => void;
  onLookupPhone: (phone: string) => Promise<void>;
  onToggleRealtime: () => void;
  onLoadProfiles: () => void;
  sessionConnected: boolean;
  sessionMessage: string;
  onSyncPhone: (days: number) => void;
  onSyncZdb: () => void;
  zdbState: ZdbSyncStatus;
  syncPhoneState: PhoneSyncStatus;
  syncSubmitting: "phone" | "zdb" | null;
  accountUid?: string;
  onAction: (action: "invite" | "addfriend" | "send" | "create", uids: string[]) => void;
}) {
  const [syncDays, setSyncDays] = useState(90);
  const phoneRunning = syncPhoneState.running || syncSubmitting === "phone";
  const zdbRunning = zdbState.running || syncSubmitting === "zdb";
  const syncBusy = phoneRunning || zdbRunning;
  const phoneCompleted = !phoneRunning && Boolean(syncPhoneState.syncCompleted || syncPhoneState.status === "done");
  const zdbCompleted = !zdbRunning && Boolean(zdbState.syncCompleted || zdbState.status === "done");
  const syncScopeCompleted = phoneCompleted && syncPhoneState.days === syncDays;
  const zdbScopeCompleted = zdbCompleted && zdbState.grid === selectedGrid;
  const phoneFailed = ["error", "interrupted"].includes(syncPhoneState.status);
  const zdbFailed = ["error", "interrupted"].includes(zdbState.status);
  const zdbHasNoReactionRecords = (zdbState.report?.targetFiles || 0) > 0 && zdbState.report?.reactorUids === 0;
  const zdbMessage = zdbHasNoReactionRecords
    ? `Đã đọc ZDB: ${zdbState.report?.rows ?? 0} bản ghi, nhận diện ${zdbState.report?.senderUids ?? 0} UID người gửi và chưa nhận diện UID cảm xúc.`
    : zdbState.message;
  const zdbWarning = zdbState.warning && zdbHasNoReactionRecords
    ? `Gói ZDB này không có bản ghi cảm xúc được nhận diện kèm UID. Muốn lấy UID người thả cảm xúc cũ, hãy dùng mục “Cảm xúc từ Zalo Web” phía trên.`
    : zdbState.warning;
  const phoneProgressLabel = syncPhoneState.status === "connecting" || syncPhoneState.status === "reconnecting"
    ? "Đang kết nối Zalo…"
    : syncPhoneState.status === "waiting_confirm" ? "Chờ xác nhận trên ĐT…" : "Đang đồng bộ tin nhắn…";
  const zdbProgressLabel = zdbState.status === "connecting" ? "Đang kết nối Zalo…"
    : ["waiting_confirm", "waiting_phone", "waiting_upload"].includes(zdbState.status) ? "Chờ điện thoại gửi dữ liệu…" : "Đang đọc dữ liệu ĐT…";
  const [detail, setDetail] = useState(true);
  const [scanChat, setScanChat] = useState(true);
  const [pages, setPages] = useState(0);
  const [phoneInput, setPhoneInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [iconFilter, setIconFilter] = useState<string>("all");
  const stats = useMemo(() => {
    const counts = new Map<number, number>();
    let chat = 0, reactions = 0, both = 0, unknown = 0;
    for (const m of members) {
      if (m.fromChat && m.fromReaction) both++;
      else if (m.fromChat) chat++;
      else if (m.fromReaction) reactions++;
      if (m.fromReaction && !m.reactionTypes?.length) unknown++;
      for (const type of new Set(m.reactionTypes)) counts.set(type, (counts.get(type) || 0) + 1);
    }
    return { chat, reactions, both, unknown, counts };
  }, [members]);
  const iconOptions = [
    {value: "all", label: "Mọi biểu cảm"},
    ...Array.from(stats.counts, ([type, count]) => ({value: String(type), label: `${iconLabel(type)} (${count})`})),
    {value: "unknown", label: `Chưa rõ loại (${stats.unknown})`},
  ];
  const activeIcon = iconOptions.some(o => o.value === iconFilter) ? iconFilter : "all";
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const filtered = useMemo(() => {
    const byRole = members.filter((m) => {
      if (roleFilter === "no_admin" && m.isAdmin) return false;
      if (activeIcon === "unknown" && (!m.fromReaction || m.reactionTypes?.length)) return false;
      if (activeIcon !== "all" && activeIcon !== "unknown" && !m.reactionTypes?.includes(Number(activeIcon))) return false;
      if (roleFilter === "chat" && !m.fromChat) return false;
      if (roleFilter === "reaction" && !m.fromReaction) return false;
      if (roleFilter === "chat_only" && (!m.fromChat || m.fromReaction)) return false;
      if (roleFilter === "reaction_only" && (!m.fromReaction || m.fromChat)) return false;
      if (roleFilter === "both" && !(m.fromReaction && m.fromChat)) return false;
      if (roleFilter === "board_only" && !m.fromBoard) return false;
      if (roleFilter === "link_only" && !m.fromLink) return false;
      return true;
    });
    return filterByKeyword(
      byRole,
      search,
      (m) => `${m.name || ""} ${m.zaloName || ""} ${m.groupName || ""}`,
      (m) => m.uid
    );
  }, [members, search, roleFilter, activeIcon]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const allPageChecked = paginated.length > 0 && paginated.every((m) => selectedIds.has(m.uid));

  const handleLookup = async () => {
    if (!phoneInput.trim()) return;
    setLookingUp(true);
    try {
      await onLookupPhone(phoneInput.trim());
      setPhoneInput("");
    } finally {
      setLookingUp(false);
    }
  };

  const handleExport = () => {
    downloadCsv(
      "members.csv",
      ["uid", "name", "zalo_name", "group_name", "is_admin", "from_chat", "from_reaction", "avatar", "activity", "reaction_types"],
      filtered.map((m) => [m.uid, m.name, m.zaloName, m.groupName || "", m.isAdmin ? 1 : 0, m.fromChat ? 1 : 0, m.fromReaction ? 1 : 0, m.avatar || "", activityLabel(m), reactionLabel(m)])
    );
  };

  return (
    <div className="space-y-4 animate-page">
      <ManagedWebSync accountUid={accountUid} grid={selectedGrid} disabled={syncBusy} />
      {/* Top Controls Card */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Thành viên được cấp quyền & Tra cứu</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Chỉ hiển thị thành viên trong các nhóm bạn có quyền truy cập và kết quả tra cứu hợp lệ
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={onLoadProfiles} disabled={loading || !members.length}>Tải tên & ảnh đại diện</Button>
            <select aria-label="Phạm vi đồng bộ điện thoại" className="saas-input px-2 py-1.5 text-xs" value={syncDays} disabled={syncBusy} onChange={event => setSyncDays(Number(event.target.value))}>
              <option value={30}>30 ngày gần đây</option>
              <option value={90}>90 ngày gần đây</option>
            </select>
            <Button
              variant={syncScopeCompleted ? "success" : "secondary"}
              size="sm"
              loading={phoneRunning}
              disabled={!sessionConnected || zdbRunning}
              onClick={() => onSyncPhone(syncDays)}
              icon={syncScopeCompleted ? <StatusIcon status="success" className="text-white w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
            >
              {phoneRunning ? phoneProgressLabel : syncScopeCompleted ? `Đã đồng bộ ${syncDays} ngày · Đồng bộ lại` : `Đồng bộ ĐT (${syncDays} ngày)`}
            </Button>
            <Button
              variant={realtime.active ? "danger" : "warning"}
              size="sm"
              onClick={onToggleRealtime}
              loading={realtime.connecting}
              disabled={syncBusy}
              icon={<Radio className="w-3.5 h-3.5" />}
            >
              {realtime.connecting ? "Đang kết nối Realtime…" : realtime.active ? "Tắt Realtime" : "Bắt mem Realtime"}
            </Button>
            <Button variant={zdbScopeCompleted ? "success" : "secondary"} size="sm" loading={zdbRunning} disabled={!sessionConnected || !selectedGrid || phoneRunning} onClick={onSyncZdb} icon={zdbScopeCompleted ? <StatusIcon status="success" className="text-white w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}>
              {zdbRunning ? zdbProgressLabel : zdbScopeCompleted ? "Đã đồng bộ ZDB · Đồng bộ lại" : "Đồng bộ ĐT (ZDB4.0)"}
            </Button>
          </div>
        </div>
        {syncPhoneState.message ? (
          <div role="status" aria-live="polite" className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-start gap-2 ${phoneCompleted ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400" : phoneFailed ? "bg-red-500/10 border-red-500/25 text-red-600 dark:text-red-400" : "bg-blue-600/10 border-blue-500/25 text-blue-600 dark:text-blue-400"}`}>
            <StatusIcon status={phoneCompleted ? "success" : phoneFailed ? "error" : "info"} />
            <span>{syncPhoneState.message}</span>
          </div>
        ) : null}
        {syncPhoneState.warning ? (
          <div className="px-3.5 py-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs flex items-start gap-2">
            <StatusIcon status="warning" /><span>{syncPhoneState.warning}</span>
          </div>
        ) : null}
        {zdbMessage ? (
          <div role="status" aria-live="polite" className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-start gap-2 ${zdbCompleted ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400" : zdbFailed ? "bg-red-500/10 border-red-500/25 text-red-600 dark:text-red-400" : zdbState.status === "partial" ? "bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-400" : "bg-blue-600/10 border-blue-500/25 text-blue-600 dark:text-blue-400"}`}>
            <StatusIcon status={zdbCompleted ? "success" : zdbFailed ? "error" : zdbState.status === "partial" ? "warning" : "info"} />
            <span>{zdbState.groupName ? `${zdbState.groupName}: ` : ""}{zdbMessage}</span>
          </div>
        ) : null}
        {zdbWarning ? (
          <div className="px-3.5 py-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs flex items-start gap-2">
            <StatusIcon status="warning" /><span>{zdbWarning}</span>
          </div>
        ) : null}

        {/* Group Scan Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchableGroupSelect
            groups={groups}
            value={selectedGrid}
            onChange={onSelectGrid}
            placeholder="Tìm & chọn nhóm cần quét thành viên..."
            className="w-full sm:w-auto sm:flex-1 min-w-[220px]"
          />

          <Select
            value={pages}
            onChange={(val) => setPages(val)}
            className="w-full sm:w-auto min-w-[195px]"
            options={[
              { value: 0, label: "Tối đa: 1.000 trang có thể truy cập" },
              { value: 150, label: "Sâu: 150 trang (~7.500 tin)" },
              { value: 50, label: "Nhanh: 50 trang" },
              { value: 15, label: "Rất nhanh: 15 trang" },
            ]}
          />

          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] px-2 cursor-pointer">
            <input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} className="w-4 h-4 rounded accent-blue-600" />
            Avatar & tên chi tiết
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] px-2 cursor-pointer">
            <input type="checkbox" checked={scanChat} onChange={(e) => setScanChat(e.target.checked)} className="w-4 h-4 rounded accent-blue-600" />
            Đọc tin nhắn, sticker & cảm xúc đã nhận
          </label>

          <Button
            size="sm"
            loading={loading}
            disabled={!selectedGrid}
            onClick={() => onScanGroup(selectedGrid, { detail, chat: scanChat, pages })}
          >
            Quét nhóm
          </Button>
        </div>

        {scanMeta?.notices?.length ? (
          <div role="status" className="px-3.5 py-2.5 rounded-xl bg-blue-600/10 border border-blue-500/25 text-xs text-blue-400 space-y-1">
            {scanMeta.notices.map((notice) => <p key={notice}>{notice}</p>)}
          </div>
        ) : null}
        {scanMeta?.warnings?.length ? (
          <div role="status" className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-400 space-y-1">
            {scanMeta.warnings.map((warning) => <p key={warning}>{warning}</p>)}
          </div>
        ) : null}
        <p className="text-xs text-[var(--text-secondary)]">
          Tin nhắn cũ trên điện thoại cần được đồng bộ vào phiên này. Tim/like chỉ có UID khi Zalo trả sự kiện cảm xúc;
          số lượt thả cảm xúc không cho biết danh tính. Người từng tương tác có thể đã rời nhóm.
        </p>

        {/* Phone Lookup Bar */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[var(--border)]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Phone className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleLookup()}
              placeholder="Tra cứu nhanh bằng số điện thoại..."
              className="saas-input w-full pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <Button variant="secondary" size="sm" loading={lookingUp} onClick={handleLookup}>
            Tra cứu & Thêm vào bảng
          </Button>
          {realtime.error ? <span className="text-xs text-red-400">{realtime.error}</span> : null}
        </div>

        {/* Multi-scan Progress */}
        {multiScan.running ? (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-amber-400">
                Đang quét gộp {multiScan.doneGroups}/{multiScan.totalGroups} nhóm ({multiScan.currentGroup}) — {multiScan.totalUnique} UID duy nhất
              </span>
              <Button variant="danger" size="sm" onClick={onStopMultiScan} icon={<StopCircle className="w-3.5 h-3.5" />}>
                Dừng
              </Button>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--bg)] overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-300"
                style={{
                  width: `${multiScan.totalGroups ? Math.round(((multiScan.doneGroups || 0) / multiScan.totalGroups) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        ) : null}
      </Card>

      {!sessionConnected && sessionMessage ? <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-500">{sessionMessage} Dữ liệu đã lưu vẫn có thể xem; muốn quét mới, hãy đăng nhập lại.</div> : null}
      {/* Members Table Card */}
      <Card className="p-0 overflow-hidden">
        <div className="p-5 border-b border-[var(--border)] space-y-3">
          {members.length > 0 && <div className="text-sm leading-6">
            <strong>{stats.chat + stats.reactions + stats.both} UID tương tác</strong> · Chỉ chat {stats.chat} · Chỉ cảm xúc {stats.reactions} · Cả hai {stats.both}
            <p className="text-xs text-[var(--text-secondary)]">Theo dữ liệu đã ghi nhận. Lịch sử có thể thiếu hoặc gồm cảm xúc từng được thả rồi gỡ.</p>
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Lọc thành viên theo tên, UID..."
                  className="saas-input w-full pl-9 pr-3 py-2 text-xs"
                />
              </div>

              <Select
                value={roleFilter}
                onChange={(val) => {
                  setRoleFilter(val);
                  setPage(1);
                }}
                className="w-full sm:w-auto min-w-[205px]"
                options={[
                  { value: "all", label: "Hiển thị tất cả" },
                  { value: "no_admin", label: "Bỏ Admin (chỉ lấy thành viên)" },
                  { value: "chat", label: "Có gửi tin nhắn" },
                  { value: "reaction", label: "Có thả cảm xúc" },
                  { value: "chat_only", label: "Chỉ chat" },
                  { value: "reaction_only", label: "Chỉ thả cảm xúc" },
                  { value: "both", label: "Vừa chat vừa thả cảm xúc" },
                  { value: "board_only", label: "Từ Bảng tin / Bình chọn" },
                  { value: "link_only", label: "Từ Link mời nhóm" },
                ]}
              />

              <Select value={activeIcon} options={iconOptions} className="w-full sm:w-auto min-w-[170px]" onChange={val => { setIconFilter(val); setPage(1); }} />
              {scanMeta ? (
                <span className="text-xs text-[var(--text-secondary)]">
                  {scanMeta.groupName}: {members.length}/{scanMeta.totalMember}
                  {scanMeta.scannedFromChat > 0 ? ` (từ chat: ${scanMeta.scannedFromChat})` : ""}
                  {scanMeta.scannedFromReactions !== undefined ? ` • UID cảm xúc: ${scanMeta.scannedFromReactions}` : ""}
                  {scanMeta.chatMessages !== undefined ? ` • Cloud: ${scanMeta.chatMessages} tin / ${scanMeta.chatPages || 0} trang` : ""}
                </span>
              ) : null}
            </div>

            <Button variant="secondary" size="sm" onClick={handleExport} disabled={filtered.length === 0} icon={<Download className="w-3.5 h-3.5" />}>
              Xuất CSV
            </Button>
          </div>

          {selectedIds.size > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-blue-600/10 border border-blue-500/25 animate-page">
              <span className="text-xs font-medium text-[var(--text-primary)]">
                Đã chọn <b className="text-blue-500">{selectedIds.size}</b> thành viên
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="success" onClick={() => onAction("invite", [...selectedIds])} icon={<UserPlus className="w-3.5 h-3.5" />}>
                  Mời vào nhóm
                </Button>
                <Button size="sm" variant="warning" onClick={() => onAction("addfriend", [...selectedIds])}>
                  Gửi kết bạn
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
                    onChange={(e) => onSelectMany(paginated.map((m) => m.uid), e.target.checked)}
                    className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3">Thành viên</th>
                <th className="hidden sm:table-cell py-3 px-3">Nhóm nguồn</th>
                <th className="hidden sm:table-cell py-3 px-4">Vai trò & Nguồn</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-xs">
              {loading && members.length === 0 ? (
                <TableSkeleton rows={6} cols={4} />
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyState
                      icon={<ShieldCheck className="w-6 h-6" />}
                      title="Chưa có dữ liệu thành viên"
                      description="Chọn một nhóm ở trên và bấm Quét nhóm, hoặc chọn nhiều nhóm từ mục Quản lý nhóm để quét gộp."
                    />
                  </td>
                </tr>
              ) : (
                paginated.map((m) => {
                  const checked = selectedIds.has(m.uid);
                  return (
                    <tr
                      key={m.uid}
                      className={`transition-colors hover:bg-[var(--card-elevated)]/50 ${checked ? "bg-blue-600/5" : ""}`}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleSelect(m.uid)}
                          className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-3">
                          <Avatar src={m.avatar} name={m.name || m.zaloName} size="md" />
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">{m.name || m.zaloName || "Chưa tải được hồ sơ"}</p>
                            <p className="text-[11px] text-[var(--text-secondary)] font-mono select-all break-all">
                              {m.uid}
                            </p>
                            <p className="sm:hidden mt-1 text-[11px] text-[var(--text-secondary)] break-words">{m.groupName || ""}</p>
                            {m.membershipEvidence === "observed" ? <p className="mt-1 text-[11px] text-[var(--text-secondary)]">Từng tương tác · chưa xác minh còn trong nhóm</p> : null}
                            <p className="sm:hidden mt-1 text-[11px] text-blue-400">{[m.isAdmin && "Quản trị viên", activityLabel(m)].filter(Boolean).join(" · ") || "Thành viên"}</p>
                            {m.fromReaction && <p className="mt-1 text-xs text-[var(--text-secondary)]">{reactionLabel(m)}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="hidden sm:table-cell py-3 px-3 text-[var(--text-secondary)]">{m.groupName || "—"}</td>
                      <td className="hidden sm:table-cell py-3 px-4">
                        {m.isAdmin ? (
                          <Badge variant="success">
                            <Crown className="w-3 h-3" /> Quản trị viên
                          </Badge>
                        ) : m.fromReaction ? (
                          <Badge variant="info">{activityLabel(m)}</Badge>
                        ) : m.fromBoard ? (
                          <Badge variant="info">Bảng tin / Poll</Badge>
                        ) : m.fromLink ? (
                          <Badge variant="info">Link mời nhóm</Badge>
                        ) : m.fromChat ? (
                          <Badge variant="warning">
                            <MessageSquare className="w-3 h-3" /> Từ lịch sử chat
                          </Badge>
                        ) : (
                          <Badge>Thành viên</Badge>
                        )}
                        {m.isAdmin && activityLabel(m) ? <Badge variant="info">{activityLabel(m)}</Badge> : null}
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
            <span>dòng • Tổng {filtered.length} thành viên</span>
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
