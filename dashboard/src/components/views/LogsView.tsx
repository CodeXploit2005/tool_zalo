"use client";

import React, { useEffect, useMemo, useState } from "react";
import { History, PlusCircle, Link2, CheckCircle2, AlertTriangle, XCircle, Info, StopCircle } from "lucide-react";
import { ActivityEntry, JobStatus } from "@/types/zalo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { NumberInput } from "@/components/ui/NumberInput";

export function LogsView({
  activities,
  createIdsText,
  onCreateIdsTextChange,
  onCreateGroup,
  onJoinGroups,
  job,
  onStopJob,
  defaultJoinDelay = 5,
}: {
  activities: ActivityEntry[];
  createIdsText: string;
  onCreateIdsTextChange: (val: string) => void;
  onCreateGroup: (name: string, idsRaw: string) => Promise<void>;
  onJoinGroups: (linksRaw: string, delay: number) => Promise<void>;
  job: JobStatus;
  onStopJob: () => void;
  defaultJoinDelay?: number;
}) {
  const [groupName, setGroupName] = useState("");
  const [joinLinksText, setJoinLinksText] = useState("");
  const [joinDelay, setJoinDelay] = useState(defaultJoinDelay);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setJoinDelay(defaultJoinDelay);
  }, [defaultJoinDelay]);

  const linkCount = useMemo(
    () =>
      joinLinksText
        .split(/[\r\n\s,;]+/)
        .map((s) => s.trim())
        .filter((s) => s && (s.includes("zalo.me/g/") || s.startsWith("http"))).length,
    [joinLinksText]
  );

  const iconMap = {
    success: <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />,
    warning: <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />,
    error: <XCircle className="w-4 h-4 text-red-500 shrink-0" />,
    info: <Info className="w-4 h-4 text-blue-500 shrink-0" />,
  };

  const handleCreate = async () => {
    if (!groupName.trim() || !createIdsText.trim()) return;
    setCreating(true);
    try {
      await onCreateGroup(groupName, createIdsText);
      setGroupName("");
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async () => {
    if (!linkCount) return;
    await onJoinGroups(joinLinksText, joinDelay);
  };

  const joinPct = job.type === "join" && job.total ? Math.round(((job.done || 0) / job.total) * 100) : 0;

  return (
    <div className="space-y-5 animate-page">
      {/* Create & Join Group Utilities */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-blue-500" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Tạo nhóm mới</h3>
          </div>
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Tên nhóm mới..."
            className="saas-input w-full px-3 py-2 text-xs"
          />
          <textarea
            value={createIdsText}
            onChange={(e) => onCreateIdsTextChange(e.target.value)}
            placeholder="Danh sách UID thành viên (mỗi dòng 1 UID)..."
            className="saas-input w-full p-3 text-xs min-h-[100px] font-mono"
          />
          <Button size="sm" loading={creating} onClick={handleCreate}>
            Tạo nhóm
          </Button>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Tham gia nhóm qua liên kết</h3>
            </div>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">{linkCount} link hợp lệ</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Dán 1 hoặc nhiều link mời nhóm Zalo (mỗi dòng 1 link), tool sẽ tự động tham gia lần lượt.
          </p>
          <textarea
            value={joinLinksText}
            onChange={(e) => setJoinLinksText(e.target.value)}
            placeholder={"https://zalo.me/g/xxxxxxxx\nhttps://zalo.me/g/yyyyyyyy"}
            className="saas-input w-full p-3 text-xs min-h-[100px] font-mono"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-secondary)]">Delay (giây):</span>
              <NumberInput value={joinDelay} onChange={setJoinDelay} min={1} fallback={5} className="w-20 px-2.5 py-1.5 text-xs" />
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="success" disabled={linkCount === 0 || job.running} onClick={handleJoin}>
                {linkCount > 1 ? `Tham gia ${linkCount} nhóm` : "Tham gia nhóm"}
              </Button>
              <Button size="sm" variant="danger" disabled={!job.running || job.type !== "join"} onClick={onStopJob} icon={<StopCircle className="w-3.5 h-3.5" />}>
                Dừng
              </Button>
            </div>
          </div>
          {job.type === "join" && (job.logs?.length || 0) > 0 ? (
            <div className="space-y-2 pt-2 border-t border-[var(--border)]">
              <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Tiến độ</span>
                <span>
                  {job.done || 0}/{job.total || 0} ({joinPct}%) • OK: {job.sent || 0}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--card-elevated)] overflow-hidden">
                <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${joinPct}%` }} />
              </div>
              <div className="bg-slate-950 text-slate-300 border border-[var(--border)] rounded-xl p-2.5 font-mono text-[11px] max-h-32 overflow-y-auto whitespace-pre-wrap">
                {job.logs.join("\n")}
              </div>
            </div>
          ) : null}
        </Card>
      </div>

      {/* Activity Timeline */}
      <Card>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Lịch sử hoạt động</h3>
            <p className="text-xs text-[var(--text-secondary)]">Toàn bộ thao tác thực thi trong phiên làm việc hiện tại</p>
          </div>
          <span className="text-xs text-[var(--text-secondary)]">{activities.length} bản ghi</span>
        </div>

        {activities.length === 0 ? (
          <EmptyState
            icon={<History className="w-6 h-6" />}
            title="Chưa có hoạt động nào"
            description="Mọi thao tác quét nhóm, mời thành viên hoặc gửi thông báo sẽ được ghi lại tại đây."
          />
        ) : (
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {activities.map((a) => (
              <div
                key={a.id}
                className="flex items-start gap-3 p-3 rounded-xl bg-[var(--card-elevated)]/60 border border-[var(--border)]"
              >
                <div className="mt-0.5">{iconMap[a.status]}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{a.title}</p>
                    <span className="text-[11px] font-mono text-[var(--text-secondary)]">{a.time}</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">{a.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
