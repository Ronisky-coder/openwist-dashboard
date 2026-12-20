// Exa API client (main process). Chat completions with streaming, per https://platform.openwist.com/docs/api
const DEFAULT_BASE = 'https://api.openwist.com/v1';
const MAX_CHARS = 380000; // API limit is 400,000 characters
const MAX_MESSAGES = 100;

const FRIENDLY = {
  invalid_api_key: 'The Exa API key was rejected. An administrator needs to update it in Exa Advisor settings.',
  insufficient_credit: 'The Exa account has no credit left. Top up in the Openwist console.',
  account_suspended: 'The Exa organisation is suspended. Contact Openwist support.',
  model_not_found: 'The selected Exa model is not available to this key.',
  context_length_exceeded: 'The question and data are too long for Exa.',
  invalid_request: 'Exa could not read the request.',
  daily_tokens_reached: 'The daily Exa token limit has been reached. It resets at midnight, Nairobi time.',
  monthly_cap_reached: 'The monthly Exa spend cap has been reached.',
  key_monthly_cap_reached: 'This key has reached its monthly spend cap.',
  server_busy: 'Exa is busy. Try again in a moment.',
  overloaded: 'Exa is overloaded. Try again in a moment.',
};
const RETRYABLE = new Set(['rate_limit_tokens', 'rate_limit_requests', 'rate_limit_org_tokens', 'server_busy', 'overloaded', 'free_plan_rate_limit']);

/** Never let anything that looks like an API key reach the UI or logs. */
const scrub = (t) => t.replace(/exa_sk_\S+/g, 'exa_sk_…');

class ExaError extends Error {
  constructor(code, userMessage, retryAfter) {
    super(userMessage);
    this.code = code;
    this.userMessage = userMessage;
    this.retryAfter = retryAfter;
  }
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) throw new ExaError('invalid_request', 'Nothing to send.');
  if (messages.length > MAX_MESSAGES) throw new ExaError('invalid_request', 'Conversation is too long. Start a new chat.');
  let chars = 0;
  for (const m of messages) {
    if (!m || !['system', 'user', 'assistant'].includes(m.role) || typeof m.content !== 'string') throw new ExaError('invalid_request', 'Malformed message.');
    chars += m.content.length;
  }
  if (messages[messages.length - 1].role !== 'user') throw new ExaError('invalid_request', 'The last message must be from the user.');
  if (chars > MAX_CHARS) throw new ExaError('context_length_exceeded', FRIENDLY.context_length_exceeded);
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

async function errorFrom(res) {
  let code = 'http_' + res.status;
  let msg = '';
  try {
    const j = await res.json();
    code = (j && j.error && j.error.code) || code;
    msg = (j && j.error && j.error.message) || '';
  } catch { /* non-JSON error body */ }
  const retryAfter = Number(res.headers.get('retry-after')) || undefined;
  let user = FRIENDLY[code];
  if (!user) {
    if (res.status === 401) user = FRIENDLY.invalid_api_key;
    else if (res.status === 402) user = FRIENDLY.insufficient_credit;
    else if (code.startsWith('rate_limit') || code.startsWith('free_plan')) user = `Exa rate limit reached. Try again${retryAfter ? ` in ${retryAfter} seconds` : ' shortly'}.`;
    else user = msg ? `Exa error: ${scrub(String(msg)).slice(0, 200)}` : `Exa returned an error (${res.status}).`;
  }
  return new ExaError(code, user, retryAfter);
}

/** Parse SSE text incrementally. Returns remaining buffer and parsed events. */
function parseSSE(buffer) {
  const events = [];
  const lines = buffer.split('\n');
  const rest = lines.pop();
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '[DONE]') events.push({ done: true });
    else { try { events.push({ json: JSON.parse(data) }); } catch { /* ignore keep-alives and partial frames */ } }
  }
  return { rest, events };
}

async function streamChat({ fetchImpl = fetch, baseUrl = DEFAULT_BASE, apiKey, model, messages, signal, onDelta, maxTokens = 1800, maxRetries = 2, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const body = JSON.stringify({ model, messages: validateMessages(messages), stream: true, stream_options: { include_usage: true }, max_tokens: maxTokens });
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetchImpl(`${baseUrl}/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body, signal });
    } catch (e) {
      if (signal && signal.aborted) throw new ExaError('cancelled', 'Stopped.');
      throw new ExaError('network', 'Cannot reach Exa. Check the internet connection.');
    }
    if (!res.ok) {
      const err = await errorFrom(res);
      if ((RETRYABLE.has(err.code) || res.status === 503) && attempt < maxRetries) {
        await sleep(Math.min(20, err.retryAfter || 2) * 1000 + Math.random() * 1000);
        continue;
      }
      throw err;
    }
    let text = ''; let usage; let finishReason;
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const { rest, events } = parseSSE(buf);
        buf = rest;
        for (const ev of events) {
          if (!ev.json) continue;
          const ch = ev.json.choices && ev.json.choices[0];
          const d = ch && ch.delta && ch.delta.content;
          if (d) { text += d; onDelta && onDelta(d); }
          if (ch && ch.finish_reason) finishReason = ch.finish_reason;
          if (ev.json.usage) usage = ev.json.usage;
        }
      }
    } catch (e) {
      if (signal && signal.aborted) throw new ExaError('cancelled', 'Stopped.');
      throw new ExaError('network', 'The connection to Exa was interrupted.');
    }
    return { text, usage, finishReason };
  }
}

async function listModels({ fetchImpl = fetch, baseUrl = DEFAULT_BASE, apiKey }) {
  let res;
  try { res = await fetchImpl(`${baseUrl}/models`, { headers: { Authorization: `Bearer ${apiKey}` } }); } catch { throw new ExaError('network', 'Cannot reach Exa. Check the internet connection.'); }
  if (!res.ok) throw await errorFrom(res);
  const j = await res.json();
  return (j.data || []).map((m) => m.id).filter(Boolean);
}

module.exports = { scrub, streamChat, listModels, validateMessages, parseSSE, ExaError, DEFAULT_BASE, FRIENDLY };
