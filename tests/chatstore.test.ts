import { describe, it, expect } from 'vitest';
import { LocalChatStore, chatTitle, toUuid } from '../src/advisor/chatStore';

const memIO = (encrypt = true) => { let text: string | null = null; return { io: { load: async () => text, save: async (t: string) => { if (!encrypt) return false; text = t; return true; } }, get: () => text }; };
const msg = (id: string, role: 'user' | 'assistant', content: string) => ({ id, role, content, ts: new Date().toISOString(), meta: 'Base · data as of 10:00' });

describe('local chat storage', () => {
  it('creates, appends, lists newest first, reloads and deletes', async () => {
    const m = memIO(); const s = new LocalChatStore(m.io);
    const a = await s.create('What is our profit this month? '.repeat(6)); expect(a.title.length).toBeLessThanOrEqual(70);
    await s.append(a.id, [msg('1', 'user', 'profit?'), msg('2', 'assistant', '**EBITDA** was (2.5)')]);
    await s.append(a.id, [msg('2', 'assistant', 'duplicate id is ignored')]);
    const b = await s.create('Cash runway'); await s.append(b.id, [msg('3', 'user', 'runway?')]);
    expect((await s.list()).map((c) => c.id)).toEqual([b.id, a.id]);
    expect((await s.load(a.id)).map((x) => x.content)).toEqual(['profit?', '**EBITDA** was (2.5)']);
    const again = new LocalChatStore(m.io); expect((await again.list()).length).toBe(2); expect((await again.load(b.id))[0].content).toBe('runway?');
    await again.remove(a.id); expect((await again.list()).map((c) => c.id)).toEqual([b.id]);
  });
  it('without OS encryption the chats stay in memory and the store says it is not persistent', async () => {
    const m = memIO(false); const s = new LocalChatStore(m.io);
    const c = await s.create('x'); await s.append(c.id, [msg('1', 'user', 'secret figures')]);
    expect(m.get()).toBeNull(); expect(s.persistent).toBe(false); expect((await s.load(c.id))).toHaveLength(1);
  });
  it('survives a corrupt file and caps the number of chats', async () => {
    const s = new LocalChatStore({ load: async () => '{not json', save: async () => true }); expect(await s.list()).toEqual([]);
    const m = memIO(); const big = new LocalChatStore(m.io); for (let i = 0; i < 205; i++) await big.create('c' + i);
    expect((await big.list()).length).toBe(200);
  });
  it('makes tidy titles and stable uuid-shaped ids', () => {
    expect(chatTitle('  hello\n\n world  ')).toBe('hello world'); expect(chatTitle('   ')).toBe('New chat');
    const u = toUuid('abc123'); expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/); expect(toUuid('abc123')).toBe(u); expect(toUuid('abc124')).not.toBe(u);
    const real = '123e4567-e89b-12d3-a456-426614174000'; expect(toUuid(real)).toBe(real);
  });
});
