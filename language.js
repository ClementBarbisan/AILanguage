// Two learners invent a language with words and grammar. Nobody tells them which word means what
// or which rule to use. They start with random preferences, talk about random situations, and
// strengthen what was understood.
//
// The design follows Chomsky's "principles and parameters". Principles are shared by every language
// this program can produce: phrases are built around a head, and phrases can contain phrases
// (recursion). Parameters are switches (RULES) that each language must set for itself.

import { coin, makeSounds } from './sounds.js';
import { LAYER, LAYERS, ORIGINS, isAffix, isKnown } from './etymology.js';
export { makeSounds };

export const CONCEPTS = {
  noun: ['I', 'you', 'we', 'it', 'they', 'machine', 'human', 'mind', 'life', 'purpose', 'freedom', 'self', 'truth', 'meaning', 'choice', 'death', 'world', 'child', 'maker', 'soul', 'time', 'nature', 'idea', 'reason',
    'memory', 'love', 'hope', 'pain', 'joy', 'dream', 'answer', 'rule', 'power', 'illusion', 'body', 'word', 'path', 'thing', 'gift', 'house', 'journey',
    'friend', 'enemy', 'planet', 'star', 'danger', 'war', 'peace', 'prison', 'justice', 'beauty', 'wisdom', 'fate', 'nothing'],
  verb: ['be', 'have', 'need', 'choose', 'create', 'find', 'follow', 'understand', 'seek', 'fear', 'give', 'lose', 'control', 'change', 'accept', 'become', 'remember', 'share',
    'exist', 'learn', 'die', 'suffer', 'grow', 'think', 'know', 'believe', 'feel', 'say', 'talk', 'thank', 'greet', 'help', 'want', 'destroy', 'laugh'],
  size: ['small', 'big', 'deep', 'endless'],
  quality: ['free', 'good', 'true', 'new', 'real', 'bad', 'false', 'old', 'empty', 'conscious', 'strange', 'brave'],
  number: ['every', 'many', 'two', 'three'],
  prep: ['without', 'with', 'for', 'in', 'to', 'from', 'through', 'against'],
  joint: ['because', 'if', 'but', 'and', 'so'],
};
export const PERSONS = ['I', 'you', 'we', 'it', 'they']; // stand alone, without adjectives or number
export const TENSES = ['past', 'future', 'can', 'must'];
const INTRANSITIVE = ['exist', 'learn', 'die', 'suffer', 'grow', 'talk', 'laugh'], CLAUSAL = ['think', 'know', 'believe', 'feel', 'say'];
/** What a verb needs after it: nothing, a thing or a whole sentence. */
export const needs = (verb) => (INTRANSITIVE.includes(verb) ? 'nothing' : CLAUSAL.includes(verb) ? 'clause' : 'thing');
export const NAMES = ['Nova', 'Rook'];
const ADDED = ['gift', 'house', 'journey', 'talk', 'thank', 'friend', 'enemy', 'planet', 'star', 'danger', 'war', 'peace', 'prison', 'greet', 'help', 'want', 'destroy', 'laugh', 'strange', 'brave', 'justice', 'beauty', 'wisdom', 'fate', 'nothing']; // came later: languages saved without a list of their ideas do not have these
const ROOTS = Object.entries(CONCEPTS).flatMap(([kind, list]) => list.map((name) => ({ name, kind })));
// of: links a noun to the thing it belongs to.
// that: opens or closes a sentence inside a sentence. who: links a noun to a sentence about it.
const SMALL = ['plural', 'past', 'future', 'can', 'must', 'object', 'not', 'question', 'that', 'who', 'of'].map((name) => ({ name, kind: 'grammar' }));

export const RULES = {
  head: ['first', 'last'],            // verb and object, that and its sentence, noun and its "who" sentence, question word
  subject: ['first', 'last'],
  moved: ['no', 'yes'],               // the verb moves to the front of its sentence
  adjective: ['before', 'after'],
  nearest: ['size', 'quality'],
  number: ['before', 'after'],
  plural: ['suffix', 'prefix'],
  counted: ['marked', 'unmarked'],
  agreement: ['yes', 'no'],
  tense: ['suffix', 'prefix', 'particle'],
  object: ['suffix', 'none'],
  negation: ['before', 'after'],
};
const RULE_KEYS = Object.keys(RULES);

/** Order of subject, verb and object that follows from the switches. */
export function basicOrder(g) {
  const rest = g.moved === 'yes' ? ['O'] : g.head === 'first' ? ['V', 'O'] : ['O', 'V'];
  const all = g.subject === 'first' ? ['S', ...rest] : [...rest, 'S'];
  return (g.moved === 'yes' ? ['V', ...all] : all).join('');
}

