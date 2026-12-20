import { describe, it, expect } from 'vitest';
import { newProject } from '../src/engine/defaults';
import { runModel } from '../src/engine/model';
import { buildContext, snapshot } from '../src/advisor/context';
import { findUnverified, knownFigures } from '../src/reports/verify';
import { mdToHtml } from '../src/reports/mdhtml';
import { TEMPLATES, templateById } from '../src/reports/templates';
import { generateSections, newDoc, sectionMessages, Generation, type GenDeps } from '../src/reports/generate';
import { reportToHtml, reportToMarkdown } from '../src/reports/render';
import type { ReportOptions } from '../src/reports/types';

const NOW = new Date('2027-03-20T09:00:00Z');
function proj() {
  const p = newProject();
  p.actuals.slice(0, 3).forEach((a, i) => { a.exa = 0.05; a.api = 0.5 + i * 0.1; a.institutional = 0.2; a.services = 0.1; a.other = 0; a.cogs = 0.4; a.payroll = 1.2; a.nonPayroll = 2; a.capex = 0; a.funding = i === 0 ? 100 : 0; a.closingCash = 100 - 2.4 * (i + 1); a.closed = true; a.notes = 'SECRET NOTE'; });
  return p;
}
const opts = (o: Partial<ReportOptions> = {}): ReportOptions => ({ templateId: 'monthly', audience: 'Board', length: 'Standard', month: '2027-03', extra: '', ...o });

describe('figure verification', () => {
  const known = knownFigures('Revenue 13.60 | EBITDA (32.95) | 51.5% | 1,234 | cash 61.34', 'Growth 183.6%');
  it('accepts figures that are in the data, at the precision quoted', () => {
    expect(findUnverified('Revenue was 13.6 and EBITDA (32.95); margin 51.5%; cash 61.3; 1,234 subscribers; 183.6% CAGR; about 13 or 14', known)).toEqual([]);
  });
  it('flags figures that are not in the data, ignoring years and small counts', () => {
    expect(findUnverified('Revenue rose 23.4% to 99.9 in 2028 over 3 months, a 5% gap', known)).toEqual(['23.4%', '99.9', '5%']);
  });
  it('ignores list numbers and years', () => {
    expect(findUnverified('1. First\n2. Second in 2029E', known)).toEqual([]);
  });
});

describe('markdown to HTML for reports', () => {
  it('escapes HTML and neutralises scripts', () => {
    const h = mdToHtml('<script>alert(1)</script> **bold <b>x</b>** `a<b`');
    expect(h).not.toContain('<script'); expect(h).toContain('&lt;script&gt;'); expect(h).toContain('<strong>bold &lt;b&gt;x&lt;/b&gt;</strong>');
  });
  it('renders lists, tables, quotes, headings and highlights flagged figures', () => {
    const h = mdToHtml('### Part\n- one 12.5\n- two\n\n1. a\n2. b\n\n| m | v |\n|---|---|\n| x | (3.20) |\n\n> note', new Set(['12.5']));
    expect(h).toContain('<h4>Part</h4>'); expect(h).toContain('<ul>'); expect(h).toContain('<ol>'); expect(h).toContain('<table>');
    expect(h).toContain('<mark class="unv"'); expect(h).toContain('<blockquote>');
  });
});

