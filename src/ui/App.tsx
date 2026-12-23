import { useEffect, useMemo, useState } from 'react';
import { useApp, useDerived, type PageId } from '../state/store';
import { useAdvisor } from '../advisor/store';
import { Badge, Icons, sevLabel } from './components/ui';
import { Palette, type Command } from './components/Palette';
import { SCENARIOS } from '../engine/types';
import { exportBoardPack, exportExcel, saveProject } from '../io';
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
import { Studio } from './pages/Studio';
import { Growth } from './pages/Growth';
import { CapTablePage } from './pages/CapTable';
import { ValuationPage } from './pages/Valuation';
import { Advisor } from '../advisor/Advisor';
import { WorkspacePage } from './pages/Workspace';
import { useSync } from '../sync/store';

interface NavItem { id: PageId; label: string; icon: string }
const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }] },
  { group: 'Plan', items: [
    { id: 'assumptions', label: 'Assumptions', icon: 'assumptions' }, { id: 'revenue', label: 'Revenue build', icon: 'revenue' }, { id: 'operating', label: 'Operating plan', icon: 'operating' } ] },
  { group: 'Statements', items: [
    { id: 'pnl', label: 'Profit & loss', icon: 'pnl' }, { id: 'cashflow', label: 'Cash flow', icon: 'cashflow' }, { id: 'balance', label: 'Balance sheet', icon: 'balance' } ] },
  { group: 'Performance', items: [
    { id: 'growth', label: 'Growth & KPIs', icon: 'revenue' }, { id: 'captable', label: 'Cap table', icon: 'balance' }, { id: 'valuation', label: 'Valuation', icon: 'pnl' } ] },
  { group: 'Control', items: [
    { id: 'checks', label: 'Checks', icon: 'checks' }, { id: 'actuals', label: 'Actuals', icon: 'actuals' }, { id: 'close', label: 'Month-end close', icon: 'close' },
    { id: 'variance', label: 'Variance', icon: 'variance' }, { id: 'register', label: 'Register', icon: 'register' } ] },
  { group: 'Admin', items: [{ id: 'workspace', label: 'Workspace', icon: 'workspace' }] },
  { group: 'Reporting', items: [
    { id: 'studio', label: 'Report studio', icon: 'studio' }, { id: 'reports', label: 'Export & import', icon: 'reports' },
    { id: 'history', label: 'Versions & audit', icon: 'history' }, { id: 'notes', label: 'Model notes', icon: 'notes' } ] },
];
const FLAT = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })));
const titleOf = (id: PageId) => FLAT.find((x) => x.id === id)!;

function useSidebarCollapsed() {
  const [c, setC] = useState(() => { try { return localStorage.getItem('owm-sidebar') === '1'; } catch { return false; } });
  const set = (v: boolean) => { setC(v); try { localStorage.setItem('owm-sidebar', v ? '1' : '0'); } catch { /* ignore */ } };
  return [c, set] as const;
}

