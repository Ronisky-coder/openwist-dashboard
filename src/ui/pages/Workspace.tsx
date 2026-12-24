import { useEffect, useState } from 'react';
import { bridge } from '../../platform';
import { useSync } from '../../sync/store';
import { Badge, Card, PageTitle } from '../components/ui';
import type { Role } from '../../sync/supabase';
import { DEFAULT_WORKSPACE_URL } from '../../config';

const ROLES: Role[] = ['owner', 'admin', 'editor', 'viewer'];
const ago = (iso: string | null) => { if (!iso) return '—'; const s = Math.round((Date.now() - Date.parse(iso)) / 1000); return s < 10 ? 'just now' : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };

function Connect() {
  const init = useSync((s) => s.init);
  const [adminSet, setAdminSet] = useState<boolean | null>(null);
  const [f, setF] = useState({ url: DEFAULT_WORKSPACE_URL, key: '', pass: '' });
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { void bridge.exa.status().then((r) => r.ok && setAdminSet(r.status.adminSet)); }, []);
  const save = async () => {
    setBusy(true); setMsg('');
    if (adminSet) { const u = await bridge.exa.unlock(f.pass); if (!u.ok) { setMsg(u.message); setBusy(false); return; } }
    const r = await bridge.sync.saveConfig({ url: f.url, publishableKey: f.key, newPasscode: adminSet ? undefined : f.pass });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    setF({ url: DEFAULT_WORKSPACE_URL, key: '', pass: '' }); await init();
  };
  return (
    <Card title="Connect a workspace" className="ws-card">
      <div className="ws-form">
        <label><span>Project URL</span><input className="in" placeholder="https://xxxxxxxxxxxxxxxxxxxx.supabase.co" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} spellCheck={false} /></label>
        <label><span>Publishable key</span><input className="in" type="password" autoComplete="off" placeholder="sb_publishable_…" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} spellCheck={false} /></label>
        <label><span>{adminSet ? 'Admin passcode' : 'New admin passcode'}</span><input className="in" type="password" autoComplete="off" placeholder={adminSet ? '' : 'At least 8 characters'} value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} /></label>
        {msg && <div className="exa-form-msg bad">{msg}</div>}
        <button className="btn primary" disabled={busy || !f.url || !f.key || f.pass.length < 8} onClick={() => void save()}>Connect</button>
      </div>
    </Card>
  );
}

function SignIn() {
  const { signIn, signUp, busy, error, notice } = useSync();
  const [mode, setMode] = useState<'in' | 'up'>('in'); const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const go = () => (mode === 'in' ? signIn(email, pw) : signUp(email, pw));
  return (
    <Card className="ws-card">
      <div className="seg" style={{ marginBottom: 14 }}><button className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>Sign in</button><button className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>Create account</button></div>
      <div className="ws-form">
        <label><span>Email</span><input className="in" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label><span>Password</span><input className="in" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && email && pw) void go(); }} /></label>
        {error && <div className="exa-form-msg bad">{error}</div>}{notice && <div className="exa-form-msg ok">{notice}</div>}
        <button className="btn primary" disabled={busy || !email || pw.length < 8} onClick={() => void go()}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </div>
    </Card>
  );
}

function Setup() {
  const { phase, orgs, createOrg, chooseOrg, busy, error, signOut } = useSync();
  const [name, setName] = useState('');
  return (
    <Card title={phase === 'choose-org' ? 'Choose a workspace' : 'No workspace yet'} className="ws-card">
      {phase === 'choose-org' ? (
        <div className="hist">{orgs.map((o) => <div className="hist-row" key={o.id}><button onClick={() => void chooseOrg(o.id)}><b>{o.name}</b><span>{o.role}</span></button></div>)}</div>
      ) : (
        <div className="ws-form">
          <div className="muted" style={{ fontSize: 12.5 }}>Ask an admin to invite you, or create one.</div>
          <label><span>Workspace name</span><input className="in" value={name} onChange={(e) => setName(e.target.value)} /></label>
          {error && <div className="exa-form-msg bad">{error}</div>}
          <button className="btn primary" disabled={busy || !name.trim()} onClick={() => void createOrg(name.trim())}>Create workspace</button>
        </div>
      )}
      <button className="link" style={{ marginTop: 14 }} onClick={() => void signOut()}>Sign out</button>
    </Card>
  );
}

function Decision() {
  const { decision, resolve, busy, error, org } = useSync();
  if (!decision) return null;
  const copy = decision.kind === 'adopt' ? { t: `${org?.name} has data`, p: 'Use it on this PC. The data on this PC will be replaced.', a: 'Use workspace data' }
    : decision.kind === 'seed' ? { t: `${org?.name} is empty`, p: 'Upload this PC\'s data to start it.', a: 'Upload this PC\'s data' } : { t: `${org?.name} is empty`, p: 'Nothing to show yet.', a: '' };
  return (
    <Card title={copy.t} className="ws-card">
      <div className="muted" style={{ marginBottom: 14 }}>{copy.p}</div>
      {error && <div className="exa-form-msg bad" style={{ marginBottom: 10 }}>{error}</div>}
      <div className="row">{copy.a && <button className="btn primary" disabled={busy} onClick={() => void resolve(decision.kind === 'adopt' ? 'adopt' : 'seed')}>{copy.a}</button>}<button className="btn ghost" disabled={busy} onClick={() => void resolve('cancel')}>Cancel</button></div>
    </Card>
  );
}

