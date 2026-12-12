"use client";

import React, { useEffect, useRef, useState } from "react";
import { RefreshCw, QrCode, Sun, Moon, Bell, ChevronRight, LogOut, ChevronDown, Check, UserPlus, Menu } from "lucide-react";
import { ActivityEntry, MeResponse, NavSection, ZaloAccount } from "@/types/zalo";
import { NAV_ITEMS } from "./Sidebar";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { maskString } from "@/lib/utils";

export function Header({
  section,
  me,
  accounts,
  loadingMe,
  maskSensitive,
  theme,
  onToggleTheme,
  onRefresh,
  onOpenQr,
  onSwitchAccount,
  onLogout,
  onOpenMobileMenu,
  notifications,
}: {
  section: NavSection;
  me: MeResponse | null;
  accounts: ZaloAccount[];
  loadingMe: boolean;
  maskSensitive: boolean;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onRefresh: () => void;
  onOpenQr: () => void;
  onSwitchAccount: (uid: string) => void;
  onLogout: (uid?: string) => void;
  onOpenMobileMenu: () => void;
  notifications: ActivityEntry[];
}) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [accOpen, setAccOpen] = useState(false);
  const accountMenu = useRef<HTMLDivElement>(null);
  const currentNav = NAV_ITEMS.find((n) => n.id === section);
  const selectedAccount = accounts.find((account) => account.uid === me?.uid);
  const accountName = me?.name || selectedAccount?.name;
  const checkingConnection = loadingMe && !me?.loggedIn;
  const needsLogin = ["session_restore_failed", "not_logged_in", "wrong_account"].includes(me?.reason || "");
  const connectionLabel = checkingConnection
    ? "Đang kiểm tra kết nối…"
    : me?.loggedIn
    ? "Đã kết nối"
    : needsLogin
    ? "Cần đăng nhập lại"
    : me?.uid || me?.error
    ? "Kết nối gián đoạn"
    : "Chưa đăng nhập";

  useEffect(() => {
    if (!accOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!accountMenu.current?.contains(event.target as Node)) setAccOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [accOpen]);

  const uidDisplay = me?.uid ? (maskSensitive ? maskString(me.uid, 4, 3) : me.uid) : "—";
  const phoneDisplay = me?.phone ? (maskSensitive ? maskString(me.phone, 3, 3) : me.phone) : "—";

  return (
    <header className="h-16 px-3 sm:px-6 border-b border-[var(--border)] bg-[var(--card)]/80 backdrop-blur-md flex items-center justify-between gap-2 sm:gap-3 sticky top-0 z-20">
      {/* Left: Mobile Menu + Title & Breadcrumb */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="md:hidden p-2 -ml-1 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-elevated)] transition-colors shrink-0"
          aria-label="Mở menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <span>Zalo Tool</span>
            <ChevronRight className="w-3 h-3" />
            <span className="text-[var(--text-primary)] font-medium truncate">{currentNav?.label}</span>
          </div>
          <h1 className="text-sm sm:text-lg font-semibold text-[var(--text-primary)] truncate leading-tight">
            {currentNav?.label}
          </h1>
        </div>
      </div>

      {/* Right: Multi-Account Switcher + Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="relative" ref={accountMenu}>
          <button
            type="button"
            onClick={() => setAccOpen((v) => !v)}
            className="flex items-center gap-2.5 px-2.5 py-1 rounded-xl bg-[var(--card-elevated)] border border-[var(--border)] hover:border-[var(--border-strong)] transition-colors text-left"
            title="Chuyển đổi hoặc quản lý nhiều tài khoản"
            aria-expanded={accOpen}
            aria-controls="account-menu"
          >
            <div className="relative">
              <Avatar src={me?.avatar || selectedAccount?.avatar} name={accountName || "Z"} size="sm" />
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[var(--card)] ${
                  me?.loggedIn ? "bg-emerald-500" : checkingConnection ? "bg-slate-400" : needsLogin ? "bg-red-500" : "bg-amber-500"
                }`}
                title={connectionLabel}
              />
            </div>
            <div className="hidden md:block leading-tight pr-1">
              <p className="text-xs font-semibold text-[var(--text-primary)] max-w-[140px] truncate">
                {accountName || connectionLabel}
              </p>
              <p className="text-[10.5px] text-[var(--text-secondary)] font-mono">
                {me?.loggedIn ? `${uidDisplay} • ${phoneDisplay}` : (me?.uid || checkingConnection) ? connectionLabel : `${accounts.length} tài khoản đã lưu`}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
          </button>

          {accOpen ? (
            <div id="account-menu" className="fixed left-3 right-3 top-[68px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 saas-card border border-[var(--border-strong)] p-3 z-50 animate-page shadow-xl">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)]">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Tài khoản Zalo ({accounts.length})
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setAccOpen(false);
                    onOpenQr();
                  }}
                  icon={<UserPlus className="w-3.5 h-3.5" />}
                >
                  Thêm QR
                </Button>
              </div>

              {me && !me.loggedIn && (me.uid || me.error) ? (
                <div className="mb-2 rounded-lg bg-amber-500/10 p-2.5 text-xs" role="status">
                  <p className="font-medium text-amber-600 dark:text-amber-400">{connectionLabel}</p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {me.error || "Tài khoản vẫn được lưu. Thử kết nối lại để kiểm tra phiên Zalo."}
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-2"
                    loading={loadingMe}
                    onClick={needsLogin ? () => { setAccOpen(false); onOpenQr(); } : onRefresh}
                    icon={needsLogin ? <QrCode className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  >
                    {needsLogin ? "Đăng nhập lại QR" : "Thử kết nối lại"}
                  </Button>
                </div>
              ) : null}

              {accounts.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] py-4 text-center">
                  Chưa có tài khoản nào. Bấm Đăng nhập QR để thêm.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {accounts.map((acc) => {
                    const isActive = me?.uid === acc.uid;
                    return (
                      <div
                        key={acc.uid}
                        className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition-colors ${
                          isActive
                            ? "bg-blue-600/10 border-blue-500/30"
                            : "bg-[var(--card-elevated)]/60 border-transparent hover:border-[var(--border)]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setAccOpen(false);
                            if (!isActive) onSwitchAccount(acc.uid);
                            else if (!me?.loggedIn) onRefresh();
                          }}
                          disabled={isActive && loadingMe}
                          title={isActive && !me?.loggedIn ? "Thử kết nối lại tài khoản đã chọn" : undefined}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                        >
                          <Avatar src={acc.avatar} name={acc.name} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{acc.name}</p>
                            <p className="text-[10.5px] text-[var(--text-secondary)] font-mono truncate">{maskSensitive ? maskString(acc.uid, 4, 3) : acc.uid}</p>
                          </div>
                          {isActive ? (
                            <span title={me?.loggedIn ? "Đang kết nối" : "Tài khoản đã chọn"}>
                              {me?.loggedIn ? <Check className="w-3.5 h-3.5 text-blue-500 shrink-0" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                            </span>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAccOpen(false);
                            onLogout(acc.uid);
                          }}
                          title="Đăng xuất tài khoản này"
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <Button variant="secondary" size="sm" onClick={onRefresh} loading={loadingMe} className="hidden sm:inline-flex" icon={<RefreshCw className="w-3.5 h-3.5" />}>
          <span>Làm mới</span>
        </Button>

        <Button variant="primary" size="sm" onClick={onOpenQr} icon={<QrCode className="w-3.5 h-3.5" />}>
          <span className="hidden sm:inline">Đăng nhập QR</span>
        </Button>

        {me?.loggedIn ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onLogout(me.uid)}
            title="Đăng xuất tài khoản hiện tại"
            className="hidden sm:inline-flex hover:text-red-500"
            icon={<LogOut className="w-3.5 h-3.5" />}
          />
        ) : null}

        <Button
          variant="secondary"
          size="sm"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Chuyển sang Light Mode" : "Chuyển sang Dark Mode"}
          className="hidden md:inline-flex"
          icon={theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        />

        {/* Notification Center */}
        <div className="relative">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setNotifOpen((v) => !v)}
            title="Trung tâm thông báo"
            icon={<Bell className="w-3.5 h-3.5" />}
          >
            {notifications.length > 0 ? <span className="w-1.5 h-1.5 rounded-full bg-blue-500" /> : null}
          </Button>
          {notifOpen ? (
            <div className="fixed left-3 right-3 top-[68px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 saas-card border border-[var(--border-strong)] p-3 z-50 animate-page shadow-xl">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)]">
                <span className="text-xs font-semibold text-[var(--text-primary)]">Trung tâm thông báo</span>
                <span className="text-[11px] text-[var(--text-secondary)]">{notifications.length} mục</span>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] py-4 text-center">Chưa có thông báo mới.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {notifications.slice(0, 8).map((n) => (
                    <div key={n.id} className="p-2 rounded-lg bg-[var(--card-elevated)] text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)] truncate">{n.title}</span>
                        <span className="text-[10px] text-[var(--text-secondary)] shrink-0">{n.time}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">{n.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
