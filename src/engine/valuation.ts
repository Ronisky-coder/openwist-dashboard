import { runModel } from './model';
import { computeCapTable, STATUS_SETS, type CapTable } from './captable';
import { monthlyKpis, cmgr } from './kpis';
import type { ActualMonth, Project, RegisterRow } from './types';
import type { CheckItem } from './checks';

/**
 * Indicative pre-money valuation from three recognised methods, shown as a range, never a single "true" number.
 * Pre-money = what the company is worth before the new investment arrives.
 * All money in KES millions. Every input is an assumption that needs a source; the defaults are placeholders.
 */
export type Case = 'low' | 'mid' | 'high';
export interface Triple { low: number; mid: number; high: number }

export interface ValuationInputs {
  investment: number; // KESm being raised (for the VC method and ownership)
  netDebt: number; // KESm
  metric: 'forward' | 'runrate'; // revenue the multiple is applied to
  multiple: Triple; // EV / revenue
  dcf: { discount: Triple; exitMultiple: Triple; probability: Triple };
  vc: { exitMultiple: Triple; targetMoic: Triple; retention: number | null }; // retention null = derive from planned rounds
  weights: { multiple: number; dcf: number; vc: number };
  sources: Record<string, string>; // where each assumption comes from
}
export interface ValSnapshot {
  id: string; date: string; label: string; low: number; mid: number; high: number;
  forwardRevenue: number; runRate: number | null; monthlyGrowth: number | null; cash: number | null; evidence: number; investment: number;
}
export interface ValuationState { inputs: ValuationInputs; snapshots: ValSnapshot[] }

export const defaultValuation = (): ValuationState => ({
  inputs: {
    investment: 125, netDebt: 0, metric: 'forward',
    multiple: { low: 2, mid: 4, high: 7 },
    dcf: { discount: { low: 0.55, mid: 0.45, high: 0.35 }, exitMultiple: { low: 2, mid: 4, high: 6 }, probability: { low: 0.4, mid: 0.55, high: 0.7 } },
    vc: { exitMultiple: { low: 2, mid: 4, high: 6 }, targetMoic: { low: 15, mid: 10, high: 7 }, retention: null },
    weights: { multiple: 40, dcf: 25, vc: 35 },
    sources: {},
  },
  snapshots: [],
});

export interface MethodResult { id: 'multiple' | 'dcf' | 'vc'; label: string; low: number; mid: number; high: number; usable: boolean; note: string; detail: Record<Case, Record<string, number>> }
export interface Evidence { score: number; label: 'Low' | 'Medium' | 'High'; parts: { name: string; score: number; weight: number; detail: string }[] }
export interface ValuationResult {
  methods: MethodResult[]; low: number; mid: number; high: number; weightsUsed: Record<string, number>;
  evidence: Evidence; warnings: string[];
  metrics: { forwardRevenue: number; runRate: number | null; revenueUsed: number; metricUsed: 'forward' | 'runrate'; cash: number; monthlyGrowth: number | null; impliedMultipleMid: number | null; investorOwnershipMid: number | null };
}

const CASES: Case[] = ['low', 'mid', 'high'];
const floor0 = (v: number) => Math.max(0, v);

