import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useDerived } from '../../state/store';
import { Callout, Card, CHART, ChartTip, MIX_COLORS, PageTitle } from '../components/ui';
import { Grid, type GridRow } from '../components/Grid';
import { calcRow, F, section } from '../gridBuilders';
import { fmtM } from '../../engine/format';

const neg = (v: number) => (v < -1e-9 ? 'neg' : undefined);
const cols = (years: string[]) => years.map((y) => ({ header: y }));
const flagTone = (v: number) => (v > 0 ? ('bad' as const) : undefined);

export function Revenue() {
  const { model: m, project } = useDerived();
  const c = project.inputs.commercial;
  const rows: GridRow[] = [
    section('s1', 'Customer and volume drivers'),
    calcRow('avg', 'Paid Exa subscribers, average', m.revenue.avgExaSubs, F.int, { unit: 'count', help: 'Average of opening and closing subscribers, because not every year-end customer is a customer for all twelve months.' }),
    calcRow('p1', 'Exa revenue per subscriber / month', c.exaPrice, F.int, { unit: 'KES' }),
    calcRow('c2', 'API / hosting customers, average', c.apiCustomers, F.int, { unit: 'count' }),
    calcRow('p2', 'API revenue per customer / month', c.apiRevPerCustomer, F.int, { unit: 'KES' }),
    calcRow('c3', 'Institutional contracts signed', c.instContracts, F.int, { unit: 'count' }),
    calcRow('c4', 'Implementation projects', c.projects, F.int, { unit: 'count' }),
    section('s2', 'Revenue build (KES millions)'),
    calcRow('r1', 'Exa subscriptions', m.revenue.exa, F.m2),
    calcRow('r2', 'API / hosted inference', m.revenue.api, F.m2),
    calcRow('r3', 'Institutional / deployment', m.revenue.institutional, F.m2),
    calcRow('r4', 'Implementation / services', m.revenue.services, F.m2),
    calcRow('r5', 'Datasets, tooling and other', m.revenue.other, F.m2),
    calcRow('rt', 'Total revenue', m.revenue.total, F.m2, { kind: 'total' }),
    section('s3', 'Direct costs and gross profit (KES millions)'),
    calcRow('d1', 'Exa direct costs', m.direct.exa, F.m2), calcRow('d2', 'API / hosting direct costs', m.direct.api, F.m2),
    calcRow('d3', 'Institutional delivery costs', m.direct.institutional, F.m2), calcRow('d4', 'Services delivery costs', m.direct.services, F.m2),
    calcRow('d5', 'Dataset / tooling direct costs', m.direct.other, F.m2),
    calcRow('dt', 'Total direct costs', m.direct.total, F.m2, { kind: 'total' }),
    calcRow('gp', 'Gross profit', m.grossProfit, F.m2, { kind: 'total' }),
    calcRow('gm', 'Gross margin', m.grossMargin, F.pct, { kind: 'sub' }),
  ];
  const data = m.years.map((y, i) => ({ year: y, Exa: m.revenue.exa[i], API: m.revenue.api[i], Institutional: m.revenue.institutional[i], Services: m.revenue.services[i], Other: m.revenue.other[i] }));
  const share = (v: number) => `${((v / (m.revenue.total[4] || 1)) * 100).toFixed(0)}%`;
  return (
    <>
      <PageTitle title="Revenue build">Customers, subscribers, contracts and projects at assumed prices. Read-only: change drivers in Assumptions.</PageTitle>
      <div className="grid g21 mb">
        <Card title="Revenue by stream" hint="KES millions">
          <ResponsiveContainer width="100%" height={230}>
            <ComposedChart data={data} margin={{ top: 6, right: 8, left: -10 }}>
              <CartesianGrid vertical={false} /><XAxis dataKey="year" tickLine={false} axisLine={{ stroke: CHART.grid }} /><YAxis tickLine={false} axisLine={false} tickFormatter={(v) => fmtM(v, 0)} />
              <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(127,155,181,0.08)' }} /><Legend />
              {['Exa', 'API', 'Institutional', 'Services', 'Other'].map((k, i) => <Bar key={k} dataKey={k} stackId="r" fill={MIX_COLORS[i]} />)}
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
        <Card title={`Mix in ${m.years[4]}`} hint="Concentration check">
          <table className="plain"><tbody>
            {[['Exa subscriptions', m.revenue.exa[4]], ['API / hosted inference', m.revenue.api[4]], ['Institutional / deployment', m.revenue.institutional[4]], ['Implementation / services', m.revenue.services[4]], ['Datasets, tooling, other', m.revenue.other[4]]].map(([k, v], i) => (
              <tr key={String(k)}><td><span style={{ color: MIX_COLORS[i] }}>●</span> {k}</td><td className="r">{share(Number(v))}</td></tr>
            ))}
          </tbody></table>
        </Card>
      </div>
      <Grid cols={cols(m.years)} rows={rows} labelHeader="Revenue build" labelWidth={400} />
    </>
  );
}

