// Leasing figures worked out from the lots in the occupancy database (units table).
import type { SpecialTerm, Stay, Tenant, Unit } from "./data";

export const BIG_GROUPS = ["MAP", "Erajaya", "Boga", "Kanmo", "Ismaya"];
export const THEMES = ["FASHION & LIFESTYLE", "FOOD & BEVERAGE", "LEISURE & ENTERTAINMENT", "SERVICES"];
export const THEME_COLORS: Record<string, string> = {
  "FASHION & LIFESTYLE": "#1f6b45",
  "FOOD & BEVERAGE": "#e8a33d",
  "LEISURE & ENTERTAINMENT": "#8b6fd6",
  SERVICES: "#3f8fd2",
};

export const jakartaToday = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
export const addDays = (iso: string, d: number) => {
  const t = new Date(iso + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

/** Distinct stores (a store can hold several lots, e.g. Starbucks inside and outside). */
const storeKey = (u: Unit) => u.tenant ?? u.store;

export function leasingKpis(units: Unit[]) {
  const occupied = units.filter((u) => u.status === "occupied");
  const nla = units.reduce((a, u) => a + u.sqm, 0);
  const let_ = occupied.reduce((a, u) => a + u.sqm, 0);
  const rent = occupied.reduce((a, u) => a + (u.monthly_rent ?? 0), 0);
  const sc = occupied.reduce((a, u) => a + (u.monthly_sc ?? 0), 0);
  const stores = new Set(occupied.map(storeKey)).size;
  return {
    nla,
    lots: units.length,
    let: let_,
    occupancy: nla ? let_ / nla : 0,
    vacantSqm: nla - let_,
    vacantLots: units.filter((u) => u.status !== "occupied" && u.counted !== false).length,
    rent,
    sc,
    avgRent: let_ ? rent / let_ : 0,
    avgRentNla: nla ? rent / nla : 0,
    avgSc: let_ ? sc / let_ : 0,
    avgScNla: nla ? sc / nla : 0,
    stores,
  };
}

export function mixBy(units: Unit[], key: (u: Unit) => string | null) {
  const occupied = units.filter((u) => u.status === "occupied");
  const total = occupied.reduce((a, u) => a + u.sqm, 0);
  const m = new Map<string, { stores: Set<string>; sqm: number }>();
  for (const u of occupied) {
    const k = key(u) ?? "OTHER";
    const e = m.get(k) ?? { stores: new Set(), sqm: 0 };
    e.stores.add(storeKey(u));
    e.sqm += u.sqm;
    m.set(k, e);
  }
  return [...m.entries()].map(([k, e]) => ({ k, n: e.stores.size, sqm: e.sqm, share: total ? e.sqm / total : 0 })).sort((a, b) => b.sqm - a.sqm);
}

export function groupStats(units: Unit[]) {
  const nla = units.reduce((a, u) => a + u.sqm, 0);
  const mix = mixBy(units, (u) => u.retail_group);
  return BIG_GROUPS.map((g) => {
    const e = mix.find((m) => m.k === g);
    const names = [...new Set(units.filter((u) => u.status === "occupied" && u.retail_group === g).map(storeKey))];
    return { group: g, n: e?.n ?? 0, sqm: e?.sqm ?? 0, nlaShare: nla ? (e?.sqm ?? 0) / nla : 0, names };
  });
}

/** Share of NLA with a trading store at the middle of each month, from the stays on each lot. */
export function occupancyHistory(stays: Stay[], nla: number, from: string, to: string) {
  const out: { month: string; occ: number; sqm: number }[] = [];
  let m = from.slice(0, 7) + "-15";
  while (m <= to) {
    const sqm = stays.filter((s) => s.start_date <= m && (!s.end_date || s.end_date >= m)).reduce((a, s) => a + s.sqm, 0);
    out.push({ month: m.slice(0, 7) + "-01", occ: nla ? Math.min(1, sqm / nla) : 0, sqm });
    const d = new Date(m + "T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + 1);
    m = d.toISOString().slice(0, 10);
  }
  return out;
}

/** What a special term costs this month: its recorded amount, or for a rent-free period the tenant's monthly rent. */
export function impactNow(s: SpecialTerm, t: Tenant | undefined) {
  if (s.monthly_impact != null) return s.monthly_impact;
  if (s.type === "rent_free" && t?.monthly_rent) return t.monthly_rent;
  return 0;
}

export function termActiveOn(s: SpecialTerm, t: Tenant | undefined, day: string) {
  if (t?.status === "ended") return false;
  if (s.start_date && s.start_date > day) return false;
  if (s.end_date && s.end_date < day) return false;
  return true;
}

export const zoneOf = (u: { unit: string; zone_name: string | null }) => u.zone_name ?? (/^(K|IC|ATM|FC)/i.test(u.unit) ? "FOOD TEMPTATION" : "OTHER");
export const lotNumber = (unit: string) => {
  const m = unit.match(/(\d+)/);
  return m ? Number(m[1]) : 999;
};
