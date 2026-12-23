import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './ui/App';
import { normalizeProject, useApp } from './state/store';
import { bridge } from './platform';
import { useSync } from './sync/store';
import './styles.css';

class Boundary extends React.Component<{ children: React.ReactNode }, { err?: Error }> {
  state: { err?: Error } = {};
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ padding: 40, maxWidth: 640 }}>
        <h2>Something went wrong</h2>
        <p className="muted">Your last autosaved work is safe on this PC. Restart the app. If this repeats, send the message below to your administrator.</p>
        <pre style={{ whiteSpace: 'pre-wrap', color: '#c0706a' }}>{this.state.err.message}</pre>
      </div>
    );
  }
}

async function boot() {
  const info = await bridge.appInfo();
  useApp.getState().setMeta({ user: info.user, version: info.version });
  try {
    const saved = await bridge.autosaveRead();
    if (saved) useApp.setState({ project: normalizeProject(JSON.parse(saved)) });
  } catch { /* corrupt autosave: start from the demonstration case */ }

  // Debounced autosave of the working project after every change.
  let t: ReturnType<typeof setTimeout> | undefined;
  useApp.subscribe((s, prev) => {
    if (s.project === prev.project) return;
    clearTimeout(t);
    t = setTimeout(() => { void bridge.autosaveWrite(JSON.stringify(useApp.getState().project)); }, 600);
  });
  useApp.subscribe((s) => { void bridge.setTitle(`Openwist Management Dashboard — ${s.project.name}${s.dirtySinceFileSave ? ' •' : ''}`); });

  void useSync.getState().init();
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Boundary><App /></Boundary></React.StrictMode>);
}
void boot();
