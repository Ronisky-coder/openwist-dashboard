import type { ReactNode } from 'react';
import { fmtM, fmtPct } from '../../engine/format';
import type { Severity } from '../../engine/checks';

const P = (d: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
export const Icons: Record<string, ReactNode> = {
  dashboard: P('M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zM13 3v6h8V3h-8z'),
  assumptions: P('M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4'),
  revenue: P('M3 17l6-6 4 4 8-8M15 7h6v6'),
  operating: P('M16 11a4 4 0 100-8 4 4 0 000 8zM2 21v-1a6 6 0 0112 0v1M17 14a6 6 0 015 6v1'),
  pnl: P('M4 20V10M10 20V4M16 20v-8M22 20H2'),
  cashflow: P('M12 3v18M17 7H9.5a2.5 2.5 0 000 5h5a2.5 2.5 0 010 5H6'),
  balance: P('M12 3v18M5 7h14M5 7l-3 8a3 3 0 006 0L5 7zm14 0l-3 8a3 3 0 006 0l-3-8z'),
  checks: P('M9 12l2 2 4-4M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z'),
  actuals: P('M4 4h16v16H4zM4 10h16M10 4v16'),
  close: P('M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2h9'),
  variance: P('M3 3v18h18M7 14l4-4 3 3 5-6'),
  register: P('M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2M9 12h6M9 16h6'),
  reports: P('M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5zM14 3v5h5M9 13h6M9 17h6'),
  history: P('M3 12a9 9 0 109-9 9 9 0 00-6.7 3M3 4v5h5M12 7v5l3 2'),
  notes: P('M12 22a10 10 0 100-20 10 10 0 000 20zM12 16v-4M12 8h.01'),
  workspace: P('M17 21v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M10 11a4 4 0 100-8 4 4 0 000 8zM21 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8'),
  studio: P('M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4L12 3zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15z'),
  search: P('M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3'),
  collapse: P('M11 17l-5-5 5-5M18 17l-5-5 5-5'),
  expand: P('M13 17l5-5-5-5M6 17l5-5-5-5'),
  scenario: P('M4 19V9M10 19V5M16 19v-7M22 19H2'),
  open: P('M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z'),
  save: P('M5 3h11l3 3v15H5V3zM8 3v6h8V3M8 21v-7h8v7'),
  xlsx: P('M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5zM14 3v5h5M9 12l4 5M13 12l-4 5'),
  pdf: P('M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5zM14 3v5h5'),
};

export function Card({ title, hint, children, className = '', right }: { title?: string; hint?: string; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <div className={'card ' + className}>
      {(title || right) && (
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>{title && <h3>{title}</h3>}{hint && <div className="hint">{hint}</div>}</div>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

export function Kpi({ label, value, unit, note, tone }: { label: string; value: string; unit?: string; note?: ReactNode; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <div className={'card kpi ' + (tone ?? '')}>
      <div className="label">{label}</div>
      <div className="value">{value}{unit && <small>{unit}</small>}</div>
      {note && <div className="delta">{note}</div>}
    </div>
  );
}

export function PageTitle({ title, children, right }: { title: string; children?: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-title">
      <div style={{ flex: 1 }}><h2>{title}</h2>{children && <p>{children}</p>}</div>
      {right}
    </div>
  );
}

export function Badge({ sev, children }: { sev: Severity | 'blue'; children: ReactNode }) {
  return <span className={'badge ' + sev}>{children}</span>;
}
export const sevLabel = (s: Severity) => (s === 'pass' ? 'Pass' : s === 'warn' ? 'Review' : 'Fail');

export function Callout({ tone, children }: { tone?: 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  return <div className={'callout ' + (tone ?? '')}>{children}</div>;
}

export function Modal({ title, children, onClose, actions }: { title: string; children: ReactNode; onClose: () => void; actions: ReactNode }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-label={title}>
        <h3>{title}</h3>
        {children}
        <div className="actions">{actions}</div>
      </div>
    </div>
  );
}

/** Chart tooltip in the app theme. */
export function ChartTip({ active, payload, label, unit = 'KESm', dp = 1 }: { active?: boolean; payload?: { name: string; value: number; color?: string }[]; label?: string; unit?: string; dp?: number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <b>{label}</b>
      {payload.map((p) => (
        <div key={p.name}><span style={{ color: p.color }}>●</span> {p.name}: {fmtM(p.value, dp) || '0'} {unit}</div>
      ))}
    </div>
  );
}
export { fmtM, fmtPct };
export const CHART = { blue: '#7f9bb5', blueDeep: '#5b7c99', blueDark: '#3f5a73', steel: '#9aa8b6', sand: '#b8a98a', sage: '#7fa38a', amber: '#c9a55c', brick: '#c0706a', grid: '#444b55' };
export const MIX_COLORS = ['#7f9bb5', '#5b7c99', '#3f5a73', '#a9b4c0', '#6f7882'];
