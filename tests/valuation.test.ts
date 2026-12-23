import { describe, it, expect } from 'vitest';
import { newProject } from '../src/engine/defaults';
import { runModel } from '../src/engine/model';
import { compareWithRounds, computeValuation, defaultValuation, evidenceQuality, makeSnapshot, sensitivity, snapshotGrowth } from '../src/engine/valuation';
import type { CapTable } from '../src/engine/captable';

const proj = () => newProject();
const V = () => defaultValuation().inputs;

describe('valuation methods (hand-checked)', () => {
  it('revenue multiple: forecast revenue × multiple + cash − debt', () => {
    const p = proj(); const m = runModel(p.inputs);
    const r = computeValuation(p, V());
    const mm = r.methods.find((x) => x.id === 'multiple')!;
    expect(mm.mid).toBeCloseTo(m.pnl.revenue[0] * 4, 9); // 13.6 × 4 = 54.4
    expect(mm.low).toBeCloseTo(m.pnl.revenue[0] * 2, 9); expect(mm.high).toBeCloseTo(m.pnl.revenue[0] * 7, 9);
    const v = V(); v.netDebt = 10; p.inputs.global.openingCash = 5;
    expect(computeValuation(p, v).methods[0].mid).toBeCloseTo(m.pnl.revenue[0] * 4 + 5 - 10, 9);
  });
  it('DCF: discounts each year\'s free cash flow and a probability-weighted terminal value', () => {
    const p = proj(); const m = runModel(p.inputs); const v = V();
    const d = computeValuation(p, v).methods.find((x) => x.id === 'dcf')!.detail.mid;
    const r = 0.45;
    const fcf = m.cash.operating.map((o, i) => o + m.cash.capex[i]);
    let pv = 0; fcf.forEach((f, i) => { pv += f / Math.pow(1 + r, i + 1); });
    const tv = m.pnl.revenue[4] * 4; const pvTv = (tv * 0.55) / Math.pow(1 + r, 5);
    expect(d.pvCashFlows).toBeCloseTo(pv, 9); expect(d.pvTerminal).toBeCloseTo(pvTv, 9);
    expect(d.equity).toBeCloseTo(pv + pvTv, 9);
  });
  it('VC method: exit value × retention ÷ target return, less the raise', () => {
    const p = proj(); const m = runModel(p.inputs);
    const r = computeValuation(p, V()).methods.find((x) => x.id === 'vc')!;
    const exit = m.pnl.revenue[4] * 4; // 3,517.84
    expect(r.detail.mid.exitValue).toBeCloseTo(exit, 9);
    expect(r.detail.mid.postMoney).toBeCloseTo((exit * 0.7) / 10, 9); // default retention 70%
    expect(r.mid).toBeCloseTo((exit * 0.7) / 10 - 125, 9);
  });
  it('retention follows the planned rounds in the cap table when recorded', () => {
    const p = proj();
    const ct: CapTable = { shareNamesWithExa: false, holders: [{ id: 'f', name: 'F', type: 'Founder' }, { id: 'i', name: 'I', type: 'Investor' }],
      rounds: [{ id: 'a', name: 'Founding', date: '2026-01-01', kind: 'founding', status: 'Received', preMoney: 0, allocations: [{ holderId: 'f', amount: 10_000_000 }] },
        { id: 'b', name: 'Series A', date: '2028-01-01', kind: 'priced', status: 'Planned', preMoney: 400, allocations: [{ holderId: 'i', amount: 100 }] }] };
    p.captable = ct;
    const d = computeValuation(p, V()).methods.find((x) => x.id === 'vc')!.detail.mid;
    expect(d.retention).toBeCloseTo(0.8, 9); // 100 on 400 pre = 20% dilution
  });
  it('blends by weight, ignores unusable methods, and orders low ≤ mid ≤ high', () => {
    const p = proj(); const v = V();
    const r = computeValuation(p, v);
    const [a, b, c] = r.methods; const w = r.weightsUsed;
    expect(r.mid).toBeCloseTo(a.mid * w.multiple + b.mid * w.dcf + c.mid * w.vc, 9);
    expect(w.multiple + w.dcf + w.vc).toBeCloseTo(1, 12);
    expect(r.low).toBeLessThanOrEqual(r.mid); expect(r.mid).toBeLessThanOrEqual(r.high);
    v.weights = { multiple: 0, dcf: 0, vc: 0 };
    const z = computeValuation(p, v); expect(z.mid).toBe(0); expect(z.warnings.join(' ')).toMatch(/No method can be used/);
  });
  it('run-rate metric uses the latest closed month × 12, and falls back with a warning when none', () => {
    const p = proj(); const v = V(); v.metric = 'runrate';
    expect(computeValuation(p, v).warnings.join(' ')).toMatch(/uses forecast revenue instead/);
    p.actuals[0].api = 2; p.actuals[0].closed = true;
    const r = computeValuation(p, v);
    expect(r.metrics.runRate).toBe(24); expect(r.methods[0].mid).toBeCloseTo(24 * 4, 9);
  });
  it('never returns a negative valuation and flags an oversized raise', () => {
    const p = proj(); const v = V(); v.investment = 100000;
    const r = computeValuation(p, v);
    expect(r.methods[2].low).toBe(0); expect(r.warnings.join(' ')).toMatch(/raise is larger/);
    for (const m of r.methods) { expect(m.low).toBeGreaterThanOrEqual(0); expect(m.high).toBeGreaterThanOrEqual(m.low); }
  });
});

