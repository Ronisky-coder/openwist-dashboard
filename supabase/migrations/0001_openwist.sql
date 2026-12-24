-- Openwist Management Dashboard: shared workspace schema for Supabase.
-- Run once in the Supabase SQL editor (or `supabase db push`). Safe to re-run.
-- Every object this app creates is prefixed owm_ so it can share a Supabase project with other apps.
-- It never alters or revokes anything it did not create.
-- Security model: every table has row-level security. Clients never write project data directly;
-- they call save_doc / delete_doc, which check the caller's role and detect edit conflicts.

create table if not exists public.owm_orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.owm_members (
  org_id uuid not null references public.owm_orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists owm_members_user_idx on public.owm_members (user_id);

create table if not exists public.owm_invites (
  org_id uuid not null references public.owm_orgs(id) on delete cascade,
  email text not null check (email = lower(email)),
  role text not null check (role in ('admin', 'editor', 'viewer')),
  invited_by uuid,
  created_at timestamptz not null default now(),
  primary key (org_id, email)
);

-- One row per piece of project data (inputs group, month of actuals, register row, report, ...).
create table if not exists public.owm_project_docs (
  org_id uuid not null references public.owm_orgs(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 200),
  data jsonb not null,
  version integer not null default 1,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (org_id, key)
);

create table if not exists public.owm_audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.owm_orgs(id) on delete cascade,
  user_id uuid not null,
  user_email text,
  ts timestamptz not null default now(),
  area text not null,
  field text not null,
  from_val text,
  to_val text
);
create index if not exists owm_audit_org_ts_idx on public.owm_audit_log (org_id, ts desc);

create table if not exists public.owm_versions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.owm_orgs(id) on delete cascade,
  client_id text not null,
  label text not null,
  approver text,
  change_log text,
  created_by uuid,
  created_at timestamptz not null default now(),
  snapshot jsonb not null,
  unique (org_id, client_id)
);

