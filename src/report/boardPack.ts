import type { CheckItem } from '../engine/checks';
import { fmtM, fmtPct } from '../engine/format';
import type { ActualsYear } from '../engine/actuals';
import type { ModelResult, Project } from '../engine/types';
import { SCENARIOS } from '../engine/types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const BLUE = '#5b7c99', DEEP = '#3f5a73', INK = '#2b2f36';

export function barSvg(years: string[], series: { name: string; color: string; v: number[] }[], w = 520, h = 190): string {
  const all = series.flatMap((s) => s.v);
  const max = Math.max(...all, 1), min = Math.min(...all, 0);
  const pad = { l: 40, r: 8, t: 10, b: 24 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const y = (v: number) => pad.t + ih - ((v - min) / (max - min)) * ih;
  const gw = iw / years.length, bw = (gw * 0.7) / series.length;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Arial" font-size="10">`;
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4;
    s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#d9dde2"/><text x="${pad.l - 5}" y="${y(v) + 3}" text-anchor="end" fill="#6b7480">${fmtM(v, 0) || '0'}</text>`;
  }
  years.forEach((yr, i) => {
    series.forEach((se, j) => {
      const x = pad.l + i * gw + gw * 0.15 + j * bw;
      const y0 = y(0), y1 = y(se.v[i]);
      s += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${bw - 2}" height="${Math.abs(y1 - y0)}" fill="${se.color}" rx="2"/>`;
    });
    s += `<text x="${pad.l + i * gw + gw / 2}" y="${h - 8}" text-anchor="middle" fill="#4a525d">${yr}</text>`;
  });
  s += '</svg><div class="lg">' + series.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join('') + '</div>';
  return s;
}
export function lineSvg(years: string[], cash: number[], min: number[], w = 520, h = 190): string {
  const all = [...cash, ...min, 0];
  const mx = Math.max(...all), mn = Math.min(...all);
  const pad = { l: 40, r: 8, t: 10, b: 24 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const x = (i: number) => pad.l + (i + 0.5) * (iw / years.length);
  const y = (v: number) => pad.t + ih - ((v - mn) / (mx - mn || 1)) * ih;
  const pts = (a: number[]) => a.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Arial" font-size="10">`;
  for (let i = 0; i <= 4; i++) { const v = mn + ((mx - mn) * i) / 4; s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#d9dde2"/><text x="${pad.l - 5}" y="${y(v) + 3}" text-anchor="end" fill="#6b7480">${fmtM(v, 0) || '0'}</text>`; }
  s += `<polyline points="${pts(min)}" fill="none" stroke="#b5655c" stroke-dasharray="5 4" stroke-width="2"/><polyline points="${pts(cash)}" fill="none" stroke="${BLUE}" stroke-width="3"/>`;
  cash.forEach((v, i) => { s += `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="${BLUE}"/><text x="${x(i)}" y="${h - 8}" text-anchor="middle" fill="#4a525d">${years[i]}</text>`; });
  return s + `</svg><div class="lg"><span><i style="background:${BLUE}"></i>Ending cash</span><span><i style="background:#b5655c"></i>Minimum cash</span></div>`;
}

export interface PackInput {
  project: Project; model: ModelResult; checks: CheckItem[]; scenarioModels: Record<string, ModelResult>; actualsSummary: ActualsYear[];
  preparedBy: string; version: string;
}

export function buildBoardPack(p: PackInput): string {
  const m = p.model, y = m.years;
  const row = (label: string, vals: number[], dp = 1, bold = false, pct = false) =>
    `<tr${bold ? ' class="b"' : ''}><td>${esc(label)}</td>${vals.map((v) => `<td>${pct ? fmtPct(v, 1) : fmtM(v, dp)}</td>`).join('')}</tr>`;
  const head = `<tr><th></th>${y.map((x) => `<th>${x}</th>`).join('')}</tr>`;
  const sev = (s: string) => (s === 'pass' ? 'Pass' : s === 'warn' ? 'Review' : 'Fail');
  const today = new Date().toISOString().slice(0, 10);
  const reg = p.project.register;
  const css = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; } body { font-family: 'Segoe UI', Arial, sans-serif; color: ${INK}; font-size: 11px; line-height: 1.45; margin: 0; }
  h1 { font-size: 26px; margin: 0 0 4px; letter-spacing: 1px; } h2 { font-size: 15px; color: ${DEEP}; border-bottom: 2px solid ${BLUE}; padding-bottom: 4px; margin: 20px 0 10px; }
  .cover { background: ${INK}; color: #e6e9ed; padding: 34px 30px; border-radius: 6px; margin-bottom: 18px; } .cover .s { color: #9db4ca; letter-spacing: 3px; font-size: 11px; margin-bottom: 18px; }
  .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; } .k { border: 1px solid #d3d8de; border-top: 3px solid ${BLUE}; border-radius: 4px; padding: 8px 10px; } .k .l { color: #6b7480; font-size: 9px; text-transform: uppercase; letter-spacing: .5px; } .k .v { font-size: 17px; font-weight: 600; margin-top: 3px; } .k .n { color: #6b7480; font-size: 9.5px; }
  table { width: 100%; border-collapse: collapse; } th { background: ${INK}; color: #e6e9ed; text-align: right; padding: 5px 8px; font-weight: 600; } th:first-child, td:first-child { text-align: left; }
  td { padding: 4px 8px; text-align: right; border-bottom: 1px solid #e3e6ea; } tr.b td { font-weight: 700; background: #eef2f6; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; } .lg { font-size: 9.5px; color: #4a525d; } .lg span { margin-right: 12px; } .lg i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 4px; }
  .pass { color: #3f7a55; } .warn { color: #9a7424; } .fail { color: #a2453d; font-weight: 700; } .note { background: #f1f4f7; border-left: 3px solid ${BLUE}; padding: 7px 10px; margin: 8px 0; }
  .sign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-top: 26px; } .sign div { border-top: 1px solid ${INK}; padding-top: 4px; color: #6b7480; font-size: 9.5px; } .pb { page-break-before: always; }
  td.l { text-align: left; }`;
  const sc = SCENARIOS.map((s) => { const x = p.scenarioModels[s]; return `<tr><td>${s}${s === m.scenario ? ' (selected)' : ''}</td><td>${fmtM(x.pnl.revenue[4], 1)}</td><td>${fmtM(x.pnl.ebitda[4], 1)}</td><td>${fmtM(x.kpis.lowestCash, 1)}</td><td>${x.kpis.ebitdaPositiveYear}</td></tr>`; }).join('');
  const checks = p.checks.map((c) => `<tr><td class="l">${esc(c.label)}</td><td class="${c.severity}" style="text-align:left">${sev(c.severity)}</td><td class="l" style="font-size:10px">${esc(c.detail)}</td></tr>`).join('');
  const regRows = reg.map((r) => `<tr><td class="l">${esc(r.assumption)}</td><td class="l">${esc(r.owner || '—')}</td><td>${esc(r.confidence || '—')}</td><td>${esc(r.status)}</td></tr>`).join('');
  const closed = p.actualsSummary.reduce((a, s) => a + s.closedMonths, 0);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Openwist board pack</title><style>${css}</style></head><body>
  <div class="cover"><div class="s">OPENWIST</div><h1>Management Board Pack</h1><div>${esc(p.project.name)} · ${m.scenario} case · ${y[0]}–${y[4]}</div><div style="margin-top:14px;color:#9db4ca">Prepared ${today} by ${esc(p.preparedBy)} · Model date ${esc(p.project.modelDate)} · App v${esc(p.version)}</div></div>
  <div class="note"><b>Illustrative forecast, not actual performance.</b> Figures are planning assumptions until each is evidenced in the assumption register. All values in KES millions unless stated.</div>
  <h2>Headline outputs</h2><div class="kpis">
   <div class="k"><div class="l">Revenue ${y[4]}</div><div class="v">${fmtM(m.pnl.revenue[4], 1)}</div><div class="n">CAGR ${fmtPct(m.kpis.revenueCagr, 0)}</div></div>
   <div class="k"><div class="l">Gross margin ${y[4]}</div><div class="v">${fmtPct(m.grossMargin[4], 1)}</div><div class="n">${fmtPct(m.grossMargin[0], 1)} in ${y[0]}</div></div>
   <div class="k"><div class="l">EBITDA ${y[4]}</div><div class="v">${fmtM(m.pnl.ebitda[4], 1)}</div><div class="n">Positive: ${m.kpis.ebitdaPositiveYear}</div></div>
   <div class="k"><div class="l">Ending cash ${y[4]}</div><div class="v">${fmtM(m.cash.ending[4], 1)}</div><div class="n">Lowest ${fmtM(m.kpis.lowestCash, 1)} (${m.kpis.lowestCashYear})</div></div>
   <div class="k"><div class="l">Headcount ${y[4]}</div><div class="v">${m.kpis.endingFteFinal}</div><div class="n">${m.operating.fteTotal[0]} in ${y[0]}</div></div></div>
  <h2>Five-year summary</h2><table>${head}${row('Revenue', m.pnl.revenue, 2, true)}${row('Direct costs', m.pnl.direct, 2)}${row('Gross profit', m.grossProfit, 2, true)}${row('Gross margin', m.grossMargin, 1, false, true)}${row('Payroll', m.pnl.payroll, 2)}${row('Non-payroll opex', m.pnl.nonPayroll, 2)}${row('EBITDA', m.pnl.ebitda, 2, true)}${row('Net income', m.pnl.netIncome, 2)}${row('Operating cash flow', m.cash.operating, 2)}${row('Equity funding (planned)', m.cash.equity, 2)}${row('Ending cash', m.cash.ending, 2, true)}${row('Funding shortfall vs minimum', m.cash.shortfall, 2)}${row('End-year FTE', m.operating.fteTotal, 0)}</table>
  <div class="two"><div><h2>Revenue and EBITDA</h2>${barSvg(y, [{ name: 'Revenue', color: DEEP, v: m.pnl.revenue }, { name: 'EBITDA', color: '#9db4ca', v: m.pnl.ebitda }])}</div><div><h2>Cash vs minimum buffer</h2>${lineSvg(y, m.cash.ending, m.cash.minimum)}</div></div>
  <h2>Revenue by stream</h2><table>${head}${row('Exa subscriptions', m.revenue.exa, 2)}${row('API / hosted inference', m.revenue.api, 2)}${row('Institutional / deployment', m.revenue.institutional, 2)}${row('Implementation / services', m.revenue.services, 2)}${row('Datasets, tooling, other', m.revenue.other, 2)}</table>
  <div class="pb"></div><h2>Scenarios side by side</h2><table><tr><th>Scenario</th><th>Revenue ${y[4]}</th><th>EBITDA ${y[4]}</th><th>Lowest cash</th><th>EBITDA positive</th></tr>${sc}</table>
  <h2>Balance sheet</h2><table>${head}${row('Cash', m.balance.cash, 2)}${row('Receivables', m.balance.ar, 2)}${row('Property & equipment, net', m.balance.ppe, 2)}${row('Total assets', m.balance.totalAssets, 2, true)}${row('Payables & accruals', m.balance.ap, 2)}${row('Deferred revenue', m.balance.deferred, 2)}${row('Total equity', m.balance.totalEquity, 2)}${row('Check (must be zero)', m.balance.check.map((v) => (Math.abs(v) < 1e-9 ? 0 : v)), 2)}</table>
  <h2>Model checks</h2><table><tr><th style="text-align:left">Check</th><th style="text-align:left">Status</th><th style="text-align:left">Detail</th></tr>${checks}</table>
  <h2>Assumption evidence</h2><table><tr><th style="text-align:left">Assumption</th><th style="text-align:left">Owner</th><th>Confidence</th><th>Status</th></tr>${regRows}</table>
  <h2>Actuals status</h2><div>${closed} of 60 months closed. ${p.actualsSummary.map((s) => `FY${s.year}: ${s.closedMonths}/12`).join(' · ')}</div>
  <h2>Limitations</h2><div class="note">Annual periods only; contract counts × average value; year-end subscribers averaged; serving costs as revenue percentages; average opening/closing headcount; tax on positive income only; no debt, VAT or FX schedules. This is not an audit, valuation, tax computation, or proof that customers will buy.</div>
  <div class="sign"><div>Prepared by</div><div>Reviewed by (Finance)</div><div>Approved by (CEO) · Date</div></div></body></html>`;
}
