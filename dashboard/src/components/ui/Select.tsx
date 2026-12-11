"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectOption<T extends string | number = string> {
  value: T;
  label: string;
}

export function Select<T extends string | number>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (val: T) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="saas-input w-full px-3 py-2 text-xs flex items-center justify-between gap-2 text-left focus:outline-none"
      >
        <span className="truncate font-medium text-[var(--text-primary)]">{current?.label}</span>
        <ChevronDown
          className={cn(
            "w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0 transition-transform duration-150",
            open && "rotate-180"
          )}
        />
      </button>

      {open ? (
        <div className="absolute left-0 right-0 min-w-[170px] mt-1.5 saas-card border border-[var(--border-strong)] p-1 z-50 shadow-xl animate-page max-h-60 overflow-y-auto">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={cn(
                  "w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 text-left transition-colors",
                  active
                    ? "bg-blue-600 text-white font-medium"
                    : "text-[var(--text-primary)] hover:bg-[var(--card-elevated)]"
                )}
              >
                <span className="truncate">{opt.label}</span>
                {active ? <Check className="w-3.5 h-3.5 shrink-0" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
