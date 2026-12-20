import type { ActualField, ActualMonth, ModelResult } from './types';
import { N_YEARS } from './types';

export const ACTUAL_FIELDS: { key: ActualField; label: string; unit: string; kind: 'money' | 'count' }[] = [
  { key: 'exa', label: 'Exa subscriptions revenue', unit: 'KESm', kind: 'money' },
  { key: 'api', label: 'API / hosted inference revenue', unit: 'KESm', kind: 'money' },
  { key: 'institutional', label: 'Institutional / deployment revenue', unit: 'KESm', kind: 'money' },
  { key: 'services', label: 'Implementation / services revenue', unit: 'KESm', kind: 'money' },
  { key: 'other', label: 'Datasets / tooling / other revenue', unit: 'KESm', kind: 'money' },
  { key: 'cogs', label: 'Direct costs / COGS', unit: 'KESm', kind: 'money' },
  { key: 'payroll', label: 'Payroll', unit: 'KESm', kind: 'money' },
  { key: 'nonPayroll', label: 'Non-payroll operating expense', unit: 'KESm', kind: 'money' },
  { key: 'capex', label: 'Capital expenditure', unit: 'KESm', kind: 'money' },
  { key: 'funding', label: 'Equity / debt cash received', unit: 'KESm', kind: 'money' },
  { key: 'closingCash', label: 'Closing cash', unit: 'KESm', kind: 'money' },
  { key: 'exaSubs', label: 'Paid Exa subscribers (month-end)', unit: 'count', kind: 'count' },
  { key: 'apiCustomers', label: 'API customers (month-end)', unit: 'count', kind: 'count' },
  { key: 'headcount', label: 'Headcount (FTE)', unit: 'FTE', kind: 'count' },
];

export interface ActualsYear {
  year: number;
  closedMonths: number;
  complete: boolean;
  status: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  payroll: number;
  nonPayroll: number;
  ebitda: number;
  capex: number;
  funding: number;
  closingCash: number;
  exaSubs: number;
  apiCustomers: number;
  headcount: number;
}

const n = (v: number | null) => (v == null || !Number.isFinite(v) ? 0 : v);
export const INCOMPLETE = 'INCOMPLETE YEAR — DO NOT COMPARE';
export const COMPLETE = 'FULL YEAR CLOSED';

/**
 * Annual roll-up of closed months. Only months with the closed flag count (handbook: "use only closed and
 * reconciled months"). Point-in-time metrics use the latest closed month in the year.
 */
export function summarizeActuals(actuals: ActualMonth[], startYear: number): ActualsYear[] {
  return Array.from({ length: N_YEARS }, (_, i) => {
    const year = startYear + i;
    const rows = actuals.filter((m) => m.month.startsWith(`${year}-`));
    const closed = rows.filter((m) => m.closed);
    const sum = (f: (m: ActualMonth) => number | null) => closed.reduce((a, m) => a + n(f(m)), 0);
    const last = closed.length ? closed[closed.length - 1] : undefined;
    const revenue = sum((m) => n(m.exa) + n(m.api) + n(m.institutional) + n(m.services) + n(m.other));
    const cogs = sum((m) => m.cogs);
    const payroll = sum((m) => m.payroll);
    const nonPayroll = sum((m) => m.nonPayroll);
    return {
      year,
      closedMonths: closed.length,
      complete: closed.length === 12,
      status: closed.length === 12 ? COMPLETE : INCOMPLETE,
      revenue, cogs,
      grossProfit: revenue - cogs,
      payroll, nonPayroll,
      ebitda: revenue - cogs - payroll - nonPayroll,
      capex: sum((m) => m.capex),
      funding: sum((m) => m.funding),
      closingCash: last ? n(last.closingCash) : 0,
      exaSubs: last ? n(last.exaSubs) : 0,
      apiCustomers: last ? n(last.apiCustomers) : 0,
      headcount: last ? n(last.headcount) : 0,
    };
  });
}

export interface VarianceLine {
  key: string;
  label: string;
  actual: number | null;
  forecast: number | null;
  variance: number | null;
  variancePct: number | null;
  /** 'cost' lines: higher than forecast is adverse. Otherwise higher is favourable. */
  kind: 'income' | 'cost';
  verdict: 'favourable' | 'adverse' | 'on plan' | '';
}

export interface VarianceYear {
  year: number;
  complete: boolean;
  status: string;
  lines: VarianceLine[];
}

/** Actual less forecast, only for fully closed years. Partial years return blank lines (the control in the handbook). */
export function varianceReview(actuals: ActualMonth[], model: ModelResult, startYear: number): VarianceYear[] {
  const sums = summarizeActuals(actuals, startYear);
  return sums.map((s, i) => {
    const defs: { key: string; label: string; kind: 'income' | 'cost'; actual: number; forecast: number }[] = [
      { key: 'revenue', label: 'Revenue', kind: 'income', actual: s.revenue, forecast: model.pnl.revenue[i] },
      { key: 'cogs', label: 'Direct costs / COGS', kind: 'cost', actual: s.cogs, forecast: -model.direct.total[i] },
      { key: 'gp', label: 'Gross profit', kind: 'income', actual: s.grossProfit, forecast: model.grossProfit[i] },
      { key: 'payroll', label: 'Payroll', kind: 'cost', actual: s.payroll, forecast: model.operating.payroll.total[i] },
      { key: 'nonPayroll', label: 'Non-payroll operating expense', kind: 'cost', actual: s.nonPayroll, forecast: model.operating.nonPayroll.total[i] },
      { key: 'ebitda', label: 'EBITDA', kind: 'income', actual: s.ebitda, forecast: model.pnl.ebitda[i] },
      { key: 'capex', label: 'Capital expenditure', kind: 'cost', actual: s.capex, forecast: model.operating.capex[i] },
      { key: 'funding', label: 'Funding cash received', kind: 'income', actual: s.funding, forecast: model.cash.equity[i] },
      { key: 'cash', label: 'Closing cash', kind: 'income', actual: s.closingCash, forecast: model.cash.ending[i] },
    ];
    const lines: VarianceLine[] = defs.map((d) => {
      if (!s.complete) return { key: d.key, label: d.label, kind: d.kind, actual: null, forecast: null, variance: null, variancePct: null, verdict: '' };
      const variance = d.actual - d.forecast;
      const pct = Math.abs(d.forecast) > 1e-9 ? variance / Math.abs(d.forecast) : null;
      const tol = Math.max(0.005, Math.abs(d.forecast) * 0.005);
      const verdict = Math.abs(variance) <= tol ? 'on plan' : (variance > 0) === (d.kind === 'income') ? 'favourable' : 'adverse';
      return { key: d.key, label: d.label, kind: d.kind, actual: d.actual, forecast: d.forecast, variance, variancePct: pct, verdict };
    });
    return { year: s.year, complete: s.complete, status: s.status, lines };
  });
}

/** Parse a user-typed number: accepts commas, spaces, parentheses for negatives, trailing %. Empty -> null. */
export function parseNumber(text: string): number | null | undefined {
  const t = text.trim().replace(/[\s,]/g, '');
  if (t === '') return null;
  const neg = /^\(.*\)$/.test(t);
  const core = t.replace(/^\(|\)$/g, '').replace(/%$/, '');
  const v = Number(core);
  if (!Number.isFinite(v)) return undefined; // invalid
  return neg ? -v : v;
}
