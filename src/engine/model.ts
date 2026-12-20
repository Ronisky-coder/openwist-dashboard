import { N_YEARS, type Inputs, type ModelResult, type Scenario } from './types';

/**
 * Port of the Openwist workbook calculation chain
 * (Revenue Build -> Operating Plan -> P&L -> Cash Flow -> Balance Sheet -> Checks).
 * All figures are KES millions unless a driver is explicitly in KES.
 *
 * Fidelity notes (kept deliberately so the app reproduces the workbook exactly):
 *  - Revenue multiplier scales every revenue line. Opex multiplier scales non-payroll budgets.
 *  - "Total operating expenses" (which drives payables) is (payroll + scaled non-payroll) x opex multiplier,
 *    exactly as in the workbook's Operating Plan row 31. The P&L uses payroll and non-payroll separately.
 *  - Depreciation = that year's capex / useful life, as in the workbook (no vintage schedule).
 *  - Tax = 30% of positive pre-tax income only (no loss carry-forward).
 * One deliberate fix: opening cash is treated as opening paid-in capital so the balance sheet still balances
 * when opening cash is not zero (the workbook assumes zero).
 */
const zeros = () => new Array<number>(N_YEARS).fill(0);
const map5 = <T = number>(fn: (i: number) => T): T[] => Array.from({ length: N_YEARS }, (_, i) => fn(i));
const avg = (a: number, b: number) => (a + b) / 2;
const prev = (arr: number[], i: number) => (i === 0 ? 0 : arr[i - 1]);
const div = (a: number, b: number) => (b === 0 || !Number.isFinite(b) ? 0 : a / b);

