import { useState } from 'react';
import { useApp } from '../../state/store';
import { Badge, Card, Modal, PageTitle } from '../components/ui';
import { fmtM } from '../../engine/format';
import { exportAuditCsv } from '../../io';

export function SaveVersionModal({ onClose, defaultLabel = '' }: { onClose: () => void; defaultLabel?: string }) {
  const saveVersion = useApp((s) => s.saveVersion);
  const say = useApp((s) => s.say);
  const user = useApp((s) => s.user);
  const n = useApp((s) => s.project.versions.length);
  const [label, setLabel] = useState(defaultLabel || `Version ${n + 1}`);
  const [approver, setApprover] = useState('');
  const [log, setLog] = useState('');
  return (
    <Modal title="Save dated version" onClose={onClose} actions={<><button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={() => { saveVersion(label, approver, log); say('Version saved.'); onClose(); }}>Save version</button></>}>
      <div style={{ display: 'grid', gap: 12 }}>
        <div className="field"><label>Version name</label><input className="in" value={label} onChange={(e) => setLabel(e.target.value)} /></div>
        <div className="field"><label>Approved by</label><input className="in" value={approver} onChange={(e) => setApprover(e.target.value)} placeholder="Name of the approver" /></div>
        <div className="field"><label>Change log: what changed and why</label><textarea className="ta" value={log} onChange={(e) => setLog(e.target.value)} /></div>
        <div className="muted" style={{ fontSize: 12 }}>Recorded as saved by {user} on {new Date().toLocaleString()}. A snapshot of all inputs, actuals and the register is stored inside your project file.</div>
      </div>
    </Modal>
  );
}

export function History() {
  const project = useApp((s) => s.project);
  const { restoreVersion, deleteVersion, say } = useApp();
  const [saving, setSaving] = useState(false);
  const [area, setArea] = useState('All');
  const [confirm, setConfirm] = useState<string | null>(null);
  const areas = ['All', ...Array.from(new Set(project.audit.map((a) => a.area)))];
  const audit = project.audit.filter((a) => area === 'All' || a.area === area).slice(-300).reverse();
  return (
    <>
      <PageTitle title="Versions & audit trail" right={<button className="btn primary" onClick={() => setSaving(true)}>Save version…</button>}>
        Archive dated versions with an approver and change log, and see who changed which assumption and when.
      </PageTitle>
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <Card title="Saved versions" hint="Newest first. Restoring replaces current inputs, actuals and register (the audit trail is kept).">
          {project.versions.length === 0 && <div className="muted">No versions yet. Save one after each approved forecast or month-end close.</div>}
          {project.versions.map((v) => (
            <div key={v.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line-soft)' }}>
              <div className="row"><b>{v.label}</b><Badge sev={v.summary.healthy ? 'pass' : 'fail'}>{v.summary.healthy ? 'checks clean' : 'checks failing'}</Badge><div className="spacer" />
                <button className="btn" onClick={() => setConfirm(v.id)}>Restore</button><button className="btn ghost danger" onClick={() => { deleteVersion(v.id); say('Version deleted.', 'warn'); }}>Delete</button></div>
              <div className="muted" style={{ fontSize: 12 }}>{new Date(v.ts).toLocaleString()} · approved by {v.approver || 'not recorded'} · {v.summary.scenario} · 2031E revenue {fmtM(v.summary.revenue2031, 1)}m · cash {fmtM(v.summary.endingCash2031, 1)}m</div>
              {v.changeLog && <div style={{ marginTop: 4 }}>{v.changeLog}</div>}
            </div>
          ))}
        </Card>
        <Card title="Audit trail" right={<div className="row"><select className="sel" style={{ width: 150 }} value={area} onChange={(e) => setArea(e.target.value)}>{areas.map((a) => <option key={a}>{a}</option>)}</select><button className="btn" onClick={exportAuditCsv}>CSV</button></div>} hint={`${project.audit.length} change(s) recorded. Showing latest ${audit.length}.`}>
          <div style={{ maxHeight: 520, overflow: 'auto' }}>
            <table className="plain">
              <thead><tr><th>When</th><th>Who</th><th>What</th><th>From → to</th></tr></thead>
              <tbody>
                {audit.map((a, i) => (
                  <tr key={i}><td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{new Date(a.ts).toLocaleString()}</td><td>{a.user}</td><td style={{ fontSize: 12 }}><span className="muted">{a.area} ·</span> {a.field}</td><td style={{ fontSize: 12 }}>{a.from || '∅'} → <b>{a.to || '∅'}</b></td></tr>
                ))}
              </tbody>
            </table>
            {audit.length === 0 && <div className="muted">No changes recorded yet.</div>}
          </div>
        </Card>
      </div>
      {saving && <SaveVersionModal onClose={() => setSaving(false)} />}
      {confirm && (
        <Modal title="Restore this version?" onClose={() => setConfirm(null)} actions={<><button className="btn ghost" onClick={() => setConfirm(null)}>Cancel</button><button className="btn primary" onClick={() => { restoreVersion(confirm); setConfirm(null); say('Version restored.', 'warn'); }}>Restore</button></>}>
          <p>Current inputs, actuals and register will be replaced. Save a version of the current state first if you may need it.</p>
        </Modal>
      )}
    </>
  );
}
