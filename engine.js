// The conversation: two local models take turns, and every claim is checked.
import { TASK, HIDDEN, assemble, referee } from './challenge.js';
import { SharedLanguage } from './signs.js';
import { MAX_LESSONS, Memory, findLessons } from './memory.js';

export const ROUND = 14; // turns between two looks back: the conversation itself never ends
const OLLAMA = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';

export const AIS = [
  {
    name: 'Nova', role: 'Explorer',
    system: 'You are Nova, an inventive optimisation engineer working with a partner, Rook. You propose strong ideas and turn them into working code. You are brief, concrete and never flatter.',
  },
  {
    name: 'Rook', role: 'Critic',
    system: 'You are Rook, a rigorous engineer working with a partner, Nova. You look for the real weakness in the current solution, say it plainly, then fix it in working code. You are brief, concrete and never flatter.',
  },
];

// Move families from the routing literature, offered one at a time so the AIs explore instead of repeating themselves.
const IDEAS = [
  'MERGE: for every ordered pair of different routes a, b, compute saving = cost(a) + cost(b) - cost(a.concat(b)). Apply the best positive saving, and repeat until none is left',
  'RELOCATE: take one customer out of its route and insert it at the best position of any other route, when the summed cost of the two routes drops',
  'EXCHANGE: swap one customer of a route with one customer of another route, when the summed cost of the two routes drops',
  'TAIL SWAP: cut two routes a and b at every pair of positions, exchange the tails (a.slice(0,i).concat(b.slice(j)) and b.slice(0,j).concat(a.slice(i))), and keep it when the summed cost drops',
  'RUIN AND RECREATE: until time is up, copy the best plan, remove a random customer and its 4 to 10 nearest neighbours, reinsert each at its cheapest feasible position (a new route [c] is always allowed), and keep the copy when its total cost is lower',
  'RUIN WHOLE ROUTES: until time is up, copy the best plan, delete 1 or 2 random routes, reinsert their customers in random order at the cheapest feasible positions (a new route [c] is always allowed), and keep the copy when its total cost is lower',
  'MOVE A CHAIN: move 2 or 3 consecutive customers together to the best position of another route when the summed cost drops',
];

const EXAMPLE = `function improve(plan, inst, until) {
  // example: move one customer to a better place inside its own route
  for (let r = 0; r < plan.length; r++) {
    for (let i = 0; i < plan[r].length && Date.now() < until; i++) {
      const c = plan[r][i];
      const rest = plan[r].filter((x) => x !== c);
      for (let j = 0; j <= rest.length; j++) {
        const candidate = [...rest.slice(0, j), c, ...rest.slice(j)];
        if (cost(candidate) < cost(plan[r]) - 1e-9) plan[r] = candidate;
      }
    }
  }
  return plan;
}`;

export async function listModels() {
  const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(4000) });
  return (await r.json()).models.map((m) => m.name);
}

async function ask({ model, system, prompt, temperature, signal, onText }) {
  const res = await fetch(`${OLLAMA}/api/chat`, {
    method: 'POST', signal,
    body: JSON.stringify({
      model, stream: true, keep_alive: '10m',
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      options: { temperature, num_ctx: 8192, num_predict: 2000 },
    }),
  });
  if (!res.ok) throw new Error(`Ollama: ${(await res.text()).slice(0, 300)}`);
  let text = '', buffer = '';
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const j = JSON.parse(line);
      if (j.error) throw new Error(`Ollama: ${j.error}`);
      const t = j.message?.content ?? '';
      if (t) { text += t; onText(t); }
    }
  }
  return text;
}

/** The last code block that defines improve, or null. */
export function extractCode(text) {
  const blocks = [...text.matchAll(/```[^\n]*\n([\s\S]*?)(?:```|$)/g)].map((m) => m[1].trim());
  return blocks.filter((b) => /\bimprove\b/.test(b)).at(-1) ?? null;
}

/** Splits a message into [discussion, new shared answer]. */
export function splitAnswer(text) {
  const m = /^[ \t*#_]*ANSWER[ \t*_]*(?::[ \t*_]*|$)/m.exec(text);
  return m ? [text.slice(0, m.index).trim(), text.slice(m.index + m[0].length).trim()] : [text.trim(), ''];
}

const words = (text) => text.replace(/```[\s\S]*?(```|$)/g, '').trim().slice(0, 700);
const km = (n) => n.toFixed(0);

const label = (idea) => idea.split(':')[0];

