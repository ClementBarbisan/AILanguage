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
  const gpu = { model: 'gemma3:12b', num_gpu: 99 }, ask = (model) => think({ who: 0, topic: 'x', model, gpu });
  try {
    assert.ok((await ask('gemma3:12b')).meaning);
    assert.ok((await ask('gemma3:4b')).meaning);
    full = true;
    assert.ok((await ask('gemma3:12b')).meaning);
    assert.deepEqual(seen, [99, undefined, 99, undefined]);
  } finally { server.close(); server.closeAllConnections(); }
});
