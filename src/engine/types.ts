// Core data types for the Openwist model. Every array indexed by forecast year has length N_YEARS.

export const N_YEARS = 5;
export const SCENARIOS = ['Downside', 'Base', 'Upside'] as const;
export type Scenario = (typeof SCENARIOS)[number];

export interface GlobalControls {
  openingCash: number; // KESm
  minCash: number; // KESm
  dso: number; // days
  dpo: number; // days
  deferredRevPct: number; // fraction of revenue
  taxRate: number; // fraction
  usefulLife: number; // years
  fxRate: number; // KES per USD (informational; not used in calculations, as in the workbook)
}

export interface CommercialDrivers {
  exaSubscribers: number[]; // paid subscribers, year-end
  exaPrice: number[]; // KES / subscriber / month
  apiCustomers: number[]; // average paying customers
  apiRevPerCustomer: number[]; // KES / customer / month
  instContracts: number[]; // contracts signed in year
  instValue: number[]; // KES / contract
  projects: number[]; // implementation projects
  projectFee: number[]; // KES / project
  otherRevenue: number[]; // KESm
}

export interface DirectCostPct {
  exa: number[];
  api: number[];
  institutional: number[];
  services: number[];
  other: number[];
}

export interface TeamFour {
  rnd: number[]; // Research & engineering
  gtm: number[]; // Go-to-market
  ga: number[]; // G&A
  safety: number[]; // Safety / compliance
}

export interface NonPayroll {
  research: number[]; // KESm before scenario multiplier
  sales: number[];
  admin: number[];
  cloud: number[];
}

export interface Inputs {
  startYear: number;
  scenario: Scenario;
  scenarioDefs: Record<Scenario, { revenue: number; opex: number }>;
  global: GlobalControls;
  commercial: CommercialDrivers;
  directCostPct: DirectCostPct;
  equityFunding: number[]; // KESm
  capex: number[]; // KESm
  headcount: TeamFour; // year-end FTE
  loadedCost: TeamFour; // KESm per FTE per year
  nonPayroll: NonPayroll;
}

export interface Series5 {
  [k: string]: number[];
}

export interface ModelResult {
  years: string[]; // '2027E'
  scenario: Scenario;
  revenue: {
    avgExaSubs: number[];
    exa: number[];
    api: number[];
    institutional: number[];
    services: number[];
    other: number[];
    total: number[];
  };
  direct: {
    exa: number[]; // negative, as in workbook
    api: number[];
    institutional: number[];
    services: number[];
    other: number[];
    total: number[];
  };
  grossProfit: number[];
  grossMargin: number[];
  operating: {
    fteTotal: number[];
    payroll: { rnd: number[]; gtm: number[]; ga: number[]; safety: number[]; total: number[] };
    nonPayroll: { research: number[]; sales: number[]; admin: number[]; cloud: number[]; total: number[] };
    totalOpex: number[]; // (payroll + non-payroll) x opex multiplier, as in workbook; drives payables
    capex: number[];
  };
  pnl: {
    revenue: number[];
    direct: number[];
    grossProfit: number[];
    grossMargin: number[];
    payroll: number[]; // negative
    nonPayroll: number[]; // negative
    ebitda: number[];
    ebitdaMargin: number[];
    da: number[]; // negative
    ebit: number[];
    interest: number[];
    preTax: number[];
    tax: number[]; // negative
    netIncome: number[];
  };
  cash: {
    ebitda: number[];
    taxes: number[];
    ar: number[];
    ap: number[];
    deferred: number[];
    dAr: number[];
    dAp: number[];
    dDeferred: number[];
    operating: number[];
    capex: number[]; // negative
    equity: number[];
    netChange: number[];
    opening: number[];
    ending: number[];
    minimum: number[];
    shortfall: number[];
  };
  balance: {
    cash: number[];
    ar: number[];
    ppe: number[];
    totalAssets: number[];
    ap: number[];
    deferred: number[];
    totalLiabilities: number[];
    paidIn: number[];
    retained: number[];
    totalEquity: number[];
    totalLE: number[];
    check: number[];
  };
  checks: {
    balance: number[];
    revenueRecon: number[];
    cashTie: number[];
    negativeCash: number[];
    shortfallFlag: number[];
  };
  kpis: {
    revenueCagr: number;
    ebitdaPositiveYear: string; // '2030E' or 'Not in plan'
    peakShortfall: number;
    endingCashFinal: number;
    endingFteFinal: number;
    lowestCash: number;
    lowestCashYear: string;
    cumulativeEquity: number;
    cumulativeBurn: number; // sum of negative operating+capex cash flows before funding
  };
}

// ---- Actuals ----
export interface ActualMonth {
  month: string; // 'YYYY-MM'
  exa: number | null;
  api: number | null;
  institutional: number | null;
  services: number | null;
  other: number | null;
  cogs: number | null;
  payroll: number | null;
  nonPayroll: number | null;
  capex: number | null;
  funding: number | null;
  closingCash: number | null;
  exaSubs: number | null;
  apiCustomers: number | null;
  headcount: number | null;
  notes: string;
  closed: boolean;
}

export type ActualField = Exclude<keyof ActualMonth, 'month' | 'notes' | 'closed'>;

// ---- Register ----
export type Confidence = '' | 'Low' | 'Medium' | 'High';
export type ApprovalStatus = 'Draft' | 'Under review' | 'Approved';

export interface RegisterRow {
  id: string;
  assumption: string;
  location: string;
  owner: string;
  evidenceRequired: string;
  evidenceRef: string;
  confidence: Confidence;
  lastReviewed: string; // ISO date or ''
  status: ApprovalStatus;
  impact: 'High' | 'Medium' | 'Low'; // how much the plan depends on it (app addition)
}

// ---- Project ----
export interface AuditEntry {
  ts: string;
  user: string;
  area: string;
  field: string;
  from: string;
  to: string;
}

export interface VersionSnapshot {
  id: string;
  ts: string;
  label: string;
  approver: string;
  changeLog: string;
  inputs: Inputs;
  actuals: ActualMonth[];
  register: RegisterRow[];
  summary: { revenue2031: number; endingCash2031: number; scenario: Scenario; healthy: boolean };
}

export interface Project {
  schema: 1;
  company: string;
  name: string;
  modelDate: string; // ISO date the plan was last reviewed
  inputs: Inputs;
  actuals: ActualMonth[];
  register: RegisterRow[];
  closeChecklist: Record<string, boolean[]>; // 'YYYY-MM' -> 7 steps
  closeNotes: Record<string, string>;
  audit: AuditEntry[];
  versions: VersionSnapshot[];
  reports: import('../reports/types').ReportDoc[];
  captable: import('./captable').CapTable;
  valuation: import('./valuation').ValuationState;
}