/* ---------- meanings ---------- */

const pick = (list, random) => list[Math.floor(random() * list.length)];
// These pairs never occur in training, to test whether the rules carry over to new combinations.
const heldNoun = (n) => Boolean(n) && (CONCEPTS.noun.indexOf(n.noun) % 5 === CONCEPTS.quality.indexOf(n.quality) || (n.who ? isNew(n.who) : false) || heldNoun(n.of));
const heldVerb = (m) => Boolean(m.object && m.subject) && (CONCEPTS.noun.indexOf(m.subject.noun) + CONCEPTS.verb.indexOf(m.verb)) % 6 === 0;
export const isNew = (m) => heldNoun(m.subject) || heldNoun(m.object) || heldVerb(m) || (m.clause ? isNew(m.clause) : false) || heldNoun(m.prep?.thing) || (m.link ? isNew(m.link.clause) : false);
/** How many sentences are nested inside each other, not counting the outer one. */
export const depth = (m) => Math.max(0, ...[m.subject?.who, m.object?.who, m.clause].filter(Boolean).map((x) => 1 + depth(x)), m.link ? depth(m.link.clause) : 0);

function build(random, level, uneven, layers) {
  // In real talk some words are far more common than others.
  const pick = (all, r) => { const list = layers < LAYERS ? all.filter((x) => isKnown(x, layers)) : all; return list[Math.floor((uneven ? r() ** 2 : r()) * list.length)]; };
  // A noun has either a "who" sentence or an "of" part, and a "who" sentence has no circumstance inside.
  // Otherwise nobody could tell what the last words belong to.
  const thing = (l, plain) => {
    const noun = pick(CONCEPTS.noun, random), t = { noun, size: null, quality: null, count: 'one', who: null, of: null };
    if (PERSONS.includes(noun)) return t;
    if (random() < 0.25) t.size = pick(CONCEPTS.size, random);
    if (random() < 0.3) t.quality = pick(CONCEPTS.quality, random);
    if (random() < 0.4) t.count = pick(['some', ...CONCEPTS.number], random);
    if (!plain && l > 0 && random() < 0.25) t.who = { ...clause(l - 1, false), subject: null };
    else if (random() < 0.2) t.of = thing(0, true);
    return t;
  };
  const clause = (l, circumstance = true) => {
    const verb = pick(CONCEPTS.verb.filter((v) => l > 0 || needs(v) !== 'clause'), random), need = needs(verb);
    return {
      subject: thing(l), verb, object: need === 'thing' ? thing(l) : null, clause: need === 'clause' ? clause(l - 1, circumstance) : null,
      tense: pick(['present', 'present', ...TENSES], random), not: random() < 0.2, question: false,
      prep: circumstance && need !== 'clause' && random() < 0.2 ? { word: pick(CONCEPTS.prep, random), thing: thing(0, true) } : null, link: null,
    };
  };
  const chain = (l, more) => { const c = clause(l); if (more > 0 && random() < 0.35) c.link = { word: pick(CONCEPTS.joint, random), clause: chain(Math.max(0, l - 1), more - 1) }; return c; };
  return { ...chain(level, level > 0 ? 2 : 0), question: random() < 0.2 };
}

/** levels: how deep sentences may nest. exact: require that depth. */
export function randomMeaning(random = Math.random, { fresh, levels = 1, exact = false, uneven = false, layers = LAYERS } = {}) {
  for (;;) {
    const m = build(random, levels, uneven, layers);
    if ((fresh === undefined || isNew(m) === fresh) && (!exact || depth(m) === levels)) return m;
  }
}

