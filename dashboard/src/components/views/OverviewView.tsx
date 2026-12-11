"use client";

import React from "react";
import { Users, UserCheck, ShieldCheck, Radio, ArrowRight, Lock, Unlock, Crown } from "lucide-react";
import { ActivityEntry, NavSection, RealtimeStatus, ZaloFriend, ZaloGroup, ZaloMember } from "@/types/zalo";
import { Card, KpiCard } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";

export function OverviewView({
  groups,
  friends,
  members,
  realtime,
  activities,
  onNavigate,
  onScanGroup,
}: {
  groups: ZaloGroup[];
  friends: ZaloFriend[];
  members: ZaloMember[];
  realtime: RealtimeStatus;
  activities: ActivityEntry[];
  onNavigate: (sec: NavSection) => void;
  onScanGroup: (grid: string) => void;
}) {
  const adminGroups = groups.filter((g) => g.isAdmin).length;
  const hiddenGroups = groups.filter((g) => g.isHidden).length;
  const publicGroups = groups.length - hiddenGroups;
  const topGroups = [...groups].sort((a, b) => b.total - a.total).slice(0, 5);

  return (
    <div className="space-y-6 animate-page">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Tổng số nhóm"
          value={groups.length}
          subtext={`${adminGroups} nhóm Admin • ${hiddenGroups} nhóm ẩn mem`}
          icon={<Users className="w-5 h-5" />}
          accent="blue"
          onClick={() => onNavigate("groups")}
        />
        <KpiCard
          label="Tổng số bạn bè"
          value={friends.length}
          subtext="Danh sách bạn bè tài khoản"
          icon={<UserCheck className="w-5 h-5" />}
          accent="purple"
          onClick={() => onNavigate("friends")}
        />
        <KpiCard
          label="Thành viên được quản lý"
          value={members.length}
          subtext="Đã quét & lọc trùng trong phiên"
          icon={<ShieldCheck className="w-5 h-5" />}
          accent="emerald"
          onClick={() => onNavigate("members")}
        />
        <KpiCard
          label="Hoạt động Realtime"
          value={realtime.count}
          subtext={realtime.active ? "Đang lắng nghe sự kiện nhóm" : "Đang tạm tắt"}
          icon={<Radio className="w-5 h-5" />}
          accent="amber"
          onClick={() => onNavigate("members")}
        />
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Top Groups by Real Capacity */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Nhóm quy mô lớn nhất</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Số liệu thực tế từ {groups.length} nhóm đã đồng bộ ({publicGroups} công khai, {hiddenGroups} ẩn thành viên)
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => onNavigate("groups")}>
              Xem tất cả <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>

          {topGroups.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-8 text-center">
              Chưa có dữ liệu nhóm. Hãy đăng nhập QR hoặc bấm Làm mới để đồng bộ.
            </p>
          ) : (
            <div className="space-y-3">
              {topGroups.map((g) => {
                const pct = g.max ? Math.min(100, Math.round((g.total / g.max) * 100)) : 0;
                return (
                  <div
                    key={g.grid}
                    className="flex items-center justify-between gap-4 p-3 rounded-xl bg-[var(--card-elevated)]/60 border border-[var(--border)] hover:border-[var(--border-strong)] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar src={g.avatar} name={g.name} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">{g.name}</p>
                          {g.isAdmin ? (
                            <Badge variant="success">
                              <Crown className="w-3 h-3" /> Admin
                            </Badge>
                          ) : null}
                          {g.isHidden ? (
                            <Badge variant="warning">
                              <Lock className="w-3 h-3" /> Ẩn mem
                            </Badge>
                          ) : (
                            <Badge>
                              <Unlock className="w-3 h-3" /> Công khai
                            </Badge>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 max-w-[180px] rounded-full bg-[var(--bg)] overflow-hidden">
                            <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-[11px] text-[var(--text-secondary)] font-mono">
                            {g.total}/{g.max} ({pct}%)
                          </span>
                        </div>
                      </div>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => onScanGroup(g.grid)}>
                      Quét thành viên
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Recent Activity */}
        <Card>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Hoạt động gần đây</h2>
              <p className="text-xs text-[var(--text-secondary)]">Nhật ký thao tác trong phiên</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("logs")}>
              Chi tiết
            </Button>
          </div>

          {activities.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-8 text-center">
              Chưa có hoạt động nào được ghi nhận.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {activities.slice(0, 10).map((a) => (
                <div key={a.id} className="p-2.5 rounded-xl bg-[var(--card-elevated)]/70 border border-[var(--border)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{a.title}</span>
                    <span className="text-[10.5px] text-[var(--text-secondary)] font-mono shrink-0">{a.time}</span>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">{a.detail}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
