import { fmtM, fmtPct } from '../engine/format';
import { monthLabel, monthMetrics, stressTests, type Snapshot } from '../advisor/context';
import { varianceReview } from '../engine/actuals';
import { SCENARIOS, type Project, type Scenario } from '../engine/types';
import { runModel } from '../engine/model';
import type { ChartBlock, TableBlock } from './types';

const f2 = (v: number) => fmtM(v, 2) || '0.00';
const f1 = (v: number) => fmtM(v, 1) || '0.0';
const dash = (v: number | null | undefined, fn = f2) => (v == null ? '—' : fn(v));

export function forecastSummary({ model: m }: Snapshot): TableBlock {
  return {
    title: `Forecast summary, ${m.scenario} case (KES millions)`,
    columns: ['', ...m.years],
    rows: [
      ['Revenue', ...m.pnl.revenue.map(f1)], ['Gross profit', ...m.grossProfit.map(f1)], ['Gross margin', ...m.grossMargin.map((v) => fmtPct(v, 1))],
      ['EBITDA', ...m.pnl.ebitda.map(f1)], ['Net income', ...m.pnl.netIncome.map(f1)], ['Operating cash flow', ...m.cash.operating.map(f1)],
      ['Planned equity funding', ...m.cash.equity.map(f1)], ['Ending cash', ...m.cash.ending.map(f1)], ['End-year FTE', ...m.operating.fteTotal.map(String)],
    ],
  };
}
export function revenueMix({ model: m }: Snapshot): TableBlock {
  const tot = m.revenue.total;
  const share = (v: number[]) => `${((v[4] / (tot[4] || 1)) * 100).toFixed(0)}%`;
  return {
    title: 'Revenue by stream (KES millions)',
    columns: ['', ...m.years, `Share ${m.years[4]}`],
    rows: [
      ['Exa subscriptions', ...m.revenue.exa.map(f1), share(m.revenue.exa)], ['API / hosted inference', ...m.revenue.api.map(f1), share(m.revenue.api)],
      ['Institutional / deployment', ...m.revenue.institutional.map(f1), share(m.revenue.institutional)], ['Implementation / services', ...m.revenue.services.map(f1), share(m.revenue.services)],
      ['Datasets, tooling, other', ...m.revenue.other.map(f1), share(m.revenue.other)], ['Total', ...tot.map(f1), '100%'],
    ],
  };
}
export function cashTable({ model: m, project }: Snapshot): TableBlock {
  return {
    title: `Cash against the KES ${project.inputs.global.minCash}m minimum (KES millions)`,
    columns: ['', ...m.years],
    rows: [['Ending cash', ...m.cash.ending.map(f1)], ['Minimum cash', ...m.cash.minimum.map(f1)], ['Shortfall vs minimum', ...m.cash.shortfall.map(f1)], ['Planned equity funding', ...m.cash.equity.map(f1)]],
  };
}
export function stressTable({ project }: Snapshot): TableBlock {
  const t = stressTests(project.inputs);
  return {
    title: 'Stress tests (KES millions)',
    columns: ['Case', 'Lowest year-end cash', 'Year', 'Peak shortfall', 'EBITDA positive from'],
    rows: t.map((x) => [x.name, f1(x.lowestCash), x.lowestYear, f1(x.peakShortfall), x.ebitdaPositive]),
    note: 'Pre-computed by the app on the selected scenario. Each row changes one assumption.',
  };
}
export function scenarioTable({ project, model: m }: Snapshot): TableBlock {
  const rows = SCENARIOS.map((s) => {
    const x = scenarioRun(project, s);
    return [s + (s === m.scenario ? ' (selected)' : ''), f1(x.revenue), f1(x.ebitda), f1(x.lowest), x.be];
  });
  return { title: `Scenarios, ${m.years[4]} (KES millions)`, columns: ['Scenario', 'Revenue', 'EBITDA', 'Lowest cash', 'EBITDA positive'], rows };
}
function scenarioRun(project: Project, s: Scenario) {
  const x = runModel(project.inputs, s);
  return { revenue: x.pnl.revenue[4], ebitda: x.pnl.ebitda[4], lowest: x.kpis.lowestCash, be: x.kpis.ebitdaPositiveYear };
}
export function evidenceTable({ project }: Snapshot): TableBlock {
  return {
    title: 'Assumption evidence status',
    columns: ['Assumption', 'Impact', 'Status', 'Confidence'],
    rows: project.register.map((r) => [r.assumption, r.impact, r.status, r.confidence || 'Not rated']),
  };
}
export function checksTable({ checks }: Snapshot): TableBlock {
  return {
    title: 'Model checks needing attention',
    columns: ['Check', 'Status'],
    rows: checks.filter((c) => c.severity !== 'pass').map((c) => [c.label, c.severity === 'fail' ? 'Fail' : 'Review']),
    note: checks.every((c) => c.severity === 'pass') ? 'All checks pass.' : undefined,
  };
}

