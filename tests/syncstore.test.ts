import { describe, it, expect, beforeEach } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import { newProject } from '../src/engine/defaults';
import { useApp } from '../src/state/store';
import { configureSyncDeps, useSync } from '../src/sync/store';
import { MemoryBackend, MemoryServer } from '../src/sync/memoryBackend';
import type { InviteInfo, MemberInfo, OrgInfo, Role, WorkspaceLike } from '../src/sync/supabase';

const ORG = 'org-1';
const server = new MemoryServer();
let signedIn: { id: string; email: string } | null = null;

const fakeWs = (users: Record<string, { id: string; role: Role }>): WorkspaceLike => ({
  session: async () => (signedIn ? ({ user: signedIn } as unknown as Session) : null),
  onAuth: () => () => {},
  signIn: async (email) => { const u = users[email]; if (!u) throw new Error('Invalid login credentials'); signedIn = { id: u.id, email }; return { user: signedIn } as unknown as Session; },
  signUp: async () => ({ needsConfirmation: true }),
  signOut: async () => { signedIn = null; },
  myOrgs: async (): Promise<OrgInfo[]> => { const u = signedIn && Object.values(users).find((x) => x.id === signedIn!.id); return u ? [{ id: ORG, name: 'Openwist', role: u.role }] : []; },
  createOrg: async () => ORG, acceptInvites: async () => 0,
  members: async (): Promise<MemberInfo[]> => Object.entries(users).map(([email, u]) => ({ user_id: u.id, email, role: u.role })), invites: async (): Promise<InviteInfo[]> => [],
  invite: async () => {}, cancelInvite: async () => {}, setRole: async () => {}, removeMember: async () => {},
  backend: (id) => new MemoryBackend(server, id),
});
const USERS = { 'alice@openwist.com': { id: 'u-alice', role: 'owner' as Role }, 'vera@openwist.com': { id: 'u-vera', role: 'viewer' as Role }, 'bob@openwist.com': { id: 'u-bob', role: 'editor' as Role } };
const cfg = { url: 'https://abcdefghijklmnopqrst.supabase.co', publishableKey: 'x'.repeat(30) };

beforeEach(() => {
  useSync.getState().disconnect(); signedIn = null;
  useApp.setState({ project: newProject(), canEdit: true });
  for (const [e, u] of Object.entries(USERS)) server.setRole(ORG, u.id, u.role);
  configureSyncDeps({ loadConfig: async () => cfg, factory: () => fakeWs(USERS) });
});

describe('workspace sign-in and connection', () => {
  it('stays off with no workspace configured, and asks for sign-in when configured', async () => {
    configureSyncDeps({ loadConfig: async () => null }); await useSync.getState().init(); expect(useSync.getState().phase).toBe('off');
    configureSyncDeps({ loadConfig: async () => cfg }); await useSync.getState().init(); expect(useSync.getState().phase).toBe('signed-out');
  });
  it('rejects bad credentials with a message and stays signed out', async () => {
    await useSync.getState().init(); await useSync.getState().signIn('nobody@x.com', 'pw');
    expect(useSync.getState().phase).toBe('signed-out'); expect(useSync.getState().error).toMatch(/Invalid login/);
  });
  it('first sign-in to an empty workspace offers to upload this PC, then shares it; a second person adopts it', async () => {
    await useSync.getState().init(); await useSync.getState().signIn('alice@openwist.com', 'pw');
    expect(useSync.getState().phase).toBe('decision'); expect(useSync.getState().decision).toEqual({ kind: 'seed', docs: 0 });
    useApp.setState({ project: { ...useApp.getState().project, name: 'Alice plan' } });
    await useSync.getState().resolve('seed');
    expect(useSync.getState().phase).toBe('connected'); expect(server.docs.get(ORG)!.get('meta')!.data).toMatchObject({ name: 'Alice plan' });
    useSync.getState().disconnect(); signedIn = null;
    useApp.setState({ project: newProject() });
    await useSync.getState().init(); await useSync.getState().signIn('bob@openwist.com', 'pw');
    expect(useSync.getState().decision!.kind).toBe('adopt'); expect(useSync.getState().decision!.docs).toBeGreaterThan(50);
    await useSync.getState().resolve('adopt');
    expect(useApp.getState().project.name).toBe('Alice plan'); expect(useSync.getState().phase).toBe('connected'); expect(useApp.getState().canEdit).toBe(true);
  });
  it('a viewer joins read-only: edits are blocked and nothing reaches the workspace', async () => {
    await useSync.getState().init(); await useSync.getState().signIn('vera@openwist.com', 'pw');
    expect(useSync.getState().decision!.kind).toBe('adopt'); await useSync.getState().resolve('adopt');
    expect(useApp.getState().canEdit).toBe(false);
    const before = useApp.getState().project.inputs.global.dso;
    useApp.getState().editInput(['global', 'dso'], 99, 'Assumptions', 'DSO');
    expect(useApp.getState().project.inputs.global.dso).toBe(before); expect(useApp.getState().toast?.text).toMatch(/View only/);
    expect(useApp.getState().project.audit).toHaveLength(0);
  });
  it('an editor\'s change is saved to the workspace and a restart resumes without asking again', async () => {
    await useSync.getState().init(); await useSync.getState().signIn('bob@openwist.com', 'pw'); await useSync.getState().resolve('adopt');
    useApp.getState().editInput(['global', 'dso'], 52, 'Assumptions', 'DSO');
    await useSync.getState().engine!.push();
    expect((server.docs.get(ORG)!.get('inputs:global')!.data as { dso: number }).dso).toBe(52);
    useSync.getState().disconnect(); signedIn = { id: 'u-bob', email: 'bob@openwist.com' };
    await useSync.getState().init();
    expect(useSync.getState().phase).toBe('connected'); expect(useSync.getState().decision).toBeNull(); expect(useApp.getState().project.inputs.global.dso).toBe(52);
  });
  it('signing out returns to the sign-in screen and restores editing', async () => {
    await useSync.getState().init(); await useSync.getState().signIn('vera@openwist.com', 'pw'); await useSync.getState().resolve('adopt');
    await useSync.getState().signOut();
    expect(useSync.getState().phase).toBe('signed-out'); expect(useApp.getState().canEdit).toBe(true); expect(useSync.getState().engine).toBeNull();
  });
});
