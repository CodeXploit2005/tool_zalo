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

export function normalizeVi(str: string): string {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function filterByKeyword<T>(
  items: T[],
  query: string,
  getName: (item: T) => string,
  getId?: (item: T) => string
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const nq = normalizeVi(q);
  const scored: { item: T; score: number }[] = [];

  for (const item of items) {
    const rawName = (getName(item) || "").toLowerCase();
    const normName = normalizeVi(rawName);
    const id = getId ? (getId(item) || "").toLowerCase() : "";

    let score = 0;
    if (rawName.startsWith(q)) score = 5;
    else if (normName.startsWith(nq)) score = 4;
    else if (
      rawName.split(/\s+/).some((w) => w.startsWith(q)) ||
      normName.split(/\s+/).some((w) => w.startsWith(nq))
    ) {
      score = 3;
    } else if (rawName.includes(q) || normName.includes(nq)) {
      score = 2;
    } else if (id && id.includes(q)) {
      score = 1;
    }

    if (score > 0) scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.item);
}