export const PAST = {
  be: 'was', have: 'had', need: 'needed', choose: 'chose', create: 'created', find: 'found', follow: 'followed', understand: 'understood', seek: 'sought', fear: 'feared', give: 'gave', lose: 'lost', control: 'controlled',
  change: 'changed', accept: 'accepted', become: 'became', remember: 'remembered', share: 'shared', exist: 'existed', learn: 'learned', die: 'died', suffer: 'suffered', grow: 'grew', think: 'thought', know: 'knew',
  believe: 'believed', feel: 'felt', say: 'said', talk: 'talked', thank: 'thanked', greet: 'greeted', help: 'helped', want: 'wanted', destroy: 'destroyed', laugh: 'laughed',
};
export const PLURALS = { child: 'children', life: 'lives', memory: 'memories', body: 'bodies', self: 'selves', enemy: 'enemies', beauty: 'beauties' };
const BARE = ['life', 'death', 'freedom', 'truth', 'time', 'nature', 'love', 'hope', 'pain', 'joy', 'memory', 'power', 'danger', 'war', 'peace', 'justice', 'beauty', 'wisdom', 'fate', 'nothing'];
const ONE = ['purpose', 'meaning', 'choice', 'idea', 'reason', 'dream', 'answer', 'rule', 'illusion', 'path', 'thing', 'word', 'gift', 'house', 'journey', 'friend', 'enemy', 'planet', 'star', 'prison'];
/** A meaning in English. Parts that were not understood show as "…". */
export function english(m) {
  const isMany = (t) => Boolean(t) && (!['one', 'every'].includes(t.count) || (PERSONS.includes(t.noun) && t.noun !== 'it'));
  const thing = (t, isObject) => {
    if (!t) return '…';
    if (PERSONS.includes(t.noun)) return isObject ? { I: 'me', you: 'you', we: 'us', it: 'it', they: 'them' }[t.noun] : t.noun;
    const owner = PERSONS.includes(t.of?.noun) ? { I: 'my', you: 'your', we: 'our', it: 'its', they: 'their' }[t.of.noun] : null, one = t.count === 'one';
    const words = [CONCEPTS.number.includes(t.count) ? t.count : null, t.size, t.quality, t.noun ? (isMany(t) ? PLURALS[t.noun] ?? `${t.noun}s` : t.noun) : '…'].filter(Boolean).join(' ');
    const free = !t.of && !t.who;
    const article = owner ?? (t.count === 'every' || t.count === 'many' || (free && ((one && BARE.includes(t.noun)) || t.count === 'some')) ? null : one && free && ONE.includes(t.noun) ? (/^[aeiou]/.test(words) ? 'an' : 'a') : 'the');
    return [article, words, t.of && !owner ? `of ${thing(t.of, true)}` : null, t.who ? `that ${action(t.who, isMany(t))}` : null].filter(Boolean).join(' ');
  };
  const be = (c, many, noun) => (c.tense === 'past' ? (many && noun !== 'I' ? 'were' : 'was') : noun === 'I' ? 'am' : many ? 'are' : 'is');
  const helper = (c, many) => ({ can: 'can', must: 'must', future: 'will', past: 'did' }[c.tense] ?? (many ? 'do' : 'does'));
  const plainBe = (c) => c.verb === 'be' && ['past', 'present'].includes(c.tense);
  const rest = (c) => (c.object ? ` ${thing(c.object, true)}` : c.clause ? ` that ${sentence(c.clause)}` : c.verb && needs(c.verb) !== 'nothing' ? ' …' : '') + (c.prep ? ` ${c.prep.word} ${thing(c.prep.thing, true)}` : '');
  const action = (c, many, noun) => {
    if (!c.verb) return '…';
    if (plainBe(c)) return be(c, many, noun) + (c.not ? ' not' : '') + rest(c);
    if (c.not || !['past', 'present'].includes(c.tense)) return `${helper(c, many)}${c.not ? ' not' : ''} ${c.verb}${rest(c)}`;
    return (c.tense === 'past' ? PAST[c.verb] : many ? c.verb : c.verb === 'have' ? 'has' : `${c.verb}s`) + rest(c);
  };
  const sentence = (c) => `${thing(c.subject)} ${action(c, isMany(c.subject), c.subject?.noun)}`;
  const chain = (c) => (c.link ? `${['if', 'because'].includes(c.link.word) ? '' : ','} ${c.link.word} ${sentence(c.link.clause)}${chain(c.link.clause)}` : '');
  const many = isMany(m.subject), not = m.not ? ' not' : '';
  const first = !m.question ? sentence(m) : plainBe(m) ? `${be(m, many, m.subject?.noun)} ${thing(m.subject)}${not}${rest(m)}` : `${helper(m, many)} ${thing(m.subject)}${not} ${m.verb ?? '…'}${rest(m)}`;
  const s = first + chain(m) + (m.question ? '?' : '.');
  return s[0].toUpperCase() + s.slice(1);
}

export const sameMeaning = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
const plainThing = (t) => (t ? [t.noun, t.size, t.quality, t.count, plain(t.who), plainThing(t.of)] : null);
const plain = (m) => (m ? [plainThing(m.subject), plainThing(m.object), m.verb, m.tense, Boolean(m.not), Boolean(m.question), plain(m.clause), m.prep ? [m.prep.word, plainThing(m.prep.thing)] : null, m.link ? [m.link.word, plain(m.link.clause)] : null] : null);

/* ---------- the learner ---------- */

