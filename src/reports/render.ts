import { barSvg, lineSvg } from '../report/boardPack';
import { esc, mdToHtml } from './mdhtml';
import type { ChartBlock, ReportDoc, TableBlock } from './types';
import { templateById } from './templates';

export const ADVICE_FOOTER = 'Advisory only. Not professional financial, legal or tax advice.';
const BLUE = '#5b7c99', DEEP = '#3f5a73', INK = '#2b2f36';

const CSS = `
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; } body { font-family: 'Segoe UI', Arial, sans-serif; color: ${INK}; font-size: 11.5px; line-height: 1.55; margin: 0; background: #fff; }
.cover { background: ${INK}; color: #e6e9ed; padding: 30px 28px; border-radius: 6px; margin-bottom: 14px; } .cover .s { color: #9db4ca; letter-spacing: 3px; font-size: 10.5px; margin-bottom: 16px; }
.cover h1 { font-size: 24px; margin: 0 0 6px; letter-spacing: 0.4px; } .cover .m { color: #9db4ca; margin-top: 12px; font-size: 10.5px; }
.note { background: #f1f4f7; border-left: 3px solid ${BLUE}; padding: 7px 10px; margin: 10px 0 4px; color: #4a525d; font-size: 10.5px; }
section { margin-top: 18px; } h2 { font-size: 15px; color: ${DEEP}; border-bottom: 2px solid ${BLUE}; padding-bottom: 4px; margin: 0 0 9px; }
h4 { font-size: 12px; margin: 10px 0 4px; color: ${INK}; } p { margin: 0 0 8px; } ul, ol { margin: 0 0 8px; padding-left: 20px; } li { margin-bottom: 3px; }
blockquote { margin: 6px 0; padding: 5px 10px; border-left: 3px solid ${BLUE}; background: #f1f4f7; } code { background: #eef1f4; padding: 0 4px; border-radius: 3px; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; font-size: 10.5px; font-variant-numeric: tabular-nums; } caption { text-align: left; font-weight: 600; color: ${DEEP}; margin-bottom: 4px; }
th { background: ${INK}; color: #e6e9ed; padding: 5px 8px; text-align: left; font-weight: 600; } th.r, td.r { text-align: right; } td { padding: 4px 8px; border-bottom: 1px solid #e3e6ea; }
tr:nth-child(even) td { background: #f7f9fb; } td.neg { color: #a2453d; } .tn { color: #6b7480; font-size: 10px; margin: -6px 0 10px; }
.chart { margin: 8px 0 12px; } .chart h5 { margin: 0 0 2px; font-size: 11px; color: ${DEEP}; } .lg { font-size: 9.5px; color: #4a525d; } .lg span { margin-right: 12px; } .lg i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 4px; }
.advice { border-left: 3px solid #c9a55c; background: #fbf6ea; padding: 8px 12px 9px; margin: 6px 0; border-radius: 0 5px 5px 0; } .advice .ah { color: #9a7424; font-weight: 700; letter-spacing: 1.6px; font-size: 9.5px; margin-bottom: 5px; } .advice .af { margin-top: 6px; padding-top: 5px; border-top: 1px dashed #d9c48f; color: #6b7480; font-size: 9.5px; }
mark.unv { background: #fff0c2; color: #6b4f00; border-bottom: 1px dotted #c9a55c; padding: 0 1px; border-radius: 2px; }
.empty { color: #8a929c; font-style: italic; } .fail { color: #a2453d; }
.sign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-top: 26px; } .sign div { border-top: 1px solid ${INK}; padding-top: 4px; color: #6b7480; font-size: 9.5px; }
.foot { color: #8a929c; font-size: 9.5px; margin-top: 14px; border-top: 1px solid #e3e6ea; padding-top: 6px; }
body.preview { padding: 22px 26px; max-width: 900px; margin: 0 auto; } @media print { body.preview { padding: 0; } mark.unv { background: none; border: 0; color: inherit; } }`;

const numLike = (s: string) => /^[(\-−+]?\s*[\d.,]+\s*%?\)?$/.test(s.trim()) || s.trim() === '—';
const negLike = (s: string) => /^\(\s*[\d.,]+\s*%?\s*\)$/.test(s.trim()) || /^[-−]\s*\d/.test(s.trim());

