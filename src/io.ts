import { bridge } from './platform';
import { useApp, normalizeProject } from './state/store';
import { runModel } from './engine/model';
import { runChecks } from './engine/checks';
import { summarizeActuals } from './engine/actuals';
import { exportWorkbook } from './excel/exporter';
import { importWorkbook } from './excel/importer';
import { buildBoardPack } from './report/boardPack';
import { SCENARIOS } from './engine/types';
import { TEMPLATE_BASE64 } from './assets/templateData';

const stamp = () => new Date().toISOString().slice(0, 10);
const say = (t: string, tone: 'ok' | 'warn' | 'bad' = 'ok') => useApp.getState().say(t, tone);
const XLSX = [{ name: 'Excel workbook', extensions: ['xlsx'] }];

function templateBytes(): Uint8Array {
  const bin = atob(TEMPLATE_BASE64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function openProject() {
  try {
    const r = await bridge.openProject();
    if (!r) return;
    const p = normalizeProject(JSON.parse(r.text));
    useApp.getState().loadProject(p, r.path);
    say(`Opened ${r.path.split(/[\\/]/).pop()}`);
  } catch (e) { say(`Could not open the project: ${(e as Error).message}`, 'bad'); }
}

export async function saveProject(saveAs = false) {
  const s = useApp.getState();
  try {
    const p = await bridge.saveProject(saveAs ? null : s.filePath, JSON.stringify(s.project, null, 1), `Openwist-${stamp()}.owm`);
    if (p) { s.markFileSaved(p); say(`Saved ${p.split(/[\\/]/).pop()}`); }
  } catch (e) { say(`Save failed: ${(e as Error).message}`, 'bad'); }
}

export async function exportExcel() {
  const s = useApp.getState();
  try {
    const bytes = await exportWorkbook(templateBytes(), s.project.inputs, s.project.actuals, s.project.register, { user: s.user, exportedAt: new Date().toISOString(), scenario: s.project.inputs.scenario });
    const p = await bridge.saveBinary({ defaultName: `Openwist-Financial-Model-${stamp()}.xlsx`, filters: XLSX, data: bytes });
    if (p) say('Excel model exported. Formulas recalculate when opened in Excel.');
  } catch (e) { say(`Excel export failed: ${(e as Error).message}`, 'bad'); }
}

export async function importExcel() {
  try {
    const f = await bridge.openBinary({ filters: XLSX, title: 'Import the Openwist financial model (.xlsx)' });
    if (!f) return;
    const r = await importWorkbook(f.data);
    useApp.getState().replaceFromExcel(r.inputs, r.actuals, r.register, f.name);
    say(r.warnings.length ? `Imported ${f.name} with ${r.warnings.length} note(s): ${r.warnings[0]}` : `Imported ${f.name}.`, r.warnings.length ? 'warn' : 'ok');
  } catch (e) { say((e as Error).message, 'bad'); }
}

export async function exportBoardPack() {
  const s = useApp.getState();
  const inp = s.project.inputs;
  const model = runModel(inp);
  const html = buildBoardPack({
    project: s.project, model, checks: runChecks(inp, model, s.project.register, s.project.actuals, s.project.captable),
    scenarioModels: Object.fromEntries(SCENARIOS.map((x) => [x, runModel(inp, x)])),
    actualsSummary: summarizeActuals(s.project.actuals, inp.startYear), preparedBy: s.user, version: s.version,
  });
  try {
    const p = await bridge.exportPdf({ html, defaultName: `Openwist-Board-Pack-${stamp()}.pdf` });
    if (p) say('Board pack saved.');
  } catch (e) { say(`PDF export failed: ${(e as Error).message}`, 'bad'); }
}

export async function exportAuditCsv() {
  const s = useApp.getState();
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = ['Timestamp,User,Area,Field,From,To', ...s.project.audit.map((a) => [a.ts, a.user, a.area, a.field, a.from, a.to].map(q).join(','))];
  const data = new TextEncoder().encode(lines.join('\r\n'));
  const p = await bridge.saveBinary({ defaultName: `Openwist-audit-trail-${stamp()}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }], data });
  if (p) say('Audit trail exported.');
}
