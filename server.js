// Local web server: serves the page and keeps Nova and Rook talking.
import http from 'node:http';
import fs from 'node:fs';
import { LanguageStore } from './language-store.js';

const PORT = Number(process.env.PORT ?? 4173);
const language = new LanguageStore(new URL('./language-data.json', import.meta.url));

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

async function body(req) {
  let s = '';
  for await (const chunk of req) { s += chunk; if (s.length > 20000) throw new Error('Request too large'); }
  return JSON.parse(s || '{}');
}

const server = http.createServer(async (req, res) => {
  try {
    // Only this computer's own page and the public site (Cloudflare Tunnel -> Apache) may talk to the server.
    if (!/^((127\.0\.0\.1|localhost):\d+|ailanguage\.clementbarbisan\.com)$/.test(req.headers.host ?? '')) return json(res, 403, { error: 'Local use only' });
    const route = `${req.method} ${req.url}`;
    if (route === 'GET /' || route === 'GET /language') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(new URL('./language.html', import.meta.url)));
    }
    if (req.method === 'POST' && req.headers['content-type'] !== 'application/json') return json(res, 415, { error: 'JSON only' });
    if (route === 'GET /language/state') return json(res, 200, language.state());
    if (route === 'POST /language/train') { const { mode } = await body(req); if (mode === 'fresh' && language.minds) throw new Error('There already is a language.'); language.train(mode); return json(res, 202, {}); }
    if (route === 'POST /language/talk') { await language.talk(); return json(res, 200, {}); }
    if (route === 'POST /language/join') { language.join((await body(req)).sentence); language.answer(); return json(res, 200, {}); }
    if (route === 'POST /language/send') { language.send(await body(req)); language.answer(); return json(res, 200, {}); }
    if (route === 'POST /language/play') { language.play(); return json(res, 200, {}); }
    if (route === 'POST /language/guess') { const { id, choice } = await body(req); return json(res, 200, language.guess(id, choice)); }
    if (route === 'POST /language/order') return json(res, 200, language.order((await body(req)).sentence));
    if (route === 'POST /language/subject') { language.choose((await body(req)).subject); return json(res, 200, {}); }
    if (route === 'POST /language/pause') { language.pause((await body(req)).paused); return json(res, 200, {}); }
    if (route === 'POST /language/test') { const { id, text } = await body(req); return json(res, 200, language.test(id, text)); }
    if (route === 'POST /language/speak') { const { sentence, meant } = await body(req); return json(res, 200, language.speak(sentence, meant)); }
    if (route === 'POST /language/note') { const { word, note } = await body(req); language.note(word, note); return json(res, 200, {}); }
    json(res, 404, { error: 'Not found' });
  } catch (e) {
    if (!res.headersSent) json(res, 400, { error: e.message });
  }
});

// Nova and Rook keep talking while the server runs, also when no page is open.
setInterval(() => language.background().catch((e) => console.error('Background talk failed:', e.message)), 60000);

server.listen(PORT, '127.0.0.1', () => console.log(`AILanguage is ready: http://localhost:${PORT}`));
