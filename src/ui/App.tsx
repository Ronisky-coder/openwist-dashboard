import { useEffect } from 'react';
import { useApp, useDerived, type PageId } from '../state/store';
import { Badge, Icons, sevLabel } from './components/ui';
import { SCENARIOS } from '../engine/types';
import { saveProject } from '../io';
import logo from '../assets/logo-mark.png';
import { Dashboard } from './pages/Dashboard';
import { Assumptions } from './pages/Assumptions';
import { Operating } from './pages/Operating';
import { BalanceSheet, CashFlow, PnL, Revenue } from './pages/Statements';
import { Checks } from './pages/Checks';
import { Actuals } from './pages/Actuals';
import { Close } from './pages/Close';
import { Variance } from './pages/Variance';
import { Register } from './pages/Register';
import { Reports } from './pages/Reports';
import { History } from './pages/History';
import { Notes } from './pages/Notes';
import { Advisor } from '../advisor/Advisor';

const NAV: { group: string; items: { id: PageId; label: string; icon: string }[] }[] = [
  { group: 'Overview', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }] },
  { group: 'Plan', items: [
    { id: 'assumptions', label: 'Assumptions', icon: 'assumptions' }, { id: 'revenue', label: 'Revenue build', icon: 'revenue' }, { id: 'operating', label: 'Operating plan', icon: 'operating' } ] },
  { group: 'Statements', items: [
    { id: 'pnl', label: 'Profit & loss', icon: 'pnl' }, { id: 'cashflow', label: 'Cash flow', icon: 'cashflow' }, { id: 'balance', label: 'Balance sheet', icon: 'balance' } ] },
  { group: 'Control', items: [
    { id: 'checks', label: 'Checks', icon: 'checks' }, { id: 'actuals', label: 'Actuals', icon: 'actuals' }, { id: 'close', label: 'Month-end close', icon: 'close' },
    { id: 'variance', label: 'Variance', icon: 'variance' }, { id: 'register', label: 'Register', icon: 'register' } ] },
  { group: 'Output', items: [
    { id: 'reports', label: 'Reports & export', icon: 'reports' }, { id: 'history', label: 'Versions & audit', icon: 'history' }, { id: 'notes', label: 'Model notes', icon: 'notes' } ] },
];
const TITLES: Record<PageId, string> = {
  dashboard: 'Dashboard', assumptions: 'Assumptions', revenue: 'Revenue build', operating: 'Operating plan', pnl: 'Profit & loss', cashflow: 'Cash flow', balance: 'Balance sheet',
  checks: 'Checks', actuals: 'Actuals', close: 'Month-end close', variance: 'Variance', register: 'Register', reports: 'Reports & export', history: 'Versions & audit', notes: 'Model notes',
};

export function App() {
  const page = useApp((s) => s.page);
  const setPage = useApp((s) => s.setPage);
  const scenario = useApp((s) => s.project.inputs.scenario);
  const setScenario = useApp((s) => s.setScenario);
  const toast = useApp((s) => s.toast);
  const version = useApp((s) => s.version);
  const planName = useApp((s) => s.project.name);
  const { health, checks, actualsSummary } = useDerived();

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveProject(false); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const pip = (id: PageId): 'pass' | 'warn' | 'fail' | null => {
    if (id === 'checks') return health.severity;
    if (id === 'register') return checks.find((c) => c.id === 'evidenceHigh')?.severity === 'warn' ? 'warn' : null;
    if (id === 'cashflow') return checks.filter((c) => c.group === 'Cash').some((c) => c.severity === 'fail') ? 'fail' : null;
    return null;
  };
  const closed = actualsSummary.reduce((a, s) => a + s.closedMonths, 0);
  const view = {
    dashboard: <Dashboard />, assumptions: <Assumptions />, revenue: <Revenue />, operating: <Operating />, pnl: <PnL />, cashflow: <CashFlow />, balance: <BalanceSheet />,
    checks: <Checks />, actuals: <Actuals />, close: <Close />, variance: <Variance />, register: <Register />, reports: <Reports />, history: <History />, notes: <Notes />,
  }[page];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><img src={logo} alt="Openwist" /><div><div className="t1">OPENWIST</div><div className="t2">Management Dashboard</div></div></div>
        <nav className="nav">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="nav-group">{g.group}</div>
              {g.items.map((it) => {
                const p = pip(it.id);
                return (
                  <button key={it.id} className={'nav-item' + (page === it.id ? ' active' : '')} onClick={() => setPage(it.id)}>
                    {Icons[it.icon]}<span>{it.label}</span>{p && <span className={'pip ' + p} />}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="side-foot">v{version} · {closed}/60 months closed<br />Autosaves to this PC</div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div><h1>{TITLES[page]}</h1><div className="sub">{planName}</div></div>
          <div className="spacer" />
          <div className="seg" title="Scenario">{SCENARIOS.map((s) => <button key={s} className={scenario === s ? 'on' : ''} onClick={() => setScenario(s)}>{s}</button>)}</div>
          <div className="health" onClick={() => setPage('checks')} title="Open model checks">
            <span className={'dot ' + health.severity} /><span>{health.severity === 'pass' ? 'Model healthy' : health.severity === 'warn' ? `${health.warns} to review` : `${health.fails} failing`}</span>
          </div>
          <button className="btn" onClick={() => saveProject(false)} title="Ctrl+S">{Icons.save}Save</button>
        </header>
        <main className={page === 'actuals' ? 'content flush' : 'content'} key={page}>{view}</main>
      </div>
      <Advisor />
      {toast && <div className={'toast ' + toast.tone} role="status"><Badge sev={toast.tone === 'ok' ? 'pass' : toast.tone === 'warn' ? 'warn' : 'fail'}>{sevLabel(toast.tone === 'ok' ? 'pass' : toast.tone === 'warn' ? 'warn' : 'fail')}</Badge> {toast.text}</div>}
    </div>
  );
}
