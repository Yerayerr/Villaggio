// Tenant performance from the revenue sharing data: sales per m², peer groups, and rent burden.
import type { LeaseTerm, Tenant, TenantMonth, Unit } from "./data";
import { shiftMonth } from "./format";

export type Perf = {
  id: number;
  name: string;
  status: Tenant["status"];
  sqm: number;
  area_type: string;
  theme: string;
  class_name: string;
  lease_end: string | null;
  months: number; // months with sales in the period
  sales: number;
  owed: number;
  booked: number;
  avg: number; // sales per trading month
  psm: number; // sales per m² per trading month
  yoy: number | null; // sales vs the same months a year earlier (months traded in both)
};

export type Ranked = Perf & { group: string; peers: number; median: number; index: number; rank: number };

export const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Months from `from` to `to` (first of month, inclusive). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

/**
 * Sales performance per tenant over the chosen months. `rows` must cover the period and the same months a year earlier.
 * Only tenants with sales in the period and a known size are kept.
 */
export function tenantPerf(tenants: Tenant[], rows: TenantMonth[], months: string[]): Perf[] {
  const set = new Set(months);
  const ly = new Set(months.map((m) => shiftMonth(m, -12)));
  const byId = new Map(tenants.map((t) => [t.id, t]));
  const acc = new Map<number, { months: Set<string>; sales: number; owed: number; booked: number; cur: Map<string, number>; prev: Map<string, number> }>();
  for (const r of rows) {
    const s = r.sales ?? 0;
    if (s <= 0) continue;
    const a = acc.get(r.tenant_id) ?? { months: new Set(), sales: 0, owed: 0, booked: 0, cur: new Map(), prev: new Map() };
    if (set.has(r.month)) {
      a.months.add(r.month);
      a.sales += s;
      a.owed += r.owed ?? 0;
      a.booked += r.booked ?? 0;
      a.cur.set(r.month, s);
    } else if (ly.has(r.month)) a.prev.set(shiftMonth(r.month, 12), s);
    acc.set(r.tenant_id, a);
  }
  const out: Perf[] = [];
  for (const [id, a] of acc) {
    const t = byId.get(id);
    if (!t || !a.months.size) continue;
    const sqm = Number(t.sqm ?? 0);
    if (!sqm) continue;
    const both = [...a.cur.keys()].filter((m) => a.prev.has(m));
    const cur = both.reduce((s, m) => s + a.cur.get(m)!, 0), prev = both.reduce((s, m) => s + a.prev.get(m)!, 0);
    out.push({
      id, name: t.name, status: t.status, sqm,
      area_type: t.area_type ?? "OTHER", theme: t.theme ?? "OTHER", class_name: t.class_name ?? "OTHER", lease_end: t.lease_end,
      months: a.months.size, sales: a.sales, owed: a.owed, booked: a.booked,
      avg: a.sales / a.months.size, psm: a.sales / sqm / a.months.size,
      yoy: both.length >= Math.min(3, a.months.size) && prev > 0 ? cur / prev - 1 : null,
    });
  }
  return out;
}

/** Rank tenants inside peer groups: same area type and same theme (or class). Groups of one get index 100 and peers 1. */
export function rankInGroups(perf: Perf[], by: "theme" | "class"): Ranked[] {
  const key = (p: Perf) => `${p.area_type}|${by === "class" ? p.class_name : p.theme}`;
  const groups = new Map<string, Perf[]>();
  for (const p of perf) groups.set(key(p), [...(groups.get(key(p)) ?? []), p]);
  const out: Ranked[] = [];
  for (const [g, list] of groups) {
    const med = median(list.map((p) => p.psm));
    [...list].sort((a, b) => b.psm - a.psm).forEach((p, i) => out.push({ ...p, group: g, peers: list.length, median: med, index: med ? (p.psm / med) * 100 : 100, rank: i + 1 }));
  }
  return out;
}

/** Contract percentage share in force on a day (latest percentage term that has started). */
export function pctOn(terms: LeaseTerm[], tenantId: number, day: string): number | null {
  const p = terms.filter((t) => t.tenant_id === tenantId && t.kind === "percentage" && t.rent_pct != null && (!t.start_date || t.start_date <= day)).sort((a, b) => (a.start_date ?? "").localeCompare(b.start_date ?? ""));
  const cur = p.filter((t) => !t.end_date || t.end_date >= day).at(-1) ?? p.at(-1);
  return cur?.rent_pct ?? null;
}

/** Monthly service charge billed to a tenant now (sum of its lots in the occupancy database, else the tenant record). */
export function scOf(units: Unit[], t: { name: string; id: number }, tenants: Tenant[]): number {
  const lots = units.filter((u) => u.tenant === t.name || u.store === t.name);
  const s = lots.reduce((a, u) => a + (u.monthly_sc ?? 0), 0);
  return s || (tenants.find((x) => x.id === t.id)?.monthly_sc ?? 0);
}

export type Burden = {
  p: Perf;
  pct: number | null; // contract % share
  rentShare: number; // rent owed / sales
  costShare: number; // (rent owed + service charge) / sales
  paidShare: number; // (rent booked after relief + service charge) / sales
  sc: number; // monthly service charge
  limits: [number, number]; // stretched, unsustainable
  level: "unsustainable" | "stretched" | "ok";
  minBinding: boolean; // pays more than its % share because the minimum rent applies
};

/** Occupancy cost yardsticks: food & beverage can carry more than fashion and other retail. */
export const limitsFor = (theme: string): [number, number] => (theme === "FOOD & BEVERAGE" ? [0.2, 0.3] : [0.15, 0.25]);

export function rentBurden(perf: Perf[], terms: LeaseTerm[], units: Unit[], tenants: Tenant[], day: string): Burden[] {
  return perf.map((p) => {
    const sc = scOf(units, p, tenants);
    const pct = pctOn(terms, p.id, day);
    const rentShare = p.sales ? p.owed / p.sales : 0;
    const costShare = p.sales ? (p.owed + sc * p.months) / p.sales : 0;
    const paidShare = p.sales ? (p.booked + sc * p.months) / p.sales : 0;
    const limits = limitsFor(p.theme);
    const level = costShare > limits[1] ? "unsustainable" : costShare > limits[0] ? "stretched" : "ok";
    return { p, pct, rentShare, costShare, paidShare, sc, limits, level, minBinding: pct != null && rentShare > pct + 0.005 };
  });
}
