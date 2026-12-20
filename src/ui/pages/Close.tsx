import { useMemo, useState } from 'react';
import { CLOSE_STEPS, useApp, useDerived } from '../../state/store';
import { Badge, Callout, Card, Modal, PageTitle } from '../components/ui';
import { SaveVersionModal } from './History';

export function Close() {
  const { project, checks, actualsSummary } = useDerived();
  const { toggleClose, setCloseNote, setClosed, setPage, say } = useApp();
  const acts = project.actuals;
  const firstOpen = Math.max(0, acts.findIndex((a) => !a.closed));
  const [idx, setIdx] = useState(firstOpen);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const a = acts[idx];
  const steps = project.closeChecklist[a.month] ?? new Array(CLOSE_STEPS.length).fill(false);
  const done = steps.filter(Boolean).length;
  const integrityFail = checks.filter((c) => c.group === 'Integrity' && c.severity === 'fail').length;
  const opts = useMemo(() => acts.map((m, i) => ({ i, label: m.month, closed: m.closed })), [acts]);
  const y = actualsSummary[Number(a.month.slice(0, 4)) - project.inputs.startYear];
  const hasData = [a.exa, a.api, a.institutional, a.services, a.other, a.payroll, a.cogs, a.nonPayroll].some((v) => v != null);

  return (
    <>
      <PageTitle title="Month-end close">The handbook's seven-step routine. A monthly review is what makes the model a management tool rather than a document prepared only for investors.</PageTitle>
      <div className="row mb wrap">
        <div className="field" style={{ width: 200 }}>
          <label>Month</label>
          <select className="sel" value={idx} onChange={(e) => setIdx(Number(e.target.value))}>
            {opts.map((o) => <option key={o.i} value={o.i}>{o.label}{o.closed ? '  ✓ closed' : ''}</option>)}
          </select>
        </div>
        <div style={{ paddingTop: 18 }}>{a.closed ? <Badge sev="pass">Closed in Actuals</Badge> : <Badge sev="warn">Open</Badge>} <span className="muted" style={{ marginLeft: 10 }}>FY{y.year}: {y.closedMonths}/12 closed</span></div>
        <div className="spacer" />
        <div style={{ width: 220 }}><div className="muted" style={{ fontSize: 12 }}>{done}/{CLOSE_STEPS.length} steps</div><div className="bar"><i style={{ width: `${(done / CLOSE_STEPS.length) * 100}%` }} /></div></div>
      </div>
      <div className="grid g21">
        <Card title="Checklist" hint="Tick each step once the evidence is on file.">
          {CLOSE_STEPS.map((s, i) => (
            <div key={s.title} className={'step' + (steps[i] ? ' done' : '')}>
              <button className="box" onClick={() => toggleClose(a.month, i)} aria-label={`Step ${i + 1}`}>{steps[i] ? '✓' : ''}</button>
              <div>
                <div className="ttl">{i + 1}. {s.title}</div>
                <div className="muted">{s.detail}</div>
                <div className="ev">Evidence to retain: {s.evidence}</div>
                {i === 1 && <a style={{ cursor: 'pointer', fontSize: 12 }} onClick={() => setPage('actuals')}>Open Actuals →</a>}
                {i === 2 && <a style={{ cursor: 'pointer', fontSize: 12 }} onClick={() => setPage('variance')}>Open Variance →</a>}
                {i === 5 && <a style={{ cursor: 'pointer', fontSize: 12 }} onClick={() => setPage('checks')}>Open Checks →</a>}
              </div>
            </div>
          ))}
        </Card>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <Card title="Close this month">
            {integrityFail > 0 && <Callout tone="bad">{integrityFail} integrity check(s) are failing. Resolve before closing.</Callout>}
            {!hasData && !a.closed && <Callout tone="warn">No actuals have been entered for {a.month}.</Callout>}
            <div className="muted mb" style={{ fontSize: 12 }}>Marking the month closed in Actuals includes it in annual roll-ups and unlocks the full-year variance review once all 12 months are closed.</div>
            {a.closed
              ? <button className="btn" onClick={() => { setClosed(idx, false); say(`${a.month} re-opened.`, 'warn'); }}>Re-open month</button>
              : <button className="btn primary" disabled={!(steps[0] && steps[1])} onClick={() => setConfirm(true)}>Mark {a.month} closed</button>}
            {!a.closed && !(steps[0] && steps[1]) && <div className="faint mt" style={{ fontSize: 12 }}>Tick steps 1 and 2 first.</div>}
            <div className="mt"><button className="btn" disabled={done < CLOSE_STEPS.length} onClick={() => setSaving(true)}>Approve & archive version…</button></div>
          </Card>
          <Card title="Close notes" hint="Reconciliation exceptions, restatements, who reviewed.">
            <textarea className="ta" value={project.closeNotes[a.month] ?? ''} onChange={(e) => setCloseNote(a.month, e.target.value)} placeholder="e.g. Bank rec agreed to statement; KES 0.4m supplier accrual added." />
          </Card>
        </div>
      </div>
      {confirm && (
        <Modal title={`Close ${a.month}?`} onClose={() => setConfirm(false)} actions={<><button className="btn ghost" onClick={() => setConfirm(false)}>Cancel</button><button className="btn primary" onClick={() => { setClosed(idx, true); setConfirm(false); say(`${a.month} closed.`); }}>Yes, it is reconciled</button></>}>
          <p>Confirm that bank, billing, receivables, payables, payroll, capital expenditure and funding receipts for this month have been reviewed and evidence retained.</p>
          {a.closingCash == null && <Callout tone="warn">Closing cash is blank for this month.</Callout>}
        </Modal>
      )}
      {saving && <SaveVersionModal defaultLabel={`Close ${a.month}`} onClose={() => setSaving(false)} />}
    </>
  );
}
