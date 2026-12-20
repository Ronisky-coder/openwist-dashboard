import { bridge } from '../platform';
import { uid } from '../engine/format';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export interface AskResult { ok: boolean; text: string; finish: string | null; code?: string; error?: string }

// One chunk listener for the whole app; callers register per request.
const listeners = new Map<string, (delta: string) => void>();
let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  bridge.exa.onChunk((p) => listeners.get(p.requestId)?.(p.delta));
}

export interface AskHandle { id: string; promise: Promise<AskResult>; cancel(): void }

/** Send one request to Exa through the main process, streaming text to onDelta. */
export function askExa(messages: ChatMessage[], opts: { maxTokens?: number; onDelta?: (d: string, full: string) => void } = {}): AskHandle {
  wire();
  const id = uid();
  let text = '';
  listeners.set(id, (d) => { text += d; opts.onDelta?.(d, text); });
  const promise = bridge.exa.chat(id, messages, opts.maxTokens).then<AskResult>((r) => {
    listeners.delete(id);
    if (r.ok) return { ok: true, text, finish: r.finishReason };
    return { ok: false, text, finish: null, code: r.code, error: r.message };
  });
  return { id, promise, cancel: () => { void bridge.exa.cancel(id); } };
}