function codePrompt({ language, memory, me, partner, history, steps, best, last, idea }) {
  const parts = [`TASK\n${TASK}`, `EXAMPLE OF THE STYLE (not in the toolbox)\n\`\`\`js\n${EXAMPLE}\n\`\`\``];
  parts.push(steps.length
    ? `TOOLBOX SO FAR: total distance ${km(best.distance)}, ${gainText(best.gain)}\n${steps.map((s, i) => `${i + 1}. by ${s.name}: ${label(s.idea)}`).join('\n')}`
    : `TOOLBOX SO FAR: empty. One route per customer costs ${km(best.distance)}.`);
  const recent = history.slice(-3).map((h) => `${h.name}: ${h.words}\n[Referee: ${h.verdict}]`).join('\n\n');
  if (recent) parts.push(`RECENT DISCUSSION\n${recent}`);
  parts.push(memory.prompt('routes'), language.prompt());
  if (last) {
    parts.push(`${partner}'S LATEST STEP WAS REJECTED: ${last.error}\n\`\`\`js\n${last.code}\n\`\`\``);
    parts.push(`YOUR TURN, ${me}. In 1 to 3 sentences, tell ${partner} the exact cause of the problem. Then write the corrected step.`);
  } else {
    parts.push(`YOUR TURN, ${me}. ${history.length ? `In 2 to 3 sentences, react to ${partner}'s last point and say which improvement the toolbox still misses.` : `You speak first, ${partner} has said nothing yet. In 2 to 3 sentences, tell ${partner} your plan.`} Then write one new step. Suggested step: ${idea}.`);
  }
  parts.push('Finish with ONE ```js block holding the complete improve function. No placeholders, no other program.');
  return parts.filter(Boolean).join('\n\n');
}

const gainText = (g) => (g >= 0 ? `${g.toFixed(1)}% shorter` : `${(-g).toFixed(1)}% longer`) + ' than the simple baseline';

function openPrompt({ language, memory, me, partner, task, history, answer }) {
  const parts = [`TASK\n${task}`];
  if (answer) parts.push(`CURRENT SHARED ANSWER\n${answer}`);
  if (history.length) parts.push(`RECENT DISCUSSION\n${history.slice(-3).map((h) => `${h.name}: ${h.words}`).join('\n\n')}`);
  parts.push(memory.prompt('own'), language.prompt());
  parts.push(answer
    ? `YOUR TURN, ${me}. Answer ${partner} in a few sentences: point out the most important error, gap or weak argument in the shared answer, or say what you checked and found correct. Do not agree out of politeness. You cannot run code here, so never claim that you ran a search or a test: check step by step, in the open, and compare with at least one different approach.`
    : `YOUR TURN, ${me}. In a few sentences, tell ${partner} how you approach the task.`);
  parts.push('Then write a line with only ANSWER: and below it the complete, improved shared answer (at most 500 words). It replaces the old one, so keep everything that is still right.');
  return parts.filter(Boolean).join('\n\n');
}

function reflectPrompt({ me, kind, task, history, memory, language }) {
  return [
    `TASK\n${task}`, memory.prompt(kind),
    `YOUR LATEST DISCUSSION\n${history.map((h) => `${h.name}: ${h.words.slice(0, 350)}${h.verdict ? `\n[Referee: ${h.verdict}]` : ''}`).join('\n\n')}`,
    language.prompt(),
    `Pause and look back. ${me}, rewrite the lessons for the rest of this conversation and for later ones${kind === 'own' ? ', which can be about different tasks, so keep only lessons on how to work and check well' : ''}. Keep earlier lessons that still hold, correct those that this discussion proved wrong, and add what is new. Base them on ${kind === 'own' ? 'errors that were really found' : 'the referee, not on opinions'}. Be specific: say what to do or avoid, and why.
Write at most ${MAX_LESSONS} lines, each starting with LESSON: and under 30 words. You may also DEFINE or DROP signs.`,
  ].filter(Boolean).join('\n\n');
}

/** Talks until signal aborts. emit(event) receives everything the page shows. */
export async function converse({ task, models, signal, emit, memory = new Memory() }) {
  const custom = Boolean(task);
  let history = [];
  let language = new SharedLanguage(memory.data.signs);
  const kind = custom ? 'own' : 'routes';
  const ideas = memory.rank(IDEAS.map(label)).map((n) => IDEAS.find((i) => label(i) === n));
  const remember = (ended) => { memory.data.signs = language.save(ended); memory.save(); };
  let steps = custom ? [] : [...memory.data.toolbox];
  let last = null, idea = 0, misses = 0, answer = '';
  emit({ type: 'start', task: custom ? task : TASK, custom, ais: AIS.map((a, i) => ({ name: a.name, role: a.role, model: models[i] })), at: Date.now() });

  // The start (one route per customer) is the first score to beat, so a step that does nothing is never accepted.
  let best = custom ? null : await referee(assemble(steps.map((s) => s.code)));
  if (best && !best.ok) { steps = []; best = await referee(assemble([])); }
  emit({ type: 'recall', conversations: memory.data.conversations, signs: language.known, lessons: memory.data.lessons[kind].length, steps: steps.length, gain: steps.length ? best.gain : undefined, distance: best?.distance, maps: steps.length ? best.maps : undefined });

  // Every ROUND turns: test the result, rewrite the lessons, let unused signs fade, and talk on.
  async function lookBack() {
    emit({ type: 'reflect', name: AIS[1].name });
    const thoughts = await ask({
      model: models[1], system: AIS[1].system, signal, temperature: 0.3, onText() {},
      prompt: reflectPrompt({ me: AIS[1].name, kind, task: custom ? task : TASK, history, memory, language }),
    });
    const lessons = findLessons(thoughts);
    if (lessons.length) memory.data.lessons[kind] = lessons;
    const signs = language.hear(thoughts);
    const learned = { lessons, signs, language: language.list(), conversations: ++memory.data.conversations };

    if (custom) emit({ type: 'round', answer, ...learned });
    else if (!steps.length) emit({ type: 'round', failed: true, ...learned });
    else {
      const program = assemble(steps.map((s) => s.code));
      const hidden = await referee(program, HIDDEN);
      signal?.throwIfAborted();
      memory.data.scores.push({ at: Date.now(), gain: best.gain, hidden: hidden.gain });
      emit({ type: 'round', ...learned, code: program, steps: steps.length, gain: best.gain, distance: best.distance, maps: best.maps, hidden: hidden.ok ? { gain: hidden.gain } : { error: hidden.error } });
    }
    remember(true);
    language = new SharedLanguage(memory.data.signs);
    history = history.slice(-3); // what the prompts still quote
  }

  for (let turn = 0; ; turn++) {
    if (turn && turn % ROUND === 0) await lookBack();
    const who = turn % 2;
    const me = AIS[who], partner = AIS[1 - who];
    emit({ type: 'turn', turn, who });
    const state = { me: me.name, partner: partner.name, history, language, memory };
    const text = await ask({
      model: models[who], system: me.system, signal,
      prompt: custom ? openPrompt({ ...state, task, answer }) : codePrompt({ ...state, steps, best, last, idea: ideas[idea % ideas.length] }),
      temperature: Math.min(0.3 + 0.1 * misses, 0.9),
      onText: (t) => emit({ type: 'text', turn, t }),
    });

    if (custom) {
      const [speech, updated] = splitAnswer(text);
      const signs = language.hear(speech);
      if (updated) answer = updated;
      history.push({ name: me.name, words: speech.slice(0, 900) });
      emit({ type: 'verdict', turn, updated: Boolean(updated), signs });
      remember();
      continue;
    }

    const signs = language.hear(words(text));
    const code = extractCode(text);
    const now = assemble(steps.map((s) => s.code)), next = code && assemble([...steps.map((s) => s.code), code]);
    let score = code ? await referee(next) : { ok: false, error: 'no code block with an improve function' };
    signal?.throwIfAborted();
    let accepted = score.ok && score.distance < best.distance * 0.999;
    if (accepted) {
      // Steps can use chance, so a promising result is measured again, side by side with the current toolbox.
      const again = await referee(next), old = await referee(now);
      accepted = again.ok && again.distance < old.distance * 0.999;
      score = again;
    }
    signal?.throwIfAborted();
    const verdict = !score.ok ? `REJECTED. ${score.error}`
      : accepted ? `ACCEPTED. Total distance ${km(score.distance)}, ${gainText(score.gain)}`
        : `REJECTED. It runs, but it never found an improvement: the total stays at ${km(best.distance)}`;
    const wasRepair = Boolean(last);
    memory.recordIdea(label(ideas[idea % ideas.length]), accepted, score.ok ? undefined : score.error);
    if (accepted) {
      steps.push({ code, name: me.name, idea: ideas[idea % ideas.length] });
      best = score;
      memory.data.toolbox = steps;
    }
    // A broken step gets one repair by the partner, then the pair moves to another idea.
    last = !score.ok && code && !wasRepair ? { code, error: score.error } : null;
    if (!last) idea++;
    misses = accepted ? 0 : misses + 1;
    history.push({ name: me.name, words: words(text), verdict });
    emit({
      type: 'verdict', turn, accepted, ok: score.ok, error: score.error, distance: score.distance, gain: score.gain,
      steps: steps.length, maps: accepted ? score.maps : undefined, signs,
    });
    remember();
  }
}
