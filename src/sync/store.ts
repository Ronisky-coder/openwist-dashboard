import { create } from 'zustand';
import { bridge, type SyncConfig } from '../platform';
import { useApp } from '../state/store';
import { SyncEngine } from './engine';
import { Workspace, type AuthStorage, type InviteInfo, type MemberInfo, type OrgInfo, type Role, type WorkspaceLike } from './supabase';
import type { SyncState } from './types';

export type Phase = 'off' | 'signed-out' | 'no-org' | 'choose-org' | 'connecting' | 'decision' | 'connected';
export interface Decision { kind: 'adopt' | 'seed' | 'empty'; docs: number }

// Dependencies are injectable so the flow can be tested without a real server.
interface Deps { loadConfig(): Promise<SyncConfig | null>; factory(cfg: SyncConfig, storage: AuthStorage): WorkspaceLike }
let deps: Deps = {
  loadConfig: async () => { const r = await bridge.sync.getConfig(); return r.ok ? r.config : null; },
  factory: (cfg, storage) => new Workspace(cfg, storage),
};
export const configureSyncDeps = (d: Partial<Deps>) => { deps = { ...deps, ...d }; };

const memory = new Map<string, string>();
const storage: AuthStorage = {
  getItem: async (k) => { const r = await bridge.secure.get(k); return (r.ok && r.value) || memory.get(k) || null; },
  setItem: async (k, v) => { const r = await bridge.secure.set(k, v); if (!(r.ok && r.stored)) memory.set(k, v); },
  removeItem: async (k) => { memory.delete(k); await bridge.secure.remove(k); },
};
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return memory.get('ls:' + k) ?? null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { memory.set('ls:' + k, v); } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { memory.delete('ls:' + k); } },
};

const friendly = (key: string) => key.startsWith('inputs:') ? 'assumptions' : key.startsWith('actual:') ? `actuals for ${key.slice(7)}` : key.startsWith('register:') ? 'the register' : key === 'captable' ? 'the cap table' : key.startsWith('valuation') ? 'the valuation' : key.startsWith('report:') ? 'a report' : key.startsWith('check:') || key.startsWith('note:') ? 'month-end notes' : 'shared data';

interface SyncStore {
  phase: Phase; state: SyncState; detail: string; busy: boolean; error: string;
  cfg: SyncConfig | null; user: { id: string; email: string } | null; orgs: OrgInfo[]; org: OrgInfo | null;
  members: MemberInfo[]; invites: InviteInfo[]; decision: Decision | null; pending: number; lastSync: string | null;
  conflicts: { ts: string; what: string }[]; notice: string;
  ws: WorkspaceLike | null; engine: SyncEngine | null;
  init(): Promise<void>; signIn(email: string, password: string): Promise<void>; signUp(email: string, password: string): Promise<void>; signOut(): Promise<void>;
  createOrg(name: string): Promise<void>; chooseOrg(id: string): Promise<void>; resolve(choice: 'adopt' | 'seed' | 'cancel'): Promise<void>;
  loadMembers(): Promise<void>; invite(email: string, role: InviteInfo['role']): Promise<void>; cancelInvite(email: string): Promise<void>;
  setRole(user: string, role: Role): Promise<void>; removeMember(user: string): Promise<void>; syncNow(): Promise<void>; disconnect(): void;
}

let unsubStore: (() => void) | null = null; let timer: ReturnType<typeof setInterval> | null = null; let unsubAuth: (() => void) | null = null;