function Connected() {
  const s = useSync(); const org = s.org!; const admin = org.role === 'owner' || org.role === 'admin';
  const [inv, setInv] = useState({ email: '', role: 'editor' as 'admin' | 'editor' | 'viewer' });
  const stateTone = s.state === 'online' ? 'pass' : s.state === 'offline' || s.state === 'syncing' ? 'warn' : 'fail';
  const stateText = s.state === 'online' ? 'Synced' : s.state === 'syncing' ? 'Syncing' : s.state === 'offline' ? 'Offline' : 'Error';
  return (
    <>
      <div className="grid g3 mb">
        <div className="card kpi"><div className="label">Workspace</div><div className="value" style={{ fontSize: 20 }}>{org.name}</div><div className="delta">{s.user?.email} · {org.role}</div></div>
        <div className="card kpi"><div className="label">Status</div><div className="value" style={{ fontSize: 20 }}><Badge sev={stateTone}>{stateText}</Badge></div><div className="delta">{s.pending ? `${s.pending} change${s.pending > 1 ? 's' : ''} waiting` : 'Up to date'} · {ago(s.lastSync)}{s.detail ? ` · ${s.detail}` : ''}</div></div>
        <div className="card kpi"><div className="label">Actions</div><div className="row" style={{ marginTop: 8 }}><button className="btn" disabled={s.busy} onClick={() => void s.syncNow()}>Sync now</button><button className="btn ghost" onClick={() => void s.signOut()}>Sign out</button></div></div>
      </div>
      {s.error && <div className="exa-form-msg bad mb">{s.error}</div>}
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <Card title="Members">
          <table className="plain mem"><thead><tr><th>Email</th><th>Role</th><th /></tr></thead><tbody>
            {s.members.map((m) => (
              <tr key={m.user_id}><td>{m.email}{m.user_id === s.user?.id && <span className="faint"> (you)</span>}</td>
                <td>{admin && m.user_id !== s.user?.id ? <select className="sel cap-in" style={{ width: 110 }} value={m.role} onChange={(e) => void s.setRole(m.user_id, e.target.value as Role)}>{ROLES.filter((r) => org.role === 'owner' || r !== 'owner').map((r) => <option key={r}>{r}</option>)}</select> : m.role}</td>
                <td className="r">{(admin && m.user_id !== s.user?.id) || m.user_id === s.user?.id ? <button className="mini" onClick={() => void s.removeMember(m.user_id)}>{m.user_id === s.user?.id ? 'Leave' : 'Remove'}</button> : null}</td></tr>
            ))}
          </tbody></table>
          {s.invites.length > 0 && <><div className="st-label mt">Invited</div><table className="plain"><tbody>{s.invites.map((i) => <tr key={i.email}><td>{i.email}</td><td className="muted">{i.role}</td><td className="r"><button className="mini" onClick={() => void s.cancelInvite(i.email)}>Cancel</button></td></tr>)}</tbody></table></>}
          {admin && (
            <div className="row mt" style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 12 }}>
              <input className="in" type="email" placeholder="Email to invite" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} />
              <select className="sel" style={{ width: 110 }} value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value as typeof inv.role })}><option>admin</option><option>editor</option><option>viewer</option></select>
              <button className="btn primary" disabled={s.busy || !inv.email.includes('@')} onClick={() => void s.invite(inv.email, inv.role).then(() => setInv({ ...inv, email: '' }))}>Invite</button>
            </div>
          )}
        </Card>
        <Card title="Roles">
          <table className="plain"><tbody>
            <tr><td><b>Owner, admin</b></td><td className="muted">Edit everything, manage members, read all chats</td></tr>
            <tr><td><b>Editor</b></td><td className="muted">Edit data and generate reports</td></tr>
            <tr><td><b>Viewer</b></td><td className="muted">Read only</td></tr>
          </tbody></table>
          {s.conflicts.length > 0 && <><div className="st-label mt">Replaced by newer edits</div><table className="plain"><tbody>{s.conflicts.slice(0, 5).map((c, i) => <tr key={i}><td>{c.what}</td><td className="r muted">{ago(c.ts)}</td></tr>)}</tbody></table></>}
        </Card>
      </div>
    </>
  );
}

export function WorkspacePage() {
  const { phase, org } = useSync();
  return (
    <>
      <PageTitle title="Workspace" />
      {phase === 'off' && <Connect />}
      {phase === 'signed-out' && <SignIn />}
      {(phase === 'no-org' || phase === 'choose-org') && <Setup />}
      {phase === 'decision' && <Decision />}
      {phase === 'connecting' && <div className="muted">Connecting…</div>}
      {phase === 'connected' && <Connected />}
    </>
  );
}
