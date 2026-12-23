import { emptyActuals, defaultRegister } from '../engine/defaults';
import { emptyCapTable, type CapTable } from '../engine/captable';
import { defaultValuation, type ValSnapshot, type ValuationInputs } from '../engine/valuation';
import type { ActualMonth, Inputs, Project, RegisterRow } from '../engine/types';
import type { ReportDoc } from '../reports/types';

/**
 * A project is shared as many small documents so two people editing different things never collide.
 * Not shared as documents: audit trail and versions (own tables), the selected scenario (a personal view setting).
 */
export type Entities = Record<string, unknown>;

const INPUT_GROUPS: [string, keyof Inputs][] = [
  ['inputs:scenarios', 'scenarioDefs'], ['inputs:global', 'global'], ['inputs:commercial', 'commercial'], ['inputs:directCost', 'directCostPct'],
  ['inputs:headcount', 'headcount'], ['inputs:loadedCost', 'loadedCost'], ['inputs:nonPayroll', 'nonPayroll'],
];

export function splitProject(p: Project): Entities {
  const e: Entities = {};
  e.meta = { company: p.company, name: p.name, modelDate: p.modelDate, startYear: p.inputs.startYear };
  for (const [key, field] of INPUT_GROUPS) e[key] = p.inputs[field];
  e['inputs:funding'] = { equityFunding: p.inputs.equityFunding, capex: p.inputs.capex };
  for (const a of p.actuals) e[`actual:${a.month}`] = a;
  for (const r of p.register) e[`register:${r.id}`] = r;
  for (const [m, steps] of Object.entries(p.closeChecklist)) if (steps.some(Boolean)) e[`check:${m}`] = steps;
  for (const [k, t] of Object.entries(p.closeNotes)) if (t) e[`note:${k}`] = t;
  e.captable = p.captable;
  e['valuation:inputs'] = p.valuation.inputs;
  for (const s of p.valuation.snapshots) e[`valuation:snap:${s.id}`] = s;
  for (const r of p.reports) e[`report:${r.id}`] = r;
  return e;
}

/** Apply one shared document (or its deletion, data === null) to a project. Unknown keys are ignored. */
export function applyEntity(p: Project, key: string, data: unknown | null): Project {
  const inputs = { ...p.inputs };
  const group = INPUT_GROUPS.find(([k]) => k === key);
  if (group) { if (data == null) return p; (inputs as Record<string, unknown>)[group[1]] = data; return { ...p, inputs }; }
  if (key === 'inputs:funding') { if (data == null) return p; const d = data as { equityFunding: number[]; capex: number[] }; return { ...p, inputs: { ...inputs, equityFunding: d.equityFunding, capex: d.capex } }; }
  if (key === 'meta') { if (data == null) return p; const d = data as { company: string; name: string; modelDate: string; startYear: number }; return { ...p, company: d.company, name: d.name, modelDate: d.modelDate, inputs: { ...inputs, startYear: d.startYear ?? inputs.startYear } }; }
  if (key.startsWith('actual:')) {
    const month = key.slice(7); const i = p.actuals.findIndex((a) => a.month === month);
    if (i < 0) return p;
    const actuals = p.actuals.slice(); actuals[i] = data == null ? emptyActuals(p.inputs.startYear)[i] : (data as ActualMonth); return { ...p, actuals };
  }
  if (key.startsWith('register:')) {
    if (data == null) return p;
    const id = key.slice(9); const i = p.register.findIndex((r) => r.id === id); const register = p.register.slice();
    if (i < 0) register.push(data as RegisterRow); else register[i] = data as RegisterRow; return { ...p, register };
  }
  if (key.startsWith('check:')) { const c = { ...p.closeChecklist }; if (data == null) delete c[key.slice(6)]; else c[key.slice(6)] = data as boolean[]; return { ...p, closeChecklist: c }; }
  if (key.startsWith('note:')) { const c = { ...p.closeNotes }; if (data == null) delete c[key.slice(5)]; else c[key.slice(5)] = data as string; return { ...p, closeNotes: c }; }
  if (key === 'captable') return data == null ? p : { ...p, captable: data as CapTable };
  if (key === 'valuation:inputs') return data == null ? p : { ...p, valuation: { ...p.valuation, inputs: { ...defaultValuation().inputs, ...(data as ValuationInputs) } } };
  if (key.startsWith('valuation:snap:')) {
    const id = key.slice(15); const rest = p.valuation.snapshots.filter((s) => s.id !== id);
    return { ...p, valuation: { ...p.valuation, snapshots: data == null ? rest : [...rest, data as ValSnapshot] } };
  }
  if (key.startsWith('report:')) {
    const id = key.slice(7); const rest = p.reports.filter((r) => r.id !== id);
    return { ...p, reports: data == null ? rest : [(data as ReportDoc), ...rest].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) };
  }
  return p;
}

export function applyAll(base: Project, docs: { key: string; data: unknown }[]): Project {
  let p = base;
  for (const d of docs) p = applyEntity(p, d.key, d.data);
  return p;
}

/** A blank project to receive a workspace's documents. */
export function blankProject(template: Project): Project {
  return { ...template, inputs: { ...template.inputs }, actuals: emptyActuals(template.inputs.startYear), register: defaultRegister(), closeChecklist: {}, closeNotes: {}, captable: emptyCapTable(), valuation: defaultValuation(), reports: [] };
}

export function stable(v: unknown): string {
  return JSON.stringify(v, (_k, val) => (val && typeof val === 'object' && !Array.isArray(val) ? Object.fromEntries(Object.entries(val as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))) : val));
}
/** Compact 53-bit hash (cyrb53) of the canonical JSON, small enough to remember between sessions. */
export function hashOf(v: unknown): string {
  const str = stable(v); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ':' + str.length;
}
