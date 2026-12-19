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
