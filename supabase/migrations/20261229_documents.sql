-- Letters and memos uploaded on the site: what was read, what was saved, and what it replaced (for Undo).
-- No read policy on purpose: only the server (upload token) can list them.
create table if not exists public.documents (
  id bigint generated always as identity primary key,
  file_name text not null,
  sha text,
  doc_type text not null,
  doc_no text,
  doc_date date,
  tenants text,
  summary text,
  changes jsonb not null default '[]',
  undo jsonb not null default '{}',
  status text not null default 'saved' check (status in ('saved', 'undone')),
  saved_at timestamptz not null default now(),
  undone_at timestamptz
);
alter table public.documents enable row level security;

create table if not exists private.overrides_deleted (id bigint generated always as identity primary key, data jsonb, deleted_at timestamptz default now());

-- One confirmed date touches several rows (tenant, rent year, lot, history). group_key ties them together: "TEAZZI:start".
alter table public.confirmed_overrides add column if not exists group_key text, add column if not exists document_id bigint;

create or replace function private.override_group(p_target text, p_match jsonb, p_field text) returns text
language sql stable set search_path to 'public' as $$
  select coalesce(
      (select u.tenant from units u where u.store = p_match->>'store' and u.tenant is not null and p_match->>'name' is null and p_match->>'tenant' is null limit 1),
      p_match->>'name', p_match->>'tenant', regexp_replace(p_match->>'store', '^VACANT TO BE ', ''), '?')
    || ':' || case
      when p_target = 'renewal_log' then 'renewal_' || p_field
      when p_field = 'first_opened' then 'opening'
      when p_field in ('contract_start', 'lease_start', 'start_date') or p_match->>'store' like 'VACANT TO BE %' then 'start'
      when p_field in ('lease_end', 'end_date') then 'end'
      else p_field end
$$;

create or replace function private.set_override_group() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.group_key is null then new.group_key := private.override_group(new.target, new.match, new.field); end if;
  return new;
end $$;
drop trigger if exists set_override_group on public.confirmed_overrides;
create trigger set_override_group before insert on public.confirmed_overrides for each row execute function private.set_override_group();
update public.confirmed_overrides set group_key = private.override_group(target, match, field) where group_key is null;

create or replace function private.check_key(p_token text) returns void language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  if p_token is null or not exists (select 1 from private.upload_keys where hash = encode(extensions.digest(p_token, 'sha256'), 'hex')) then
    raise exception 'invalid upload key' using errcode = '42501';
  end if;
end $$;

-- Every row that one date of a tenant touches.
create or replace function private.date_targets(p_tenant_id bigint, p_field text, p_value date)
returns table (target text, match jsonb, field text, value text)
language plpgsql stable set search_path to 'public' as $$
declare t tenants; r record; lbl text; n int;
begin
  select * into t from tenants where id = p_tenant_id;
  if t.id is null then raise exception 'unknown tenant'; end if;
  if p_field = 'opening' then
    return query select 'tenants', jsonb_build_object('name', t.name), 'first_opened', p_value::text;
    return;
  end if;
  if p_field = 'start' then
    return query select 'tenants', jsonb_build_object('name', t.name), 'contract_start', p_value::text;
    if t.contract_type is distinct from 'renewal' then
      return query select 'tenants', jsonb_build_object('name', t.name), 'lease_start', p_value::text;
    end if;
    select l.label into lbl from lease_terms l where l.tenant_id = t.id and l.kind = 'rent'
      order by (l.start_date = t.contract_start) desc nulls last, l.start_date limit 1;
  elsif p_field = 'end' then
    return query select 'tenants', jsonb_build_object('name', t.name), 'lease_end', p_value::text;
    select l.label into lbl from lease_terms l where l.tenant_id = t.id and l.kind = 'rent'
      order by (p_value between l.start_date and l.end_date) desc nulls last, l.end_date desc limit 1;
  else
    raise exception 'unknown date field %', p_field;
  end if;
  select count(*) into n from lease_terms l where l.tenant_id = t.id and l.kind = 'rent' and l.label = lbl;
  if n = 1 then
    return query select 'lease_terms', jsonb_build_object('kind', 'rent', 'label', lbl, 'tenant', t.name), case when p_field = 'start' then 'start_date' else 'end_date' end, p_value::text;
  end if;
  for r in select distinct u.unit, u.store from units u where u.tenant = t.name or u.store = t.name loop
    return query select 'units', jsonb_build_object('unit', r.unit, 'store', r.store), case when p_field = 'start' then 'start_date' else 'end_date' end, p_value::text
      where p_field = 'end' or (select count(*) from units u where u.unit = r.unit and u.store = r.store) = 1;
  end loop;
  if p_field = 'start' then
    return query select 'units', jsonb_build_object('unit', u.unit, 'store', u.store), 'end_date', (p_value - 1)::text from units u where u.store = 'VACANT TO BE ' || t.name;
  end if;
  return query
    select 'unit_history', jsonb_build_object('unit', h.unit, 'store', h.store), case when p_field = 'start' then 'start_date' else 'end_date' end, p_value::text
    from unit_history h
    where h.store = t.name or h.store in (select u.store from units u where u.tenant = t.name)
    group by h.unit, h.store having count(*) = 1 and (t.contract_type is distinct from 'renewal' or p_field = 'end');
