"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Lock, X } from "lucide-react";
import { ZaloGroup } from "@/types/zalo";
import { Avatar } from "./Avatar";
import { cn } from "@/lib/utils";

export function SearchableGroupSelect({
  groups,
  value,
  onChange,
  placeholder = "Chọn hoặc gõ tên nhóm để tìm...",
  className,
}: {
  groups: ZaloGroup[];
  value: string;
  onChange: (grid: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(() => groups.find((g) => g.grid === value) || null, [groups, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => (g.name || "").toLowerCase().includes(q) || g.grid.includes(q));
  }, [groups, query]);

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
        className="saas-input w-full px-3 py-2 text-xs flex items-center justify-between gap-2 text-left"
      >
        {selected ? (
          <span className="flex items-center gap-2 min-w-0 flex-1">
            <Avatar src={selected.avatar} name={selected.name} size="sm" className="w-5 h-5 text-[10px]" />
            <span className="truncate font-medium text-[var(--text-primary)]">{selected.name}</span>
            <span className="text-[11px] text-[var(--text-secondary)] shrink-0">
              ({selected.total}/{selected.max})
            </span>
          </span>
        ) : (
          <span className="text-[var(--text-secondary)] truncate">{placeholder}</span>
        )}
        <ChevronDown className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
      </button>

      {open ? (
        <div className="absolute left-0 right-0 mt-1.5 saas-card border border-[var(--border-strong)] z-50 overflow-hidden shadow-xl animate-page">
          <div className="p-2 border-b border-[var(--border)] flex items-center gap-2 bg-[var(--card-elevated)]">
            <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Gõ tên nhóm hoặc ID để lọc nhanh..."
              className="bg-transparent text-xs text-[var(--text-primary)] w-full focus:outline-none"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border)]">
            {filtered.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] p-4 text-center">Không tìm thấy nhóm nào.</p>
            ) : (
              filtered.map((g) => (
                <button
                  key={g.grid}
                  type="button"
                  onClick={() => {
                    onChange(g.grid);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[var(--card-elevated)] transition-colors text-xs",
                    g.grid === value && "bg-blue-600/10"
                  )}
                >
                  <Avatar src={g.avatar} name={g.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[var(--text-primary)] truncate">{g.name}</p>
                    <p className="text-[10.5px] text-[var(--text-secondary)] font-mono">
                      {g.total}/{g.max} mem • {g.grid}
                    </p>
                  </div>
                  {g.isHidden ? <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" /> : null}
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
