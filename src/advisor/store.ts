import { create } from 'zustand';
import { bridge, type ExaStatus } from '../platform';
import { useApp } from '../state/store';
import { buildContext, snapshot, SYSTEM_PROMPT, trimHistory } from './context';
import { askExa, type AskHandle } from './chat';
import { getChatStore } from './select';
import type { StoredChat } from './chatStore';
import { uid } from '../engine/format';

export interface Msg {
  id: string; role: 'user' | 'assistant'; content: string;
  status: 'streaming' | 'done' | 'error' | 'stopped'; error?: string; errorCode?: string; finish?: string | null;
  meta?: string; // e.g. "Base · data as of 14:32"
}
interface AdvisorState {
  chatId: string | null; history: StoredChat[]; historyScope: 'mine' | 'all'; historyKind: 'local' | 'workspace'; saveFailed: boolean;
  refreshHistory(scope?: 'mine' | 'all'): Promise<void>; openChat(id: string): Promise<void>; deleteChat(id: string): Promise<void>;
  open: boolean; view: 'chat' | 'settings' | 'history'; expanded: boolean; toggleExpanded(): void;
  messages: Msg[]; busy: boolean; requestId: string | null;
  status: ExaStatus | null;
  setOpen(o: boolean): void; setView(v: 'chat' | 'settings' | 'history'): void;
  refresh(): Promise<ExaStatus | null>; setStatus(s: ExaStatus): void;
  send(text: string): Promise<void>; stop(): void; retry(): void; clear(): void;
  setText(requestId: string, text: string): void;
}

let handle: AskHandle | null = null;
const hhmm = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const useAdvisor = create<AdvisorState>((set, get) => ({
  chatId: null, history: [], historyScope: 'mine', historyKind: 'local', saveFailed: false,
  refreshHistory: async (scope) => {
    const sc = scope ?? get().historyScope; const store = getChatStore();
    try { const history = await store.list(sc); set({ history, historyScope: sc, historyKind: store.kind, saveFailed: false }); } catch { set({ history: [], historyKind: store.kind, saveFailed: true }); }
  },
  openChat: async (id) => {
    const store = getChatStore();
    try { const m = await store.load(id); set({ chatId: id, view: 'chat', messages: m.map((x) => ({ id: x.id, role: x.role, content: x.content, status: 'done' as const, meta: x.meta })) }); } catch { set({ saveFailed: true }); }
  },
  deleteChat: async (id) => { try { await getChatStore().remove(id); } catch { /* shown by list refresh */ } if (get().chatId === id) get().clear(); await get().refreshHistory(); },
  open: false, view: 'chat', expanded: false, toggleExpanded: () => set((s) => ({ expanded: !s.expanded })), messages: [], busy: false, requestId: null, status: null,
  setOpen: (open) => { set({ open }); if (open) void get().refresh(); },
  setView: (view) => set({ view }),
  setStatus: (status) => set({ status }),
  refresh: async () => {
    const r = await bridge.exa.status();
    if (r.ok) { set({ status: r.status }); return r.status; }
    return null;
  },
  setText: (requestId, text) => set((s) => (s.requestId !== requestId ? s : {
    messages: s.messages.map((m) => (m.id === requestId ? { ...m, content: text } : m)),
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
    const userId = uid();
    const store = getChatStore();
    let chatId = st.chatId;
    try { if (!chatId) { chatId = (await store.create(q)).id; set({ chatId }); } await store.append(chatId, [{ id: userId, role: 'user', content: q, ts: new Date().toISOString() }]); set({ saveFailed: false }); } catch { set({ saveFailed: true }); }
    set({
      busy: true, requestId,
      messages: [...st.messages, { id: userId, role: 'user', content: q, status: 'done' }, { id: requestId, role: 'assistant', content: '', status: 'streaming', meta: `${snap.model.scenario} · data as of ${hhmm()}` }],
    });
    handle = askExa(msgs, { onDelta: (_d, full) => get().setText(requestId, full) });
    const r = await handle.promise;
    handle = null;
    set((s) => ({
      busy: false, requestId: null,
      messages: s.messages.map((m) => {
        if (m.id !== requestId) return m;
        if (r.ok) return { ...m, status: 'done', finish: r.finish };
        if (r.code === 'cancelled') return { ...m, status: 'stopped' };
        return { ...m, status: 'error', error: r.error, errorCode: r.code };
      }),
    }));
    const done = get().messages.find((m) => m.id === requestId);
    if (chatId && done && done.content.trim() && (r.ok || r.code === 'cancelled')) { try { await store.append(chatId, [{ id: requestId, role: 'assistant', content: done.content, ts: new Date().toISOString(), meta: done.meta }]); } catch { set({ saveFailed: true }); } }
    if (!r.ok && (r.code === 'invalid_api_key' || r.code === 'not_configured')) void get().refresh();
  },
  stop: () => { handle?.cancel(); },
  retry: () => {
    const msgs = get().messages;
    const last = msgs[msgs.length - 1];
    const prev = msgs[msgs.length - 2];
    if (!last || last.status !== 'error' || !prev || prev.role !== 'user') return;
    set({ messages: msgs.slice(0, -2) });
    void get().send(prev.content);
  },
  clear: () => { get().stop(); set({ messages: [], busy: false, requestId: null, chatId: null }); },
}));

