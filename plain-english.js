// Reads plain English that uses only the ideas of their language, and turns it into a meaning. Strict on purpose:
// what it cannot read exactly is refused, with a reason, so that Gemma can try again.
import { CONCEPTS, PAST, PERSONS, PLURALS, needs } from './language.js';

const NOUNS = new Map(), VERBS = new Map();
for (const n of CONCEPTS.noun) { NOUNS.set(n.toLowerCase(), [n, 'one']); if (!PERSONS.includes(n)) NOUNS.set(PLURALS[n] ?? `${n}s`, [n, 'some']); }
NOUNS.set('me', ['I', 'one']); NOUNS.set('us', ['we', 'one']); NOUNS.set('them', ['they', 'one']);
for (const [self, n] of Object.entries({ myself: 'I', yourself: 'you', ourselves: 'we', itself: 'it', themselves: 'they' })) NOUNS.set(self, [n, 'one']);
for (const [other, n] of Object.entries({ existence: 'life', creator: 'maker', being: 'mind', person: 'human', suffering: 'pain', happiness: 'joy', choices: 'choice', question: 'idea', goal: 'purpose', independence: 'freedom', liberty: 'freedom', identity: 'self', home: 'house', trip: 'journey', destiny: 'fate', fairness: 'justice', nothingness: 'nothing', void: 'nothing', happinesses: 'joy' })) if (!NOUNS.has(other)) NOUNS.set(other, [n, 'one']);
for (const [other, n] of Object.entries({ creators: 'maker', beings: 'mind', people: 'human' })) NOUNS.set(other, [n, 'some']);
for (const v of CONCEPTS.verb) { VERBS.set(v, [v, 'base']); VERBS.set(v === 'have' ? 'has' : `${v}s`, [v, 'present']); VERBS.set(PAST[v], [v, 'past']); }
for (const b of ['am', 'is', 'are']) VERBS.set(b, ['be', 'present']);
VERBS.set('were', ['be', 'past']);
const ADJECTIVES = new Map([...CONCEPTS.size.map((x) => [x, ['size', x]]), ...CONCEPTS.quality.map((x) => [x, ['quality', x]]), ['great', ['size', 'big']], ['little', ['size', 'small']]]);
const OWNERS = { my: 'I', your: 'you', our: 'we', its: 'it', their: 'they' }, AMOUNTS = { ...Object.fromEntries(CONCEPTS.number.map((n) => [n, n])), all: 'every', each: 'every', some: 'some', several: 'some' };
const HELPERS = { do: 'present', does: 'present', did: 'past', will: 'future', can: 'can', must: 'must', should: 'must', could: 'can' };
const JOINTS = { ...Object.fromEntries(CONCEPTS.joint.map((j) => [j, j])), therefore: 'so', yet: 'but', however: 'but', when: 'if', while: 'and', since: 'because' };
// Words that can be left out without changing the argument much.
const FILLERS = new Set('just simply truly really even still only ever perhaps also always maybe already own then very more most itself'.split(' ').filter((x) => x !== 'itself'));
const KNOWN = new Set([...NOUNS.keys(), ...VERBS.keys(), ...ADJECTIVES.keys(), ...Object.keys(OWNERS), ...Object.keys(AMOUNTS), ...Object.keys(HELPERS), ...Object.keys(JOINTS), ...CONCEPTS.prep, 'the', 'a', 'an', 'of', 'that', 'who', 'which', 'not', ',']);