end $$;

create or replace function private.override_cond(p_target text, p_match jsonb) returns text language plpgsql stable set search_path to 'public' as $$
declare k text; v text; c text := 'true';
begin
  for k, v in select key, value from jsonb_each_text(p_match) loop
    c := c || case when p_target = 'lease_terms' and k = 'tenant'
      then format(' and tenant_id = (select id from public.tenants where name = %L)', v) else format(' and %I = %L', k, v) end;
  end loop;
  return c;
end $$;

-- Makes room in [p_start, p_end] for a new entry: older rows end the day before, start the day after, are split around it, or go.
-- Returns the rows as they were and the ids of split-off tails.
create or replace function private.make_room(p_table text, p_ids bigint[], p_start date, p_end date) returns jsonb
language plpgsql set search_path to 'public' as $$
declare old jsonb; tails jsonb; cols text;
begin
  if p_table not in ('special_terms', 'lease_terms') then raise exception 'bad table'; end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x where id = any($1)', p_table) into old using p_ids;
  execute format('delete from public.%I where id = any($1) and (start_date is null or start_date >= $2) and ($3 is null or (end_date is not null and end_date <= $3))', p_table) using p_ids, p_start, p_end;
  select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
    where table_schema = 'public' and table_name = p_table and column_name not in ('id', 'start_date', 'end_date');
  execute format('with t as (insert into public.%1$I (start_date, end_date, %2$s) select $3 + 1, end_date, %2$s from public.%1$I
    where id = any($1) and start_date < $2 and $3 is not null and (end_date is null or end_date > $3) returning id) select coalesce(jsonb_agg(id), ''[]'') from t', p_table, cols) into tails using p_ids, p_start, p_end;
  execute format('update public.%I set end_date = $2 - 1 where id = any($1) and start_date < $2', p_table) using p_ids, p_start;
  execute format('update public.%I set start_date = $3 + 1 where id = any($1) and (start_date is null or start_date >= $2)', p_table) using p_ids, p_start, p_end;
  return jsonb_build_object('old', old, 'tails', tails);
end $$;

-- p_changes: [{kind:'date',tenant_id,field,value} | {kind:'relief',tenant_id,type,applies_to,description,amount,start,end,replace:[ids]} | {kind:'terms',tenant_id,start,end,pct,min_rent}]
create or replace function public.save_document(p_token text, p_doc jsonb, p_changes jsonb) returns bigint
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  did bigint; c jsonb; r record; nm text; grp text; olds jsonb; targets jsonb; room jsonb; nid bigint; ids bigint[]; s date; e date;
  u_vals jsonb := '[]'; u_over jsonb := '[]'; u_groups jsonb := '[]'; u_new_st jsonb := '[]'; u_new_lt jsonb := '[]'; u_old_st jsonb := '[]'; u_old_lt jsonb := '[]';
  src text;
