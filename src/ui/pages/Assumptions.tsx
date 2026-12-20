import { useMemo } from 'react';
import { useApp, useDerived } from '../../state/store';
import { Callout, Card, PageTitle } from '../components/ui';
import { Grid, type GridRow } from '../components/Grid';
import { F, inputRow, parseInput, section, type InputSpec } from '../gridBuilders';
import { useSeriesCommit } from '../useInputs';
import { SCENARIOS } from '../../engine/types';
import { parseNumber } from '../../engine/actuals';

export function Assumptions() {
  const { project, model } = useDerived();
  const inp = project.inputs;
  const c = inp.commercial; const d = inp.directCostPct;
  const say = useApp((s) => s.say);
  const runBatch = useApp((s) => s.runBatch);
  const editInput = useApp((s) => s.editInput);
  const setPage = useApp((s) => s.setPage);
  const A = 'Assumptions';
  const years = model.years;

  const specs: InputSpec[] = useMemo(() => [
    { id: 'subs', label: 'Paid Exa subscribers, year-end', unit: 'count', help: 'Paying accounts at year-end. The model averages opening and closing counts, so a back-loaded year earns less revenue than the year-end figure suggests. Evidence: paid cohort report, churn, conversion.', path: ['commercial', 'exaSubscribers'], values: c.exaSubscribers, area: A, fmt: F.int, key: true, min: 0, integer: true },
    { id: 'exaPrice', label: 'Blended Exa revenue per paid subscriber / month', unit: 'KES', help: 'Realised price after discounts, refunds and fees, in ordinary KES (not millions).', path: ['commercial', 'exaPrice'], values: c.exaPrice, area: A, fmt: F.int, min: 0 },
    { id: 'apiCust', label: 'Average API / hosting customers', unit: 'count', help: 'Accounts generating paid usage. A developer with an API key is not a customer.', path: ['commercial', 'apiCustomers'], values: c.apiCustomers, area: A, fmt: F.int, key: true, min: 0 },
    { id: 'apiRev', label: 'API / hosting revenue per customer / month', unit: 'KES', help: 'From invoices or usage records, net of credits, refunds and discounts.', path: ['commercial', 'apiRevPerCustomer'], values: c.apiRevPerCustomer, area: A, fmt: F.int, key: true, min: 0 },
    { id: 'instN', label: 'Institutional contracts signed / year', unit: 'count', help: 'Signed contracts, not meetings or verbal interest. The model books the full contract value in the year signed.', path: ['commercial', 'instContracts'], values: c.instContracts, area: A, fmt: F.int, key: true, min: 0, integer: true },
    { id: 'instV', label: 'Average institutional contract value', unit: 'KES', path: ['commercial', 'instValue'], values: c.instValue, area: A, fmt: F.int, min: 0 },
    { id: 'proj', label: 'Implementation / services projects', unit: 'count', help: 'Limit this by delivery capacity, not by sales ambition.', path: ['commercial', 'projects'], values: c.projects, area: A, fmt: F.int, min: 0, integer: true },
    { id: 'projFee', label: 'Average implementation fee', unit: 'KES', path: ['commercial', 'projectFee'], values: c.projectFee, area: A, fmt: F.int, min: 0 },
    { id: 'other', label: 'Datasets, tooling and other revenue', unit: 'KESm', help: 'Entered directly in millions. Split into real categories once a repeatable source exists.', path: ['commercial', 'otherRevenue'], values: c.otherRevenue, area: A, fmt: F.m2, min: 0 },
    { id: 'dcExa', label: 'Exa direct cost as % of Exa revenue', unit: '%', help: 'Typed as a percentage, e.g. 40 for 40%. Improvement over time needs evidence: utilisation, cheaper models, committed cloud pricing.', path: ['directCostPct', 'exa'], values: d.exa, area: A, fmt: F.pct, pct: true, min: 0, max: 100 },
    { id: 'dcApi', label: 'API / hosting direct cost as % of revenue', unit: '%', path: ['directCostPct', 'api'], values: d.api, area: A, fmt: F.pct, pct: true, key: true, min: 0, max: 100 },
    { id: 'dcInst', label: 'Institutional delivery cost as % of revenue', unit: '%', path: ['directCostPct', 'institutional'], values: d.institutional, area: A, fmt: F.pct, pct: true, min: 0, max: 100 },
    { id: 'dcSvc', label: 'Services delivery cost as % of revenue', unit: '%', path: ['directCostPct', 'services'], values: d.services, area: A, fmt: F.pct, pct: true, min: 0, max: 100 },
    { id: 'dcOther', label: 'Dataset / tooling direct cost as % of revenue', unit: '%', path: ['directCostPct', 'other'], values: d.other, area: A, fmt: F.pct, pct: true, min: 0, max: 100 },
    { id: 'equity', label: 'Planned equity funding', unit: 'KESm', help: 'Not revenue and not cash until received and reconciled. A verbal commitment or term sheet is not cash in the bank.', path: ['equityFunding'], values: inp.equityFunding, area: A, fmt: F.m1, key: true, min: 0 },
    { id: 'capex', label: 'Capital expenditure', unit: 'KESm', help: 'Cash spent on servers, networking, workstations. Depreciated straight-line over the useful life.', path: ['capex'], values: inp.capex, area: A, fmt: F.m1, min: 0 },
  ], [inp, c, d]);

  const rowsOf = (...ids: string[]) => ids.map((id) => inputRow(specs.find((s) => s.id === id)!));
  const rows: GridRow[] = [
    section('s1', 'Commercial drivers'), ...rowsOf('subs', 'exaPrice', 'apiCust', 'apiRev', 'instN', 'instV', 'proj', 'projFee', 'other'),
    section('s2', 'Cost of service (direct cost ratios)'), ...rowsOf('dcExa', 'dcApi', 'dcInst', 'dcSvc', 'dcOther'),
    section('s3', 'Funding and capital expenditure'), ...rowsOf('equity', 'capex'),
  ];
  const onCommit = useSeriesCommit(specs, years);

  // Scenario definitions grid
  const scenRows: GridRow[] = SCENARIOS.map((s) => ({
    id: s, label: s + (inp.scenario === s ? '  ·  selected' : ''), unit: s === 'Downside' ? 'lower sales, higher costs' : s === 'Upside' ? 'higher sales, lower costs' : 'current planning case',
    cells: [
      { text: F.x(inp.scenarioDefs[s].revenue), edit: String(inp.scenarioDefs[s].revenue), editable: true, type: 'number' as const },
      { text: F.x(inp.scenarioDefs[s].opex), edit: String(inp.scenarioDefs[s].opex), editable: true, type: 'number' as const },
    ],
  }));
  const onScen = (id: string, col: number, text: string) => {
    const n = parseNumber(text);
    if (n == null || n === undefined) return 'Enter a multiplier such as 0.6 or 1.35.';
    if (n <= 0 || n > 5) return 'A multiplier should be between 0 and 5.';
    editInput(['scenarioDefs', id, col === 0 ? 'revenue' : 'opex'], n, 'Scenario', `${id} ${col === 0 ? 'revenue' : 'opex'} multiplier`);
    return null;
  };

  // Global controls grid
  const G = inp.global;
  type GSpec = { k: keyof typeof G; label: string; unit: string; help: string; fmt: (v: number) => string; pct?: boolean; min?: number; max?: number };
  const gspecs: GSpec[] = [
    { k: 'openingCash', label: 'Opening cash', unit: 'KESm', help: 'Cash in the bank at the start of the first forecast year. Treated as opening paid-in capital so the balance sheet still balances.', fmt: F.m1, min: 0 },
    { k: 'minCash', label: 'Minimum desired cash', unit: 'KESm', help: 'Warning threshold. Funding shortfall is the amount by which ending cash falls below this.', fmt: F.m1, min: 0 },
    { k: 'dso', label: 'Debtor days (DSO)', unit: 'days', help: 'Approximate time between a sale and collecting the cash. Receivables = revenue × DSO ÷ 365.', fmt: F.int, min: 0, max: 365 },
    { k: 'dpo', label: 'Creditor days (DPO)', unit: 'days', help: 'Approximate time to pay suppliers. Payables = operating costs × DPO ÷ 365.', fmt: F.int, min: 0, max: 365 },
    { k: 'deferredRevPct', label: 'Deferred revenue as % of revenue', unit: '%', help: 'Cash received before the service is delivered. Typed as a percentage, e.g. 5 for 5%.', fmt: F.pct, pct: true, min: 0, max: 100 },
    { k: 'taxRate', label: 'Tax rate', unit: '%', help: 'Applied to positive pre-tax income only. The model has no loss carry-forward, VAT or tax adjustments; confirm with an adviser.', fmt: F.pct, pct: true, min: 0, max: 100 },
    { k: 'usefulLife', label: 'Useful life for PP&E', unit: 'years', help: 'Straight-line depreciation period for capital expenditure.', fmt: F.int, min: 1, max: 50 },
    { k: 'fxRate', label: 'FX rate', unit: 'KES / USD', help: 'Recorded for reference. The model is in KES and does not translate currencies.', fmt: F.int, min: 1 },
  ];
  const gRows: GridRow[] = gspecs.map((g) => ({
    id: g.k, label: g.label, unit: g.unit, help: g.help,
    cells: [{ text: g.fmt(G[g.k]), edit: String(g.pct ? Number((G[g.k] * 100).toPrecision(10)) : G[g.k]), editable: true, type: 'number' as const }],
  }));
  const onGlobal = (id: string, _c: number, text: string) => {
    const g = gspecs.find((x) => x.k === id)!;
    const spec: InputSpec = { id, label: g.label, path: [], values: [], area: 'Assumptions', pct: g.pct, min: g.min, max: g.max };
    const r = parseInput(spec, text);
    if ('error' in r) return r.error;
    editInput(['global', id], r.value, 'Global controls', g.label);
    return null;
  };

  const draftHigh = project.register.filter((r) => r.impact === 'High' && r.status !== 'Approved').length;
  return (
    <>
      <PageTitle title="Assumptions & controls">
        The single place to change the plan. Blue cells are editable: click and type, press Enter, or paste a block copied from Excel. Everything else recalculates.
      </PageTitle>
      <div className="legend">
        <span><i style={{ background: 'var(--blue-wash)', border: '1px solid var(--blue-lo)' }} />Editable input</span>
        <span><i style={{ background: 'var(--warn)' }} />Amber bar: high-impact assumption, needs evidence</span>
        <span>Units are shown beside each label. <b>KES</b> = shillings, <b>KESm</b> = millions.</span>
      </div>
      {draftHigh > 0 && (
        <Callout tone="warn">
          {draftHigh} high-impact assumptions are not yet approved in the Register. Treat the outputs as a planning illustration until each has an owner and evidence.{' '}
          <a style={{ cursor: 'pointer' }} onClick={() => setPage('register')}>Open Register →</a>
        </Callout>
      )}
      <div className="grid g2 mb" style={{ alignItems: 'start' }}>
        <Card title="Scenario definitions" hint="Multipliers applied to every revenue line and to non-payroll operating budgets. Pick the active scenario with the switch at the top of the window.">
          <Grid cols={[{ header: 'Revenue ×' }, { header: 'Operating cost ×' }]} rows={scenRows} labelHeader="Scenario" onCommit={onScen} onToast={say} labelWidth={240} />
          <p className="muted mt" style={{ fontSize: 12 }}>The scenario is deliberately simple: it does not model price cuts, churn, bad debts, contract delays, compute-price shocks, hiring delays or a late funding round.</p>
        </Card>
        <Card title="Global controls" hint="Working capital, tax, depreciation and cash thresholds.">
          <Grid cols={[{ header: 'Value' }]} rows={gRows} labelHeader="Control" onCommit={onGlobal} onToast={say} labelWidth={300} />
        </Card>
      </div>
      <Grid cols={years.map((y) => ({ header: y }))} rows={rows} labelHeader="Driver" onCommit={onCommit} onBulk={(fn) => runBatch('Assumptions', fn)} onToast={say} labelWidth={380} />
    </>
  );
}
