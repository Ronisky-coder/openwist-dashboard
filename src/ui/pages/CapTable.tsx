import { useMemo, useState, type ReactNode } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp, useDerived } from '../../state/store';
import { Badge, Callout, Card, PageTitle } from '../components/ui';
import { computeCapTable, fundingByYear, modelRound, ROUND_STATUSES, STATUS_SETS, type CapTable, type Holder, type HolderType, type Round, type RoundKind, type RoundStatus } from '../../engine/captable';
import { fmtInt, fmtM, fmtPct, uid } from '../../engine/format';
import { parseNumber } from '../../engine/actuals';
import { computeValuation } from '../../engine/valuation';

const COLORS = ['#7f9bb5', '#5b7c99', '#3f5a73', '#b8a98a', '#7fa38a', '#c9a55c', '#a9b4c0', '#c0706a', '#6f7882'];
const HOLDER_TYPES: HolderType[] = ['Founder', 'Investor', 'ESOP', 'Other'];
const KIND_LABEL: Record<RoundKind, string> = { founding: 'Founding shares', priced: 'Priced round', esop: 'Option pool' };
type SetKey = 'received' | 'committed' | 'all';
const SET_LABEL: Record<SetKey, string> = { received: 'Issued today', committed: 'Signed or received', all: 'If planned rounds complete' };

