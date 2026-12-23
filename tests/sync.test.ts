import { describe, it, expect } from 'vitest';
import { newProject } from '../src/engine/defaults';
import type { Project } from '../src/engine/types';
import { applyAll, blankProject, hashOf, splitProject, applyEntity } from '../src/sync/entities';
import { SyncEngine } from '../src/sync/engine';
import { MemoryBackend, MemoryServer } from '../src/sync/memoryBackend';
import type { SyncState } from '../src/sync/types';
import { defaultValuation } from '../src/engine/valuation';

const ORG = 'org1';
const clone = <T,>(v: T): T => structuredClone(v);

function machine(server: MemoryServer, user: string, role: 'owner' | 'editor' | 'viewer', start?: Project) {
  server.setRole(ORG, user, role);
  const backend = new MemoryBackend(server, user);
  const m = { project: start ?? newProject(), states: [] as SyncState[], conflicts: [] as string[][], forbidden: 0, backend, engine: null as unknown as SyncEngine };
  m.engine = new SyncEngine(backend, ORG, user, {
    getProject: () => m.project, setProject: (p) => { m.project = p; }, onState: (s) => m.states.push(s),
    onConflict: (k) => m.conflicts.push(k), onForbidden: () => { m.forbidden++; },
  }, async () => {}, 0);
  m.engine.start();
  return m;
}
const edit = (m: ReturnType<typeof machine>, f: (p: Project) => Project) => { m.project = f(m.project); };
const setDso = (v: number) => (p: Project): Project => ({ ...p, inputs: { ...p.inputs, global: { ...p.inputs.global, dso: v } } });
const setMonth = (i: number, exa: number) => (p: Project): Project => { const a = p.actuals.slice(); a[i] = { ...a[i], exa, closed: true }; return { ...p, actuals: a }; };

describe('splitting a project into shared documents', () => {
  it('round-trips every shared part', () => {
    const p = newProject();
    p.actuals[3].exa = 1.5; p.actuals[3].closed = true; p.closeChecklist['2027-04'] = [true, false, false, false, false, false, false]; p.closeNotes['variance:2027'] = 'note';
    p.valuation.snapshots.push({ id: 's1', date: '2027-01-01', label: 'x', low: 1, mid: 2, high: 3, forwardRevenue: 1, runRate: null, monthlyGrowth: null, cash: 0, evidence: 10, investment: 100 });
    p.register[0].owner = 'Amina'; p.inputs.equityFunding = [1, 2, 3, 4, 5]; p.name = 'Plan X';
    const e = splitProject(p);
    const rebuilt = applyAll(blankProject(newProject()), Object.entries(e).map(([key, data]) => ({ key, data })));
    expect(hashOf(splitProject(rebuilt))).toBe(hashOf(e));
    expect(rebuilt.inputs.equityFunding).toEqual([1, 2, 3, 4, 5]); expect(rebuilt.name).toBe('Plan X'); expect(rebuilt.register[0].owner).toBe('Amina');
  });
  it('does not share the selected scenario (a personal view)', () => {
    const p = newProject(); p.inputs.scenario = 'Upside';
    expect(JSON.stringify(splitProject(p))).not.toContain('"scenario"');
    expect(applyEntity(newProject(), 'inputs:global', { ...p.inputs.global, dso: 77 }).inputs.scenario).toBe('Base');
  });
  it('ignores unknown keys', () => { const p = newProject(); expect(applyEntity(p, 'future:thing', { a: 1 })).toBe(p); });
});