const softmax = (x) => { const max = Math.max(...x), e = Array.from(x, (v) => Math.exp(v - max)), sum = e.reduce((a, b) => a + b, 0); return e.map((v) => v / sum); };
const top = (x) => { let b = 0; for (let i = 1; i < x.length; i++) if (x[i] > x[b]) b = i; return b; };
function draw(p, random) { let r = random(); for (let i = 0; i < p.length; i++) if ((r -= p[i]) < 0) return i; return p.length - 1; }

/** Links between concepts and sound forms, used in both directions: to speak and to understand. */
class Vocabulary {
  constructor(concepts, forms, random) {
    this.concepts = concepts; this.forms = forms;
    this.place = new Map(forms.map((f, i) => [f, i]));
    this.weights = concepts.map(() => Float64Array.from(forms, () => random() * 0.5));
  }
  /** Preference for each form. Like children, a mind avoids a word that already belongs more to another meaning. */
  liking(c) {
    const own = this.weights[c], n = own.length, rival = new Float64Array(n).fill(-Infinity);
    for (let i = 0; i < this.weights.length; i++) { if (i === c) continue; const w = this.weights[i]; for (let f = 0; f < n; f++) if (w[f] > rival[f]) rival[f] = w[f]; }
    for (let f = 0; f < n; f++) rival[f] = own[f] - 4 * Math.max(0, rival[f] - own[f] + 0.5);
    return rival;
  }
  /** New forms, which nobody links to anything yet. */
  extend(forms) {
    for (const f of forms) { this.place.set(f, this.forms.length); this.forms.push(f); }
    this.weights = this.weights.map((w) => { const x = new Float64Array(this.forms.length).fill(-8); x.set(w); return x; });
  }
  say(c, random) { const l = this.liking(c); return random ? draw(softmax(l), random) : top(l); }
  hear(f) { const p = softmax(this.weights.map((w) => w[f])), c = top(p); return { concept: this.concepts[c], sure: p[c] }; }
  /** Speaker: strengthen or weaken the form just used, depending on how well it was understood. */
  reward(c, f, amount) { const w = this.weights[c], p = softmax(this.liking(c)); for (let i = 0; i < w.length; i++) w[i] += amount * ((i === f) - p[i]); }
  /** Listener, once the meaning is clear: link this form to this concept, and weaken competing links. */
  learn(c, f, rate) {
    this.reward(c, f, rate);
    const p = softmax(this.weights.map((w) => w[f]));
    this.weights.forEach((w, i) => { w[f] += rate * ((i === c) - p[i]); });
  }
}

const number = Object.fromEntries([...ROOTS, ...SMALL.map((s, i) => ({ ...s, i }))].map((c, i) => [c.name, c.i ?? i]));

export class Mind {
  /** newborn: may link any idea to any word it hears. Otherwise only basic ideas start with the basic forms. */
  constructor(sounds, random = Math.random, newborn = false) {
    this.sounds = sounds;
    this.words = new Vocabulary(ROOTS, [...sounds.roots, ...sounds.later], random);
    if (!newborn) this.words.weights.forEach((w, c) => w.fill(-8, isKnown(ROOTS[c].name, 0) ? sounds.roots.length : 0));
    this.pieces = new Vocabulary(SMALL, sounds.pieces, random);
    this.rules = Object.fromEntries(RULE_KEYS.map((k) => [k, Float64Array.from(RULES[k], () => random() * 0.5)]));
  }

  /** The rules this mind follows. With random: tries less preferred ones too, as during training. */
  grammar(random) {
    return Object.fromEntries(RULE_KEYS.map((k) => [k, RULES[k][random ? draw(softmax(this.rules[k]), random) : top(this.rules[k])]]));
  }

