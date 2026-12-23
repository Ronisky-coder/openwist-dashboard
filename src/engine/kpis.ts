import type { ActualMonth, ModelResult } from './types';

/** Growth, margin and mix metrics from closed monthly actuals and the annual forecast. All ratios are fractions (0.12 = 12%). */
export interface MonthKpi {
  month: string; index: number; revenue: number; momGrowth: number | null; grossMargin: number | null; ebitdaMargin: number | null; opexPct: number | null;
  mix: { exa: number; api: number; institutional: number; services: number; other: number } | null;
  exaSubs: number | null; subsGrowth: number | null; apiCustomers: number | null; apiGrowth: number | null;
  arpuExa: number | null; apiPerCustomer: number | null; headcount: number | null; cashMovement: number | null; netBurn: number | null;
}
const n = (v: number | null) => (v == null ? 0 : v);
const growth = (cur: number | null, prev: number | null) => (cur != null && prev != null && prev > 0 ? cur / prev - 1 : null);

export function monthlyKpis(actuals: ActualMonth[]): MonthKpi[] {
  const out: MonthKpi[] = [];
  let prev: { ix: number; a: ActualMonth; rev: number } | null = null;
  actuals.forEach((a, ix) => {
    if (!a.closed) return;
    const rev = n(a.exa) + n(a.api) + n(a.institutional) + n(a.services) + n(a.other);
    const consecutive = prev && prev.ix === ix - 1 ? prev : null;
    const gp = rev - n(a.cogs);
    const opex = n(a.payroll) + n(a.nonPayroll);
    const cashMovement = consecutive && a.closingCash != null && consecutive.a.closingCash != null ? a.closingCash - consecutive.a.closingCash : null;
    out.push({
      month: a.month, index: ix, revenue: rev,
      momGrowth: consecutive ? growth(rev, consecutive.rev) : null,
      grossMargin: rev > 0 ? gp / rev : null, ebitdaMargin: rev > 0 ? (gp - opex) / rev : null, opexPct: rev > 0 ? opex / rev : null,
      mix: rev > 0 ? { exa: n(a.exa) / rev, api: n(a.api) / rev, institutional: n(a.institutional) / rev, services: n(a.services) / rev, other: n(a.other) / rev } : null,
      exaSubs: a.exaSubs, subsGrowth: consecutive ? growth(a.exaSubs, consecutive.a.exaSubs) : null,
      apiCustomers: a.apiCustomers, apiGrowth: consecutive ? growth(a.apiCustomers, consecutive.a.apiCustomers) : null,
      arpuExa: a.exaSubs && a.exaSubs > 0 && a.exa != null ? (a.exa * 1_000_000) / a.exaSubs : null,
      apiPerCustomer: a.apiCustomers && a.apiCustomers > 0 && a.api != null ? (a.api * 1_000_000) / a.apiCustomers : null,
      headcount: a.headcount, cashMovement, netBurn: cashMovement != null ? cashMovement - n(a.funding) : null,
    });
    prev = { ix, a, rev };
  });
  return out;
}

/** Compound monthly growth rate between the first and last closed months with revenue. Null if it cannot be computed honestly. */
export function cmgr(k: MonthKpi[]): { rate: number; months: number } | null {
  const pos = k.filter((x) => x.revenue > 0);
  if (pos.length < 2) return null;
  const a = pos[0]; const b = pos[pos.length - 1];
  const months = b.index - a.index;
  if (months < 1) return null;
  return { rate: Math.pow(b.revenue / a.revenue, 1 / months) - 1, months };
}
export function avgRecentGrowth(k: MonthKpi[], count = 3): number | null {
  const g = k.map((x) => x.momGrowth).filter((x): x is number => x != null).slice(-count);
  return g.length >= 2 ? g.reduce((a, b) => a + b, 0) / g.length : null;
}

export interface AnnualKpi {
  year: string; revenue: number; yoyGrowth: number | null; impliedMonthlyGrowth: number | null; grossMargin: number; ebitdaMargin: number; opexPct: number;
  mix: { exa: number; api: number; institutional: number; services: number; other: number };
}
export function annualKpis(m: ModelResult): { years: AnnualKpi[]; cagr: number } {
  const rev = m.pnl.revenue;
  const years = m.years.map<AnnualKpi>((y, i) => {
    const yoy = i > 0 && rev[i - 1] > 0 ? rev[i] / rev[i - 1] - 1 : null;
    const tot = rev[i] || 1;
    return {
      year: y, revenue: rev[i], yoyGrowth: yoy, impliedMonthlyGrowth: yoy != null ? Math.pow(1 + yoy, 1 / 12) - 1 : null,
      grossMargin: m.grossMargin[i], ebitdaMargin: m.pnl.ebitdaMargin[i], opexPct: (-(m.pnl.payroll[i] + m.pnl.nonPayroll[i])) / tot,
      mix: { exa: m.revenue.exa[i] / tot, api: m.revenue.api[i] / tot, institutional: m.revenue.institutional[i] / tot, services: m.revenue.services[i] / tot, other: m.revenue.other[i] / tot },
    };
  });
  return { years, cagr: m.kpis.revenueCagr };
}

export type TrackStatus = 'ahead' | 'on plan' | 'behind' | 'n/a';
/** Is actual monthly growth keeping pace with the growth the annual forecast implies for the year of the latest closed month? */
export function growthVsPlan(k: MonthKpi[], m: ModelResult, startYear: number): { status: TrackStatus; actual: number | null; plan: number | null; year: string | null; note: string } {
  const last = k[k.length - 1];
  if (!last) return { status: 'n/a', actual: null, plan: null, year: null, note: 'No closed months yet.' };
  const yi = Number(last.month.slice(0, 4)) - startYear;
  const plan = annualKpis(m).years[yi]?.impliedMonthlyGrowth ?? null;
  const actual = avgRecentGrowth(k, 3);
  const year = m.years[yi] ?? null;
  if (actual == null) return { status: 'n/a', actual, plan, year, note: 'Needs at least three consecutive closed months.' };
  if (plan == null) return { status: 'n/a', actual, plan, year, note: 'The first plan year starts from zero, so it implies no monthly growth rate.' };
  const diff = actual - plan;
  return { status: Math.abs(diff) <= 0.01 ? 'on plan' : diff > 0 ? 'ahead' : 'behind', actual, plan, year, note: 'Average of the last three monthly growth rates vs the annual forecast converted to a monthly rate.' };
}
