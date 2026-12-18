import type { LeaseTerm, SpecialTerm, Tenant } from "./data";

export type Reminder = {
  date: string;
  tenant: Tenant;
  kind: "opening" | "rent_up" | "pct_up" | "pct_down" | "relief_ends";
  title: string;
  detail: string;
};

const addDays = (iso: string, d: number) => {
  const t = new Date(iso + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};
const fmtRp = (v: number) => (v >= 1e9 ? `Rp ${(v / 1e9).toFixed(1)} bn` : `Rp ${(v / 1e6).toFixed(v % 1e6 ? 2 : 0)} m`);
const fmtPct = (v: number) => `${+(v * 100).toFixed(2)}%`;

/** Openings, rent step-ups, % changes and relief end dates from `pastDays` ago to `aheadDays` ahead. */
export function buildReminders(
  tenants: Tenant[],
  terms: LeaseTerm[],
  special: SpecialTerm[],
  today: string,
  pastDays = 45,
  aheadDays = 180,
): Reminder[] {
  const from = addDays(today, -pastDays);
  const to = addDays(today, aheadDays);
  const inWindow = (d: string | null) => !!d && d >= from && d <= to;
  const byId = new Map(tenants.map((t) => [t.id, t]));
  const active = (id: number) => byId.get(id)?.status === "active";
  const out: Reminder[] = [];

  for (const t of tenants) {
    if (t.status === "active" && inWindow(t.lease_start)) {
      const pct = terms.find((x) => x.tenant_id === t.id && x.kind === "percentage" && x.rent_pct)?.rent_pct;
      const min = terms.filter((x) => x.tenant_id === t.id && x.kind === "minimum" && x.start_date && x.start_date <= (t.lease_start as string)).at(-1)?.min_rent;
      out.push({
        date: t.lease_start!,
        tenant: t,
        kind: "opening",
        title: t.lease_start! > today ? "Opening" : "Just opened",
        detail: [t.unit, pct ? `${fmtPct(pct)} of sales` : null, min ? `min ${fmtRp(min)}/mo` : null].filter(Boolean).join(" · "),
      });
    }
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
        out.push({ date: cur.start_date!, tenant: t, kind: "rent_up", title: "Minimum rent rises",
          detail: `${fmtRp(prev.min_rent)} → ${fmtRp(cur.min_rent)}/mo (+${(((cur.min_rent / prev.min_rent) - 1) * 100).toFixed(1)}%)${cur.label ? ` · ${cur.label}` : ""}` });
      }
      if (cur.kind === "percentage" && cur.rent_pct != null && prev.rent_pct != null && cur.rent_pct !== prev.rent_pct) {
        const up = cur.rent_pct > prev.rent_pct;
        out.push({ date: cur.start_date!, tenant: t, kind: up ? "pct_up" : "pct_down", title: up ? "Revenue share rises" : "Revenue share drops",
          detail: `${fmtPct(prev.rent_pct)} → ${fmtPct(cur.rent_pct)} of sales${cur.label ? ` · ${cur.label}` : ""}` });
      }
    }
    // a time-boxed override inside a longer term (e.g. a special % for one year) and its end
    for (const cur of list) {
      const base = list.find((b) => b !== cur && b.start_date! <= cur.start_date! && (b.end_date ?? "9999") >= (cur.end_date ?? "9999"));
      if (!base || cur.kind !== "percentage" || base.rent_pct == null || cur.rent_pct == null || base.rent_pct === cur.rent_pct) continue;
      const t = byId.get(cur.tenant_id)!;
      if (!active(cur.tenant_id)) continue;
      if (inWindow(cur.start_date)) out.push({ date: cur.start_date!, tenant: t, kind: cur.rent_pct > base.rent_pct ? "pct_up" : "pct_down", title: cur.rent_pct > base.rent_pct ? "Revenue share rises" : "Revenue share drops", detail: `${fmtPct(base.rent_pct)} → ${fmtPct(cur.rent_pct)} of sales until ${cur.end_date}` });
      const back = cur.end_date ? addDays(cur.end_date, 1) : null;
      if (back && inWindow(back)) out.push({ date: back, tenant: t, kind: base.rent_pct > cur.rent_pct ? "pct_up" : "pct_down", title: base.rent_pct > cur.rent_pct ? "Revenue share rises" : "Revenue share drops", detail: `${fmtPct(cur.rent_pct)} → back to ${fmtPct(base.rent_pct)} of sales` });
    }
  }

  for (const s of special) {
    if (!active(s.tenant_id) || !s.end_date) continue;
    const end = addDays(s.end_date, 1);
    if (inWindow(end) && s.type !== "reduced_percentage") {
      out.push({ date: end, tenant: byId.get(s.tenant_id)!, kind: "relief_ends", title: "Relief / special term ends", detail: s.description });
    }
  }

  // de-duplicate identical events
  const seen = new Set<string>();
  return out
    .filter((r) => { const k = `${r.tenant.id}|${r.date}|${r.kind}|${r.detail}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.date.localeCompare(b.date));
}
