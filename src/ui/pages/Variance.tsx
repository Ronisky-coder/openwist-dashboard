import { useState } from 'react';
import { useApp, useDerived } from '../../state/store';
import { Badge, Callout, Card, PageTitle } from '../components/ui';
import { fmtM, fmtPct } from '../../engine/format';

const HOW: Record<string, string> = {
  revenue: 'Compare actual revenue with customer volumes and realised pricing.',
  cogs: 'Positive cost variance is overspend. Review unit costs and classification.',
  gp: 'Driven by both revenue and direct cost.',
  payroll: 'Review timing of hires, salary levels and employer costs.',
  nonPayroll: 'Separate one-off set-up costs from recurring run-rate.',
  ebitda: 'Bridge revenue, gross margin and operating expense to explain.',
  capex: 'Check approved asset additions and useful-life policy.',
  funding: 'Only cash received belongs in actual funding.',
  cash: 'Reconcile to bank and cash ledger.',
};

export function Variance() {
  const { variance, project } = useDerived();
  const { closeNotes, setCloseNote } = useApp((s) => ({ closeNotes: s.project.closeNotes, setCloseNote: s.setCloseNote }));
  const firstComplete = variance.findIndex((v) => v.complete);
  const [yi, setYi] = useState(firstComplete >= 0 ? firstComplete : 0);
  const v = variance[yi];
  const closed = project.actuals.filter((a) => a.month.startsWith(`${v.year}-`) && a.closed).length;
  const key = `variance:${v.year}`;
  return (
    <>
      <PageTitle title="Forecast vs actual">Actual less forecast for fully closed years. Positive cost variance is overspend; for income lines a positive variance is favourable.</PageTitle>
      <div className="row mb wrap">
        <div className="seg">{variance.map((x, i) => <button key={x.year} className={i === yi ? 'on' : ''} onClick={() => setYi(i)}>{x.year}{x.complete ? ' ✓' : ''}</button>)}</div>
        <Badge sev={v.complete ? 'pass' : 'warn'}>{v.status}</Badge>
      </div>
      {!v.complete ? (
        <Card>
          <Callout tone="warn"><b>{v.status}.</b> {closed} of 12 months are closed for {v.year}. Actual-versus-forecast figures stay blank until every month is closed, because a partial-year actual compared with a full-year forecast creates a misleading signal even when the business is exactly on plan.</Callout>
          <div className="bar" style={{ maxWidth: 420 }}><i style={{ width: `${(closed / 12) * 100}%` }} /></div>
          <div className="muted mt" style={{ fontSize: 12 }}>{closed}/12 months closed</div>
        </Card>
      ) : (
        <>
          <Card className="mb">
            <table className="plain">
              <thead><tr><th>Metric (KES millions)</th><th className="r">Actual</th><th className="r">Forecast</th><th className="r">Variance</th><th className="r">%</th><th>Read</th><th>How to interpret</th></tr></thead>
              <tbody>
                {v.lines.map((l) => (
                  <tr key={l.key}>
                    <td style={{ fontWeight: 600 }}>{l.label}</td>
                    <td className="r">{fmtM(l.actual, 2)}</td><td className="r">{fmtM(l.forecast, 2)}</td>
                    <td className="r" style={{ color: l.verdict === 'adverse' ? 'var(--bad)' : l.verdict === 'favourable' ? 'var(--ok)' : undefined }}>{fmtM(l.variance, 2)}</td>
                    <td className="r">{l.variancePct == null ? '' : fmtPct(l.variancePct, 0)}</td>
                    <td>{l.verdict && <Badge sev={l.verdict === 'adverse' ? 'fail' : l.verdict === 'favourable' ? 'pass' : 'blue'}>{l.verdict}</Badge>}</td>
                    <td className="muted" style={{ fontSize: 12 }}>{HOW[l.key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title="Variance commentary and action owner" hint="Explain price, volume, timing, mix and cost differences. Name who owns each correction and by when.">
            <textarea className="ta" style={{ minHeight: 110 }} value={closeNotes[key] ?? ''} onChange={(e) => setCloseNote(key, e.target.value)} />
          </Card>
        </>
      )}
    </>
  );
}
