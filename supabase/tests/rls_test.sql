\set ON_ERROR_STOP on
-- Run against a scratch database after stubs.sql and the migration. Every check raises on failure.
create schema if not exists t;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
create or replace function t.as_user(uid uuid, em text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'email', em)::text, false);
  execute 'set role authenticated';
end $$;
create or replace function t.as_anon() returns void language plpgsql as $$
begin reset role; perform set_config('request.jwt.claims', '', false); execute 'set role anon'; end $$;
create or replace function t.fails(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

grant usage on schema t to public; grant execute on all functions in schema t to public;
reset role;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@openwist.com', now()),
  ('00000000-0000-0000-0000-00000000000b', 'bob@openwist.com', null),
  ('00000000-0000-0000-0000-00000000000c', 'carol@openwist.com', now()),
  ('00000000-0000-0000-0000-00000000000d', 'dave@other.com', now());
select set_config('t.org', '', false);

do $$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; B uuid := '00000000-0000-0000-0000-00000000000b';
        C uuid := '00000000-0000-0000-0000-00000000000c'; D uuid := '00000000-0000-0000-0000-00000000000d';
        o uuid; o2 uuid; r jsonb; n int; chat_b uuid; chat_c uuid;
begin
  -- organisation and invites
  perform t.as_user(A, 'alice@openwist.com');
  o := public.owm_create_org('Openwist');
  perform set_config('t.org', o::text, false);
  perform t.ok(public.owm_role_in(o) = 'owner', 'creator becomes owner');
  insert into public.owm_invites (org_id, email, role, invited_by) values (o, 'bob@openwist.com', 'viewer', A), (o, 'carol@openwist.com', 'editor', A);
  perform t.as_user(B, 'bob@openwist.com');
  perform t.ok(public.owm_accept_invites() = 0, 'unconfirmed email cannot claim an invite');
  reset role; update auth.users set email_confirmed_at = now() where id = B;
  perform t.as_user(B, 'bob@openwist.com');
  n := public.owm_accept_invites();
  perform t.ok(n = 1 and public.owm_role_in(o) = 'viewer', 'confirmed email joins as the invited role');
  perform t.as_user(C, 'carol@openwist.com'); perform public.owm_accept_invites();
  perform t.ok(public.owm_role_in(o) = 'editor', 'editor joins');
  perform t.as_user(B, 'bob@openwist.com');
  perform t.ok(t.fails(format('insert into public.owm_invites (org_id,email,role,invited_by) values (%L,%L,%L,%L)', o, 'x@y.com', 'admin', B)), 'viewer cannot invite');
  perform t.as_user(D, 'dave@other.com');
  perform t.ok(t.fails(format('insert into public.owm_invites (org_id,email,role,invited_by) values (%L,%L,%L,%L)', o, 'x@y.com', 'admin', D)), 'outsider cannot invite');
  perform t.ok((select count(*) from public.owm_members where org_id = o) = 0, 'outsider sees no members');
  perform t.ok((select count(*) from public.owm_orgs) = 0, 'outsider sees no organisations');

  -- documents and conflict detection
  perform t.as_user(A, 'alice@openwist.com');
  r := public.owm_save_doc(o, 'inputs:global', '{"dso":45}', 0); perform t.ok((r->>'ok')::boolean and (r->>'version')::int = 1, 'owner creates a doc at version 1');
  r := public.owm_save_doc(o, 'inputs:global', '{"dso":50}', 1); perform t.ok((r->>'ok')::boolean and (r->>'version')::int = 2, 'owner updates to version 2');
  r := public.owm_save_doc(o, 'inputs:global', '{"dso":99}', 0); perform t.ok((r->>'conflict')::boolean and (r->>'version')::int = 2, 'creating an existing key is a conflict');
  perform t.as_user(C, 'carol@openwist.com');
  r := public.owm_save_doc(o, 'inputs:global', '{"dso":60}', 1);
  perform t.ok((r->>'conflict')::boolean and (r->'data'->>'dso')::int = 50 and (r->>'version')::int = 2, 'a stale edit is refused and returns the current data');
  r := public.owm_save_doc(o, 'inputs:global', '{"dso":60}', 2); perform t.ok((r->>'ok')::boolean and (r->>'version')::int = 3, 'editor saves with the right version');
  r := public.owm_save_doc(o, 'actual:2027-01', '{"exa":1}', 5); perform t.ok((r->>'conflict')::boolean, 'expecting a version of a missing key is a conflict');
  perform t.as_user(B, 'bob@openwist.com');
  r := public.owm_save_doc(o, 'inputs:global', '{"dso":1}', 3); perform t.ok(r->>'error' = 'forbidden', 'viewer cannot save');
  perform t.ok((select count(*) from public.owm_project_docs where org_id = o) = 1, 'viewer can read documents');
  perform t.ok(t.fails(format('insert into public.owm_project_docs (org_id,key,data) values (%L,%L,%L)', o, 'x', '{}')), 'no direct inserts into documents');
  perform t.ok(t.fails(format('update public.owm_project_docs set data = %L where org_id = %L', '{}', o)), 'no direct updates to documents');
  perform t.as_user(D, 'dave@other.com');
  r := public.owm_save_doc(o, 'inputs:global', '{"dso":1}', 3); perform t.ok(r->>'error' = 'forbidden', 'outsider cannot save into another organisation');
  perform t.ok((select count(*) from public.owm_project_docs) = 0, 'outsider cannot read documents');
  perform t.as_user(C, 'carol@openwist.com');
  r := public.owm_delete_doc(o, 'inputs:global', 1); perform t.ok((r->>'conflict')::boolean, 'delete with a stale version is refused');
  r := public.owm_delete_doc(o, 'inputs:global', 3); perform t.ok((r->>'ok')::boolean and (select count(*) from public.owm_project_docs) = 0, 'delete with the right version works');

  -- audit trail is append-only and cannot be forged
  perform t.ok(t.fails(format('insert into public.owm_audit_log (org_id,user_id,area,field) values (%L,%L,%L,%L)', o, A, 'x', 'y')), 'cannot write an audit entry as someone else');
  insert into public.owm_audit_log (org_id, user_id, user_email, area, field, from_val, to_val) values (o, C, 'carol@openwist.com', 'Assumptions', 'DSO', '45', '60');
  perform t.ok(t.fails('update public.owm_audit_log set field = ''x'''), 'audit entries cannot be edited');
  perform t.ok(t.fails('delete from public.owm_audit_log'), 'audit entries cannot be deleted');
  perform t.as_user(B, 'bob@openwist.com');
  perform t.ok((select count(*) from public.owm_audit_log) = 1, 'viewer can read the audit trail');
  perform t.ok(t.fails(format('insert into public.owm_audit_log (org_id,user_id,area,field) values (%L,%L,%L,%L)', o, B, 'x', 'y')), 'viewer cannot write audit entries');

  -- versions
  perform t.as_user(C, 'carol@openwist.com');
  insert into public.owm_versions (org_id, client_id, label, created_by, snapshot) values (o, 'v1', 'Approved', C, '{}');
  delete from public.owm_versions; get diagnostics n = row_count; perform t.ok(n = 0, 'editor cannot delete versions');
  perform t.as_user(A, 'alice@openwist.com');
  delete from public.owm_versions; get diagnostics n = row_count; perform t.ok(n = 1, 'owner can delete versions');

  -- Exa chats: private to the author, readable by admins
  perform t.as_user(B, 'bob@openwist.com');
  insert into public.owm_exa_chats (org_id, user_id, title) values (o, B, 'Bob chat') returning id into chat_b;
  insert into public.owm_exa_messages (chat_id, org_id, user_id, role, content) values (chat_b, o, B, 'user', 'what is our cash?');
  perform t.ok((select count(*) from public.owm_exa_messages) = 1, 'a viewer can keep their own chats');
  perform t.as_user(C, 'carol@openwist.com');
  insert into public.owm_exa_chats (org_id, user_id, title) values (o, C, 'Carol chat') returning id into chat_c;
  perform t.ok((select count(*) from public.owm_exa_chats where id = chat_b) = 0, 'an editor cannot read another member''s chat');
  perform t.ok((select count(*) from public.owm_exa_messages where chat_id = chat_b) = 0, 'an editor cannot read another member''s messages');
  perform t.ok(t.fails(format('insert into public.owm_exa_messages (chat_id,org_id,user_id,role,content) values (%L,%L,%L,%L,%L)', chat_b, o, C, 'user', 'injected')), 'cannot add messages to someone else''s chat');
  perform t.ok(t.fails(format('insert into public.owm_exa_chats (org_id,user_id,title) values (%L,%L,%L)', o, B, 'forged')), 'cannot create a chat as someone else');
  perform t.as_user(A, 'alice@openwist.com');
  perform t.ok((select count(*) from public.owm_exa_chats) = 2 and (select count(*) from public.owm_exa_messages) = 1, 'the owner can read all chats');
  perform t.as_user(D, 'dave@other.com');
  perform t.ok((select count(*) from public.owm_exa_chats) = 0, 'an outsider reads no chats');

  -- roles
  perform t.as_user(A, 'alice@openwist.com');
  perform public.owm_set_member_role(o, C, 'admin'); perform t.ok(public.owm_role_in(o) = 'owner' and (select role from public.owm_members where user_id = C) = 'admin', 'owner promotes an editor to admin');
  perform t.as_user(C, 'carol@openwist.com');
  perform t.ok(t.fails(format('select public.owm_set_member_role(%L,%L,%L)', o, B, 'owner')), 'an admin cannot create an owner');
  perform t.ok(t.fails(format('select public.owm_remove_member(%L,%L)', o, A)), 'an admin cannot remove an owner');
  perform public.owm_set_member_role(o, B, 'editor'); perform t.ok((select role from public.owm_members where user_id = B) = 'editor', 'an admin can change a viewer to editor');
  perform t.as_user(B, 'bob@openwist.com');
  perform t.ok(t.fails(format('select public.owm_set_member_role(%L,%L,%L)', o, B, 'admin')), 'a member cannot promote themselves');
  perform t.as_user(A, 'alice@openwist.com');
  perform t.ok(t.fails(format('select public.owm_set_member_role(%L,%L,%L)', o, A, 'admin')), 'the last owner cannot be demoted');
  perform t.ok(t.fails(format('select public.owm_remove_member(%L,%L)', o, A)), 'the last owner cannot leave');
  perform t.as_user(B, 'bob@openwist.com'); perform public.owm_remove_member(o, B);
  perform t.ok(not public.owm_is_member(o), 'a member can leave');

  -- anonymous visitors and isolation between organisations
  perform t.as_anon();
  perform t.ok(t.fails('select * from public.owm_project_docs'), 'anonymous cannot read documents');
  perform t.ok(t.fails(format('select public.owm_save_doc(%L,%L,%L,0)', o, 'x', '{}')), 'anonymous cannot call save_doc');
  perform t.as_user(D, 'dave@other.com');
  o2 := public.owm_create_org('Other Ltd'); r := public.owm_save_doc(o2, 'k', '{"a":1}', 0);
  perform t.ok((r->>'ok')::boolean, 'a second organisation works independently');
  r := public.owm_save_doc(o, 'k', '{"a":1}', 0); perform t.ok(r->>'error' = 'forbidden', 'and cannot write into the first');
  perform t.as_user(A, 'alice@openwist.com');
  perform t.ok((select count(*) from public.owm_project_docs where org_id = o2) = 0, 'the first organisation cannot see the second''s data');
  reset role;
end $$;

-- coexistence: the other app's table and function are untouched
do $$ begin
  perform t.ok((select count(*) from public.project_docs where name = 'legacy doc') = 1, 'the other app''s table and data are untouched');
  perform t.ok(has_table_privilege('anon', 'public.project_docs', 'select'), 'the other app''s anonymous access is not revoked');
  perform t.ok(public.is_member('00000000-0000-0000-0000-000000000001'::uuid), 'the other app''s function is not replaced');
  perform t.ok(not has_table_privilege('anon', 'public.owm_project_docs', 'select'), 'this app''s tables are closed to anonymous visitors');
  perform t.ok(not has_table_privilege('authenticated', 'public.owm_project_docs', 'insert'), 'direct inserts are not granted even though Supabase grants new tables by default');
  perform t.ok(not has_function_privilege('anon', 'public.owm_save_doc(uuid,text,jsonb,integer)', 'execute'), 'anonymous visitors cannot run this app''s functions');
end $$;
