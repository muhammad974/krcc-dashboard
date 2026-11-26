-- KRCC dashboard: run this ONCE in Supabase -> SQL Editor -> New query -> Run.
-- Safe to run again (it will not delete your data).

create table if not exists public.krcc_records (
  col        text   not null check (col in ('leads','services','projects','testimonials')),
  id         text   not null,
  seq        bigint generated always as identity,
  data       jsonb  not null,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
create index if not exists krcc_records_col_seq on public.krcc_records (col, seq desc);

create table if not exists public.krcc_kv (
  key        text primary key check (key in ('company','settings','activity')),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.krcc_counters (
  name text primary key,
  n    bigint not null default 0
);

-- Lock the tables: only the server (service_role key) can touch them.
alter table public.krcc_records  enable row level security;
alter table public.krcc_kv       enable row level security;
alter table public.krcc_counters enable row level security;
revoke all on public.krcc_records, public.krcc_kv, public.krcc_counters from anon, authenticated;

-- Everything the dashboard needs, in one call.
create or replace function public.krcc_get_all()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'leads',        coalesce((select jsonb_agg(data order by seq desc) from krcc_records where col = 'leads'),        '[]'::jsonb),
    'services',     coalesce((select jsonb_agg(data order by seq desc) from krcc_records where col = 'services'),     '[]'::jsonb),
    'projects',     coalesce((select jsonb_agg(data order by seq desc) from krcc_records where col = 'projects'),     '[]'::jsonb),
    'testimonials', coalesce((select jsonb_agg(data order by seq desc) from krcc_records where col = 'testimonials'), '[]'::jsonb),
    'company',  (select value from krcc_kv where key = 'company'),
    'settings', (select value from krcc_kv where key = 'settings'),
    'activity', (select value from krcc_kv where key = 'activity')
  );
$$;

-- Save changes from the dashboard (all-or-nothing, one transaction).
create or replace function public.krcc_sync(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  -- newest first in the dashboard: insert the first item last so it gets the highest seq
  for r in
    select e->>'col' as col, e->'rec' as rec
    from jsonb_array_elements(coalesce(p->'upserts', '[]'::jsonb)) with ordinality as t(e, ord)
    order by ord desc
  loop
    insert into krcc_records (col, id, data)
    values (r.col, r.rec->>'id', r.rec)
    on conflict (col, id) do update set data = excluded.data, updated_at = now();
  end loop;

  for r in
    select e->>'col' as col, e->>'id' as id
    from jsonb_array_elements(coalesce(p->'deletes', '[]'::jsonb)) as e
  loop
    delete from krcc_records where col = r.col and id = r.id;
  end loop;

  for r in select key, value from jsonb_each(coalesce(p->'kv', '{}'::jsonb)) loop
    insert into krcc_kv (key, value) values (r.key, r.value)
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end loop;
end;
$$;

-- Add a lead that came from the website form; returns its id (W-1001, W-1002, ...).
create or replace function public.krcc_add_web_lead(p jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_n bigint; v_id text;
begin
  insert into krcc_counters (name, n) values ('web', 1)
  on conflict (name) do update set n = krcc_counters.n + 1
  returning krcc_counters.n into v_n;
  v_id := 'W-' || (1000 + v_n);
  insert into krcc_records (col, id, data)
  values ('leads', v_id, p || jsonb_build_object('id', v_id));
  return v_id;
end;
$$;

-- Only the server may call these functions.
revoke all on function public.krcc_get_all()            from public, anon, authenticated;
revoke all on function public.krcc_sync(jsonb)          from public, anon, authenticated;
revoke all on function public.krcc_add_web_lead(jsonb)  from public, anon, authenticated;
grant execute on function public.krcc_get_all()           to service_role;
grant execute on function public.krcc_sync(jsonb)         to service_role;
grant execute on function public.krcc_add_web_lead(jsonb) to service_role;


-- =====================================================================
-- WEBSITE EDITOR (added in version 3): content the admin edits for the public website
-- =====================================================================
create table if not exists public.krcc_site (
  key        text primary key check (key in ('texts','divisions','services','materials','projects','vendors','slides','media','contact')),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.krcc_site enable row level security;
revoke all on public.krcc_site from anon, authenticated;

-- everything the website needs in one call
create or replace function public.krcc_site_get()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from krcc_site;
$$;

-- save one section (p_value = null removes it, so the website goes back to its built-in content)
create or replace function public.krcc_site_set(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_value is null or p_value = 'null'::jsonb then
    delete from krcc_site where key = p_key;
  else
    insert into krcc_site (key, value) values (p_key, p_value)
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
end;
$$;

revoke all on function public.krcc_site_get()            from public, anon, authenticated;
revoke all on function public.krcc_site_set(text, jsonb) from public, anon, authenticated;
grant execute on function public.krcc_site_get()            to service_role;
grant execute on function public.krcc_site_set(text, jsonb) to service_role;

-- public storage bucket for images/PDF uploaded from the dashboard (anyone can VIEW a file, only the server can upload)
insert into storage.buckets (id, name, public)
values ('site-media', 'site-media', true)
on conflict (id) do update set public = true;


-- =====================================================================
-- CERTIFICATES (added in version 4): lets the dashboard add / remove certificates on the website
-- Run this part once (safe to repeat).
-- =====================================================================
alter table public.krcc_site drop constraint if exists krcc_site_key_check;
alter table public.krcc_site add constraint krcc_site_key_check
  check (key in ('texts','divisions','services','materials','projects','vendors','slides','media','contact','certificates'));
