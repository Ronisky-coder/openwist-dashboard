import { create } from 'zustand';
import { bridge, type ExaStatus } from '../platform';
import { useApp } from '../state/store';
import { buildContext, snapshot, SYSTEM_PROMPT, trimHistory } from './context';
import { uid } from '../engine/format';

export interface Msg {
  id: string; role: 'user' | 'assistant'; content: string;
  status: 'streaming' | 'done' | 'error' | 'stopped'; error?: string; finish?: string | null;
  meta?: string; // e.g. "Base · data as of 14:32"
}
interface AdvisorState {
  open: boolean; view: 'chat' | 'settings';
  messages: Msg[]; busy: boolean; requestId: string | null;
  status: ExaStatus | null;
  setOpen(o: boolean): void; setView(v: 'chat' | 'settings'): void;
  refresh(): Promise<ExaStatus | null>; setStatus(s: ExaStatus): void;
  send(text: string): Promise<void>; stop(): void; retry(): void; clear(): void;
  append(requestId: string, delta: string): void;
}

const hhmm = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const useAdvisor = create<AdvisorState>((set, get) => ({
  open: false, view: 'chat', messages: [], busy: false, requestId: null, status: null,
  setOpen: (open) => { set({ open }); if (open) void get().refresh(); },
  setView: (view) => set({ view }),
  setStatus: (status) => set({ status }),
  refresh: async () => {
    const r = await bridge.exa.status();
    if (r.ok) { set({ status: r.status }); return r.status; }
    return null;
  },
  append: (requestId, delta) => set((s) => (s.requestId !== requestId ? s : {
    messages: s.messages.map((m, i) => (i === s.messages.length - 1 && m.role === 'assistant' ? { ...m, content: m.content + delta } : m)),
  })),
  send: async (text) => {
    const q = text.trim();
    if (!q || get().busy) return;
    const st = get();
    const history = st.messages.filter((m) => m.status === 'done' || m.status === 'stopped').filter((m) => m.content.trim()).map((m) => ({ role: m.role, content: m.content }));
    const app = useApp.getState();
    const snap = snapshot(app.project);
    const now = new Date();
    const system = `${SYSTEM_PROMPT}\n\n${buildContext(snap, now)}`;
    const msgs = [{ role: 'system' as const, content: system }, ...trimHistory([...history, { role: 'user' as const, content: q }])];
    const requestId = uid();
    set({
      busy: true, requestId,
      messages: [...st.messages, { id: uid(), role: 'user', content: q, status: 'done' }, { id: requestId, role: 'assistant', content: '', status: 'streaming', meta: `${snap.model.scenario} · data as of ${hhmm()}` }],
    });
    const r = await bridge.exa.chat(requestId, msgs);
    set((s) => ({
      busy: false, requestId: null,
      messages: s.messages.map((m) => {
        if (m.id !== requestId) return m;
        if (r.ok) return { ...m, status: 'done', finish: r.finishReason };
        if (r.code === 'cancelled') return { ...m, status: 'stopped' };
        return { ...m, status: 'error', error: r.message };
      }),
    }));
    if (!r.ok && (r.code === 'invalid_api_key' || r.code === 'not_configured')) void get().refresh();
  },
  stop: () => { const id = get().requestId; if (id) void bridge.exa.cancel(id); },
  retry: () => {
    const msgs = get().messages;
    const last = msgs[msgs.length - 1];
    const prev = msgs[msgs.length - 2];
    if (!last || last.status !== 'error' || !prev || prev.role !== 'user') return;
    set({ messages: msgs.slice(0, -2) });
    void get().send(prev.content);
  },
  clear: () => { get().stop(); set({ messages: [], busy: false, requestId: null }); },
}));

// One subscription for the life of the app: streamed text from the main process.
bridge.exa.onChunk((p) => useAdvisor.getState().append(p.requestId, p.delta));
