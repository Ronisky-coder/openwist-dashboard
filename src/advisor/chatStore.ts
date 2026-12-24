import type { SupabaseClient } from '@supabase/supabase-js';
import { uid } from '../engine/format';

export interface StoredChat { id: string; title: string; createdAt: string; updatedAt: string; ownerEmail?: string; mine?: boolean }
export interface StoredMsg { id: string; role: 'user' | 'assistant'; content: string; ts: string; meta?: string }
export interface ChatStore {
  kind: 'local' | 'workspace';
  list(scope?: 'mine' | 'all'): Promise<StoredChat[]>;
  load(id: string): Promise<StoredMsg[]>;
  create(title: string): Promise<StoredChat>;
  append(chatId: string, msgs: StoredMsg[]): Promise<void>;
  remove(id: string): Promise<void>;
}
export const chatTitle = (q: string) => (q.replace(/\s+/g, ' ').trim().slice(0, 70) || 'New chat');
const byNewest = (a: { updatedAt: string }, b: { updatedAt: string }) => (a.updatedAt === b.updatedAt ? 0 : a.updatedAt < b.updatedAt ? 1 : -1);
const MAX_CHATS = 200; const MAX_CONTENT = 100_000;

interface LocalData { chats: (StoredChat & { messages: StoredMsg[] })[] }
export interface LocalIO { load(): Promise<string | null>; save(text: string): Promise<boolean> }

/** Chats kept on this PC in an encrypted file. If the PC cannot encrypt, chats live in memory only (never plaintext on disk). */
export class LocalChatStore implements ChatStore {
  kind = 'local' as const;
  private data: LocalData | null = null;
  persistent = true;
  constructor(private io: LocalIO) {}
  private async ready(): Promise<LocalData> {
    if (this.data) return this.data;
    try { const t = await this.io.load(); this.data = t ? (JSON.parse(t) as LocalData) : { chats: [] }; } catch { this.data = { chats: [] }; }
    if (!Array.isArray(this.data.chats)) this.data = { chats: [] };
    return this.data;
  }
  private async flush() { const d = await this.ready(); d.chats = d.chats.sort(byNewest).slice(0, MAX_CHATS); this.persistent = await this.io.save(JSON.stringify(d)); }
  async list() { const d = await this.ready(); return d.chats.map(({ messages: _m, ...c }) => ({ ...c, mine: true })).sort(byNewest); }
  async load(id: string) { return structuredClone((await this.ready()).chats.find((c) => c.id === id)?.messages ?? []); }
  async create(title: string) { const d = await this.ready(); const now = new Date().toISOString(); const c = { id: uid(), title: chatTitle(title), createdAt: now, updatedAt: now, messages: [] as StoredMsg[] }; d.chats.unshift(c); await this.flush(); return { id: c.id, title: c.title, createdAt: now, updatedAt: now, mine: true }; }
  async append(chatId: string, msgs: StoredMsg[]) {
    const d = await this.ready(); const c = d.chats.find((x) => x.id === chatId); if (!c) return;
    for (const m of msgs) if (!c.messages.some((x) => x.id === m.id)) c.messages.push({ ...m, content: m.content.slice(0, MAX_CONTENT) });
    c.updatedAt = new Date().toISOString(); await this.flush();
  }
  async remove(id: string) { const d = await this.ready(); d.chats = d.chats.filter((c) => c.id !== id); await this.flush(); }
}

/** Chats in the shared workspace. Private to their author; owners and admins can also read them (enforced by the database). */
export class WorkspaceChatStore implements ChatStore {
  kind = 'workspace' as const;
  constructor(private c: SupabaseClient, private org: string, private me: string) {}
  async list(scope: 'mine' | 'all' = 'mine') {
    let q = this.c.from('owm_exa_chats').select('id,title,created_at,updated_at,user_id').eq('org_id', this.org).order('updated_at', { ascending: false }).limit(100);
    if (scope === 'mine') q = q.eq('user_id', this.me);
    const { data, error } = await q; if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({ id: r.id as string, title: r.title as string, createdAt: r.created_at as string, updatedAt: r.updated_at as string, mine: r.user_id === this.me }));
  }
  async load(id: string) {
    const { data, error } = await this.c.from('owm_exa_messages').select('id,role,content,meta,created_at').eq('chat_id', id).order('created_at').limit(500);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({ id: r.id as string, role: r.role as 'user' | 'assistant', content: r.content as string, ts: r.created_at as string, meta: (r.meta as { label?: string })?.label }));
  }
  async create(title: string) {
    const { data, error } = await this.c.from('owm_exa_chats').insert({ org_id: this.org, user_id: this.me, title: chatTitle(title) }).select('id,title,created_at,updated_at').single();
    if (error) throw new Error(error.message);
    return { id: data.id as string, title: data.title as string, createdAt: data.created_at as string, updatedAt: data.updated_at as string, mine: true };
  }
  async append(chatId: string, msgs: StoredMsg[]) {
    if (!msgs.length) return;
    // A client-made id keeps retries from duplicating messages.
    const { error } = await this.c.from('owm_exa_messages').upsert(msgs.map((m) => ({ id: toUuid(m.id), chat_id: chatId, org_id: this.org, user_id: this.me, role: m.role, content: m.content.slice(0, MAX_CONTENT), meta: { label: m.meta ?? '' }, created_at: m.ts })), { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    await this.c.from('owm_exa_chats').update({ updated_at: new Date().toISOString() }).eq('id', chatId);
  }
  async remove(id: string) { const { error } = await this.c.from('owm_exa_chats').delete().eq('id', id); if (error) throw new Error(error.message); }
}
/** Deterministic UUID-shaped id from any string, so a message keeps one id across retries. */
export function toUuid(s: string): string {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return s;
  let h = '';
  for (let k = 0; k < 4; k++) { let x = 2166136261 ^ k; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } h += (x >>> 0).toString(16).padStart(8, '0'); }
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