function tableHtml(t: TableBlock): string {
  const num = t.columns.map((_, j) => j > 0 && t.rows.every((r) => numLike(r[j] ?? '')));
  const body = t.rows.length
    ? t.rows.map((r) => `<tr>${t.columns.map((_, j) => `<td class="${num[j] ? 'r' : ''}${num[j] && negLike(r[j] ?? '') ? ' neg' : ''}">${esc(r[j] ?? '')}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${t.columns.length}" class="empty">${esc(t.note ?? 'No data yet.')}</td></tr>`;
  return `<table>${t.title ? `<caption>${esc(t.title)}</caption>` : ''}<thead><tr>${t.columns.map((c, j) => `<th class="${num[j] ? 'r' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>${t.note && t.rows.length ? `<div class="tn">${esc(t.note)}</div>` : ''}`;
}
function chartHtml(c: ChartBlock): string {
  const svg = c.kind === 'bars' ? barSvg(c.years, c.series) : lineSvg(c.years, c.series[0].v, c.series[1]?.v ?? c.series[0].v.map(() => 0));
  return `<div class="chart"><h5>${esc(c.title)}</h5>${svg}</div>`;
}

export interface RenderMeta { preparedBy: string; version: string; preview?: boolean }

export function reportToHtml(doc: ReportDoc, meta: RenderMeta): string {
  const tpl = templateById(doc.templateId);
  const sections = doc.sections.map((s) => {
    const flagged = new Set(s.unverified);
    const narrative = s.body.trim() ? mdToHtml(s.body, meta.preview ? flagged : new Set()) : `<p class="empty">${s.status === 'error' ? esc(s.error ?? 'Could not be generated.') : 'Not generated yet.'}</p>`;
    const body = s.kind === 'advice'
      ? `<div class="advice"><div class="ah">ADVICE · for management consideration</div>${narrative}<div class="af">${ADVICE_FOOTER}</div></div>`
      : narrative;
    return `<section><h2>${esc(s.title)}</h2>${s.kind === 'summary' ? body : ''}${s.charts.map(chartHtml).join('')}${s.tables.map(tableHtml).join('')}${s.kind === 'summary' ? '' : body}</section>`;
  }).join('\n');
  const when = new Date(doc.asOf).toISOString().slice(0, 16).replace('T', ' ');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(doc.name)}</title><style>${CSS}</style></head><body class="${meta.preview ? 'preview' : ''}">
<div class="cover"><div class="s">OPENWIST</div><h1>${esc(doc.name)}</h1><div>${esc(tpl.name)} · prepared for ${esc(doc.options.audience.toLowerCase())}</div><div class="m">Data as of ${when} UTC · prepared by ${esc(meta.preparedBy)} · app v${esc(meta.version)}</div></div>
<div class="note">Figures in the tables and charts are computed by the app from its data. The narrative was drafted by Exa Advisor (${esc(doc.model)}) from the same data and should be reviewed before it is circulated. This is an illustrative forecast until assumptions are evidenced.</div>
${sections}
<div class="sign"><div>Prepared by</div><div>Reviewed by (Finance)</div><div>Approved by (CEO) · Date</div></div>
<div class="foot">Generated by Openwist Management Dashboard. Not an audit, valuation, tax computation or professional advice.</div></body></html>`;
}

export function reportToMarkdown(doc: ReportDoc): string {
  const md = (t: TableBlock) => `${t.title ? `**${t.title}**\n\n` : ''}| ${t.columns.join(' | ')} |\n|${t.columns.map((_, j) => (j ? '---:' : '---')).join('|')}|\n${t.rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}\n`;
  return [`# ${doc.name}`, `_Data as of ${doc.asOf.slice(0, 16).replace('T', ' ')} UTC. Narrative drafted by Exa Advisor (${doc.model}); review before circulating._`,
    ...doc.sections.map((s) => `## ${s.title}\n\n${s.tables.map(md).join('\n')}\n${s.kind === 'advice' ? `> **ADVICE** (for management consideration)\n\n` : ''}${s.body}${s.kind === 'advice' ? `\n\n_${ADVICE_FOOTER}_` : ''}`)].join('\n\n');
}
