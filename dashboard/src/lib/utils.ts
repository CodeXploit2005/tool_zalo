export function maskString(val: string | undefined, keepStart = 4, keepEnd = 3): string {
  if (!val) return "••••";
  const s = String(val);
  if (s.length <= keepStart + keepEnd) return s;
  return `${s.slice(0, keepStart)}••••${s.slice(-keepEnd)}`;
}

export function downloadCsv(filename: string, header: string[], rows: (string | number | boolean)[][]) {
  const escCsv = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "\uFEFF" + [header.join(","), ...rows.map((r) => r.map(escCsv).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = filename;
  a.click();
}

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}
