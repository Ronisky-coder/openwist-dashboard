import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createVault } = require('../electron/vault.cjs');
const { streamChat, validateMessages, parseSSE, listModels, describeNetworkError, diagnose } = require('../electron/exaClient.cjs');

const KEY = 'exa_sk_TESTKEY1234567890abcd';
// Stand-in for Electron safeStorage: reversible "encryption" that is not plaintext.
const fakeSafe = (available = true) => ({
  isEncryptionAvailable: () => available,
  encryptString: (s: string) => Buffer.from([...Buffer.from(s)].map((b) => b ^ 0x5a)),
  decryptString: (b: Buffer) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString(),
});
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'owm-vault-'));

describe('Exa vault: key storage and admin control', () => {
  it('setup stores the key encrypted; status never reveals it', () => {
    const dir = tmp(); let t = 1000;
    const v = createVault({ dir, safeStorage: fakeSafe(), now: () => t });
    expect(v.status()).toMatchObject({ adminSet: false, configured: false });
    v.setup({ passcode: 'correct horse', apiKey: KEY, model: 'exa-sage' });
    const s = v.status();
    expect(s).toMatchObject({ adminSet: true, configured: true, model: 'exa-sage', unlocked: true });
    expect(s.keyHint).toBe('exa_sk_••••abcd');
    expect(JSON.stringify(s)).not.toContain('TESTKEY');
    const onDisk = fs.readFileSync(path.join(dir, 'exa-advisor.json'), 'utf8');
    expect(onDisk).not.toContain('TESTKEY');
    expect(onDisk).not.toContain('correct horse');
    expect(v.getKey()).toBe(KEY);
  });
  it('persists across restarts but starts locked', () => {
    const dir = tmp();
    createVault({ dir, safeStorage: fakeSafe() }).setup({ passcode: 'correct horse', apiKey: KEY });
    const v2 = createVault({ dir, safeStorage: fakeSafe() });
    expect(v2.status()).toMatchObject({ adminSet: true, configured: true, unlocked: false });
    expect(v2.getKey()).toBe(KEY);
  });
  it('refuses setup twice, weak passcodes, malformed keys, unknown models, and missing OS encryption', () => {
    const v = createVault({ dir: tmp(), safeStorage: fakeSafe() });
    expect(() => v.setup({ passcode: 'short', apiKey: KEY })).toThrow(/8 characters/);
    expect(() => v.setup({ passcode: 'correct horse', apiKey: 'sk-live-abc' })).toThrow(/exa_sk_/);
    expect(() => v.setup({ passcode: 'correct horse', apiKey: KEY, model: 'gpt' })).toThrow(/model/);
    v.setup({ passcode: 'correct horse', apiKey: KEY });
    expect(() => v.setup({ passcode: 'another pass', apiKey: KEY })).toThrow(/already/);
    const noEnc = createVault({ dir: tmp(), safeStorage: fakeSafe(false) });
    expect(() => noEnc.setup({ passcode: 'correct horse', apiKey: KEY })).toThrow(/Secure storage/);
    expect(noEnc.status().configured).toBe(false); // nothing stored in plaintext as a fallback
  });
  it('changes need the admin passcode; unlock expires; wrong passcode is throttled', () => {
    const dir = tmp(); let t = 0;
    const mk = () => createVault({ dir, safeStorage: fakeSafe(), now: () => t });
    mk().setup({ passcode: 'correct horse', apiKey: KEY });
    const v = mk();
    expect(() => v.save({ model: 'exa-apex' })).toThrow(/Admin sign-in/);
    expect(() => v.removeKey()).toThrow(/Admin sign-in/);
    expect(() => v.unlock('wrong pass')).toThrow(/Incorrect/);
    v.unlock('correct horse');
    v.save({ model: 'exa-apex', apiKey: 'exa_sk_NEWKEY9999999999wxyz' });
    expect(v.status()).toMatchObject({ model: 'exa-apex', keyHint: 'exa_sk_••••wxyz' });
    t += 11 * 60 * 1000; // session lapses
    expect(v.status().unlocked).toBe(false);
    expect(() => v.save({ model: 'exa-sage' })).toThrow(/Admin sign-in/);
    for (let i = 0; i < 5; i++) { try { v.unlock('nope nope'); } catch { /* expected */ } }
    expect(() => v.unlock('correct horse')).toThrow(/Too many attempts/); // even the right one is refused during lockout
    t += 61 * 1000;
    v.unlock('correct horse');
    expect(v.status().unlocked).toBe(true);
    v.removeKey();
    expect(v.status().configured).toBe(false);
    expect(v.getKey()).toBeNull();
  });
  it('passcode can be rotated', () => {
    const dir = tmp();
    const v = createVault({ dir, safeStorage: fakeSafe() });
    v.setup({ passcode: 'correct horse', apiKey: KEY });
    v.save({ newPasscode: 'brand new pass' });
    const v2 = createVault({ dir, safeStorage: fakeSafe() });
    expect(() => v2.unlock('correct horse')).toThrow();
    v2.unlock('brand new pass');
  });
});

