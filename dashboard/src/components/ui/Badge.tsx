import React from "react";
import { cn } from "@/lib/utils";

type BadgeVariant = "default" | "success" | "warning" | "danger" | "info" | "vip";

const styles: Record<BadgeVariant, string> = {
  default: "bg-slate-500/10 text-[var(--text-secondary)] border-slate-500/20",
  success: "bg-emerald-500/10 text-emerald-500 border-emerald-500/25",
  warning: "bg-amber-500/10 text-amber-500 border-amber-500/25",
  danger: "bg-red-500/10 text-red-500 border-red-500/25",
  info: "bg-blue-500/10 text-blue-500 border-blue-500/25",
  vip: "bg-gradient-to-r from-amber-500 to-orange-500 text-white border-transparent shadow-sm shadow-amber-500/20",
};

export function Badge({
  variant = "default",
  className,
  children,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap",
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
