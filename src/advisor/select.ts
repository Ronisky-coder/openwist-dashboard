import { bridge } from '../platform';
import { useSync } from '../sync/store';
import { LocalChatStore, WorkspaceChatStore, type ChatStore } from './chatStore';

export const localChats = new LocalChatStore({
  load: async () => { const r = await bridge.chats.load(); return r.ok ? r.text : null; },
  save: async (t) => (await bridge.chats.save(t)).ok,
});
let cached: { key: string; store: ChatStore } | null = null;

/** Chats go to the shared workspace when connected, otherwise to an encrypted file on this PC. */
export function getChatStore(): ChatStore {
  const s = useSync.getState();
  if (s.phase === 'connected' && s.org && s.user && s.ws?.client) {
    const key = `${s.org.id}:${s.user.id}`;
    if (cached?.key !== key) cached = { key, store: new WorkspaceChatStore(s.ws.client, s.org.id, s.user.id) };
    return cached.store;
  }
  return localChats;
}
