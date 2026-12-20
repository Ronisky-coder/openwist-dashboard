// Cell map of Openwist_CEO_Reusable_Financial_Model.xlsx. Single source of truth for import and export.
export const YEAR_COLS = ['B', 'C', 'D', 'E', 'F'] as const;

export const SHEET = {
  assumptions: 'Assumptions',
  operating: 'Operating Plan',
  actuals: 'Actuals Input',
  register: 'Assumption Register',
  readme: 'Read Me',
} as const;

/** Assumptions sheet rows holding five-year series. */
export const ASSUMPTION_ROWS = {
  exaSubscribers: 26, exaPrice: 27, apiCustomers: 28, apiRevPerCustomer: 29,
  instContracts: 30, instValue: 31, projects: 32, projectFee: 33, otherRevenue: 34,
  dcExa: 37, dcApi: 38, dcInst: 39, dcServices: 40, dcOther: 41,
  equityFunding: 44, capex: 45,
} as const;

export const GLOBAL_CELLS = {
  openingCash: 'B15', minCash: 'B16', dso: 'B17', dpo: 'B18', deferredRevPct: 'B19', taxRate: 'B20', usefulLife: 'B21', fxRate: 'B22',
} as const;

export const SCENARIO_ROWS = { Downside: 10, Base: 11, Upside: 12 } as const; // B = revenue multiplier, C = opex multiplier

export const OPERATING_ROWS = {
  headcount: { rnd: 7, gtm: 8, ga: 9, safety: 10 },
  loadedCost: { rnd: 14, gtm: 15, ga: 16, safety: 17 },
  nonPayroll: { research: 26, sales: 27, admin: 28, cloud: 29 },
} as const;

export const ACTUALS_FIRST_ROW = 6; // 60 months, rows 6..65
export const ACTUALS_COLS = {
  exa: 'C', api: 'D', institutional: 'E', services: 'F', other: 'G', cogs: 'H', payroll: 'I', nonPayroll: 'J',
  capex: 'K', funding: 'L', closingCash: 'M', exaSubs: 'N', apiCustomers: 'O', headcount: 'P',
} as const;
export const ACTUALS_NOTES_COL = 'Q';
export const ACTUALS_CLOSED_COL = 'R';

export const REGISTER_FIRST_ROW = 5; // 14 rows, 5..18
export const REGISTER_COLS = { owner: 'C', evidenceRef: 'E', confidence: 'F', lastReviewed: 'G', status: 'H' } as const;
