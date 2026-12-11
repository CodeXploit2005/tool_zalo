"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function Avatar({
  src,
  name,
  size = "md",
  className,
}: {
  src?: string;
  name?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const initial = (String(name || "?").trim()[0] || "?").toUpperCase();
  const sizeClass = {
    sm: "w-7 h-7 text-xs",
    md: "w-9 h-9 text-xs",
    lg: "w-11 h-11 text-sm",
  }[size];

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name || "Avatar"}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn(
          "rounded-full object-cover shrink-0 border border-[var(--border-strong)] bg-[var(--card-elevated)]",
          sizeClass,
          className
        )}
      />
    );
  }

  return (
    <span
      className={cn(
        "rounded-full shrink-0 inline-flex items-center justify-center font-semibold bg-gradient-to-br from-blue-600 to-indigo-600 text-white border border-blue-400/30",
        sizeClass,
        className
      )}
    >
      {initial}
    </span>
  );
}
