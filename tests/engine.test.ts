import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { readWorkbookCells } from '../src/excel/xlsxRead';
import { runModel } from '../src/engine/model';
import { defaultInputs, defaultRegister, emptyActuals } from '../src/engine/defaults';
import { importWorkbook } from '../src/excel/importer';
import { exportWorkbook } from '../src/excel/exporter';
import { runChecks, integrityOk } from '../src/engine/checks';
import { summarizeActuals, varianceReview, parseNumber } from '../src/engine/actuals';
import type { ActualMonth, Inputs } from '../src/engine/types';

const FILE = path.resolve(__dirname, 'fixtures/Openwist_CEO_Reusable_Financial_Model.xlsx');
const bytes = fs.readFileSync(FILE);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const COLS = ['B', 'C', 'D', 'E', 'F'];

let wb: Awaited<ReturnType<typeof readWorkbookCells>>;
beforeAll(async () => {
  wb = await readWorkbookCells(bytes);
});

/** Cached results that Excel/LibreOffice stored in the original workbook. */
function cached(sheet: string, row: number): number[] {
  const ws = wb.sheets[sheet];
  return COLS.map((c) => Number(ws.get(`${c}${row}`)?.value));
}

describe('engine reproduces the workbook cell-for-cell (Base case)', () => {
  const m = runModel(defaultInputs());
  const cases: [string, number, string, number[]][] = [
    ['Revenue Build', 7, 'avg Exa subs', m.revenue.avgExaSubs],
    ['Revenue Build', 17, 'Exa revenue', m.revenue.exa],
    ['Revenue Build', 18, 'API revenue', m.revenue.api],
    ['Revenue Build', 19, 'Institutional revenue', m.revenue.institutional],
    ['Revenue Build', 20, 'Services revenue', m.revenue.services],
    ['Revenue Build', 21, 'Other revenue', m.revenue.other],
    ['Revenue Build', 22, 'Total revenue', m.revenue.total],
    ['Revenue Build', 25, 'Exa direct', m.direct.exa],
    ['Revenue Build', 27, 'API direct', m.direct.api],
    ['Revenue Build', 29, 'Inst direct', m.direct.institutional],
    ['Revenue Build', 31, 'Services direct', m.direct.services],
    ['Revenue Build', 33, 'Other direct', m.direct.other],
    ['Revenue Build', 35, 'Total direct', m.direct.total],
    ['Revenue Build', 36, 'Gross profit', m.grossProfit],
    ['Revenue Build', 37, 'Gross margin', m.grossMargin],
    ['Operating Plan', 11, 'Total FTE', m.operating.fteTotal],
    ['Operating Plan', 19, 'R&E payroll', m.operating.payroll.rnd],
    ['Operating Plan', 20, 'GTM payroll', m.operating.payroll.gtm],
    ['Operating Plan', 21, 'G&A payroll', m.operating.payroll.ga],
    ['Operating Plan', 22, 'Safety payroll', m.operating.payroll.safety],
    ['Operating Plan', 23, 'Total payroll', m.operating.payroll.total],
    ['Operating Plan', 30, 'Non-payroll', m.operating.nonPayroll.total],
    ['Operating Plan', 31, 'Total opex', m.operating.totalOpex],
    ['P&L', 14, 'EBITDA', m.pnl.ebitda],
    ['P&L', 15, 'EBITDA margin', m.pnl.ebitdaMargin],
    ['P&L', 17, 'D&A', m.pnl.da],
    ['P&L', 18, 'EBIT', m.pnl.ebit],
    ['P&L', 20, 'Pre-tax', m.pnl.preTax],
    ['P&L', 21, 'Tax', m.pnl.tax],
    ['P&L', 22, 'Net income', m.pnl.netIncome],
    ['Cash Flow', 11, 'AR', m.cash.ar],
    ['Cash Flow', 12, 'AP', m.cash.ap],
    ['Cash Flow', 13, 'Deferred', m.cash.deferred],
    ['Cash Flow', 17, 'Operating cash', m.cash.operating],
    ['Cash Flow', 22, 'Net change in cash', m.cash.netChange],
    ['Cash Flow', 24, 'Ending cash', m.cash.ending],
    ['Cash Flow', 26, 'Shortfall', m.cash.shortfall],
    ['Balance Sheet', 9, 'PP&E', m.balance.ppe],
    ['Balance Sheet', 10, 'Total assets', m.balance.totalAssets],
    ['Balance Sheet', 15, 'Total liabilities', m.balance.totalLiabilities],
    ['Balance Sheet', 17, 'Paid-in capital', m.balance.paidIn],
    ['Balance Sheet', 18, 'Retained earnings', m.balance.retained],
    ['Balance Sheet', 20, 'Total L&E', m.balance.totalLE],
    ['Balance Sheet', 22, 'BS check', m.balance.check],
  ];
  it.each(cases)('%s row %i (%s)', (sheet, row, _label, actual) => {
    const expected = cached(sheet, row);
    actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 9));
  });

  it('matches the headline figures quoted in the CEO handbook', () => {
    expect(m.revenue.total[0]).toBeCloseTo(13.6, 2);
    expect(m.revenue.total[4]).toBeCloseTo(879.46, 2);
    expect(m.grossProfit[0]).toBeCloseTo(7.005, 3);
    expect(m.grossProfit[4]).toBeCloseTo(611.095, 3);
    expect(m.pnl.ebitda[0]).toBeCloseTo(-32.945, 3);
    expect(m.pnl.ebitda[4]).toBeCloseTo(283.945, 3);
    expect(m.cash.ending.map((v) => +v.toFixed(2))).toEqual([61.34, 122.25, 113.07, 116.1, 262.45]);
    expect(m.kpis.revenueCagr).toBeCloseTo(1.8358, 4); // ~183.6%
    expect(m.kpis.ebitdaPositiveYear).toBe('2030E');
    expect(m.kpis.endingFteFinal).toBe(54);
    expect(m.kpis.peakShortfall).toBe(0);
  });

  it('every control check is zero / clear in Base', () => {
    m.checks.balance.forEach((v) => expect(Math.abs(v)).toBeLessThan(1e-9));
    m.checks.revenueRecon.forEach((v) => expect(Math.abs(v)).toBeLessThan(1e-9));
    m.checks.cashTie.forEach((v) => expect(Math.abs(v)).toBeLessThan(1e-9));
    expect(m.checks.negativeCash).toEqual([0, 0, 0, 0, 0]);
    expect(m.checks.shortfallFlag).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('scenarios and edge cases', () => {
  it('Downside and Upside change revenue and opex as defined, and still balance', () => {
    const inp = defaultInputs();
    const base = runModel(inp, 'Base');
    const down = runModel(inp, 'Downside');
    const up = runModel(inp, 'Upside');
    expect(down.revenue.total[4]).toBeCloseTo(base.revenue.total[4] * 0.6, 9);
    expect(up.revenue.total[4]).toBeCloseTo(base.revenue.total[4] * 1.35, 9);
    expect(down.operating.nonPayroll.total[0]).toBeCloseTo(25 * 1.1, 9);
    for (const r of [down, up]) r.checks.balance.forEach((v) => expect(Math.abs(v)).toBeLessThan(1e-9));
    expect(down.kpis.lowestCash).toBeLessThan(base.kpis.lowestCash);
  });

  it('balance sheet still balances with non-zero opening cash (workbook assumed zero)', () => {
    const inp = defaultInputs();
    inp.global.openingCash = 20;
    const r = runModel(inp);
    r.checks.balance.forEach((v) => expect(Math.abs(v)).toBeLessThan(1e-9));
    expect(r.cash.ending[0]).toBeCloseTo(runModel(defaultInputs()).cash.ending[0] + 20, 9);
  });

  it('funding delayed to zero triggers shortfall and negative-cash flags', () => {
    const inp = defaultInputs();
    inp.equityFunding = [0, 0, 0, 0, 0];
    const r = runModel(inp);
    expect(r.checks.negativeCash[0]).toBe(1);
    expect(r.kpis.peakShortfall).toBeGreaterThan(15);
    const items = runChecks(inp, r, defaultRegister(), emptyActuals(2027));
    expect(items.find((i) => i.id === 'negCash')!.severity).toBe('fail');
    expect(integrityOk(items)).toBe(true); // arithmetic is still sound
  });

  it('zero useful life does not produce NaN or Infinity', () => {
    const inp = defaultInputs();
    inp.global.usefulLife = 0;
    const r = runModel(inp);
    expect(r.pnl.da.every((v) => v === 0)).toBe(true);
    expect(JSON.stringify(r)).not.toContain('null');
  });
});

describe('actuals, month-close control and variance', () => {
  const m = runModel(defaultInputs());
  const fill = (acts: ActualMonth[], year: number, months: number, revenuePerMonth: number) => {
    acts.filter((a) => a.month.startsWith(`${year}-`)).slice(0, months).forEach((a) => {
      a.exa = revenuePerMonth; a.api = 0; a.institutional = 0; a.services = 0; a.other = 0;
      a.cogs = 0.1; a.payroll = 1; a.nonPayroll = 1; a.capex = 0.5; a.funding = 0; a.closingCash = 10; a.closed = true;
    });
  };
  it('partial year shows no variance (INCOMPLETE YEAR — DO NOT COMPARE)', () => {
    const acts = emptyActuals(2027);
    fill(acts, 2027, 3, 1);
    const s = summarizeActuals(acts, 2027)[0];
    expect(s.closedMonths).toBe(3);
    expect(s.status).toBe('INCOMPLETE YEAR — DO NOT COMPARE');
    const v = varianceReview(acts, m, 2027)[0];
    expect(v.complete).toBe(false);
    v.lines.forEach((l) => { expect(l.actual).toBeNull(); expect(l.variance).toBeNull(); });
  });
  it('unclosed months are excluded from the roll-up', () => {
    const acts = emptyActuals(2027);
    fill(acts, 2027, 2, 1);
    acts[5].exa = 99; // entered but not closed
    expect(summarizeActuals(acts, 2027)[0].revenue).toBe(2);
  });
  it('full closed year compares actual less forecast with the right sign convention', () => {
    const acts = emptyActuals(2027);
    fill(acts, 2027, 12, 2); // revenue 24 vs forecast 13.6
    const v = varianceReview(acts, m, 2027)[0];
    expect(v.complete).toBe(true);
    const rev = v.lines.find((l) => l.key === 'revenue')!;
    expect(rev.actual).toBeCloseTo(24, 9);
    expect(rev.variance).toBeCloseTo(24 - 13.6, 9);
    expect(rev.verdict).toBe('favourable');
    const pay = v.lines.find((l) => l.key === 'payroll')!;
    expect(pay.actual).toBe(12);
    expect(pay.forecast).toBeCloseTo(14.95, 9);
    expect(pay.verdict).toBe('favourable'); // underspend
    const cogs = v.lines.find((l) => l.key === 'cogs')!;
    expect(cogs.forecast).toBeCloseTo(6.595, 9);
  });
  it('parseNumber handles commas, brackets, blanks and junk', () => {
    expect(parseNumber('1,234.5')).toBe(1234.5);
    expect(parseNumber('(12)')).toBe(-12);
    expect(parseNumber('  ')).toBeNull();
    expect(parseNumber('abc')).toBeUndefined();
    expect(parseNumber('45%')).toBe(45);
  });
});

describe('Excel import / export round-trip', () => {
  it('imports the workbook and recovers exactly the default (Base) inputs', async () => {
    const imp = await importWorkbook(bytes);
    expect(imp.inputs).toEqual(defaultInputs());
    expect(imp.actuals).toHaveLength(60);
    expect(imp.register).toHaveLength(14);
    expect(imp.warnings).toEqual([]);
  });

  it('rejects a file that is not the Openwist model', async () => {
    const z = new JSZip();
    z.file('[Content_Types].xml', '<Types/>');
    z.file('xl/workbook.xml', '<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>');
    z.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>');
    z.file('xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>hello</t></is></c></row></sheetData></worksheet>');
    await expect(importWorkbook(await z.generateAsync({ type: 'uint8array' }))).rejects.toThrow(/does not look like/);
    await expect(importWorkbook(new Uint8Array([1, 2, 3]))).rejects.toThrow(/could not be read/);
  });

  it('export -> import returns identical inputs, actuals and register, and keeps charts', async () => {
    const inp: Inputs = clone(defaultInputs());
    inp.scenario = 'Downside';
    inp.commercial.exaSubscribers = [100, 900, 2500, 6000, 12000];
    inp.equityFunding = [60, 90, 0, 0, 0];
    inp.headcount.rnd = [4, 6, 9, 12, 20];
    inp.nonPayroll.cloud = [3.5, 6, 11, 17, 26];
    inp.global.taxRate = 0.25;
    const acts = emptyActuals(2027);
    acts[0].exa = 0.05; acts[0].cogs = 0.02; acts[0].closingCash = 40.5; acts[0].exaSubs = 120; acts[0].notes = 'Bank rec <ok> & "signed"'; acts[0].closed = true;
    const reg = defaultRegister();
    reg[0].owner = 'Amina'; reg[0].confidence = 'Medium'; reg[0].status = 'Under review'; reg[0].evidenceRef = 'Cohort report Dec-2026'; reg[0].lastReviewed = '2026-12-01';

    const out = await exportWorkbook(bytes, inp, acts, reg, { user: 'tester', exportedAt: '2026-12-19T00:00:00Z', scenario: 'Downside' });
    const back = await importWorkbook(out);
    expect(back.inputs).toEqual(inp);
    expect(back.actuals[0]).toEqual(acts[0]);
    expect(back.actuals[1].closed).toBe(false);
    expect(back.register[0]).toMatchObject({ owner: 'Amina', confidence: 'Medium', status: 'Under review', evidenceRef: 'Cohort report Dec-2026', lastReviewed: '2026-12-01' });

    const z = await JSZip.loadAsync(out);
    expect(Object.keys(z.files).filter((f) => f.startsWith('xl/charts/chart'))).toHaveLength(2);
    expect(await z.file('xl/workbook.xml')!.async('string')).toContain('fullCalcOnLoad="1"');
  });
});

describe('embedded export template', () => {
  it('is byte-identical to src/assets/template.xlsx and exports cleanly through it', async () => {
    const { TEMPLATE_BASE64 } = await import('../src/assets/templateData');
    const emb = Buffer.from(TEMPLATE_BASE64, 'base64');
    expect(emb.equals(fs.readFileSync(path.resolve(__dirname, '../src/assets/template.xlsx')))).toBe(true);
    const out = await exportWorkbook(emb, defaultInputs(), emptyActuals(2027), defaultRegister(), { user: 'u', exportedAt: '2026-12-19T00:00:00Z', scenario: 'Base' });
    expect((await importWorkbook(out)).inputs).toEqual(defaultInputs());
  });
});

describe('board pack', () => {
  it('renders headline figures, checks and sign-off block as self-contained HTML', async () => {
    const { buildBoardPack } = await import('../src/report/boardPack');
    const { newProject } = await import('../src/engine/defaults');
    const { SCENARIOS } = await import('../src/engine/types');
    const project = newProject();
    const model = runModel(project.inputs);
    const html = buildBoardPack({
      project, model, checks: runChecks(project.inputs, model, project.register, project.actuals),
      scenarioModels: Object.fromEntries(SCENARIOS.map((s) => [s, runModel(project.inputs, s)])),
      actualsSummary: summarizeActuals(project.actuals, 2027), preparedBy: 'Test <User>', version: '1.0.0',
    });
    expect(html).toContain('879.5');
    expect(html).toContain('262.5');
    expect(html).toContain('Approved by (CEO)');
    expect(html).toContain('Test &lt;User&gt;'); // escaped
    expect(html).not.toContain('<script');
  });
});
