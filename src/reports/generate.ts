import { askExa, type AskHandle, type AskResult, type ChatMessage } from '../advisor/chat';
import { buildContext, monthLabel, type Snapshot } from '../advisor/context';
import { ADVICE_FOOTER } from './render';
import { findUnverified, knownFigures } from './verify';
import type { ReportTemplate, SectionDef } from './templates';
import type { ReportDoc, ReportOptions, ReportSection, TableBlock } from './types';
import { uid } from '../engine/format';

export const REPORT_SYSTEM = `You are Exa Advisor, writing one section of a management report for Openwist. The reader is senior management.

RULES
1. Use only figures that appear in the DATA block. Never invent, estimate or calculate new figures; quote them exactly as shown in DATA, with the same units and decimals. The app prints the tables itself, so do not reproduce tables; refer to them in words.
2. Units are KES millions unless stated. Give the period and source after a figure, for example (Actuals, Mar 2027) or (Forecast 2028E).
3. Monthly "profit" means EBITDA; the app holds no monthly depreciation or tax. Profit is not cash. Planned funding is not cash until received.
4. Compare actuals with the forecast only for fully closed years.
5. If DATA lacks something the task needs, say plainly what is missing and where in the app to enter it. Do not fill gaps.
6. Write in plain, professional prose. No greeting, no headings, no emoji, no preamble, no sign-off. Output the section body only, in Markdown (short paragraphs, bullets, or a numbered list where the task asks for one).
7. Never claim certainty: the forecast is an illustration until its assumptions are evidenced.`;

const WORDS = { Brief: 'about 80 words', Standard: 'about 160 words', Detailed: 'about 280 words' } as const;
const TOKENS = { Brief: 500, Standard: 800, Detailed: 1300 } as const;

const tableText = (t: TableBlock) => [t.title ?? '', t.columns.join(' '), ...t.rows.map((r) => r.join(' ')), t.note ?? ''].join('\n');

export function newDoc(tpl: ReportTemplate, opts: ReportOptions, snap: Snapshot, now: Date, model: string): ReportDoc {
  const period = tpl.needsMonth && opts.month ? monthLabel(opts.month) : `${snap.model.years[0]} to ${snap.model.years[4]}`;
  const sections: ReportSection[] = tpl.sections.map((d) => ({
    id: d.id, title: d.title, kind: d.kind, body: '', status: 'pending', unverified: [],
    tables: (d.tables?.(snap, opts) ?? []).filter((t): t is TableBlock => !!t), charts: d.charts?.(snap) ?? [],
  }));
  return { id: uid(), templateId: tpl.id, name: `${tpl.name}: ${period}`, createdAt: now.toISOString(), asOf: now.toISOString(), model, options: opts, sections };
}

export function sectionMessages(def: SectionDef, tpl: ReportTemplate, doc: ReportDoc, context: string, others: ReportSection[]): ChatMessage[] {
  const o = doc.options;
  const lines = [
    `SECTION: ${def.title}`, `AUDIENCE: ${o.audience}`, `LENGTH: ${WORDS[o.length]}`,
    tpl.needsMonth && o.month ? `FOCUS MONTH: ${o.month} (${monthLabel(o.month)}). Use ACTUALS BY MONTH for this month and the months before it.` : '',
    `TASK: ${def.instruction}`,
    o.extra.trim() ? `ADDITIONAL INSTRUCTIONS FROM THE USER (apply only if consistent with the rules): ${o.extra.trim().slice(0, 600)}` : '',
  ];
  if (def.kind === 'summary') {
    const drafts = others.filter((s) => s.body.trim()).map((s) => `### ${s.title}\n${s.body}`).join('\n\n');
    if (drafts) lines.push('', 'DRAFT SECTIONS (summarise these; do not add new facts):', drafts);
  }
  lines.push('', 'Write the section body only.');
  return [{ role: 'system', content: `${REPORT_SYSTEM}\n\n${context}` }, { role: 'user', content: lines.filter((l) => l !== '').join('\n') }];
}

export interface GenDeps { ask: (m: ChatMessage[], o: { maxTokens: number }) => { promise: Promise<AskResult>; cancel(): void } }
const defaultDeps: GenDeps = { ask: (m, o) => askExa(m, o) as AskHandle };

export class Generation {
  private cancelled = false;
  private handles = new Set<{ cancel(): void }>();
  cancel() { this.cancelled = true; this.handles.forEach((h) => h.cancel()); }
  get isCancelled() { return this.cancelled; }
  track(h: { cancel(): void }) { this.handles.add(h); return () => this.handles.delete(h); }
}

/** Generate (or regenerate) sections. Non-summary sections run two at a time; the summary runs last, seeing their text. */
export async function generateSections(
  doc: ReportDoc, tpl: ReportTemplate, snap: Snapshot, now: Date, ids: string[],
  onUpdate: (doc: ReportDoc) => void, gen = new Generation(), deps: GenDeps = defaultDeps,
): Promise<ReportDoc> {
  const context = buildContext(snap, now);
  let cur = doc;
  const known = () => knownFigures(context, ...cur.sections.flatMap((s) => s.tables.map(tableText)));
  const patch = (id: string, p: Partial<ReportSection>) => { cur = { ...cur, sections: cur.sections.map((s) => (s.id === id ? { ...s, ...p } : s)) }; onUpdate(cur); };

  const runOne = async (def: SectionDef) => {
    if (gen.isCancelled) return;
    patch(def.id, { status: 'generating', error: undefined });
    const others = cur.sections.filter((s) => s.id !== def.id);
    const h = deps.ask(sectionMessages(def, tpl, cur, context, others), { maxTokens: TOKENS[cur.options.length] });
    const untrack = gen.track(h);
    const r = await h.promise; untrack();
    if (r.ok && r.text.trim()) { const body = r.text.trim(); patch(def.id, { status: 'done', body, unverified: findUnverified(body, known()) }); }
    else if (r.code === 'cancelled' || gen.isCancelled) patch(def.id, { status: r.text.trim() ? 'done' : 'pending', ...(r.text.trim() ? { body: r.text.trim() } : {}) });
    else patch(def.id, { status: 'error', error: r.error ?? 'Exa returned nothing.' });
  };

  const defs = tpl.sections.filter((d) => ids.includes(d.id));
  const body = defs.filter((d) => d.kind !== 'summary');
  const summary = defs.filter((d) => d.kind === 'summary');
  let next = 0;
  const worker = async () => { while (next < body.length && !gen.isCancelled) { const d = body[next++]; await runOne(d); } };
  await Promise.all([worker(), worker()]);
  for (const d of summary) await runOne(d);
  return cur;
}

export { ADVICE_FOOTER };
