import { useEffect, useRef, useState } from 'react';
import { bridge } from '../platform';
import { useAdvisor, type Msg } from './store';
import { splitAdvice } from './context';
import { Markdown } from './markdown';
import logo from '../assets/logo-mark.png';
import { useSync } from '../sync/store';

const I = {
  send: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>,
  stop: <svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>,
  close: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  plus: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
  gear: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>,
  copy: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 012-2h9" /></svg>,
  wide: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" /></svg>,
  clock: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  trash: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>,
  back: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>,
};

const SUGGESTIONS = [
  'Profit in the latest closed month',
  'Cash position and runway',
  'Biggest risks to the plan',
  'Should we hire earlier?',
];

const FOLLOWUPS = ['Explain in more detail', 'Show as a table', 'What should we do?'];

function Diagnose() {
  const [steps, setSteps] = useState<{ name: string; ok: boolean; detail: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setSteps(null);
    const r = await bridge.exa.diagnose();
    setBusy(false);
    setSteps(r.ok ? r.steps : [{ name: 'Check', ok: false, detail: r.message }]);
  };
  return (
    <div className="exa-diag">
      <button className="link" disabled={busy} onClick={() => void run()}>{busy ? 'Checking…' : 'Diagnose connection'}</button>
      {steps && <ul>{steps.map((s) => <li key={s.name} className={s.ok ? 'ok' : 'bad'}><b>{s.ok ? '✓' : '✕'} {s.name}</b><span>{s.detail}</span></li>)}</ul>}
    </div>
  );
}

function Bubble({ m, onRetry }: { m: Msg; onRetry: () => void }) {
  if (m.role === 'user') return <div className="exa-msg user"><div className="bubble">{m.content}</div></div>;
  const { facts, advice } = splitAdvice(m.content);
  const streaming = m.status === 'streaming';
  return (
    <div className="exa-msg bot">
      <div className="bubble">
        {facts ? <Markdown text={facts} /> : streaming && advice === null ? <div className="typing"><i /><i /><i /></div> : null}
        {advice !== null && (
          <div className="advice">
            <div className="advice-h"><span>ADVICE</span><em>for management consideration</em></div>
            {advice ? <Markdown text={advice} /> : <div className="typing"><i /><i /><i /></div>}
            <div className="advice-f">Advisory only. Not professional financial, legal or tax advice.</div>
          </div>
        )}
        {m.status === 'stopped' && <div className="exa-note">Stopped.</div>}
        {m.finish === 'length' && <div className="exa-note">Answer was cut short. Ask for the rest.</div>}
        {m.status === 'error' && (
          <>
            <div className="exa-err">{m.error}<button className="link" onClick={onRetry}>Retry</button></div>
            {m.errorCode === 'network' && <Diagnose />}
          </>
        )}
      </div>
      {m.status !== 'streaming' && m.content && (
        <div className="exa-meta"><span>{m.meta}</span>
          <button title="Copy" onClick={() => void navigator.clipboard?.writeText(m.content.replace('[[ADVICE]]', '\nADVICE:\n'))}>{I.copy}</button></div>
      )}
    </div>
  );
}

