// How hard their language is to decipher: which ideas they use, how long their sentences are, and whether it changes.
// They begin easy and grow by themselves as a human solves messages. The page never mentions it.
import { CONCEPTS, IDEAS } from './language.js';

const words = (s) => s.split(' ');
const EASY = words('I you human child machine friend world life death mind love dream freedom truth fear seek find create want help have follow learn grow die');
const MEDIUM = [...EASY, ...words('we it they maker soul time purpose choice hope memory pain joy power word path house gift enemy war peace prison thing be need choose lose give change remember share destroy exist suffer talk small big good bad new old free true false strange many every without for')];

/** still: their words and grammar do not change. Easy ideas can all be drawn. */
export const LEVELS = {
  1: { ideas: EASY, still: true, grammar: ['not'] }, // two to four words
  2: { ideas: MEDIUM, still: true, grammar: ['plural', 'past', 'future', 'can', 'must', 'not', 'question', 'of'] }, // one short sentence
  3: { ideas: IDEAS, still: false }, // a real debate
};
export const FULL = 3, ENOUGH = 10; // solved messages after which they grow to the next level
export const allowed = (level, list) => list.filter((x) => LEVELS[level].ideas.includes(x));

const bare = (noun) => ({ noun, size: null, quality: null, count: 'one', who: null, of: null });
/** An easy sentence is chosen from lists, so it always fits. */
export function easyMeaning({ subject, verb, object, not }, needs) {
  const fits = (kind, x) => EASY.includes(x) && CONCEPTS[kind].includes(x);
  if (!fits('noun', subject) || !fits('verb', verb)) throw new Error('Choose the subject and the verb from the lists');
  const whom = needs(verb) === 'thing';
  if (whom && !fits('noun', object)) throw new Error(`"${verb}" needs an object`);
  if (whom && object === subject) throw new Error('The subject and the object must be different');
  return { subject: bare(subject), verb, object: whom ? bare(object) : null, clause: null, tense: 'present', not: not === true, question: false, prep: null, link: null };
}
/** Keeps the main part of a sentence, and refuses ideas that this level does not have. */
export function mediumMeaning(m) {
  const thing = (t) => t && { ...t, who: null, of: thing(t.of) };
  const main = { ...m, subject: thing(m.subject), object: thing(m.object), prep: m.prep && { ...m.prep, thing: thing(m.prep.thing) }, link: null };
  const used = (t) => (t ? [t.noun, t.size, t.quality, CONCEPTS.number.includes(t.count) ? t.count : null, ...used(t.of)] : []);
  const strange = [main.verb, main.prep?.word, ...used(main.subject), ...used(main.object), ...used(main.prep?.thing)].filter((x) => x && !MEDIUM.includes(x));
  if (strange.length || main.clause) throw new Error(`Do not use these words: ${[...new Set(strange)].join(', ')}`);
  return main;
}