create table if not exists public.owm_exa_chats (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.owm_orgs(id) on delete cascade,
  user_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists owm_exa_chats_user_idx on public.owm_exa_chats (org_id, user_id, updated_at desc);

create table if not exists public.owm_exa_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.owm_exa_chats(id) on delete cascade,
  org_id uuid not null references public.owm_orgs(id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 100000),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists owm_exa_messages_chat_idx on public.owm_exa_messages (chat_id, created_at);

-- ---------- helpers (security definer so policies can read members without recursion) ----------
create or replace function public.owm_role_in(o uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.owm_members where org_id = o and user_id = auth.uid()
$$;
create or replace function public.owm_is_member(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.owm_members where org_id = o and user_id = auth.uid())
$$;
create or replace function public.owm_can_write(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.owm_role_in(o) in ('owner', 'admin', 'editor'), false)
$$;
create or replace function public.owm_is_admin(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.owm_role_in(o) in ('owner', 'admin'), false)
$$;

-- ---------- row-level security ----------
alter table public.owm_orgs enable row level security;
alter table public.owm_members enable row level security;
alter table public.owm_invites enable row level security;
alter table public.owm_project_docs enable row level security;
alter table public.owm_audit_log enable row level security;
alter table public.owm_versions enable row level security;
alter table public.owm_exa_chats enable row level security;
alter table public.owm_exa_messages enable row level security;

drop policy if exists orgs_select on public.owm_orgs;
create policy orgs_select on public.owm_orgs for select to authenticated using (public.owm_is_member(id));
drop policy if exists orgs_update on public.owm_orgs;
create policy orgs_update on public.owm_orgs for update to authenticated using (public.owm_is_admin(id)) with check (public.owm_is_admin(id));

drop policy if exists members_select on public.owm_members;
create policy members_select on public.owm_members for select to authenticated using (public.owm_is_member(org_id));

drop policy if exists invites_select on public.owm_invites;
create policy invites_select on public.owm_invites for select to authenticated using (public.owm_is_admin(org_id));
drop policy if exists invites_insert on public.owm_invites;
create policy invites_insert on public.owm_invites for insert to authenticated with check (public.owm_is_admin(org_id) and invited_by = auth.uid());
drop policy if exists invites_delete on public.owm_invites;
create policy invites_delete on public.owm_invites for delete to authenticated using (public.owm_is_admin(org_id));

drop policy if exists docs_select on public.owm_project_docs;
create policy docs_select on public.owm_project_docs for select to authenticated using (public.owm_is_member(org_id));
-- no insert/update/delete policies: writes go through save_doc / delete_doc

drop policy if exists audit_select on public.owm_audit_log;
create policy audit_select on public.owm_audit_log for select to authenticated using (public.owm_is_member(org_id));
drop policy if exists audit_insert on public.owm_audit_log;
create policy audit_insert on public.owm_audit_log for insert to authenticated with check (public.owm_can_write(org_id) and user_id = auth.uid());
-- no update/delete policy: the audit trail is append-only

drop policy if exists versions_select on public.owm_versions;
create policy versions_select on public.owm_versions for select to authenticated using (public.owm_is_member(org_id));
drop policy if exists versions_insert on public.owm_versions;
create policy versions_insert on public.owm_versions for insert to authenticated with check (public.owm_can_write(org_id) and created_by = auth.uid());
drop policy if exists versions_delete on public.owm_versions;
create policy versions_delete on public.owm_versions for delete to authenticated using (public.owm_is_admin(org_id));

-- Chats are private to their author; owners and admins can also read them (governance).
drop policy if exists chats_select on public.owm_exa_chats;
create policy chats_select on public.owm_exa_chats for select to authenticated using (public.owm_is_member(org_id) and (user_id = auth.uid() or public.owm_is_admin(org_id)));
drop policy if exists chats_insert on public.owm_exa_chats;
create policy chats_insert on public.owm_exa_chats for insert to authenticated with check (public.owm_is_member(org_id) and user_id = auth.uid());
drop policy if exists chats_update on public.owm_exa_chats;
create policy chats_update on public.owm_exa_chats for update to authenticated using (user_id = auth.uid() and public.owm_is_member(org_id)) with check (user_id = auth.uid());
drop policy if exists chats_delete on public.owm_exa_chats;
create policy chats_delete on public.owm_exa_chats for delete to authenticated using (public.owm_is_member(org_id) and (user_id = auth.uid() or public.owm_is_admin(org_id)));

drop policy if exists msgs_select on public.owm_exa_messages;
create policy msgs_select on public.owm_exa_messages for select to authenticated using (public.owm_is_member(org_id) and (user_id = auth.uid() or public.owm_is_admin(org_id)));
drop policy if exists msgs_insert on public.owm_exa_messages;
create policy msgs_insert on public.owm_exa_messages for insert to authenticated with check (
  public.owm_is_member(org_id) and user_id = auth.uid()
  and exists (select 1 from public.owm_exa_chats c where c.id = chat_id and c.org_id = owm_exa_messages.org_id and c.user_id = auth.uid()));
drop policy if exists msgs_delete on public.owm_exa_messages;
create policy msgs_delete on public.owm_exa_messages for delete to authenticated using (public.owm_is_member(org_id) and (user_id = auth.uid() or public.owm_is_admin(org_id)));

-- ---------- privileges: only on this app's own tables ----------
-- (Supabase grants new tables to anon and authenticated by default; start from nothing, then grant what is needed.)
revoke all on public.owm_orgs, public.owm_members, public.owm_invites, public.owm_project_docs, public.owm_audit_log,
  public.owm_versions, public.owm_exa_chats, public.owm_exa_messages from anon, authenticated;
grant select on public.owm_orgs, public.owm_members, public.owm_project_docs, public.owm_invites to authenticated;
grant update (name) on public.owm_orgs to authenticated;
grant insert, delete on public.owm_invites to authenticated;
grant select, insert on public.owm_audit_log to authenticated;
grant select, insert, delete on public.owm_versions to authenticated;
grant select, insert, update, delete on public.owm_exa_chats to authenticated;
grant select, insert, delete on public.owm_exa_messages to authenticated;

-- ---------- functions the app calls ----------
create or replace function public.owm_create_org(org_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o uuid; em text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  em := lower(coalesce(auth.jwt() ->> 'email', ''));
  insert into public.owm_orgs (name) values (trim(org_name)) returning id into o;
  insert into public.owm_members (org_id, user_id, email, role) values (o, auth.uid(), em, 'owner');
  return o;
end $$;

-- Joins the caller to every org that invited their (confirmed) email address.
create or replace function public.owm_accept_invites() returns integer
language plpgsql security definer set search_path = public, auth as $$
declare n integer := 0; r record; em text; confirmed timestamptz;
begin
  if auth.uid() is null then return 0; end if;
  select lower(u.email), u.email_confirmed_at into em, confirmed from auth.users u where u.id = auth.uid();
  if em is null or confirmed is null then return 0; end if;
  for r in select * from public.owm_invites where email = em loop
    insert into public.owm_members (org_id, user_id, email, role) values (r.org_id, auth.uid(), em, r.role) on conflict do nothing;
    delete from public.owm_invites where org_id = r.org_id and email = r.email;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.owm_set_member_role(o uuid, target uuid, new_role text) returns void
language plpgsql security definer set search_path = public as $$
declare me text := public.owm_role_in(o); cur text; owners integer;
begin
  if me not in ('owner', 'admin') then raise exception 'forbidden'; end if;
  if new_role not in ('owner', 'admin', 'editor', 'viewer') then raise exception 'bad role'; end if;
  select role into cur from public.owm_members where org_id = o and user_id = target;
  if cur is null then raise exception 'not a member'; end if;
  if (new_role = 'owner' or cur = 'owner') and me <> 'owner' then raise exception 'only an owner can change owners'; end if;
  if cur = 'owner' and new_role <> 'owner' then
    select count(*) into owners from public.owm_members where org_id = o and role = 'owner';
    if owners <= 1 then raise exception 'an organisation needs at least one owner'; end if;
  end if;
  update public.owm_members set role = new_role where org_id = o and user_id = target;
end $$;

create or replace function public.owm_remove_member(o uuid, target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me text := public.owm_role_in(o); cur text; owners integer;
begin
  if me is null then raise exception 'forbidden'; end if;
  if target <> auth.uid() and me not in ('owner', 'admin') then raise exception 'forbidden'; end if;
  select role into cur from public.owm_members where org_id = o and user_id = target;
  if cur is null then return; end if;
  if cur = 'owner' then
    if me <> 'owner' then raise exception 'only an owner can remove an owner'; end if;
    select count(*) into owners from public.owm_members where org_id = o and role = 'owner';
    if owners <= 1 then raise exception 'an organisation needs at least one owner'; end if;
  end if;
  delete from public.owm_members where org_id = o and user_id = target;
end $$;

-- Optimistic-concurrency save. expected = 0 means "this key must not exist yet".
create or replace function public.owm_save_doc(o uuid, k text, new_data jsonb, expected integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cur public.owm_project_docs; newv integer;
begin
  if auth.uid() is null or not public.owm_can_write(o) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if octet_length(new_data::text) > 4000000 then return jsonb_build_object('ok', false, 'error', 'too_large'); end if;
  select * into cur from public.owm_project_docs where org_id = o and key = k for update;
  if not found then
    if expected <> 0 then return jsonb_build_object('ok', false, 'conflict', true, 'version', 0, 'data', null); end if;
    begin
      insert into public.owm_project_docs (org_id, key, data, version, updated_by) values (o, k, new_data, 1, auth.uid());
      return jsonb_build_object('ok', true, 'version', 1);
    exception when unique_violation then
      select * into cur from public.owm_project_docs where org_id = o and key = k;
      return jsonb_build_object('ok', false, 'conflict', true, 'version', cur.version, 'data', cur.data);
    end;
  end if;
  if cur.version <> expected then return jsonb_build_object('ok', false, 'conflict', true, 'version', cur.version, 'data', cur.data); end if;
  newv := cur.version + 1;
  update public.owm_project_docs set data = new_data, version = newv, updated_by = auth.uid(), updated_at = now() where org_id = o and key = k;
  return jsonb_build_object('ok', true, 'version', newv);
end $$;

create or replace function public.owm_delete_doc(o uuid, k text, expected integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cur public.owm_project_docs;
begin
  if auth.uid() is null or not public.owm_can_write(o) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into cur from public.owm_project_docs where org_id = o and key = k for update;
  if not found then return jsonb_build_object('ok', true, 'version', 0); end if;
  if cur.version <> expected then return jsonb_build_object('ok', false, 'conflict', true, 'version', cur.version, 'data', cur.data); end if;
  delete from public.owm_project_docs where org_id = o and key = k;
  return jsonb_build_object('ok', true, 'version', 0);
end $$;

revoke all on function public.owm_role_in(uuid), public.owm_is_member(uuid), public.owm_can_write(uuid), public.owm_is_admin(uuid),
  public.owm_create_org(text), public.owm_accept_invites(), public.owm_set_member_role(uuid, uuid, text),
  public.owm_remove_member(uuid, uuid), public.owm_save_doc(uuid, text, jsonb, integer), public.owm_delete_doc(uuid, text, integer) from public, anon;
grant execute on function public.owm_role_in(uuid), public.owm_is_member(uuid), public.owm_can_write(uuid), public.owm_is_admin(uuid),
  public.owm_create_org(text), public.owm_accept_invites(), public.owm_set_member_role(uuid, uuid, text),
  public.owm_remove_member(uuid, uuid), public.owm_save_doc(uuid, text, jsonb, integer), public.owm_delete_doc(uuid, text, integer) to authenticated;

-- Live updates between machines (Supabase Realtime). Row-level security applies to who receives them.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.owm_project_docs; exception when duplicate_object then null; end;
  end if;
end $$;
