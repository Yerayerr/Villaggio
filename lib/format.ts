import type { Lang } from "./i18n";

const MONTHS: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  id: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"],
};
const UNITS: Record<Lang, { bn: string; m: string; k: string }> = {
  en: { bn: "billion", m: "million", k: "thousand" },
  id: { bn: "miliar", m: "juta", k: "ribu" },
};

const num = (v: number, digits: number, lang: Lang) =>
  v.toLocaleString(lang === "id" ? "id-ID" : "en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Short Rupiah amount, e.g. "Rp 18.6 billion" / "Rp 18,6 miliar". */
export function rp(v: number | null | undefined, lang: Lang = "en", digits = 1): string {
  if (v == null || isNaN(v)) return "–";
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  const u = UNITS[lang];
  if (a >= 1e9) return `${sign}Rp ${num(a / 1e9, digits, lang)} ${u.bn}`;
  if (a >= 1e6) return `${sign}Rp ${num(a / 1e6, a >= 1e8 ? 0 : a % 1e6 ? 1 : 0, lang)} ${u.m}`;
  return `${sign}Rp ${num(a, 0, lang)}`;
}

/** Full Rupiah amount, e.g. "Rp 18,612,345,678" / "Rp 18.612.345.678". */
export function rpFull(v: number | null | undefined, lang: Lang = "en"): string {
  if (v == null || isNaN(v)) return "–";
  return `${v < 0 ? "-" : ""}Rp ${num(Math.abs(v), 0, lang)}`;
}

export function pct(v: number | null | undefined, digits = 1, lang: Lang = "en"): string {
  if (v == null || !isFinite(v)) return "–";
  return `${num(v * 100, digits, lang)}%`;
}

export function change(cur: number, prev: number): number | null {
  if (!prev) return null;
  return cur / prev - 1;
}

export function monthLabel(iso: string, long = false, lang: Lang = "en"): string {
  const [y, m] = iso.split("-").map(Number);
  return long ? `${MONTHS[lang][m - 1]} ${y}` : MONTHS[lang][m - 1];
}

export function monthShort(iso: string, lang: Lang = "en"): string {
  return MONTHS[lang][Number(iso.slice(5, 7)) - 1];
}

export function shiftMonth(iso: string, delta: number): string {
  const [y, m] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 10);
}

export function dateLabel(iso: string | null, lang: Lang = "en"): string {
  if (!iso) return "–";
  const [y, m, d] = iso.split("-").map(Number);
  return lang === "id" ? `${d} ${MONTHS.id[m - 1]} ${y}` : `${MONTHS.en[m - 1]} ${d}, ${y}`;
}

export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[\s(&/-])([a-z])/g, (_, p, c) => p + c.toUpperCase())
    .replace(/\bM&s\b/, "M&S")
    .replace(/\bAtm\b/, "ATM")
    .replace(/\bBca\b/, "BCA")
    .replace(/\b(Pt|Cv|Bpi|Mm)\b\.?/g, (w) => w.toUpperCase());
}

/** Retail group as shown: the big groups keep their own spelling, others are title-cased. */
export function groupLabel(g: string | null | undefined): string {
  if (!g) return "";
  return g === g.toUpperCase() && g.length > 3 ? titleCase(g) : g;
}