export function runModel(inp: Inputs, scenarioOverride?: Scenario): ModelResult {
  const scenario = scenarioOverride ?? inp.scenario;
  const { revenue: rm, opex: om } = inp.scenarioDefs[scenario];
  const c = inp.commercial;
  const g = inp.global;
  const years = map5((i) => `${inp.startYear + i}E`);

  // ---------- Revenue Build ----------
  const avgExaSubs = map5((i) => avg(prev(c.exaSubscribers, i), c.exaSubscribers[i]));
  const exa = map5((i) => ((avgExaSubs[i] * c.exaPrice[i] * 12) / 1_000_000) * rm);
  const api = map5((i) => ((c.apiCustomers[i] * c.apiRevPerCustomer[i] * 12) / 1_000_000) * rm);
  const institutional = map5((i) => ((c.instContracts[i] * c.instValue[i]) / 1_000_000) * rm);
  const services = map5((i) => ((c.projects[i] * c.projectFee[i]) / 1_000_000) * rm);
  const other = map5((i) => c.otherRevenue[i] * rm);
  const revTotal = map5((i) => exa[i] + api[i] + institutional[i] + services[i] + other[i]);

  const d = inp.directCostPct;
  const dExa = map5((i) => -exa[i] * d.exa[i]);
  const dApi = map5((i) => -api[i] * d.api[i]);
  const dInst = map5((i) => -institutional[i] * d.institutional[i]);
  const dSvc = map5((i) => -services[i] * d.services[i]);
  const dOther = map5((i) => -other[i] * d.other[i]);
  const dTotal = map5((i) => dExa[i] + dApi[i] + dInst[i] + dSvc[i] + dOther[i]);
  const grossProfit = map5((i) => revTotal[i] + dTotal[i]);
  const grossMargin = map5((i) => div(grossProfit[i], revTotal[i]));

  // ---------- Operating Plan ----------
  const h = inp.headcount;
  const lc = inp.loadedCost;
  const fteTotal = map5((i) => h.rnd[i] + h.gtm[i] + h.ga[i] + h.safety[i]);
  const pay = (key: 'rnd' | 'gtm' | 'ga' | 'safety') => map5((i) => avg(prev(h[key], i), h[key][i]) * lc[key][i]);
  const payRnd = pay('rnd');
  const payGtm = pay('gtm');
  const payGa = pay('ga');
  const paySafety = pay('safety');
  const payTotal = map5((i) => payRnd[i] + payGtm[i] + payGa[i] + paySafety[i]);

  const np = inp.nonPayroll;
  const npResearch = map5((i) => np.research[i] * om);
  const npSales = map5((i) => np.sales[i] * om);
  const npAdmin = map5((i) => np.admin[i] * om);
  const npCloud = map5((i) => np.cloud[i] * om);
  const npTotal = map5((i) => npResearch[i] + npSales[i] + npAdmin[i] + npCloud[i]);
  const totalOpex = map5((i) => (payTotal[i] + npTotal[i]) * om);

  // ---------- P&L ----------
  const payroll = map5((i) => -payTotal[i]);
  const nonPayroll = map5((i) => -npTotal[i]);
  const ebitda = map5((i) => grossProfit[i] + payroll[i] + nonPayroll[i]);
  const ebitdaMargin = map5((i) => div(ebitda[i], revTotal[i]));
  const da = map5((i) => (g.usefulLife > 0 ? -inp.capex[i] / g.usefulLife : 0));
  const ebit = map5((i) => ebitda[i] + da[i]);
  const interest = zeros();
  const preTax = map5((i) => ebit[i] + interest[i]);
  const tax = map5((i) => -Math.max(0, preTax[i] * g.taxRate));
  const netIncome = map5((i) => preTax[i] + tax[i]);

  // ---------- Cash Flow ----------
  const ar = map5((i) => (revTotal[i] * g.dso) / 365);
  const ap = map5((i) => (totalOpex[i] * g.dpo) / 365);
  const deferred = map5((i) => revTotal[i] * g.deferredRevPct);
  const dAr = map5((i) => prev(ar, i) - ar[i]);
  const dAp = map5((i) => ap[i] - prev(ap, i));
  const dDef = map5((i) => deferred[i] - prev(deferred, i));
  const opCash = map5((i) => ebitda[i] + tax[i] + dAr[i] + dAp[i] + dDef[i]);
  const capexOut = map5((i) => -inp.capex[i]);
  const netChange = map5((i) => opCash[i] + capexOut[i] + inp.equityFunding[i]);
  const opening = zeros();
  const ending = zeros();
  for (let i = 0; i < N_YEARS; i++) {
    opening[i] = i === 0 ? g.openingCash : ending[i - 1];
    ending[i] = netChange[i] + opening[i];
  }
  const minimum = map5(() => g.minCash);
  const shortfall = map5((i) => Math.max(0, minimum[i] - ending[i]));

  // ---------- Balance Sheet ----------
  const ppe = zeros();
  for (let i = 0; i < N_YEARS; i++) ppe[i] = (i === 0 ? 0 : ppe[i - 1]) + inp.capex[i] + da[i];
  const totalAssets = map5((i) => ending[i] + ar[i] + ppe[i]);
  const totalLiabilities = map5((i) => ap[i] + deferred[i]);
  let cumEq = g.openingCash; // opening cash is treated as opening paid-in capital (see header note)
  let cumNi = 0;
  const paidIn = zeros();
  const retained = zeros();
  for (let i = 0; i < N_YEARS; i++) {
    cumEq += inp.equityFunding[i];
    cumNi += netIncome[i];
    paidIn[i] = cumEq;
    retained[i] = cumNi;
  }
  const totalEquity = map5((i) => paidIn[i] + retained[i]);
  const totalLE = map5((i) => totalLiabilities[i] + totalEquity[i]);
  const bsCheck = map5((i) => totalAssets[i] - totalLE[i]);

  // ---------- Checks ----------
  const checks = {
    balance: bsCheck,
    // Sum of the five revenue streams vs the revenue line carried into the P&L.
    revenueRecon: map5((i) => exa[i] + api[i] + institutional[i] + services[i] + other[i] - revTotal[i]),
    // Opening cash plus every cash-flow component vs the ending cash carried to the Balance Sheet.
    cashTie: map5((i) => opening[i] + ebitda[i] + tax[i] + dAr[i] + dAp[i] + dDef[i] + capexOut[i] + inp.equityFunding[i] - ending[i]),
    negativeCash: map5((i) => (ending[i] < 0 ? 1 : 0)),
    shortfallFlag: map5((i) => (shortfall[i] > 0 ? 1 : 0)),
  };

  // ---------- KPIs ----------
  const be = ebitda.findIndex((v) => v > 0);
  let lowestIdx = 0;
  ending.forEach((v, i) => { if (v < ending[lowestIdx]) lowestIdx = i; });
  const cagr = revTotal[0] > 0 ? Math.pow(revTotal[N_YEARS - 1] / revTotal[0], 1 / (N_YEARS - 1)) - 1 : 0;
  const cumulativeBurn = map5((i) => Math.min(0, opCash[i] + capexOut[i])).reduce((a, b) => a + b, 0);

  return {
    years, scenario,
    revenue: { avgExaSubs, exa, api, institutional, services, other, total: revTotal },
    direct: { exa: dExa, api: dApi, institutional: dInst, services: dSvc, other: dOther, total: dTotal },
    grossProfit, grossMargin,
    operating: {
      fteTotal,
      payroll: { rnd: payRnd, gtm: payGtm, ga: payGa, safety: paySafety, total: payTotal },
      nonPayroll: { research: npResearch, sales: npSales, admin: npAdmin, cloud: npCloud, total: npTotal },
      totalOpex,
      capex: inp.capex.slice(),
    },
    pnl: { revenue: revTotal, direct: dTotal, grossProfit, grossMargin, payroll, nonPayroll, ebitda, ebitdaMargin, da, ebit, interest, preTax, tax, netIncome },
    cash: { ebitda, taxes: tax, ar, ap, deferred, dAr, dAp, dDeferred: dDef, operating: opCash, capex: capexOut, equity: inp.equityFunding.slice(), netChange, opening, ending, minimum, shortfall },
    balance: { cash: ending, ar, ppe, totalAssets, ap, deferred, totalLiabilities, paidIn, retained, totalEquity, totalLE, check: bsCheck },
    checks,
    kpis: {
      revenueCagr: cagr,
      ebitdaPositiveYear: be >= 0 ? years[be] : 'Not in plan',
      peakShortfall: Math.max(...shortfall),
      endingCashFinal: ending[N_YEARS - 1],
      endingFteFinal: fteTotal[N_YEARS - 1],
      lowestCash: ending[lowestIdx],
      lowestCashYear: years[lowestIdx],
      cumulativeEquity: inp.equityFunding.reduce((a, b) => a + b, 0),
      cumulativeBurn,
    },
  };
}