export function PnL() {
  const { model: m } = useDerived();
  const p = m.pnl;
  const rows: GridRow[] = [
    section('s', 'Income statement (KES millions)'),
    calcRow('rev', 'Revenue', p.revenue, F.m2), calcRow('dc', 'Direct costs / COGS', p.direct, F.m2),
    calcRow('gp', 'Gross profit', p.grossProfit, F.m2, { kind: 'total' }), calcRow('gm', 'Gross margin', p.grossMargin, F.pct, { kind: 'sub' }),
    calcRow('pay', 'Payroll', p.payroll, F.m2), calcRow('np', 'Non-payroll operating expenses', p.nonPayroll, F.m2),
    calcRow('ebitda', 'EBITDA', p.ebitda, F.m2, { kind: 'total', help: 'Earnings before interest, taxes, depreciation and amortisation. A useful operating measure, but NOT cash flow: it excludes capex, working capital, interest, tax and financing.' }),
    calcRow('em', 'EBITDA margin', p.ebitdaMargin, F.pct, { kind: 'sub' }),
    calcRow('da', 'Depreciation & amortisation', p.da, F.m2), calcRow('ebit', 'EBIT', p.ebit, F.m2, { kind: 'total' }),
    calcRow('int', 'Interest expense', p.interest, F.m2, { help: 'No debt is modelled, so interest is zero.' }),
    calcRow('pt', 'Pre-tax income', p.preTax, F.m2), calcRow('tax', 'Income tax expense', p.tax, F.m2, { help: 'Tax on positive pre-tax income only; no loss carry-forward.' }),
    calcRow('ni', 'Net income', p.netIncome, F.m2, { kind: 'total' }),
  ];
  const data = m.years.map((y, i) => ({ year: y, Revenue: p.revenue[i], EBITDA: p.ebitda[i], 'Net income': p.netIncome[i] }));
  return (
    <>
      <PageTitle title="Profit & loss">Accrual-based: revenue when earned, costs when incurred, not necessarily when cash moves.</PageTitle>
      <Card title="Revenue, EBITDA and net income" className="mb">
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={data} margin={{ top: 6, right: 8, left: -10 }}>
            <CartesianGrid vertical={false} /><XAxis dataKey="year" tickLine={false} axisLine={{ stroke: CHART.grid }} /><YAxis tickLine={false} axisLine={false} tickFormatter={(v) => fmtM(v, 0)} />
            <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(127,155,181,0.08)' }} /><Legend /><ReferenceLine y={0} stroke={CHART.grid} />
            <Bar dataKey="Revenue" fill={CHART.blueDeep} radius={[3, 3, 0, 0]} /><Bar dataKey="EBITDA" fill={CHART.blue} radius={[3, 3, 0, 0]} /><Line dataKey="Net income" stroke={CHART.amber} strokeWidth={2.5} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>
      <Grid cols={cols(m.years)} rows={rows} labelHeader="Income statement" labelWidth={380} />
    </>
  );
}

