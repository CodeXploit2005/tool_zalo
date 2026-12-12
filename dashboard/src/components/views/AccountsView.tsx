"use client";

import React, { useMemo, useState } from "react";
import {
  UserCog,
  UserPlus,
  Activity,
  CheckCircle2,
  XCircle,
  LogOut,
  ArrowRightLeft,
  Search,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { ZaloAccount } from "@/types/zalo";
import { StatusIcon } from "@/components/ui/StatusIcon";
import { Card, KpiCard } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { filterByKeyword } from "@/lib/utils";

export function AccountsView({
  accounts,
  activeUid,
  connected,
  sessionReason,
  sessionError,
  checking,
  onCheckAll,
  onAddQr,
  onSwitch,
  onLogout,
}: {
  accounts: ZaloAccount[];
  activeUid?: string;
  connected: boolean;
  sessionReason?: string;
  sessionError?: string;
  checking: boolean;
  onCheckAll: () => void;
  onAddQr: () => void;
  onSwitch: (uid: string) => void;
  onLogout: (uid: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [confirmLogoutUid, setConfirmLogoutUid] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return filterByKeyword(
      accounts,
      search,
      (a) => a.name || "",
      (a) => `${a.uid} ${a.phone || ""}`
    );
  }, [accounts, search]);

  const liveCount = accounts.filter((account) => account.uid === activeUid ? connected : account.live === true).length;
  const needsLogin = (reason?: string) => ["session_restore_failed", "not_logged_in", "wrong_account"].includes(reason || "");
  const expiredCount = accounts.filter((account) => account.uid === activeUid
    ? !connected && needsLogin(sessionReason)
    : account.live === false && needsLogin(account.checkReason)).length;

  const formatDate = (iso: string) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("vi-VN");
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-5 animate-page">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label="Tài khoản đã lưu"
          value={accounts.length}
          subtext="Lưu trữ an toàn trong sessions/"
          icon={<UserCog className="w-5 h-5" />}
          accent="blue"
        />
        <KpiCard
          label="Đang hoạt động"
          value={liveCount}
          subtext="Bấm Check Live để kiểm tra toàn bộ"
          icon={<CheckCircle2 className="w-5 h-5" />}
          accent="emerald"
        />
        <KpiCard
          label="Hết hạn / Cần quét lại"
          value={expiredCount}
          subtext={expiredCount > 0 ? "Cần đăng nhập QR lại" : "Chưa phát hiện phiên hết hạn"}
          icon={<XCircle className="w-5 h-5" />}
          accent="amber"
        />
      </div>

      {/* Main Accounts Table */}
      <Card className="p-0 overflow-hidden">
        <div className="p-5 border-b border-[var(--border)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Danh sách tài khoản Zalo</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Quản lý nhiều tài khoản, kiểm tra trạng thái phiên và chuyển đổi nhanh
              </p>
            </div>
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <Button
                variant="secondary"
                size="sm"
                onClick={onCheckAll}
                loading={checking}
                disabled={accounts.length === 0}
                icon={<Activity className="w-3.5 h-3.5" />}
                className="w-full sm:w-auto justify-center"
              >
                Check Live tất cả
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={onAddQr}
                icon={<UserPlus className="w-3.5 h-3.5" />}
                className="w-full sm:w-auto justify-center"
              >
                Thêm tài khoản QR
              </Button>
            </div>
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên, UID hoặc SĐT..."
              className="saas-input w-full pl-9 pr-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--card-elevated)]/60 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="py-3 px-4">Tài khoản</th>
                <th className="py-3 px-3">Số điện thoại</th>
                <th className="py-3 px-3">Lưu phiên lúc</th>
                <th className="py-3 px-3">Trạng thái</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      icon={<UserCog className="w-6 h-6" />}
                      title="Chưa có tài khoản nào"
                      description="Bấm 'Thêm tài khoản QR' để quét mã và bắt đầu quản lý."
                      action={
                        <Button size="sm" onClick={onAddQr} icon={<UserPlus className="w-3.5 h-3.5" />}>
                          Thêm tài khoản QR
                        </Button>
                      }
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((acc) => {
                  const isActive = activeUid === acc.uid;
                  const isConnected = isActive ? connected : acc.live === true;
                  const needsQr = isActive ? !connected && needsLogin(sessionReason) : acc.live === false && needsLogin(acc.checkReason);
                  const connectionError = isActive ? sessionError : acc.checkError;
                  return (
                    <tr
                      key={acc.uid}
                      className={`transition-colors hover:bg-[var(--card-elevated)]/50 ${
                        isActive ? "bg-blue-600/5" : ""
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative">
                            <Avatar src={acc.avatar} name={acc.name} size="md" />
                            {isActive ? (
                              <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[var(--card)] ${isConnected ? "bg-emerald-500" : needsQr ? "bg-red-500" : "bg-amber-500"}`} />
                            ) : null}
                          </div>
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">{acc.name}</p>
                            <p className="text-[11px] text-[var(--text-secondary)] font-mono select-all">{acc.uid}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-[var(--text-secondary)]">{acc.phone || "—"}</td>
                      <td className="py-3.5 px-3 text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 opacity-60" />
                          {formatDate(acc.savedAt)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isActive ? (
                            <Badge variant="info">
                              <ShieldCheck className="w-3 h-3" /> Đã chọn
                            </Badge>
                          ) : null}
                          {isConnected ? (
                            <Badge variant="success"><StatusIcon status="success" className="w-3 h-3" /> Live</Badge>
                          ) : needsQr ? (
                            <span title={connectionError}><Badge variant="danger">Cần đăng nhập lại</Badge></span>
                          ) : isActive || acc.live === false ? (
                            <span title={connectionError}><Badge variant="warning">Chưa kết nối</Badge></span>
                          ) : (
                            <Badge>Chưa kiểm tra</Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {!isActive || !connected ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => onSwitch(acc.uid)}
                              icon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                            >
                              {isActive ? "Thử kết nối lại" : "Dùng nick này"}
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmLogoutUid(acc.uid)}
                            title="Đăng xuất & xóa phiên tài khoản này"
                            className="text-red-500 hover:bg-red-500/10 hover:text-red-500"
                            icon={<LogOut className="w-3.5 h-3.5" />}
                          >
                            Đăng xuất
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={Boolean(confirmLogoutUid)}
        onClose={() => setConfirmLogoutUid(null)}
        title="Xác nhận đăng xuất tài khoản"
        description="Phiên đăng nhập (session) của tài khoản này sẽ bị xóa khỏi máy."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmLogoutUid(null)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (confirmLogoutUid) onLogout(confirmLogoutUid);
                setConfirmLogoutUid(null);
              }}
            >
              Đăng xuất
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Bạn có chắc chắn muốn đăng xuất tài khoản UID{" "}
          <span className="font-mono font-semibold text-[var(--text-primary)]">{confirmLogoutUid}</span> không?
        </p>
      </Modal>
    </div>
  );
}
