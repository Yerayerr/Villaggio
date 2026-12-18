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
  return (data ?? []).map((r: any) => ({ ...r, sqm: r.sqm == null ? null : Number(r.sqm) }));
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
