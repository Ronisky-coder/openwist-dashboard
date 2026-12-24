-- Minimal stand-in for the parts of Supabase the migration depends on, so the SQL and its security rules
-- can be tested on plain PostgreSQL. Not used on a real Supabase project.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to authenticated, anon;
do $$ begin if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if; end $$;

-- Supabase grants every new table in public to anon, authenticated and service_role by default.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
grant usage on schema public to anon, authenticated;
-- A different app already living in the same project (same table name as one of ours, different shape).
create table if not exists public.project_docs (id uuid primary key default gen_random_uuid(), project_id uuid, user_id uuid, name text, content text, created_at timestamptz default now());
insert into public.project_docs (name, content) values ('legacy doc', 'keep me');
grant select on public.project_docs to anon, authenticated;
create or replace function public.is_member(o uuid) returns boolean language sql as $$ select true $$;