function Settings({ onDone }: { onDone: () => void }) {
  const { status, refresh, setStatus } = useAdvisor();
  const [pass, setPass] = useState(''); const [pass2, setPass2] = useState('');
  const [key, setKey] = useState(''); const [model, setModel] = useState('exa-sage'); const [newPass, setNewPass] = useState('');
  const [msg, setMsg] = useState<{ t: string; tone: 'ok' | 'bad' } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (status) setModel(status.model); }, [status?.model]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!status) return <div className="exa-body pad"><div className="muted">Loading…</div></div>;

  const run = async (fn: () => Promise<{ ok: boolean; message?: string; status?: unknown }>, okText: string) => {
    setBusy(true); setMsg(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) { if (r.status) setStatus(r.status as never); setMsg({ t: okText, tone: 'ok' }); return true; }
    setMsg({ t: r.message ?? 'Failed.', tone: 'bad' }); return false;
  };
  const models = (
    <select className="sel" value={model} onChange={(e) => setModel(e.target.value)}>
      <option value="exa-swift">exa-swift: fastest, lowest cost</option>
      <option value="exa-sage">exa-sage: everyday (recommended)</option>
      <option value="exa-apex">exa-apex: deepest reasoning</option>
    </select>
  );
  const Msg = msg && <div className={'exa-form-msg ' + msg.tone}>{msg.t}</div>;

  if (!status.adminSet) {
    const mismatch = pass2 !== '' && pass !== pass2;
    return (
      <div className="exa-body pad">
        <h4>Set up Exa Advisor</h4>
        <div className="exa-form">
          <label>Exa API key<input className="in" type="password" autoComplete="off" spellCheck={false} placeholder="exa_sk_…" value={key} onChange={(e) => setKey(e.target.value)} /></label>
          <label>Model{models}</label>
          <label>Admin passcode<input className="in" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="At least 8 characters" /></label>
          <label>Confirm passcode<input className="in" type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></label>
          {mismatch && <div className="exa-form-msg bad">Passcodes do not match.</div>}
          {Msg}
          <button className="btn primary" disabled={busy || !key || pass.length < 8 || pass !== pass2}
            onClick={async () => { if (await run(() => bridge.exa.setup({ passcode: pass, apiKey: key.trim(), model }), 'Exa Advisor is ready.')) { setKey(''); setPass(''); setPass2(''); onDone(); } }}>Save and enable</button>
          <div className="exa-fine">The key is encrypted and hidden after saving.</div>
          {!status.encryptionAvailable && <div className="exa-form-msg bad">Secure storage is not available on this PC. The key cannot be saved.</div>}
        </div>
      </div>
    );
  }

  const head = (
    <div className="exa-statusrow">
      <span className={'dot ' + (status.configured ? 'pass' : 'warn')} />
      <b>{status.configured ? 'Connected' : 'No key saved'}</b>
      {status.configured && <span className="muted">{status.keyHint} · {status.model}</span>}
    </div>
  );

  if (!status.unlocked) {
    return (
      <div className="exa-body pad">
        <h4>Exa Advisor settings</h4>
        {head}
        <div className="exa-form">
          <label>Admin passcode<input className="in" type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && pass) void run(() => bridge.exa.unlock(pass), 'Signed in.').then(() => setPass('')); }} /></label>
          {status.lockedForSeconds > 0 && <div className="exa-form-msg bad">Too many attempts. Try again in {status.lockedForSeconds}s.</div>}
          {Msg}
          <button className="btn primary" disabled={busy || !pass} onClick={() => void run(() => bridge.exa.unlock(pass), 'Signed in.').then(() => setPass(''))}>Sign in</button>
        </div>
      </div>
    );
  }

  return (
    <div className="exa-body pad">
      <h4>Exa Advisor settings</h4>
      {head}
      <div className="exa-form">
        <label>Replace API key<input className="in" type="password" autoComplete="off" spellCheck={false} placeholder="Leave blank to keep the current key" value={key} onChange={(e) => setKey(e.target.value)} /></label>
        <label>Model{models}</label>
        <label>New admin passcode<input className="in" type="password" autoComplete="new-password" placeholder="Leave blank to keep" value={newPass} onChange={(e) => setNewPass(e.target.value)} /></label>
        {Msg}
        <div className="row wrap">
          <button className="btn primary" disabled={busy} onClick={async () => { if (await run(() => bridge.exa.save({ apiKey: key.trim() || undefined, model, newPasscode: newPass || undefined }), 'Saved.')) { setKey(''); setNewPass(''); } }}>Save</button>
          <button className="btn" disabled={busy || !status.configured} onClick={() => void run(async () => { const r = await bridge.exa.test(); return r.ok ? { ok: true } : r; }, 'Connection works.')}>Test connection</button>
          <button className="btn danger" disabled={busy || !status.configured} onClick={() => void run(() => bridge.exa.removeKey(), 'Key removed.')}>Remove key</button>
          <button className="btn ghost" onClick={async () => { await bridge.exa.lock(); await refresh(); }}>Lock</button>
        </div>
        <Diagnose />
        <div className="exa-fine">Questions and a financial summary are sent to Exa.</div>
      </div>
    </div>
  );
}

