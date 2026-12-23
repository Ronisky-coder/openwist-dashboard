import { describe, it, expect } from 'vitest';
import { anonymize, computeCapTable, emptyCapTable, fundingByYear, modelRound, STATUS_SETS, type CapTable } from '../src/engine/captable';
import { annualKpis, avgRecentGrowth, cmgr, growthVsPlan, monthlyKpis } from '../src/engine/kpis';
import { newProject } from '../src/engine/defaults';
import { runModel } from '../src/engine/model';

const base = (): CapTable => ({
  shareNamesWithExa: false,
  holders: [{ id: 'f1', name: 'Amina', type: 'Founder' }, { id: 'f2', name: 'Daniel', type: 'Founder' }, { id: 'pool', name: 'ESOP', type: 'ESOP' }, { id: 'i1', name: 'Seed Fund', type: 'Investor' }, { id: 'i2', name: 'Angel', type: 'Investor' }],
  rounds: [
    { id: 'r0', name: 'Founding', date: '2026-01-01', kind: 'founding', status: 'Received', preMoney: 0, allocations: [{ holderId: 'f1', amount: 6_000_000 }, { holderId: 'f2', amount: 3_000_000 }, { holderId: 'pool', amount: 1_000_000 }] },
    { id: 'r1', name: 'Seed', date: '2027-03-01', kind: 'priced', status: 'Received', preMoney: 400, allocations: [{ holderId: 'i1', amount: 80 }, { holderId: 'i2', amount: 20 }] },
    { id: 'r2', name: 'Series A', date: '2028-06-01', kind: 'priced', status: 'Planned', preMoney: 1000, allocations: [{ holderId: 'i1', amount: 250 }] },
  ],
});

describe('cap table maths', () => {
  it('prices a round from pre-money and pre-round shares, and ownership adds to 100%', () => {
    const r = computeCapTable(base(), STATUS_SETS.received);
    const seed = r.rounds[1];
    expect(seed.preShares).toBe(10_000_000);
    expect(seed.price).toBeCloseTo(40, 9); // 400m / 10m shares
    expect(seed.newShares).toBe(2_500_000); // 100m / 40
    expect(seed.postShares).toBe(12_500_000);
    expect(seed.postMoney).toBeCloseTo(500, 9); // pre 400 + investment 100
    expect(seed.dilution).toBeCloseTo(0.2, 9);
    expect(r.stakes.reduce((a, s) => a + s.pct, 0)).toBeCloseTo(1, 12);
    expect(r.stakes.find((s) => s.holder.id === 'f1')!.pct).toBeCloseTo(6 / 12.5, 12);
    expect(r.stakes.find((s) => s.holder.id === 'i1')!.shares).toBe(2_000_000);
  });
  it('status filters decide which rounds count; planned rounds dilute only when included', () => {
    const ct = base();
    const issued = computeCapTable(ct, STATUS_SETS.received);
    const all = computeCapTable(ct, STATUS_SETS.all);
    expect(issued.rounds).toHaveLength(2); expect(all.rounds).toHaveLength(3);
    const a = all.rounds[2];
    expect(a.price).toBeCloseTo((1000 * 1e6) / 12_500_000, 9); // 80
    expect(a.newShares).toBe(Math.floor((250 * 1e6) / 80));
    expect(all.stakes.find((s) => s.holder.id === 'f1')!.pct).toBeLessThan(issued.stakes.find((s) => s.holder.id === 'f1')!.pct);
    expect(all.stakes.reduce((x, s) => x + s.pct, 0)).toBeCloseTo(1, 12);
  });
  it('orders rounds by date, not by entry order', () => {
    const ct = base(); ct.rounds.reverse();
    const r = computeCapTable(ct, STATUS_SETS.all);
    expect(r.rounds.map((x) => x.name)).toEqual(['Founding', 'Seed', 'Series A']);
    expect(r.errors).toEqual([]);
  });
  it('reports errors instead of guessing: pricing before founding shares, zero valuation, deleted holder', () => {
    const noFounders = base(); noFounders.rounds = noFounders.rounds.filter((r) => r.kind !== 'founding');
    expect(computeCapTable(noFounders).errors[0]).toMatch(/founding shares/);
    const zero = base(); zero.rounds[1].preMoney = 0;
    expect(computeCapTable(zero).errors[0]).toMatch(/pre-money/);
    const gone = base(); gone.holders = gone.holders.filter((h) => h.id !== 'i2');
    expect(computeCapTable(gone, STATUS_SETS.received).errors[0]).toMatch(/no longer exists/);
  });
  it('models a new round with an optional pre-money pool top-up', () => {
    const ct = base();
    const plain = modelRound(ct, STATUS_SETS.received, 125, 500) as Exclude<ReturnType<typeof modelRound>, { error: string }>;
    expect(plain.price).toBeCloseTo(40, 9); // 500m / 12.5m shares
    expect(plain.dilution).toBeCloseTo(125 / 625, 9);
    expect(plain.postMoney).toBeCloseTo(625, 6);
    expect(plain.holders.reduce((a, h) => a + h.after, 0) + plain.newInvestorPct).toBeCloseTo(1, 9);
    const pool = modelRound(ct, STATUS_SETS.received, 125, 500, 0.1) as typeof plain;
    expect(pool.poolShares).toBeGreaterThan(0);
    expect(pool.price).toBeLessThan(plain.price); // pool in the pre-money lowers the price
    expect(modelRound(emptyCapTable(), STATUS_SETS.all, 10, 100)).toEqual({ error: 'Add founding shares first.' });
  });
  it('sums recorded funding by calendar year for reconciling with the model', () => {
    const ct = base();
    expect(fundingByYear(ct, STATUS_SETS.received, 2027)).toEqual([100, 0, 0, 0, 0]);
    expect(fundingByYear(ct, STATUS_SETS.all, 2027)).toEqual([100, 250, 0, 0, 0]);
  });
  it('anonymises names for Exa by default', () => {
    const a = anonymize(base());
    expect(a).toMatchObject({ f1: 'Founder A', f2: 'Founder B', pool: 'Option pool', i1: 'Investor A', i2: 'Investor B' });
    expect(JSON.stringify(a)).not.toContain('Amina');
  });
});

