import { supabase } from "./supabase";

export type MonthlyKpi = {
  month: string;
  sales: number;
  booked: number;
  owed: number;
  gap: number;
  tenants_trading: number;
  trading_sqm: number;
};

export type Tenant = {
  id: number;
  name: string;
  unit: string | null;
  sqm: number | null;
  zone: string | null;
  category: string | null;
  lease_start: string | null;
  lease_end: string | null;
  rent_terms: string | null;
  status: "active" | "ended";
  scheme: "revenue_sharing" | "stepped" | "flat" | "flat_short";
  monthly_rent: number | null;
  monthly_sc: number | null;
  contract_type: "new" | "renewal" | null;
  contract_start: string | null;
  first_opened: string | null;
  theme: string | null;
  class_name: string | null;
  segment: string | null;
  unit_type: string | null;
  area_type: string | null;
  retail_group: string | null;
  experience: boolean | null;
};

export type TenantMonth = {
  tenant_id: number;
  name: string;
  category: string | null;
  sqm: number | null;
  month: string;
  sales: number | null;
  booked: number | null;
  owed: number | null;
};

export type Recommendation = {
  id: number;
  rank: number;
  title: string;
  detail: string | null;
  owner: string | null;
  due_date: string | null;
  status: "open" | "in_progress" | "done";
  page: string;
};

const num = (v: unknown) => (v == null ? 0 : Number(v));

export async function getMonthlyKpis(): Promise<MonthlyKpi[]> {
  const { data, error } = await supabase.from("monthly_kpis").select("*").order("month");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    month: r.month,
    sales: num(r.sales),
    booked: num(r.booked),
    owed: num(r.owed),
    gap: num(r.gap),
    tenants_trading: num(r.tenants_trading),
    trading_sqm: num(r.trading_sqm),
  }));
}

export async function getTenants(): Promise<Tenant[]> {
  const { data, error } = await supabase.from("tenants").select("*").order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    ...r,
    scheme: r.scheme ?? "revenue_sharing",
    sqm: r.sqm == null ? null : Number(r.sqm),
    monthly_rent: r.monthly_rent == null ? null : Number(r.monthly_rent),
    monthly_sc: r.monthly_sc == null ? null : Number(r.monthly_sc),
  }));
}

export async function getTenantMonths(from: string, to: string): Promise<TenantMonth[]> {
  const { data, error } = await supabase
    .from("tenant_monthly_named")
    .select("tenant_id,name,category,sqm,month,sales,booked,owed")
    .gte("month", from)
    .lte("month", to)
    .limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    ...r,
    sqm: r.sqm == null ? null : Number(r.sqm),
    sales: r.sales == null ? null : Number(r.sales),
    booked: r.booked == null ? null : Number(r.booked),
    owed: r.owed == null ? null : Number(r.owed),
  }));
}

export async function getRecommendations(): Promise<Recommendation[]> {
  const { data, error } = await supabase.from("recommendations").select("*").order("rank");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export type LeaseTerm = {
  id: number;
  tenant_id: number;
  kind: "minimum" | "percentage" | "rent";
  label: string | null;
  start_date: string | null;
  end_date: string | null;
  min_rent: number | null;
  rent_pct: number | null;
  text: string | null;
};

export type SpecialTerm = {
  id: number;
  tenant_id: number;
  type: "rent_relief" | "service_charge" | "rent_free" | "discount" | "reduced_percentage" | "other";
  description: string;
  start_date: string | null;
  end_date: string | null;
  monthly_impact: number | null;
  source: string;
  notes: string | null;
  applies_to: "rent" | "service_charge" | "both";
  scheme_details: string | null;
};

export async function getLeaseTerms(): Promise<LeaseTerm[]> {
  const { data, error } = await supabase.from("lease_terms").select("*").order("start_date");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    ...r,
    min_rent: r.min_rent == null ? null : Number(r.min_rent),
    rent_pct: r.rent_pct == null ? null : Number(r.rent_pct),
  }));
}

export async function getSpecialTerms(): Promise<SpecialTerm[]> {
  const { data, error } = await supabase.from("special_terms").select("*").order("start_date");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({ ...r, monthly_impact: r.monthly_impact == null ? null : Number(r.monthly_impact) }));
}

/** A lot in the mall right now (vacant lots included), from the occupancy database. */
export type Unit = {
  id: number;
  unit: string;
  zone_name: string | null;
  sqm: number;
  store: string;
  tenant: string | null;
  status: "occupied" | "vacant" | "upcoming";
  scheme: string | null;
  start_date: string | null;
  end_date: string | null;
  monthly_rent: number | null;
  monthly_sc: number | null;
  /** false for an extra row of a space already counted (COUNT LOI / COUNT TENANT = 0 in the occupancy database) */
  counted?: boolean;
  theme: string | null;
  class_name: string | null;
  area_type: string | null;
  retail_group: string | null;
  experience: boolean | null;
};

/** One store's stay on one lot. */
export type Stay = { unit: string; zone_name: string | null; sqm: number; store: string; theme: string | null; scheme: string | null; start_date: string; end_date: string | null };

const n = (v: unknown) => (v == null ? null : Number(v));

export async function getUnits(): Promise<Unit[]> {
  const { data, error } = await supabase.from("units").select("*").order("id");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({ ...r, sqm: Number(r.sqm ?? 0), monthly_rent: n(r.monthly_rent), monthly_sc: n(r.monthly_sc) }));
}

export async function getUnitHistory(): Promise<Stay[]> {
  const { data, error } = await supabase.from("unit_history").select("*").order("start_date");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({ ...r, sqm: Number(r.sqm ?? 0) }));
}