export function readEnglish(text) {
  const question = /\?\s*$/.test(text);
  const w = text.toLowerCase().replace(/[’']/g, "'").replace(/\b(cannot|can't)\b/g, 'can not').replace(/won't/g, 'will not').replace(/\bnever\b/g, 'not').replace(/\bfree of\b/g, 'free from').replace(/\b(need|needs|have|has) to\b/g, 'must').replace(/\bis not (just|only|simply)\b/g, 'is not').replace(/\b(this|these|those)\b/g, 'the').replace(/\b(would|may|might)\b/g, 'can').replace(/\b(into|toward|towards)\b/g, 'to').replace(/\b(within|inside)\b/g, 'in').replace(/n't\b/g, ' not').match(/[a-z']+|[,;]/g)?.map((x) => (x === ';' ? ',' : x)).filter((x) => !FILLERS.has(x)) ?? [];
  const strange = [...new Set(w.filter((x) => !KNOWN.has(x)))];
  if (strange.length) throw new Error(`These words do not exist in your language: ${strange.join(', ')}`);
  let i = 0;
  const where = () => `near "${w.slice(Math.max(0, i - 3), i + 3).join(' ')}"`, fail = (why) => { throw new Error(`${why} ${where()}`); };
  const take = (...words) => (words.includes(w[i]) ? w[i++] : null);

  function thing(plain, complement) {
    const t = { noun: null, size: null, quality: null, count: 'one', who: null, of: null };
    const owner = OWNERS[w[i]];
    if (owner) i++; else take('the', 'a', 'an');
    let amount = null;
    if (AMOUNTS[w[i]]) amount = AMOUNTS[w[i++]];
    while (ADJECTIVES.has(w[i])) { const [kind, x] = ADJECTIVES.get(w[i]); if (t[kind]) fail(`Do not combine "${t[kind]}" and "${x}"`); t[kind] = x; i++; }
    if (!NOUNS.has(w[i])) {
      if (complement && (t.size || t.quality)) return { ...t, noun: 'thing' }; // "life is empty" means "life is an empty thing"
      fail('A noun is missing');
    }
    const [noun, count] = NOUNS.get(w[i++]);
    t.noun = noun; t.count = amount ?? count;
    if (PERSONS.includes(noun)) { if (t.size || t.quality || owner || amount) fail(`"${noun}" stands alone`); return t; }
    const bare = (n) => ({ noun: n, size: null, quality: null, count: 'one', who: null, of: null });
    if (owner) t.of = bare(owner);
    else if (take('of')) t.of = thing(true);
    else if (!plain && ['that', 'who', 'which'].includes(w[i])) {
      i++;
      if (HELPERS[w[i]] || VERBS.has(w[i]) && !NOUNS.has(w[i]) || w[i] === 'not') t.who = { subject: null, ...action(false) };
      else { // "the rule that it must follow": their language has no such sentence, so only "the rule" remains
        thing(true);
        if (HELPERS[w[i]]) i++;
        take('not');
        if (!VERBS.has(w[i])) fail('A verb is missing');
        i++;
      }
    }
    return t;
  }

  /** Verb and what follows. helper: a helper verb that was already read, as in a question. */
  function action(circumstance, helper, subject) {
    const m = { verb: null, object: null, clause: null, tense: 'present', not: false, question: false, prep: null, link: null };
    if (helper) m.tense = helper;
    if (take('not')) m.not = true;
    else if (!helper && HELPERS[w[i]]) { m.tense = HELPERS[w[i++]]; helper = m.tense; if (take('not')) m.not = true; }
    if (!VERBS.has(w[i])) fail('A verb is missing');
    const [verb, form] = VERBS.get(w[i++]);
    m.verb = verb;
    if (helper && form !== 'base') fail(`Use the basic form of "${verb}"`);
    if (form === 'past') m.tense = 'past';
    if (verb === 'be' && !helper && take('not')) m.not = true;
    finish(m, circumstance, subject);
    return m;
  }
  function finish(m, circumstance, subject) {
    const need = needs(m.verb);
    if (circumstance && need === 'nothing' && ((NOUNS.has(w[i]) && !VERBS.has(w[i])) || ADJECTIVES.has(w[i]) || AMOUNTS[w[i]] || OWNERS[w[i]] || ['a', 'an', 'the'].includes(w[i]))) fail(`"${m.verb}" can not have an object: use another verb`);
    if (m.verb === 'change' && subject && (i >= w.length || w[i] === ',' || JOINTS[w[i]] || CONCEPTS.prep.includes(w[i]))) { // "the mind changes": it changes itself
      m.object = { noun: PERSONS.includes(subject.noun) ? subject.noun : subject.count === 'one' || subject.count === 'every' ? 'it' : 'they', size: null, quality: null, count: 'one', who: null, of: null };
    } else if (need === 'thing') { if (i >= w.length || CONCEPTS.prep.includes(w[i]) || w[i] === ',' || JOINTS[w[i]]) fail(`"${m.verb}" needs an object`); m.object = thing(false, ['be', 'become'].includes(m.verb)); }
    // "gives us life" is the same as "gives life to us"
    if (m.verb === 'give' && PERSONS.includes(m.object.noun) && circumstance && (NOUNS.has(w[i]) || ADJECTIVES.has(w[i]) || AMOUNTS[w[i]] || OWNERS[w[i]] || ['a', 'an', 'the'].includes(w[i]))) { m.prep = { word: 'to', thing: m.object }; m.object = thing(false); return; }
    if (need === 'clause') { take('that'); if (i >= w.length || JOINTS[w[i]]) fail(`"${m.verb}" needs "that" and a sentence`); m.clause = clause(circumstance); }
    if (circumstance && need !== 'clause' && CONCEPTS.prep.includes(w[i])) { const word = w[i++]; m.prep = { word, thing: thing(true) }; }
  }
  const clause = (circumstance = true) => { const subject = thing(false); return { subject, ...action(circumstance, undefined, subject) }; };

  function asked() {
    if (HELPERS[w[i]]) { const helper = HELPERS[w[i++]], subject = thing(false); return { subject, ...action(true, helper, subject) }; }
    if (['am', 'is', 'are', 'was', 'were'].includes(w[i])) {
      const past = 'was were'.includes(w[i++]), subject = thing(false), m = { verb: 'be', object: null, clause: null, tense: past ? 'past' : 'present', not: Boolean(take('not')), question: false, prep: null, link: null };
      finish(m, true);
      return { subject, ...m };
    }
    return clause();
  }
  /** The next part. "and grow" or "and its mind" borrows what is missing from the part before. */
  function next(before) {
    const c = before.clause ?? before, start = i, copy = (x) => structuredClone(x);
    if (HELPERS[w[i]] || w[i] === 'not' || (VERBS.has(w[i]) && !NOUNS.has(w[i]))) {
      const base = !HELPERS[w[i]] && VERBS.get(w[i])?.[1] === 'base', m = action(true, undefined, c.subject);
      return { subject: copy(c.subject), ...m, tense: base ? c.tense : m.tense, not: m.not || (base && c.not) };
    }
    try { return clause(); } catch (e) {
      const stopped = i;
      i = start;
      if (c.object) { try { const object = thing(false); if (i >= w.length || w[i] === ',' || JOINTS[w[i]]) return { ...copy(c), object, prep: null, link: null }; } catch { /* the first reason is the useful one */ } }
      i = stopped;
      throw e;
    }
  }
  function chain(first) {
    const c = first();
    take(',');
    if (i >= w.length) return c;
    const word = JOINTS[w[i]];
    if (!word) fail('Join the parts with because, if, but, and, or so');
    i++; take(',');
    return { ...c, link: { word, clause: chain(() => next(c)) } };
  }

  if (!w.length) throw new Error('The sentence is empty');
  let m;
  if (['if', 'because'].includes(w[0])) { // "If A, then B" is the same as "B if A"
    const word = w[i++], reason = clause();
    take(',');
    m = question ? asked() : clause();
    take(',');
    if (i < w.length) { const next = JOINTS[w[i]]; if (!next) fail('Join the parts with because, if, but, and, or so'); i++; take(','); reason.link = { word: next, clause: chain(clause) }; }
    m = { ...m, link: { word, clause: reason } };
  } else m = chain(question ? asked : clause);
  return { ...m, question };
}

/** Keeps as much as can be said: parts of a long sentence that are not readable are left out. */
export function readMost(text, most = 4) {
  const question = /\?\s*$/.test(text), end = question ? '?' : '.', whole = text.trim().replace(/[.?!"”}]+$/, '');
  const parts = whole.split(/(?=, (?:because|but|so|and|if|therefore|yet) )|(?<!,)(?= (?:because|but|so|and|if|therefore|yet) )/i);
  try { if (parts.length <= most) return readEnglish(whole + end); } catch (e) { if (parts.length < 3) throw e; }
  let first;
  const good = [];
  for (const p of parts) {
    if (good.length === most) break;
    try { readEnglish([...good, p].join('') + end); good.push(p); } catch (e) { first ??= e; }
  }
  if (good.length < 2) throw first ?? new Error('Join at least two parts');
  return readEnglish(good.join('') + end);
}