export function evidenceQuality(register: RegisterRow[], actuals: ActualMonth[], captable: CapTable, fundingModelled: number[], startYear: number, checks: CheckItem[]): Evidence {
  const high = register.filter((r) => r.impact === 'High');
  const approved = high.filter((r) => r.status === 'Approved' && r.confidence !== '' && r.confidence !== 'Low').length;
  const closed = actuals.filter((a) => a.closed).length;
  const planned = fundingModelled.reduce((a, b) => a + b, 0);
  const backed = (() => { let s = 0; const r = computeCapTable(captable, STATUS_SETS.committed).rounds; for (const x of r) if (x.kind === 'priced') { const y = Number(x.date.slice(0, 4)) - startYear; if (y >= 0 && y < 5) s += Math.min(x.investment, fundingModelled[y] ?? 0); } return s; })();
  const integrity = checks.filter((c) => c.group === 'Integrity').every((c) => c.severity === 'pass');
  const parts = [
    { name: 'High-impact assumptions approved', weight: 40, score: high.length ? approved / high.length : 0, detail: `${approved} of ${high.length}` },
    { name: 'Months of closed actuals', weight: 25, score: Math.min(1, closed / 12), detail: `${closed} closed (12 or more is full marks)` },
    { name: 'Planned funding backed by signed or received rounds', weight: 20, score: planned > 0 ? backed / planned : 0, detail: planned > 0 ? `${backed.toFixed(1)} of ${planned.toFixed(1)}` : 'none planned' },
    { name: 'Model checks clean', weight: 10, score: integrity ? 1 : 0, detail: integrity ? 'pass' : 'failing' },
    { name: 'Cap table recorded', weight: 5, score: captable.rounds.length > 0 ? 1 : 0, detail: captable.rounds.length ? 'yes' : 'no' },
  ];
  const score = Math.round(parts.reduce((a, p) => a + p.score * p.weight, 0));
  return { score, label: score < 35 ? 'Low' : score < 65 ? 'Medium' : 'High', parts };
}