export function App() {
  const page = useApp((s) => s.page);
  const setPage = useApp((s) => s.setPage);
  const scenario = useApp((s) => s.project.inputs.scenario);
  const setScenario = useApp((s) => s.setScenario);
  const toast = useApp((s) => s.toast);
  const version = useApp((s) => s.version);
  const user = useApp((s) => s.user);
  const planName = useApp((s) => s.project.name);
  const dirty = useApp((s) => s.dirtySinceFileSave);
  const { health, checks, actualsSummary, project } = useDerived();
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const [palette, setPalette] = useState(false);
  const adv = useAdvisor();
  const sync = useSync();
  const canEdit = useApp((s) => s.canEdit);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); void saveProject(false); }
      else if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
      else if (mod && e.key === '\\') { e.preventDefault(); setCollapsed(!collapsed); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [collapsed, setCollapsed]);

  const closed = actualsSummary.reduce((a, s) => a + s.closedMonths, 0);
  const fails = checks.filter((c) => c.severity === 'fail').length;
  const warns = checks.filter((c) => c.severity === 'warn').length;
  const draftHigh = project.register.filter((r) => r.impact === 'High' && r.status !== 'Approved').length;
  const badge = (id: PageId): { text: string; tone: 'bad' | 'warn' | 'muted' } | null => {
    if (id === 'checks') return fails ? { text: String(fails), tone: 'bad' } : warns ? { text: String(warns), tone: 'warn' } : null;
    if (id === 'register') return draftHigh ? { text: String(draftHigh), tone: 'warn' } : null;
    if (id === 'actuals') return { text: `${closed}/60`, tone: 'muted' };
    if (id === 'cashflow') return checks.filter((c) => c.group === 'Cash').some((c) => c.severity === 'fail') ? { text: '!', tone: 'bad' } : null;
    return null;
  };

  const commands: Command[] = useMemo(() => [
    ...FLAT.map<Command>((p) => ({ id: p.id, label: p.label, group: p.group, icon: p.icon, run: () => setPage(p.id) })),
    { id: 'a-advisor', label: 'Ask Exa Advisor', group: 'Action', icon: 'studio', hint: 'Action', run: () => adv.setOpen(true) },
    { id: 'a-save', label: 'Save project', group: 'Action', icon: 'save', hint: 'Ctrl S', run: () => void saveProject(false) },
    { id: 'a-xlsx', label: 'Export Excel model', group: 'Action', icon: 'xlsx', hint: 'Action', run: () => void exportExcel() },
    { id: 'a-pdf', label: 'Export board pack (PDF)', group: 'Action', icon: 'pdf', hint: 'Action', run: () => void exportBoardPack() },
    ...SCENARIOS.map<Command>((s) => ({ id: 'sc-' + s, label: `Switch scenario to ${s}`, group: 'Scenario', icon: 'scenario', hint: s === scenario ? 'Current' : 'Action', run: () => setScenario(s) })),
  ], [setPage, setScenario, scenario, adv]);

  const view = {
    dashboard: <Dashboard />, assumptions: <Assumptions />, revenue: <Revenue />, operating: <Operating />, pnl: <PnL />, cashflow: <CashFlow />, balance: <BalanceSheet />,
    growth: <Growth />, captable: <CapTablePage />, valuation: <ValuationPage />, checks: <Checks />, actuals: <Actuals />, close: <Close />, variance: <Variance />, register: <Register />, studio: <Studio />, workspace: <WorkspacePage />, reports: <Reports />, history: <History />, notes: <Notes />,
  }[page];
  const here = titleOf(page);
  const healthLabel = health.severity === 'pass' ? 'Model healthy' : health.severity === 'warn' ? `${health.warns} to review` : `${health.fails} failing`;

  return (
    <div className={'app' + (collapsed ? ' collapsed' : '')}>
      <aside className="sidebar">
        <div className="brand"><img src={logo} alt="Openwist" />{!collapsed && <div><div className="t1">OPENWIST</div><div className="t2">Management Dashboard</div></div>}</div>
        <button className="navsearch" onClick={() => setPalette(true)} title="Search (Ctrl+K)">{Icons.search}{!collapsed && <><span>Search</span><kbd>Ctrl K</kbd></>}</button>
        <nav className="nav">
          {NAV.map((g) => (
            <div key={g.group} className="nav-sec">
              {collapsed ? <div className="nav-rule" /> : <div className="nav-group">{g.group}</div>}
              {g.items.map((it) => {
                const b = badge(it.id);
                return (
                  <button key={it.id} className={'nav-item' + (page === it.id ? ' active' : '')} onClick={() => setPage(it.id)} title={collapsed ? it.label : undefined} aria-current={page === it.id ? 'page' : undefined}>
                    {Icons[it.icon]}
                    {!collapsed && <span className="nav-lb">{it.label}</span>}
                    {b && <span className={'nbadge ' + b.tone}>{b.text}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          {!collapsed && (
            <div className="foot-card" onClick={() => setPage('checks')} title="Open model checks">
              <span className={'dot ' + health.severity} /><div><b>{healthLabel}</b><span>{scenario} case · {closed}/60 months closed</span></div>
            </div>
          )}
          <div className="foot-row">
            {!collapsed && <div className="foot-user"><b>{user}</b><span>v{version}</span></div>}
            <button className="collapse" onClick={() => setCollapsed(!collapsed)} title={collapsed ? 'Expand sidebar (Ctrl+\\)' : 'Collapse sidebar (Ctrl+\\)'}>{collapsed ? Icons.expand : Icons.collapse}</button>
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="crumbs"><span>{here.group}</span><i>/</i><h1>{here.label}</h1><div className="sub">{planName}{dirty ? ' · unsaved to file' : ''}</div></div>
          <div className="spacer" />
          <div className="seg" title="Scenario">{SCENARIOS.map((s) => <button key={s} className={scenario === s ? 'on' : ''} onClick={() => setScenario(s)}>{s}</button>)}</div>
          {sync.phase !== 'off' && (
            <div className="health" onClick={() => setPage('workspace')} title="Workspace">
              <span className={'dot ' + (sync.phase !== 'connected' ? 'warn' : sync.state === 'online' ? 'pass' : sync.state === 'error' ? 'fail' : 'warn')} />
              <span>{sync.phase !== 'connected' ? 'Sign in' : !canEdit ? 'View only' : sync.state === 'offline' ? `Offline${sync.pending ? ` · ${sync.pending}` : ''}` : sync.state === 'syncing' || sync.pending ? 'Syncing' : 'Synced'}</span>
            </div>
          )}
          <div className="health" onClick={() => setPage('checks')} title="Open model checks">
            <span className={'dot ' + health.severity} /><span>{healthLabel}</span>
          </div>
          <button className="btn" onClick={() => void saveProject(false)} title="Ctrl+S">{Icons.save}Save</button>
        </header>
        <main className={page === 'actuals' ? 'content flush' : page === 'studio' ? 'content studio-host' : 'content'} key={page}>{view}</main>
      </div>
      <Advisor />
      {palette && <Palette commands={commands} onClose={() => setPalette(false)} />}
      {toast && <div className={'toast ' + toast.tone} role="status"><Badge sev={toast.tone === 'ok' ? 'pass' : toast.tone === 'warn' ? 'warn' : 'fail'}>{sevLabel(toast.tone === 'ok' ? 'pass' : toast.tone === 'warn' ? 'warn' : 'fail')}</Badge> {toast.text}</div>}
    </div>
  );
}