/** Text or number input that commits on blur or Enter. */
function Field({ value, onCommit, kind = 'text', width, placeholder, align }: { value: string | number; onCommit: (v: string) => void; kind?: 'text' | 'number' | 'date'; width?: number | string; placeholder?: string; align?: 'right' }) {
  return (
    <input className="in cap-in" style={{ width, textAlign: align }} type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'number' ? 'decimal' : undefined} key={String(value)} defaultValue={value} placeholder={placeholder}
      onBlur={(e) => { if (e.target.value !== String(value)) onCommit(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}
const Sel = <T extends string>({ value, options, onChange, width }: { value: T; options: readonly T[]; onChange: (v: T) => void; width?: number }) => (
  <select className="sel cap-in" style={{ width }} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
);
const Label = ({ children }: { children: ReactNode }) => <span className="st-label" style={{ marginTop: 0 }}>{children}</span>;

export function CapTablePage() {
  const { project, model: m } = useDerived();
  const setCapTable = useApp((s) => s.setCapTable);
  const say = useApp((s) => s.say);
  const ct = project.captable;
  const startYear = project.inputs.startYear;
  const [setKey, setSetKey] = useState<SetKey>('all');
  const include = STATUS_SETS[setKey];
  const update = (label: string, mut: (c: CapTable) => void) => { const next = structuredClone(ct); mut(next); setCapTable(next, label); };

  const all = useMemo(() => computeCapTable(ct, STATUS_SETS.all), [ct]);
  const view = useMemo(() => computeCapTable(ct, include), [ct, include]);
  const today = useMemo(() => computeCapTable(ct, STATUS_SETS.received), [ct]);
  const empty = ct.holders.length === 0 && ct.rounds.length === 0;
  const colorOf = (id: string) => COLORS[Math.max(0, ct.holders.findIndex((h) => h.id === id)) % COLORS.length];

  const startFounding = () => {
    const f: Holder = { id: uid(), name: 'Founder 1', type: 'Founder' }; const pool: Holder = { id: uid(), name: 'Option pool', type: 'ESOP' };
    update('Started cap table', (c) => { c.holders.push(f, pool); c.rounds.push({ id: uid(), name: 'Founding', date: `${startYear - 1}-01-01`, kind: 'founding', status: 'Received', preMoney: 0, allocations: [{ holderId: f.id, amount: 9_000_000 }, { holderId: pool.id, amount: 1_000_000 }] }); });
    say('Placeholder shares added. Edit to match your register.', 'warn');
  };
  const addRound = () => update('Added round', (c) => c.rounds.push({ id: uid(), name: `Round ${c.rounds.length}`, date: `${startYear}-06-30`, kind: 'priced', status: 'Planned', preMoney: 0, allocations: [] }));
  const patchRound = (id: string, label: string, f: (r: Round) => void) => update(`${ct.rounds.find((r) => r.id === id)?.name}: ${label}`, (c) => { const r = c.rounds.find((x) => x.id === id); if (r) f(r); });
  const num = (t: string) => { const n = parseNumber(t); return n == null || n === undefined ? 0 : n; };

  const byRound = (id: string) => all.rounds.find((r) => r.id === id);
  const chartData = all.rounds.map((r) => ({ round: r.name, ...Object.fromEntries(ct.holders.map((h) => [h.name, r.postShares ? (r.held[h.id] ?? 0) / r.postShares : 0])) }));

  // Funding reconciliation
  const modelled = m.cash.equity; const committed = fundingByYear(ct, STATUS_SETS.committed, startYear); const planned = fundingByYear(ct, STATUS_SETS.all, startYear);

  // Round calculator
  const [calc, setCalc] = useState({ invest: '125', pre: '500', pool: '0' });
  const valMid = useMemo(() => computeValuation(project, project.valuation.inputs).mid, [project]);
  const calcRes = useMemo(() => modelRound(ct, include, num(calc.invest), num(calc.pre), Math.min(0.5, Math.max(0, num(calc.pool) / 100))), [ct, include, calc]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageTitle title="Cap table" />

      {empty ? (
        <Card>
          <div className="row"><span className="muted">No shareholders recorded. The forecast assumes KES {fmtM(m.kpis.cumulativeEquity, 0)}m of equity.</span><div className="spacer" /><button className="btn primary" onClick={startFounding}>Start cap table</button></div>
        </Card>
      ) : (
        <>
          <div className="row wrap mb">
            <div className="seg">{(Object.keys(SET_LABEL) as SetKey[]).map((k) => <button key={k} className={k === setKey ? 'on' : ''} onClick={() => setSetKey(k)}>{SET_LABEL[k]}</button>)}</div>
            <span className="muted" style={{ fontSize: 12.5 }}>{fmtInt(view.totalShares)} shares in issue under this view</span>
          </div>

          {(all.errors.length > 0) && <Callout tone="warn">{all.errors.map((e, i) => <div key={i}>{e}</div>)}</Callout>}

          <div className="grid g21 mb" style={{ alignItems: 'start' }}>
            <Card title="Ownership" hint={SET_LABEL[setKey]}>
              {view.stakes.length === 0 ? <div className="muted">No shares in issue under this view.</div> : (
                <>
                  <div className="ownbar">{view.stakes.map((s) => <i key={s.holder.id} style={{ width: `${s.pct * 100}%`, background: colorOf(s.holder.id) }} title={`${s.holder.name} ${fmtPct(s.pct, 2)}`} />)}</div>
                  <table className="plain mt">
                    <thead><tr><th>Holder</th><th>Type</th><th className="r">Shares</th><th className="r">Ownership</th><th className="r">Today</th><th className="r">Change</th></tr></thead>
                    <tbody>
                      {view.stakes.map((s) => {
                        const t = today.stakes.find((x) => x.holder.id === s.holder.id)?.pct ?? 0; const d = s.pct - t;
                        return (
                          <tr key={s.holder.id}><td><span className="swatch" style={{ background: colorOf(s.holder.id) }} />{s.holder.name}</td><td className="muted">{s.holder.type}</td><td className="r">{fmtInt(s.shares)}</td><td className="r"><b>{fmtPct(s.pct, 2)}</b></td>
                            <td className="r muted">{fmtPct(t, 2)}</td><td className="r" style={{ color: d < -1e-9 ? 'var(--bad)' : d > 1e-9 ? 'var(--ok)' : undefined }}>{Math.abs(d) < 1e-9 ? '—' : `${d > 0 ? '+' : ''}${(d * 100).toFixed(2)} pts`}</td></tr>
                        );
                      })}
                      <tr className="totalrow"><td><b>Total</b></td><td /><td className="r"><b>{fmtInt(view.totalShares)}</b></td><td className="r"><b>100.00%</b></td><td /><td /></tr>
                    </tbody>
                  </table>
                </>
              )}
            </Card>
            <Card title="Ownership after each round" >
              <ResponsiveContainer width="100%" height={250}>
                <ComposedChart data={chartData} margin={{ top: 6, right: 4, left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="round" tickLine={false} axisLine={false} /><YAxis domain={[0, 1]} tickLine={false} axisLine={false} tickFormatter={(v) => fmtPct(v, 0)} />
                  <Tooltip formatter={(v: number) => fmtPct(v, 1)} contentStyle={{ background: '#1f2328', border: '1px solid #454c56', borderRadius: 6 }} cursor={{ fill: 'rgba(127,155,181,0.08)' }} /><Legend />
                  {ct.holders.map((h) => <Bar key={h.id} dataKey={h.name} stackId="o" fill={colorOf(h.id)} />)}
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
          </div>

          <div className="row mb"><h3 style={{ fontSize: 14, margin: 0 }}>Rounds</h3><div className="spacer" /><button className="btn" onClick={addRound}>Add round</button></div>
          <div className="roundlist mb">
            {ct.rounds.map((r) => {
              const res = byRound(r.id);
              return (
                <div className="roundcard" key={r.id}>
                  <div className="round-top">
                    <label><Label>Round</Label><Field value={r.name} width={150} onCommit={(v) => patchRound(r.id, 'name', (x) => { x.name = v.trim() || x.name; })} /></label>
                    <label><Label>Date</Label><Field value={r.date} kind="date" width={150} onCommit={(v) => patchRound(r.id, 'date', (x) => { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) x.date = v; })} /></label>
                    <label><Label>Type</Label><Sel value={KIND_LABEL[r.kind] as never} options={Object.values(KIND_LABEL) as never} width={150} onChange={(v) => patchRound(r.id, 'type', (x) => { x.kind = (Object.keys(KIND_LABEL) as RoundKind[]).find((k) => KIND_LABEL[k] === (v as unknown as string))!; })} /></label>
                    <label><Label>Status</Label><Sel value={r.status} options={ROUND_STATUSES} width={130} onChange={(v) => patchRound(r.id, 'status', (x) => { x.status = v as RoundStatus; })} /></label>
                    {r.kind === 'priced' && <label><Label>Pre-money (KESm)</Label><Field value={r.preMoney || ''} kind="number" width={120} align="right" placeholder="0" onCommit={(v) => patchRound(r.id, 'pre-money', (x) => { x.preMoney = Math.max(0, num(v)); })} /></label>}
                    <div className="spacer" />
                    <button className="mini" title="Delete round" onClick={() => update(`Deleted round ${r.name}`, (c) => { c.rounds = c.rounds.filter((x) => x.id !== r.id); })}>Delete</button>
                  </div>
                  <table className="plain alloc">
                    <thead><tr><th>Holder</th><th className="r">{r.kind === 'priced' ? 'Investment (KESm)' : 'Shares'}</th><th className="r">{r.kind === 'priced' ? 'New shares' : ''}</th><th /></tr></thead>
                    <tbody>
                      {r.allocations.map((a, ai) => (
                        <tr key={ai}>
                          <td><select className="sel cap-in" value={a.holderId} onChange={(e) => patchRound(r.id, 'holder', (x) => { x.allocations[ai].holderId = e.target.value; })}>{ct.holders.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}{!ct.holders.some((h) => h.id === a.holderId) && <option value={a.holderId}>(removed)</option>}</select></td>
                          <td className="r"><Field value={a.amount || ''} kind="number" width={150} align="right" placeholder="0" onCommit={(v) => patchRound(r.id, 'amount', (x) => { x.allocations[ai].amount = Math.max(0, num(v)); })} /></td>
                          <td className="r muted">{r.kind === 'priced' && res?.issued[a.holderId] != null ? fmtInt(res.issued[a.holderId]) : ''}</td>
                          <td className="r"><button className="mini" onClick={() => patchRound(r.id, 'removed allocation', (x) => { x.allocations.splice(ai, 1); })}>✕</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="round-foot">
                    <button className="link" disabled={ct.holders.length === 0} onClick={() => patchRound(r.id, 'added allocation', (x) => { x.allocations.push({ holderId: ct.holders[0].id, amount: 0 }); })}>+ Add holder</button>
                    <div className="spacer" />
                    {res?.error ? <span className="bad" style={{ color: 'var(--bad)' }}>{res.error}</span> : res && (
                      r.kind === 'priced'
                        ? <span className="muted">Price <b>KES {fmtM(res.price ?? 0, 2)}</b> per share · {fmtInt(res.newShares)} new shares · post-money <b>KES {fmtM(res.postMoney, 1)}m</b> · dilution <b>{fmtPct(res.dilution, 2)}</b></span>
                        : <span className="muted">{fmtInt(res.newShares)} shares issued · {fmtPct(res.dilution, 2)} of the company after this</span>
                    )}
                    <Badge sev={r.status === 'Received' ? 'pass' : r.status === 'Signed' ? 'blue' : 'warn'}>{r.status}</Badge>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid g2 mb" style={{ alignItems: 'start' }}>
            <Card title="Shareholders" right={<div className="row"><button className="btn" onClick={() => update('Added shareholder', (c) => c.holders.push({ id: uid(), name: `Shareholder ${c.holders.length + 1}`, type: 'Investor' }))}>Add</button></div>}>
              <table className="plain">
                <thead><tr><th>Name</th><th>Type</th><th /></tr></thead>
                <tbody>
                  {ct.holders.map((h) => {
                    const used = ct.rounds.some((r) => r.allocations.some((a) => a.holderId === h.id));
                    return (
                      <tr key={h.id}>
                        <td><Field value={h.name} onCommit={(v) => update(`Renamed ${h.name}`, (c) => { const x = c.holders.find((y) => y.id === h.id); if (x && v.trim()) x.name = v.trim(); })} /></td>
                        <td><Sel value={h.type} options={HOLDER_TYPES} width={120} onChange={(v) => update(`${h.name}: type`, (c) => { const x = c.holders.find((y) => y.id === h.id); if (x) x.type = v; })} /></td>
                        <td className="r"><button className="mini" disabled={used} title={used ? 'Remove their allocations first' : 'Remove'} onClick={() => update(`Removed ${h.name}`, (c) => { c.holders = c.holders.filter((y) => y.id !== h.id); })}>✕</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <label className="check mt"><input type="checkbox" checked={ct.shareNamesWithExa} onChange={(e) => update('Exa name sharing', (c) => { c.shareNamesWithExa = e.target.checked; })} /> Let Exa see shareholder names <span className="faint">(off: holders appear as "Founder A", "Investor B")</span></label>
            </Card>

            <Card title="Funding: forecast vs rounds" hint="KES millions">
              <table className="plain">
                <thead><tr><th>Year</th><th className="r">Forecast</th><th className="r">Signed / received</th><th className="r">Incl. planned</th><th>Status</th></tr></thead>
                <tbody>
                  {m.years.map((y, i) => {
                    const need = modelled[i];
                    const sev = need <= 0 ? null : committed[i] + 1e-9 >= need ? 'pass' : planned[i] + 1e-9 >= need ? 'warn' : 'fail';
                    return (
                      <tr key={y}><td>{y}</td><td className="r">{fmtM(need, 1)}</td><td className="r">{fmtM(committed[i], 1)}</td><td className="r">{fmtM(planned[i], 1)}</td>
                        <td>{sev === null ? <span className="faint">none planned</span> : <Badge sev={sev}>{sev === 'pass' ? 'Backed' : sev === 'warn' ? 'Planned only' : 'Not recorded'}</Badge>}</td></tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </div>

          <Card title="Model a round">
            <div className="row wrap" style={{ alignItems: 'flex-end' }}>
              <label><Label>Investment (KESm)</Label><input className="in cap-in" style={{ width: 130 }} value={calc.invest} onChange={(e) => setCalc({ ...calc, invest: e.target.value })} /></label>
              <label><Label>Pre-money (KESm)</Label><input className="in cap-in" style={{ width: 130 }} value={calc.pre} onChange={(e) => setCalc({ ...calc, pre: e.target.value })} /></label>
              <label><Label>Option pool top-up (% post)</Label><input className="in cap-in" style={{ width: 130 }} value={calc.pool} onChange={(e) => setCalc({ ...calc, pool: e.target.value })} /></label>
              {valMid > 0 && <button className="btn" onClick={() => setCalc({ ...calc, pre: String(Math.round(valMid)) })} title="Use the mid case from the Valuation page">Use valuation mid ({fmtM(valMid, 0)})</button>}
            </div>
            {'error' in calcRes ? <div className="muted mt">{calcRes.error}</div> : (
              <>
                <div className="grid g5 mt">
                  <div className="calc"><span>Price per share</span><b>KES {fmtM(calcRes.price, 2)}</b></div>
                  <div className="calc"><span>New shares</span><b>{fmtInt(calcRes.newShares + calcRes.poolShares)}</b></div>
                  <div className="calc"><span>Post-money</span><b>KES {fmtM(calcRes.postMoney, 1)}m</b></div>
                  <div className="calc"><span>Dilution of existing holders</span><b>{fmtPct(calcRes.dilution, 2)}</b></div>
                  <div className="calc"><span>New investor owns</span><b>{fmtPct(calcRes.newInvestorPct, 2)}</b></div>
                </div>
                <table className="plain mt"><thead><tr><th>Holder</th><th className="r">Before</th><th className="r">After</th><th className="r">Change</th></tr></thead>
                  <tbody>{calcRes.holders.map((h) => <tr key={h.name}><td>{h.name} <span className="faint">{h.type}</span></td><td className="r">{fmtPct(h.before, 2)}</td><td className="r">{fmtPct(h.after, 2)}</td><td className="r" style={{ color: 'var(--bad)' }}>{((h.after - h.before) * 100).toFixed(2)} pts</td></tr>)}</tbody></table>
              </>
            )}
          </Card>
        </>
      )}
    </>
  );
}
