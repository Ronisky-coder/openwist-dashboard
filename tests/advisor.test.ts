import { describe, it, expect } from 'vitest';
import { newProject } from '../src/engine/defaults';
import { runModel } from '../src/engine/model';
import { buildContext, snapshot, splitAdvice, stressTests, trimHistory, SYSTEM_PROMPT, ADVICE_MARKER } from '../src/advisor/context';

const NOW = new Date('2026-12-19T10:00:00Z');

function projectWithYear() {
  const p = newProject();
  p.actuals.slice(0, 12).forEach((a, i) => {
    a.exa = 0.1; a.api = 0.8; a.institutional = 0.2; a.services = 0.1; a.other = 0; a.cogs = 0.5; a.payroll = 1.2; a.nonPayroll = 2;
    a.capex = 0; a.funding = i === 0 ? 100 : 0; a.closingCash = 100 - i * 2.2; a.closed = true;
    a.notes = 'CONFIDENTIAL-NOTE-' + i;
  });
  p.register[0].owner = 'PRIVATE-OWNER-NAME'; p.register[0].evidenceRef = 'SECRET-EVIDENCE-DOC';
  p.audit.push({ ts: NOW.toISOString(), user: 'AUDIT-USER', area: 'x', field: 'y', from: '1', to: '2' });
  p.actuals[12].api = 0.9; // entered but not closed
  return p;
}

describe('Exa Advisor context', () => {
  it('states plainly when there are no actuals and today is before the plan starts', () => {
    const ctx = buildContext(snapshot(newProject()), NOW);
    expect(ctx).toContain('Today: 2026-12-19');
    expect(ctx).toContain('outside the plan period (the plan starts Jan 2027)');
    expect(ctx).toContain('Latest closed month: none');
    expect(ctx).toContain('No actuals have been entered yet.');
    expect(ctx).toContain('No year is fully closed yet');
  });
  it('precomputes latest-month, year-to-date and variance figures from the app data', () => {
    const p = projectWithYear();
    const ctx = buildContext(snapshot(p), new Date('2027-03-15T10:00:00Z'));
    expect(ctx).toContain('Latest closed month Dec 2027: revenue 1.20; direct costs 0.50; gross profit 0.70; payroll 1.20; non-payroll 2.00; EBITDA (monthly profit) -2.50');
    expect(ctx).toContain('Year to date FY2027 (12 closed month(s)): revenue 14.40'.replace('(12 closed month(s))', '(12 closed month(s) only)'));
    expect(ctx).toContain('Jan 2028');
    expect(ctx).toContain('NOT closed');
    expect(ctx).toContain('FY2027:');
    const m = runModel(p.inputs);
    expect(ctx).toContain(`Revenue total | ${m.pnl.revenue.map((v) => v.toFixed(2)).join(' | ')}`);
    expect(ctx).toContain(`Ending cash | ${m.cash.ending.map((v) => v.toFixed(2)).join(' | ')}`);
  });
  it('never includes owners, evidence references, notes, audit trail or user names', () => {
    const ctx = buildContext(snapshot(projectWithYear()), NOW);
    for (const secret of ['PRIVATE-OWNER-NAME', 'SECRET-EVIDENCE-DOC', 'CONFIDENTIAL-NOTE', 'AUDIT-USER', 'exa_sk_']) expect(ctx).not.toContain(secret);
  });
  it('includes model checks, evidence status and scenario comparison', () => {
    const ctx = buildContext(snapshot(newProject()), NOW);
    expect(ctx).toContain('[WARN] High-impact assumptions without approved evidence');
    expect(ctx).toContain('[PASS] Balance sheet check');
    expect(ctx).toContain('Downside | ');
    expect(ctx).toContain('Paid Exa subscribers | High | Draft | not rated');
  });
  it('stays well under the API size limit even with a full 60 months of data', () => {
    const p = newProject();
    p.actuals.forEach((a) => { a.exa = 1; a.api = 1; a.cogs = 1; a.payroll = 1; a.nonPayroll = 1; a.closingCash = 5; a.closed = true; });
    expect(buildContext(snapshot(p), NOW).length + SYSTEM_PROMPT.length).toBeLessThan(40000);
  });
  it('stress tests match the engine run on the modified inputs', () => {
    const inp = newProject().inputs;
    const t = Object.fromEntries(stressTests(inp).map((x) => [x.name, x]));
    const noEq = structuredClone(inp); noEq.equityFunding = [0, 0, 0, 0, 0];
    expect(t['No planned equity arrives'].lowestCash).toBeCloseTo(runModel(noEq).kpis.lowestCash, 9);
    expect(t['No planned equity arrives'].peakShortfall).toBeGreaterThan(15);
    expect(t['Current plan'].lowestCash).toBeCloseTo(runModel(inp).kpis.lowestCash, 9);
    const late = structuredClone(inp); late.equityFunding = [0, 100, 125, 50, 0];
    expect(t['Equity arrives one year late'].lowestCash).toBeCloseTo(runModel(late).kpis.lowestCash, 9);
    expect(t['Revenue 20% below plan'].endCash).toBeLessThan(t['Current plan'].endCash);
  });
});

describe('advice labelling and history', () => {
  it('splits facts from advice and hides a half-streamed marker', () => {
    expect(splitAdvice(`Cash is 61.3.\n${ADVICE_MARKER}\nHire later.`)).toEqual({ facts: 'Cash is 61.3.', advice: 'Hire later.' });
    expect(splitAdvice('Cash is 61.3.\n[[ADV')).toEqual({ facts: 'Cash is 61.3.', advice: null });
    expect(splitAdvice('Plain answer.')).toEqual({ facts: 'Plain answer.', advice: null });
    expect(splitAdvice(`Facts\n${ADVICE_MARKER}`)).toEqual({ facts: 'Facts', advice: '' });
  });
  it('trims history to the newest turns and starts on a user message', () => {
    const h = Array.from({ length: 30 }, (_, i) => ({ role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant', content: 'm' + i }));
    const t = trimHistory(h, 24000, 12);
    expect(t.length).toBeLessThanOrEqual(12);
    expect(t[0].role).toBe('user');
    expect(t[t.length - 1].content).toBe('m29');
    expect(trimHistory([{ role: 'user', content: 'x'.repeat(30000) }], 1000)).toHaveLength(1);
  });
});
