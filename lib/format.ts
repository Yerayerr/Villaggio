const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function rp(v: number | null | undefined, digits = 1): string {
  if (v == null || isNaN(v)) return "–";
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}Rp ${(a / 1e9).toFixed(digits)} bn`;
  if (a >= 1e6) return `${sign}Rp ${(a / 1e6).toFixed(0)} m`;
  if (a >= 1e3) return `${sign}Rp ${(a / 1e3).toFixed(0)} k`;
  return `${sign}Rp ${a.toFixed(0)}`;
}

export function pct(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return "–";
  return `${(v * 100).toFixed(digits)}%`;
}

export function change(cur: number, prev: number): number | null {
  if (!prev) return null;
  return cur / prev - 1;
}

export function monthLabel(iso: string, long = false): string {
  const [y, m] = iso.split("-").map(Number);
  return long ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1];
}

export function shiftMonth(iso: string, delta: number): string {
  const [y, m] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 10);
}

export function dateLabel(iso: string | null): string {
  if (!iso) return "–";
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[\s(&/-])([a-z])/g, (_, p, c) => p + c.toUpperCase())
    .replace(/\bM&s\b/, "M&S");
}