export const useSync = create<SyncStore>((set, get) => {
  const run = async (fn: () => Promise<void>) => { set({ busy: true, error: '' }); try { await fn(); } catch (e) { set({ error: (e as Error).message }); } finally { set({ busy: false }); } };
  const snapKey = (orgId: string, userId: string) => `owm-synced-${orgId}-${userId}`;
  const persistSnapshot = () => { const { engine, org, user } = get(); if (engine && org && user) ls.set(snapKey(org.id, user.id), JSON.stringify(engine.snapshot())); };

  const teardown = () => {
    unsubStore?.(); unsubStore = null; if (timer) clearInterval(timer); timer = null;
    get().engine?.stop(); set({ engine: null, state: 'off', pending: 0 }); useApp.getState().setCanEdit(true);
  };

  const startRuntime = () => {
    const { engine } = get(); if (!engine) return;
    engine.start();
    unsubStore = useApp.subscribe((s, prev) => { if (s.project !== prev.project) { engine.schedulePush(); set({ pending: engine.pendingCount() }); } });
    timer = setInterval(() => { void engine.refresh().then(() => set({ pending: engine.pendingCount() })); }, 45000);
    set({ phase: 'connected', state: 'online', pending: engine.pendingCount() });
    void get().loadMembers();
  };

  const connect = async (org: OrgInfo) => {
    const { ws, user } = get(); if (!ws || !user) return;
    teardown();
    set({ phase: 'connecting', org, decision: null });
    ls.set('owm-org-' + user.id, org.id);
    useApp.getState().setCanEdit(org.role !== 'viewer');
    const backend = ws.backend(user.id);
    const engine = new SyncEngine(backend, org.id, user.id, {
      getProject: () => useApp.getState().project,
      setProject: (p) => useApp.getState().setProjectFromSync(p),
      onState: (state, detail) => { set({ state, detail: detail ?? '', pending: get().engine?.pendingCount() ?? 0, ...(state === 'online' ? { lastSync: new Date().toISOString() } : {}) }); if (state === 'online') persistSnapshot(); },
      onConflict: (keys) => {
        const what = [...new Set(keys.map(friendly))].join(', ');
        set({ conflicts: [{ ts: new Date().toISOString(), what }, ...get().conflicts].slice(0, 20) });
        useApp.getState().say(`A newer change from someone else replaced your edit to ${what}.`, 'warn');
      },
      onForbidden: () => useApp.getState().say('Your role cannot change data. Your edit was discarded.', 'warn'),
    });
    set({ engine });
    const snap = ls.get(snapKey(org.id, user.id));
    if (snap) { await engine.resume(JSON.parse(snap)); startRuntime(); return; }
    const docs = await backend.fetchDocs(org.id);
    set({ phase: 'decision', decision: { kind: docs.length ? 'adopt' : org.role === 'viewer' ? 'empty' : 'seed', docs: docs.length } });
  };

  const afterSignIn = async (id: string, email: string) => {
    const { ws } = get(); if (!ws) return;
    set({ user: { id, email }, phase: 'connecting' });
    try { await ws.acceptInvites(); } catch { /* no invitations to accept */ }
    const orgs = await ws.myOrgs(); set({ orgs });
    if (!orgs.length) { set({ phase: 'no-org' }); return; }
    const remembered = orgs.find((o) => o.id === ls.get('owm-org-' + id));
    if (remembered || orgs.length === 1) await connect(remembered ?? orgs[0]); else set({ phase: 'choose-org' });
  };

  return {
    phase: 'off', state: 'off', detail: '', busy: false, error: '', cfg: null, user: null, orgs: [], org: null, members: [], invites: [], decision: null, pending: 0, lastSync: null, conflicts: [], notice: '', ws: null, engine: null,

    init: async () => {
      teardown(); unsubAuth?.();
      const cfg = await deps.loadConfig();
      if (!cfg) { set({ cfg: null, ws: null, phase: 'off' }); return; }
      const ws = deps.factory(cfg, storage); set({ cfg, ws, phase: 'connecting', error: '' });
      try {
        const sess = await ws.session();
        unsubAuth = ws.onAuth((s) => { if (!s && get().phase !== 'signed-out' && get().phase !== 'off') { teardown(); set({ phase: 'signed-out', user: null, org: null }); } });
        if (!sess) { set({ phase: 'signed-out' }); return; }
        await afterSignIn(sess.user.id, sess.user.email ?? '');
      } catch (e) { set({ phase: 'signed-out', error: (e as Error).message }); }
    },
    signIn: (email, password) => run(async () => { const ws = get().ws!; const s = await ws.signIn(email, password); if (s) await afterSignIn(s.user.id, s.user.email ?? email); }),
    signUp: (email, password) => run(async () => {
      const ws = get().ws!; const r = await ws.signUp(email, password);
      if (r.needsConfirmation) set({ notice: 'Check your email to confirm the address, then sign in.' }); else { const s = await ws.session(); if (s) await afterSignIn(s.user.id, s.user.email ?? email); }
    }),
    signOut: async () => { teardown(); await get().ws?.signOut(); set({ phase: 'signed-out', user: null, org: null, orgs: [], members: [], invites: [], notice: '' }); },
    createOrg: (name) => run(async () => { const ws = get().ws!; const id = await ws.createOrg(name); const orgs = await ws.myOrgs(); set({ orgs }); const o = orgs.find((x) => x.id === id); if (o) await connect(o); }),
    chooseOrg: (id) => run(async () => { const o = get().orgs.find((x) => x.id === id); if (o) await connect(o); }),
    resolve: (choice) => run(async () => {
      const { engine, decision } = get(); if (!engine || !decision) return;
      if (choice === 'cancel') { teardown(); set({ phase: get().orgs.length > 1 ? 'choose-org' : 'no-org', decision: null, org: null }); return; }
      if (choice === 'adopt') await engine.pull(); else await engine.seed();
      set({ decision: null }); startRuntime(); persistSnapshot();
    }),
    loadMembers: async () => {
      const { ws, org } = get(); if (!ws || !org) return;
      try { const members = await ws.members(org.id); const invites = org.role === 'owner' || org.role === 'admin' ? await ws.invites(org.id) : []; set({ members, invites }); } catch { /* shown as offline */ }
    },
    invite: (email, role) => run(async () => { const { ws, org, user } = get(); await ws!.invite(org!.id, email, role, user!.id); await get().loadMembers(); }),
    cancelInvite: (email) => run(async () => { const { ws, org } = get(); await ws!.cancelInvite(org!.id, email); await get().loadMembers(); }),
    setRole: (user, role) => run(async () => { const { ws, org } = get(); await ws!.setRole(org!.id, user, role); await get().loadMembers(); }),
    removeMember: (user) => run(async () => {
      const { ws, org, user: me } = get(); await ws!.removeMember(org!.id, user);
      if (user === me?.id) { teardown(); ls.del(snapKey(org!.id, me!.id)); const orgs = await ws!.myOrgs(); set({ orgs, org: null, phase: orgs.length ? 'choose-org' : 'no-org' }); } else await get().loadMembers();
    }),
    syncNow: () => run(async () => { const e = get().engine; if (e) { await e.refresh(); await e.push(); set({ pending: e.pendingCount() }); } }),
    disconnect: () => { teardown(); set({ phase: get().user ? 'choose-org' : 'signed-out', org: null }); },
  };
});