describe('two machines sharing one workspace', () => {
  it('seeding then pulling on another machine gives identical data', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); edit(a, setDso(60)); edit(a, setMonth(0, 2.5));
    await a.engine.seed();
    const b = machine(s, 'bob', 'editor', blankProject(newProject())); await b.engine.pull();
    expect(b.project.inputs.global.dso).toBe(60); expect(b.project.actuals[0].exa).toBe(2.5); expect(b.project.actuals[0].closed).toBe(true);
    expect(b.engine.pendingCount()).toBe(0);
  });
  it('edits to different things on two machines both survive', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); await a.engine.seed();
    const b = machine(s, 'bob', 'editor'); await b.engine.pull();
    edit(a, setDso(55)); edit(b, setMonth(2, 9));
    await a.engine.push(); await b.engine.push(); await a.engine.push();
    expect(a.project.inputs.global.dso).toBe(55); expect(b.project.inputs.global.dso).toBe(55);
    expect(a.project.actuals[2].exa).toBe(9); expect(b.project.actuals[2].exa).toBe(9);
    expect(a.conflicts).toEqual([]); expect(b.conflicts).toEqual([]);
  });
  it('live updates reach the other machine without it pushing anything', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); await a.engine.seed();
    const b = machine(s, 'bob', 'editor'); await b.engine.pull();
    edit(a, setDso(70)); await a.engine.push();
    expect(b.project.inputs.global.dso).toBe(70); expect(b.engine.pendingCount()).toBe(0);
  });
  it('editing the same document: the first save wins, the second person is told and adopts it', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); await a.engine.seed();
    const b = machine(s, 'bob', 'editor'); await b.engine.pull();
    b.backend.online = false; // bob edits while disconnected from live updates
    edit(a, setDso(50)); await a.engine.push();
    edit(b, setDso(80)); b.backend.online = true;
    const r = await b.engine.push();
    expect(r.conflicts).toEqual(['inputs:global']); expect(b.conflicts[0]).toEqual(['inputs:global']);
    expect(b.project.inputs.global.dso).toBe(50);
    expect(s.docs.get(ORG)!.get('inputs:global')!.version).toBe(2);
  });
  it('a live change that lands on top of an unsaved local edit is flagged and wins', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); await a.engine.seed();
    const b = machine(s, 'bob', 'editor'); await b.engine.pull();
    edit(b, setDso(80)); // unsaved
    edit(a, setDso(50)); await a.engine.push();
    expect(b.conflicts).toEqual([['inputs:global']]); expect(b.project.inputs.global.dso).toBe(50);
  });
  it('works offline, then catches up when the connection returns', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); await a.engine.seed();
    a.backend.online = false; edit(a, setDso(65)); edit(a, setMonth(1, 3));
    await a.engine.push();
    expect(a.engine.state).toBe('offline'); expect(a.engine.pendingCount()).toBe(2);
    a.backend.online = true; await a.engine.push();
    expect(a.engine.state).toBe('online'); expect(a.engine.pendingCount()).toBe(0);
    expect(s.docs.get(ORG)!.get('inputs:global')!.data).toMatchObject({ dso: 65 });
  });
  it('a viewer cannot change shared data: the attempt is refused and local data returns to the workspace\'s', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); await a.engine.seed();
    const v = machine(s, 'vera', 'viewer'); await v.engine.pull();
    edit(v, setDso(99)); await v.engine.push();
    expect(v.forbidden).toBe(1); expect(v.project.inputs.global.dso).toBe(45); expect(s.docs.get(ORG)!.get('inputs:global')!.version).toBe(1);
  });
  it('deleting a report removes it for everyone; unknown remote documents are never deleted by this machine', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner');
    const rep = { id: 'r1', templateId: 'board', name: 'R', createdAt: '2027-01-01T00:00:00Z', asOf: '', model: 'm', options: {} as never, sections: [] };
    edit(a, (p) => ({ ...p, reports: [rep] })); await a.engine.seed();
    s.docs.get(ORG)!.set('future:thing', { key: 'future:thing', data: { x: 1 }, version: 1 });
    const b = machine(s, 'bob', 'editor'); await b.engine.pull(); expect(b.project.reports).toHaveLength(1);
    edit(a, (p) => ({ ...p, reports: [] })); await a.engine.push();
    expect(b.project.reports).toHaveLength(0); expect(s.docs.get(ORG)!.has('report:r1')).toBe(false);
    edit(b, setDso(46)); await b.engine.push();
    expect(s.docs.get(ORG)!.has('future:thing')).toBe(true);
  });
  it('shares audit trail and versions between machines without duplicates', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner');
    edit(a, (p) => ({ ...p, audit: [{ ts: '2027-01-01T10:00:00.000Z', user: 'Alice', area: 'Assumptions', field: 'DSO', from: '45', to: '60' }], versions: [{ id: 'v1', ts: '2027-01-02T00:00:00Z', label: 'Approved', approver: 'CEO', changeLog: '', inputs: p.inputs, actuals: p.actuals, register: p.register, summary: { revenue2031: 1, endingCash2031: 1, scenario: 'Base', healthy: true } }] }));
    await a.engine.seed();
    const b = machine(s, 'bob', 'editor'); await b.engine.pull();
    expect(b.project.audit.filter((x) => x.field === 'DSO')).toHaveLength(1); expect(b.project.versions.map((v) => v.id)).toEqual(['v1']);
    await b.engine.push(); await a.engine.pull();
    expect(a.project.audit.filter((x) => x.field === 'DSO')).toHaveLength(1); expect(s.audit.get(ORG)).toHaveLength(1); expect(s.versions.get(ORG)).toHaveLength(1);
  });
  it('valuation settings are shared too', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); await a.engine.seed();
    const b = machine(s, 'bob', 'editor'); await b.engine.pull();
    const v = defaultValuation(); v.inputs.multiple.mid = 9;
    edit(a, (p) => ({ ...p, valuation: v })); await a.engine.push();
    expect(b.project.valuation.inputs.multiple.mid).toBe(9);
  });
});

