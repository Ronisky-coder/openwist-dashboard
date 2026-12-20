import { useApp } from '../../state/store';
import { Card, Icons, PageTitle } from '../components/ui';
import { exportAuditCsv, exportBoardPack, exportExcel, importExcel, openProject, saveProject } from '../../io';
import { useState } from 'react';
import { Modal } from '../components/ui';

function Action({ icon, title, text, button, onClick, primary }: { icon: string; title: string; text: string; button: string; onClick: () => void; primary?: boolean }) {
  return (
    <Card>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div style={{ width: 34, color: 'var(--blue-hi)' }}><span style={{ display: 'block', width: 26, height: 26 }}>{Icons[icon]}</span></div>
        <div style={{ flex: 1 }}><h3 style={{ fontSize: 14 }}>{title}</h3><p className="muted" style={{ margin: '4px 0 12px' }}>{text}</p>
          <button className={'btn' + (primary ? ' primary' : '')} onClick={onClick}>{button}</button></div>
      </div>
    </Card>
  );
}

export function Reports() {
  const { project, user, setUser, setProjectField, resetToDemo, say, filePath } = useApp();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <PageTitle title="Reports, import & export">Everything leaves the app in a format management already uses. Your work also saves automatically on this PC.</PageTitle>
      <div className="grid g2 mb">
        <Action primary icon="xlsx" title="Export the Excel financial model" text="Writes your current inputs, actuals and register into the original Openwist workbook. Every formula, chart and style is preserved; Excel recalculates when you open it." button="Export .xlsx" onClick={exportExcel} />
        <Action icon="pdf" title="Export the board pack (PDF)" text="Cover, headline KPIs, five-year summary, charts, scenarios, balance sheet, model checks, evidence status, limitations and a sign-off block." button="Export PDF" onClick={exportBoardPack} />
        <Action icon="open" title="Import from the Excel model" text="Load assumptions, hiring plan, monthly actuals and register from an Openwist workbook. Replaces the current values (the change is recorded in the audit trail)." button="Import .xlsx…" onClick={importExcel} />
        <Action icon="history" title="Audit trail (CSV)" text="Who changed which assumption, when, from what value to what value." button="Export CSV" onClick={exportAuditCsv} />
      </div>
      <div className="grid g2">
        <Card title="Project file" hint={filePath ? `Linked file: ${filePath}` : 'Not yet saved to a file. Autosave keeps a working copy on this PC.'}>
          <div className="row wrap"><button className="btn primary" onClick={() => saveProject(false)}>Save</button><button className="btn" onClick={() => saveProject(true)}>Save as…</button><button className="btn" onClick={openProject}>Open…</button></div>
          <p className="muted mt" style={{ fontSize: 12 }}>A project file (.owm) holds inputs, actuals, register, checklist, versions and the audit trail in one place. Copy it to back up or move to another PC.</p>
        </Card>
        <Card title="Project details">
          <div style={{ display: 'grid', gap: 10 }}>
            <div className="field"><label>Plan name</label><input className="in" value={project.name} onChange={(e) => setProjectField('name', e.target.value)} /></div>
            <div className="grid g2">
              <div className="field"><label>Model date (last reviewed)</label><input className="in" type="date" value={project.modelDate} onChange={(e) => setProjectField('modelDate', e.target.value)} /></div>
              <div className="field"><label>Your name (recorded in the audit trail)</label><input className="in" value={user} onChange={(e) => setUser(e.target.value)} /></div>
            </div>
            <div><button className="btn danger" onClick={() => setConfirm(true)}>Reset assumptions to the demonstration case…</button></div>
          </div>
        </Card>
      </div>
      {confirm && (
        <Modal title="Reset to demonstration assumptions?" onClose={() => setConfirm(false)} actions={<><button className="btn ghost" onClick={() => setConfirm(false)}>Cancel</button><button className="btn primary" onClick={() => { resetToDemo(); setConfirm(false); say('Demonstration case restored.', 'warn'); }}>Reset</button></>}>
          <p>Inputs, actuals and the register return to the starting workbook values. Versions and the audit trail are kept.</p>
        </Modal>
      )}
    </>
  );
}
