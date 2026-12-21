// Budget vs actual: KPI totals per period and the lot-level reasons behind the variance.
import type { KpiLot, KpiMonth } from "./data";

export type Totals = {
  months: number;
  nla: number; // monthly average
  occupied: number; // monthly average
  occMonths: number; // occupied m² summed over months (for averages per m²)
  exp: number | null;
  rental: number;
  sc: number;
  discRental: number | null;
  discSc: number | null;
  graceRental: number | null;
  graceSc: number | null;
  netRental: number | null;
  netSc: number | null;
  occupancy: number;
  avgRental: number;
  avgSc: number;
  targetOcc: number | null;
  targetAvg: number | null;
};

const sumOrNull = (rows: KpiMonth[], f: (r: KpiMonth) => number | null) => {
  const v = rows.map(f);
  return v.every((x) => x == null) ? null : v.reduce<number>((a, x) => a + (x ?? 0), 0);
};

/** Add up KPI rows for a set of months. Areas are monthly averages; money is summed. */
export function totals(rows: KpiMonth[]): Totals | null {
  if (!rows.length) return null;
  const n = rows.length;
  const occMonths = rows.reduce((a, r) => a + r.occupied, 0);
  const rental = rows.reduce((a, r) => a + r.rental, 0), sc = rows.reduce((a, r) => a + r.sc, 0);
  const discRental = sumOrNull(rows, (r) => r.disc_rental), discSc = sumOrNull(rows, (r) => r.disc_sc);
  const graceRental = sumOrNull(rows, (r) => r.grace_rental), graceSc = sumOrNull(rows, (r) => r.grace_sc);
  const nla = rows.reduce((a, r) => a + r.nla, 0) / n;
  const occupied = occMonths / n;
  const exp = sumOrNull(rows, (r) => r.exp_sqm);
  const last = rows.at(-1)!;
  return {
    months: n, nla, occupied, occMonths, exp: exp == null ? null : exp / n,
    rental, sc, discRental, discSc, graceRental, graceSc,
    netRental: discRental == null ? null : rental + discRental + (graceRental ?? 0),
    netSc: discSc == null ? null : sc + discSc + (graceSc ?? 0),
    occupancy: occupied / nla,
    avgRental: occMonths ? rental / occMonths : 0,
    avgSc: occMonths ? sc / occMonths : 0,
    targetOcc: last.target_occ, targetAvg: last.target_avg,
  };
}

export type WhyItem = { name: string; lot: string; amount: number; rent: number; sc: number; disc: number; grace: number };
export type Why = { key: "pipeline" | "ended" | "rsUnder" | "rsOver" | "fixed" | "discMore" | "discLess" | "grace" | "other"; amount: number; items: WhyItem[] };

const pick = (a: number[] | null, idx: number[]) => idx.reduce((s, i) => s + (a?.[i] ?? 0), 0) * 1000; // Rp thousand → Rp

/** Lot-level variance for the chosen month indexes (0 = Jan). */
export function lotVariance(lots: KpiLot[], idx: number[]): (WhyItem & { kind: KpiLot["kind"]; left: boolean; bRent: number; aRent: number; bSc: number; aSc: number; bDisc: number; aDisc: number })[] {
  const last = [idx[idx.length - 1]];
  return lots.map((l) => {
    const bRent = pick(l.b_rent, idx), aRent = pick(l.a_rent, idx), bSc = pick(l.b_sc, idx), aSc = pick(l.a_sc, idx);
    const bDisc = pick(l.b_drent, idx) + pick(l.b_dsc, idx), aDisc = pick(l.a_drent, idx) + pick(l.a_dsc, idx);
    const grace = -(pick(l.a_grent, idx) - pick(l.b_grent, idx)) - (pick(l.a_gsc, idx) - pick(l.b_gsc, idx));
    const rent = aRent - bRent, sc = aSc - bSc, disc = aDisc - bDisc;
    // a trading line with nothing billed in the last month while the budget still has it: the tenant has left
    const left = l.kind === "ended" || ((l.kind === "rs" || l.kind === "fixed") && pick(l.a_rent, last) + pick(l.a_sc, last) === 0 && pick(l.b_rent, last) + pick(l.b_sc, last) > 0);
    return { name: l.store, lot: l.lot, kind: l.kind, left, bRent, aRent, bSc, aSc, bDisc, aDisc, rent, sc, disc, grace, amount: rent + sc + disc + grace };
  });
}

/** Group the lot variances into the reasons the monthly report gives. `total` is the net revenue variance from the KPI totals. */
export function explain(lots: KpiLot[], idx: number[], total: number): Why[] {
  const v = lotVariance(lots, idx);
  const gross = (x: WhyItem) => x.rent + x.sc;
  const out: Why[] = [];
  const add = (key: Why["key"], items: WhyItem[], f: (x: WhyItem) => number) => {
    const it = items.map((x) => ({ ...x, amount: f(x) })).filter((x) => Math.abs(x.amount) >= 500_000).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    const amount = it.reduce((a, x) => a + x.amount, 0);
    if (it.length) out.push({ key, amount, items: it });
  };
  add("pipeline", v.filter((x) => x.kind === "pipeline"), gross);
  add("ended", v.filter((x) => x.left), gross);
  add("rsUnder", v.filter((x) => x.kind === "rs" && !x.left && gross(x) < 0), gross);
  add("rsOver", v.filter((x) => x.kind === "rs" && !x.left && gross(x) > 0), gross);
  add("fixed", v.filter((x) => x.kind === "fixed" && !x.left), gross);
  add("discMore", v.filter((x) => x.disc < 0), (x) => x.disc);
  add("discLess", v.filter((x) => x.disc > 0), (x) => x.disc);
  add("grace", v.filter((x) => x.grace !== 0), (x) => x.grace);
  const explained = v.reduce((a, x) => a + x.amount, 0);
  if (Math.abs(total - explained) >= 1_000_000) out.push({ key: "other", amount: total - explained, items: [] });
  return out;
}

/** Split a rental gap into less space let (volume) and lower rent per m² (rate). */
export function volumeRate(a: Totals, b: Totals) {
  const volume = (a.occMonths - b.occMonths) * b.avgRental;
  const rate = (a.avgRental - b.avgRental) * a.occMonths;
  return { volume, rate };
}
