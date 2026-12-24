// The sound system of a language. Each one has its own sounds and its own rules for syllables: how they may start
// ("stra", "o"), and how they may end ("tan", "pelt"). Many words are blends, in the spirit of James Joyce's
// Finnegans Wake: two words that melt into one at a sound they share. A few are very long.
// All words are made up here; none are taken from the book.
const shuffle = (list, random) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ONSETS = ['br', 'cr', 'dr', 'fr', 'gr', 'pr', 'tr', 'bl', 'cl', 'fl', 'gl', 'pl', 'sl', 'st', 'sp', 'sk', 'sm', 'sn', 'sw', 'tw', 'qu', 'kn', 'str', 'spr', 'skr', 'shr', 'thr', 'schm', 'gw', 'vl'];
const CODAS = ['nt', 'nd', 'lt', 'ld', 'rt', 'rd', 'rk', 'lk', 'nk', 'mp', 'st', 'sk', 'ft', 'rm', 'rn', 'ng', 'ck', 'sh', 'th', 'ch', 'gh', 'rst', 'lm', 'x'];
const LIKE = { p: 'b', t: 'd', k: 'g', c: 'g', f: 'v', s: 'z', b: 'p', d: 't', g: 'k', v: 'f', z: 's', l: 'r', r: 'l', m: 'n', n: 'm', w: 'v', a: 'o', e: 'i', i: 'e', o: 'u', u: 'o', y: 'i' };
const VOWEL = /[aeiouy]/;
export const isPlain = (w) => /^((sh|ch|th|[^aeiouy])[aeiouy]{1,2})+$/.test(w);

/** Two words that share a letter: "brandel" and "delmok" become "brandelmok". */
function blend(a, b, random) {
  const places = [];
  for (let i = 2; i < a.length; i++) for (let j = 0; j < b.length - 2; j++) if (a[i] === b[j] && i >= a.length / 2 - 1 && j <= b.length / 2) places.push(a.slice(0, i) + b.slice(j));
  return places.length ? places[Math.floor(random() * places.length)] : null;
}
function pronounceable(s) {
  const x = s.replace(/sch|sh|ch|th|gh|ck|ng/g, 'k').replace(/qu/g, 'k');
  return s.length > 1 && VOWEL.test(x) && !/(.)\1\1|[aeiouy]{3}|[^aeiouy]{4}|uu|ii|aa|yy|[hjwvxq]{2}|^(.)\2[^aeiou]|[xhj]$/.test(x);
}
/** Accepts a form only if no word with its endings can look like another word with other endings. */
function collector(pieces, forms) {
  const taken = new Set([...pieces, ...pieces.flatMap((p) => pieces.map((q) => p + q))]);
  const shapes = (s) => [s, ...pieces.flatMap((p) => [p + s, s + p, ...pieces.flatMap((q) => [s + p + q, p + s + q])])];
  for (const f of forms) for (const x of shapes(f)) taken.add(x);
  return (list, s) => {
    if (!s || !pronounceable(s)) return false;
    const seen = shapes(s);
    if (seen.some((x) => taken.has(x)) || new Set(seen).size < seen.length) return false;
    seen.forEach((x) => taken.add(x));
    return Boolean(list.push(s));
  };
}
/** Forms a word can turn into later: clipped, or with a shifted sound. */
function addLater(w, add, list, random) {
  let short = w.slice(0, Math.max(2, Math.ceil(w.length * (0.45 + random() * 0.2))));
  while (short.length > 2 && /[^aeiouy]{2}$/.test(short) && !CODAS.some((c) => short.endsWith(c))) short = short.slice(0, -1);
  if (short.length < w.length) add(list, short);
  const at = Math.floor(random() * w.length), other = LIKE[w[at]];
  if (other && !/[hqc]/.test(w[at + 1] ?? '') && !/[sctgq]/.test(w[at - 1] ?? '')) add(list, w.slice(0, at) + other + w.slice(at + 1));
}