export function computeValuation(
  project: Pick<Project, 'inputs' | 'actuals' | 'register' | 'captable'>, v: ValuationInputs, checks: CheckItem[] = [], fromIndex = 0,
): ValuationResult {
  const m = runModel(project.inputs);
  const warnings: string[] = [];
  const kp = monthlyKpis(project.actuals);
  const lastK = kp[kp.length - 1];
  const runRate = lastK && lastK.revenue > 0 ? lastK.revenue * 12 : null;
  const forward = m.pnl.revenue[fromIndex] ?? 0;
  let metricUsed = v.metric;
  if (metricUsed === 'runrate' && runRate == null) { metricUsed = 'forward'; warnings.push('No closed month with revenue, so the revenue multiple uses forecast revenue instead of the run rate.'); }
  const revenueUsed = metricUsed === 'runrate' ? (runRate as number) : forward;
  const cash = project.inputs.global.openingCash;
  const N = m.years.length - fromIndex;
  const finalRev = m.pnl.revenue[m.years.length - 1];

  // --- retention after future planned rounds (VC method) ---
  const planned = computeCapTable(project.captable, STATUS_SETS.all).rounds.filter((r) => r.kind === 'priced' && (r.status === 'Planned' || r.status === 'Term sheet'));
  const futureDilution = planned.length ? 1 - planned.reduce((a, r) => a * (1 - r.dilution), 1) : null;
  const retention = v.vc.retention ?? (futureDilution != null ? 1 - futureDilution : 0.7);

  const multiple = ((): MethodResult => {
    const d = {} as MethodResult['detail'];
    for (const c of CASES) { const ev = revenueUsed * v.multiple[c]; d[c] = { enterpriseValue: ev, equity: ev + cash - v.netDebt, multiple: v.multiple[c] }; }
    return { id: 'multiple', label: `Revenue multiple (${metricUsed === 'runrate' ? 'run rate' : 'forecast ' + m.years[fromIndex]})`, low: floor0(d.low.equity), mid: floor0(d.mid.equity), high: floor0(d.high.equity), usable: revenueUsed > 0, note: revenueUsed > 0 ? 'Revenue × a multiple you evidence from comparable companies or deals.' : 'No revenue to apply a multiple to.', detail: d };
  })();

  const dcf = ((): MethodResult => {
    const d = {} as MethodResult['detail'];
    const fcf = m.cash.operating.map((o, i) => o + m.cash.capex[i]);
    for (const c of CASES) {
      const r = v.dcf.discount[c];
      let pv = 0;
      for (let i = fromIndex; i < m.years.length; i++) pv += fcf[i] / Math.pow(1 + r, i - fromIndex + 1);
      const tv = finalRev * v.dcf.exitMultiple[c];
      const pvTv = (tv * v.dcf.probability[c]) / Math.pow(1 + r, N);
      const ev = pv + pvTv;
      d[c] = { pvCashFlows: pv, terminalValue: tv, pvTerminal: pvTv, enterpriseValue: ev, equity: ev + cash - v.netDebt, discount: r, probability: v.dcf.probability[c] };
    }
    return { id: 'dcf', label: 'Discounted cash flow', low: floor0(d.low.equity), mid: floor0(d.mid.equity), high: floor0(d.high.equity), usable: finalRev > 0, note: 'Forecast cash flows (burn included) plus a probability-weighted exit value, discounted at venture-stage rates.', detail: d };
  })();

  const vc = ((): MethodResult => {
    const d = {} as MethodResult['detail'];
    for (const c of CASES) {
      const exit = finalRev * v.vc.exitMultiple[c];
      const post = (exit * retention) / v.vc.targetMoic[c];
      d[c] = { exitValue: exit, postMoney: post, preMoney: post - v.investment, retention, targetMoic: v.vc.targetMoic[c] };
    }
    const neg = CASES.some((c) => d[c].preMoney < 0);
    if (neg) warnings.push('In the venture capital method the raise is larger than the value the exit supports in at least one case; that case is shown as zero.');
    return { id: 'vc', label: `Venture capital method (${m.years[m.years.length - 1]} exit)`, low: floor0(d.low.preMoney), mid: floor0(d.mid.preMoney), high: floor0(d.high.preMoney), usable: finalRev > 0, note: `Exit value × the share you keep after future rounds (${(retention * 100).toFixed(0)}%) ÷ the return investors need, less the raise.`, detail: d };
  })();

  const methods = [multiple, dcf, vc];
  const w = { multiple: v.weights.multiple, dcf: v.weights.dcf, vc: v.weights.vc };
  const used: Record<string, number> = {};
  for (const mt of methods) used[mt.id] = mt.usable && w[mt.id] > 0 ? w[mt.id] : 0;
  const tw = Object.values(used).reduce((a, b) => a + b, 0);
  const blend = (c: Case) => (tw > 0 ? methods.reduce((a, mt) => a + mt[c] * used[mt.id], 0) / tw : 0);
  const weightsUsed = Object.fromEntries(Object.entries(used).map(([k, x]) => [k, tw > 0 ? x / tw : 0]));
  if (tw === 0) warnings.push('No method can be used: set weights above zero and make sure the forecast has revenue.');
  const ev = evidenceQuality(project.register, project.actuals, project.captable, project.inputs.equityFunding, project.inputs.startYear, checks);
  if (ev.label === 'Low') warnings.push('Evidence quality is low: the range reflects unevidenced assumptions. Treat it as a planning illustration, not a price.');
  const mid = blend('mid');
  const cm = cmgr(kp);
  return {
    methods, low: blend('low'), mid, high: blend('high'), weightsUsed, evidence: ev, warnings,
    metrics: { forwardRevenue: forward, runRate, revenueUsed, metricUsed, cash, monthlyGrowth: cm ? cm.rate : null, impliedMultipleMid: revenueUsed > 0 ? mid / revenueUsed : null, investorOwnershipMid: mid + v.investment > 0 ? v.investment / (mid + v.investment) : null },
  };
}

