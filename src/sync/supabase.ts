import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { DocChange, DocRow, RemoteAudit, RemoteVersion, SaveResult, SyncBackend } from './types';
import type { SyncConfig } from '../platform';

export interface AuthStorage { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void>; removeItem(k: string): Promise<void> }
export type Role = 'owner' | 'admin' | 'editor' | 'viewer';
export interface OrgInfo { id: string; name: string; role: Role }
export interface MemberInfo { user_id: string; email: string; role: Role }
export interface InviteInfo { email: string; role: Exclude<Role, 'owner'> }

const NET = /fetch|network|timeout|offline|ECONN|ENOTFOUND|socket|Load failed/i;
/** Normalise any failure into something the sync engine understands: a NetworkError (go offline, retry) or a plain error. */
function fail(e: { message?: string; name?: string; status?: number } | null | undefined, what: string): never {
  const msg = e?.message ?? 'unknown error';
  if (!e?.status || e.status === 0 || NET.test(msg) || /Retryable/.test(e?.name ?? '')) throw Object.assign(new Error(`${what}: ${msg}`), { name: 'NetworkError' });
  throw new Error(`${what}: ${msg}`);
}
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export interface WorkspaceLike {
  client?: SupabaseClient;
  session(): Promise<Session | null>; onAuth(cb: (s: Session | null) => void): () => void;
  signIn(email: string, password: string): Promise<Session | null>; signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }>; signOut(): Promise<void>;
  myOrgs(): Promise<OrgInfo[]>; createOrg(name: string): Promise<string>; acceptInvites(): Promise<number>;
  members(org: string): Promise<MemberInfo[]>; invites(org: string): Promise<InviteInfo[]>; invite(org: string, email: string, role: InviteInfo['role'], me: string): Promise<void>;
  cancelInvite(org: string, email: string): Promise<void>; setRole(org: string, user: string, role: Role): Promise<void>; removeMember(org: string, user: string): Promise<void>;
  backend(userId: string): SyncBackend;
}

