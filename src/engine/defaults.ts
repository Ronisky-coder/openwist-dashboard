import type { ActualMonth, Inputs, Project, RegisterRow } from './types';
import { emptyCapTable } from './captable';
import { defaultValuation } from './valuation';

/** Base-case inputs from Openwist_CEO_Reusable_Financial_Model.xlsx (demonstration assumptions). */
export function defaultInputs(): Inputs {
  return {
    startYear: 2027,
    scenario: 'Base',
    scenarioDefs: {
      Downside: { revenue: 0.6, opex: 1.1 },
      Base: { revenue: 1, opex: 1 },
      Upside: { revenue: 1.35, opex: 0.95 },
    },
    global: { openingCash: 0, minCash: 15, dso: 45, dpo: 30, deferredRevPct: 0.05, taxRate: 0.3, usefulLife: 3, fxRate: 130 },
    commercial: {
      exaSubscribers: [500, 1500, 4000, 9000, 18000],
      exaPrice: [450, 480, 520, 550, 580],
      apiCustomers: [10, 30, 80, 180, 350],
      apiRevPerCustomer: [75000, 90000, 110000, 130000, 150000],
      instContracts: [2, 6, 15, 30, 50],
      instValue: [1200000, 1500000, 1800000, 2200000, 2500000],
      projects: [3, 8, 18, 32, 50],
      projectFee: [250000, 300000, 350000, 400000, 450000],
      otherRevenue: [0.1, 0.3, 1, 3, 8],
    },
    directCostPct: {
      exa: [0.4, 0.36, 0.32, 0.28, 0.25],
      api: [0.5, 0.45, 0.4, 0.35, 0.3],
      institutional: [0.45, 0.42, 0.4, 0.38, 0.35],
      services: [0.6, 0.55, 0.5, 0.48, 0.45],
      other: [0.25, 0.25, 0.25, 0.25, 0.25],
    },
    equityFunding: [100, 125, 50, 0, 0],
    capex: [8, 10, 15, 22, 30],
    headcount: {
      rnd: [5, 8, 12, 18, 26],
      gtm: [2, 3, 6, 10, 16],
      ga: [1, 2, 3, 5, 7],
      safety: [1, 2, 3, 4, 5],
    },
    loadedCost: {
      rnd: [3.6, 3.8, 4.0, 4.2, 4.4],
      gtm: [3.0, 3.2, 3.4, 3.6, 3.8],
      ga: [2.4, 2.5, 2.7, 2.9, 3.1],
      safety: [3.5, 3.7, 3.9, 4.1, 4.3],
    },
    nonPayroll: {
      research: [12, 18, 25, 35, 50],
      sales: [4, 8, 15, 25, 40],
      admin: [5, 8, 12, 18, 25],
      cloud: [4, 7, 12, 18, 28],
    },
  };
}

export function monthKeys(startYear: number, years = 5): string[] {
  const out: string[] = [];
  for (let y = 0; y < years; y++) for (let m = 1; m <= 12; m++) out.push(`${startYear + y}-${String(m).padStart(2, '0')}`);
  return out;
}

export function emptyActuals(startYear: number): ActualMonth[] {
  return monthKeys(startYear).map((month) => ({
    month,
    exa: null, api: null, institutional: null, services: null, other: null,
    cogs: null, payroll: null, nonPayroll: null, capex: null, funding: null, closingCash: null,
    exaSubs: null, apiCustomers: null, headcount: null,
    notes: '', closed: false,
  }));
}

const R = (
  id: string, assumption: string, location: string, owner: string, evidenceRequired: string, impact: 'High' | 'Medium' | 'Low',
): RegisterRow => ({
  id, assumption, location, owner, evidenceRequired, evidenceRef: '', confidence: '', lastReviewed: '', status: 'Draft', impact,
});

/** Pre-populated register: same 14 rows, owners and evidence requirements as the workbook. */
export function defaultRegister(): RegisterRow[] {
  return [
    R('subs', 'Paid Exa subscribers', 'Assumptions!B26:F26', 'Product / Growth', 'Paid cohort report; active paid accounts; churn; acquisition funnel', 'High'),
    R('exaPrice', 'Exa realised monthly price', 'Assumptions!B27:F27', 'Product / Finance', 'Price list less discounts, refunds, taxes and payment fees', 'Medium'),
    R('apiCust', 'API customer count', 'Assumptions!B28:F28', 'Developer / Commercial', 'Activated paying API accounts; exclude free keys and dormant accounts', 'High'),
    R('apiRev', 'API revenue per customer', 'Assumptions!B29:F29', 'Developer / Finance', 'Monthly billed usage and realised collection by account', 'High'),
    R('instCount', 'Institutional contract count', 'Assumptions!B30:F30', 'Commercial', 'Qualified pipeline, signed contracts, procurement stage and renewal schedule', 'High'),
    R('instValue', 'Institutional average contract value', 'Assumptions!B31:F31', 'Commercial / Finance', 'Signed contract values, scope, delivery milestones and payment terms', 'Medium'),
    R('impl', 'Implementation project volume / fee', 'Assumptions!B32:F33', 'Delivery / Commercial', 'Signed statements of work, delivery capacity and project margin', 'Low'),
    R('directCost', 'Direct cost ratios', 'Assumptions!B37:F41', 'Engineering / Finance', 'Cloud bills, GPU utilisation, power, hosting, support and delivery labour', 'High'),
    R('hiring', 'Hiring and loaded cost', 'Operating Plan!B7:F17', 'President / People / Finance', 'Approved org chart, role start dates, salary, statutory and benefit costs', 'High'),
    R('nonPayroll', 'Non-payroll operating budgets', 'Operating Plan!B26:F30', 'Function owners', 'Approved supplier quotes, contracts, historical run-rate and purchase plan', 'Medium'),
    R('funding', 'Funding amount and timing', 'Assumptions!B44:F44', 'CEO / Finance', 'Signed investment documents, board approvals, conditions precedent and expected receipt date', 'High'),
    R('capex', 'Capital expenditure', 'Assumptions!B45:F45', 'Engineering / Finance', 'Approved equipment list, quotes, useful life and replacement plan', 'Medium'),
    R('wc', 'Working capital assumptions', 'Assumptions!B17:F19', 'Finance', 'Actual debtor days, supplier terms, billing schedule and deferred revenue policy', 'Medium'),
    R('tax', 'Tax / accounting policy', 'Assumptions!B20:F21', 'Finance / external adviser', 'Applicable tax advice, accounting policy and loss carry-forward treatment', 'Low'),
  ];
}

export function newProject(): Project {
  const inputs = defaultInputs();
  return {
    schema: 1,
    company: 'Openwist',
    name: 'Openwist five-year plan',
    modelDate: new Date().toISOString().slice(0, 10),
    inputs,
    actuals: emptyActuals(inputs.startYear),
    register: defaultRegister(),
    closeChecklist: {},
    closeNotes: {},
    audit: [],
    versions: [],
    reports: [],
    captable: emptyCapTable(),
    valuation: defaultValuation(),
  };
}
