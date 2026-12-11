"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function NumberInput({
  value,
  onChange,
  min = 0,
  max,
  fallback,
  className,
}: {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  fallback?: number;
  className?: string;
}) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    setText(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "") {
      const def = fallback !== undefined ? fallback : min;
      setText(String(def));
      onChange(def);
      return;
    }
    let num = Number(trimmed);
    if (Number.isNaN(num)) num = fallback !== undefined ? fallback : min;
    if (num < min) num = min;
    if (max !== undefined && num > max) num = max;
    setText(String(num));
    onChange(num);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        const cleaned = e.target.value.replace(/[^\d]/g, "");
        setText(cleaned);
        if (cleaned !== "") {
          let num = Number(cleaned);
          if (max !== undefined && num > max) num = max;
          onChange(num);
        }
      }}
      onBlur={() => commit(text)}
      className={cn("saas-input", className)}
    />
  );
}