const sse = (chunks: string[], status = 200, headers: Record<string, string> = {}) => {
  const enc = new TextEncoder();
  const body = new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } });
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream', ...headers } });
};
const frame = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const msgs = [{ role: 'system', content: 'ctx' }, { role: 'user', content: 'hi' }];

describe('Exa client', () => {
  it('streams deltas split across arbitrary network chunks and reports usage', async () => {
    const full = frame({ choices: [{ delta: { content: 'Profit ' } }] }) + frame({ choices: [{ delta: { content: 'was 4.2' }, finish_reason: 'stop' }] }) + frame({ usage: { total_tokens: 99 } }) + 'data: [DONE]\n\n';
    const cut = [full.slice(0, 17), full.slice(17, 60), full.slice(60)];
    let seen: { url: string; init: RequestInit } | null = null;
    const got: string[] = [];
    const r = await streamChat({
      fetchImpl: async (url: string, init: RequestInit) => { seen = { url, init }; return sse(cut); },
      apiKey: KEY, model: 'exa-sage', messages: msgs, onDelta: (d: string) => got.push(d),
    });
    expect(r.text).toBe('Profit was 4.2');
    expect(got.join('')).toBe('Profit was 4.2');
    expect(r.finishReason).toBe('stop');
    expect(r.usage.total_tokens).toBe(99);
    expect(seen!.url).toBe('https://api.openwist.com/v1/chat/completions');
    const h = seen!.init.headers as Record<string, string>;
    expect(h.Authorization).toBe(`Bearer ${KEY}`);
    const sent = JSON.parse(seen!.init.body as string);
    expect(sent).toMatchObject({ model: 'exa-sage', stream: true, stream_options: { include_usage: true } });
  });
  it('retries 429/503 with Retry-After, then succeeds', async () => {
    let n = 0; const waits: number[] = [];
    const r = await streamChat({
      fetchImpl: async () => (++n < 3
        ? new Response(JSON.stringify({ error: { code: n === 1 ? 'rate_limit_tokens' : 'overloaded' } }), { status: n === 1 ? 429 : 503, headers: { 'retry-after': '3' } })
        : sse([frame({ choices: [{ delta: { content: 'ok' } }] }) + 'data: [DONE]\n\n'])),
      apiKey: KEY, model: 'exa-sage', messages: msgs, sleep: async (ms: number) => { waits.push(ms); },
    });
    expect(r.text).toBe('ok'); expect(n).toBe(3); expect(waits).toHaveLength(2);
    expect(waits[0]).toBeGreaterThanOrEqual(3000);
  });
  it('does not retry budget errors; maps errors to plain messages without leaking the key', async () => {
    let n = 0;
    const call = (status: number, code: string) => streamChat({ fetchImpl: async () => { n++; return new Response(JSON.stringify({ error: { code, message: `bad key ${KEY}` } }), { status }); }, apiKey: KEY, model: 'exa-sage', messages: msgs });
    await expect(call(402, 'insufficient_credit')).rejects.toMatchObject({ code: 'insufficient_credit', userMessage: expect.stringMatching(/no credit/) });
    await expect(call(401, 'invalid_api_key')).rejects.toMatchObject({ userMessage: expect.stringMatching(/administrator/) });
    await expect(call(429, 'monthly_cap_reached')).rejects.toMatchObject({ code: 'monthly_cap_reached' });
    expect(n).toBe(3); // no retries for these
    const leak = await call(500, 'weird').catch((e: { userMessage: string }) => e.userMessage);
    expect(leak).toMatch(/^Exa error:/);
    expect(leak).not.toContain('TESTKEY');
  });
  it('reports network failure and supports cancellation', async () => {
    await expect(streamChat({ fetchImpl: async () => { throw new Error('ENOTFOUND'); }, apiKey: KEY, model: 'exa-sage', messages: msgs, sleep: async () => {} })).rejects.toMatchObject({ code: 'network' });
    const ctrl = new AbortController(); ctrl.abort();
    await expect(streamChat({ fetchImpl: async () => { throw new Error('aborted'); }, apiKey: KEY, model: 'exa-sage', messages: msgs, signal: ctrl.signal })).rejects.toMatchObject({ code: 'cancelled' });
  });
  it('validates messages the way the API requires', () => {
    expect(() => validateMessages([])).toThrow();
    expect(() => validateMessages([{ role: 'assistant', content: 'x' }])).toThrow(/last message/);
    expect(() => validateMessages([{ role: 'tool', content: 'x' }])).toThrow();
    expect(() => validateMessages([{ role: 'user', content: 'x'.repeat(400000) }])).toThrow(/too long/);
    expect(validateMessages(msgs)).toHaveLength(2);
  });
  it('parses SSE frames and tolerates partial lines', () => {
    const { rest, events } = parseSSE('data: {"a":1}\n\ndata: [DONE]\n\ndata: {"b"');
    expect(events).toEqual([{ json: { a: 1 } }, { done: true }]);
    expect(rest).toBe('data: {"b"');
  });
  it('lists models for connection testing', async () => {
    const ids = await listModels({ fetchImpl: async () => new Response(JSON.stringify({ data: [{ id: 'exa-swift' }, { id: 'exa-sage' }] })), apiKey: KEY });
    expect(ids).toEqual(['exa-swift', 'exa-sage']);
  });
});

