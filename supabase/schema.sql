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

-- Rent schedules from the lease footers of each tenant sheet
create table public.lease_terms (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  kind text not null check (kind in ('minimum','percentage')),
  label text,            -- e.g. "TH 3" (year 3)
  start_date date,
  end_date date,
  min_rent numeric,      -- monthly minimum rent
  rent_pct numeric,      -- share of sales, 0.05 = 5%
  text text
);

-- Relief, discounts and other special treatment (editable)
create table public.special_terms (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  type text not null check (type in ('rent_relief','service_charge','rent_free','discount','reduced_percentage','other')),
  description text not null,
  start_date date,
  end_date date,          -- null = open-ended
  monthly_impact numeric, -- owed minus booked, latest month
  source text not null default 'manual',
  notes text,
  created_at timestamptz not null default now()
);
alter table public.lease_terms enable row level security;
alter table public.special_terms enable row level security;
create policy "read lease_terms" on public.lease_terms for select to anon, authenticated using (true);
create policy "read special_terms" on public.special_terms for select to anon, authenticated using (true);

-- Non revenue sharing tenants (occupancy database)
alter table public.tenants add column scheme text not null default 'revenue_sharing' check (scheme in ('revenue_sharing','stepped','flat','flat_short')),
  add column monthly_rent numeric,
  add column monthly_sc numeric;
alter table public.lease_terms drop constraint lease_terms_kind_check;
alter table public.lease_terms add constraint lease_terms_kind_check check (kind in ('minimum','percentage','rent'));

-- First contract vs renewal (occupancy database timeline)
alter table public.tenants add column contract_type text check (contract_type in ('new','renewal')),
  add column contract_start date,
  add column first_opened date;

-- Dec 19 2026: layout, tenant attributes and relief documents (migration layout_attrs_relief_form)
-- tenants: theme, class_name, segment, unit_type, area_type, retail_group, company, experience
-- units: one row per lot right now (vacant lots included), replaced by every weekly upload
-- unit_history: one row per store per lot (who traded where, when), replaced by every weekly upload
-- snapshot_units: lots per weekly upload, to show layout changes between uploads
-- special_terms: applies_to ('rent' | 'service_charge' | 'both'), scheme_details
-- recommendations: page (where a saved action shows)
-- add_special_term(p_token, p_tenant_id, p_applies_to, p_type, p_scheme_details, p_description, p_monthly_impact, p_start, p_end):
--   security definer, checks the upload key; called by /api/relief for the "+" form on the Relief page

-- Dec 19 2026: edit / delete relief and special terms from the Relief page
-- (migration edit_delete_special_terms). Both check the upload key like add_special_term;
-- delete keeps a copy in private.special_terms_deleted so an entry can be restored.
--   public.update_special_term(p_token, p_id, p_tenant_id, p_applies_to, p_type, p_scheme_details, p_description, p_monthly_impact, p_start, p_end)
--   public.delete_special_term(p_token, p_id)
--   special_terms.updated_at marks entries changed on the site.

-- Dec 29 2026: letters and memos uploaded on the site, see supabase/migrations/20261229_documents.sql