export function CashFlow() {
  const { model: m, project } = useDerived();
  const c = m.cash;
  const rows: GridRow[] = [
    section('s1', 'Cash flow from operations (KES millions)'),
    calcRow('e', 'EBITDA', c.ebitda, F.m2), calcRow('t', 'Cash taxes', c.taxes, F.m2),
    calcRow('dar', 'Change in accounts receivable', c.dAr, F.m2, { help: 'Growth consumes cash: sales are booked before customers pay. An increase in receivables is deducted.' }),
    calcRow('dap', 'Change in accounts payable', c.dAp, F.m2, { help: 'An increase in payables temporarily preserves cash because suppliers have not yet been paid.' }),
    calcRow('ddr', 'Change in deferred revenue', c.dDeferred, F.m2, { help: 'Cash received before the service is delivered.' }),
    calcRow('ocf', 'Net cash from operating activities', c.operating, F.m2, { kind: 'total' }),
    section('s2', 'Investing and financing'),
    calcRow('cx', 'Capital expenditure', c.capex, F.m2), calcRow('eq', 'Equity funding', c.equity, F.m2, { help: 'Planned funding is not operating revenue and not cash until received and reconciled.' }),
    calcRow('net', 'Net change in cash', c.netChange, F.m2, { kind: 'total' }),
    calcRow('op', 'Opening cash', c.opening, F.m2), calcRow('end', 'Ending cash', c.ending, F.m2, { kind: 'total' }),
    calcRow('min', 'Minimum desired cash', c.minimum, F.m2, { kind: 'sub' }),
    calcRow('sf', 'Funding shortfall vs minimum', c.shortfall, F.m2, { tone: flagTone, help: 'Warning threshold, not an automatic financing solution. The model does not hide funding needs with a plug.' }),
    section('s3', 'Working-capital balances'),
    calcRow('ar', 'Accounts receivable', c.ar, F.m2), calcRow('ap', 'Accounts payable & accrued expenses', c.ap, F.m2), calcRow('dr', 'Deferred revenue', c.deferred, F.m2),
  ];
  const data = m.years.map((y, i) => ({ year: y, 'Ending cash': c.ending[i], 'Minimum cash': c.minimum[i], 'Operating cash flow': c.operating[i] }));
  return (
    <>
      <PageTitle title="Cash flow">How much money actually entered or left the bank. A company can show a profit and still run short of cash.</PageTitle>
      {m.kpis.peakShortfall > 0 && <Callout tone="bad">Ending cash falls below the KES {project.inputs.global.minCash}m minimum. Peak shortfall: KES {fmtM(m.kpis.peakShortfall, 1)}m. Review funding timing, hiring pace or the revenue assumptions.</Callout>}
      <Card title="Ending cash and operating cash flow" className="mb">
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={data} margin={{ top: 6, right: 8, left: -10 }}>
            <CartesianGrid vertical={false} /><XAxis dataKey="year" tickLine={false} axisLine={{ stroke: CHART.grid }} /><YAxis tickLine={false} axisLine={false} tickFormatter={(v) => fmtM(v, 0)} />
            <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(127,155,181,0.08)' }} /><Legend /><ReferenceLine y={0} stroke={CHART.grid} />
            <Bar dataKey="Operating cash flow" fill={CHART.blueDark} radius={[3, 3, 0, 0]} /><Line dataKey="Ending cash" stroke={CHART.blue} strokeWidth={2.5} dot={{ r: 3 }} /><Line dataKey="Minimum cash" stroke={CHART.brick} strokeDasharray="5 4" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>
      <Grid cols={cols(m.years)} rows={rows} labelHeader="Cash flow" labelWidth={380} />
    </>
  );
}

export function BalanceSheet() {
  const { model: m } = useDerived();
  const b = m.balance;
  const rows: GridRow[] = [
    section('a', 'Assets (KES millions)'),
    calcRow('c', 'Cash and cash equivalents', b.cash, F.m2), calcRow('ar', 'Accounts receivable', b.ar, F.m2), calcRow('ppe', 'Property & equipment, net', b.ppe, F.m2),
    calcRow('ta', 'Total assets', b.totalAssets, F.m2, { kind: 'total' }),
    section('l', 'Liabilities'),
    calcRow('ap', 'Accounts payable & accrued expenses', b.ap, F.m2), calcRow('dr', 'Deferred revenue', b.deferred, F.m2), calcRow('tl', 'Total liabilities', b.totalLiabilities, F.m2, { kind: 'total' }),
    section('e', 'Equity'),
    calcRow('pi', 'Paid-in capital', b.paidIn, F.m2), calcRow('re', 'Retained earnings / accumulated deficit', b.retained, F.m2), calcRow('te', 'Total equity', b.totalEquity, F.m2, { kind: 'total' }),
    calcRow('tle', 'Total liabilities & equity', b.totalLE, F.m2, { kind: 'total' }),
    calcRow('chk', 'Balance sheet check: assets less liabilities & equity', b.check.map((v) => (Math.abs(v) < 1e-9 ? 0 : v)), F.m2, { help: 'Must be zero. A zero check proves the schedules balance mathematically, not that assets exist, receivables are collectible or liabilities are complete.', tone: (v) => (Math.abs(v) > 1e-6 ? 'bad' : 'ok') }),
  ];
  return (
    <>
      <PageTitle title="Balance sheet">A snapshot at each year-end: what the company owns, owes and retains. Assets = Liabilities + Equity.</PageTitle>
      <Grid cols={cols(m.years)} rows={rows} labelHeader="Balance sheet" labelWidth={400} />
    </>
  );
}