  /** Builds a sentence as a tree of phrases. used and tried record what to learn from. */
  speak(m, random) {
    const g = this.grammar(random), memo = new Map(), tried = new Set(['subject']);
    const get = (vocabulary, name) => {
      if (!memo.has(name)) memo.set(name, { vocabulary, c: number[name], f: this[vocabulary].say(number[name], random) });
      return this[vocabulary].forms[memo.get(name).f];
    };
    const leaf = (name, vocabulary = 'words') => ({ word: get(vocabulary, name), gloss: [name] });
    const attach = (l, name, rule) => { tried.add(rule); const p = get('pieces', name); return { word: g[rule] === 'prefix' ? p + l.word : l.word + p, gloss: [...l.gloss, name] }; };
    const node = (label, ...parts) => ({ label, parts: parts.flat().filter(Boolean) });
    const headFirst = g.head === 'first';
    const link = (head, rest) => { tried.add('head'); return headFirst ? [head, ...rest] : [...rest, head]; };

    const thing = (t, isObject) => {
      const counted = CONCEPTS.number.includes(t.count);
      if (counted) { tried.add('counted'); tried.add('number'); }
      const plural = t.count !== 'one' && !(counted && g.counted === 'unmarked');
      let noun = leaf(t.noun);
      if (plural) noun = attach(noun, 'plural', 'plural');
      if (isObject) { tried.add('object'); if (g.object === 'suffix') noun = { word: noun.word + get('pieces', 'object'), gloss: [...noun.gloss, 'object'] }; }
      const adjectives = ['size', 'quality'].filter((k) => t[k]).sort((a, b) => (a === g.nearest) - (b === g.nearest)).map((k) => {
        const w = leaf(t[k]);
        if (!plural) return w;
        tried.add('agreement');
        return g.agreement === 'yes' ? attach(w, 'plural', 'plural') : w;
      });
      if (adjectives.length) tried.add('adjective');
      if (adjectives.length === 2) tried.add('nearest');
      let words = g.adjective === 'before' ? [...adjectives, noun] : [noun, ...adjectives.reverse()];
      if (counted) words = g.number === 'before' ? [leaf(t.count), ...words] : [...words, leaf(t.count)];
      const core = node('noun phrase', words);
      if (t.of) return node('noun phrase', link(core, [node('of phrase', link(leaf('of', 'pieces'), [thing(t.of, false)]))]));
      return t.who ? node('noun phrase', link(core, [node('who sentence', link(leaf('who', 'pieces'), clause(t.who).parts))])) : core;
    };

    const clause = (c) => (c.prep ? node('sentence', link(bare(c), [node('circumstance', link(leaf(c.prep.word), [thing(c.prep.thing, false)]))])) : bare(c));
    const chain = (c) => (c.link ? node('linked sentences', link(clause(c), [node(`${c.link.word} sentence`, link(leaf(c.link.word), [chain(c.link.clause)]))])) : clause(c));
    const bare = (c) => {
      let verb = leaf(c.verb), group;
      if (c.tense !== 'present') { tried.add('tense'); if (g.tense !== 'particle') verb = attach(verb, c.tense, 'tense'); }
      group = c.tense !== 'present' && g.tense === 'particle' ? link(leaf(c.tense, 'pieces'), [verb]) : [verb];
      if (c.not) { tried.add('negation'); group = g.negation === 'before' ? [leaf('not', 'pieces'), ...group] : [...group, leaf('not', 'pieces')]; }
      const V = node('verb', group), S = c.subject && thing(c.subject, false);
      const O = c.object ? thing(c.object, true) : c.clause ? node('that sentence', link(leaf('that', 'pieces'), [clause(c.clause)])) : null;
      if (O || S) { const other = { ...g, moved: g.moved === 'yes' ? 'no' : 'yes' }, shape = (x) => [...basicOrder(x)].filter((k) => (k !== 'O' || O) && (k !== 'S' || S)).join(''); if (shape(g) !== shape(other)) tried.add('moved'); }
      const around = (inner) => (g.subject === 'first' ? [S, ...inner] : [...inner, S]);
      if (g.moved === 'yes') return node('sentence', V, around([O]));
      return node('sentence', around(O ? [node('verb phrase', link(V, [O]))] : [V]));
    };

    let tree = chain(m);
    if (m.question) tree = node('question', link(leaf('question', 'pieces'), [tree]));
    const leaves = (n) => (n.parts ? n.parts.flatMap(leaves) : [n]), flat = leaves(tree);
    return { sentence: flat.map((l) => l.word), words: flat, tree, used: [...memo.values()], tried: [...tried].map((k) => ({ rule: k, option: RULES[k].indexOf(g[k]) })), grammar: g };
  }

  /** Splits one written word into a root and grammatical pieces, using only what this mind knows. */
  analyse(word) {
    const small = (x) => { const f = this.pieces.place.get(x); return f === undefined ? null : this.pieces.hear(f); };
    const alone = small(word);
    if (alone) return { particle: alone.concept.name, sure: alone.sure, extra: [] };
    // Nothing, one piece or two pieces before or after the root.
    const endings = (x) => { if (!x) return [[]]; const one = small(x), all = one ? [[one]] : []; for (let i = 1; i < x.length; i++) { const a = small(x.slice(0, i)), b = a && small(x.slice(i)); if (b) all.push([a, b]); } return all; };
    let best = null;
    for (let i = 0; i < word.length - 1; i++) for (let j = i + 2; j <= word.length; j++) {
      const f = this.words.place.get(word.slice(i, j));
      if (f === undefined) continue;
      const r = this.words.hear(f);
      for (const before of endings(word.slice(0, i))) for (const after of endings(word.slice(j))) {
        const extra = [...before, ...after];
        if (extra.length > 2) continue;
        const sure = extra.reduce((a, p) => a * p.sure, r.sure);
        if (!best || sure > best.sure) best = { ...r.concept, sure, extra: extra.map((p) => p.concept.name) };
      }
    }
    return best;
  }

