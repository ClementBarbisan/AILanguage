// The hard task: vehicle routing with capacity and time windows (NP-hard),
// plus the referee that runs the AIs' code and measures it.
import { spawn } from 'node:child_process';

export const TASK = `Delivery routing with truck capacity and time windows (an NP-hard problem): serve every customer with the SMALLEST total distance.
You two build a toolbox of improvement steps in JavaScript. Each step is one function:

function improve(plan, inst, until)

plan    array of routes, e.g. [[3,7,2],[1,5]]. Every customer 1..inst.n appears exactly once. The depot 0 is never written in a route.
inst    inst.n customers, inst.capacity per truck, inst.points[i] = {x, y, demand, ready, due, service}
until   stop when Date.now() >= until
return  a plan with the same customers and a lower total cost, or the same plan if you find nothing

Global helpers that already exist (never redefine them):
dist(i, j)     distance between points i and j
cost(route)    distance of one route, depot to depot. Infinity if it breaks capacity or a time window. cost([]) is 0.
cost(plan)     also works on a whole plan: the sum over its routes

The planner starts with one route per customer, then calls all accepted steps again and again for 1 second and keeps the best plan. So one step does not need to do everything: a small step that finds NEW kinds of improvement is best.
Plain JavaScript only: no imports, no console.`;