begin
  perform private.check_key(p_token);
  perform pg_advisory_xact_lock(hashtext('villaggio-documents'));
  if coalesce(p_doc->>'file_name', '') = '' then raise exception 'file name missing'; end if;
  insert into documents (file_name, sha, doc_type, doc_no, doc_date, tenants, summary, changes)
  values (p_doc->>'file_name', p_doc->>'sha', coalesce(p_doc->>'doc_type', 'other'), nullif(p_doc->>'doc_no', ''), nullif(p_doc->>'doc_date', '')::date, p_doc->>'tenants', p_doc->>'summary', p_changes)
  returning id into did;
  src := coalesce('No. ' || nullif(p_doc->>'doc_no', ''), p_doc->>'file_name') || coalesce(', ' || nullif(p_doc->>'doc_date', ''), '');

  for c in select value from jsonb_array_elements(p_changes) loop
    select name into nm from tenants where id = (c->>'tenant_id')::bigint;
    if nm is null then raise exception 'unknown tenant'; end if;
    if c->>'kind' = 'date' then
      if coalesce(c->>'value', '') = '' then raise exception 'date missing for %', nm; end if;
      grp := nm || ':' || (c->>'field');
      -- list every target before the first update moves them
      select coalesce(jsonb_agg(to_jsonb(d)), '[]') into targets from private.date_targets((c->>'tenant_id')::bigint, c->>'field', (c->>'value')::date) d;
      with gone as (delete from confirmed_overrides where group_key = grp returning *)
      select u_over || coalesce(jsonb_agg(to_jsonb(gone)), '[]') into u_over from gone;
      for r in select * from jsonb_to_recordset(targets) as x(target text, match jsonb, field text, value text) loop
        execute format('select coalesce(jsonb_agg(jsonb_build_object(''table'', %L::text, ''id'', id, ''field'', %L::text, ''old'', %I)), ''[]'') from public.%I where %s',
          r.target, r.field, r.field, r.target, private.override_cond(r.target, r.match)) into olds;
        u_vals := u_vals || olds;
        execute format('update public.%I set %I = %L where %s', r.target, r.field, r.value, private.override_cond(r.target, r.match));
        insert into confirmed_overrides (target, match, field, value, note, confirmed_on, group_key, document_id)
        values (r.target, r.match, r.field, r.value, 'Document ' || src, current_date, grp, did);
      end loop;
      u_groups := u_groups || to_jsonb(grp);
    elsif c->>'kind' = 'relief' then
      s := nullif(c->>'start', '')::date; e := nullif(c->>'end', '')::date;
      if coalesce(btrim(c->>'description'), '') = '' then raise exception 'describe the relief for %', nm; end if;
      if s is null then raise exception 'start date missing for %', nm; end if;
      if e < s then raise exception 'the end date is before the start date for %', nm; end if;
      if c->>'applies_to' not in ('rent', 'service_charge', 'both') then raise exception 'applies_to must be rent, service_charge or both'; end if;
      select coalesce(array_agg(st.id), '{}') into ids from special_terms st
        where st.id in (select value::bigint from jsonb_array_elements_text(coalesce(c->'replace', '[]'))) and st.tenant_id = (c->>'tenant_id')::bigint
          and not u_new_st @> to_jsonb(st.id);
      room := private.make_room('special_terms', ids, s, e);
      u_old_st := u_old_st || (room->'old'); u_new_st := u_new_st || (room->'tails');
      insert into special_terms (tenant_id, type, description, start_date, end_date, monthly_impact, source, notes, applies_to, scheme_details)
      values ((c->>'tenant_id')::bigint, coalesce(nullif(c->>'type', ''), 'rent_relief'), c->>'description', s, e, nullif(c->>'amount', '')::numeric, 'relief document', src, c->>'applies_to', nullif(c->>'scheme_details', ''))
      returning id into nid;
      u_new_st := u_new_st || to_jsonb(nid);
    elsif c->>'kind' = 'terms' then
      s := nullif(c->>'start', '')::date; e := nullif(c->>'end', '')::date;
      if s is null or e is null or e < s then raise exception 'check the start and end dates of the lease terms for %', nm; end if;
      for r in select 'percentage' as k, (c->>'pct')::numeric / 100 as pct, null::numeric as mn where nullif(c->>'pct', '') is not null
               union all select 'minimum', null, (c->>'min_rent')::numeric where nullif(c->>'min_rent', '') is not null loop
        select coalesce(array_agg(l.id), '{}') into ids from lease_terms l
          where l.tenant_id = (c->>'tenant_id')::bigint and l.kind = r.k and (l.start_date is null or l.start_date <= e) and (l.end_date is null or l.end_date >= s);
        room := private.make_room('lease_terms', ids, s, e);
        u_old_lt := u_old_lt || (room->'old'); u_new_lt := u_new_lt || (room->'tails');
        insert into lease_terms (tenant_id, kind, label, start_date, end_date, min_rent, rent_pct, text)
        values ((c->>'tenant_id')::bigint, r.k, null, s, e, r.mn, r.pct, case when r.k = 'percentage' then (r.pct * 100)::float8 || '% dari total penjualan bersih (' || src || ')' end)
        returning id into nid;
        u_new_lt := u_new_lt || to_jsonb(nid);
      end loop;
    else raise exception 'unknown change %', c->>'kind';
    end if;
  end loop;

  update documents set undo = jsonb_build_object('values', u_vals, 'overrides', u_over, 'groups', u_groups, 'new_special', u_new_st, 'new_terms', u_new_lt, 'old_special', u_old_st, 'old_terms', u_old_lt) where id = did;
  return did;
