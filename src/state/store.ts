import { create } from 'zustand';
import { useMemo } from 'react';
import { newProject, emptyActuals, defaultRegister } from '../engine/defaults';
import { emptyCapTable, type CapTable } from '../engine/captable';
import { defaultValuation, type ValuationState } from '../engine/valuation';
import { runModel } from '../engine/model';
import { runChecks, overallHealth, integrityOk } from '../engine/checks';
import { summarizeActuals, varianceReview } from '../engine/actuals';
import { nowIso, uid } from '../engine/format';
import type { ReportDoc } from '../reports/types';
import type { ActualField, ActualMonth, AuditEntry, Inputs, Project, RegisterRow, Scenario, VersionSnapshot } from '../engine/types';

export type PageId =
  | 'dashboard' | 'assumptions' | 'revenue' | 'operating' | 'pnl' | 'cashflow' | 'balance' | 'checks'
  | 'growth' | 'captable' | 'valuation' | 'workspace' | 'actuals' | 'close' | 'variance' | 'register' | 'studio' | 'reports' | 'history' | 'notes';

export const CLOSE_STEPS = [
  { title: 'Close the month', detail: 'Reconcile bank, billing, accounts receivable, supplier balances, payroll and fixed assets.', evidence: 'Bank reconciliation, trial balance, invoices, payroll register.' },
  { title: 'Enter actuals', detail: 'Enter closed-month results in Actuals. Leave future months blank.', evidence: 'Source references in the Notes column.' },
  { title: 'Review variances', detail: 'Compare actual results with the forecast. Explain price, volume, timing, mix and cost differences.', evidence: 'Variance commentary and action owner.' },
  { title: 'Update assumptions', detail: 'Change forward-looking assumptions only when there is new evidence or an approved decision.', evidence: 'Assumption Register entry and approval.' },
  { title: 'Re-forecast cash', detail: 'Refresh collections, supplier payments, hiring, CAPEX and funding timing.', evidence: '13-week cash forecast and funding status.' },
  { title: 'Run model checks', detail: 'Review balance sheet, revenue tie-out, cash tie-out, negative cash and funding shortfall.', evidence: 'All control checks resolved or explained.' },
  { title: 'Approve and archive', detail: 'Save a dated version and record who approved it.', evidence: 'Version number, date, approver and change log.' },
] as const;

type Path = (string | number)[];
const getAt = (obj: unknown, path: Path): unknown => path.reduce<unknown>((o, k) => (o as Record<string | number, unknown>)?.[k], obj);
function setAt<T>(obj: T, path: Path, value: unknown): T {
  const clone = structuredClone(obj);
  let cur = clone as Record<string | number, unknown>;
  for (let i = 0; i < path.length - 1; i++) cur = cur[path[i]] as Record<string | number, unknown>;
  cur[path[path.length - 1]] = value;
  return clone;
}

interface AppState {
  project: Project;
  filePath: string | null;
  dirtySinceFileSave: boolean;
  user: string;
  version: string;
  page: PageId;
  toast: { id: number; text: string; tone: 'ok' | 'warn' | 'bad' } | null;
  canEdit: boolean;
  setCanEdit(v: boolean): void;
  setProjectFromSync(p: Project): void;
  batchDepth: number;
  batchCount: number;
  batchArea: string;

  setPage(p: PageId): void;
  setUser(u: string): void;
  setMeta(v: { user?: string; version?: string }): void;
  say(text: string, tone?: 'ok' | 'warn' | 'bad'): void;

  setScenario(s: Scenario): void;
  editInput(path: Path, value: number, area: string, label: string): void;
  setProjectField(field: 'company' | 'name' | 'modelDate', value: string): void;
  editActual(monthIdx: number, field: ActualField, value: number | null, label: string): void;
  editActualText(monthIdx: number, field: 'notes', value: string): void;
  setClosed(monthIdx: number, closed: boolean): void;
  editRegister(id: string, field: keyof RegisterRow, value: string): void;
  toggleClose(month: string, step: number): void;
  setCloseNote(month: string, text: string): void;
  runBatch(area: string, fn: () => void): void;

  saveVersion(label: string, approver: string, changeLog: string): void;
  restoreVersion(id: string): void;
  deleteVersion(id: string): void;
  setCapTable(ct: CapTable, label: string): void;
  setValuation(v: ValuationState, label: string): void;
  saveReport(doc: ReportDoc): void;
  deleteReport(id: string): void;

  loadProject(p: Project, filePath: string | null): void;
  replaceFromExcel(inputs: Inputs, actuals: ActualMonth[], register: RegisterRow[], fileName: string): void;
  resetToDemo(): void;
  markFileSaved(path: string | null): void;
}

const MAX_AUDIT = 5000;

