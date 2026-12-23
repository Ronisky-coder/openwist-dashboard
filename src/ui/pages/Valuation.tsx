import { useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart } from 'recharts';
import { useApp, useDerived } from '../../state/store';
import { Badge, Callout, Card, CHART, PageTitle } from '../components/ui';
import { compareWithRounds, computeValuation, makeSnapshot, sensitivity, snapshotGrowth, type Case, type Triple, type ValuationState } from '../../engine/valuation';
import { fmtM, fmtPct, uid } from '../../engine/format';
import { parseNumber } from '../../engine/actuals';

const CASES: Case[] = ['low', 'mid', 'high'];
const m1 = (v: number) => fmtM(v, 1) || '0.0';
const tip = { contentStyle: { background: '#1f2328', border: '1px solid #454c56', borderRadius: 6, fontSize: 12 } } as const;

function Num({ value, onCommit, pct, width = 84, placeholder }: { value: number | null; onCommit: (v: number | null) => void; pct?: boolean; width?: number; placeholder?: string }) {
  const shown = value == null ? '' : String(Number((pct ? value * 100 : value).toPrecision(8)));
  return (
    <input className="in cap-in" style={{ width, textAlign: 'right' }} inputMode="decimal" key={shown} defaultValue={shown} placeholder={placeholder}
      onBlur={(e) => {
        if (e.target.value === shown) return;
        const n = parseNumber(e.target.value);
        if (n === undefined) return;
        onCommit(n == null ? null : pct ? n / 100 : n);
      }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}
function TripleRow({ label, hint, t, pct, onChange }: { label: string; hint?: string; t: Triple; pct?: boolean; onChange: (c: Case, v: number) => void }) {
  return (
    <tr><td>{label}{hint && <span className="faint" style={{ marginLeft: 6, fontSize: 11 }}>{hint}</span>}</td>
      {CASES.map((c) => <td key={c} className="r"><Num value={t[c]} pct={pct} onCommit={(v) => v != null && onChange(c, v)} /></td>)}</tr>
  );
}

export function ValuationPage() {
  const { project, checks } = useDerived();
  const setValuation = useApp((s) => s.setValuation);
  const say = useApp((s) => s.say);
  const val = project.valuation;
  const v = val.inputs;
  const res = useMemo(() => computeValuation(project, v, checks), [project, v, checks]);
  const sens = useMemo(() => sensitivity(project, v, checks), [project, v, checks]);
  const rounds = useMemo(() => compareWithRounds(project.captable, res), [project.captable, res]);
  const growth = useMemo(() => snapshotGrowth(val.snapshots), [val.snapshots]);
  const [label, setLabel] = useState('');

  const upd = (what: string, mut: (s: ValuationState) => void) => { const next = structuredClone(val); mut(next); setValuation(next, what); };
  const setT = (path: 'multiple' | 'dcf.discount' | 'dcf.exitMultiple' | 'dcf.probability' | 'vc.exitMultiple' | 'vc.targetMoic', what: string) => (c: Case, x: number) =>
    upd(`${what} (${c})`, (s) => { const parts = path.split('.'); const o = (parts.length === 1 ? s.inputs[parts[0] as 'multiple'] : (s.inputs as never)[parts[0]][parts[1]]) as Triple; o[c] = x; });

  const sourceField = (key: string, ph: string) => (
    <input className="in cap-in" style={{ width: '100%', marginTop: 8 }} placeholder={ph} key={v.sources[key] ?? ''} defaultValue={v.sources[key] ?? ''}
      onBlur={(e) => { if (e.target.value !== (v.sources[key] ?? '')) upd(`Source: ${key}`, (s) => { s.inputs.sources[key] = e.target.value; }); }} />
  );

  const field = res.methods.map((x) => ({ name: x.label.replace(/ \(.*\)/, ''), base: x.usable ? x.low : 0, range: x.usable ? Math.max(0, x.high - x.low) : 0, mid: x.mid }));
  field.push({ name: 'Blended', base: res.low, range: Math.max(0, res.high - res.low), mid: res.mid });
  const tornado = sens.rows.map((r) => ({ driver: r.driver, down: r.down - sens.base, up: r.up - sens.base, dl: r.downLabel, ul: r.upLabel }));
  const evTone = res.evidence.label === 'High' ? 'pass' : res.evidence.label === 'Medium' ? 'warn' : 'fail';
  const snaps = [...val.snapshots].sort((a, b) => (a.date < b.date ? -1 : 1));

  const save = () => {
    const today = new Date().toISOString().slice(0, 10);
    upd('Saved snapshot', (s) => { s.snapshots.push(makeSnapshot(uid(), today, label.trim() || `Snapshot ${today}`, res, v.investment)); });
    setLabel(''); say('Snapshot saved.');
  };

  return (
    <>
      <PageTitle title="Valuation" right={<Badge sev={evTone}>Evidence quality: {res.evidence.label} · {res.evidence.score}/100</Badge>} />

      {res.warnings.map((w, i) => <Callout key={i} tone="warn">{w}</Callout>)}

      <div className="grid g3 mb">
        <div className="card kpi"><div className="label">Low case</div><div className="value">{m1(res.low)}<small>KESm</small></div><div className="delta">Conservative assumptions</div></div>
        <div className="card kpi ok" style={{ borderTopColor: 'var(--blue-hi)' }}><div className="label">Mid case · indicative pre-money</div><div className="value">{m1(res.mid)}<small>KESm</small></div>
          <div className="delta">{res.metrics.impliedMultipleMid == null ? '' : `${res.metrics.impliedMultipleMid.toFixed(1)}× ${res.metrics.metricUsed === 'runrate' ? 'run-rate' : 'forecast'} revenue · `}raising {m1(v.investment)}m gives the investor {res.metrics.investorOwnershipMid == null ? '—' : fmtPct(res.metrics.investorOwnershipMid, 1)}</div></div>
        <div className="card kpi"><div className="label">High case</div><div className="value">{m1(res.high)}<small>KESm</small></div><div className="delta">Optimistic assumptions</div></div>
      </div>

      <div className="grid g21 mb" style={{ alignItems: 'start' }}>
        <Card title="Range by method" hint="Pre-money, KES millions">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={field} layout="vertical" margin={{ left: 20, right: 20, top: 6 }}>
              <CartesianGrid horizontal={false} /><XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(x) => fmtM(x, 0)} /><YAxis type="category" dataKey="name" width={150} tickLine={false} axisLine={false} />
              <Tooltip {...tip} formatter={(x: number, n: string) => (n === 'base' ? [`from ${fmtM(x, 1)}`, 'Low'] : [`${fmtM(x, 1)} wide`, 'Range'])} cursor={{ fill: 'rgba(127,155,181,0.08)' }} />
              <Bar dataKey="base" stackId="f" fill="transparent" /><Bar dataKey="range" stackId="f" fill={CHART.blueDeep} radius={[4, 4, 4, 4]} />
              <ReferenceLine x={res.mid} stroke={CHART.amber} strokeDasharray="4 3" label={{ value: `mid ${m1(res.mid)}`, fill: CHART.amber, fontSize: 11, position: 'top' }} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Evidence">
          <table className="plain">
            <tbody>{res.evidence.parts.map((p) => (
              <tr key={p.name}><td>{p.name}<div className="faint" style={{ fontSize: 11.5 }}>{p.detail}</div></td><td style={{ width: 90 }}><div className="bar"><i style={{ width: `${p.score * 100}%` }} /></div></td></tr>
            ))}</tbody>
          </table>
        </Card>
      </div>

      <div className="grid g3 mb" style={{ alignItems: 'start' }}>
        {res.methods.map((mt) => (
          <Card key={mt.id} title={mt.label} hint={mt.note}>
            <table className="plain"><thead><tr><th /><th className="r">Low</th><th className="r">Mid</th><th className="r">High</th></tr></thead>
              <tbody><tr><td><b>Pre-money</b></td>{CASES.map((c) => <td key={c} className="r"><b>{m1(mt[c])}</b></td>)}</tr></tbody></table>
            <div className="row mt"><span className="muted" style={{ fontSize: 12 }}>Weight in blend</span><div className="spacer" />
              <Num value={v.weights[mt.id]} width={64} onCommit={(x) => x != null && x >= 0 && upd(`Weight ${mt.id}`, (s) => { s.inputs.weights[mt.id] = x; })} /><span className="muted">%</span>
              <span className="faint" style={{ fontSize: 12 }}>{mt.usable ? `used ${fmtPct(res.weightsUsed[mt.id] ?? 0, 0)}` : 'not usable'}</span></div>
          </Card>
        ))}
      </div>

      <Card title="Assumptions" className="mb">
        <div className="grid g3" style={{ alignItems: 'start' }}>
          <div>
            <h4 className="vh">Revenue multiple</h4>
            <table className="plain"><thead><tr><th /><th className="r">Low</th><th className="r">Mid</th><th className="r">High</th></tr></thead><tbody>
              <TripleRow label="EV ÷ revenue" hint="×" t={v.multiple} onChange={setT('multiple', 'Revenue multiple')} /></tbody></table>
            <label className="field" style={{ marginTop: 10 }}><span className="st-label">Applied to</span>
              <select className="sel" value={v.metric} onChange={(e) => upd('Revenue metric', (s) => { s.inputs.metric = e.target.value as 'forward' | 'runrate'; })}>
                <option value="forward">Forecast revenue, first year</option><option value="runrate">Run rate (latest closed month × 12)</option></select></label>
            {sourceField('multiple', 'Source: comparables, deals, date')}
          </div>
          <div>
            <h4 className="vh">Discounted cash flow</h4>
            <table className="plain"><thead><tr><th /><th className="r">Low</th><th className="r">Mid</th><th className="r">High</th></tr></thead><tbody>
              <TripleRow label="Discount rate" hint="%" pct t={v.dcf.discount} onChange={setT('dcf.discount', 'Discount rate')} />
              <TripleRow label="Exit EV ÷ revenue" hint="×" t={v.dcf.exitMultiple} onChange={setT('dcf.exitMultiple', 'DCF exit multiple')} />
              <TripleRow label="Chance of reaching plan" hint="%" pct t={v.dcf.probability} onChange={setT('dcf.probability', 'Probability')} /></tbody></table>
            {sourceField('dcf', 'Source: why these rates')}
          </div>
          <div>
            <h4 className="vh">Venture capital method</h4>
            <table className="plain"><thead><tr><th /><th className="r">Low</th><th className="r">Mid</th><th className="r">High</th></tr></thead><tbody>
              <TripleRow label="Exit EV ÷ revenue" hint="×" t={v.vc.exitMultiple} onChange={setT('vc.exitMultiple', 'VC exit multiple')} />
              <TripleRow label="Investor return target" hint="× money" t={v.vc.targetMoic} onChange={setT('vc.targetMoic', 'Target return')} /></tbody></table>
            <div className="row mt"><span className="muted" style={{ fontSize: 12.5 }}>Share kept after future rounds</span><div className="spacer" />
              <Num value={v.vc.retention} pct width={70} placeholder="auto" onCommit={(x) => upd('VC retention', (s) => { s.inputs.vc.retention = x == null ? null : Math.min(1, Math.max(0.05, x)); })} /><span className="muted">%</span></div>
            <div className="faint" style={{ fontSize: 11.5 }}>Blank: from planned rounds, else 70%</div>
            {sourceField('vc', 'Source: return targets')}
          </div>
        </div>
        <div className="row wrap mt" style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 12 }}>
          <label className="field"><span className="st-label">Planned raise (KESm)</span><Num value={v.investment} width={110} onCommit={(x) => x != null && x >= 0 && upd('Planned raise', (s) => { s.inputs.investment = x; })} /></label>
          <label className="field"><span className="st-label">Net debt (KESm)</span><Num value={v.netDebt} width={110} onCommit={(x) => x != null && upd('Net debt', (s) => { s.inputs.netDebt = x; })} /></label>
          
        </div>
      </Card>

      <div className="grid g2 mb" style={{ alignItems: 'start' }}>
        <Card title="What moves the value" hint={`Effect on the blended mid (${m1(sens.base)}m)`}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={tornado} layout="vertical" stackOffset="sign" margin={{ left: 10, right: 16, top: 6 }}>
              <CartesianGrid horizontal={false} /><XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(x) => fmtM(x, 0)} /><YAxis type="category" dataKey="driver" width={170} tickLine={false} axisLine={false} />
              <Tooltip {...tip} formatter={(x: number, n: string) => [`${x >= 0 ? '+' : ''}${fmtM(x, 1)}`, n === 'down' ? 'Downside case' : 'Upside case']} cursor={{ fill: 'rgba(127,155,181,0.08)' }} /><ReferenceLine x={0} stroke={CHART.grid} />
              <Bar dataKey="down" stackId="t" fill={CHART.brick} /><Bar dataKey="up" stackId="t" fill={CHART.blue} />
            </BarChart>
          </ResponsiveContainer>
          
        </Card>
        <Card title="Against recorded rounds">
          {rounds.length === 0 ? <div className="muted">No priced rounds recorded.</div> : (
            <table className="plain"><thead><tr><th>Round</th><th>Status</th><th className="r">Pre-money</th><th className="r">Model mid</th><th className="r">Model ÷ round</th><th className="r">Round ÷ revenue</th></tr></thead>
              <tbody>{rounds.map((x) => <tr key={x.round}><td>{x.round}<div className="faint" style={{ fontSize: 11.5 }}>{x.date}</div></td><td>{x.status}</td><td className="r">{m1(x.actual)}</td><td className="r">{m1(x.modelMid)}</td>
                <td className="r">{x.ratio == null ? '—' : `${(x.ratio * 100).toFixed(0)}%`}</td><td className="r">{x.impliedMultiple == null ? '—' : `${x.impliedMultiple.toFixed(1)}×`}</td></tr>)}</tbody></table>
          )}
        </Card>
      </div>

      <Card title="Over time">
        <div className="row wrap" style={{ marginBottom: 12 }}>
          <input className="in" style={{ width: 280 }} placeholder="Label, e.g. After March close" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="btn primary" onClick={save}>Save snapshot</button>
        </div>
        {snaps.length === 0 ? <div className="muted">No snapshots yet.</div> : (
          <div className="grid g21" style={{ alignItems: 'start' }}>
            <ResponsiveContainer width="100%" height={230}>
              <ComposedChart data={snaps.map((s) => ({ date: s.date, Low: s.low, Mid: s.mid, High: s.high }))} margin={{ left: -6, right: 8, top: 6 }}>
                <CartesianGrid vertical={false} /><XAxis dataKey="date" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} tickFormatter={(x) => fmtM(x, 0)} /><Tooltip {...tip} formatter={(x: number) => fmtM(x, 1)} /><Legend />
                <Line dataKey="High" stroke={CHART.steel} strokeDasharray="5 4" dot={false} /><Line dataKey="Mid" stroke={CHART.blue} strokeWidth={3} dot={{ r: 4 }} /><Line dataKey="Low" stroke={CHART.steel} strokeDasharray="5 4" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
            <table className="plain"><thead><tr><th>Date</th><th className="r">Mid</th><th className="r">Change</th><th className="r">Evidence</th><th /></tr></thead>
              <tbody>{snaps.map((s) => { const g = growth.find((x) => x.id === s.id)?.change; return (
                <tr key={s.id}><td>{s.date}<div className="faint" style={{ fontSize: 11.5 }}>{s.label}</div></td><td className="r">{m1(s.mid)}</td>
                  <td className="r" style={{ color: g == null ? undefined : g < 0 ? 'var(--bad)' : 'var(--ok)' }}>{g == null ? '—' : `${g > 0 ? '+' : ''}${(g * 100).toFixed(1)}%`}</td><td className="r">{s.evidence}</td>
                  <td className="r"><button className="mini" onClick={() => upd('Deleted snapshot', (x) => { x.snapshots = x.snapshots.filter((y) => y.id !== s.id); })}>✕</button></td></tr>); })}</tbody></table>
          </div>
        )}
      </Card>

    </>
  );
}