describe('growth and percentage KPIs', () => {
  const acts = () => {
    const p = newProject();
    const rev = [1.0, 1.1, 1.21, 1.331, 1.4641];
    rev.forEach((r, i) => { const a = p.actuals[i]; a.exa = r * 0.1; a.api = r * 0.7; a.institutional = r * 0.2; a.services = 0; a.other = 0; a.cogs = r * 0.4; a.payroll = 0.3; a.nonPayroll = 0.2; a.exaSubs = 100 + 10 * i; a.apiCustomers = 5 + i; a.closingCash = 50 - i; a.funding = 0; a.closed = true; });
    return p.actuals;
  };
  it('computes month-on-month growth, margins and mix that add to 100%', () => {
    const k = monthlyKpis(acts());
    expect(k[0].momGrowth).toBeNull();
    expect(k[1].momGrowth).toBeCloseTo(0.1, 9);
    expect(k[4].grossMargin).toBeCloseTo(0.6, 9);
    expect(k[4].ebitdaMargin).toBeCloseTo((1.4641 * 0.6 - 0.5) / 1.4641, 9);
    expect(k[4].opexPct).toBeCloseTo(0.5 / 1.4641, 9);
    const m = k[2].mix!; expect(m.exa + m.api + m.institutional + m.services + m.other).toBeCloseTo(1, 12);
    expect(k[1].subsGrowth).toBeCloseTo(0.1, 9); expect(k[1].arpuExa).toBeCloseTo((0.11 * 1e6) / 110, 6);
    expect(k[1].cashMovement).toBe(-1); expect(k[1].netBurn).toBe(-1);
  });
  it('CMGR and the recent average equal the constant 10% growth', () => {
    const k = monthlyKpis(acts());
    expect(cmgr(k)!.rate).toBeCloseTo(0.1, 9); expect(cmgr(k)!.months).toBe(4);
    expect(avgRecentGrowth(k, 3)).toBeCloseTo(0.1, 9);
  });
  it('does not invent growth across a gap or from zero', () => {
    const a = acts(); a[2].closed = false; // gap: Feb -> Apr are not consecutive
    const k = monthlyKpis(a);
    expect(k.find((x) => x.month === '2027-04')!.momGrowth).toBeNull();
    const z = acts(); z[0].exa = 0; z[0].api = 0; z[0].institutional = 0;
    expect(monthlyKpis(z)[1].momGrowth).toBeNull();
    expect(cmgr([])).toBeNull();
  });
  it('annual forecast growth, CAGR, implied monthly growth and mix', () => {
    const m = runModel(newProject().inputs);
    const a = annualKpis(m);
    expect(a.years[0].yoyGrowth).toBeNull();
    expect(a.years[1].yoyGrowth).toBeCloseTo(m.pnl.revenue[1] / m.pnl.revenue[0] - 1, 12);
    expect(Math.pow(1 + a.years[1].impliedMonthlyGrowth!, 12)).toBeCloseTo(1 + a.years[1].yoyGrowth!, 9);
    expect(a.cagr).toBeCloseTo(1.8358, 3);
    const mx = a.years[4].mix; expect(mx.exa + mx.api + mx.institutional + mx.services + mx.other).toBeCloseTo(1, 12);
  });
  it('tracks growth against the plan, and says n/a where it honestly cannot', () => {
    const p = newProject(); const m = runModel(p.inputs);
    expect(growthVsPlan(monthlyKpis(acts()), m, 2027).status).toBe('n/a'); // 2027 starts from zero
    const late = newProject();
    // three consecutive closed months in 2028 growing 12% a month; plan 2028 implies roughly 11% a month
    [12, 13, 14, 15].forEach((ix, j) => { const a = late.actuals[ix]; a.api = 1 * Math.pow(1.12, j); a.closed = true; });
    const g = growthVsPlan(monthlyKpis(late.actuals), m, 2027);
    expect(g.year).toBe('2028E'); expect(g.plan).toBeGreaterThan(0.05);
    expect(['ahead', 'on plan', 'behind']).toContain(g.status);
  });
});