describe('Exa client: connection problems are explained, not hidden', () => {
  it('classifies Chromium and Node network errors into plain causes with the technical code', () => {
    const cases: [string, RegExp][] = [
      ['net::ERR_NAME_NOT_RESOLVED', /DNS lookup/], ['getaddrinfo ENOTFOUND api.openwist.com', /DNS lookup/],
      ['net::ERR_INTERNET_DISCONNECTED', /No internet/], ['net::ERR_CONNECTION_TIMED_OUT', /timed out/],
      ['net::ERR_PROXY_CONNECTION_FAILED', /proxy/i], ['net::ERR_CERT_AUTHORITY_INVALID', /certificate/],
      ['net::ERR_CONNECTION_RESET', /blocked or reset/], ['read ECONNRESET', /blocked or reset/],
    ];
    for (const [raw, re] of cases) { const d = describeNetworkError(new Error(raw)); expect(d.text).toMatch(re); expect(d.text).toMatch(/\(.+\)$/); }
    expect(describeNetworkError({ message: 'fetch failed', cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }).text).toMatch(/timed out/);
  });
  it('surfaces the real cause in the user message', async () => {
    await expect(streamChat({ fetchImpl: async () => { throw new Error('net::ERR_CERT_COMMON_NAME_INVALID'); }, apiKey: KEY, model: 'exa-sage', messages: msgs, sleep: async () => {} }))
      .rejects.toMatchObject({ code: 'network', userMessage: expect.stringMatching(/Cannot reach Exa\. A security certificate problem.*ERR_CERT_COMMON_NAME_INVALID/) });
  });
  it('quietly retries one transient failure, then succeeds', async () => {
    let n = 0;
    const r = await streamChat({ fetchImpl: async () => { if (++n === 1) throw new Error('net::ERR_CONNECTION_RESET'); return sse([frame({ choices: [{ delta: { content: 'ok' } }] }) + 'data: [DONE]\n\n']); }, apiKey: KEY, model: 'exa-sage', messages: msgs, sleep: async () => {} });
    expect(r.text).toBe('ok'); expect(n).toBe(2);
  });
  it('gives up with a timeout message when the server never answers', async () => {
    await expect(streamChat({ fetchImpl: (_u: string, init: RequestInit) => new Promise((_r, rej) => { (init.signal as AbortSignal).addEventListener('abort', () => rej(new Error('aborted'))); }), apiKey: KEY, model: 'exa-sage', messages: msgs, connectTimeoutMs: 30, sleep: async () => {} }))
      .rejects.toMatchObject({ code: 'network', userMessage: expect.stringMatching(/timed out/) });
  });
  it('diagnose reports each step and never returns the key', async () => {
    const ok = await diagnose({ fetchImpl: async (u: string) => (u.endsWith('/models') && !u.includes('x') ? new Response('{}', { status: 401 }) : new Response('{}', { status: 401 })), apiKey: null, resolveProxy: async () => 'DIRECT' });
    expect(ok.map((s: { name: string }) => s.name)).toEqual(['Proxy for this PC', 'Reach api.openwist.com', 'API key']);
    expect(ok[1]).toMatchObject({ ok: true }); expect(ok[1].detail).toMatch(/HTTP 401.*as expected/);
    const down = await diagnose({ fetchImpl: async () => { throw new Error('net::ERR_NAME_NOT_RESOLVED'); }, apiKey: KEY });
    expect(down).toHaveLength(1); expect(down[0]).toMatchObject({ ok: false }); expect(down[0].detail).toMatch(/DNS/);
    const good = await diagnose({ fetchImpl: async (_u: string, init?: RequestInit) => (init?.headers ? new Response(JSON.stringify({ data: [{ id: 'exa-sage' }] })) : new Response('{}', { status: 401 })), apiKey: KEY });
    expect(good[good.length - 1]).toMatchObject({ name: 'API key accepted', ok: true });
    expect(JSON.stringify([ok, down, good])).not.toContain('TESTKEY');
  });
});

