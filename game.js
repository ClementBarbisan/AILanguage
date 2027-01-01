// Two games with pictures. Guess the scene: one of them says a sentence, and a human picks the picture it describes.
// Give them orders: a human writes a sentence, and they act out whatever they understood.
import { PERSONS, sameMeaning } from './language.js';

const pick = (list, random) => list[Math.floor(random() * list.length)];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const other = (list, v, random) => pick(list.filter((x) => x !== v), random);
const plain = (noun) => ({ noun, count: 'one', size: 'normal', quality: 'plain' });
const CHOICES = 4;

/** Few ideas at first, and one more after every third right answer, so that words come back often enough to learn them. */
export function pool(options, right) {
  const more = Math.floor(right / 3), verbs = [];
  for (let i = 0; i < Math.max(options.alone.length, options.together.length); i++) verbs.push(...[options.together[i], options.alone[i]].filter(Boolean));
  const details = right < 12 ? [] : ['count', 'size', 'quality'].filter((k) => options[k].length > 1);
  return { ...options, nouns: options.noun.slice(0, 5 + more), verbs: verbs.slice(0, 4 + more), details, not: right >= 3 && options.extras.includes('not') };
}

function randomScene(p, random) {
  const thing = () => { const t = plain(pick(p.nouns, random)); if (!PERSONS.includes(t.noun)) for (const k of p.details) if (random() < 0.3) t[k] = pick(p[k], random); return t; };
  const verb = pick(p.verbs, random), subject = thing();
  let object = null;
  if (p.together.includes(verb)) do object = thing(); while (object.noun === subject.noun);
  return { subject, verb, object, not: p.not && random() < 0.25, question: false };
}

/** The same scene with one part changed. */
function change(scene, p, random) {
  const s = structuredClone(scene), ways = [];
  for (const k of ['subject', 'object']) if (s[k]) {
    ways.push(() => { const noun = other(p.nouns, s[k].noun, random); s[k] = PERSONS.includes(noun) ? plain(noun) : { ...s[k], noun }; });
    if (!PERSONS.includes(s[k].noun)) for (const d of p.details) ways.push(() => { s[k][d] = other(p[d], s[k][d], random); });
  }
  const verbs = p.verbs.filter((v) => p.together.includes(v) === Boolean(s.object));
  if (verbs.length > 1) ways.push(() => { s.verb = other(verbs, s.verb, random); });
  if (p.not) ways.push(() => { s.not = !s.not; });
  pick(ways, random)();
  return s;
}

/** A sentence and four pictures. Without a streak the pictures have little in common; later only one part differs. */
export function newRound({ options, minds, meaningOf, streak = 0, right = 0, recent = [], random = Math.random }) {
  const p = pool(options, right);
  for (let attempt = 0; attempt < 400; attempt++) {
    const who = random() < 0.5 ? 0 : 1, scene = randomScene(p, random), say = (s) => minds[who].speak(meaningOf(s)).sentence, words = say(scene);
    if (recent.some((x) => same(x, scene))) continue;
    // Only what the other one would understand is a fair question.
    if (!sameMeaning(minds[1 - who].understand(words).meaning, meaningOf(scene))) continue;
    const choices = [scene], said = [String(words)];
    for (let i = 0; i < 80 && choices.length < CHOICES; i++) {
      let s = streak < 3 ? randomScene(p, random) : change(scene, p, random);
      if (streak >= 3 && streak < 6) s = change(s, p, random);
      if (streak < 3 && i < 60 && (s.subject.noun === scene.subject.noun || s.verb === scene.verb)) continue;
      if (s.object?.noun === s.subject.noun || choices.some((c) => same(c, s))) continue;
      const sentence = String(say(s));
      if (said.includes(sentence)) continue; // they have the same words for it
      choices.push(s); said.push(sentence);
    }
    if (choices.length < CHOICES) continue;
    for (let i = choices.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [choices[i], choices[j]] = [choices[j], choices[i]]; }
    return { who, words, choices, answer: choices.indexOf(scene) };
  }
  throw new Error('They could not think of a scene. Try again.');
}

/** What someone acts out: the parts they understood that can be shown. null: nothing at all. */
export function act({ meaning: m, whole }, drawable) {
  let more = Boolean(m.clause || m.prep || m.link || m.tense !== 'present');
  const thing = (t) => {
    if (!t) return null;
    if (t.who || t.of) more = true;
    if (!drawable.noun.includes(t.noun)) { more = true; return null; }
    return { noun: t.noun, count: drawable.count.includes(t.count) ? t.count : ['some', 'every'].includes(t.count) ? 'many' : 'one', size: t.size ?? 'normal', quality: drawable.quality.includes(t.quality) ? t.quality : 'plain' };
  };
  const verbs = [...drawable.alone, ...drawable.together], known = verbs.includes(m.verb);
  if (m.verb && !known) more = true;
  const scene = { subject: thing(m.subject), verb: known ? m.verb : null, object: thing(m.object), not: m.not, question: m.question };
  if (drawable.alone.includes(scene.verb)) scene.object = null;
  return { scene: scene.subject || scene.verb || scene.object ? scene : null, whole, more };
}