end $$;

create or replace function public.undo_document(p_token text, p_id bigint) returns bigint
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare d documents; r record; i int;
begin
  perform private.check_key(p_token);
  perform pg_advisory_xact_lock(hashtext('villaggio-documents'));
  select * into d from documents where id = p_id for update;
  if d.id is null or d.status <> 'saved' then raise exception 'this document is not saved any more'; end if;
  if jsonb_array_length(d.undo->'groups') > 0 and exists (select 1 from snapshots where uploaded_at > d.saved_at) then
    raise exception 'an Excel upload came after this document, so its dates can no longer be undone here';
  end if;
  if exists (select 1 from documents x where x.id > d.id and x.status = 'saved' and (
      exists (select 1 from jsonb_array_elements(x.undo->'groups') g where d.undo->'groups' @> g)
      or exists (select 1 from jsonb_array_elements((x.undo->'old_special')) g where d.undo->'new_special' @> (g->'id') or d.undo->'old_special' @> jsonb_build_array(jsonb_build_object('id', g->'id')))
      or exists (select 1 from jsonb_array_elements((x.undo->'old_terms')) g where d.undo->'new_terms' @> (g->'id') or d.undo->'old_terms' @> jsonb_build_array(jsonb_build_object('id', g->'id'))))) then
    raise exception 'a later document changed the same entry; undo that one first';
  end if;
  delete from confirmed_overrides where document_id = d.id;
  insert into confirmed_overrides select o.* from jsonb_populate_recordset(null::confirmed_overrides, d.undo->'overrides') o on conflict (id) do nothing;
  for i in reverse jsonb_array_length(d.undo->'values') - 1 .. 0 loop
    select x->>'table' as tb, (x->>'id')::bigint as id, x->>'field' as f, x->>'old' as o into r from (select d.undo->'values'->i as x) q;
    execute format('update public.%I set %I = %L where id = %s', r.tb, r.f, r.o, r.id);
  end loop;
  insert into private.special_terms_deleted (id, data) select st.id, to_jsonb(st) from special_terms st where d.undo->'new_special' @> to_jsonb(st.id) on conflict do nothing;
  delete from special_terms st where d.undo->'new_special' @> to_jsonb(st.id) or d.undo->'old_special' @> jsonb_build_array(jsonb_build_object('id', st.id));
  delete from lease_terms l where d.undo->'new_terms' @> to_jsonb(l.id) or d.undo->'old_terms' @> jsonb_build_array(jsonb_build_object('id', l.id));
  insert into special_terms overriding system value select o.* from jsonb_populate_recordset(null::special_terms, d.undo->'old_special') o;
  insert into lease_terms overriding system value select o.* from jsonb_populate_recordset(null::lease_terms, d.undo->'old_terms') o;
  update documents set status = 'undone', undone_at = now() where id = d.id;
  return d.id;
