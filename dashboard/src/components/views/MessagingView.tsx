"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Send, UserPlus, StopCircle, Search, Sparkles, Paperclip, FileText, Video, X } from "lucide-react";
import { JobStatus, SystemSettings, ZaloFriend, ZaloGroup, ZaloMember } from "@/types/zalo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { SearchableGroupSelect } from "@/components/ui/SearchableGroupSelect";
import { NumberInput } from "@/components/ui/NumberInput";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { filterByKeyword } from "@/lib/utils";
import { uploadRawFile } from "@/lib/api";

export interface AttachedFileItem {
  name: string;
  size: number;
  type: string;
  file: File;
  previewUrl?: string;
}

export function MessagingView({
  mode,
  onModeChange,
  groups,
  friends,
  members,
  settings,
  job,
  sendType,
  onSendTypeChange,
  selectedSendTargets,
  onToggleSendTarget,
  onSelectManySendTargets,
  inviteTargetGrid,
  onInviteTargetGridChange,
  inviteIdsText,
  onInviteIdsTextChange,
  onStartSend,
  onStartInvite,
  onStartAddFriend,
  onStopJob,
}: {
  mode: "send" | "invite" | "addfriend";
  onModeChange: (m: "send" | "invite" | "addfriend") => void;
  groups: ZaloGroup[];
  friends: ZaloFriend[];
  members: ZaloMember[];
  settings: SystemSettings;
  job: JobStatus;
  sendType: "group" | "friend" | "user";
  onSendTypeChange: (t: "group" | "friend" | "user") => void;
  selectedSendTargets: Set<string>;
  onToggleSendTarget: (id: string) => void;
  onSelectManySendTargets: (ids: string[], checked: boolean) => void;
  inviteTargetGrid: string;
  onInviteTargetGridChange: (grid: string) => void;
  inviteIdsText: string;
  onInviteIdsTextChange: (txt: string) => void;
  onStartSend: (payload: {
    targetType: "group" | "user";
    idsRaw: string;
    msg: string;
    delay: number;
    dry: boolean;
    repeatCount: number;
    maxTargets: number;
    files?: { name: string; base64: string }[];
    fileIds?: string[];
  }) => void;
  onStartInvite: (payload: { grid: string; link?: string; idsRaw: string; batch: number; delay: number; dry: boolean; maxTargets: number }) => void;
  onStartAddFriend: (payload: { idsRaw: string; msg: string; delay: number; dry: boolean; maxTargets: number }) => void;
  onStopJob: () => void;
}) {
  const [sendMsg, setSendMsg] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<AttachedFileItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState("");
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [sendDelay, setSendDelay] = useState(settings.defaultSendDelay);
  const [repeatCount, setRepeatCount] = useState(settings.defaultRepeatCount);
  const [maxTargets, setMaxTargets] = useState(settings.defaultMaxTargets);
  const [targetSearch, setTargetSearch] = useState("");
  const [manualIds, setManualIds] = useState("");

  const [invBatch, setInvBatch] = useState(settings.defaultInviteBatch);
  const [invDelay, setInvDelay] = useState(settings.defaultInviteDelay);
  const [inviteLink, setInviteLink] = useState("");
  const [friendMsg, setFriendMsg] = useState("{Chào|Hello} {name}, mình kết bạn làm quen nhé!");

  useEffect(() => {
    setSendDelay(settings.defaultSendDelay);
    setRepeatCount(settings.defaultRepeatCount);
    setMaxTargets(settings.defaultMaxTargets);
    setInvBatch(settings.defaultInviteBatch);
    setInvDelay(settings.defaultInviteDelay);
  }, [settings]);

  const [confirmOpen, setConfirmOpen] = useState(false);

  const targetList = useMemo(() => {
    if (sendType === "group") {
      return filterByKeyword(groups, targetSearch, (g) => g.name, (g) => g.grid)
        .map((g) => ({ id: g.grid, name: g.name, sub: `${g.total} thành viên`, avatar: g.avatar }));
    }
    if (sendType === "friend") {
      return filterByKeyword(friends, targetSearch, (f) => f.name || f.zaloName, (f) => f.uid)
        .map((f) => ({ id: f.uid, name: f.name || f.zaloName, sub: f.uid, avatar: f.avatar }));
    }
    return filterByKeyword(members, targetSearch, (m) => m.name || m.zaloName || m.uid, (m) => m.uid)
      .map((m) => ({ id: m.uid, name: m.name || m.zaloName || m.uid, sub: m.uid, avatar: m.avatar }));
  }, [sendType, groups, friends, members, targetSearch]);

  const pct = job.total ? Math.round(((job.done || 0) / job.total) * 100) : 0;

  const handleConfirmExecute = async () => {
    setConfirmOpen(false);
    if (mode === "send") {
      const idsRaw = manualIds.trim() || [...selectedSendTargets].join("\n");
      let fileIds: string[] = [];
      if (attachedFiles.length > 0) {
        setUploadingFiles(true);
        setFileError("");
        try {
          const uploaded = await Promise.all(attachedFiles.map((f) => uploadRawFile(f.file)));
          fileIds = uploaded.map((u) => u.fileId);
        } catch (e) {
          setFileError((e as Error).message || "Lỗi tải tệp lên máy chủ");
          setUploadingFiles(false);
          return;
        }
        setUploadingFiles(false);
      }
      onStartSend({
        targetType: sendType === "group" ? "group" : "user",
        idsRaw,
        msg: sendMsg,
        delay: sendDelay,
        dry: false,
        repeatCount,
        maxTargets,
        fileIds,
      });
    } else if (mode === "invite") {
      onStartInvite({
        grid: inviteTargetGrid,
        link: inviteLink.trim() || undefined,
        idsRaw: inviteIdsText,
        batch: invBatch,
        delay: invDelay,
        dry: false,
        maxTargets,
      });
    } else {
      onStartAddFriend({
        idsRaw: inviteIdsText,
        msg: friendMsg,
        delay: invDelay,
        dry: false,
        maxTargets,
      });
    }
  };

  const triggerAction = () => {
    setConfirmOpen(true);
  };

  return (
    <div className="space-y-4 animate-page">
      {/* Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-3 sm:inline-flex p-1 rounded-xl bg-[var(--card)] border border-[var(--border)] w-full lg:w-auto gap-1">
          <button
            type="button"
            onClick={() => onModeChange("send")}
            className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap text-center focus:outline-none ${
              mode === "send" ? "bg-blue-600 text-white shadow-sm" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Gửi tin nhắn
          </button>
          <button
            type="button"
            onClick={() => onModeChange("invite")}
            className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap text-center focus:outline-none ${
              mode === "invite" ? "bg-blue-600 text-white shadow-sm" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Mời vào nhóm
          </button>
          <button
            type="button"
            onClick={() => onModeChange("addfriend")}
            className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap text-center focus:outline-none ${
              mode === "addfriend" ? "bg-blue-600 text-white shadow-sm" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Kết bạn
          </button>
        </div>
      </div>

      {mode === "send" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Target Picker */}
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Select
                value={sendType}
                onChange={(val) => onSendTypeChange(val)}
                className="w-full sm:w-auto min-w-[190px]"
                options={[
                  { value: "group", label: `Nhóm (${groups.length})` },
                  { value: "friend", label: `Bạn bè (${friends.length})` },
                  { value: "user", label: `Thành viên đã quét (${members.length})` },
                ]}
              />
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelectManySendTargets(targetList.map((t) => t.id), true)}
                >
                  Chọn hết
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onSelectManySendTargets(targetList.map((t) => t.id), false)}
                >
                  Bỏ chọn
                </Button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={targetSearch}
                onChange={(e) => setTargetSearch(e.target.value)}
                placeholder="Tìm nhanh đối tượng nhận..."
                className="saas-input w-full pl-9 pr-3 py-2 text-xs"
              />
            </div>

            <div className="max-h-64 overflow-y-auto border border-[var(--border)] rounded-xl divide-y divide-[var(--border)]">
              {targetList.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] p-6 text-center">Không có đối tượng nào.</p>
              ) : (
                targetList.map((t) => (
                  <label
                    key={t.id}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-[var(--card-elevated)]/60 cursor-pointer text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSendTargets.has(t.id)}
                      onChange={() => onToggleSendTarget(t.id)}
                      className="w-4 h-4 rounded accent-blue-600"
                    />
                    <Avatar src={t.avatar} name={t.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-[var(--text-primary)] truncate">{t.name}</p>
                      <p className="text-[11px] text-[var(--text-secondary)]">{t.sub}</p>
                    </div>
                  </label>
                ))
              )}
            </div>

            <details className="text-xs text-[var(--text-secondary)]">
              <summary className="cursor-pointer hover:text-[var(--text-primary)]">
                Hoặc nhập danh sách ID thủ công (tùy chọn)
              </summary>
              <textarea
                value={manualIds}
                onChange={(e) => setManualIds(e.target.value)}
                placeholder="Mỗi dòng 1 ID..."
                className="saas-input w-full mt-2 p-2.5 text-xs min-h-[80px]"
              />
            </details>
          </Card>

          {/* Right: Message Composer */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--text-primary)]">Nội dung thông báo</label>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSendMsg("{Chào|Hello|Hi} {name}, {mời bạn|bạn xem qua} thông tin mới tại: https://zalo.me/g/...")}
                icon={<Sparkles className="w-3.5 h-3.5" />}
              >
                Chèn mẫu Spin
              </Button>
            </div>

            <textarea
              value={sendMsg}
              onChange={(e) => setSendMsg(e.target.value)}
              placeholder="Nhập nội dung tin nhắn (hỗ trợ biến {name} và trộn câu {a|b|c})..."
              className="saas-input w-full p-3 text-xs min-h-[140px]"
            />

            {/* File / Image / Video Attachments */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Đính kèm Ảnh / Video / Tệp (tối đa 50MB)</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    setFileError("");
                    const list = Array.from(e.target.files || []);
                    list.forEach((file) => {
                      if (file.size > 50 * 1024 * 1024) {
                        setFileError(`Tệp "${file.name}" (${Math.round(file.size / 1024 / 1024)}MB) vượt quá giới hạn 50MB.`);
                        return;
                      }
                      const previewUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
                      setAttachedFiles((prev) => [
                        ...prev.slice(0, 9),
                        {
                          name: file.name,
                          size: file.size,
                          type: file.type,
                          file,
                          previewUrl,
                        },
                      ]);
                    });
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  icon={<Paperclip className="w-3.5 h-3.5" />}
                >
                  Chọn ảnh / video / tệp
                </Button>
              </div>
              {fileError ? (
                <p className="text-[11px] text-rose-500 font-medium">{fileError}</p>
              ) : null}

              {attachedFiles.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {attachedFiles.map((f, idx) => {
                    const isVideo = f.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(f.name);
                    return (
                    <div
                      key={`${f.name}-${idx}`}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--card-elevated)] border border-[var(--border)] text-xs"
                    >
                      {f.type.startsWith("image/") && f.previewUrl ? (
                        <img src={f.previewUrl} alt={f.name} className="w-7 h-7 rounded-md object-cover shrink-0" />
                      ) : isVideo ? (
                        <Video className="w-4 h-4 text-purple-500 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-blue-500 shrink-0" />
                      )}
                      <div className="max-w-[140px]">
                        <p className="truncate font-medium text-[var(--text-primary)]">{f.name}</p>
                        <p className="text-[10px] text-[var(--text-secondary)]">{Math.round(f.size / 1024)} KB</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachedFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[var(--text-secondary)] hover:text-red-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                  })}
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] text-[var(--text-secondary)] block mb-1">Delay (giây)</label>
                <NumberInput value={sendDelay} onChange={setSendDelay} min={1} fallback={8} className="w-full px-3 py-1.5 text-xs" />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-secondary)] block mb-1">Số lần gửi / người</label>
                <NumberInput value={repeatCount} onChange={setRepeatCount} min={1} max={200} fallback={1} className="w-full px-3 py-1.5 text-xs" />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-secondary)] block mb-1">Giới hạn (0 = hết)</label>
                <NumberInput value={maxTargets} onChange={setMaxTargets} min={0} fallback={0} className="w-full px-3 py-1.5 text-xs" />
              </div>
            </div>

            <div className="text-[11px] text-[var(--text-secondary)]">
              {(() => {
                const baseCount = manualIds.trim()
                  ? manualIds.trim().split(/\r?\n/).filter((x) => x.trim()).length
                  : selectedSendTargets.size;
                const effectiveTargets = maxTargets > 0 ? Math.min(baseCount, maxTargets) : baseCount;
                const totalMsgs = effectiveTargets * repeatCount;
                const estSec = Math.max(0, totalMsgs - 1) * sendDelay;
                return `Ước tính: ${effectiveTargets} đối tượng × ${repeatCount} lần = ${totalMsgs} tin • ~${estSec}s`;
              })()}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Button variant="success" onClick={triggerAction} loading={uploadingFiles} disabled={job.running || uploadingFiles} icon={<Send className="w-4 h-4" />}>
                {uploadingFiles ? "Đang tải tệp lên..." : selectedSendTargets.size > 0 ? `Chạy (${selectedSendTargets.size} đối tượng)` : "Chạy"}
              </Button>
              <Button variant="danger" onClick={onStopJob} disabled={!job.running} icon={<StopCircle className="w-4 h-4" />}>
                Dừng
              </Button>
            </div>
          </Card>
        </div>
      ) : (
        <Card className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {mode === "invite" ? (
              <div className="space-y-2.5">
                <div>
                  <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Nhóm đích</label>
                  <SearchableGroupSelect
                    groups={groups}
                    value={inviteTargetGrid}
                    onChange={onInviteTargetGridChange}
                    placeholder="Tìm & chọn nhóm đích..."
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--text-secondary)] block mb-1">Hoặc dán link nhóm đích (tùy chọn)</label>
                  <input
                    type="text"
                    value={inviteLink}
                    onChange={(e) => setInviteLink(e.target.value)}
                    placeholder="https://zalo.me/g/xxxxxxxx"
                    className="saas-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Lời chào kết bạn</label>
                <input
                  type="text"
                  value={friendMsg}
                  onChange={(e) => setFriendMsg(e.target.value)}
                  className="saas-input w-full px-3 py-2 text-xs"
                />
              </div>
            )}

            {mode === "invite" ? (
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Batch (UID/lần)</label>
                <NumberInput value={invBatch} onChange={setInvBatch} min={1} max={20} fallback={3} className="w-full px-3 py-2 text-xs" />
              </div>
            ) : null}

            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Delay (giây)</label>
              <NumberInput value={invDelay} onChange={setInvDelay} min={1} fallback={5} className="w-full px-3 py-2 text-xs" />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">
              Danh sách UID ({inviteIdsText.split(/\r?\n/).filter((x) => x.trim()).length} UID)
            </label>
            <textarea
              value={inviteIdsText}
              onChange={(e) => onInviteIdsTextChange(e.target.value)}
              placeholder="Chọn từ danh sách thành viên / bạn bè hoặc dán mỗi dòng 1 UID..."
              className="saas-input w-full p-3 text-xs min-h-[120px] font-mono"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <div className="flex items-center gap-2">
              <Button variant="success" onClick={triggerAction} disabled={job.running} icon={<UserPlus className="w-4 h-4" />}>
                {mode === "invite" ? "Bắt đầu mời vào nhóm" : "Bắt đầu gửi kết bạn"}
              </Button>
              <Button variant="danger" onClick={onStopJob} disabled={!job.running} icon={<StopCircle className="w-4 h-4" />}>
                Dừng
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Live Job Progress & Logs */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text-primary)]">Tiến độ thực thi</span>
          <span className="text-[var(--text-secondary)] font-mono">
            {job.done || 0}/{job.total || 0} ({pct}%) • Thành công: {job.sent || 0} • Lỗi: {job.errors || 0}
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-[var(--card-elevated)] overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
        <div className="bg-slate-950 text-slate-300 border border-[var(--border)] rounded-xl p-3 font-mono text-[11.5px] h-44 overflow-y-auto whitespace-pre-wrap">
          {job.logs?.length ? job.logs.join("\n") : "Chưa có nhật ký chạy."}
        </div>
      </Card>

      {/* Confirmation Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Xác nhận thực thi tác vụ"
        description="Hành động này sẽ gửi yêu cầu trực tiếp qua tài khoản Zalo đang kết nối."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
              Hủy
            </Button>
            <Button variant="primary" size="sm" onClick={handleConfirmExecute}>
              Xác nhận chạy
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Xác nhận bắt đầu thực thi tác vụ gửi tin/yêu cầu qua tài khoản Zalo đang kết nối?
        </p>
      </Modal>
    </div>
  );
}