describe('templates', () => {
  it('every template has a summary and sections with unique ids', () => {
    for (const t of TEMPLATES) { expect(t.sections[0].kind).toBe('summary'); expect(new Set(t.sections.map((s) => s.id)).size).toBe(t.sections.length); }
  });
  it('tables are computed by the app from the engine, not by Exa', () => {
    const snap = snapshot(proj());
    const doc = newDoc(templateById('board'), opts({ templateId: 'board', month: null }), snap, NOW, 'exa-sage');
    const outlook = doc.sections.find((s) => s.id === 'outlook')!;
    const m = runModel(snap.project.inputs);
    const rev = outlook.tables[0].rows.find((r) => r[0] === 'Revenue')!;
    expect(rev[1]).toBe(m.pnl.revenue[0].toFixed(1)); expect(rev[5]).toMatch(/879\.5/);
    expect(outlook.charts).toHaveLength(1);
    const cash = doc.sections.find((s) => s.id === 'cash')!;
    expect(cash.tables.map((t) => t.title)).toEqual([expect.stringContaining('Cash against'), 'Stress tests (KES millions)']);
  });
  it('monthly template builds the month table from closed actuals', () => {
    const doc = newDoc(templateById('monthly'), opts(), snapshot(proj()), NOW, 'exa-sage');
    const perf = doc.sections.find((s) => s.id === 'performance')!;
    expect(perf.tables[0].columns).toEqual(['', 'Jan 2027', 'Feb 2027', 'Mar 2027']);
    expect(perf.tables[0].rows.find((r) => r[0] === 'Closing cash')![3]).toBe('92.80');
    expect(doc.name).toBe('Monthly management report: Mar 2027');
  });
});

describe('generation', () => {
  const tpl = templateById('board');
  const snap = snapshot(newProject());
  const fakeAsk = (answer: (u: string) => string | null): { deps: GenDeps; calls: { user: string; system: string }[] } => {
    const calls: { user: string; system: string }[] = [];
    return { calls, deps: { ask: (msgs) => {
      const user = msgs[msgs.length - 1].content; calls.push({ user, system: msgs[0].content });
      const a = answer(user);
      return { cancel() {}, promise: Promise.resolve(a == null ? { ok: false, text: '', finish: null, code: 'network', error: 'Cannot reach Exa.' } : { ok: true, text: a, finish: 'stop' }) };
    } } };
  };
  it('writes every section, summary last, and passes the data context and rules', async () => {
    const { deps, calls } = fakeAsk((u) => (u.startsWith('SECTION: Executive summary') ? 'Summary using revenue 879.46.' : `Body for ${u.split('\n')[0]} with 99.9 invented.`));
    const doc = newDoc(tpl, opts({ templateId: 'board', month: null }), snap, NOW, 'exa-sage');
    const out = await generateSections(doc, tpl, snap, NOW, tpl.sections.map((s) => s.id), () => {}, new Generation(), deps);
    expect(out.sections.every((s) => s.status === 'done' && s.body)).toBe(true);
    expect(calls[calls.length - 1].user).toContain('SECTION: Executive summary');
    expect(calls[calls.length - 1].user).toContain('DRAFT SECTIONS');
    expect(calls[0].system).toContain('Use only figures that appear in the DATA block');
    expect(calls[0].system).toContain('FORECAST BY YEAR');
    expect(out.sections.find((s) => s.id === 'outlook')!.unverified).toContain('99.9');
    expect(out.sections.find((s) => s.id === 'summary')!.unverified).toEqual([]);
  });
  it('records an error on a section without losing the others, and can regenerate it', async () => {
    let n = 0;
    const { deps } = fakeAsk((u) => (u.includes('Scenarios') && n++ === 0 ? null : 'Fine, with 879.46.'));
    const doc = newDoc(tpl, opts({ templateId: 'board', month: null }), snap, NOW, 'exa-sage');
    const first = await generateSections(doc, tpl, snap, NOW, tpl.sections.map((s) => s.id), () => {}, new Generation(), deps);
    expect(first.sections.find((s) => s.id === 'scenarios')!).toMatchObject({ status: 'error', error: 'Cannot reach Exa.' });
    expect(first.sections.filter((s) => s.status === 'done')).toHaveLength(tpl.sections.length - 1);
    const fixed = await generateSections(first, tpl, snap, NOW, ['scenarios'], () => {}, new Generation(), deps);
    expect(fixed.sections.find((s) => s.id === 'scenarios')!.status).toBe('done');
  });
  it('stops starting new sections after cancel', async () => {
    const g = new Generation(); let calls = 0;
    const deps: GenDeps = { ask: () => { calls++; g.cancel(); return { cancel() {}, promise: Promise.resolve({ ok: true, text: 'x', finish: 'stop' }) }; } };
    const doc = newDoc(tpl, opts({ templateId: 'board', month: null }), snap, NOW, 'exa-sage');
    await generateSections(doc, tpl, snap, NOW, tpl.sections.map((s) => s.id), () => {}, g, deps);
    expect(calls).toBeLessThan(tpl.sections.length);
  });
  it('the section prompt carries audience, length, focus month and the user\'s extra instructions, and never private fields', () => {
    const p = proj(); const s = snapshot(p); const m = templateById('monthly');
    const doc = newDoc(m, opts({ audience: 'Investors', length: 'Brief', extra: 'Mention hiring' }), s, NOW, 'exa-sage');
    const msgs = sectionMessages(m.sections[1], m, doc, buildContext(s, NOW), doc.sections);
    expect(msgs[1].content).toMatch(/AUDIENCE: Investors[\s\S]*LENGTH: about 80 words[\s\S]*FOCUS MONTH: 2027-03[\s\S]*Mention hiring/);
    expect(msgs[0].content).not.toContain('SECRET NOTE');
  });
});

