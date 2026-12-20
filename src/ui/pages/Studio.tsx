import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useDerived } from '../../state/store';
import { useAdvisor } from '../../advisor/store';
import { buildContext, monthLabel, monthMetrics, snapshot } from '../../advisor/context';
import { TEMPLATES, templateById } from '../../reports/templates';
import { Generation, generateSections, newDoc } from '../../reports/generate';
import { reportToHtml, reportToMarkdown } from '../../reports/render';
import { findUnverified, knownFigures } from '../../reports/verify';
import type { Audience, Length, ReportDoc } from '../../reports/types';
import { bridge } from '../../platform';
import { Badge, Callout, Icons } from '../components/ui';

const AUDIENCES: Audience[] = ['Board', 'Investors', 'Management team'];
const LENGTHS: Length[] = ['Brief', 'Standard', 'Detailed'];

const statusIcon = (s: string) => (s === 'done' || s === 'edited' ? '✓' : s === 'generating' ? '' : s === 'error' ? '✕' : '○');

export function Studio() {
  const { project } = useDerived();
  const { user, version, say, saveReport, deleteReport } = useApp();
  const { status, refresh, setOpen, setView } = useAdvisor();
  const [templateId, setTemplateId] = useState('monthly');
  const [audience, setAudience] = useState<Audience>('Board');
  const [length, setLength] = useState<Length>('Standard');
  const [extra, setExtra] = useState('');
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const genRef = useRef<Generation | null>(null);
  const tpl = templateById(templateId);

  useEffect(() => { void refresh(); }, [refresh]);
  const ready = !!status?.configured;

  const months = useMemo(() => project.actuals.map(monthMetrics).filter((m) => m.hasData), [project.actuals]);
  const latestClosed = [...months].reverse().find((m) => m.closed) ?? months[months.length - 1];
  const [month, setMonth] = useState<string | null>(null);
  const focusMonth = month ?? latestClosed?.month ?? null;
  const needsMonthMissing = tpl.needsMonth && !focusMonth;

  const unverifiedTotal = doc ? doc.sections.reduce((a, s) => a + s.unverified.length, 0) : 0;
  const html = useMemo(() => (doc ? reportToHtml(doc, { preparedBy: user, version, preview: true }) : ''), [doc, user, version]);

  const persist = (d: ReportDoc) => saveReport(d);

  const generate = async () => {
    if (busy || !ready || needsMonthMissing) return;
    const snap = snapshot(useApp.getState().project);
    const now = new Date();
    const d = newDoc(tpl, { templateId, audience, length, month: tpl.needsMonth ? focusMonth : null, extra }, snap, now, status?.model ?? 'exa');
    setDoc(d); setBusy(true); setEditing(null);
    const gen = new Generation(); genRef.current = gen;
    const final = await generateSections(d, tpl, snap, now, tpl.sections.map((s) => s.id), setDoc, gen);
    setBusy(false); genRef.current = null; setDoc(final); persist(final);
    const bad = final.sections.filter((s) => s.status === 'error').length;
    say(bad ? `${bad} section(s) could not be written. Retry them individually.` : gen.isCancelled ? 'Stopped.' : 'Report ready for review.', bad ? 'warn' : 'ok');
  };
  const stop = () => genRef.current?.cancel();

  const regen = async (id: string) => {
    if (!doc || busy) return;
    const snap = snapshot(useApp.getState().project);
    setBusy(true);
    const gen = new Generation(); genRef.current = gen;
    const final = await generateSections(doc, templateById(doc.templateId), snap, new Date(), [id], setDoc, gen);
    setBusy(false); genRef.current = null; setDoc(final); persist(final);
  };

  const saveEdit = () => {
    if (!doc || !editing) return;
    const snap = snapshot(useApp.getState().project);
    const ctx = buildContext(snap, new Date());
    const tablesText = doc.sections.flatMap((s) => s.tables.map((t) => [t.title ?? '', t.columns.join(' '), ...t.rows.map((r) => r.join(' '))].join('\n')));
    const known = knownFigures(ctx, ...tablesText);
    const next = { ...doc, sections: doc.sections.map((s) => (s.id === editing.id ? { ...s, body: editing.text, status: 'edited' as const, unverified: findUnverified(editing.text, known) } : s)) };
    setDoc(next); persist(next); setEditing(null);
  };

  const exportPdf = async () => {
    if (!doc) return;
    const out = await bridge.exportPdf({ html: reportToHtml(doc, { preparedBy: user, version }), defaultName: `${doc.name.replace(/[^\w]+/g, '-')}.pdf` });
    if (out) say('Report saved as PDF.');
  };
  const copyMd = async () => { if (doc) { await navigator.clipboard?.writeText(reportToMarkdown(doc)); say('Copied as Markdown.'); } };
  const openSettings = () => { setView('settings'); setOpen(true); };

  const saved = project.reports;
  return (
    <div className="studio">
      <aside className="studio-side">
        <div className="studio-head"><h2>Report studio</h2><p>Exa writes the narrative. The app computes every figure and table.</p></div>
        {!ready && <Callout tone="warn">Exa Advisor is not connected. <button className="link" onClick={openSettings}>{status?.adminSet ? 'Admin sign in' : 'Set up'}</button></Callout>}

        <div className="st-label">Report</div>
        <div className="tplgrid">
          {TEMPLATES.map((t) => (
            <button key={t.id} className={'tpl' + (t.id === templateId ? ' on' : '')} onClick={() => setTemplateId(t.id)}>
              <b>{t.name}</b><span>{t.blurb}</span>
            </button>
          ))}
        </div>

        {tpl.needsMonth && (
          <label className="field st-field"><span className="st-label">Month</span>
            <select className="sel" value={focusMonth ?? ''} onChange={(e) => setMonth(e.target.value)} disabled={!months.length}>
              {months.map((m) => <option key={m.month} value={m.month}>{monthLabel(m.month)}{m.closed ? '' : ' (open)'}</option>)}
            </select>
            {needsMonthMissing && <span className="faint" style={{ fontSize: 12 }}>Enter actuals first (Actuals page).</span>}
          </label>
        )}

        <div className="st-label">Audience</div>
        <div className="seg">{AUDIENCES.map((a) => <button key={a} className={a === audience ? 'on' : ''} onClick={() => setAudience(a)}>{a}</button>)}</div>
        <div className="st-label">Length</div>
        <div className="seg">{LENGTHS.map((l) => <button key={l} className={l === length ? 'on' : ''} onClick={() => setLength(l)}>{l}</button>)}</div>
        <label className="field st-field"><span className="st-label">Extra instructions <i className="faint">optional</i></span>
          <textarea className="ta" rows={2} maxLength={600} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="e.g. Emphasise hiring and cash runway" /></label>

        {busy
          ? <button className="btn" onClick={stop}>Stop</button>
          : <button className="btn primary wide" disabled={!ready || needsMonthMissing} onClick={() => void generate()}>{Icons.studio}{doc ? 'Generate again' : 'Generate report'}</button>}

        {doc && (
          <>
            <div className="st-label mt">Sections</div>
            <div className="seclist">
              {doc.sections.map((s) => (
                <div key={s.id} className={'secrow ' + s.status}>
                  <div className="secrow-h">
                    <span className={'secicon ' + s.status}>{statusIcon(s.status)}</span>
                    <b>{s.title}</b>
                    {s.kind === 'advice' && <Badge sev="warn">advice</Badge>}
                    {s.unverified.length > 0 && <span className="unvbadge" title="Figures not found in the data">{s.unverified.length} to check</span>}
                    <div className="spacer" />
                    <button className="mini" disabled={busy || s.status === 'generating'} onClick={() => setEditing({ id: s.id, text: s.body })}>Edit</button>
                    <button className="mini" disabled={busy} onClick={() => void regen(s.id)}>Redo</button>
                  </div>
                  {s.status === 'error' && <div className="exa-err" style={{ marginTop: 6 }}>{s.error}</div>}
                  {editing?.id === s.id && (
                    <div className="secedit">
                      <textarea className="ta" rows={7} value={editing.text} onChange={(e) => setEditing({ id: s.id, text: e.target.value })} />
                      <div className="row"><button className="btn primary" onClick={saveEdit}>Save</button><button className="btn ghost" onClick={() => setEditing(null)}>Cancel</button></div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {saved.length > 0 && (
          <>
            <div className="st-label mt">Saved reports</div>
            <div className="savedlist">
              {saved.map((r) => (
                <div key={r.id} className={'saved' + (doc?.id === r.id ? ' on' : '')}>
                  <button onClick={() => { setDoc(r); setTemplateId(r.templateId); setEditing(null); }}><b>{r.name}</b><span>{new Date(r.createdAt).toLocaleString()}</span></button>
                  <button className="mini" title="Delete" onClick={() => { deleteReport(r.id); if (doc?.id === r.id) setDoc(null); }}>✕</button>
                </div>
              ))}
            </div>
          </>
        )}
      </aside>

      <section className="studio-main">
        {doc ? (
          <>
            <div className="studio-bar">
              <div className="studio-title"><b>{doc.name}</b><span>{doc.sections.filter((s) => s.status === 'done' || s.status === 'edited').length}/{doc.sections.length} sections{busy ? ' · writing…' : ''}</span></div>
              <div className="spacer" />
              <button className="btn" onClick={() => void copyMd()}>Copy Markdown</button>
              <button className="btn primary" disabled={busy} onClick={() => void exportPdf()}>{Icons.pdf}Export PDF</button>
            </div>
            {unverifiedTotal > 0 && <div className="studio-warn">{unverifiedTotal} figure(s) in the narrative were not found in the app's data and are highlighted. They may be valid calculations; check them before circulating.</div>}
            <iframe className="paper" title="Report preview" sandbox="" srcDoc={html} />
          </>
        ) : (
          <div className="studio-empty">
            <span className="studio-glyph">{Icons.studio}</span>
            <b>Report studio</b>
            <p>Pick a report, an audience and a length, then generate. You can edit or redo any section and export a branded PDF.</p>
          </div>
        )}
      </section>
    </div>
  );
}
