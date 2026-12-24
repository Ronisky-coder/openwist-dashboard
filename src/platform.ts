// Thin wrapper over the Electron bridge, with browser fallbacks so the UI can also run in a plain browser (npm run dev:web).
export interface OwmBridge {
  exa: ExaBridge;
  sync: SyncBridge;
  secure: SecureBridge;
  chats: ChatsBridge;
  appInfo(): Promise<{ version: string; user: string; platform: string; userData?: string }>;
  autosaveWrite(text: string): Promise<boolean>;
  autosaveRead(): Promise<string | null>;
  openProject(): Promise<{ path: string; text: string } | null>;
  saveProject(filePath: string | null, text: string, suggestedName: string): Promise<string | null>;
  saveBinary(o: { defaultName: string; filters: { name: string; extensions: string[] }[]; data: Uint8Array }): Promise<string | null>;
  openBinary(o: { filters: { name: string; extensions: string[] }[]; title?: string }): Promise<{ path: string; name: string; data: Uint8Array } | null>;
  exportPdf(o: { html: string; defaultName: string }): Promise<string | null>;
  reveal(p: string): Promise<void>;
  setTitle(t: string): Promise<void>;
}
export interface ExaStatus { syncConfigured?: boolean; adminSet: boolean; configured: boolean; model: string; keyHint: string; unlocked: boolean; encryptionAvailable: boolean; lockedForSeconds: number }
export type ExaResult<T = object> = ({ ok: true } & T) | { ok: false; code: string; message: string; retryAfter?: number };
export interface SyncConfig { url: string; publishableKey: string }
export interface SyncBridge {
  getConfig(): Promise<ExaResult<{ config: SyncConfig | null }>>;
  saveConfig(a: { url: string; publishableKey: string; newPasscode?: string }): Promise<ExaResult<{ status: ExaStatus }>>;
  clearConfig(): Promise<ExaResult<{ status: ExaStatus }>>;
}
export interface SecureBridge {
  get(name: string): Promise<ExaResult<{ value: string | null }>>;
  set(name: string, value: string): Promise<ExaResult<{ stored: boolean }>>;
  remove(name: string): Promise<ExaResult<object>>;
}
export interface ChatsBridge { load(): Promise<ExaResult<{ text: string | null; encryption: boolean }>>; save(text: string): Promise<ExaResult<object>> }
export interface ExaBridge {
  status(): Promise<ExaResult<{ status: ExaStatus }>>;
  setup(a: { passcode: string; apiKey: string; model: string }): Promise<ExaResult<{ status: ExaStatus }>>;
  unlock(passcode: string): Promise<ExaResult<{ status: ExaStatus }>>;
  lock(): Promise<ExaResult<{ status: ExaStatus }>>;
  save(a: { apiKey?: string; model?: string; newPasscode?: string }): Promise<ExaResult<{ status: ExaStatus }>>;
  removeKey(): Promise<ExaResult<{ status: ExaStatus }>>;
  test(): Promise<ExaResult<{ models: string[] }>>;
  diagnose(): Promise<ExaResult<{ steps: { name: string; ok: boolean; detail: string }[] }>>;
  chat(requestId: string, messages: { role: 'system' | 'user' | 'assistant'; content: string }[], maxTokens?: number): Promise<ExaResult<{ usage: unknown; finishReason: string | null }>>;
  cancel(requestId: string): Promise<void>;
  onChunk(cb: (p: { requestId: string; delta: string }) => void): () => void;
}
declare global { interface Window { owm?: Partial<OwmBridge> & { exa?: ExaBridge } } }

const LS_KEY = 'owm-working-project';
const download = (name: string, data: BlobPart, type: string) => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
const pickFile = (accept: string): Promise<File | null> =>
  new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept;
    i.onchange = () => resolve(i.files?.[0] ?? null);
    i.click();
  });

const webOnly = { ok: false as const, code: 'web', message: 'Exa Advisor is available in the desktop app.' };
const fallbackExa: ExaBridge = {
  status: async () => ({ ok: true, status: { adminSet: false, configured: false, model: 'exa-sage', keyHint: '', unlocked: false, encryptionAvailable: false, lockedForSeconds: 0 } }),
  setup: async () => webOnly, unlock: async () => webOnly, lock: async () => webOnly, save: async () => webOnly, removeKey: async () => webOnly, test: async () => webOnly, diagnose: async () => webOnly,
  chat: async () => webOnly, cancel: async () => {}, onChunk: () => () => {},
};
const mem = new Map<string, string>();
const fallback: OwmBridge = {
  exa: fallbackExa,
  sync: { getConfig: async () => ({ ok: true, config: (() => { try { const c = localStorage.getItem('owm-sync-config'); return c ? JSON.parse(c) : null; } catch { return null; } })() }), saveConfig: async (a) => { try { localStorage.setItem('owm-sync-config', JSON.stringify({ url: a.url, publishableKey: a.publishableKey })); } catch { /* ignore */ } return { ok: true, status: (await fallbackExa.status() as never as { status: ExaStatus }).status }; }, clearConfig: async () => { localStorage.removeItem('owm-sync-config'); return { ok: true, status: (await fallbackExa.status() as never as { status: ExaStatus }).status }; } },
  secure: { get: async (n) => ({ ok: true, value: mem.get(n) ?? null }), set: async (n, v) => { mem.set(n, v); return { ok: true, stored: false }; }, remove: async (n) => { mem.delete(n); return { ok: true }; } },
  chats: { load: async () => ({ ok: true, text: (() => { try { return localStorage.getItem('owm-chats'); } catch { return null; } })(), encryption: false }), save: async (t) => { try { localStorage.setItem('owm-chats', t); } catch { /* ignore */ } return { ok: true }; } },
  appInfo: async () => ({ version: 'web', user: 'user', platform: 'web' }),
  autosaveWrite: async (t) => { try { localStorage.setItem(LS_KEY, t); } catch { /* quota */ } return true; },
  autosaveRead: async () => { try { return localStorage.getItem(LS_KEY); } catch { return null; } },
  openProject: async () => { const f = await pickFile('.owm,.json'); return f ? { path: f.name, text: await f.text() } : null; },
  saveProject: async (p, text, name) => { download(p || name, text, 'application/json'); return p || name; },
  saveBinary: async ({ defaultName, data }) => { download(defaultName, data as BlobPart, 'application/octet-stream'); return defaultName; },
  openBinary: async ({ filters }) => {
    const f = await pickFile(filters.flatMap((x) => x.extensions.map((e) => '.' + e)).join(','));
    return f ? { path: f.name, name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : null;
  },
  exportPdf: async ({ html, defaultName }) => { download(defaultName.replace(/\.pdf$/, '.html'), html, 'text/html'); return defaultName; },
  reveal: async () => {},
  setTitle: async (t) => { document.title = t; },
};

const injected = typeof window !== 'undefined' ? window.owm : undefined;
export const bridge: OwmBridge = { ...fallback, ...(injected ?? {}) } as OwmBridge;
export const isDesktop = !!injected;
