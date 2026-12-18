import { supabase } from "./supabase";

export type Snapshot = { id: number; uploaded_at: string; report_date: string | null; summary: Record<string, number> };
export type StoreRow = {
  store: string; tenant: string | null; units: string | null; sqm: number | null; scheme: string; status: string;
  first_opened: string | null; contract_start: string | null; contract_type: string | null; lease_end: string | null;
  monthly_rent: number | null; monthly_sc: number | null;
};
export type RenewalRow = {
  sheet: string; store: string; unit: string | null; scheme: string | null; start_now: string | null; end_now: string | null;
  start_new: string | null; end_new: string | null; status: string | null; remarks: string | null; deal_rent: number | null;
};

export type Change = {
  kind: "added" | "removed" | "lease_end" | "rent" | "scheme" | "renewed" | "unit" | "renewal_status" | "renewal_new" | "renewal_deal" | "renewal_term";
  store: string;
  before?: string | number | null;
  after?: string | number | null;
  note?: string | null;
};

const n = (v: unknown) => (v == null ? null : Number(v));

export async function getSnapshots(): Promise<Snapshot[]> {
  const { data, error } = await supabase.from("snapshots").select("*").order("id", { ascending: false }).limit(52);
  if (error) throw new Error(error.message);
  return (data ?? []) as Snapshot[];
}

export async function getSnapshotStores(id: number): Promise<StoreRow[]> {
  const { data, error } = await supabase.from("snapshot_stores").select("*").eq("snapshot_id", id).limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({ ...r, sqm: n(r.sqm), monthly_rent: n(r.monthly_rent), monthly_sc: n(r.monthly_sc) }));
}

export async function getSnapshotRenewals(id: number): Promise<RenewalRow[]> {
  const { data, error } = await supabase.from("snapshot_renewals").select("*").eq("snapshot_id", id).limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({ ...r, deal_rent: n(r.deal_rent) }));
}

const differs = (a: unknown, b: unknown) => (a ?? null) !== (b ?? null);
const moneyDiffers = (a: number | null, b: number | null) => Math.abs((a ?? 0) - (b ?? 0)) >= 1000;

/** What changed between two weekly uploads (prev → cur). */
export function diff(prevStores: StoreRow[], curStores: StoreRow[], prevRen: RenewalRow[], curRen: RenewalRow[]): Change[] {
  const out: Change[] = [];
  const P = new Map(prevStores.map((s) => [s.store, s]));
  const Q = new Map(curStores.map((s) => [s.store, s]));
  for (const [k, c] of Q) {
    const p = P.get(k);
    if (!p || (p.status !== "active" && c.status === "active")) { if (c.status === "active") out.push({ kind: "added", store: k, after: c.units, note: c.scheme }); continue; }
    if (p.status === "active" && c.status !== "active") { out.push({ kind: "removed", store: k, before: p.units, note: c.lease_end }); continue; }
    if (c.status !== "active") continue;
    if (differs(p.contract_start, c.contract_start)) out.push({ kind: "renewed", store: k, before: p.contract_start, after: c.contract_start, note: c.lease_end });
    else if (differs(p.lease_end, c.lease_end)) out.push({ kind: "lease_end", store: k, before: p.lease_end, after: c.lease_end });
    if (moneyDiffers(p.monthly_rent, c.monthly_rent)) out.push({ kind: "rent", store: k, before: p.monthly_rent, after: c.monthly_rent });
    if (differs(p.scheme, c.scheme)) out.push({ kind: "scheme", store: k, before: p.scheme, after: c.scheme });
    if (differs(p.units, c.units)) out.push({ kind: "unit", store: k, before: p.units, after: c.units });
  }
  for (const [k, p] of P) if (!Q.has(k) && p.status === "active") out.push({ kind: "removed", store: k, before: p.units });

  // rows can repeat with the same store and dates, so number the repeats
  const keyed = (rows: RenewalRow[]) => {
    const seen = new Map<string, number>();
    return rows.map((r) => {
      const base = `${r.sheet}|${r.store}|${r.unit ?? ""}|${r.start_now ?? ""}|${r.start_new ?? ""}`;
      const i = seen.get(base) ?? 0;
      seen.set(base, i + 1);
      return [`${base}#${i}`, r] as const;
    });
  };
  const RP = new Map(keyed(prevRen));
  for (const [k, r] of keyed(curRen)) {
    const p = RP.get(k);
    if (!p) { out.push({ kind: "renewal_new", store: r.store, after: r.status, note: r.sheet === "new_tenant" ? "new_tenant" : r.end_now }); continue; }
    if (differs(p.status, r.status)) out.push({ kind: "renewal_status", store: r.store, before: p.status, after: r.status, note: r.remarks });
    if (differs(p.end_new, r.end_new) && r.end_new) out.push({ kind: "renewal_term", store: r.store, before: p.end_new, after: r.end_new, note: r.remarks });
    if (moneyDiffers(p.deal_rent, r.deal_rent) && r.deal_rent) out.push({ kind: "renewal_deal", store: r.store, before: p.deal_rent, after: r.deal_rent });
  }
  return out;
}