/** The focus month plus up to two earlier closed months, side by side. */
export function monthTable({ project }: Snapshot, month: string | null): TableBlock {
  const all = project.actuals.map(monthMetrics);
  const idx = month ? all.findIndex((x) => x.month === month) : -1;
  const upTo = idx >= 0 ? all.slice(0, idx + 1) : [];
  const cols = upTo.filter((x) => x.hasData).slice(-3);
  const L = (fn: (x: (typeof cols)[number]) => number | null) => cols.map((x) => dash(fn(x)));
  return {
    title: 'Monthly results (KES millions; EBITDA is monthly profit)',
    columns: ['', ...cols.map((x) => monthLabel(x.month) + (x.closed ? '' : ' (open)'))],
    rows: [
      ['Revenue', ...L((x) => x.revenue)], ['Direct costs', ...L((x) => x.cogs)], ['Gross profit', ...L((x) => x.grossProfit)], ['Payroll', ...L((x) => x.payroll)],
      ['Non-payroll expense', ...L((x) => x.nonPayroll)], ['EBITDA', ...L((x) => x.ebitda)], ['Capex', ...L((x) => x.capex)], ['Funding received', ...L((x) => x.funding)],
      ['Closing cash', ...L((x) => x.closingCash)],
    ],
  };
}
export function cashHistoryTable({ project }: Snapshot, month: string | null): TableBlock {
  const rows = project.actuals.map(monthMetrics).filter((x) => x.closed && x.closingCash != null && (!month || x.month <= month)).slice(-6);
  return { title: 'Closing cash, recent closed months (KES millions)', columns: ['Month', 'Closing cash', 'EBITDA'], rows: rows.map((x) => [monthLabel(x.month), f2(x.closingCash ?? 0), f2(x.ebitda)]) };
}
export function varianceTable(s: Snapshot): TableBlock | null {
  const v = varianceReview(s.project.actuals, s.model, s.project.inputs.startYear).filter((x) => x.complete).slice(-1)[0];
  if (!v) return null;
  return {
    title: `FY${v.year} actual vs forecast (KES millions)`, columns: ['Metric', 'Actual', 'Forecast', 'Variance', 'Read'],
    rows: v.lines.map((l) => [l.label, f2(l.actual ?? 0), f2(l.forecast ?? 0), f2(l.variance ?? 0), l.verdict]),
  };
}

export function revenueEbitdaChart({ model: m }: Snapshot): ChartBlock {
  return { kind: 'bars', title: 'Revenue and EBITDA (KES millions)', years: m.years, series: [{ name: 'Revenue', color: '#3f5a73', v: m.pnl.revenue }, { name: 'EBITDA', color: '#9db4ca', v: m.pnl.ebitda }] };
}
export function cashChart({ model: m }: Snapshot): ChartBlock {
  return { kind: 'line', title: 'Ending cash vs minimum (KES millions)', years: m.years, series: [{ name: 'Ending cash', color: '#5b7c99', v: m.cash.ending }, { name: 'Minimum cash', color: '#b5655c', v: m.cash.minimum }] };
}

// ---- growth, percentages and ownership ----
import { annualKpis, monthlyKpis } from '../engine/kpis';
import { anonymize, computeCapTable, fundingByYear, STATUS_SETS } from '../engine/captable';
import { fmtPlain } from '../engine/format';
const P1 = (v: number | null) => (v == null ? '—' : `${fmtPlain(v * 100, 1)}%`);

