import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Area } from 'recharts';
import { useApp, useDerived } from '../../state/store';
import { Badge, Callout, Card, CHART, ChartTip, Kpi, MIX_COLORS, PageTitle, sevLabel } from '../components/ui';
import { fmtM, fmtPct } from '../../engine/format';
import { SCENARIOS } from '../../engine/types';

export function Dashboard() {
  const { model: m, checks, health, scenarioModels, actualsSummary, project } = useDerived();
  const setPage = useApp((s) => s.setPage);
  const y = m.years;
  const last = 4;
  const rows = y.map((yr, i) => ({
    year: yr, Revenue: m.pnl.revenue[i], 'Gross profit': m.grossProfit[i], EBITDA: m.pnl.ebitda[i],
    Exa: m.revenue.exa[i], API: m.revenue.api[i], Institutional: m.revenue.institutional[i], Services: m.revenue.services[i], Other: m.revenue.other[i],
    'Ending cash': m.cash.ending[i], 'Minimum cash': m.cash.minimum[i], Equity: m.cash.equity[i],
  }));
  const apiShare = m.revenue.api[last] / (m.revenue.total[last] || 1);
  const issues = checks.filter((c) => c.severity !== 'pass');
  const closedTotal = actualsSummary.reduce((a, s) => a + s.closedMonths, 0);
  const noFunding = m.cash.ending.map((v, i) => v - project.inputs.equityFunding.slice(0, i + 1).reduce((a, b) => a + b, 0));
  const shortTone = m.kpis.peakShortfall > 0 ? 'bad' : m.kpis.lowestCash < m.cash.minimum[0] * 2 ? 'warn' : 'ok';

  return (
    <>
      <PageTitle title="Dashboard" right={<Badge sev={health.severity}>{sevLabel(health.severity)} · {health.fails} fail · {health.warns} to review</Badge>}>
        Headline view of the {m.scenario} case. Illustrative planning assumptions until each is evidenced in the Register.
      </PageTitle>

      <div className="grid g5 mb">
        <Kpi label={`Revenue ${y[last]}`} value={fmtM(m.pnl.revenue[last], 1)} unit="KESm" note={`CAGR ${fmtPct(m.kpis.revenueCagr, 0)} from ${fmtM(m.pnl.revenue[0], 1)}m in ${y[0]}`} />
        <Kpi label={`Gross margin ${y[last]}`} value={fmtPct(m.grossMargin[last], 1)} note={`${fmtPct(m.grossMargin[0], 1)} in ${y[0]}`} />
        <Kpi label={`EBITDA ${y[last]}`} value={fmtM(m.pnl.ebitda[last], 1)} unit="KESm" note={`EBITDA positive: ${m.kpis.ebitdaPositiveYear}`} tone={m.pnl.ebitda[last] < 0 ? 'bad' : undefined} />
        <Kpi label={`Ending cash ${y[last]}`} value={fmtM(m.cash.ending[last], 1)} unit="KESm" tone={shortTone}
          note={m.kpis.peakShortfall > 0 ? `Peak shortfall vs minimum: ${fmtM(m.kpis.peakShortfall, 1)}m` : `Lowest: ${fmtM(m.kpis.lowestCash, 1)}m in ${m.kpis.lowestCashYear}`} />
        <Kpi label={`Headcount ${y[last]}`} value={String(m.kpis.endingFteFinal)} unit="FTE" note={`${m.operating.fteTotal[0]} FTE in ${y[0]}`} />
      </div>

      <div className="grid g2 mb">
        <Card title="Revenue, gross profit and EBITDA" hint="KES millions. The break-even marker shows the first EBITDA-positive year in this scenario.">
          <ResponsiveContainer width="100%" height={270}>
            <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="year" tickLine={false} axisLine={{ stroke: CHART.grid }} />
              <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => fmtM(v, 0)} />
              <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(127,155,181,0.08)' }} />
              <Legend />
              <ReferenceLine y={0} stroke={CHART.grid} />
              <Bar dataKey="Revenue" fill={CHART.blueDeep} radius={[3, 3, 0, 0]} />
              <Bar dataKey="Gross profit" fill={CHART.blue} radius={[3, 3, 0, 0]} />
              <Line type="monotone" dataKey="EBITDA" stroke={CHART.amber} strokeWidth={2.5} dot={{ r: 3 }} />
              {m.kpis.ebitdaPositiveYear !== 'Not in plan' && <ReferenceLine x={m.kpis.ebitdaPositiveYear} stroke={CHART.sage} strokeDasharray="4 3" label={{ value: 'EBITDA break-even', fill: CHART.sage, fontSize: 11, position: 'insideTopLeft' }} />}
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Cash against the minimum buffer" hint={`Ending cash each year versus the KES ${project.inputs.global.minCash}m minimum. Funding is not cash until received.`}>
          <ResponsiveContainer width="100%" height={270}>
            <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="year" tickLine={false} axisLine={{ stroke: CHART.grid }} />
              <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => fmtM(v, 0)} />
              <Tooltip content={<ChartTip />} />
              <Legend />
              <Area type="monotone" dataKey="Ending cash" stroke={CHART.blue} fill={CHART.blueDark} fillOpacity={0.55} strokeWidth={2.5} />
              <Line type="stepAfter" dataKey="Minimum cash" stroke={CHART.brick} strokeDasharray="5 4" dot={false} strokeWidth={2} />
              <Bar dataKey="Equity" name="Planned equity funding" fill={CHART.sand} barSize={14} radius={[3, 3, 0, 0]} />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <div className="grid g21 mb">
        <Card title="Where revenue comes from" hint="Revenue mix by stream, KES millions.">
          <ResponsiveContainer width="100%" height={250}>
            <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="year" tickLine={false} axisLine={{ stroke: CHART.grid }} />
              <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => fmtM(v, 0)} />
              <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(127,155,181,0.08)' }} />
              <Legend />
              {['Exa', 'API', 'Institutional', 'Services', 'Other'].map((k, i) => <Bar key={k} dataKey={k} stackId="rev" fill={MIX_COLORS[i]} />)}
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
        <Card title="What needs your attention" hint="From the model checks and the register.">
          {issues.length === 0 ? <div className="ok" style={{ color: 'var(--ok)' }}>All checks pass.</div> : (
            <div style={{ display: 'grid', gap: 10 }}>
              {issues.slice(0, 5).map((c) => (
                <div key={c.id} style={{ cursor: 'pointer' }} onClick={() => setPage('checks')}>
                  <Badge sev={c.severity}>{sevLabel(c.severity)}</Badge> <b style={{ fontWeight: 600 }}>{c.label}</b>
                  <div className="muted" style={{ fontSize: 12 }}>{c.detail}</div>
                </div>
              ))}
              {issues.length > 5 && <a onClick={() => setPage('checks')} style={{ cursor: 'pointer' }}>+ {issues.length - 5} more in Checks</a>}
            </div>
          )}
        </Card>
      </div>

      {apiShare > 0.5 && (
        <Callout tone="warn">
          <b>Concentration:</b> API / hosted inference is {fmtPct(apiShare, 0)} of {y[last]} revenue. The handbook's test: can the number of paying accounts, usage, retention, price and serving capacity really support it?
        </Callout>
      )}

      <div className="grid g2">
        <Card title="Scenarios side by side" hint="Same inputs, three cases. Change the scenario using the switch at the top.">
          <table className="plain">
            <thead><tr><th>Scenario</th><th className="r">Revenue {y[last]}</th><th className="r">EBITDA {y[last]}</th><th className="r">Lowest cash</th><th className="r">EBITDA +ve</th></tr></thead>
            <tbody>
              {SCENARIOS.map((s) => {
                const x = scenarioModels[s];
                return (
                  <tr key={s} style={s === m.scenario ? { background: 'var(--blue-wash)' } : undefined}>
                    <td>{s}{s === m.scenario && <span className="badge blue" style={{ marginLeft: 8 }}>selected</span>}</td>
                    <td className="r">{fmtM(x.pnl.revenue[last], 1)}</td>
                    <td className="r">{fmtM(x.pnl.ebitda[last], 1)}</td>
                    <td className="r" style={{ color: x.kpis.lowestCash < x.cash.minimum[0] ? 'var(--bad)' : undefined }}>{fmtM(x.kpis.lowestCash, 1)}</td>
                    <td className="r">{x.kpis.ebitdaPositiveYear}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Card title="Funding dependence and actuals" hint="How much the plan leans on money that has not arrived yet.">
          <table className="plain">
            <thead><tr><th>Year</th><th className="r">Ending cash</th><th className="r">If no equity arrives</th></tr></thead>
            <tbody>
              {y.map((yr, i) => (
                <tr key={yr}><td>{yr}</td><td className="r">{fmtM(m.cash.ending[i], 1)}</td><td className="r" style={{ color: noFunding[i] < 0 ? 'var(--bad)' : undefined }}>{fmtM(noFunding[i], 1)}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="muted mt" style={{ fontSize: 12 }}>
            Actuals closed so far: <b style={{ color: 'var(--text)' }}>{closedTotal}</b> of 60 months. {closedTotal === 0 && <a style={{ cursor: 'pointer' }} onClick={() => setPage('actuals')}>Start entering actuals →</a>}
          </div>
        </Card>
      </div>
    </>
  );
}
