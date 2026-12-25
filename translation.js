// Checks a human's English translation without giving the answer away.
import { CONCEPTS, PAST, PLURALS, english } from './language.js';

const LOOKUP = new Map(Object.values(CONCEPTS).flat().map((w) => [w, [w]]));
const add = (list, extra) => list.split(' ').forEach((pair) => { const [form, base] = pair.split(':'); LOOKUP.set(form, [...extra, base]); });
for (const n of CONCEPTS.noun) LOOKUP.set(PLURALS[n] ?? `${n}s`, [n, 'PLURAL']);
for (const v of CONCEPTS.verb) { LOOKUP.set(`${v}s`, [v]); LOOKUP.set(PAST[v], ['PAST', v]); }
LOOKUP.set('were', ['PAST', 'be']);
add('has:have is:be are:be am:be i:I me:I us:we them:they of:OF ai:machine creator:maker large:big great:big little:small therefore:so home:house trip:journey destiny:fate fairness:justice nothingness:nothing void:nothing present:gift 2:two 3:three all:every each:every', []);
add('my:I your:you our:we its:it their:they', ['OF']);
const IGNORE = new Set('the a an some several do does that who which'.split(' '));

/** English to a list of meaning pieces. Time words are moved next to their verb. */
export function pieces(text) {
  const out = [], unknown = [];
  let time = null;
  const clean = text.toLowerCase().replace(/[’']/g, "'").replace(/won't/g, 'will not').replace(/\b(cannot|can't)\b/g, 'can not').replace(/n't\b/g, ' not');
  for (const w of clean.match(/[a-z0-9]+/g) ?? []) {
    if (w === 'did') time = 'PAST';
    else if (w === 'will') time = 'FUTURE';
    else if (['can', 'could'].includes(w)) time = 'CAN';
    else if (['must', 'should'].includes(w)) time = 'MUST';
    else if (w === 'not') out.push('NOT');
    else if (LOOKUP.has(w)) {
      const found = LOOKUP.get(w), base = found.find((p) => CONCEPTS.verb.includes(p));
      if (base && time && !found.includes('PAST')) out.push(time);
      if (base) time = null;
      // "two minds" and "two mind" mean the same, the number already says it
      if (found[1] === 'PLURAL' && out.slice(-3).some((p, i, a) => CONCEPTS.number.includes(p) && a.slice(i + 1).every((q) => CONCEPTS.size.includes(q) || CONCEPTS.quality.includes(q)))) out.push(found[0]);
      else out.push(...found);
    } else if (!IGNORE.has(w)) unknown.push(w);
  }
  if (/\?\s*$/.test(text)) out.push('QUESTION');
  return { list: out, unknown };
}

/** Compares a human translation with the real meaning: only counts, never which piece is wrong. */
export function compare(text, meaning) {
  const guess = pieces(text), real = pieces(english(meaning)).list, left = [...real];
  let right = 0;
  for (const p of guess.list) { const i = left.indexOf(p); if (i >= 0) { left.splice(i, 1); right++; } }
  const solved = guess.unknown.length === 0 && String(guess.list) === String(real);
  return { right, total: real.length, extra: guess.list.length - right, solved, order: !solved && right === real.length && guess.list.length === right, unknown: guess.unknown };
}

/** Everything their world contains, so humans know which English words can occur. */
export const WORLD = {
  Things: CONCEPTS.noun, Actions: CONCEPTS.verb, Sizes: CONCEPTS.size, Qualities: CONCEPTS.quality, Amounts: CONCEPTS.number, 'Linking words': [...CONCEPTS.prep, ...CONCEPTS.joint],
  Grammar: ['plural', 'past', 'future', 'can', 'must', 'not', 'question', 'that', 'of'],
};
