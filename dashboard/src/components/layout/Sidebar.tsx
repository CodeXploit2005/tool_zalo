"use client";

import React, { useEffect, useState } from "react";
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
  X,
  Sun,
  Moon,
} from "lucide-react";
import { NavSection } from "@/types/zalo";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/Badge";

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
    <div className="sidebar-content flex flex-col h-full min-w-0" data-collapsed={collapsed}>
      {/* Brand */}
      <div className="relative h-16 border-b border-[var(--border)] shrink-0 overflow-hidden">
        <div className="sidebar-brand absolute left-3 right-[50px] top-0 h-full flex items-center gap-2 overflow-hidden" aria-hidden={collapsed}>
          <img
            src="/logo.jpg"
            alt=""
            className="w-8 h-8 rounded-xl object-cover shrink-0 shadow-sm border border-[var(--border-strong)]"
          />
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="font-bold text-sm tracking-tight text-[var(--text-primary)]">
              Zalo Tool
            </span>
            <Badge variant="vip">VIP PRO</Badge>
          </div>
        </div>

        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="absolute right-[18px] top-4 w-8 h-8 flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-elevated)] transition-colors"
            aria-label="Đóng menu"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="absolute right-[18px] top-4 w-8 h-8 flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-elevated)] transition-colors"
            title={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            aria-expanded={!collapsed}
          >
            <PanelLeftClose className={cn("sidebar-toggle-icon w-4 h-4", collapsed && "rotate-180")} />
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

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                if (onCloseMobile) onCloseMobile();
              }}
              className={cn(
                "w-full h-10 flex items-center overflow-hidden rounded-xl text-[13px] font-medium transition-colors duration-150",
                isActive
                  ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-elevated)]"
              )}
              title={collapsed ? item.label : undefined}
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
            >
              <span className="w-12 h-full shrink-0 flex items-center justify-center" aria-hidden="true">{item.icon}</span>
              <span className="sidebar-label flex items-center gap-2 min-w-0 flex-1 pr-3" aria-hidden={collapsed}>
                <span className="truncate flex-1 text-left">{item.label}</span>
                {badgeCount !== null ? (
                  <span
                    className={cn(
                      "text-[11px] px-1.5 py-0.5 rounded-md font-semibold shrink-0",
                      isActive ? "bg-white/20 text-white" : "bg-[var(--card-elevated)] text-[var(--text-secondary)]"
                    )}
                  >
                    {badgeCount}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Footer: Light / Dark Mode Switch */}
      <div className="p-2.5 border-t border-[var(--border)] shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Chuyển sang Chế độ Sáng" : "Chuyển sang Chế độ Tối"}
          aria-label={theme === "dark" ? "Chuyển sang Chế độ Sáng" : "Chuyển sang Chế độ Tối"}
          className="w-full h-10 flex items-center overflow-hidden rounded-xl text-[13px] font-medium bg-[var(--card-elevated)] hover:bg-[var(--border-strong)] text-[var(--text-primary)] border border-[var(--border)] transition-colors"
        >
          <span className="w-12 h-full shrink-0 flex items-center justify-center" aria-hidden="true">
            {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-600" />}
          </span>
          <span className="sidebar-label min-w-0 flex-1 pr-3 text-left truncate" aria-hidden={collapsed}>
            {theme === "dark" ? "Chế độ Sáng" : "Chế độ Tối"}
          </span>
        </button>
      </div>
    </div>
  );
}

export function Sidebar({
  active,
  onSelect,
  mobileOpen,
  onCloseMobile,
  theme,
  onToggleTheme,
  counts,
}: {
  active: NavSection;
  onSelect: (id: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  counts: { accounts: number; groups: number; friends: number; members: number };
}) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const compactViewport = window.matchMedia("(max-width: 1023px)");
    const updateCompactViewport = () => setCollapsed(compactViewport.matches);
    updateCompactViewport();
    compactViewport.addEventListener("change", updateCompactViewport);
    return () => compactViewport.removeEventListener("change", updateCompactViewport);
  }, []);

  const toggleCollapsed = () => setCollapsed(previous => !previous);

  return (
    <>
      {/* Desktop / Tablet Sidebar */}
      <aside
        className="sidebar-desktop hidden md:flex sticky top-0 h-screen shrink-0 border-r border-[var(--border)] bg-[var(--card)] flex-col select-none z-30"
        data-collapsed={collapsed}
      >
        <SidebarContent
          active={active}
          onSelect={onSelect}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
          theme={theme}
          onToggleTheme={onToggleTheme}
          counts={counts}
        />
      </aside>

      {/* Mobile Drawer (Always mounted for smooth open & close slide transitions) */}
      <div
        className={cn(
          "fixed inset-0 z-50 md:hidden flex transition-[visibility] duration-300 motion-reduce:transition-none",
          mobileOpen ? "pointer-events-auto visible" : "pointer-events-none invisible"
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          onClick={onCloseMobile}
          className={cn(
            "fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ease-out motion-reduce:transition-none",
            mobileOpen ? "opacity-100" : "opacity-0"
          )}
        />
        <aside
          className={cn(
            "relative w-[272px] max-w-[82vw] h-full bg-[var(--card)] border-r border-[var(--border-strong)] z-10 shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform motion-reduce:transition-none",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <SidebarContent
            active={active}
            onSelect={onSelect}
            collapsed={false}
            onToggleCollapse={toggleCollapsed}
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