import { buildContext, snapshot } from '../src/advisor/context';
import { runChecks } from '../src/engine/checks';

describe('Exa context: growth and cap table', () => {
  const projWithData = () => {
    const p = newProject();
    [1.0, 1.1, 1.21, 1.331].forEach((r, i) => { const a = p.actuals[i]; a.api = r; a.cogs = r * 0.4; a.payroll = 0.3; a.nonPayroll = 0.2; a.closingCash = 50 - i; a.closed = true; });
    p.captable = base();
    return p;
  };
  const NOW = new Date('2027-05-01T00:00:00Z');
  it('adds growth, margin and mix percentages computed by the app', () => {
    const ctx = buildContext(snapshot(projWithData()), NOW);
    expect(ctx).toContain('GROWTH AND PERCENTAGES');
    expect(ctx).toContain('revenue growth month on month 10.0%');
    expect(ctx).toContain('gross margin 60.0%');
    expect(ctx).toMatch(/Compound monthly growth rate over 3 months: 10\.0%/);
    expect(ctx).toContain('Growth against plan: n/a');
    expect(ctx).toContain('API 100.0%');
  });
  it('says so when there are no closed months', () => {
    expect(buildContext(snapshot(newProject()), NOW)).toContain('No closed months yet, so no actual growth or margin can be reported.');
  });
  it('reports ownership, price per share and dilution, with names withheld by default', () => {
    const ctx = buildContext(snapshot(projWithData()), NOW);
    expect(ctx).toContain('Shareholder names are withheld');
    expect(ctx).toContain('Founder A (Founder): 6,000,000 shares');
    expect(ctx).not.toContain('Amina'); expect(ctx).not.toContain('Seed Fund');
    expect(ctx).toContain('Seed | 2027-03-01 | Received | 400.00 | 100.00 | 40.00 | 2,500,000 | 20.0% | 500.00');
    expect(ctx).toContain('Fully diluted if every planned round completes');
  });
  it('shares names only when the admin turns it on', () => {
    const p = projWithData(); p.captable.shareNamesWithExa = true;
    expect(buildContext(snapshot(p), NOW)).toContain('Amina (Founder): 6,000,000 shares');
  });
  it('says plainly when no cap table exists', () => {
    expect(buildContext(snapshot(newProject()), NOW)).toContain('No shareholders or funding rounds have been recorded');
  });
  it('funding check: unproven without rounds, backed by signed or received rounds, flagged when short', () => {
    const find = (p: ReturnType<typeof newProject>) => runChecks(p.inputs, runModel(p.inputs), p.register, p.actuals, p.captable).find((c) => c.id === 'fundingEvidence')!;
    expect(find(newProject()).severity).toBe('warn');
    const p = newProject(); p.captable = base();
    p.inputs.equityFunding = [100, 0, 0, 0, 0]; // Seed 100 received in 2027
    expect(find(p).severity).toBe('pass');
    p.inputs.equityFunding = [100, 250, 0, 0, 0]; // 2028 Series A is only planned
    const f = find(p); expect(f.severity).toBe('warn'); expect(f.detail).toContain('2028E (modelled 250.0, recorded 0.0)');
  });
});
