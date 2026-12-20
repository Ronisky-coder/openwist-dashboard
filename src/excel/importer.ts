import { defaultInputs, defaultRegister, emptyActuals } from '../engine/defaults';
import type { ActualMonth, ApprovalStatus, Confidence, Inputs, RegisterRow, Scenario } from '../engine/types';
import { SCENARIOS } from '../engine/types';
import {
  ACTUALS_CLOSED_COL, ACTUALS_COLS, ACTUALS_FIRST_ROW, ACTUALS_NOTES_COL, ASSUMPTION_ROWS, GLOBAL_CELLS, OPERATING_ROWS,
  REGISTER_COLS, REGISTER_FIRST_ROW, SCENARIO_ROWS, SHEET, YEAR_COLS,
} from './layout';
import { readWorkbookCells, serialToIso, type SheetCells } from './xlsxRead';

export interface ImportedWorkbook {
  inputs: Inputs;
  actuals: ActualMonth[];
  register: RegisterRow[];
  warnings: string[];
}

type WS = SheetCells;

function num(ws: WS, ref: string): number | null {
  const r = ws.get(ref)?.value;
  if (typeof r === 'number' && Number.isFinite(r)) return r;
  if (typeof r === 'string' && r.trim() !== '' && Number.isFinite(Number(r))) return Number(r);
  return null;
}
function text(ws: WS, ref: string): string {
  const r = ws.get(ref)?.value;
  return r == null ? '' : String(r);
}
/** Operating Plan inputs are stored as formulas such as =5 or =12*Assumptions!$B$7. Recover the hard-coded base number. */
function planInput(ws: WS, ref: string): number | null {
  const f = ws.get(ref)?.formula;
  if (f != null) {
    const m = f.trim().replace(/^=/, '').match(/^(-?[\d.]+)(?:\*Assumptions!\$B\$7)?$/);
    if (m) return Number(m[1]);
  }
  return num(ws, ref);
}
const series = (ws: WS, row: number, fallback: number[], label: string, warn: string[], getter = num) =>
  YEAR_COLS.map((c, i) => {
    const v = getter(ws, `${c}${row}`);
    if (v == null) { warn.push(`${label} ${c}${row} was blank; kept the default.`); return fallback[i]; }
    return v;
  });