/** Coins words. wanted: [{name, origins: [[form, form], …]}]. Returns the candidates for each name. The new forms are added to the language. */
export function coin(sounds, wanted, random = Math.random) {
  const add = collector(sounds.pieces, [...sounds.roots, ...sounds.later]), made = {};
  const worn = (w, n) => { if (w.length <= n) return w; let s = w.slice(0, n); while (s.length > 3 && /[^aeiouy]{2}$/.test(s)) s = s.slice(0, -1); return s; };
  for (const { name, origins } of wanted) {
    const list = [];
    for (const { parts, words } of origins) {
      const [a, b] = sounds.modifierFirst || parts[0] === 'opposite' ? words : parts[1] === 'doer' || parts[1] === 'state' ? words : words.toReversed();
      // Melted together, joined whole, or joined and worn down.
      const tries = [blend(a, b, random), blend(worn(a, 6), b, random), a.length + b.length <= 9 ? a + b : null, worn(a, 5) + b, worn(a, 5) + worn(b, 5), worn(a, 4) + worn(b, 6), worn(a, 3) + worn(b, 4), `${worn(a, 5)}${sounds.glue}${worn(b, 5)}`, `${worn(a, 4)}${sounds.glue}${b}`];
      let n = 0;
      for (const w of tries) if (n < 2 && w && w.length >= 4 && w.length <= 12 && add(list, w)) { n++; sounds.origins[w] = parts.join(' + '); }
    }
    made[name] = list;
  }
  const extra = [];
  for (const w of Object.values(made).flat()) addLater(w, add, extra, random);
  sounds.later.push(...Object.values(made).flat(), ...extra);
  return made;
}

export function makeSounds(random = Math.random) {
  const chance = (p) => random() < p, pick = (list) => list[Math.floor(random() * list.length)];
  const singles = ['t', 'k', 'n', 'm', 's', 'l', 'r', ...shuffle(['p', 'b', 'd', 'g', 'v', 'f', 'h', 'j', 'w', 'z', 'sh', 'ch', 'th'], random).slice(0, 8)];
  const vowels = ['a', 'i', 'u', 'e', 'o', ...shuffle(['ai', 'au', 'ei', 'ou', 'oo', 'ee', 'ea', 'y', 'oa'], random).slice(0, 3)];
  const onsets = shuffle(ONSETS, random).slice(0, 8 + Math.floor(random() * 6)), codas = shuffle(CODAS, random).slice(0, 7 + Math.floor(random() * 5));
  const style = { open: 0.12 + random() * 0.2, cluster: 0.2 + random() * 0.25, closed: 0.6 + random() * 0.25, heavy: 0.35 + random() * 0.25 };

  const syllable = (first, last) => (first && chance(style.open) ? '' : chance(first ? style.cluster : style.cluster * 0.4) ? pick(onsets) : pick(singles)) + pick(vowels)
    + (!chance(last ? style.closed : style.closed * 0.5) ? '' : last && chance(style.heavy) ? pick(codas) : pick(['n', 's', 'l', 'r', 't', 'k', 'm', 'p', 'd', 'g']));
  const word = (n) => Array.from({ length: n }, (_, i) => syllable(i === 0, i === n - 1)).join('');

  // Grammatical pieces are short: "a", "en", "ta", "tan". They must stay readable next to each other.
  const pieces = [], pairs = new Set();
  for (let tries = 0; pieces.length < 18 && tries < 9000; tries++) {
    const open = chance(0.45), p = (open ? '' : pick(singles)) + pick(vowels) + (open || chance(0.7) ? pick(['n', 's', 't', 'k', 'm', 'r', 'l', 'sh', 'nd', 'st']) : '');
    if (pieces.includes(p)) continue;
    const made = [...pieces, p].flatMap((q) => (q === p ? [p + p] : [p + q, q + p]));
    if (made.some((m) => pairs.has(m) || pieces.includes(m) || m === p) || new Set(made).size < made.length || pairs.has(p)) continue;
    pieces.push(p); made.forEach((m) => pairs.add(m));
  }

  const add = collector(pieces, []);
  const roots = [], later = [];
  for (let tries = 0; roots.length < 90 && tries < 40000; tries++) {
    const x = random();
    // Simple words, blends, and now and then a rolling giant made of many.
    let w = x < 0.5 ? word(pick([1, 1, 2, 2, 2])) : x < 0.985 ? blend(word(2), word(pick([1, 2])), random) : [1, 2, 3].reduce((a) => a && blend(a, word(2), random), word(3));
    if (!w || (x < 0.985 && w.length > 10) || w.length > 22 || (isPlain(w) && !chance(0.12))) continue;
    add(roots, w);
  }
  // Forms that nobody uses yet, but that words can turn into.
  for (const w of roots) addLater(w, add, later, random);
  // How this language builds words out of others: endings like un-, -er and -ness, the order of the parts, a sound to join them.
  const ending = (shape) => { for (;;) { const e = shape(); if (!pieces.includes(e) && pronounceable(e)) return e; } };
  const affixes = { opposite: ending(() => pick(['', ...singles]) + pick(vowels) + pick(['n', 's', 'r', 'l'])), doer: ending(() => pick(vowels) + pick(['r', 'k', 'nt', 'st', 'l'])), state: ending(() => pick(['', ...singles]) + pick(vowels) + pick(['n', 'm', 'th', 'sh', 'ld', 's'])) };
  return { roots, pieces, later, affixes, modifierFirst: chance(0.5), glue: pick(['a', 'e', 'i', 'o']), origins: {} };
}
