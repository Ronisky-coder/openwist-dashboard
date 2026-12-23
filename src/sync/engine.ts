import type { Project } from '../engine/types';
import { applyEntity, hashOf, splitProject } from './entities';
import type { DocChange, DocRow, RemoteAudit, SyncBackend, SyncState } from './types';

export interface EngineHooks {
  getProject(): Project;
  setProject(p: Project): void;
  onState(s: SyncState, detail?: string): void;
  onConflict(keys: string[], by?: string | null): void;
  onForbidden(): void;
}

const sleepDefault = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const isNetwork = (e: unknown) => !!e && ((e as { name?: string }).name === 'NetworkError' || /network|fetch|offline|ECONN|timeout/i.test(String((e as Error).message ?? e)));
export const auditKey = (a: { ts: string; user: string; area: string; field: string; to: string }) => `${Date.parse(a.ts)}|${a.user}|${a.area}|${a.field}|${a.to}`;

/**
 * Keeps one machine's project in step with the workspace.
 * - Local-first: edits apply instantly; the engine pushes changed documents in the background.
 * - Every write carries the version it was based on. If someone else saved first, the server refuses it, the newer
 *   version is adopted, and the person is told (their change to that one document is replaced).
 * - Live updates from other machines are applied as they arrive.
 */
export class SyncEngine {
  readonly synced = new Map<string, { version: number; hash: string }>();
  private lastLocalKeys = new Set<string>();
  private sentAudit = new Set<string>();
  private sentVersions = new Set<string>();
  private pushing = false; private again = false; private timer: ReturnType<typeof setTimeout> | null = null;
  private unsub: (() => void) | null = null; private backoff = 2000; private stopped = false;
  state: SyncState = 'connecting';

  constructor(private backend: SyncBackend, readonly org: string, readonly me: string, private hooks: EngineHooks, private sleep = sleepDefault, private debounceMs = 600) {}

  private set(s: SyncState, detail?: string) { this.state = s; this.hooks.onState(s, detail); }

  /** Number of documents with changes not yet saved to the workspace. */
  pendingCount(): number {
    const local = splitProject(this.hooks.getProject()); let n = 0;
    for (const [k, v] of Object.entries(local)) if (this.synced.get(k)?.hash !== hashOf(v)) n++;
    for (const k of this.synced.keys()) if (!(k in local) && this.lastLocalKeys.has(k)) n++;
    return n;
  }

  /** What this machine last saw, to remember between sessions. */
  snapshot(): [string, number, string][] { return [...this.synced.entries()].map(([k, v]) => [k, v.version, v.hash]); }

  /**
   * Reconnect after a restart. Documents unchanged here take the workspace's newer version; documents edited here
   * while away are saved if nobody else changed them, and flagged (workspace wins) if someone did.
   */
  async resume(snap: [string, number, string][]): Promise<void> {
    this.synced.clear(); for (const [k, v, h] of snap) this.synced.set(k, { version: v, hash: h });
    this.lastLocalKeys = new Set(Object.keys(splitProject(this.hooks.getProject())));
    const docs = await this.backend.fetchDocs(this.org); const seen = new Set<string>();
    for (const d of docs) { seen.add(d.key); const s = this.synced.get(d.key); if (!s || d.version > s.version) this.applyRemote(d); }
    for (const k of [...this.synced.keys()]) if (!seen.has(k)) this.applyRemote({ key: k, deleted: true, version: 0 });
    await this.mergeExtras(this.hooks.getProject());
    await this.push();
  }

  /** Replace local shared data with the workspace's. */
  async pull(base?: Project): Promise<number> {
    const docs = await this.backend.fetchDocs(this.org);
    let p = base ?? this.hooks.getProject();
    this.synced.clear();
    for (const d of docs) { p = applyEntity(p, d.key, d.data); this.synced.set(d.key, { version: d.version, hash: hashOf(d.data) }); }
    await this.mergeExtras(p);
    this.lastLocalKeys = new Set(Object.keys(splitProject(this.hooks.getProject())));
    return docs.length;
  }

