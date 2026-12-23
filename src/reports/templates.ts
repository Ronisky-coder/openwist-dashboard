import type { Snapshot } from '../advisor/context';
import type { ChartBlock, ReportOptions, TableBlock } from './types';
import { valuationEvidence, valuationHistory, valuationRounds, valuationSensitivity, valuationSummary, cashChart, cashHistoryTable, fundingRecon, growthAnnual, growthMonthly, mixPercent, ownershipTable, roundsTable, cashTable, checksTable, evidenceTable, forecastSummary, monthTable, revenueEbitdaChart, revenueMix, scenarioTable, stressTable, varianceTable } from './tables';

export interface SectionDef {
  id: string; title: string; kind: 'narrative' | 'advice' | 'summary'; instruction: string;
  tables?: (s: Snapshot, o: ReportOptions) => (TableBlock | null)[];
  charts?: (s: Snapshot) => ChartBlock[];
}
export interface ReportTemplate { id: string; name: string; blurb: string; needsMonth: boolean; sections: SectionDef[] }

const SUMMARY = (what: string): SectionDef => ({
  id: 'summary', title: 'Executive summary', kind: 'summary',
  instruction: `Write the executive summary: ${what} Lead with the single most important message. Use only facts present in the other sections and the DATA.`,
});

export const TEMPLATES: ReportTemplate[] = [
  {
    id: 'monthly', name: 'Monthly management report', blurb: 'Latest month: profit, cash, risks and actions.', needsMonth: true,
    sections: [
      SUMMARY('three or four sentences on this month\'s EBITDA (monthly profit) and revenue against the previous month, the cash position and runway, and the one matter that needs attention.'),
      { id: 'performance', title: 'Performance this month', kind: 'narrative',
        instruction: 'Explain what changed against the previous closed month: revenue, direct costs, payroll and non-payroll expense, and how they produced the EBITDA. Say that monthly profit means EBITDA because the app holds no monthly depreciation or tax. Do not repeat the whole table.',
        tables: (s, o) => [monthTable(s, o.month)] },
      { id: 'cash', title: 'Cash and runway', kind: 'narrative',
        instruction: 'Describe the cash position, the recent direction of closing cash, and the runway using the average monthly cash movement and runway figures in FACTS if present. State plainly if they are not available. Distinguish planned funding from cash received.',
        tables: (s, o) => [cashHistoryTable(s, o.month)] },
      { id: 'plan', title: 'Progress against plan', kind: 'narrative',
        instruction: 'If a full year is closed, comment on the actual-versus-forecast variances and their likely causes as hypotheses to check. If not, say that no valid comparison exists yet, give the year-to-date totals from FACTS without comparing them to the full-year forecast, and name how many months remain to close.',
        tables: (s) => [varianceTable(s)] },
      { id: 'risks', title: 'Risks and watch items', kind: 'narrative',
        instruction: 'List the three to five most important risks or open control items from MODEL CHECKS, ASSUMPTION EVIDENCE STATUS and the stress tests. One line each, with the figure that makes it matter.',
        tables: (s) => [checksTable(s)] },
      { id: 'actions', title: 'Recommended actions', kind: 'advice',
        instruction: 'Recommend three to five actions for next month. For each: the action, why (with a figure from DATA), the function that should own it, and the evidence that would confirm it worked. Number them.' },
    ],
  },
  {
    id: 'board', name: 'Board outlook', blurb: 'Five-year outlook, funding, risks and recommendations.', needsMonth: false,
    sections: [
      SUMMARY('four to five sentences covering the revenue trajectory, when EBITDA turns positive, the cash and funding position, and the main caveat about evidence.'),
      { id: 'outlook', title: 'Financial outlook', kind: 'narrative',
        instruction: 'Describe the five-year trajectory of revenue, gross margin, EBITDA and cash in the selected scenario. Note the break-even year and the year of lowest cash.',
        tables: (s) => [forecastSummary(s)], charts: (s) => [revenueEbitdaChart(s)] },
      { id: 'revenue', title: 'Revenue drivers and concentration', kind: 'narrative',
        instruction: 'Explain which streams drive revenue, the concentration in the largest stream, and the customer, price and usage assumptions behind it from PLAN DRIVERS. Say what must be true for it to hold.',
        tables: (s) => [revenueMix(s)] },
      { id: 'cash', title: 'Cash, funding and runway', kind: 'narrative',
        instruction: 'Explain the cash path against the minimum, how much of it depends on planned equity that has not been evidenced, and what the stress tests show. Planned funding is not cash until received.',
        tables: (s) => [cashTable(s), stressTable(s)], charts: (s) => [cashChart(s)] },
      { id: 'scenarios', title: 'Scenarios', kind: 'narrative',
        instruction: 'Compare Downside, Base and Upside: revenue, EBITDA, lowest cash and break-even year. Say which assumptions the scenarios do and do not vary.',
        tables: (s) => [scenarioTable(s)] },
      { id: 'evidence', title: 'Evidence and model integrity', kind: 'narrative',
        instruction: 'Summarise how many high-impact assumptions are still draft or low confidence, and the state of the model checks. Say what evidence is needed to move each high-impact item to approved.',
        tables: (s) => [evidenceTable(s), checksTable(s)] },
      { id: 'recs', title: 'Recommendations', kind: 'advice',
        instruction: 'Give three to five recommendations for the board, each with the reason (with figures from DATA), the main risk, and the evidence that would change the recommendation. Number them.' },
    ],
  },
  {
    id: 'growth', name: 'Growth and KPI review', blurb: 'Growth rates, margins, mix and tracking against plan.', needsMonth: false,
    sections: [
      SUMMARY('three or four sentences on revenue growth, margin direction, and whether growth is keeping pace with the plan.'),
      { id: 'momentum', title: 'Growth momentum', kind: 'narrative',
        instruction: 'Describe month-on-month revenue growth, the average of the last three months, and the compound monthly growth rate, using the GROWTH AND PERCENTAGES block. If fewer than two closed months exist, say that actual growth cannot be reported yet and describe the forecast growth instead.',
        tables: (s) => [growthMonthly(s)] },
      { id: 'plan', title: 'Tracking against plan', kind: 'narrative',
        instruction: 'Say whether growth is ahead of, on, or behind the plan using the "Growth against plan" line. Explain the forecast annual growth rates and the monthly growth they imply. If tracking is n/a, say why.',
        tables: (s) => [growthAnnual(s)] },
      { id: 'margins', title: 'Margins and cost structure', kind: 'narrative',
        instruction: 'Describe gross margin, EBITDA margin and payroll plus non-payroll expense as a percentage of revenue, actual and forecast. Say what is driving them.' },
      { id: 'mix', title: 'Revenue mix and customers', kind: 'narrative',
        instruction: 'Explain the revenue mix percentages and the concentration in the largest stream. Cover subscriber and API customer growth and revenue per customer where actuals exist.',
        tables: (s) => [mixPercent(s)] },
      { id: 'actions', title: 'Recommended actions', kind: 'advice',
        instruction: 'Recommend three to four actions to protect or improve growth and margins. For each: the action, why (with a figure from DATA), and the evidence that would confirm it worked. Number them.' },
    ],
  },
  {
    id: 'investor', name: 'Investor update', blurb: 'Traction, outlook, funding, ownership and dilution.', needsMonth: false,
    sections: [
      SUMMARY('four sentences covering traction, the financial outlook, the funding position and ownership.'),
      { id: 'traction', title: 'Traction', kind: 'narrative',
        instruction: 'Report actual traction from closed months: revenue growth, customer growth and margins. If no months are closed, say that actuals are not yet available and do not substitute forecast figures as results.',
        tables: (s) => [growthMonthly(s)] },
      { id: 'outlook', title: 'Financial outlook', kind: 'narrative',
        instruction: 'Describe the forecast trajectory of revenue, growth rates, margins and EBITDA break-even. Label everything as forecast.',
        tables: (s) => [forecastSummary(s), growthAnnual(s)], charts: (s) => [revenueEbitdaChart(s)] },
      { id: 'funding', title: 'Funding and use of cash', kind: 'narrative',
        instruction: 'Explain the funding in the forecast against the rounds recorded in the Cap table, which are signed or received and which are only planned, and what the cash path and stress tests show. Planned funding is not cash until received.',
        tables: (s) => [fundingRecon(s), cashTable(s)], charts: (s) => [cashChart(s)] },
      { id: 'ownership', title: 'Ownership and dilution', kind: 'narrative',
        instruction: 'Summarise ownership today and if planned rounds complete, the dilution each round causes, the price per share and the implied valuations. If no cap table is recorded, say so plainly.',
        tables: (s) => [roundsTable(s), ownershipTable(s)] },
      { id: 'risks', title: 'Risks and evidence', kind: 'narrative',
        instruction: 'List the main risks: concentration, unevidenced assumptions, funding dependence. One line each with the figure that makes it matter.',
        tables: (s) => [evidenceTable(s)] },
    ],
  },
  {
    id: 'valuation', name: 'Valuation memo', blurb: 'Pre-money range, method by method, with evidence quality.', needsMonth: false,
    sections: [
      SUMMARY('three or four sentences: the indicative pre-money range, how much weight the evidence deserves, and the single biggest driver. Call it an estimate.'),
      { id: 'range', title: 'Indicative pre-money range', kind: 'narrative',
        instruction: 'Explain the blended low, mid and high pre-money, what each method contributes, and why the methods differ. State the implied revenue multiple and the investor ownership at the planned raise. Describe it as an estimate from assumptions, never as a price.',
        tables: (s) => [valuationSummary(s)] },
      { id: 'drivers', title: 'What drives the value', kind: 'narrative',
        instruction: 'Using the sensitivity figures, say which assumptions move the value most and by how much. Say which of them the company can evidence soonest.',
        tables: (s) => [valuationSensitivity(s)] },
      { id: 'evidence', title: 'Evidence and reality check', kind: 'narrative',
        instruction: 'State the evidence-quality rating and what weakens it. Compare the estimate with any recorded priced rounds, and say how the valuation has moved across saved snapshots if there are any. If there are none, say so.',
        tables: (s) => [valuationEvidence(s), valuationRounds(s), valuationHistory(s)] },
      { id: 'recs', title: 'Recommendations', kind: 'advice',
        instruction: 'Recommend three or four steps to firm up the valuation before raising: which assumptions to evidence first, what range is defensible to open with and why, and what would change the view. Number them.' },
    ],
  },
  {
    id: 'cash', name: 'Cash and funding review', blurb: 'Runway, stress tests and funding options.', needsMonth: false,
    sections: [
      SUMMARY('three or four sentences on the cash position, the lowest point, dependence on planned equity, and the most dangerous stress case.'),
      { id: 'position', title: 'Cash position and outlook', kind: 'narrative',
        instruction: 'Describe year-end cash against the minimum, the lowest point, and operating cash flow by year. Include actual closing cash from FACTS if months are closed.',
        tables: (s) => [cashTable(s)], charts: (s) => [cashChart(s)] },
      { id: 'stress', title: 'Stress tests', kind: 'narrative',
        instruction: 'Walk through each stress case: lowest cash, peak shortfall and whether the plan survives. Rank them by severity.',
        tables: (s) => [stressTable(s)] },
      { id: 'dependence', title: 'Funding dependence', kind: 'narrative',
        instruction: 'Quantify how much of the plan depends on equity that has not been received, using the "no planned equity" and "one year late" cases, and the state of the funding evidence in the register.',
        tables: (s) => [evidenceTable(s)] },
      { id: 'options', title: 'Options', kind: 'advice',
        instruction: 'Set out two to four options to protect the cash position (for example timing of hiring, funding timing, collections, cost commitments). For each give the effect using figures from DATA where possible, the trade-off, and the evidence needed.' },
    ],
  },
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