function History() {
  const { history, historyScope, historyKind, saveFailed, refreshHistory, openChat, deleteChat, chatId } = useAdvisor();
  const role = useSync((s) => s.org?.role);
  const admin = historyKind === 'workspace' && (role === 'owner' || role === 'admin');
  useEffect(() => { void refreshHistory(); }, [refreshHistory]);
  const when = (iso: string) => { const d = new Date(iso); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' }); };
  return (
    <div className="exa-body">
      {admin && <div className="seg" style={{ alignSelf: 'flex-start' }}>{(['mine', 'all'] as const).map((k) => <button key={k} className={historyScope === k ? 'on' : ''} onClick={() => void refreshHistory(k)}>{k === 'mine' ? 'Mine' : 'Everyone'}</button>)}</div>}
      {history.length === 0 ? <div className="exa-empty"><span className="muted">No saved chats</span></div> : (
        <div className="hist">{history.map((c) => (
          <div key={c.id} className={'hist-row' + (c.id === chatId ? ' on' : '')}>
            <button onClick={() => void openChat(c.id)}><b>{c.title}</b><span>{when(c.updatedAt)}{c.mine === false ? ' · other member' : ''}</span></button>
            {(c.mine !== false || admin) && <button className="icon" title="Delete" onClick={() => void deleteChat(c.id)}>{I.trash}</button>}
          </div>
        ))}</div>
      )}
      <div className="exa-fine center" style={{ marginTop: 'auto' }}>{saveFailed ? 'Chats are not being saved' : historyKind === 'workspace' ? 'Saved in the workspace' : 'Saved on this PC, encrypted'}</div>
    </div>
  );
}

export function Advisor() {
  const { open, view, messages, busy, status, expanded, toggleExpanded, setOpen, setView, send, stop, retry, clear, refresh } = useAdvisor();
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, open, view]);
  useEffect(() => { if (open && view === 'chat') taRef.current?.focus(); }, [open, view]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && open) setOpen(false); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, setOpen]);
  useEffect(() => {
    const t = taRef.current; if (!t) return;
    t.style.height = 'auto'; t.style.height = Math.min(120, t.scrollHeight) + 'px';
  }, [text, open, view]);

  const ready = !!status?.configured;
  const submit = (q: string) => { if (!q.trim() || busy || !ready) return; stick.current = true; setText(''); void send(q); };

  return (
    <>
      <button className={'exa-fab' + (open ? ' open' : '')} onClick={() => setOpen(!open)} aria-label="Exa Advisor" title="Exa Advisor">
        {open ? I.close : <img src={logo} alt="" />}
      </button>
      {open && (
        <section className={'exa-panel' + (expanded ? ' wide' : '')} role="dialog" aria-label="Exa Advisor">
          <header className="exa-head">
            {view !== 'chat'
              ? <button className="icon" onClick={() => { setView('chat'); void refresh(); }} title="Back">{I.back}</button>
              : <img src={logo} alt="" className="exa-logo" />}
            <div className="exa-title"><b>{view === 'settings' ? 'Settings' : view === 'history' ? 'History' : 'Exa Advisor'}</b>
              {view === 'chat' && <span><i className={'dot ' + (ready ? 'pass' : 'warn')} />{ready ? status?.model : 'Not set up'}</span>}</div>
            <div className="spacer" />
            {view === 'chat' && messages.length > 0 && <button className="icon" onClick={clear} title="New chat">{I.plus}</button>}
            {view === 'chat' && <button className="icon" onClick={() => setView('history')} title="History">{I.clock}</button>}
            {view === 'chat' && <button className="icon" onClick={toggleExpanded} title={expanded ? 'Narrow' : 'Widen'}>{I.wide}</button>}
            {view === 'chat' && <button className="icon" onClick={() => setView('settings')} title="Settings">{I.gear}</button>}
            <button className="icon" onClick={() => setOpen(false)} title="Close">{I.close}</button>
          </header>

          {view === 'settings' ? <Settings onDone={() => setView('chat')} /> : view === 'history' ? <History /> : (
            <>
              <div className="exa-body" ref={listRef} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
                {!ready ? (
                  <div className="exa-empty">
                    <b>{status?.adminSet ? 'Exa Advisor is not connected' : 'Exa Advisor is not set up'}</b>
                    <span className="muted">{status?.adminSet ? 'An administrator must add the API key.' : 'An administrator must add the API key to begin.'}</span>
                    <button className="btn primary" onClick={() => setView('settings')}>{status?.adminSet ? 'Admin sign in' : 'Set up'}</button>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="exa-empty">
                    <img src={logo} alt="" className="exa-hero" />
                    <b>Exa Advisor</b>
                    <div className="chips">{SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => submit(s)}>{s}</button>)}</div>
                  </div>
                ) : (
                  <>
                    {messages.map((m) => <Bubble key={m.id} m={m} onRetry={retry} />)}
                    {!busy && messages.length > 0 && messages[messages.length - 1].role === 'assistant' && messages[messages.length - 1].status === 'done' && (
                      <div className="followups">{FOLLOWUPS.map((f) => <button key={f} className="chip sm" onClick={() => submit(f)}>{f}</button>)}</div>
                    )}
                  </>
                )}
              </div>
              <footer className="exa-foot">
                <div className="exa-composer">
                  <textarea ref={taRef} rows={1} value={text} disabled={!ready} placeholder={ready ? 'Ask about profit, cash, risks or decisions' : 'Not set up'}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(text); } }} />
                  {busy
                    ? <button className="send stop" onClick={stop} title="Stop">{I.stop}</button>
                    : <button className="send" disabled={!ready || !text.trim()} onClick={() => submit(text)} title="Send">{I.send}</button>}
                </div>
                <div className="exa-fine center">Uses this app's data. Verify before acting.</div>
              </footer>
            </>
          )}
        </section>
      )}
    </>
  );
}
