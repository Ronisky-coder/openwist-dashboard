import { useMemo } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp, useDerived } from '../../state/store';
import { Badge, Callout, Card, CHART, ChartTip, Kpi, MIX_COLORS, PageTitle } from '../components/ui';
import { Grid, type GridRow } from '../components/Grid';
import { avgRecentGrowth, annualKpis, cmgr, growthVsPlan, monthlyKpis } from '../../engine/kpis';
import { fmtInt, fmtM, fmtPct } from '../../engine/format';
import { monthLabel } from '../../advisor/context';

const pct = (v: number | null | undefined, dp = 1) => (v == null ? '—' : fmtPct(v, dp));
const tone = (v: number | null) => (v != null && v < 0 ? ('neg' as const) : undefined);
const TIP = ({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color?: string }[]; label?: string }) =>
  !active || !payload?.length ? null : (
    <div className="tt"><b>{label}</b>{payload.map((p) => <div key={p.name}><span style={{ color: p.color }}>●</span> {p.name}: {typeof p.value === 'number' && Math.abs(p.value) < 5 && !/revenue|customers|subscribers/i.test(p.name) ? fmtPct(p.value, 1) : fmtM(p.value, 2)}</div>)}</div>
  );

export function Growth() {
  const { project, model: m } = useDerived();
  const setPage = useApp((s) => s.setPage);
  const k = useMemo(() => monthlyKpis(project.actuals), [project.actuals]);
  const ann = useMemo(() => annualKpis(m), [m]);
  const last = k[k.length - 1];
  const c = cmgr(k); const g3 = avgRecentGrowth(k, 3);
  const vs = growthVsPlan(k, m, project.inputs.startYear);
  const hasActuals = k.length > 0;

  const cap = (v: number | null) => (v == null ? undefined : Math.max(-2, Math.min(2, v))); // chart only; the table shows true values
  const monthData = k.map((x) => ({ month: monthLabel(x.month), Revenue: x.revenue, 'Growth MoM': x.momGrowth ?? undefined, 'Gross margin': cap(x.grossMargin), 'EBITDA margin': cap(x.ebitdaMargin),
    Exa: x.mix?.exa, API: x.mix?.api, Institutional: x.mix?.institutional, Services: x.mix?.services, Other: x.mix?.other, 'Paid subscribers': x.exaSubs ?? undefined, 'API customers': x.apiCustomers ?? undefined }));
  const annData = ann.years.map((a) => ({ year: a.year, 'Growth YoY': a.yoyGrowth ?? undefined, 'Gross margin': a.grossMargin, 'EBITDA margin': a.ebitdaMargin, 'Opex % revenue': a.opexPct, Exa: a.mix.exa, API: a.mix.api, Institutional: a.mix.institutional, Services: a.mix.services, Other: a.mix.other }));

  const annualRows: GridRow[] = [
    { id: 'rev', label: 'Revenue', unit: 'KESm', cells: ann.years.map((a) => ({ text: fmtM(a.revenue, 1), type: 'number' as const })) },
    { id: 'yoy', label: 'Revenue growth, year on year', kind: 'total', cells: ann.years.map((a) => ({ text: pct(a.yoyGrowth), type: 'number' as const, tone: tone(a.yoyGrowth) })) },
    { id: 'mg', label: 'Implied monthly growth', kind: 'sub', help: 'The steady monthly rate that would turn last year\'s revenue into this year\'s.', cells: ann.years.map((a) => ({ text: pct(a.impliedMonthlyGrowth), type: 'number' as const })) },
    { id: 'gm', label: 'Gross margin', cells: ann.years.map((a) => ({ text: pct(a.grossMargin), type: 'number' as const, tone: tone(a.grossMargin) })) },
    { id: 'em', label: 'EBITDA margin', cells: ann.years.map((a) => ({ text: pct(a.ebitdaMargin), type: 'number' as const, tone: tone(a.ebitdaMargin) })) },
    { id: 'ox', label: 'Payroll + non-payroll as % of revenue', cells: ann.years.map((a) => ({ text: pct(a.opexPct, 0), type: 'number' as const })) },
    { id: 'mix', label: 'Share of revenue', kind: 'section', cells: [] },
    ...([['Exa subscriptions', 'exa'], ['API / hosted inference', 'api'], ['Institutional / deployment', 'institutional'], ['Implementation / services', 'services'], ['Datasets, tooling, other', 'other']] as const)
      .map(([label, key]): GridRow => ({ id: 'm' + key, label, kind: 'sub', cells: ann.years.map((a) => ({ text: pct(a.mix[key], 0), type: 'number' as const })) })),
  ];
  const monthRows: GridRow[] = k.map((x) => ({
    id: x.month, label: monthLabel(x.month),
    cells: [
      { text: fmtM(x.revenue, 2), type: 'number' as const }, { text: pct(x.momGrowth), type: 'number' as const, tone: tone(x.momGrowth) }, { text: pct(x.grossMargin), type: 'number' as const },
      { text: pct(x.ebitdaMargin), type: 'number' as const, tone: tone(x.ebitdaMargin) }, { text: pct(x.opexPct, 0), type: 'number' as const },
      { text: x.exaSubs == null ? '—' : fmtInt(x.exaSubs), type: 'number' as const }, { text: pct(x.subsGrowth), type: 'number' as const },
      { text: x.apiCustomers == null ? '—' : fmtInt(x.apiCustomers), type: 'number' as const }, { text: pct(x.apiGrowth), type: 'number' as const },
      { text: x.arpuExa == null ? '—' : fmtInt(x.arpuExa), type: 'number' as const }, { text: x.apiPerCustomer == null ? '—' : fmtInt(x.apiPerCustomer), type: 'number' as const },
      { text: x.netBurn == null ? '—' : fmtM(x.netBurn, 2), type: 'number' as const, tone: x.netBurn != null && x.netBurn < 0 ? 'neg' as const : undefined },
    ],
  }));
  const trackTone = vs.status === 'ahead' || vs.status === 'on plan' ? 'ok' : vs.status === 'behind' ? 'bad' : undefined;
  const axis = { tickLine: false, axisLine: false } as const;

  return (
    <>
      <PageTitle title="Growth & KPIs" />
      {!hasActuals && <Callout>No closed months yet. <a style={{ cursor: 'pointer' }} onClick={() => setPage('actuals')}>Enter actuals →</a></Callout>}

      {hasActuals && (
        <div className="grid g5 mb">
          <Kpi label={`Revenue growth ${monthLabel(last.month)}`} value={pct(last.momGrowth)} note="Month on month" tone={last.momGrowth != null && last.momGrowth < 0 ? 'bad' : undefined} />
          <Kpi label="Average, last 3 months" value={pct(g3)} note={c ? `Compound monthly rate ${pct(c.rate)} over ${c.months} months` : 'Needs two closed months'} />
          <Kpi label="Gross margin" value={pct(last.grossMargin)} note={`Plan ${m.years[Math.max(0, Number(last.month.slice(0, 4)) - project.inputs.startYear)]}: ${pct(ann.years[Math.max(0, Number(last.month.slice(0, 4)) - project.inputs.startYear)]?.grossMargin)}`} />
          <Kpi label="EBITDA margin" value={pct(last.ebitdaMargin)} note={`Opex is ${pct(last.opexPct, 0)} of revenue`} tone={last.ebitdaMargin != null && last.ebitdaMargin < 0 ? 'warn' : 'ok'} />
          <Kpi label="Growth vs plan" value={vs.status === 'n/a' ? 'n/a' : vs.status[0].toUpperCase() + vs.status.slice(1)} tone={trackTone} note={vs.plan != null ? `${pct(vs.actual)} actual vs ${pct(vs.plan)} planned a month` : vs.note} />
        </div>
      )}

      {hasActuals && (
        <>
          <div className="grid g2 mb">
            <Card title="Revenue and month-on-month growth" hint="KES millions; growth month on month">
              <ResponsiveContainer width="100%" height={250}>
                <ComposedChart data={monthData} margin={{ top: 8, right: 4, left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="month" {...axis} /><YAxis yAxisId="l" {...axis} tickFormatter={(v) => fmtM(v, 1)} /><YAxis yAxisId="r" orientation="right" {...axis} tickFormatter={(v) => fmtPct(v, 0)} />
                  <Tooltip content={<TIP />} cursor={{ fill: 'rgba(127,155,181,0.08)' }} /><Legend /><ReferenceLine yAxisId="r" y={0} stroke={CHART.grid} />
                  <Bar yAxisId="l" dataKey="Revenue" fill={CHART.blueDeep} radius={[3, 3, 0, 0]} /><Line yAxisId="r" dataKey="Growth MoM" stroke={CHART.amber} strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
            <Card title="Margins" hint="Axis capped at ±200%">
              <ResponsiveContainer width="100%" height={250}>
                <ComposedChart data={monthData} margin={{ top: 8, right: 4, left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="month" {...axis} /><YAxis {...axis} domain={[-2, 2]} allowDataOverflow tickFormatter={(v) => fmtPct(v, 0)} /><Tooltip content={<TIP />} /><Legend /><ReferenceLine y={0} stroke={CHART.grid} />
                  <Line dataKey="Gross margin" stroke={CHART.blue} strokeWidth={2.5} dot={{ r: 2 }} /><Line dataKey="EBITDA margin" stroke={CHART.amber} strokeWidth={2.5} dot={{ r: 2 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
          </div>
          <div className="grid g2 mb">
            <Card title="Revenue mix by month" >
              <ResponsiveContainer width="100%" height={230}>
                <ComposedChart data={monthData} margin={{ top: 8, right: 4, left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="month" {...axis} /><YAxis {...axis} domain={[0, 1]} tickFormatter={(v) => fmtPct(v, 0)} /><Tooltip content={<TIP />} cursor={{ fill: 'rgba(127,155,181,0.08)' }} /><Legend />
                  {['Exa', 'API', 'Institutional', 'Services', 'Other'].map((key, i) => <Bar key={key} dataKey={key} stackId="m" fill={MIX_COLORS[i]} />)}
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
            <Card title="Customers" >
              <ResponsiveContainer width="100%" height={230}>
                <ComposedChart data={monthData} margin={{ top: 8, right: 4, left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="month" {...axis} /><YAxis yAxisId="l" {...axis} /><YAxis yAxisId="r" orientation="right" {...axis} /><Tooltip content={<TIP />} /><Legend />
                  <Line yAxisId="l" dataKey="Paid subscribers" stroke={CHART.blue} strokeWidth={2.5} dot={{ r: 2 }} connectNulls /><Line yAxisId="r" dataKey="API customers" stroke={CHART.sand} strokeWidth={2.5} dot={{ r: 2 }} connectNulls />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
          </div>
          <h3 style={{ margin: '4px 0 10px', fontSize: 14 }}>Monthly detail</h3>
          <div className="mb">
            <Grid labelHeader="Closed month" labelWidth={140} rows={monthRows} cols={[
              { header: 'Revenue', sub: 'KESm' }, { header: 'Growth', sub: 'MoM' }, { header: 'Gross margin' }, { header: 'EBITDA margin' }, { header: 'Opex % rev' },
              { header: 'Subscribers' }, { header: 'Growth', sub: 'MoM' }, { header: 'API customers' }, { header: 'Growth', sub: 'MoM' }, { header: 'Exa / sub', sub: 'KES / month' }, { header: 'API / customer', sub: 'KES / month' }, { header: 'Net burn', sub: 'KESm, before funding' },
            ]} />
          </div>
        </>
      )}

      <div className="row" style={{ margin: '8px 0 10px' }}><h3 style={{ fontSize: 14, margin: 0 }}>Forecast growth and ratios</h3><Badge sev="blue">{m.scenario} case</Badge><span className="muted" style={{ fontSize: 12 }}>Compound annual growth of revenue {pct(ann.cagr)}</span></div>
      <div className="grid g21 mb" style={{ alignItems: 'start' }}>
        <Grid labelHeader="Forecast" labelWidth={300} cols={m.years.map((y) => ({ header: y }))} rows={annualRows} />
        <Card title="Growth year on year" >
          <ResponsiveContainer width="100%" height={250}>
            <ComposedChart data={annData} margin={{ top: 8, right: 4, left: -10 }}>
              <CartesianGrid vertical={false} /><XAxis dataKey="year" {...axis} /><YAxis {...axis} tickFormatter={(v) => fmtPct(v, 0)} /><Tooltip content={<TIP />} cursor={{ fill: 'rgba(127,155,181,0.08)' }} />
              <Bar dataKey="Growth YoY" fill={CHART.blueDeep} radius={[3, 3, 0, 0]} />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </>
  );
}
