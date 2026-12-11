"use client";

import React from "react";
import {
  LayoutDashboard,
  UserCog,
  Users,
  UserCheck,
  ShieldCheck,
  Send,
  History,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Sun,
  Moon,
} from "lucide-react";
import { NavSection } from "@/types/zalo";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/Badge";
import { Tooltip } from "@/components/ui/Tooltip";

export const NAV_ITEMS: { id: NavSection; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Tổng quan", icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
  { id: "accounts", label: "Quản lý tài khoản", icon: <UserCog className="w-4 h-4 shrink-0" /> },
  { id: "groups", label: "Quản lý nhóm", icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: "friends", label: "Quản lý bạn bè", icon: <UserCheck className="w-4 h-4 shrink-0" /> },
  { id: "members", label: "Thành viên được cấp quyền", icon: <ShieldCheck className="w-4 h-4 shrink-0" /> },
  { id: "messaging", label: "Tin nhắn & thông báo", icon: <Send className="w-4 h-4 shrink-0" /> },
  { id: "logs", label: "Lịch sử hoạt động", icon: <History className="w-4 h-4 shrink-0" /> },
  { id: "settings", label: "Cài đặt hệ thống", icon: <Settings className="w-4 h-4 shrink-0" /> },
];

function SidebarContent({
  active,
  onSelect,
  collapsed,
  onToggleCollapse,
  onCloseMobile,
  theme,
  onToggleTheme,
  counts,
}: {
  active: NavSection;
  onSelect: (id: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCloseMobile?: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  counts: { accounts: number; groups: number; friends: number; members: number };
}) {
  return (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div
        className={cn(
          "h-16 flex items-center border-b border-[var(--border)] shrink-0",
          collapsed ? "justify-center px-2" : "justify-between px-3.5"
        )}
      >
        {!collapsed ? (
          <div className="flex items-center gap-2.5 overflow-hidden">
            <img
              src="/logo.jpg"
              alt="Zalo Tool"
              className="w-9 h-9 rounded-xl object-cover shrink-0 shadow-sm border border-[var(--border-strong)]"
            />
            <div className="flex items-center gap-2 overflow-hidden">
              <span className="font-bold text-sm tracking-tight text-[var(--text-primary)] whitespace-nowrap">
                Zalo Tool
              </span>
              <Badge variant="vip">VIP PRO</Badge>
            </div>
          </div>
        ) : null}

        {onCloseMobile ? (
          <button
            onClick={onCloseMobile}
            className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-elevated)] transition-colors"
            aria-label="Đóng menu"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            onClick={onToggleCollapse}
            className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-elevated)] transition-colors"
            title={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto overflow-x-hidden">
        {NAV_ITEMS.map((item) => {
          const isActive = active === item.id;
          const badgeCount =
            item.id === "accounts" && counts.accounts > 0
              ? counts.accounts
              : item.id === "groups" && counts.groups > 0
              ? counts.groups
              : item.id === "friends" && counts.friends > 0
              ? counts.friends
              : item.id === "members" && counts.members > 0
              ? counts.members
              : null;

          const btn = (
            <button
              key={item.id}
              onClick={() => {
                onSelect(item.id);
                if (onCloseMobile) onCloseMobile();
              }}
              className={cn(
                "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-150",
                isActive
                  ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-elevated)]",
                collapsed && "justify-center px-0"
              )}
            >
              {item.icon}
              {!collapsed ? <span className="truncate flex-1 text-left">{item.label}</span> : null}
              {!collapsed && badgeCount !== null ? (
                <span
                  className={cn(
                    "text-[11px] px-1.5 py-0.5 rounded-md font-semibold",
                    isActive ? "bg-white/20 text-white" : "bg-[var(--card-elevated)] text-[var(--text-secondary)]"
                  )}
                >
                  {badgeCount}
                </span>
              ) : null}
            </button>
          );

          return collapsed ? (
            <Tooltip key={item.id} label={item.label}>
              {btn}
            </Tooltip>
          ) : (
            btn
          );
        })}
      </nav>

      {/* Footer: Light / Dark Mode Switch */}
      <div className="p-2.5 border-t border-[var(--border)] shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Chuyển sang Chế độ Sáng" : "Chuyển sang Chế độ Tối"}
          className={cn(
            "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium bg-[var(--card-elevated)] hover:bg-[var(--border-strong)] text-[var(--text-primary)] border border-[var(--border)] transition-colors",
            collapsed && "justify-center px-0"
          )}
        >
          {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400 shrink-0" /> : <Moon className="w-4 h-4 text-blue-600 shrink-0" />}
          {!collapsed ? (
            <span className="flex-1 text-left truncate">
              {theme === "dark" ? "Chế độ Sáng" : "Chế độ Tối"}
            </span>
          ) : null}
        </button>
      </div>
    </div>
  );
}

export function Sidebar({
  active,
  onSelect,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  theme,
  onToggleTheme,
  counts,
}: {
  active: NavSection;
  onSelect: (id: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  counts: { accounts: number; groups: number; friends: number; members: number };
}) {
  return (
    <>
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={cn(
          "hidden md:flex sticky top-0 h-screen shrink-0 border-r border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-md flex-col transition-all duration-200 select-none z-30",
          collapsed ? "w-[68px]" : "w-[252px]"
        )}
      >
        <SidebarContent
          active={active}
          onSelect={onSelect}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          theme={theme}
          onToggleTheme={onToggleTheme}
          counts={counts}
        />
      </aside>

      {/* Mobile Drawer (Always mounted for smooth open & close slide transitions) */}
      <div
        className={cn(
          "fixed inset-0 z-50 md:hidden flex transition-visibility duration-300",
          mobileOpen ? "pointer-events-auto visible" : "pointer-events-none invisible"
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          onClick={onCloseMobile}
          className={cn(
            "fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ease-out",
            mobileOpen ? "opacity-100" : "opacity-0"
          )}
        />
        <aside
          className={cn(
            "relative w-[272px] max-w-[82vw] h-full bg-[var(--card)] border-r border-[var(--border-strong)] z-10 shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <SidebarContent
            active={active}
            onSelect={onSelect}
            collapsed={false}
            onToggleCollapse={onToggleCollapse}
            onCloseMobile={onCloseMobile}
            theme={theme}
            onToggleTheme={onToggleTheme}
            counts={counts}
          />
        </aside>
      </div>
    </>
  );
}