describe('evidence quality, sensitivity and tracking', () => {
  it('scores evidence from approvals, actuals, funding backing and checks', () => {
    const p = proj();
    const base = evidenceQuality(p.register, p.actuals, p.captable, p.inputs.equityFunding, 2027, []);
    expect(base.label).toBe('Low'); expect(base.score).toBeLessThan(35);
    p.register.filter((r) => r.impact === 'High').forEach((r) => { r.status = 'Approved'; r.confidence = 'High'; });
    p.actuals.slice(0, 12).forEach((a) => { a.closed = true; });
    const better = evidenceQuality(p.register, p.actuals, p.captable, p.inputs.equityFunding, 2027, []);
    expect(better.score).toBeGreaterThan(base.score + 50); expect(better.parts.find((x) => x.name.startsWith('High-impact'))!.score).toBe(1);
  });
  it('sensitivity runs each driver both ways and ranks by swing', () => {
    const s = sensitivity(proj(), V());
    expect(s.rows).toHaveLength(6);
    for (const r of s.rows) { expect(r.up).toBeGreaterThanOrEqual(r.down); }
    const swings = s.rows.map((r) => r.up - r.down); expect(swings).toEqual([...swings].sort((a, b) => b - a));
    expect(s.rows.find((r) => r.driver === 'Forecast revenue')!.up).toBeGreaterThan(s.base);
  });
  it('compares the estimate with recorded priced rounds', () => {
    const p = proj();
    p.captable = { shareNamesWithExa: false, holders: [{ id: 'f', name: 'F', type: 'Founder' }, { id: 'i', name: 'I', type: 'Investor' }],
      rounds: [{ id: 'a', name: 'Founding', date: '2026-01-01', kind: 'founding', status: 'Received', preMoney: 0, allocations: [{ holderId: 'f', amount: 10_000_000 }] },
        { id: 'b', name: 'Seed', date: '2027-03-01', kind: 'priced', status: 'Received', preMoney: 100, allocations: [{ holderId: 'i', amount: 20 }] }] };
    const r = computeValuation(p, V());
    const c = compareWithRounds(p.captable, r)[0];
    expect(c.actual).toBe(100); expect(c.ratio).toBeCloseTo(r.mid / 100, 9); expect(c.impliedMultiple).toBeCloseTo(100 / r.metrics.revenueUsed, 9);
  });
  it('snapshots capture the estimate and their growth is computed oldest to newest', () => {
    const p = proj(); const r = computeValuation(p, V());
    const a = makeSnapshot('1', '2027-01-01', 'Jan', r, 125); const b = { ...makeSnapshot('2', '2027-04-01', 'Apr', r, 125), mid: r.mid * 1.5 };
    const g = snapshotGrowth([b, a]);
    expect(g.map((x) => x.id)).toEqual(['1', '2']); expect(g[0].change).toBeNull(); expect(g[1].change).toBeCloseTo(0.5, 9); expect(g[1].days).toBe(90);
  });
});
