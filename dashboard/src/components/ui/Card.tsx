import React from "react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("saas-card p-5 transition-all duration-200", className)}>{children}</div>;
}

export function KpiCard({
  label,
  value,
  subtext,
  icon,
  accent = "blue",
  onClick,
}: {
  label: string;
  value: number | string;
  subtext?: string;
  icon: React.ReactNode;
  accent?: "blue" | "purple" | "emerald" | "amber";
  onClick?: () => void;
}) {
  const accentMap = {
    blue: "from-blue-500/10 via-transparent to-transparent border-blue-500/20 text-blue-500",
    purple: "from-violet-500/10 via-transparent to-transparent border-violet-500/20 text-violet-500",
    emerald: "from-emerald-500/10 via-transparent to-transparent border-emerald-500/20 text-emerald-500",
    amber: "from-amber-500/10 via-transparent to-transparent border-amber-500/20 text-amber-500",
  };
  const iconBgMap = {
    blue: "bg-blue-500/10 text-blue-500 border-blue-500/20",
    purple: "bg-violet-500/10 text-violet-500 border-violet-500/20",
    emerald: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
    amber: "bg-amber-500/10 text-amber-500 border-amber-500/20",
  };

  return (
    <div
      onClick={onClick}
      className={cn(
        "saas-card relative overflow-hidden p-5 bg-gradient-to-br transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)]",
        accentMap[accent],
        onClick && "cursor-pointer"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--text-secondary)]">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">{value}</p>
          {subtext ? <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{subtext}</p> : null}
        </div>
        <div className={cn("w-10 h-10 rounded-xl border flex items-center justify-center shrink-0", iconBgMap[accent])}>
          {icon}
        </div>
      </div>
    </div>
  );
}
