import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemble, PUBLIC, HIDDEN, baseline, check, referee, routeCost } from './challenge.js';

const singles = 'function solve(inst){return Array.from({length:inst.n},(_,i)=>[i+1])}';

test('every map is solvable and the baseline is valid', () => {
  for (const inst of [...PUBLIC, ...HIDDEN]) {
    for (let i = 1; i <= inst.n; i++) assert.ok(routeCost(inst, [i]) < Infinity);
    assert.ok(check(inst, baseline(inst)).distance > 0);
  }
});

test('valid code is scored', { concurrency: true }, async () => {
  const r = await referee(singles);
  assert.equal(r.ok, true);
  assert.ok(r.gain < 0, 'one truck per customer is worse than the baseline');
});

test('wrong answers are rejected', async () => {
  const bad = {
    'never visited': 'function solve(){return []}',
    'more than once': 'function solve(){return [[1],[1]]}',
    'invalid customer': 'function solve(){return [["1"]]}',
    'breaks capacity': 'function solve(i){return [Array.from({length:i.n},(_,k)=>k+1)]}',
    'did not return': 'function solve(){return 5}',
    'line 1': 'function solve(){return nope}',
  };
  await Promise.all(Object.entries(bad).map(async ([msg, code]) => {
    const r = await referee(code, PUBLIC.slice(0, 1));
    assert.equal(r.ok, false);
    assert.match(r.error, new RegExp(msg));
  }));
});

test('endless loops are stopped, and tampering or system access fails', async () => {
  const one = PUBLIC.slice(0, 1);
  const [loop, req, proc, net, esc, cheat] = await Promise.all([
    referee('function solve(){for(;;);}', one),
    referee('function solve(){return require("fs")}', one),
    referee('function solve(){return process.env}', one),
    referee('function solve(){return fetch("http://127.0.0.1")}', one),
    referee('function solve(){return this.constructor.constructor("return process")().version}', one),
    referee('function solve(i){i.capacity=1e9;i.points.forEach(p=>{p.due=1e9});return [Array.from({length:i.n},(_,k)=>k+1)]}', one),
  ]);
  assert.match(loop.error, /too slow/);
  assert.match(req.error, /require is not defined/);
  assert.match(proc.error, /process is not defined/);
  assert.match(net.error, /fetch is not defined/);
  assert.equal(esc.ok, false);
  assert.match(cheat.error, /breaks capacity/);
});

test('assembled steps: redefined helpers are neutralised, bad steps are named', async () => {
  const one = PUBLIC.slice(0, 1);
  const merge = `function improve(plan){for(let a=0;a<plan.length;a++)for(let b=0;b<plan.length;b++){
    if(a!==b&&cost(plan[a].concat(plan[b]))<cost(plan[a])+cost(plan[b])){plan[a]=plan[a].concat(plan[b]);plan.splice(b,1);return plan}}return plan}
    function cost(){return 0}`;
  const [alone, good, lost, boom] = await Promise.all([
    referee(singles, one),
    referee(assemble([merge]), one),
    referee(assemble([merge, 'function improve(p){return p.slice(1)}']), one),
    referee(assemble(['function improve(p){return p[0].nope.x}']), one),
  ]);
  assert.ok(good.ok && good.distance < alone.distance * 0.7, JSON.stringify({ ...good, maps: 0 }));
  assert.match(lost.error, /step 2 lost \d+ customers/);
  assert.match(boom.error, /undefined/);
});
