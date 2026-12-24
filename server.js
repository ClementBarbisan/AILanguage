// Local web server: serves the page and streams the conversation to it.
import http from 'node:http';
import fs from 'node:fs';
import { converse, listModels } from './engine.js';
import { Memory } from './memory.js';
import { LanguageStore } from './language-store.js';

const PORT = Number(process.env.PORT ?? 4173);
const RUNS = new URL('./runs/', import.meta.url);
const memory = new Memory(new URL('./memory.json', import.meta.url));
const language = new LanguageStore(new URL('./language-data.json', import.meta.url));
fs.mkdirSync(RUNS, { recursive: true });

let events = [];        // what a page needs to redraw the current conversation: its start and the last rounds
let unsaved = 0;        // index of the first event that is not in runs/ yet
let controller = null;  // set while a conversation is running
const pages = new Set();

function emit(event) {
  const prev = events.at(-1);
  if (event.type === 'text' && prev?.type === 'text' && prev.turn === event.turn) prev.t += event.t;
  else events.push({ ...event });
  for (const res of pages) res.write(`data: ${JSON.stringify(event)}\n\n`);
}

/** Writes what was said since the last save to its own file in runs/. */
function saveRun() {
  const part = events.slice(unsaved);
  if (unsaved) part.unshift(events[0]);
  fs.writeFileSync(new URL(`${new Date().toISOString().replace(/[:.]/g, '-')}.json`, RUNS), JSON.stringify(part, null, 1));
  unsaved = events.length;
}

/** The conversation has no end, so each round is saved and only the last one stays in memory. */
function onEvent(event) {
  emit(event);
  if (event.type !== 'round') return;
  const before = unsaved;
  saveRun();
  if (before > 1) events.splice(1, before - 1);
  unsaved = events.length;
}

async function start({ task, models }) {
  const own = controller = new AbortController();
  events = [];
  unsaved = 0;
  for (const res of pages) res.write('data: {"type":"reset"}\n\n');
  try {
    await converse({ task, models, signal: own.signal, emit: onEvent, memory });
  } catch (e) {
    emit(own.signal.aborted ? { type: 'stopped' }
      : { type: 'error', message: e.cause?.code === 'ECONNREFUSED' ? 'Ollama is not running. Start it, then try again.' : e.message });
  } finally {
    controller = null;
    saveRun();
  }
}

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
    // Only this computer's own page may talk to the server.
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host ?? '')) return json(res, 403, { error: 'Local use only' });
    const route = `${req.method} ${req.url}`;
    const page = { 'GET /': './index.html', 'GET /language': './language.html' }[route];
    if (page) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(new URL(page, import.meta.url)));
    }
    if (route === 'GET /models') {
      try { return json(res, 200, await listModels()); } catch { return json(res, 503, { error: 'Ollama is not running. Start it, then reload this page.' }); }
    }
    if (route === 'GET /events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      res.write('data: {"type":"reset"}\n\n');
      for (const e of events) res.write(`data: ${JSON.stringify(e)}\n\n`);
      pages.add(res);
      return req.on('close', () => pages.delete(res));
    }
    if (req.method === 'POST' && req.headers['content-type'] !== 'application/json') return json(res, 415, { error: 'JSON only' });
    if (route === 'GET /language/state') return json(res, 200, language.state());
    if (route === 'POST /language/train') { const { mode } = await body(req); language.train(mode); return json(res, 202, {}); }
    if (route === 'POST /language/talk') { await language.talk(); return json(res, 200, {}); }
    if (route === 'POST /language/ask') return json(res, 200, language.ask(await body(req)));
    if (route === 'POST /language/join') { language.join((await body(req)).sentence); language.answer(); return json(res, 200, {}); }
    if (route === 'POST /language/subject') { language.choose((await body(req)).subject); return json(res, 200, {}); }
    if (route === 'POST /language/pause') { language.pause((await body(req)).paused); return json(res, 200, {}); }
    if (route === 'POST /language/test') { const { id, text } = await body(req); return json(res, 200, language.test(id, text)); }
    if (route === 'POST /language/speak') { const { sentence, meant } = await body(req); return json(res, 200, language.speak(sentence, meant)); }
    if (route === 'POST /language/note') { const { word, note } = await body(req); language.note(word, note); return json(res, 200, {}); }
    if (route === 'POST /start') {
      const { mode = 'routes', task = '', models } = await body(req);
      if (controller) return json(res, 409, { error: 'A conversation is already running.' });
      if (!['routes', 'own'].includes(mode)) return json(res, 400, { error: 'Unknown task.' });
      if (mode === 'own' && !String(task).trim()) return json(res, 400, { error: 'Describe your task first.' });
      const known = await listModels();
      if (!Array.isArray(models) || models.length !== 2 || !models.every((m) => known.includes(m))) return json(res, 400, { error: 'Choose two installed models.' });
      if (controller) return json(res, 409, { error: 'A conversation is already running.' });
      start({ task: mode === 'own' ? String(task).trim() : '', models });
      return json(res, 202, {});
    }
    if (route === 'GET /memory') return json(res, 200, memory.data);
    if (route === 'POST /forget') {
      if (controller) return json(res, 409, { error: 'Stop the conversation first.' });
      memory.forget();
      return json(res, 200, {});
    }
    if (route === 'POST /stop') { controller?.abort(); return json(res, 202, {}); }
    json(res, 404, { error: 'Not found' });
  } catch (e) {
    if (!res.headersSent) json(res, 400, { error: e.message });
  }
});

// Nova and Rook keep talking while the server runs, also when no page is open.
setInterval(() => language.background(undefined, Boolean(controller)).catch((e) => console.error('Background talk failed:', e.message)), 60000);

server.listen(PORT, '127.0.0.1', () => console.log(`IATalk is ready: http://localhost:${PORT}`));