export class Workspace implements WorkspaceLike {
  readonly client: SupabaseClient;
  constructor(cfg: SyncConfig, storage: AuthStorage) {
    this.client = createClient(cfg.url, cfg.publishableKey, { auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  }
  async session(): Promise<Session | null> { const { data } = await this.client.auth.getSession(); return data.session; }
  onAuth(cb: (s: Session | null) => void) { const { data } = this.client.auth.onAuthStateChange((_e, s) => cb(s)); return () => data.subscription.unsubscribe(); }
  async signIn(email: string, password: string) { const { data, error } = await this.client.auth.signInWithPassword({ email: email.trim(), password }); if (error) throw new Error(error.message); return data.session; }
  async signUp(email: string, password: string) { const { data, error } = await this.client.auth.signUp({ email: email.trim(), password }); if (error) throw new Error(error.message); return { needsConfirmation: !data.session }; }
  async signOut() { await this.client.auth.signOut(); }

  async myOrgs(): Promise<OrgInfo[]> {
    const { data, error } = await this.client.from('owm_members').select('role, org:owm_orgs(id, name)');
    if (error) fail(error, 'Could not load workspaces');
    return (data ?? []).map((r) => { const o = (Array.isArray(r.org) ? r.org[0] : r.org) as { id: string; name: string }; return { id: o.id, name: o.name, role: r.role as Role }; });
  }
  async createOrg(name: string): Promise<string> { const { data, error } = await this.client.rpc('owm_create_org', { org_name: name }); if (error) throw new Error(error.message); return data as string; }
  async acceptInvites(): Promise<number> { const { data, error } = await this.client.rpc('owm_accept_invites'); if (error) throw new Error(error.message); return (data as number) ?? 0; }

  async members(org: string): Promise<MemberInfo[]> { const { data, error } = await this.client.from('owm_members').select('user_id,email,role').eq('org_id', org).order('created_at'); if (error) fail(error, 'Could not load members'); return (data ?? []) as MemberInfo[]; }
  async invites(org: string): Promise<InviteInfo[]> { const { data, error } = await this.client.from('owm_invites').select('email,role').eq('org_id', org); if (error) fail(error, 'Could not load invitations'); return (data ?? []) as InviteInfo[]; }
  async invite(org: string, email: string, role: InviteInfo['role'], me: string) { const { error } = await this.client.from('owm_invites').upsert({ org_id: org, email: email.trim().toLowerCase(), role, invited_by: me }, { onConflict: 'org_id,email' }); if (error) throw new Error(error.message); }
  async cancelInvite(org: string, email: string) { const { error } = await this.client.from('owm_invites').delete().eq('org_id', org).eq('email', email); if (error) throw new Error(error.message); }
  async setRole(org: string, user: string, role: Role) { const { error } = await this.client.rpc('owm_set_member_role', { o: org, target: user, new_role: role }); if (error) throw new Error(error.message); }
  async removeMember(org: string, user: string) { const { error } = await this.client.rpc('owm_remove_member', { o: org, target: user }); if (error) throw new Error(error.message); }

  backend(userId: string): SupabaseBackend { return new SupabaseBackend(this.client, userId); }
}

export class SupabaseBackend implements SyncBackend {
  constructor(private c: SupabaseClient, private userId: string) {}

  async fetchDocs(org: string): Promise<DocRow[]> {
    const out: DocRow[] = [];
    for (let from = 0; ; from += 1000) { // PostgREST returns at most 1000 rows per request
      const { data, error } = await this.c.from('owm_project_docs').select('key,data,version,updated_by').eq('org_id', org).order('key').range(from, from + 999);
      if (error) fail(error, 'Could not read the workspace');
      out.push(...((data ?? []) as DocRow[]));
      if (!data || data.length < 1000) break;
    }
    return out;
  }
  private async call(fn: 'owm_save_doc' | 'owm_delete_doc', args: Record<string, unknown>): Promise<SaveResult> {
    const { data, error } = await this.c.rpc(fn, args);
    if (error) fail(error, 'Save failed');
    const r = data as { ok: boolean; version?: number; conflict?: boolean; data?: unknown; error?: string };
    if (r.ok) return { ok: true, version: r.version ?? 0 };
    if (r.conflict) return { ok: false, conflict: true, version: r.version ?? 0, data: r.data ?? null };
    return { ok: false, error: r.error ?? 'error' };
  }
  saveDoc(org: string, key: string, data: unknown, expected: number) { return this.call('owm_save_doc', { o: org, k: key, new_data: data, expected }); }
  deleteDoc(org: string, key: string, expected: number) { return this.call('owm_delete_doc', { o: org, k: key, expected }); }

  subscribe(org: string, onChange: (c: DocChange) => void, onState?: (s: 'live' | 'down') => void) {
    const ch = this.c.channel(`owm-docs-${org}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'owm_project_docs', filter: `org_id=eq.${org}` }, (p) => {
        const n = p.new as Partial<DocRow> & { key?: string }; const o = p.old as { key?: string };
        if (p.eventType === 'DELETE') { if (o?.key) onChange({ key: o.key, deleted: true, version: 0 }); }
        else if (n?.key !== undefined && n.version !== undefined) onChange({ key: n.key, data: n.data, version: n.version, updated_by: n.updated_by });
      })
      .subscribe((status) => { if (status === 'SUBSCRIBED') onState?.('live'); else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') onState?.('down'); });
    return () => { void this.c.removeChannel(ch); };
  }

  async fetchAudit(org: string, limit: number): Promise<RemoteAudit[]> {
    const { data, error } = await this.c.from('owm_audit_log').select('ts,user_email,area,field,from_val,to_val').eq('org_id', org).order('ts', { ascending: false }).limit(limit);
    if (error) fail(error, 'Could not read the audit trail');
    return (data ?? []).reverse().map((r) => ({ ts: r.ts as string, user: (r.user_email as string) ?? '', area: r.area as string, field: r.field as string, from: (r.from_val as string) ?? '', to: (r.to_val as string) ?? '' }));
  }
  async pushAudit(org: string, entries: RemoteAudit[]) {
    for (const part of chunks(entries, 100)) {
      const { error } = await this.c.from('owm_audit_log').insert(part.map((e) => ({ org_id: org, user_id: this.userId, user_email: e.user, ts: e.ts, area: e.area, field: e.field, from_val: e.from, to_val: e.to })));
      if (error) fail(error, 'Could not save the audit trail');
    }
  }
  async fetchVersions(org: string): Promise<RemoteVersion[]> {
    const { data, error } = await this.c.from('owm_versions').select('client_id,label,approver,change_log,created_at,snapshot').eq('org_id', org).order('created_at', { ascending: false }).limit(100);
    if (error) fail(error, 'Could not read saved versions');
    return (data ?? []).map((r) => ({ id: r.client_id as string, ts: r.created_at as string, label: r.label as string, approver: (r.approver as string) ?? '', changeLog: (r.change_log as string) ?? '', snapshot: r.snapshot }));
  }
  async pushVersion(org: string, v: RemoteVersion) {
    const { error } = await this.c.from('owm_versions').insert({ org_id: org, client_id: v.id, label: v.label, approver: v.approver, change_log: v.changeLog, created_by: this.userId, created_at: v.ts, snapshot: v.snapshot });
    if (error && error.code !== '23505') fail(error, 'Could not save the version'); // 23505: already stored
  }
}
