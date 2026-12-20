// Thin wrapper over the Electron bridge, with browser fallbacks so the UI can also run in a plain browser (npm run dev:web).
export interface OwmBridge {
  exa: ExaBridge;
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
export interface ExaStatus { adminSet: boolean; configured: boolean; model: string; keyHint: string; unlocked: boolean; encryptionAvailable: boolean; lockedForSeconds: number }
export type ExaResult<T = object> = ({ ok: true } & T) | { ok: false; code: string; message: string; retryAfter?: number };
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
const fallback: OwmBridge = {
  exa: fallbackExa,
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
