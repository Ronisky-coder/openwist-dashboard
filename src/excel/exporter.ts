import JSZip from 'jszip';
import type { ActualMonth, Inputs, RegisterRow } from '../engine/types';
import {
  ACTUALS_CLOSED_COL, ACTUALS_COLS, ACTUALS_FIRST_ROW, ACTUALS_NOTES_COL, ASSUMPTION_ROWS, GLOBAL_CELLS, OPERATING_ROWS,
  REGISTER_COLS, REGISTER_FIRST_ROW, SCENARIO_ROWS, SHEET, YEAR_COLS,
} from './layout';
import { SCENARIOS } from '../engine/types';

/**
 * Exports by patching the INPUT cells of the original Openwist workbook, leaving every formula, chart,
 * style and validation exactly as management built them. Excel recalculates on open.
 */
export interface ExportMeta { user: string; exportedAt: string; scenario: string; note?: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const numStr = (v: number) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15))));

function cellRegex(ref: string) {
  return new RegExp(`<c r="${ref}"((?:\\s[^>]*?)?)(?:/>|>([\\s\\S]*?)</c>)`);
}
function styleAttr(attrs: string): string {
  const m = attrs.match(/\ss="(\d+)"/);
  return m ? ` s="${m[1]}"` : '';
}
function patch(xml: string, ref: string, build: (style: string, inner: string) => string): string {
  const re = cellRegex(ref);
  const m = xml.match(re);
  if (!m) throw new Error(`Template cell ${ref} not found; the workbook layout has changed.`);
  return xml.replace(re, () => build(styleAttr(m[1] ?? ''), m[2] ?? ''));
}
const setNumber = (xml: string, ref: string, v: number | null) =>
  patch(xml, ref, (s) => (v == null || !Number.isFinite(v) ? `<c r="${ref}"${s}/>` : `<c r="${ref}"${s} t="n"><v>${numStr(v)}</v></c>`));
