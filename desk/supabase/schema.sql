-- Motorwise Desk: Supabase schema
-- Run this once in Supabase: SQL Editor > New query > paste > Run.
-- Every app table stores its fields in a JSON "data" column, so new fields never need a migration.

create extension if not exists pgcrypto;

-- Who may use the app. Add exactly the two of you (see SETUP.md step 3).
create table if not exists team_members (
  email text primary key,
  name  text not null,
  role  text not null default 'admin'
);

create or replace function is_team() returns boolean language sql stable security definer as $$
  select exists (select 1 from team_members where lower(email) = lower(auth.jwt() ->> 'email'));
$$;

do $$
declare t text;
begin
  foreach t in array array['cars','photos','leads','viewings','transactions','customers','handovers','issues','templates','settings','notes','audit','push_subscriptions']
  loop
    execute format('create table if not exists %I (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), updated_at timestamptz, data jsonb not null default ''{}''::jsonb)', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists team_all on %I', t);
    execute format('create policy team_all on %I for all to authenticated using (is_team()) with check (is_team())', t);
    begin execute format('alter publication supabase_realtime add table %I', t); exception when duplicate_object then null; end;
  end loop;
end $$;

-- Issued handover packs are permanent: no updates or deletes once written.
drop policy if exists team_all on issues;
drop policy if exists issues_read on issues;
drop policy if exists issues_insert on issues;
create policy issues_read   on issues for select to authenticated using (is_team());
create policy issues_insert on issues for insert to authenticated with check (is_team());

-- Audit log is append-only.
drop policy if exists team_all on audit;
drop policy if exists audit_read on audit;
drop policy if exists audit_insert on audit;
create policy audit_read   on audit for select to authenticated using (is_team());
create policy audit_insert on audit for insert to authenticated with check (is_team());

-- Invoice numbers: one atomic counter, so two phones can never issue the same number.
create table if not exists counters (name text primary key, value int not null);
alter table counters enable row level security;
insert into counters(name,value) values ('invoice',1001) on conflict do nothing;

create or replace function next_invoice_number() returns text language plpgsql security definer as $$
declare n int; prefix text;
begin
  if not is_team() then raise exception 'not allowed'; end if;
  update counters set value = value + 1 where name = 'invoice' returning value - 1 into n;
  select coalesce((select data->>'invoice_prefix' from settings limit 1),'MW') into prefix;
  return prefix || '-' || n;
end $$;

-- Private file storage (photos, receipts, signatures, PDFs). Nothing is public.
insert into storage.buckets (id, name, public) values ('private','private', false) on conflict do nothing;
drop policy if exists team_files on storage.objects;
create policy team_files on storage.objects for all to authenticated
  using (bucket_id = 'private' and is_team()) with check (bucket_id = 'private' and is_team());

-- Uploaded files are never overwritten by the app (upsert is off), which keeps issued PDFs exact.

-- Field-level updates: merge only the changed fields, so two phones editing the same record don't overwrite each other.
create or replace function patch_row(tbl text, row_id uuid, patch jsonb) returns jsonb language plpgsql security invoker as $$
declare r jsonb;
begin
  if tbl not in ('cars','photos','leads','viewings','transactions','customers','handovers','templates','settings','notes','push_subscriptions') then
    raise exception 'table not editable';
  end if;
  execute format('update %I set data = data || $1, updated_at = now() where id = $2 returning to_jsonb(%I.*)', tbl, tbl) into r using patch, row_id;
  return r;
end $$;
