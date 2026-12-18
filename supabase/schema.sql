-- Schema used by the dashboard (applied to the Supabase project as migration "villaggio_dashboard_schema").
create table public.tenants (
  id bigint generated always as identity primary key,
  name text not null unique,
  unit text,
  sqm numeric,
  zone text,
  category text,
  lease_start date,
  lease_end date,
  rent_terms text,
  min_rent text,
  status text not null default 'active' check (status in ('active','ended')),
  updated_at timestamptz not null default now()
);

create table public.tenant_monthly (
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  month date not null,            -- first day of the month
  sales numeric,                  -- OMZET (tenant sales)
  booked numeric,                 -- OWNER'S REVENUE FINANCE (booked)
  owed numeric,                   -- OWNER'S REVENUE BASED ON LA (owed per lease)
  rental_income numeric,
  service_charge numeric,
  levy numeric,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, month)
);
create index tenant_monthly_month_idx on public.tenant_monthly(month);

create table public.recommendations (
  id bigint generated always as identity primary key,
  rank int not null default 100,
  title text not null,
  detail text,
  owner text,
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','done')),
  created_at timestamptz not null default now()
);

create view public.monthly_kpis with (security_invoker = true) as
select m.month,
  sum(m.sales) as sales,
  sum(m.booked) as booked,
  sum(m.owed) as owed,
  sum(coalesce(m.owed,0) - coalesce(m.booked,0)) as gap,
  count(*) filter (where m.sales > 0) as tenants_trading,
  sum(t.sqm) filter (where m.sales > 0) as trading_sqm
from public.tenant_monthly m join public.tenants t on t.id = m.tenant_id
group by m.month;

create view public.tenant_monthly_named with (security_invoker = true) as
select t.name, t.category, t.zone, t.sqm, t.status, m.*
from public.tenant_monthly m join public.tenants t on t.id = m.tenant_id;

alter table public.tenants enable row level security;
alter table public.tenant_monthly enable row level security;
alter table public.recommendations enable row level security;
create policy "read tenants" on public.tenants for select to anon, authenticated using (true);
create policy "read tenant_monthly" on public.tenant_monthly for select to anon, authenticated using (true);
create policy "read recommendations" on public.recommendations for select to anon, authenticated using (true);
grant select on public.monthly_kpis, public.tenant_monthly_named to anon, authenticated;