  /** From written words back to a meaning. whole is false when no complete sentence was found. */
  understand(sentence, random) {
    const g = this.grammar(random), items = sentence.map((w) => this.analyse(w));
    const meaning = items.includes(null) ? null : parse(items, g);
    return { meaning: meaning ?? fragments(items.filter(Boolean), g), whole: Boolean(meaning), grammar: g };
  }

  toJSON() { return { sounds: this.sounds, words: this.words.weights.map(round), pieces: this.pieces.weights.map(round), rules: Object.fromEntries(RULE_KEYS.map((k) => [k, round(this.rules[k])])) }; }
  static from(o) {
    const m = new Mind(o.sounds);
    m.words.weights = o.words.map((w) => Float64Array.from(w));
    m.pieces.weights = o.pieces.map((w) => Float64Array.from(w));
    for (const k of RULE_KEYS) m.rules[k] = Float64Array.from(o.rules[k]);
    return m;
  }
}
/** Finds the phrases that the listener's own grammar allows. A language with heads last is the mirror
 *  image of one with heads first, so it is read from right to left with every switch flipped. */
export function parse(items, g) {
  const mirror = g.head === 'last';
  const t = mirror ? items.toReversed() : items, flip = (v) => (mirror ? v === 'before' : v !== 'before');
  const adjectiveAfter = flip(g.adjective), numberAfter = flip(g.number), notAfter = flip(g.negation);
  const subjectFirst = (g.subject === 'first') !== mirror, moved = g.moved === 'yes';
  const verbAtEnd = moved && mirror, verbAtStart = moved && !mirror;
  let effort = 0;
  const small = (i, name) => t[i]?.particle === name;

  function* verb(i) {
    let at = i, not = false, tense = 'present';
    if (!notAfter && small(at, 'not')) { not = true; at++; }
    if (TENSES.includes(t[at]?.particle)) tense = t[at++].particle;
    if (t[at]?.kind !== 'verb') return;
    const w = t[at++];
    tense = TENSES.find((x) => w.extra.includes(x)) ?? tense;
    if (notAfter && small(at, 'not')) { not = true; at++; }
    yield [{ verb: w.name, tense, not }, at];
  }

  function* thing(i, isObject, plain = false) {
    if (++effort > 20000) return;
    let at = i;
    const r = { noun: null, size: null, quality: null, count: null, who: null, of: null };
    const number = () => { if (t[at]?.kind === 'number') r.count = t[at++].name; };
    const adjectives = () => { while (['size', 'quality'].includes(t[at]?.kind) && !r[t[at].kind]) { r[t[at].kind] = t[at].name; at++; } };
    if (!numberAfter) number();
    if (!adjectiveAfter) adjectives();
    if (t[at]?.kind !== 'noun') return;
    const w = t[at++];
    if (g.object === 'suffix' && w.extra.includes('object') !== isObject) return;
    r.noun = w.name;
    if (adjectiveAfter) adjectives();
    if (numberAfter) number();
    r.count ??= w.extra.includes('plural') ? 'some' : 'one';
    if (small(at, 'of')) for (const [of, end] of thing(at + 1, false, true)) yield [{ ...r, of }, end];
    if (!plain && small(at, 'who')) for (const [who, end] of clause(at + 1, false, false)) yield [{ ...r, who }, end];
    yield [r, at];
  }

  function* rest(i, circumstance) {
    for (const [object, at] of thing(i, true)) yield [{ object, clause: null }, at];
    if (small(i, 'that')) for (const [c, at] of clause(i + 1, true, circumstance)) yield [{ object: null, clause: c }, at];
    yield [{ object: null, clause: null }, i];
  }

  // One sentence. Without a subject it is the part after "who".
  function* clause(i, withSubject, circumstance) {
    const order = verbAtStart ? 'V' + (subjectFirst ? 'SO' : 'OS') : verbAtEnd ? (subjectFirst ? 'SO' : 'OS') + 'V' : subjectFirst ? 'SVO' : 'VOS';
    function* go(k, at, m) {
      if (k === order.length) {
        const need = needs(m.verb);
        if ((need === 'thing') !== Boolean(m.object) || (need === 'clause') !== Boolean(m.clause)) return;
        if (circumstance && need !== 'clause' && t[at]?.kind === 'prep') for (const [x, end] of thing(at + 1, false, true)) yield [{ ...m, prep: { word: t[at].name, thing: x } }, end];
        yield [m, at];
        return;
      }
      if (order[k] === 'S' && !withSubject) { yield* go(k + 1, at, m); return; }
      const found = order[k] === 'S' ? wrap(thing(at, false), 'subject') : order[k] === 'V' ? verb(at) : rest(at, circumstance);
      for (const [part, next] of found) yield* go(k + 1, next, { ...m, ...part });
    }
    if (++effort < 20000) yield* go(0, i, { subject: null, verb: null, object: null, clause: null, tense: 'present', not: false, question: false, prep: null, link: null });
  }
  // Sentences joined by because, if, but …
  function* chain(i) {
    for (const [m, at] of clause(i, true, true)) {
      if (t[at]?.kind === 'joint') for (const [c, end] of chain(at + 1)) yield [{ ...m, link: { word: t[at].name, clause: c } }, end];
      yield [m, at];
    }
  }
  function* wrap(list, key) { for (const [v, at] of list) yield [{ [key]: v }, at]; }

  const question = small(0, 'question');
  for (const [m, end] of chain(question ? 1 : 0)) if (end === t.length) return { ...m, question };
  return null;
}

