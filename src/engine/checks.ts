import type { ActualMonth, Inputs, ModelResult, RegisterRow } from './types';
import { computeCapTable, fundingByYear, STATUS_SETS, type CapTable } from './captable';

export type Severity = 'pass' | 'warn' | 'fail';
export interface CheckItem {
  id: string;
  label: string;
  group: 'Integrity' | 'Cash' | 'Evidence' | 'Actuals';
  severity: Severity;
  detail: string;
  perYear?: { year: string; value: number; severity: Severity }[];
}

const TOL = 1e-6;

/** All control checks: the five workbook checks plus the app's evidence and actuals controls. */
export function runChecks(inp: Inputs, m: ModelResult, register: RegisterRow[], actuals: ActualMonth[], captable?: CapTable): CheckItem[] {
  const py = (arr: number[], sevFn: (v: number) => Severity) => arr.map((v, i) => ({ year: m.years[i], value: v, severity: sevFn(v) }));
  const zeroSev = (v: number): Severity => (Math.abs(v) <= TOL ? 'pass' : 'fail');
  const flagSev = (v: number): Severity => (v === 0 ? 'pass' : 'fail');
  const worst = (xs: { severity: Severity }[]): Severity => (xs.some((x) => x.severity === 'fail') ? 'fail' : xs.some((x) => x.severity === 'warn') ? 'warn' : 'pass');

  const items: CheckItem[] = [];
  const add = (c: Omit<CheckItem, 'severity'> & { severity?: Severity }) => {
    items.push({ ...c, severity: c.severity ?? (c.perYear ? worst(c.perYear) : 'pass') });
  };

  add({ id: 'balance', group: 'Integrity', label: 'Balance sheet check (assets − liabilities − equity)', detail: 'Must be zero in every year. Proves the schedules are mathematically consistent, not that the assumptions are realistic.', perYear: py(m.checks.balance, zeroSev) });
  add({ id: 'revenue', group: 'Integrity', label: 'Revenue reconciliation (streams vs P&L)', detail: 'The five revenue streams must add up to the revenue shown in the P&L.', perYear: py(m.checks.revenueRecon, zeroSev) });
  add({ id: 'cashTie', group: 'Integrity', label: 'Cash flow ending cash tie-out', detail: 'Opening cash plus every cash-flow line must equal the ending cash carried to the balance sheet.', perYear: py(m.checks.cashTie, zeroSev) });
  add({ id: 'negCash', group: 'Cash', label: 'Negative ending cash flag', detail: 'Any year with ending cash below zero means the plan cannot be paid for as modelled.', perYear: py(m.checks.negativeCash, flagSev) });
  add({ id: 'shortfall', group: 'Cash', label: `Funding shortfall vs KES ${inp.global.minCash}m minimum cash`, detail: 'Flags any year where ending cash falls below the minimum desired balance. A warning, not an automatic financing solution.', perYear: py(m.cash.shortfall, (v) => (v > TOL ? 'fail' : 'pass')) });

  // Evidence controls (handbook section 12: no unsupported high-impact assumption)
  const unsupportedHigh = register.filter((r) => r.impact === 'High' && (r.status === 'Draft' || r.confidence === '' || r.confidence === 'Low'));
  add({
    id: 'evidenceHigh', group: 'Evidence', label: 'High-impact assumptions without approved evidence',
    severity: unsupportedHigh.length === 0 ? 'pass' : 'warn',
    detail: unsupportedHigh.length === 0 ? 'Every high-impact assumption is approved with medium/high confidence.' : `${unsupportedHigh.length} high-impact assumption(s) are still Draft or low confidence: ${unsupportedHigh.map((r) => r.assumption).join('; ')}.`,
  });
  const noOwner = register.filter((r) => !r.owner.trim());
  add({ id: 'owners', group: 'Evidence', label: 'Assumptions without a named owner', severity: noOwner.length ? 'warn' : 'pass', detail: noOwner.length ? `${noOwner.length} register row(s) have no owner assigned.` : 'Every register row has an owner.' });
  const fundingRow = register.find((r) => r.id === 'funding');
  const fundingPlanned = inp.equityFunding.reduce((a, b) => a + b, 0);
  const rounds = captable?.rounds.filter((r) => r.kind === 'priced') ?? [];
  const backed = captable ? fundingByYear(captable, STATUS_SETS.committed, inp.startYear) : [0, 0, 0, 0, 0];
  const fundGaps = inp.equityFunding.map((v, i) => ({ year: m.years[i], modelled: v, backed: backed[i] })).filter((x) => x.modelled > 0 && x.backed + 1e-9 < x.modelled);
  const registerOk = !!fundingRow && fundingRow.status === 'Approved';
  const fundingUnproven = fundingPlanned > 0 && !registerOk && (rounds.length === 0 || fundGaps.length > 0);
  add({
    id: 'fundingEvidence', group: 'Evidence', label: 'Planned funding without documented evidence',
    severity: fundingUnproven ? 'warn' : 'pass',
    detail: fundingUnproven
      ? rounds.length === 0
        ? `KES ${fundingPlanned.toLocaleString('en-KE')}m of equity funding drives the cash forecast, but no round is recorded in the Cap table and the register entry is not Approved. Funding is not cash until received.`
        : `Modelled funding is not backed by signed or received rounds in: ${fundGaps.map((g) => `${g.year} (modelled ${g.modelled.toFixed(1)}, recorded ${g.backed.toFixed(1)})`).join('; ')}.`
      : 'Funding assumptions are evidenced by the register or by signed or received rounds in the Cap table, or none is planned.',
  });
  const capErrors = captable ? computeCapTable(captable, STATUS_SETS.all).errors : [];
  if (captable && (captable.rounds.length || captable.holders.length)) add({ id: 'captable', group: 'Evidence', label: 'Cap table consistency', severity: capErrors.length ? 'warn' : 'pass', detail: capErrors.length ? capErrors.join(' ') : 'Rounds price and allocate without errors.' });
  // Would the plan survive without the funding? (a dependence warning, using the model's own cash walk)
  const noFundingEnding = m.cash.ending.map((_, i) => m.cash.ending[i] - inp.equityFunding.slice(0, i + 1).reduce((a, b) => a + b, 0));
  const lowestWithout = Math.min(...noFundingEnding);
  add({
    id: 'fundingDependence', group: 'Cash', label: 'Dependence on planned equity funding',
    severity: lowestWithout < 0 ? 'warn' : 'pass',
    detail: lowestWithout < 0
      ? `Without the planned equity, cash would fall to KES ${lowestWithout.toFixed(1)}m at its lowest point. The plan depends on funding arriving as assumed.`
      : 'The plan stays cash-positive even without planned equity funding.',
  });

  // Actuals controls
  const closed = actuals.filter((a) => a.closed);
  const closedWithBlank = closed.filter((a) => a.closingCash == null);
  add({
    id: 'closedBlank', group: 'Actuals', label: 'Closed months missing closing cash',
    severity: closedWithBlank.length ? 'warn' : 'pass',
    detail: closedWithBlank.length ? `${closedWithBlank.length} closed month(s) have no closing cash. Reconcile to the bank before closing: ${closedWithBlank.slice(0, 6).map((a) => a.month).join(', ')}${closedWithBlank.length > 6 ? '…' : ''}.` : 'All closed months have closing cash entered (or none are closed yet).',
  });
  const gaps: string[] = [];
  let seenOpen = false;
  for (const a of actuals) {
    if (!a.closed) seenOpen = true;
    else if (seenOpen) gaps.push(a.month);
  }
  add({ id: 'closedGaps', group: 'Actuals', label: 'Months closed out of sequence', severity: gaps.length ? 'warn' : 'pass', detail: gaps.length ? `A later month is closed while an earlier month is still open: ${gaps.slice(0, 6).join(', ')}.` : 'Closed months run in unbroken order.' });
  return items;
}

export function overallHealth(items: CheckItem[]): { severity: Severity; fails: number; warns: number } {
  const fails = items.filter((i) => i.severity === 'fail').length;
  const warns = items.filter((i) => i.severity === 'warn').length;
  return { severity: fails ? 'fail' : warns ? 'warn' : 'pass', fails, warns };
}

/** Model integrity only (the arithmetic checks) — the part that should always be clean. */
export function integrityOk(items: CheckItem[]): boolean {
  return items.filter((i) => i.group === 'Integrity').every((i) => i.severity === 'pass');
}