  private async mergeExtras(base: Project) {
    let p = base;
    const [audit, versions] = await Promise.all([this.backend.fetchAudit(this.org, 500), this.backend.fetchVersions(this.org)]);
    const have = new Set(p.audit.map((a) => auditKey(a)));
    const add = audit.filter((a) => !have.has(auditKey(a)));
    audit.forEach((a) => this.sentAudit.add(auditKey(a)));
    if (add.length) p = { ...p, audit: [...p.audit, ...add].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts)).slice(-5000) };
    const haveV = new Set(p.versions.map((v) => v.id));
    versions.forEach((v) => this.sentVersions.add(v.id));
    const addV = versions.filter((v) => !haveV.has(v.id)).map((v) => v.snapshot as Project['versions'][number]);
    if (addV.length) p = { ...p, versions: [...addV, ...p.versions].sort((a, b) => (a.ts < b.ts ? 1 : -1)) };
    this.hooks.setProject(p);
  }

  /** First upload: send everything local into an empty workspace. */
  async seed(): Promise<void> { this.synced.clear(); this.lastLocalKeys = new Set(); await this.push(true); }

  start() {
    this.stopped = false;
    this.unsub = this.backend.subscribe(this.org, (c) => this.applyRemote(c), (s) => { if (s === 'down') this.set('offline', 'Live updates disconnected'); else if (this.state === 'offline') void this.reconnect(); });
    this.set('online');
  }
  stop() { this.stopped = true; this.unsub?.(); this.unsub = null; if (this.timer) clearTimeout(this.timer); }

  /** Call after the local project changes. */
  schedulePush() {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.push(); }, this.debounceMs);
  }

  private async reconnect() {
    try { await this.pull(); await this.push(); this.backoff = 2000; this.set('online'); } catch (e) { this.set('offline', String((e as Error).message ?? e)); }
  }

  async push(force = false): Promise<{ saved: number; conflicts: string[] }> {
    if (this.pushing) { this.again = true; return { saved: 0, conflicts: [] }; }
    this.pushing = true; const conflicts: string[] = []; let saved = 0;
    try {
      do {
        this.again = false;
        const project = this.hooks.getProject();
        const local = splitProject(project);
        const toSave: { key: string; data: unknown; hash: string; expected: number }[] = [];
        for (const [key, data] of Object.entries(local)) { const h = hashOf(data); const s = this.synced.get(key); if (force || !s || s.hash !== h) toSave.push({ key, data, hash: h, expected: s?.version ?? 0 }); }
        const toDelete = [...this.synced.entries()].filter(([k]) => !(k in local) && this.lastLocalKeys.has(k)).map(([key, s]) => ({ key, expected: s.version }));
        if (toSave.length || toDelete.length) this.set('syncing');
        for (const d of toSave) {
          const r = await this.backend.saveDoc(this.org, d.key, d.data, d.expected);
          if (r.ok) { this.synced.set(d.key, { version: r.version, hash: d.hash }); saved++; }
          else if ('conflict' in r) {
            if (hashOf(r.data) === d.hash) this.synced.set(d.key, { version: r.version, hash: d.hash });
            else { this.hooks.setProject(applyEntity(this.hooks.getProject(), d.key, r.data)); this.synced.set(d.key, { version: r.version, hash: hashOf(r.data) }); conflicts.push(d.key); }
          } else if (r.error === 'forbidden') { this.hooks.onForbidden(); await this.pull(); this.set('online'); return { saved, conflicts }; }
          else throw Object.assign(new Error(String(r.error)), { name: 'NetworkError' });
        }
        for (const d of toDelete) {
          const r = await this.backend.deleteDoc(this.org, d.key, d.expected);
          if (r.ok) this.synced.delete(d.key);
          else if ('conflict' in r) { this.hooks.setProject(applyEntity(this.hooks.getProject(), d.key, r.data)); this.synced.set(d.key, { version: r.version, hash: hashOf(r.data) }); conflicts.push(d.key); }
          else if (r.error === 'forbidden') { this.hooks.onForbidden(); await this.pull(); this.set('online'); return { saved, conflicts }; }
          else throw Object.assign(new Error(String(r.error)), { name: 'NetworkError' });
        }
        await this.pushExtras();
        this.lastLocalKeys = new Set(Object.keys(splitProject(this.hooks.getProject())));
      } while (this.again);
      this.backoff = 2000;
      this.set('online');
      if (conflicts.length) this.hooks.onConflict(conflicts, null);
    } catch (e) {
      if (isNetwork(e)) { this.set('offline', String((e as Error).message ?? e)); this.retryLater(); } else this.set('error', String((e as Error).message ?? e));
    } finally { this.pushing = false; }
    return { saved, conflicts };
  }

  private async pushExtras() {
    const p = this.hooks.getProject();
    const newAudit: RemoteAudit[] = p.audit.filter((a) => !this.sentAudit.has(auditKey(a))).slice(-200).map((a) => ({ ts: a.ts, user: a.user, area: a.area, field: a.field, from: a.from, to: a.to }));
    if (newAudit.length) { await this.backend.pushAudit(this.org, newAudit); newAudit.forEach((a) => this.sentAudit.add(auditKey(a))); }
    for (const v of p.versions) if (!this.sentVersions.has(v.id)) { await this.backend.pushVersion(this.org, { id: v.id, ts: v.ts, label: v.label, approver: v.approver, changeLog: v.changeLog, snapshot: v }); this.sentVersions.add(v.id); }
  }

  private retryLater() {
    if (this.stopped) return;
    const wait = this.backoff; this.backoff = Math.min(60000, this.backoff * 2);
    void this.sleep(wait).then(() => { if (!this.stopped && this.state === 'offline') void this.reconnect(); });
  }

  /** Catch up on anything live updates missed (large documents, brief disconnects). Cheap: compares versions only. */
  async refresh(): Promise<number> {
    if (this.pushing) return 0;
    try {
      const docs = await this.backend.fetchDocs(this.org); let n = 0;
      const seen = new Set<string>();
      for (const d of docs) { seen.add(d.key); const s = this.synced.get(d.key); if (!s || d.version > s.version) { this.applyRemote(d); n++; } }
      for (const k of [...this.synced.keys()]) if (!seen.has(k)) { this.applyRemote({ key: k, deleted: true, version: 0 }); n++; }
      if (this.state === 'offline') this.set('online');
      return n;
    } catch (e) { if (isNetwork(e)) this.set('offline', String((e as Error).message ?? e)); return 0; }
  }

  /** A change made on another machine, delivered live. */
  applyRemote(c: DocChange) {
    const key = c.key; const s = this.synced.get(key);
    if (c.deleted) {
      if (!s) return;
      this.hooks.setProject(applyEntity(this.hooks.getProject(), key, null)); this.synced.delete(key); return;
    }
    const row = c as DocRow;
    if (s && row.version <= s.version) return; // our own echo or an old event
    const local = splitProject(this.hooks.getProject())[key];
    const localHash = local === undefined ? null : hashOf(local);
    const dirty = localHash !== (s?.hash ?? null);
    const remoteHash = hashOf(row.data);
    this.hooks.setProject(applyEntity(this.hooks.getProject(), key, row.data));
    this.synced.set(key, { version: row.version, hash: remoteHash });
    if (dirty && localHash !== remoteHash) this.hooks.onConflict([key], row.updated_by ?? null);
  }
}
