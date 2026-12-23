import type { DocChange, DocRow, RemoteAudit, RemoteVersion, SaveResult, SyncBackend } from './types';

/** An in-memory workspace server with the same rules as the SQL: versions, roles, live updates. For tests and demos. */
export class MemoryServer {
  docs = new Map<string, Map<string, DocRow>>();
  roles = new Map<string, Map<string, 'owner' | 'admin' | 'editor' | 'viewer'>>();
  audit = new Map<string, RemoteAudit[]>();
  versions = new Map<string, RemoteVersion[]>();
  listeners = new Set<{ org: string; user: string; fn: (c: DocChange) => void }>();
  setRole(org: string, user: string, role: 'owner' | 'admin' | 'editor' | 'viewer') { if (!this.roles.has(org)) this.roles.set(org, new Map()); this.roles.get(org)!.set(user, role); }
  can(org: string, user: string) { const r = this.roles.get(org)?.get(user); return r === 'owner' || r === 'admin' || r === 'editor'; }
  emit(org: string, c: DocChange) { for (const l of this.listeners) if (l.org === org) l.fn(c); }
}

export class MemoryBackend implements SyncBackend {
  online = true;
  constructor(private server: MemoryServer, private user: string) {}
  private check() { if (!this.online) throw Object.assign(new Error('network offline'), { name: 'NetworkError' }); }
  private table(org: string) { if (!this.server.docs.has(org)) this.server.docs.set(org, new Map()); return this.server.docs.get(org)!; }
  async fetchDocs(org: string) { this.check(); return [...this.table(org).values()].map((d) => structuredClone(d)); }
  async saveDoc(org: string, key: string, data: unknown, expected: number): Promise<SaveResult> {
    this.check();
    if (!this.server.can(org, this.user)) return { ok: false, error: 'forbidden' };
    const t = this.table(org); const cur = t.get(key);
    if (!cur) { if (expected !== 0) return { ok: false, conflict: true, version: 0, data: null }; }
    else if (cur.version !== expected) return { ok: false, conflict: true, version: cur.version, data: structuredClone(cur.data) };
    const row: DocRow = { key, data: structuredClone(data), version: (cur?.version ?? 0) + 1, updated_by: this.user };
    t.set(key, row);
    this.server.emit(org, { ...structuredClone(row) });
    return { ok: true, version: row.version };
  }
  async deleteDoc(org: string, key: string, expected: number): Promise<SaveResult> {
    this.check();
    if (!this.server.can(org, this.user)) return { ok: false, error: 'forbidden' };
    const t = this.table(org); const cur = t.get(key);
    if (!cur) return { ok: true, version: 0 };
    if (cur.version !== expected) return { ok: false, conflict: true, version: cur.version, data: structuredClone(cur.data) };
    t.delete(key); this.server.emit(org, { key, deleted: true, version: cur.version, updated_by: this.user });
    return { ok: true, version: 0 };
  }
  subscribe(org: string, onChange: (c: DocChange) => void) {
    const l = { org, user: this.user, fn: (c: DocChange) => { if (this.online) onChange(structuredClone(c)); } };
    this.server.listeners.add(l); return () => { this.server.listeners.delete(l); };
  }
  async fetchAudit(org: string, limit: number) { this.check(); return (this.server.audit.get(org) ?? []).slice(-limit).map((a) => ({ ...a })); }
  async pushAudit(org: string, entries: RemoteAudit[]) { this.check(); if (!this.server.can(org, this.user)) throw new Error('forbidden'); this.server.audit.set(org, [...(this.server.audit.get(org) ?? []), ...entries.map((e) => ({ ...e }))]); }
  async fetchVersions(org: string) { this.check(); return structuredClone(this.server.versions.get(org) ?? []); }
  async pushVersion(org: string, v: RemoteVersion) { this.check(); const l = this.server.versions.get(org) ?? []; if (!l.some((x) => x.id === v.id)) l.push(structuredClone(v)); this.server.versions.set(org, l); }
}
