"use client";

import React from "react";
import { Shield, Sun, Moon, Sliders, RotateCcw, Layers } from "lucide-react";
import { MeResponse, SystemSettings } from "@/types/zalo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { NumberInput } from "@/components/ui/NumberInput";

export function SettingsView({
  theme,
  onToggleTheme,
  settings,
  onUpdateSettings,
  onResetSettings,
  me,
}: {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  settings: SystemSettings;
  onUpdateSettings: (patch: Partial<SystemSettings>) => void;
  onResetSettings: () => void;
  me: MeResponse | null;
}) {
  return (
    <div className="space-y-5 animate-page max-w-3xl">
      <Card className="space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border)]">
          {theme === "dark" ? <Moon className="w-4 h-4 text-blue-500" /> : <Sun className="w-4 h-4 text-amber-500" />}
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Giao diện & Hiển thị</h3>
            <p className="text-xs text-[var(--text-secondary)]">Tùy chỉnh chủ đề sáng/tối và bảo vệ quyền riêng tư</p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">Chế độ giao diện</p>
            <p className="text-xs text-[var(--text-secondary)]">Đang sử dụng: {theme === "dark" ? "Dark Mode (#080C14)" : "Light Mode"}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={onToggleTheme}>
            Chuyển sang {theme === "dark" ? "Light Mode" : "Dark Mode"}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--border)]">
          <div className="flex items-start gap-2.5">
            <Shield className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">Che một phần UID và số điện thoại</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Bảo vệ thông tin cá nhân trên header và bảng dữ liệu khi chia sẻ màn hình
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.maskSensitive}
            onChange={(e) => onUpdateSettings({ maskSensitive: e.target.checked })}
            className="w-4 h-4 rounded accent-blue-600 cursor-pointer shrink-0"
          />
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--border)]">
          <div className="flex items-start gap-2.5 min-w-0">
            <Layers className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">Gộp chung dữ liệu tất cả tài khoản</p>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${settings.mergeAllAccounts ? "bg-blue-600/15 text-blue-500" : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"}`}>
                  {settings.mergeAllAccounts ? "Đang bật" : "Mặc định tắt"}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Khi bật, nếu tool có nhiều tài khoản đã đăng nhập sẽ tự động gộp chung danh sách nhóm và bạn bè của tất cả tài khoản lại để quản lý và quét cùng lúc
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.mergeAllAccounts}
            aria-label="Gộp chung dữ liệu tất cả tài khoản"
            onClick={() => onUpdateSettings({ mergeAllAccounts: !settings.mergeAllAccounts })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
              settings.mergeAllAccounts
                ? "bg-blue-600 border-blue-600"
                : "bg-[var(--bg-subtle)] border-[var(--border-strong)]"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                settings.mergeAllAccounts ? "translate-x-5" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-blue-500" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Tham số vận hành & giới hạn an toàn</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Tự động đồng bộ và áp dụng cho toàn bộ chức năng Gửi tin, Mời nhóm, Kết bạn và Tham gia nhóm
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={onResetSettings} icon={<RotateCcw className="w-3.5 h-3.5" />}>
            Khôi phục mặc định
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Batch mời mặc định (mốc: 3)</label>
            <NumberInput
              value={settings.defaultInviteBatch}
              onChange={(v) => onUpdateSettings({ defaultInviteBatch: v })}
              min={1}
              max={20}
              fallback={3}
              className="w-full px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Delay mời / kết bạn (mốc: 5s)</label>
            <NumberInput
              value={settings.defaultInviteDelay}
              onChange={(v) => onUpdateSettings({ defaultInviteDelay: v })}
              min={1}
              fallback={5}
              className="w-full px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Delay gửi tin (mốc: 8s)</label>
            <NumberInput
              value={settings.defaultSendDelay}
              onChange={(v) => onUpdateSettings({ defaultSendDelay: v })}
              min={1}
              fallback={8}
              className="w-full px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Delay tham gia nhóm (mốc: 5s)</label>
            <NumberInput
              value={settings.defaultJoinDelay}
              onChange={(v) => onUpdateSettings({ defaultJoinDelay: v })}
              min={1}
              fallback={5}
              className="w-full px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Số lần gửi lặp / đối tượng (mốc: 1)</label>
            <NumberInput
              value={settings.defaultRepeatCount}
              onChange={(v) => onUpdateSettings({ defaultRepeatCount: v })}
              min={1}
              max={200}
              fallback={1}
              className="w-full px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Giới hạn đối tượng (0 = không giới hạn)</label>
            <NumberInput
              value={settings.defaultMaxTargets}
              onChange={(v) => onUpdateSettings({ defaultMaxTargets: v })}
              min={0}
              fallback={0}
              className="w-full px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--border)] text-xs text-[var(--text-secondary)]">
          Phiên đăng nhập lưu lúc: <span className="font-mono text-[var(--text-primary)]">{me?.savedAt || "—"}</span>
        </div>
      </Card>
    </div>
  );
}