export function normalizeProject(raw: unknown): Project {
  const base = newProject();
  const p = raw as Partial<Project>;
  if (!p || typeof p !== 'object' || !p.inputs) throw new Error('Not an Openwist project file.');
  const inputs = { ...base.inputs, ...p.inputs } as Inputs;
  const actuals = Array.isArray(p.actuals) && p.actuals.length === 60 ? p.actuals : emptyActuals(inputs.startYear);
  const register = Array.isArray(p.register) && p.register.length ? p.register : defaultRegister();
  return {
    ...base, ...p, schema: 1, inputs, actuals, register,
    closeChecklist: p.closeChecklist ?? {}, closeNotes: p.closeNotes ?? {}, audit: p.audit ?? [], versions: p.versions ?? [], reports: p.reports ?? [], captable: p.captable ?? emptyCapTable(), valuation: p.valuation ? { inputs: { ...defaultValuation().inputs, ...p.valuation.inputs }, snapshots: p.valuation.snapshots ?? [] } : defaultValuation(),
  };
}

export const useApp = create<AppState>((set, get) => {
  const audit = (area: string, field: string, from: string, to: string) => {
    const s = get();
    if (!s.canEdit) return;
    if (s.batchDepth > 0) { set({ batchCount: s.batchCount + 1 }); return; }
    const entries = s.project.audit;
    const last = entries[entries.length - 1];
    const now = Date.now();
    // Coalesce rapid re-edits of the same field by the same person into one entry, keeping the original "from".
    if (last && last.user === s.user && last.area === area && last.field === field && now - new Date(last.ts).getTime() < 4000) {
      const merged = { ...last, to, ts: nowIso() };
      set({ project: { ...s.project, audit: [...entries.slice(0, -1), merged] } });
      return;
    }
    const e: AuditEntry = { ts: nowIso(), user: s.user, area, field, from, to };
    set({ project: { ...s.project, audit: [...entries, e].slice(-MAX_AUDIT) } });
  };
  const touch = (project: Project): boolean => {
    if (!get().canEdit) { get().say('View only. Your role cannot change data.', 'warn'); return false; }
    set({ project, dirtySinceFileSave: true }); return true;
  };

  return {
    project: newProject(),
    filePath: null,
    dirtySinceFileSave: false,
    user: 'user',
    version: '1.0.0',
    page: 'dashboard',
    toast: null,
    canEdit: true,
    setCanEdit: (canEdit) => set({ canEdit }),
    setProjectFromSync: (project) => set({ project }),
    batchDepth: 0, batchCount: 0, batchArea: '',

    setPage: (page) => set({ page }),
    setUser: (user) => set({ user: user.trim() || 'user' }),
    setMeta: (v) => set((s) => ({ user: v.user ?? s.user, version: v.version ?? s.version })),
    say: (text, tone = 'ok') => {
      const id = Date.now();
      set({ toast: { id, text, tone } });
      setTimeout(() => { if (get().toast?.id === id) set({ toast: null }); }, 4200);
    },

    setScenario: (scenario) => {
      const s = get();
      const from = s.project.inputs.scenario;
      if (from === scenario) return;
      touch({ ...s.project, inputs: { ...s.project.inputs, scenario } });
      audit('Scenario', 'Selected scenario', from, scenario);
    },

    editInput: (path, value, area, label) => {
      const s = get();
      const from = getAt(s.project.inputs, path);
      if (from === value) return;
      touch({ ...s.project, inputs: setAt(s.project.inputs, path, value) });
      audit(area, label, String(from), String(value));
    },

    setProjectField: (field, value) => {
      const s = get();
      if (s.project[field] === value) return;
      touch({ ...s.project, [field]: value });
    },

    editActual: (i, field, value, label) => {
      const s = get();
      const m = s.project.actuals[i];
      if (!m || m[field] === value) return;
      const actuals = s.project.actuals.slice();
      actuals[i] = { ...m, [field]: value };
      touch({ ...s.project, actuals });
      audit('Actuals', `${m.month} ${label}`, m[field] == null ? '' : String(m[field]), value == null ? '' : String(value));
    },
    editActualText: (i, field, value) => {
      const s = get();
      const m = s.project.actuals[i];
      if (!m || m[field] === value) return;
      const actuals = s.project.actuals.slice();
      actuals[i] = { ...m, [field]: value };
      touch({ ...s.project, actuals });
      audit('Actuals', `${m.month} Notes`, m[field], value);
    },
    setClosed: (i, closed) => {
      const s = get();
      const m = s.project.actuals[i];
      if (!m || m.closed === closed) return;
      const actuals = s.project.actuals.slice();
      actuals[i] = { ...m, closed };
      touch({ ...s.project, actuals });
      audit('Month close', m.month, m.closed ? 'closed' : 'open', closed ? 'closed' : 'open');
    },

    editRegister: (id, field, value) => {
      const s = get();
      const idx = s.project.register.findIndex((r) => r.id === id);
      if (idx < 0) return;
      const row = s.project.register[idx];
      if (row[field] === value) return;
      const register = s.project.register.slice();
      register[idx] = { ...row, [field]: value } as RegisterRow;
      touch({ ...s.project, register });
      audit('Register', `${row.assumption} · ${String(field)}`, String(row[field]), value);
    },

    toggleClose: (month, step) => {
      const s = get();
      const cur = s.project.closeChecklist[month] ?? new Array(CLOSE_STEPS.length).fill(false);
      const next = cur.slice(); next[step] = !next[step];
      touch({ ...s.project, closeChecklist: { ...s.project.closeChecklist, [month]: next } });
      audit('Month close', `${month} step ${step + 1}`, String(cur[step]), String(next[step]));
    },
    setCloseNote: (month, text) => {
      const s = get();
      touch({ ...s.project, closeNotes: { ...s.project.closeNotes, [month]: text } });
    },

    runBatch: (area, fn) => {
      set((s) => ({ batchDepth: s.batchDepth + 1, batchArea: area }));
      try { fn(); } finally {
        const s = get();
        const n = s.batchCount;
        set({ batchDepth: s.batchDepth - 1, batchCount: s.batchDepth - 1 === 0 ? 0 : n });
        if (s.batchDepth - 1 === 0 && n > 0) audit(area, `Bulk edit`, '', `${n} cell(s) changed (paste or import)`);
      }
    },

    saveVersion: (label, approver, changeLog) => {
      const s = get();
      const m = runModel(s.project.inputs);
      const items = runChecks(s.project.inputs, m, s.project.register, s.project.actuals, s.project.captable);
      const snap: VersionSnapshot = {
        id: uid(), ts: nowIso(), label: label.trim() || `Version ${s.project.versions.length + 1}`, approver: approver.trim(), changeLog: changeLog.trim(),
        inputs: structuredClone(s.project.inputs), actuals: structuredClone(s.project.actuals), register: structuredClone(s.project.register),
        summary: { revenue2031: m.revenue.total[4], endingCash2031: m.cash.ending[4], scenario: m.scenario, healthy: integrityOk(items) },
      };
      touch({ ...s.project, versions: [snap, ...s.project.versions] });
      audit('Versions', 'Saved version', '', snap.label);
    },
    restoreVersion: (id) => {
      const s = get();
      const v = s.project.versions.find((x) => x.id === id);
      if (!v) return;
      touch({ ...s.project, inputs: structuredClone(v.inputs), actuals: structuredClone(v.actuals), register: structuredClone(v.register) });
      audit('Versions', 'Restored version', '', v.label);
    },
    deleteVersion: (id) => {
      const s = get();
      touch({ ...s.project, versions: s.project.versions.filter((v) => v.id !== id) });
    },

    setValuation: (v, label) => {
      const s = get();
      touch({ ...s.project, valuation: v });
      audit('Valuation', label, '', '');
    },
    setCapTable: (ct, label) => {
      const s = get();
      touch({ ...s.project, captable: ct });
      audit('Cap table', label, '', '');
    },
    saveReport: (doc) => {
      const s = get();
      const exists = s.project.reports.some((r) => r.id === doc.id);
      const reports = exists ? s.project.reports.map((r) => (r.id === doc.id ? doc : r)) : [doc, ...s.project.reports].slice(0, 30);
      touch({ ...s.project, reports });
      if (!exists) audit('Reports', 'Generated report', '', doc.name);
    },
    deleteReport: (id) => {
      const s = get();
      touch({ ...s.project, reports: s.project.reports.filter((r) => r.id !== id) });
    },

    loadProject: (p, filePath) => set({ project: p, filePath, dirtySinceFileSave: false, page: 'dashboard' }),
    replaceFromExcel: (inputs, actuals, register, fileName) => {
      const s = get();
      touch({ ...s.project, inputs, actuals, register });
      audit('Import', 'Excel import', '', fileName);
    },
    resetToDemo: () => {
      const s = get();
      const fresh = newProject();
      touch({ ...fresh, audit: s.project.audit, versions: s.project.versions });
      audit('Import', 'Reset', '', 'Restored demonstration assumptions');
    },
    markFileSaved: (path) => set({ filePath: path ?? get().filePath, dirtySinceFileSave: false }),
  };
});

/** Everything derived from the project, memoised on the slices that matter. */
export function useDerived() {
  const project = useApp((s) => s.project);
  const { inputs, actuals, register } = project;
  const model = useMemo(() => runModel(inputs), [inputs]);
  const checks = useMemo(() => runChecks(inputs, model, register, actuals, project.captable), [inputs, model, register, actuals, project.captable]);
  const health = useMemo(() => overallHealth(checks), [checks]);
  const integrity = useMemo(() => integrityOk(checks), [checks]);
  const actualsSummary = useMemo(() => summarizeActuals(actuals, inputs.startYear), [actuals, inputs.startYear]);
  const variance = useMemo(() => varianceReview(actuals, model, inputs.startYear), [actuals, model, inputs.startYear]);
  const scenarioModels = useMemo(
    () => ({ Downside: runModel(inputs, 'Downside'), Base: runModel(inputs, 'Base'), Upside: runModel(inputs, 'Upside') }),
    [inputs],
  );
  return { project, model, checks, health, integrity, actualsSummary, variance, scenarioModels };
}
