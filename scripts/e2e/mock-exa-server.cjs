const http = require('http'); const fs = require('fs');
const GOOD = 'exa_sk_GOODKEY1234567890abcd';
http.createServer((req, res) => {
  const auth = req.headers.authorization || '';
  const send = (code, obj, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(obj)); };
  if (!auth.startsWith('Bearer exa_sk_') || auth.includes('REVOKED')) return send(401, { error: { message: 'bad key ' + auth, type: 'auth', code: 'invalid_api_key' } });
  if (req.url === '/v1/models' && req.method === 'GET') return send(200, { data: [{ id: 'exa-swift' }, { id: 'exa-sage' }, { id: 'exa-apex' }] });
  if (req.url === '/v1/chat/completions' && req.method === 'POST') {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const j = JSON.parse(b);
      fs.appendFileSync('/tmp/exa_req.log', JSON.stringify({ auth, model: j.model, stream: j.stream, n: j.messages.length, system: j.messages[0].content, last: j.messages[j.messages.length - 1].content }) + '\n');
      const q = j.messages[j.messages.length - 1].content.toLowerCase();
      let ans;
      if (q.includes('hire')) ans = 'Current plan adds 4 FTE in 2027E (9 year-end) and 13 FTE in 2028E (Forecast, Base). Payroll is KES 14.95m in 2027E and 42.00m in 2028E.\n[[ADVICE]]\n**Recommendation:** do not accelerate hiring until funding is received.\n- Lowest year-end cash is 61.34 in 2027E, but it relies on KES 100m of equity that is not yet evidenced.\n- If no equity arrives, peak shortfall is far above the KES 15m minimum (Stress tests).\n\n**Would change this:** a signed investment agreement.';
      else if (q.includes('slow')) ans = 'This answer is deliberately slow. '.repeat(40);
      else ans = 'No month is closed yet, so there is no actual profit to report.\n\n| Period | Revenue | EBITDA |\n|---|---|---|\n| Forecast 2027E | 13.60 | (32.95) |\n\nMonthly profit here means **EBITDA** (no monthly tax or depreciation).';
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const parts = ans.match(/[\s\S]{1,14}/g); let i = 0;
      const tick = () => {
        if (i < parts.length) { res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: parts[i++] } }] }) + '\n\n'); return setTimeout(tick, q.includes('slow') ? 120 : 8); }
        res.write('data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + '\n\n'); res.write('data: ' + JSON.stringify({ usage: { total_tokens: 1234 } }) + '\n\n'); res.write('data: [DONE]\n\n'); res.end();
      };
      tick();
    });
    return;
  }
  send(404, { error: { code: 'not_found', message: 'nf' } });
}).listen(9911, '127.0.0.1', () => console.log('mock up'));