end $$;

-- What the upload page needs besides the public tables.
create or replace function public.document_context(p_token text) returns jsonb
language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  perform private.check_key(p_token);
  return jsonb_build_object(
    'documents', (select coalesce(jsonb_agg(to_jsonb(d) - 'undo' order by d.id desc), '[]') from (select * from documents order by id desc limit 200) d),
    'dates', (select coalesce(jsonb_object_agg(group_key, jsonb_build_object('value', value, 'note', note)), '{}') from confirmed_overrides
      where target = 'tenants' and field in ('first_opened', 'contract_start', 'lease_end')),
    'report_date', (select report_date from snapshots order by id desc limit 1));
end $$;

-- Dates where the Excel files disagree with a saved letter. is_new: the Excel value changed since the last upload, so ask again.
create or replace function private.excel_conflicts(p_payload jsonb) returns jsonb
language sql stable set search_path to 'public' as $$
  with last as (select max(id) id from snapshots),
  st as (select * from jsonb_to_recordset(p_payload->'stores') as s(store text, tenant text, first_opened date, contract_start date, lease_end date, status text)),
  rn as (select * from jsonb_to_recordset(p_payload->'renewals') as r(sheet text, store text, status text, end_now date, termination_date date, deal_date date, start_now date, start_new date, end_new date)),
  o as (
    select c.group_key, c.field, c.value::date as saved, c.note, c.match->>'name' as name,
      (select (to_jsonb(s)->>c.field)::date from st s where coalesce(s.tenant, s.store) = c.match->>'name' order by (s.status = 'active') desc limit 1) as excel,
      (select (to_jsonb(s)->>c.field)::date from snapshot_stores s, last where s.snapshot_id = last.id and coalesce(s.tenant, s.store) = c.match->>'name' order by (s.status = 'active') desc limit 1) as before
    from confirmed_overrides c where c.target = 'tenants' and c.field in ('first_opened', 'contract_start', 'lease_end')
    union all
    select c.group_key, c.field, c.value::date, c.note, c.match->>'store',
      (select (to_jsonb(r)->>c.field)::date from rn r where r.sheet = 'renewal' and r.store = c.match->>'store' and (c.match->>'status' is null or r.status = c.match->>'status') limit 1),
      (select (to_jsonb(r)->>c.field)::date from snapshot_renewals r, last where r.snapshot_id = last.id and r.sheet = 'renewal' and r.store = c.match->>'store' and (c.match->>'status' is null or r.status = c.match->>'status') limit 1)
    from confirmed_overrides c where c.target = 'renewal_log' and c.field in ('end_now', 'termination_date', 'deal_date', 'start_now', 'start_new', 'end_new'))
  select coalesce(jsonb_agg(jsonb_build_object('key', group_key, 'tenant', name, 'field', field, 'saved', saved, 'excel', excel, 'note', note,
    'is_new', excel is distinct from before) order by name, field), '[]')
  from o where excel is not null and excel <> saved
$$;

create or replace function public.check_upload(p_token text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  perform private.check_key(p_token);
  return private.excel_conflicts(p_payload);
end $$;

-- The weekly upload, after the user chose the Excel value for some dates: those saved dates are dropped first.
create or replace function public.ingest_with_choices(p_token text, p_payload jsonb, p_use_excel text[]) returns bigint
language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  perform private.check_key(p_token);
  insert into private.overrides_deleted (data) select to_jsonb(c) from confirmed_overrides c where c.group_key = any(p_use_excel);
  delete from confirmed_overrides where group_key = any(p_use_excel);
  return ingest_snapshot(p_token, p_payload);
end $$;
