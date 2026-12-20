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