export interface SensRow { driver: string; down: number; up: number; downLabel: string; upLabel: string }
/** One-at-a-time sensitivity of the blended mid value. */
export function sensitivity(project: Pick<Project, 'inputs' | 'actuals' | 'register' | 'captable'>, v: ValuationInputs, checks: CheckItem[] = []): { base: number; rows: SensRow[] } {
  const base = computeValuation(project, v, checks).mid;
  const run = (mutV?: (x: ValuationInputs) => void, mutP?: (p: typeof project) => typeof project) => {
    const vv = structuredClone(v); mutV?.(vv);
    const pp = mutP ? mutP(structuredClone(project)) : project;
    return computeValuation(pp, vv, checks).mid;
  };
  const scaleRev = (f: number) => (p: typeof project) => { for (const s of ['Downside', 'Base', 'Upside'] as const) p.inputs.scenarioDefs[s].revenue *= f; return p; };
  const shift = (t: Triple, d: number) => { t.low += d; t.mid += d; t.high += d; };
  const mul = (t: Triple, f: number) => { t.low *= f; t.mid *= f; t.high *= f; };
  const rows: SensRow[] = [
    { driver: 'Forecast revenue', downLabel: '−20%', upLabel: '+20%', down: run(undefined, scaleRev(0.8)), up: run(undefined, scaleRev(1.2)) },
    { driver: 'Discount rate', downLabel: '+5 pts', upLabel: '−5 pts', down: run((x) => shift(x.dcf.discount, 0.05)), up: run((x) => shift(x.dcf.discount, -0.05)) },
    { driver: 'Exit multiple (DCF and VC)', downLabel: '−25%', upLabel: '+25%', down: run((x) => { mul(x.dcf.exitMultiple, 0.75); mul(x.vc.exitMultiple, 0.75); }), up: run((x) => { mul(x.dcf.exitMultiple, 1.25); mul(x.vc.exitMultiple, 1.25); }) },
    { driver: 'Revenue multiple', downLabel: '−25%', upLabel: '+25%', down: run((x) => mul(x.multiple, 0.75)), up: run((x) => mul(x.multiple, 1.25)) },
    { driver: 'Investor return target', downLabel: '+25%', upLabel: '−25%', down: run((x) => mul(x.vc.targetMoic, 1.25)), up: run((x) => mul(x.vc.targetMoic, 0.75)) },
    { driver: 'Probability of reaching plan', downLabel: '−10 pts', upLabel: '+10 pts', down: run((x) => shift(x.dcf.probability, -0.1)), up: run((x) => shift(x.dcf.probability, 0.1)) },
  ].sort((a, b) => Math.abs(b.up - b.down) - Math.abs(a.up - a.down));
  return { base, rows };
}

/** How the method outputs compare with real priced rounds recorded in the cap table (a reality check, not a proof). */
export function compareWithRounds(captable: CapTable, r: ValuationResult): { round: string; date: string; status: string; actual: number; modelMid: number; ratio: number | null; impliedMultiple: number | null }[] {
  return computeCapTable(captable, STATUS_SETS.all).rounds.filter((x) => x.kind === 'priced' && x.preMoney > 0).map((x) => ({
    round: x.name, date: x.date, status: x.status, actual: x.preMoney, modelMid: r.mid, ratio: r.mid > 0 ? r.mid / x.preMoney : null,
    impliedMultiple: r.metrics.revenueUsed > 0 ? x.preMoney / r.metrics.revenueUsed : null,
  }));
}

export function makeSnapshot(id: string, date: string, label: string, r: ValuationResult, investment: number): ValSnapshot {
  return { id, date, label, low: r.low, mid: r.mid, high: r.high, forwardRevenue: r.metrics.forwardRevenue, runRate: r.metrics.runRate, monthlyGrowth: r.metrics.monthlyGrowth, cash: r.metrics.cash, evidence: r.evidence.score, investment };
}
/** Change between consecutive snapshots, oldest first. */
export function snapshotGrowth(s: ValSnapshot[]): { id: string; change: number | null; days: number }[] {
  const o = [...s].sort((a, b) => (a.date < b.date ? -1 : 1));
  return o.map((x, i) => ({ id: x.id, change: i > 0 && o[i - 1].mid > 0 ? x.mid / o[i - 1].mid - 1 : null, days: i > 0 ? Math.round((Date.parse(x.date) - Date.parse(o[i - 1].date)) / 86400000) : 0 }));
}