export function growthMonthly({ project }: Snapshot): TableBlock {
  const k = monthlyKpis(project.actuals).slice(-6);
  return {
    title: 'Monthly growth and margins (closed months)', columns: ['Month', 'Revenue (KESm)', 'Growth MoM', 'Gross margin', 'EBITDA margin', 'Opex % revenue'],
    rows: k.map((x) => [monthLabel(x.month), f2(x.revenue), P1(x.momGrowth), P1(x.grossMargin), P1(x.ebitdaMargin), P1(x.opexPct)]),
    note: k.length ? undefined : 'No closed months yet.',
  };
}
export function growthAnnual({ model: m }: Snapshot): TableBlock {
  const a = annualKpis(m);
  return {
    title: `Forecast growth and ratios, ${m.scenario} case`, columns: ['Year', 'Revenue (KESm)', 'Growth YoY', 'Implied monthly growth', 'Gross margin', 'EBITDA margin', 'Opex % revenue'],
    rows: a.years.map((y) => [y.year, f1(y.revenue), P1(y.yoyGrowth), P1(y.impliedMonthlyGrowth), P1(y.grossMargin), P1(y.ebitdaMargin), P1(y.opexPct)]),
    note: `Compound annual growth rate of revenue: ${P1(a.cagr)}.`,
  };
}
export function mixPercent({ model: m }: Snapshot): TableBlock {
  const a = annualKpis(m).years;
  return { title: 'Revenue mix by stream (% of revenue)', columns: ['', ...m.years], rows: [['Exa subscriptions', ...a.map((y) => P1(y.mix.exa))], ['API / hosted inference', ...a.map((y) => P1(y.mix.api))], ['Institutional / deployment', ...a.map((y) => P1(y.mix.institutional))], ['Implementation / services', ...a.map((y) => P1(y.mix.services))], ['Datasets, tooling, other', ...a.map((y) => P1(y.mix.other))]] };
}
export function ownershipTable({ project }: Snapshot): TableBlock {
  const ct = project.captable; const names = ct.shareNamesWithExa ? Object.fromEntries(ct.holders.map((h) => [h.id, h.name])) : anonymize(ct);
  const a = computeCapTable(ct, STATUS_SETS.received); const b = computeCapTable(ct, STATUS_SETS.all);
  const ids = Array.from(new Set([...b.stakes.map((s) => s.holder.id)]));
  const find = (r: typeof a, id: string) => r.stakes.find((s) => s.holder.id === id)?.pct ?? 0;
  return {
    title: 'Ownership', columns: ['Holder', 'Type', 'Issued today', 'If planned rounds complete'],
    rows: ids.map((id) => { const h = ct.holders.find((x) => x.id === id)!; return [names[id], h.type, P1(find(a, id)), P1(find(b, id))]; }),
    note: ct.rounds.length ? undefined : 'No cap table recorded yet.',
  };
}
export function roundsTable({ project }: Snapshot): TableBlock {
  const r = computeCapTable(project.captable, STATUS_SETS.all).rounds;
  return {
    title: 'Funding rounds (KES millions)', columns: ['Round', 'Date', 'Status', 'Pre-money', 'Investment', 'Price / share (KES)', 'Dilution'],
    rows: r.filter((x) => x.kind === 'priced').map((x) => [x.name, x.date, x.status, f1(x.preMoney), f1(x.investment), x.price == null ? '—' : f2(x.price), P1(x.dilution)]),
    note: r.length ? undefined : 'No rounds recorded yet.',
  };
}
export function fundingRecon({ project, model: m }: Snapshot): TableBlock {
  const ct = project.captable; const c = fundingByYear(ct, STATUS_SETS.committed, project.inputs.startYear); const all = fundingByYear(ct, STATUS_SETS.all, project.inputs.startYear);
  return { title: 'Funding in the forecast vs rounds recorded (KES millions)', columns: ['', ...m.years], rows: [['Modelled in forecast', ...m.cash.equity.map(f1)], ['Recorded: signed or received', ...c.map(f1)], ['Recorded: including planned', ...all.map(f1)]] };
}

import { compareWithRounds, computeValuation, sensitivity, snapshotGrowth } from '../engine/valuation';
export function valuationSummary(s: Snapshot): TableBlock {
  const v = s.project.valuation; const r = computeValuation(s.project, v.inputs, s.checks);
  return {
    title: 'Indicative pre-money valuation (KES millions)', columns: ['Method', 'Weight', 'Low', 'Mid', 'High'],
    rows: [...r.methods.map((x) => [x.label, P1(r.weightsUsed[x.id] ?? 0), f1(x.low), f1(x.mid), f1(x.high)]), ['Blended', '100.0%', f1(r.low), f1(r.mid), f1(r.high)]],
    note: `Evidence quality: ${r.evidence.label} (${r.evidence.score} of 100). An estimate from assumptions, not a price.`,
  };
}
export function valuationSensitivity(s: Snapshot): TableBlock {
  const v = s.project.valuation; const x = sensitivity(s.project, v.inputs, s.checks);
  return { title: `Sensitivity of the blended mid value (base ${f1(x.base)})`, columns: ['Driver', 'Downside case', 'Value', 'Upside case', 'Value'], rows: x.rows.map((r) => [r.driver, r.downLabel, f1(r.down), r.upLabel, f1(r.up)]) };
}
export function valuationEvidence(s: Snapshot): TableBlock {
  const r = computeValuation(s.project, s.project.valuation.inputs, s.checks);
  return { title: 'Evidence behind the estimate', columns: ['Factor', 'Score', 'Detail'], rows: r.evidence.parts.map((p) => [p.name, `${Math.round(p.score * 100)}%`, p.detail]) };
}
export function valuationRounds(s: Snapshot): TableBlock {
  const r = computeValuation(s.project, s.project.valuation.inputs, s.checks); const c = compareWithRounds(s.project.captable, r);
  return { title: 'Estimate vs recorded rounds (KES millions)', columns: ['Round', 'Date', 'Status', 'Pre-money', 'Model mid', 'Implied revenue multiple'], rows: c.map((x) => [x.round, x.date, x.status, f1(x.actual), f1(x.modelMid), x.impliedMultiple == null ? '—' : `${fmtPlain(x.impliedMultiple, 1)}x`]), note: c.length ? undefined : 'No priced rounds recorded.' };
}
export function valuationHistory(s: Snapshot): TableBlock {
  const sn = [...s.project.valuation.snapshots].sort((a, b) => (a.date < b.date ? -1 : 1)); const g = snapshotGrowth(sn);
  return { title: 'Valuation snapshots', columns: ['Date', 'Label', 'Low', 'Mid', 'High', 'Change in mid', 'Evidence'], rows: sn.map((x) => [x.date, x.label, f1(x.low), f1(x.mid), f1(x.high), P1(g.find((y) => y.id === x.id)?.change ?? null), `${x.evidence}/100`]), note: sn.length ? undefined : 'No snapshots saved yet.' };
}