describe('rendering', () => {
  it('produces branded HTML with the advice label, frozen tables, escaped text, and highlights only in preview', () => {
    const snap = snapshot(newProject()); const tpl = templateById('board');
    const doc = newDoc(tpl, opts({ templateId: 'board', month: null }), snap, NOW, 'exa-sage');
    doc.sections[1].body = 'Revenue <b>rose</b> to 99.9.'; doc.sections[1].unverified = ['99.9'];
    const rec = doc.sections[doc.sections.length - 1]; rec.body = '1. Delay hiring.'; rec.status = 'done';
    const preview = reportToHtml(doc, { preparedBy: 'CEO', version: '1.0.0', preview: true });
    const print = reportToHtml(doc, { preparedBy: 'CEO', version: '1.0.0' });
    expect(preview).toContain('Board outlook: 2027E to 2031E'); expect(preview).toContain('ADVICE · for management consideration'); expect(preview).toContain('Advisory only. Not professional financial, legal or tax advice.');
    expect(preview).toContain('&lt;b&gt;rose&lt;/b&gt;'); expect(preview).toContain('<mark class="unv"'); expect(print).not.toContain('<mark class="unv"');
    expect(preview).toContain('<svg'); expect(preview).toContain('Approved by (CEO)'); expect(preview).not.toContain('<script');
  });
  it('exports Markdown with tables and the advice label', () => {
    const snap = snapshot(newProject()); const tpl = templateById('cash');
    const doc = newDoc(tpl, opts({ templateId: 'cash', month: null }), snap, NOW, 'exa-sage');
    doc.sections[doc.sections.length - 1].body = 'Option one.';
    const md = reportToMarkdown(doc);
    expect(md).toContain('# Cash and funding review'); expect(md).toContain('| Case | Lowest year-end cash'); expect(md).toContain('> **ADVICE**');
  });
});

describe('numbers shown in text and in tables are rounded the same way', () => {
  it('the context and the report tables agree for values that round differently with toFixed', () => {
    const p = newProject();
    // 1.005 rounds to 1.00 with toFixed but 1.01 with locale rounding; both must now say the same thing.
    const a = p.actuals[0]; a.exa = 2.005; a.cogs = 1.005; a.payroll = 0; a.nonPayroll = 0; a.closed = true; a.closingCash = 10.005;
    const snap = snapshot(p);
    const ctx = buildContext(snap, new Date('2027-02-01T00:00:00Z'));
    const tbl = newDoc(templateById('monthly'), { templateId: 'monthly', audience: 'Board', length: 'Standard', month: '2027-01', extra: '' }, snap, new Date(), 'exa-sage')
      .sections.find((s) => s.id === 'performance')!.tables[0];
    const cogsCell = tbl.rows.find((r) => r[0] === 'Direct costs')![1];
    expect(ctx).toContain(`direct costs ${cogsCell}`);
    const revCell = tbl.rows.find((r) => r[0] === 'Revenue')![1];
    expect(ctx).toContain(`revenue ${revCell}`);
  });
});