const setString = (xml: string, ref: string, v: string) =>
  patch(xml, ref, (s) => (v === '' ? `<c r="${ref}"${s}/>` : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`));
/** Replace the formula body of an input that the workbook stores as =5 or =12*Assumptions!$B$7, with a matching cached value. */
const setFormula = (xml: string, ref: string, formula: string, cached: number) =>
  patch(xml, ref, (s) => `<c r="${ref}"${s} t="n"><f aca="false">${esc(formula)}</f><v>${numStr(cached)}</v></c>`);

/** Remove stale cached results from formulas we did not touch so no viewer shows outdated numbers. */
function stripStaleValues(xml: string, keep: Set<string>): string {
  return xml.replace(/<c r="([A-Z]+\d+)"([^>]*)>(<f[^>]*>[\s\S]*?<\/f>|<f[^>]*\/>)<v>[\s\S]*?<\/v><\/c>/g, (all, ref, attrs, f) =>
    keep.has(ref) ? all : `<c r="${ref}"${attrs.replace(/\st="(str|e|b)"/, '')}>${f}</c>`);
}

async function sheetPaths(zip: JSZip): Promise<Record<string, string>> {
  const wbXml = await zip.file('xl/workbook.xml')!.async('string');
  const relsXml = await zip.file('xl/_rels/workbook.xml.rels')!.async('string');
  const rels: Record<string, string> = {};
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = m[0].match(/\bId="([^"]+)"/)?.[1];
    const target = m[0].match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) rels[id] = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  }
  const out: Record<string, string> = {};
  for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
    const name = m[0].match(/\bname="([^"]+)"/)?.[1]?.replace(/&amp;/g, '&').replace(/&apos;/g, "'");
    const rid = m[0].match(/\br:id="([^"]+)"/)?.[1];
    if (name && rid && rels[rid]) out[name] = rels[rid];
  }
  return out;
}

export async function exportWorkbook(
  template: ArrayBuffer | Uint8Array,
  inputs: Inputs, actuals: ActualMonth[], register: RegisterRow[], meta: ExportMeta,
): Promise<Uint8Array> {
  if (inputs.startYear !== 2027) throw new Error('Excel export supports the 2027–2031 layout of the Openwist workbook.');
  const zip = await JSZip.loadAsync(template);
  const paths = await sheetPaths(zip);
  const get = async (name: string) => {
    const p = paths[name];
    if (!p) throw new Error(`Sheet "${name}" not found in template.`);
    return { path: p, xml: await zip.file(p)!.async('string') };
  };
  const keepBySheet: Record<string, Set<string>> = {};
  const keep = (sheet: string, ref: string) => { (keepBySheet[sheet] ??= new Set()).add(ref); };
  const om = inputs.scenarioDefs[inputs.scenario].opex;

  // ---- Assumptions ----
  {
    const { path, xml: x0 } = await get(SHEET.assumptions);
    let x = x0;
    x = setString(x, 'B5', inputs.scenario);
    for (const s of SCENARIOS) {
      x = setNumber(x, `B${SCENARIO_ROWS[s]}`, inputs.scenarioDefs[s].revenue);
      x = setNumber(x, `C${SCENARIO_ROWS[s]}`, inputs.scenarioDefs[s].opex);
    }
    (Object.keys(GLOBAL_CELLS) as (keyof typeof GLOBAL_CELLS)[]).forEach((k) => { x = setNumber(x, GLOBAL_CELLS[k], inputs.global[k]); });
    const c = inputs.commercial; const d = inputs.directCostPct; const R = ASSUMPTION_ROWS;
    const rows: [number, number[]][] = [
      [R.exaSubscribers, c.exaSubscribers], [R.exaPrice, c.exaPrice], [R.apiCustomers, c.apiCustomers], [R.apiRevPerCustomer, c.apiRevPerCustomer],
      [R.instContracts, c.instContracts], [R.instValue, c.instValue], [R.projects, c.projects], [R.projectFee, c.projectFee], [R.otherRevenue, c.otherRevenue],
      [R.dcExa, d.exa], [R.dcApi, d.api], [R.dcInst, d.institutional], [R.dcServices, d.services], [R.dcOther, d.other],
      [R.equityFunding, inputs.equityFunding], [R.capex, inputs.capex],
    ];
    for (const [row, vals] of rows) YEAR_COLS.forEach((col, i) => { x = setNumber(x, `${col}${row}`, vals[i]); });
    zip.file(path, x);
  }

  // ---- Operating Plan (inputs live in formulas) ----
  {
    const { path, xml: x0 } = await get(SHEET.operating);
    let x = x0;
    const O = OPERATING_ROWS;
    (Object.keys(O.headcount) as (keyof typeof O.headcount)[]).forEach((k) => YEAR_COLS.forEach((col, i) => {
      const v = inputs.headcount[k][i]; x = setFormula(x, `${col}${O.headcount[k]}`, numStr(v), v); keep(SHEET.operating, `${col}${O.headcount[k]}`);
    }));
    (Object.keys(O.loadedCost) as (keyof typeof O.loadedCost)[]).forEach((k) => YEAR_COLS.forEach((col, i) => {
      const v = inputs.loadedCost[k][i]; x = setFormula(x, `${col}${O.loadedCost[k]}`, numStr(v), v); keep(SHEET.operating, `${col}${O.loadedCost[k]}`);
    }));
    (Object.keys(O.nonPayroll) as (keyof typeof O.nonPayroll)[]).forEach((k) => YEAR_COLS.forEach((col, i) => {
      const v = inputs.nonPayroll[k][i]; x = setFormula(x, `${col}${O.nonPayroll[k]}`, `${numStr(v)}*Assumptions!$B$7`, v * om); keep(SHEET.operating, `${col}${O.nonPayroll[k]}`);
    }));
    zip.file(path, x);
  }

  // ---- Actuals Input ----
  {
    const { path, xml: x0 } = await get(SHEET.actuals);
    let x = x0;
    actuals.forEach((m, i) => {
      const row = ACTUALS_FIRST_ROW + i;
      (Object.keys(ACTUALS_COLS) as (keyof typeof ACTUALS_COLS)[]).forEach((k) => { x = setNumber(x, `${ACTUALS_COLS[k]}${row}`, m[k]); });
      x = setString(x, `${ACTUALS_NOTES_COL}${row}`, m.notes);
      x = setNumber(x, `${ACTUALS_CLOSED_COL}${row}`, m.closed ? 1 : null);
    });
    zip.file(path, x);
  }

  // ---- Assumption Register ----
  {
    const { path, xml: x0 } = await get(SHEET.register);
    let x = x0;
    register.slice(0, 14).forEach((r, i) => {
      const row = REGISTER_FIRST_ROW + i;
      x = setString(x, `${REGISTER_COLS.owner}${row}`, r.owner);
      x = setString(x, `${REGISTER_COLS.evidenceRef}${row}`, r.evidenceRef);
      x = setString(x, `${REGISTER_COLS.confidence}${row}`, r.confidence || 'Low / Medium / High');
      x = setString(x, `${REGISTER_COLS.lastReviewed}${row}`, r.lastReviewed);
      x = setString(x, `${REGISTER_COLS.status}${row}`, r.status);
    });
    zip.file(path, x);
  }

  // ---- Read Me status line ----
  {
    const { path, xml: x0 } = await get(SHEET.readme);
    const x = setString(x0, 'B22', `Exported from Openwist Management Dashboard on ${meta.exportedAt.slice(0, 10)} by ${meta.user}. Scenario: ${meta.scenario}.${meta.note ? ' ' + meta.note : ''} Illustrative until assumptions are evidenced in the Assumption Register.`);
    zip.file(path, x);
  }

  // ---- Strip stale cached results on every sheet, then force recalculation on open ----
  for (const [name, path] of Object.entries(paths)) {
    const f = zip.file(path);
    if (!f) continue;
    const x = stripStaleValues(await f.async('string'), keepBySheet[name] ?? new Set());
    zip.file(path, x);
  }
  let wbXml = await zip.file('xl/workbook.xml')!.async('string');
  wbXml = /<calcPr\b/.test(wbXml)
    ? wbXml.replace(/<calcPr\b([^>]*?)\/>/, (_m, a) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"/>`)
    : wbXml.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
  zip.file('xl/workbook.xml', wbXml);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
