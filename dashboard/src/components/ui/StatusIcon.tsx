import React from "react";
import { CheckCircle2, AlertTriangle, XCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatusIcon({ status, className }: {
  status: "success" | "warning" | "error" | "info";
  className?: string;
}) {
  const Icon = { success: CheckCircle2, warning: AlertTriangle, error: XCircle, info: Info }[status];
  const color = { success: "text-emerald-500", warning: "text-amber-500", error: "text-red-500", info: "text-blue-500" }[status];
  return <Icon aria-hidden="true" className={cn("w-4 h-4 shrink-0", color, className)} />;
}
