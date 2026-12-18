import type { LeaseTerm, SpecialTerm, Tenant } from "./data";
import { DICT, type Lang } from "./i18n";
import { dateLabel, rp } from "./format";

export type Reminder = {
  date: string;
  tenant: Tenant;
  kind: "opening" | "renewal" | "rent_up" | "rent_down" | "pct_up" | "pct_down" | "relief_ends";
  /** first contract (new tenant) or a renewal of an earlier contract */
  group: "new" | "renewal";
  title: string;
  detail: string;
};

const addDays = (iso: string, d: number) => {
  const t = new Date(iso + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};


/** Openings, rent step-ups, % changes and relief end dates from `pastDays` ago to `aheadDays` ahead. */
export function buildReminders(
  tenants: Tenant[],
  terms: LeaseTerm[],
  special: SpecialTerm[],
  today: string,
  lang: Lang = "en",
  pastDays = 45,
  aheadDays = 180,
): Reminder[] {
  const T = DICT[lang];
  const fmtRp = (v: number) => rp(v, lang, 2);
  const fmtPct = (v: number) => `${+(v * 100).toFixed(2)}%`.replace(".", lang === "id" ? "," : ".");
  const chg = (a: number, b: number) => `${b >= a ? "+" : ""}${((b / a - 1) * 100).toFixed(1)}%`.replace(".", lang === "id" ? "," : ".");
  const from = addDays(today, -pastDays);
  const to = addDays(today, aheadDays);
  const inWindow = (d: string | null) => !!d && d >= from && d <= to;
  const byId = new Map(tenants.map((t) => [t.id, t]));
  const active = (id: number) => byId.get(id)?.status === "active";
  const out: Reminder[] = [];

  const groupOf = (t: Tenant): "new" | "renewal" => (t.contract_type === "renewal" ? "renewal" : "new");
  for (const t of tenants) {
    if (t.status !== "active") continue;
    const renewal = groupOf(t) === "renewal";
    const start = renewal ? t.contract_start : t.first_opened ?? t.lease_start;
    if (!start || !inWindow(start)) continue;
    const pct = terms.find((x) => x.tenant_id === t.id && x.kind === "percentage" && x.rent_pct)?.rent_pct;
    const min = terms.filter((x) => x.tenant_id === t.id && x.kind === "minimum" && x.start_date && x.start_date <= start).at(-1)?.min_rent;
    const rent = terms.find((x) => x.tenant_id === t.id && x.kind === "rent" && x.start_date === start)?.min_rent ?? t.monthly_rent;
    out.push({
      date: start,
      tenant: t,
      kind: renewal ? "renewal" : "opening",
      group: groupOf(t),
      title: renewal ? (start > today ? T.rRenewal : T.rRenewed) : start > today ? T.rOpening : T.rJustOpened,
      detail: [t.unit, T.schemes[t.scheme] ?? null, pct ? `${fmtPct(pct)} ${T.ofSales}` : null, min ? `${T.minRent} ${fmtRp(min)}${T.perMonth}` : null, t.scheme !== "revenue_sharing" && rent ? `${T.rentLabel} ${fmtRp(rent)}${T.perMonth}` : null, renewal && t.lease_end ? `${T.until} ${dateLabel(t.lease_end, lang)}` : null].filter(Boolean).join(" · "),
    });
  }

  const grouped = new Map<string, LeaseTerm[]>();
  for (const x of terms) {
    if (!x.start_date) continue;
    const k = `${x.tenant_id}:${x.kind}`;
    grouped.set(k, [...(grouped.get(k) ?? []), x]);
  }
  for (const [, list] of grouped) {
    list.sort((a, b) => a.start_date!.localeCompare(b.start_date!));
    for (let i = 1; i < list.length; i++) {
      const cur = list[i], prev = list[i - 1];
      if (!active(cur.tenant_id) || !inWindow(cur.start_date)) continue;
      if ((cur.end_date ?? "9999") < (prev.end_date ?? "9999")) continue; // nested override, handled below
      const t = byId.get(cur.tenant_id)!;
      if (cur.kind === "minimum" && cur.min_rent != null && prev.min_rent != null && cur.min_rent > prev.min_rent) {
        out.push({ date: cur.start_date!, tenant: t, group: groupOf(t), kind: "rent_up", title: T.rMinUp,
          detail: `${fmtRp(prev.min_rent)} → ${fmtRp(cur.min_rent)}${T.perMonth} (${chg(prev.min_rent, cur.min_rent)})${cur.label ? ` · ${cur.label}` : ""}` });
      }
      if (cur.kind === "rent" && cur.min_rent != null && prev.min_rent != null && Math.abs(cur.min_rent - prev.min_rent) >= 1000) {
        const up = cur.min_rent > prev.min_rent;
        out.push({ date: cur.start_date!, tenant: t, group: groupOf(t), kind: up ? "rent_up" : "rent_down", title: up ? T.rRentUp : T.rRentDown,
          detail: `${T.schemes[t.scheme] ?? ""} · ${fmtRp(prev.min_rent)} → ${fmtRp(cur.min_rent)}${T.perMonth} (${chg(prev.min_rent, cur.min_rent)})${cur.label ? ` · ${cur.label}` : ""}` });
      }
      if (cur.kind === "percentage" && cur.rent_pct != null && prev.rent_pct != null && cur.rent_pct !== prev.rent_pct) {
        const up = cur.rent_pct > prev.rent_pct;
        out.push({ date: cur.start_date!, tenant: t, group: groupOf(t), kind: up ? "pct_up" : "pct_down", title: up ? T.rPctUp : T.rPctDown,
          detail: `${fmtPct(prev.rent_pct)} → ${fmtPct(cur.rent_pct)} ${T.ofSales}${cur.label ? ` · ${cur.label}` : ""}` });
      }
    }
    // a time-boxed override inside a longer term (e.g. a special % for one year) and its end
    for (const cur of list) {
      const base = list.find((b) => b !== cur && b.start_date! <= cur.start_date! && (b.end_date ?? "9999") >= (cur.end_date ?? "9999"));
      if (!base || cur.kind !== "percentage" || base.rent_pct == null || cur.rent_pct == null || base.rent_pct === cur.rent_pct) continue;
      const t = byId.get(cur.tenant_id)!;
      if (!active(cur.tenant_id)) continue;
      if (inWindow(cur.start_date)) out.push({ date: cur.start_date!, tenant: t, group: groupOf(t), kind: cur.rent_pct > base.rent_pct ? "pct_up" : "pct_down", title: cur.rent_pct > base.rent_pct ? T.rPctUp : T.rPctDown, detail: `${fmtPct(base.rent_pct)} → ${fmtPct(cur.rent_pct)} ${T.ofSales} ${T.until} ${dateLabel(cur.end_date, lang)}` });
      const back = cur.end_date ? addDays(cur.end_date, 1) : null;
      if (back && inWindow(back)) out.push({ date: back, tenant: t, group: groupOf(t), kind: base.rent_pct > cur.rent_pct ? "pct_up" : "pct_down", title: base.rent_pct > cur.rent_pct ? T.rPctUp : T.rPctDown, detail: `${fmtPct(cur.rent_pct)} → ${T.backTo} ${fmtPct(base.rent_pct)} ${T.ofSales}` });
    }
  }

  for (const s of special) {
    if (!active(s.tenant_id) || !s.end_date) continue;
    const end = addDays(s.end_date, 1);
    if (inWindow(end) && s.type !== "reduced_percentage") {
      out.push({ date: end, tenant: byId.get(s.tenant_id)!, group: groupOf(byId.get(s.tenant_id)!), kind: "relief_ends", title: T.rReliefEnds, detail: s.description });
    }
  }

  // de-duplicate identical events
  const seen = new Set<string>();
  return out
    .filter((r) => { const k = `${r.tenant.id}|${r.date}|${r.kind}|${r.detail}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.date.localeCompare(b.date));
}