export async function importWorkbook(data: ArrayBuffer | Uint8Array): Promise<ImportedWorkbook> {
  let wb;
  try { wb = await readWorkbookCells(data); } catch { throw new Error('This file could not be read as an Excel (.xlsx) workbook.'); }
  const wsA = wb.sheets[SHEET.assumptions];
  const wsO = wb.sheets[SHEET.operating];
  if (!wsA || !wsO || !text(wsA, 'A26').includes('Paid Exa subscribers') || !text(wsA, 'A44').includes('Planned equity funding')) {
    throw new Error('This file does not look like the Openwist financial model (Assumptions or Operating Plan sheet not found in the expected layout).');
  }
  const warnings: string[] = [];
  const d = defaultInputs();
  const R = ASSUMPTION_ROWS;

  const scenarioText = text(wsA, 'B5').trim();
  const scenario: Scenario = (SCENARIOS as readonly string[]).includes(scenarioText) ? (scenarioText as Scenario) : 'Base';
  if (scenario !== scenarioText) warnings.push(`Scenario "${scenarioText}" not recognised; using Base.`);

  const scenarioDefs = { ...d.scenarioDefs };
  for (const s of SCENARIOS) {
    const rev = num(wsA, `B${SCENARIO_ROWS[s]}`);
    const opex = num(wsA, `C${SCENARIO_ROWS[s]}`);
    scenarioDefs[s] = { revenue: rev ?? d.scenarioDefs[s].revenue, opex: opex ?? d.scenarioDefs[s].opex };
  }
  const global = { ...d.global };
  (Object.keys(GLOBAL_CELLS) as (keyof typeof GLOBAL_CELLS)[]).forEach((k) => {
    const v = num(wsA, GLOBAL_CELLS[k]);
    if (v == null) warnings.push(`Global control ${k} was blank; kept the default.`);
    else global[k] = v;
  });

  const inputs: Inputs = {
    startYear: d.startYear,
    scenario,
    scenarioDefs,
    global,
    commercial: {
      exaSubscribers: series(wsA, R.exaSubscribers, d.commercial.exaSubscribers, 'Exa subscribers', warnings),
      exaPrice: series(wsA, R.exaPrice, d.commercial.exaPrice, 'Exa price', warnings),
      apiCustomers: series(wsA, R.apiCustomers, d.commercial.apiCustomers, 'API customers', warnings),
      apiRevPerCustomer: series(wsA, R.apiRevPerCustomer, d.commercial.apiRevPerCustomer, 'API revenue per customer', warnings),
      instContracts: series(wsA, R.instContracts, d.commercial.instContracts, 'Institutional contracts', warnings),
      instValue: series(wsA, R.instValue, d.commercial.instValue, 'Institutional value', warnings),
      projects: series(wsA, R.projects, d.commercial.projects, 'Projects', warnings),
      projectFee: series(wsA, R.projectFee, d.commercial.projectFee, 'Project fee', warnings),
      otherRevenue: series(wsA, R.otherRevenue, d.commercial.otherRevenue, 'Other revenue', warnings),
    },
    directCostPct: {
      exa: series(wsA, R.dcExa, d.directCostPct.exa, 'Exa direct cost', warnings),
      api: series(wsA, R.dcApi, d.directCostPct.api, 'API direct cost', warnings),
      institutional: series(wsA, R.dcInst, d.directCostPct.institutional, 'Institutional direct cost', warnings),
      services: series(wsA, R.dcServices, d.directCostPct.services, 'Services direct cost', warnings),
      other: series(wsA, R.dcOther, d.directCostPct.other, 'Other direct cost', warnings),
    },
    equityFunding: series(wsA, R.equityFunding, d.equityFunding, 'Equity funding', warnings),
    capex: series(wsA, R.capex, d.capex, 'Capex', warnings),
    headcount: {
      rnd: series(wsO, OPERATING_ROWS.headcount.rnd, d.headcount.rnd, 'R&E headcount', warnings, planInput),
      gtm: series(wsO, OPERATING_ROWS.headcount.gtm, d.headcount.gtm, 'GTM headcount', warnings, planInput),
      ga: series(wsO, OPERATING_ROWS.headcount.ga, d.headcount.ga, 'G&A headcount', warnings, planInput),
      safety: series(wsO, OPERATING_ROWS.headcount.safety, d.headcount.safety, 'Safety headcount', warnings, planInput),
    },
    loadedCost: {
      rnd: series(wsO, OPERATING_ROWS.loadedCost.rnd, d.loadedCost.rnd, 'R&E loaded cost', warnings, planInput),
      gtm: series(wsO, OPERATING_ROWS.loadedCost.gtm, d.loadedCost.gtm, 'GTM loaded cost', warnings, planInput),
      ga: series(wsO, OPERATING_ROWS.loadedCost.ga, d.loadedCost.ga, 'G&A loaded cost', warnings, planInput),
      safety: series(wsO, OPERATING_ROWS.loadedCost.safety, d.loadedCost.safety, 'Safety loaded cost', warnings, planInput),
    },
    nonPayroll: {
      research: series(wsO, OPERATING_ROWS.nonPayroll.research, d.nonPayroll.research, 'Research budget', warnings, planInput),
      sales: series(wsO, OPERATING_ROWS.nonPayroll.sales, d.nonPayroll.sales, 'Sales budget', warnings, planInput),
      admin: series(wsO, OPERATING_ROWS.nonPayroll.admin, d.nonPayroll.admin, 'Admin budget', warnings, planInput),
      cloud: series(wsO, OPERATING_ROWS.nonPayroll.cloud, d.nonPayroll.cloud, 'Cloud budget', warnings, planInput),
    },
  };

  // Actuals
  const actuals = emptyActuals(inputs.startYear);
  const wsAct = wb.sheets[SHEET.actuals];
  if (wsAct) {
    actuals.forEach((m, i) => {
      const row = ACTUALS_FIRST_ROW + i;
      (Object.keys(ACTUALS_COLS) as (keyof typeof ACTUALS_COLS)[]).forEach((k) => {
        m[k] = num(wsAct, `${ACTUALS_COLS[k]}${row}`);
      });
      m.notes = text(wsAct, `${ACTUALS_NOTES_COL}${row}`);
      m.closed = num(wsAct, `${ACTUALS_CLOSED_COL}${row}`) === 1;
    });
  } else warnings.push('No Actuals Input sheet found.');

  // Register
  const register = defaultRegister();
  const wsR = wb.sheets[SHEET.register];
  if (wsR) {
    register.forEach((r, i) => {
      const row = REGISTER_FIRST_ROW + i;
      r.owner = text(wsR, `${REGISTER_COLS.owner}${row}`) || r.owner;
      r.evidenceRef = text(wsR, `${REGISTER_COLS.evidenceRef}${row}`);
      const conf = text(wsR, `${REGISTER_COLS.confidence}${row}`).trim();
      r.confidence = (['Low', 'Medium', 'High'].includes(conf) ? conf : '') as Confidence;
      const lr = wsR.get(`${REGISTER_COLS.lastReviewed}${row}`)?.value;
      r.lastReviewed = typeof lr === 'number' && lr > 30000 ? serialToIso(lr) : text(wsR, `${REGISTER_COLS.lastReviewed}${row}`).slice(0, 10);
      const st = text(wsR, `${REGISTER_COLS.status}${row}`).trim();
      r.status = (['Draft', 'Under review', 'Approved'].includes(st) ? st : 'Draft') as ApprovalStatus;
    });
  }
  return { inputs, actuals, register, warnings };
}