describe('catching up on missed live updates', () => {
  it('refresh applies changes and deletions that live updates did not deliver', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner');
    const rep = { id: 'r1', templateId: 'board', name: 'R', createdAt: '2027-01-01T00:00:00Z', asOf: '', model: 'm', options: {} as never, sections: [] };
    edit(a, (p) => ({ ...p, reports: [rep] })); await a.engine.seed();
    const b = machine(s, 'bob', 'editor'); await b.engine.pull();
    s.listeners.clear(); // live channel drops
    edit(a, setDso(52)); edit(a, (p) => ({ ...p, reports: [] })); await a.engine.push();
    expect(b.project.inputs.global.dso).toBe(45);
    expect(await b.engine.refresh()).toBe(2);
    expect(b.project.inputs.global.dso).toBe(52); expect(b.project.reports).toHaveLength(0);
    expect(await b.engine.refresh()).toBe(0);
  });
});

describe('resuming after a restart', () => {
  it('keeps edits made while away, takes newer changes from others, and flags a clash', async () => {
    const s = new MemoryServer(); const a = machine(s, 'alice', 'owner'); await a.engine.seed();
    const b = machine(s, 'bob', 'editor'); await b.engine.pull();
    const snap = b.engine.snapshot(); b.engine.stop();
    // bob is away: he edits month 0 on his PC; alice edits DSO and month 1 on hers
    edit(b, setMonth(0, 4)); edit(a, setDso(58)); edit(a, setMonth(1, 7)); await a.engine.push();
    const b2 = machine(s, 'bob', 'editor', b.project); await b2.engine.resume(snap);
    expect(b2.project.actuals[0].exa).toBe(4); expect(s.docs.get(ORG)!.get('actual:2027-01')!.data).toMatchObject({ exa: 4 });
    expect(b2.project.inputs.global.dso).toBe(58); expect(b2.project.actuals[1].exa).toBe(7); expect(b2.conflicts).toEqual([]);
    // clash: both change DSO while bob was away
    const snap2 = b2.engine.snapshot(); b2.engine.stop();
    edit(b2, setDso(61)); edit(a, setDso(59)); await a.engine.push();
    const b3 = machine(s, 'bob', 'editor', b2.project); await b3.engine.resume(snap2);
    expect(b3.project.inputs.global.dso).toBe(59); expect(b3.conflicts).toEqual([['inputs:global']]);
  });
});