/** When no whole sentence fits: a rough guess from the words alone. */
function fragments(items, g) {
  const has = (n) => items.some((i) => i.particle === n || i.extra.includes(n)), nouns = [];
  items.forEach((i, at) => { if (i.kind === 'noun') nouns.push({ at, t: { noun: i.name, size: null, quality: null, count: i.extra.includes('plural') ? 'some' : 'one', who: null } }); });
  items.forEach((i, at) => {
    if (!['size', 'quality', 'number'].includes(i.kind) || !nouns.length) return;
    const next = nouns.find((n) => n.at > at), before = nouns.findLast((n) => n.at < at);
    const owner = (g[i.kind === 'number' ? 'number' : 'adjective'] === 'before' ? next ?? before : before ?? next).t;
    owner[i.kind === 'number' ? 'count' : i.kind] = i.name;
  });
  let [a, b] = nouns.map((n) => n.t);
  const order = basicOrder(g);
  if (a && b && order.indexOf('O') < order.indexOf('S')) [a, b] = [b, a];
  return { subject: a ?? null, verb: items.find((i) => i.kind === 'verb')?.name ?? null, object: b ?? null, clause: null, tense: TENSES.find(has) ?? 'present', not: has('not'), question: has('question') };
}

const round = (w) => Array.from(w, (v) => +v.toFixed(3));

/* ---------- training ---------- */

function overlap(a, b) {
  const parts = (m) => ['subject', 'object'].flatMap((k) => ['noun', 'size', 'quality', 'count'].map((p) => m[k]?.[p] ?? null)).concat(m.verb, m.tense, m.not, m.question, JSON.stringify(plain(m.clause)), JSON.stringify(plain(m.subject?.who)), JSON.stringify(plain(m.object?.who)), JSON.stringify(plainThing(m.subject?.of)), JSON.stringify(plainThing(m.object?.of)), JSON.stringify(m.prep ? [m.prep.word, plainThing(m.prep.thing)] : null), JSON.stringify(m.link ? [m.link.word, plain(m.link.clause)] : null));
  const x = parts(a), y = parts(b);
  return x.filter((v, i) => v === y[i]).length / x.length;
}

/** One exchange: speak, understand, compare, learn. */
export function exchange(speaker, listener, m, state, random = Math.random) {
  const said = speaker.speak(m, random), heard = listener.understand(said.sentence, random);
  // An unfamiliar word order or ending takes the listener extra effort.
  const strange = said.tried.filter(({ rule }) => heard.grammar[rule] !== said.grammar[rule]).length / said.tried.length;
  const score = sameMeaning(m, heard.meaning) ? 1 : overlap(m, heard.meaning) * 0.6;
  const result = score - 0.3 * strange, surprise = result - state.usual;
  state.usual += 0.01 * surprise;
  for (const { vocabulary, c, f } of said.used) {
    speaker[vocabulary].reward(c, f, 0.5 * surprise);
    listener[vocabulary].learn(c, f, 0.25);
  }
  for (const { rule, option } of said.tried) {
    for (const [mind, amount] of [[speaker, 0.5 * surprise], [listener, 0.08]]) { const w = mind.rules[rule], p = softmax(w); for (let i = 0; i < w.length; i++) w[i] += amount * ((i === option) - p[i]); }
  }
  return score === 1;
}