/** Builds the full program from the steps the AIs wrote. */
export function assemble(steps) {
  return `const steps = [
${steps.map((code) => `(() => {
${code}
try { cost = globalThis.cost; } catch {}
try { dist = globalThis.dist; } catch {}
return improve;
})()`).join(',\n')}
];
const totalCost = (plan) => plan.reduce((sum, route) => sum + cost(route), 0);
function verify(plan, k) {
  const fail = (why) => { throw new Error('step ' + (k + 1) + ' ' + why); };
  if (!Array.isArray(plan) || !plan.every(Array.isArray)) fail('did not return an array of routes');
  const seen = new Set();
  for (const c of plan.flat()) {
    if (!Number.isInteger(c) || c < 1 || c > inst.n) fail('put an invalid customer in a route: ' + c);
    if (seen.has(c)) fail('returned customer ' + c + ' twice');
    seen.add(c);
  }
  if (seen.size < inst.n) fail('lost ' + (inst.n - seen.size) + ' customers');
}
function solve(inst) {
  const end = Date.now() + 1000;
  let best = Array.from({ length: inst.n }, (_, i) => [i + 1]);
  while (Date.now() < end) {
    for (let k = 0; k < steps.length; k++) {
      const plan = steps[k](best.map((r) => r.slice()), inst, Math.min(end, Date.now() + 200));
      verify(plan, k);
      if (totalCost(plan) < totalCost(best) - 1e-9) best = plan.filter((r) => r.length).map((r) => r.slice());
    }
  }
  return best;
}`;
}

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeInstance(seed, n) {
  const r = random(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const horizon = 480;
  const points = [{ x: 50, y: 50, demand: 0, ready: 0, due: horizon, service: 0 }];
  for (let i = 1; i <= n; i++) {
    const x = int(0, 100), y = int(0, 100), service = 10;
    const away = Math.ceil(Math.hypot(x - 50, y - 50));
    const width = int(60, 200);
    const ready = int(0, horizon - away - service - width);
    // due >= away and leaves time to return, so [i] is always feasible
    const due = Math.max(ready + width, away);
    points.push({ x, y, demand: int(5, 25), ready, due, service });
  }
  return { n, capacity: 120, points };
}

export const PUBLIC = [[11, 30], [12, 40], [13, 50], [14, 60]].map(([s, n]) => makeInstance(s, n));
// Never shown to the AIs: used once, at the end, to check that the result generalises.
export const HIDDEN = [[91, 35], [92, 45], [93, 55], [94, 65]].map(([s, n]) => makeInstance(s, n));

export function routeCost(inst, route) {
  if (!route.length) return 0;
  const p = inst.points;
  let load = 0, time = 0, total = 0, at = 0;
  for (const c of route) {
    const d = Math.hypot(p[at].x - p[c].x, p[at].y - p[c].y);
    load += p[c].demand;
    total += d;
    time = Math.max(time + d, p[c].ready);
    if (load > inst.capacity || time > p[c].due) return Infinity;
    time += p[c].service;
    at = c;
  }
  const back = Math.hypot(p[at].x - p[0].x, p[at].y - p[0].y);
  return time + back > p[0].due ? Infinity : total + back;
}

/** Baseline: always drive to the nearest customer that still fits. */
export function baseline(inst) {
  const left = new Set(Array.from({ length: inst.n }, (_, i) => i + 1));
  const routes = [];
  while (left.size) {
    const route = [];
    for (;;) {
      const at = inst.points[route.at(-1) ?? 0];
      let best = null, bestD = Infinity;
      for (const c of left) {
        const d = Math.hypot(at.x - inst.points[c].x, at.y - inst.points[c].y);
        if (d < bestD && routeCost(inst, [...route, c]) < Infinity) { best = c; bestD = d; }
      }
      if (best === null) break;
      route.push(best);
      left.delete(best);
    }
    routes.push(route);
  }
  return routes;
}

export const total = (inst, routes) => routes.reduce((s, r) => s + routeCost(inst, r), 0);

/** Independent check of a returned plan. Returns {distance} or {error}. */
export function check(inst, routes) {
  if (!Array.isArray(routes) || !routes.every(Array.isArray)) return { error: 'solve did not return an array of routes' };
  const seen = new Set();
  for (const route of routes) {
    for (const c of route) {
      if (!Number.isInteger(c) || c < 1 || c > inst.n) return { error: `invalid customer number: ${JSON.stringify(c)}` };
      if (seen.has(c)) return { error: `customer ${c} is visited more than once` };
      seen.add(c);
    }
    if (routeCost(inst, route) === Infinity) return { error: `route ${JSON.stringify(route)} breaks capacity or a time window` };
  }
  if (seen.size !== inst.n) {
    return { error: `${inst.n - seen.size} of ${inst.n} customers are never visited` };
  }
  return { distance: total(inst, routes) };
}

// AI-written code runs in a separate process: Node's permission model blocks files, child
// processes and workers, and a bare vm context (primitives only in and out) hides require,
// process and fetch. The helpers are plain globals, so the code may redeclare them.
const RUNNER = `
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
  const {code,inst,routeCost}=JSON.parse(s);
  const ctx=require('vm').createContext(Object.create(null));
  const src='globalThis.inst=JSON.parse('+JSON.stringify(JSON.stringify(inst))+');'
    +'globalThis.cost=(()=>{const I=JSON.parse(JSON.stringify(inst));const f='+routeCost+';'
    +'const one=r=>{for(const c of r)if(!Number.isInteger(c)||c<1||c>I.n)throw new Error("cost() got a route with an invalid customer: "+c);return f(I,r)};'
    +'return r=>{if(!Array.isArray(r))throw new Error("cost() needs a route (array of customers), got "+r);return r.some(Array.isArray)?r.reduce((s,q)=>s+one(q),0):one(r)}})();'
    +'globalThis.dist=(i,j)=>Math.hypot(inst.points[i].x-inst.points[j].x,inst.points[i].y-inst.points[j].y);';
  let out;
  try{
    require('vm').runInContext(src,ctx);
    require('vm').runInContext(code,ctx,{timeout:3000,filename:'solution.js'});
    out={json:String(require('vm').runInContext('JSON.stringify(solve(inst))',ctx,{timeout:3000}))};
  }catch(e){
    let m='unknown error';try{m=String(e&&e.message);
      const l=/solution\\.js:(\\d+)/.exec(String(e.stack));
      if(l&&!/^step /.test(m))m+=' (line '+l[1]+': '+(code.split('\\n')[l[1]-1]||'').trim()+')'}catch{}
    out={error:m};
  }
  process.stdout.write(JSON.stringify(out));
});`;

function runOne(code, inst) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--permission', '--max-old-space-size=256', '-e', RUNNER], {
      env: { SystemRoot: process.env.SystemRoot ?? '' }, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    let out = '';
    const timer = setTimeout(() => child.kill(), 8000);
    child.stdout.on('data', (d) => { out += d; if (out.length > 1e6) child.kill(); });
    child.stdin.on('error', () => {});
    child.on('error', (e) => { clearTimeout(timer); resolve({ error: e.message }); });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const r = JSON.parse(out);
        if (r.error) return resolve({ error: r.error.includes('timed out') ? 'too slow: over 3 seconds. A loop never ends or does not check Date.now() < until' : r.error });
        const routes = JSON.parse(r.json);
        resolve({ ...check(inst, routes), routes });
      } catch { resolve({ error: 'the program crashed or returned nothing' }); }
    });
    child.stdin.end(JSON.stringify({ code, inst, routeCost: routeCost.toString() }));
  });
}

/** Runs the code on every instance. gain = % shorter than the baseline. */
export async function referee(code, instances = PUBLIC) {
  const results = await Promise.all(instances.map((i) => runOne(code, i)));
  const base = instances.reduce((s, i) => s + total(i, baseline(i)), 0);
  const failed = results.findIndex((r) => r.error);
  if (failed >= 0) return { ok: false, error: `Map ${failed + 1} (${instances[failed].n} customers): ${results[failed].error}` };
  const distance = results.reduce((s, r) => s + r.distance, 0);
  return {
    ok: true, distance, baseline: base, gain: 100 * (1 - distance / base),
    maps: results.map((r, k) => ({ n: instances[k].n, distance: r.distance, routes: r.routes, points: instances[k].points })),
  };
}
