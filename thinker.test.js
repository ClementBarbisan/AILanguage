import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

test('the graphics card setting is used, only for its model, and dropped when the model does not fit', async () => {
  const seen = [];
  let full = false;
  const server = http.createServer(async (q, s) => {
    let body = ''; for await (const c of q) body += c;
    const { options } = JSON.parse(body); seen.push(options.num_gpu);
    if (full && options.num_gpu) { s.statusCode = 500; return s.end(JSON.stringify({ error: 'out of memory' })); }
    s.end(JSON.stringify({ message: { content: JSON.stringify({ thought: 'x', sentence: 'The child grows because the human helps the child.' }) } }));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  process.env.OLLAMA_URL = `http://127.0.0.1:${server.address().port}`;
  const { think } = await import('./thinker.js');
  const gpu = { model: 'gemma3:4b', num_gpu: 99 }, ask = (model) => think({ who: 0, topic: 'x', model, gpu });
  try {
    assert.ok((await ask('gemma3:4b')).meaning);
    assert.ok((await ask('other-model')).meaning);
    full = true;
    assert.ok((await ask('gemma3:4b')).meaning);
    assert.deepEqual(seen, [99, undefined, 99, undefined]);
  } finally { server.close(); server.closeAllConnections(); }
});

test('a refused sentence is not shown again, only the reason, and every new attempt begins differently', async () => {
  const seen = [], real = globalThis.fetch;
  globalThis.fetch = async (url, { body }) => {
    seen.push(JSON.parse(body).messages);
    const sentence = seen.length < 4 ? 'The zebra grows.' : 'The child grows because the human helps the child.';
    return new Response(JSON.stringify({ message: { content: JSON.stringify({ thought: 'my argument', sentence }) } }));
  };
  try {
    const { think } = await import('./thinker.js');
    const { thought } = await think({ who: 0, topic: 'x', model: 'gemma3:4b', gpu: null });
    assert.equal(thought, 'my argument');
  } finally { globalThis.fetch = real; }
  const retries = seen.slice(1).map((m) => m.at(-1).content);
  assert.equal(retries.length, 3);
  for (const m of seen) assert.ok(m.length <= 3);
  for (const r of retries) { assert.match(r, /do not exist in your language: zebra/); assert.match(r, /my argument/); assert.doesNotMatch(r, /The zebra grows/); }
  assert.equal(new Set(retries).size, 3);
});

test('an easy sentence is chosen from lists, with another subject each time, and a stuck answer is tried again', async () => {
  const seen = [], real = globalThis.fetch;
  globalThis.fetch = async (url, { body }) => {
    seen.push(JSON.parse(body).format.properties);
    if (seen.length === 1) return new Response(JSON.stringify({ error: 'prediction aborted, token repeat limit reached' }), { status: 500 });
    return new Response(JSON.stringify({ message: { content: JSON.stringify({ thought: 'x', subject: 'child', verb: 'grow', object: 'none', not: false }) } }));
  };
  try {
    const { think } = await import('./thinker.js'), { english } = await import('./language.js');
    const { meaning } = await think({ who: 0, topic: 'x', level: 1, model: 'gemma3:4b', gpu: null, history: [{ who: 1, text: 'The human fears death.', clear: true }] });
    assert.equal(english(meaning), 'The child grows.');
  } finally { globalThis.fetch = real; }
  assert.equal(seen.length, 2);
  assert.ok(!seen[0].subject.enum.includes('human') && seen[0].object.enum.includes('human'));
});