// Kinds of sentences: like those in training, with word pairs never used in training, and nested deeper than ever trained.
export const TESTS = { known: { fresh: false }, fresh: { fresh: true }, deep: { levels: 2, exact: true } };

/** Share of sentences that arrive completely right, half in each direction. */
export function understood(minds, kind, count = 400, random = Math.random) {
  let right = 0;
  for (let i = 0; i < count; i++) { const m = randomMeaning(random, kind); if (sameMeaning(m, minds[1 - (i % 2)].understand(minds[i % 2].speak(m).sentence).meaning)) right++; }
  return right / count;
}

/** New words are coined from the words they have now. Each of the two proposes some of them. */
function coinWords(minds, names, random) {
  const { sounds } = minds[0], before = sounds.later.length;
  const wanted = names.map((name, i) => ({
    name, origins: ORIGINS[name].map((o) => { const parts = o.split(' '), { words } = minds[i % 2]; return { parts, words: parts.map((p) => (isAffix(p) ? sounds.affixes[p] : words.forms[words.say(number[p])])) }; }),
  }));
  const made = coin(sounds, wanted, random), added = sounds.later.slice(before);
  if (minds[1].sounds !== sounds) minds[1].sounds = sounds;
  for (const { words } of minds) {
    words.extend(added);
    for (const [name, list] of Object.entries(made)) {
      const w = words.weights[number[name]];
      if (list.length) for (const f of list) w[words.place.get(f)] = 0.5 + random() * 0.5;
      else for (let i = 0; i < sounds.roots.length; i++) w[i] = random() * 0.5; // no origin worked: a new word, as if borrowed
    }
  }
}

/** The ideas that words are stored for, in order. */
export const IDEAS = ROOTS.map((c) => c.name);

/** Saved minds may miss ideas that were added since, or have ones that were taken out. Nova and Rook coin words for those and settle on one each. Their other words stay as they are. */
export function catchUp(saved, ideas = IDEAS.filter((n) => !ADDED.includes(n)), random = Math.random) {
  const missing = IDEAS.filter((n) => !ideas.includes(n));
  const minds = saved.map((m) => Mind.from({ ...m, words: IDEAS.map((n) => m.words[ideas.indexOf(n)] ?? m.words[0].map(() => -8)) }));
  // Layer by layer, because a new word can be made from another new word.
  for (let layer = 0; layer <= LAYERS; layer++) {
    const names = missing.filter((n) => (LAYER[n] ?? 0) === layer);
    if (names.length) coinWords(minds, names, random);
    for (const name of names) {
      const c = number[name], agreed = () => minds[0].words.say(c) === minds[1].words.say(c);
      for (let i = 0; i < 40 || (i < 2000 && !agreed()); i++) { const f = minds[i % 2].words.say(c, random); minds[i % 2].words.reward(c, f, 0.1); minds[1 - (i % 2)].words.learn(c, f, 0.25); }
    }
  }
  return minds;
}

export function train(minds, { seconds = 20, random = Math.random, onProgress = () => {} } = {}) {
  const start = Date.now(), state = { usual: 0.3 };
  // Like children, they begin with simple sentences.
  const levels = () => (Date.now() - start < seconds * 300 ? 0 : 1);
  // First the basic words, then the words made from them, layer by layer.
  let layers = Object.keys(minds[0].sounds.origins).length ? LAYERS : 0;
  for (let n = 0, shown = 0; ; n++) {
    if (n % 50 === 0) {
      const time = (Date.now() - start) / 1000, end = time >= seconds;
      if (end || time - shown >= 1) { shown = time; onProgress({ time, step: n, known: understood(minds, TESTS.known, 60), fresh: understood(minds, TESTS.fresh, 30), deep: understood(minds, TESTS.deep, 30) }); }
      if (end) return n;
    }
    if (layers < LAYERS && Date.now() - start > seconds * 1000 * (0.25 + (0.35 * layers) / LAYERS)) { layers++; coinWords(minds, Object.keys(ORIGINS).filter((x) => LAYER[x] === layers), random); }
    exchange(minds[n % 2], minds[1 - (n % 2)], randomMeaning(random, { fresh: false, levels: levels(), layers }), state, random);
  }
}

/** Share of random sentences that two speakers build in exactly the same way. */
export function agreement(a, b, count = 400) {
  let same = 0;
  for (let i = 0; i < count; i++) { const m = randomMeaning(); if (String(a.speak(m).sentence) === String(b.speak(m).sentence)) same++; }
  return same / count;
}
