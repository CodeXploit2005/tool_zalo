import React from "react";

export function Tooltip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="relative group/tip inline-flex">
      {children}
      <span className="pointer-events-none opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 absolute left-full ml-2.5 top-1/2 -translate-y-1/2 z-50 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-900 text-slate-100 border border-slate-700 whitespace-nowrap shadow-lg">
        {label}
      </span>
    </div>
  );
}