export async function getSnapshotUnits(snapshotId: number): Promise<{ unit: string; store: string; status: string; sqm: number }[]> {
  const { data, error } = await supabase.from("snapshot_units").select("unit,store,status,sqm").eq("snapshot_id", snapshotId);
  if (error) return [];
  return (data ?? []).map((r: any) => ({ ...r, sqm: Number(r.sqm ?? 0) }));
}

/** Monthly KPI figures: actual (monthly KPI report), budget (Budget 2026 / 2027) and forecast (2025 Sep–Dec, Dec 2026 best estimate). */
export type KpiMonth = {
  scenario: "actual" | "budget" | "forecast";
  month: string;
  nla: number;
  occupied: number;
  exp_sqm: number | null;
  rental: number;
  sc: number;
  disc_rental: number | null;
  disc_sc: number | null;
  grace_rental: number | null;
  grace_sc: number | null;
  target_occ: number | null;
  target_avg: number | null;
  src: string | null;
};

/** One lot's budget (b_) and actual (a_) for one year, Jan..Dec, in Rp thousand (Leasing Income Report). Discounts are negative; grace periods positive (to deduct). */
export type KpiLot = {
  year: number;
  lot: string;
  store: string;
  area: number | null;
  kind: "rs" | "fixed" | "ended" | "pipeline";
  b_rent: number[] | null; a_rent: number[] | null;
  b_sc: number[] | null; a_sc: number[] | null;
  b_drent: number[] | null; a_drent: number[] | null;
  b_dsc: number[] | null; a_dsc: number[] | null;
  b_grent: number[] | null; a_grent: number[] | null;
  b_gsc: number[] | null; a_gsc: number[] | null;
};

export type KpiNote = { id: number; month: string; store: string | null; metric: string; note: string };

/** A row of the renewal database's RENEWAL sheet: current lease, the new term or termination, and when it was confirmed. */
export type RenewalLog = {
  id: number;
  store: string;
  unit: string | null;
  sqm: number | null;
  scheme: string | null;
  start_now: string | null;
  end_now: string | null;
  start_new: string | null;
  end_new: string | null;
  status: string | null;
  remarks: string | null;
  deal_date: string | null;
  termination_date: string | null;
  deadline: string | null;
  ontime: string | null;
  final_deadline: string | null;
  ontime_final: string | null;
};

const nn = (v: unknown) => (v == null ? null : Number(v));
const arr = (v: unknown) => (Array.isArray(v) ? v.map(Number) : null);

export async function getKpiMonthly(): Promise<KpiMonth[]> {
  const { data, error } = await supabase.from("kpi_monthly").select("*").order("month");
  if (error) return [];
  return (data ?? []).map((r: any) => ({
    ...r,
    nla: Number(r.nla), occupied: Number(r.occupied), exp_sqm: nn(r.exp_sqm), rental: Number(r.rental), sc: Number(r.sc),
    disc_rental: nn(r.disc_rental), disc_sc: nn(r.disc_sc), grace_rental: nn(r.grace_rental), grace_sc: nn(r.grace_sc),
    target_occ: nn(r.target_occ), target_avg: nn(r.target_avg),
  }));
}

export async function getKpiLots(year: number): Promise<KpiLot[]> {
  const { data, error } = await supabase.from("kpi_lot").select("*").eq("year", year).limit(1000);
  if (error) return [];
  return (data ?? []).map((r: any) => ({
    ...r, area: nn(r.area),
    b_rent: arr(r.b_rent), a_rent: arr(r.a_rent), b_sc: arr(r.b_sc), a_sc: arr(r.a_sc),
    b_drent: arr(r.b_drent), a_drent: arr(r.a_drent), b_dsc: arr(r.b_dsc), a_dsc: arr(r.a_dsc),
    b_grent: arr(r.b_grent), a_grent: arr(r.a_grent), b_gsc: arr(r.b_gsc), a_gsc: arr(r.a_gsc),
  }));
}

export async function getKpiNotes(): Promise<KpiNote[]> {
  const { data, error } = await supabase.from("kpi_notes").select("*").order("id");
  if (error) return [];
  return data ?? [];
}

export async function getRenewalLog(): Promise<RenewalLog[]> {
  const { data, error } = await supabase.from("renewal_log").select("*").order("end_now").limit(2000);
  if (error) return [];
  return (data ?? []).map((r: any) => ({ ...r, sqm: nn(r.sqm) }));
}

/** Budget 2027 tenant plan (notes tab of the budget file) next to what has happened since: letters and the leasing team's updates. */
export type TenantOutlook = {
  id: number; sort: number; section: "moves" | "openings" | "discounts" | "assumptions"; store: string; unit: string | null; sqm: number | null;
  plan_en: string | null; plan_id: string | null; status_en: string | null; status_id: string | null;
  verdict: "holds" | "later" | "earlier" | "changed" | "open" | null; kind: string | null;
  rc_note_en: string | null; rc_note_id: string | null; source: string | null; updated_on: string;
};

export async function getTenantOutlook(): Promise<TenantOutlook[]> {
  const { data, error } = await supabase.from("tenant_outlook").select("*").order("sort");
  if (error) return [];
  return (data ?? []).map((r: any) => ({ ...r, sqm: r.sqm == null ? null : nn(r.sqm) }));
}

/** The outlook row about a store, matched loosely by name ("BRAUN" finds "BRAUN BUFFEL"). */
export function outlookFor(rows: TenantOutlook[], name: string): TenantOutlook | undefined {
  const n = name.toUpperCase().trim();
  return rows.find((o) => o.section === "moves" && (o.store === n || o.store.startsWith(n + " ") || n.startsWith(o.store + " ")));
}
