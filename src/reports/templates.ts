import type { Snapshot } from '../advisor/context';
import type { ChartBlock, ReportOptions, TableBlock } from './types';
import { cashChart, cashHistoryTable, cashTable, checksTable, evidenceTable, forecastSummary, monthTable, revenueEbitdaChart, revenueMix, scenarioTable, stressTable, varianceTable } from './tables';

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
