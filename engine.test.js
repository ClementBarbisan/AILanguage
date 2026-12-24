import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Memory } from './memory.js';

test('they talk past every round until they are stopped', async (t) => {
  const prompts = [];
  const ollama = http.createServer(async (req, res) => {
    let s = '';
    for await (const c of req) s += c;
    const prompt = JSON.parse(s).messages[1].content;
    prompts.push(prompt);
    res.end(JSON.stringify({ message: { content: prompt.includes('look back') ? 'LESSON: check twice' : `Point ${prompts.length}.\nANSWER:\nanswer ${prompts.length}` } }) + '\n');
  });
  await new Promise((done) => ollama.listen(0, '127.0.0.1', done));
  t.after(() => ollama.close());
  process.env.OLLAMA_URL = `http://127.0.0.1:${ollama.address().port}`;
  const { converse, ROUND } = await import('./engine.js');

  const stop = new AbortController(), memory = new Memory(), events = [];
  memory.data.signs = [{ sign: '$X', meaning: 'unused', uses: 1, idle: 0, before: [] }];
  const emit = (e) => { events.push(e); if (e.type === 'turn' && e.turn === 3 * ROUND + 2) stop.abort(); };
  await assert.rejects(converse({ task: 'Think', models: ['a', 'b'], signal: stop.signal, emit, memory }), { name: 'AbortError' });

  assert.equal(events.filter((e) => e.type === 'round').length, 3);
  assert.deepEqual(events.filter((e) => e.type === 'turn').map((e) => e.turn), Array.from({ length: 3 * ROUND + 3 }, (_, i) => i));
  assert.deepEqual(memory.data.lessons.own, ['check twice']);
  assert.deepEqual(memory.data.signs, [], 'a sign unused for 3 rounds fades during the conversation');
  assert.ok(Math.max(...prompts.map((p) => p.length)) < 12000, 'prompts do not grow with the conversation');
});