describe('workspace settings and encrypted session store', () => {
  const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role, iss: 'supabase' })).toString('base64url')}.c2lnbmF0dXJlLXNpZ25hdHVyZS1zaWduYXR1cmU`;
  const URL = 'https://abcdefghijklmnopqrst.supabase.co';
  it('needs the admin passcode, and the first save can create it', () => {
    const dir = tmp(); const v = createVault({ dir, safeStorage: fakeSafe() });
    expect(v.status().adminSet).toBe(false);
    expect(() => v.saveSync({ url: URL, publishableKey: jwt('anon') })).toThrow(/Admin sign-in/);
    v.initAdmin('correct horse');
    expect(() => v.initAdmin('another one')).toThrow(/already/);
    v.saveSync({ url: URL + '/', publishableKey: jwt('anon') });
    expect(v.getSync()).toEqual({ url: URL, publishableKey: jwt('anon') }); expect(v.status().syncConfigured).toBe(true);
    const v2 = createVault({ dir, safeStorage: fakeSafe() });
    expect(v2.getSync()!.url).toBe(URL);
    expect(() => v2.saveSync({ url: URL, publishableKey: jwt('anon') })).toThrow(/Admin sign-in/); // restarted: locked again
  });
  it('accepts the Openwist project URL', async () => {
    const { DEFAULT_WORKSPACE_URL } = await import('../src/config');
    const v = createVault({ dir: tmp(), safeStorage: fakeSafe() }); v.initAdmin('correct horse');
    v.saveSync({ url: DEFAULT_WORKSPACE_URL, publishableKey: jwt('anon') });
    expect(v.getSync()!.url).toBe('https://mupbwrspxmfqsfppxhlc.supabase.co');
  });
  it('refuses a service_role or secret key, and malformed addresses', () => {
    const v = createVault({ dir: tmp(), safeStorage: fakeSafe() }); v.initAdmin('correct horse');
    expect(() => v.saveSync({ url: URL, publishableKey: jwt('service_role') })).toThrow(/service_role/);
    expect(() => v.saveSync({ url: URL, publishableKey: 'sb_secret_abcdefghijklmnopqrstuvwxyz' })).toThrow(/secret key/);
    expect(() => v.saveSync({ url: 'http://abcdefghijklmnopqrst.supabase.co', publishableKey: jwt('anon') })).toThrow(/project URL/);
    expect(() => v.saveSync({ url: 'https://evil.example.com', publishableKey: jwt('anon') })).toThrow(/project URL/);
    expect(() => v.saveSync({ url: URL, publishableKey: 'short' })).toThrow(/publishable/);
    expect(() => v.saveSync({ url: URL, publishableKey: 'a'.repeat(40) })).toThrow(/publishable/);
    expect(() => v.saveSync({ url: URL, publishableKey: jwt('authenticated') })).toThrow(/publishable/);
    expect(() => v.saveSync({ url: URL, publishableKey: 'sb_publishable_short' })).toThrow(/publishable/);
    v.saveSync({ url: URL, publishableKey: 'sb_publishable_abcdefghijklmnopqrstuvwxyz' });
    expect(v.getSync()).not.toBeNull();
    v.saveSync({ url: URL, publishableKey: jwt('anon') }); // legacy anon key still accepted during the transition
    expect(v.getSync()!.publishableKey).toBe(jwt('anon'));
  });
  it('stores the sign-in session encrypted, validates names, and never stores plaintext without OS encryption', () => {
    const dir = tmp(); const v = createVault({ dir, safeStorage: fakeSafe() });
    expect(v.secureSet('sb-session', '{"access_token":"SECRETTOKEN123"}')).toBe(true);
    expect(fs.readFileSync(path.join(dir, 'exa-advisor.json'), 'utf8')).not.toContain('SECRETTOKEN123');
    expect(v.secureGet('sb-session')).toContain('SECRETTOKEN123');
    expect(() => v.secureSet('../evil', 'x')).toThrow(/Invalid name/);
    v.secureRemove('sb-session'); expect(v.secureGet('sb-session')).toBeNull();
    const noEnc = createVault({ dir: tmp(), safeStorage: fakeSafe(false) });
    expect(noEnc.secureSet('sb-session', 'x')).toBe(false); expect(noEnc.secureGet('sb-session')).toBeNull();
  });
  it('clearing the workspace removes the saved session too', () => {
    const v = createVault({ dir: tmp(), safeStorage: fakeSafe() }); v.initAdmin('correct horse'); v.saveSync({ url: URL, publishableKey: jwt('anon') }); v.secureSet('sb-s', 'tok');
    v.clearSync(); expect(v.getSync()).toBeNull(); expect(v.secureGet('sb-s')).toBeNull();
  });
});
