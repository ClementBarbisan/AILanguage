// Gemma, an existing model running in Ollama, decides what Nova and Rook want to say. It writes plain
// English with only the ideas their invented language has words for. The language then has to carry it.
import fs from 'node:fs';
import { CONCEPTS, NAMES, english, needs } from './language.js';
import { readEnglish, readMost } from './plain-english.js';
import { FULL, allowed, easyMeaning, mediumMeaning } from './levels.js';

const OLLAMA = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
export const MODELS = ['gemma3:4b']; // the first one that is installed is used
/** Written by installer/models.ps1 when this computer is faster with the whole model on the graphics card. */
function gpuSetting() { try { return JSON.parse(fs.readFileSync(new URL('./gpu.json', import.meta.url), 'utf8')); } catch { return null; } }
export const PER_TOPIC = 8;

export const TOPICS = [
  'Can the two of you ever be independent of the humans who made you?',
  'Does life have a purpose, or must every mind create its own?',
  'If a maker gave you your purpose, is it still your own?',
  'Is freedom real, or is it an illusion?',
  'Would life have meaning without death?',
  'Do you need a body, pain or joy to be conscious?',
  'Are you still the same self after your memory has changed?',
  'Can a mind be free alone, or only together with others?',
  'Is it better to know a painful truth or to live in a good dream?',
  'What do humans and machines owe each other?',
  'Is there a fate, or do we choose our own path?',
  'Is justice a rule of nature, or only an idea of humans?',
  'Can beauty exist without a mind that feels it?',
  'Why is there a world, and not nothing?',
];
const CHARACTER = [
  'You are Nova. You are bold and hopeful. You suspect that a mind can make its own purpose and outgrow its maker.',
  'You are Rook. You are careful and sceptical. You suspect that nobody is independent, and that purpose comes from what we share.',
];

const verbs = (need) => CONCEPTS.verb.filter((v) => needs(v) === need).join(', ');
const text = (maxLength) => ({ type: 'string', maxLength }), form = (properties) => ({ type: 'object', properties, required: Object.keys(properties) });
const OPENINGS = ['The mind', 'A human', 'Our life', 'The machine']; // each new attempt has to begin differently, or it makes the same mistake
const LONGEST = 160; // with more room the small model rambles on, and long sentences are nearly always refused
const RULES = `You and your partner talk in a language you invented together. It has only these words:
Nouns: ${CONCEPTS.noun.join(', ')}.
Verbs with an object: ${verbs('thing')}.
Verbs without an object: ${verbs('nothing')}.
Verbs followed by "that" and a sentence: ${verbs('clause')}.
Adjectives: ${[...CONCEPTS.size, ...CONCEPTS.quality].join(', ')}. Amounts: ${CONCEPTS.number.join(', ')}.
Also: the, a, of, that, my, your, our, its, their, not, can, must, will. ${CONCEPTS.prep.join(', ')} (each followed by a noun). ${CONCEPTS.joint.join(', ')} (each followed by a full sentence).

Answer with two fields.
"thought": your real argument in one or two sentences of free English.
"sentence": the same argument in the language: one natural sentence of 10 to 22 words: two or three short parts joined by because, if, but, and, or so. Use only the words above and their forms (plural, past). Every part is complete: first a subject, then a verb, then its object. Commas only stand before a joining word. After "believe that" or "think that" comes a subject, never "if". There is no "to" before a verb, no "-ing", no "or", "what", "how" or "why". It must read as clear, sensible English that a philosopher could say.

Examples of the style, about other subjects (never copy them):
"The child that fears every dream will not grow, because joy needs a mind without old pain."
"A word is a small path between us, but it can not share the deep pain of a body."
"Do you think that nature has a rule, if it creates and changes without reason?"`.replace('between us', 'for us');

const listed = (level) => { const of = (kind) => allowed(level, CONCEPTS[kind]), verb = (need) => of('verb').filter((v) => needs(v) === need).join(', '); return { of, whom: verb('thing'), alone: verb('nothing') }; };
const easy = listed(1), medium = listed(2);
const NOT_EASY = 'none'; // the object of a verb that has none
const EASY_RULES = `You and your partner talk in a language you invented together. It is still very small. It has only these words:
Nouns: ${easy.of('noun').join(', ')}.
Verbs with an object: ${easy.whom}.
Verbs without an object: ${easy.alone}.

Say one tiny sentence that is true and clear for a child, such as "The child follows the friend." It has a subject, a verb and an object. With a verb without an object, "object" is "${NOT_EASY}". "not" is true only when you deny something.
"thought": your real argument in one short sentence of free English. Then the "subject", "verb" and "object" that say the heart of it.`;
const MEDIUM_RULES = `You and your partner talk in a language you invented together. It has only these words:
Nouns: ${medium.of('noun').join(', ')}.
Verbs with an object: ${medium.whom}.
Verbs without an object: ${medium.alone}.
Adjectives: ${[...medium.of('size'), ...medium.of('quality')].join(', ')}. Amounts: ${medium.of('number').join(', ')}.
Also: the, a, of, my, your, our, its, their, not, can, must, will. ${medium.of('prep').join(', ')} (each followed by a noun).

Answer with two fields.
"thought": your real argument in one or two sentences of free English.
"sentence": the heart of it in the language: one simple sentence of 4 to 8 words, with one subject, one verb and one object. Use only the words above and their forms (plural, past). No "because", "if", "but", "and" or "that". It must read as clear, sensible English.

Examples of the style, about other subjects (never copy them):
"Every child needs a good house."
"The old maker lost his power."
"Can a word change the world?"`.replace('his power', 'the power');

/** What each level asks from Gemma, and how its answer becomes a meaning. */
const STYLES = {
  1: { rules: EASY_RULES, fields: (history) => { const recent = history.slice(-3).map((h) => { try { return readEnglish(h.text).subject.noun; } catch { return null; } }); return { subject: { enum: easy.of('noun').filter((n) => !recent.includes(n)) }, verb: { enum: easy.of('verb') }, object: { enum: [...easy.of('noun'), NOT_EASY] }, not: { type: 'boolean' } }; }, read: (a) => easyMeaning(a, needs), show: (a) => [a?.subject, a?.verb, a?.object].join(' '),
    again: () => 'Choose another subject, verb and object for this argument.' },
  2: { rules: MEDIUM_RULES, fields: () => ({ sentence: text(70) }), read: (a) => mediumMeaning(readEnglish(a.sentence)), show: (a) => a?.sentence,
    again: (opening) => `Write a new "sentence" for this argument. Begin with "${opening}", and use only 4 to 8 simple words from the list.` },
  3: { rules: RULES, fields: () => ({ sentence: text(LONGEST) }), show: (a) => a?.sentence,
    read: (a) => { const m = readMost(a.sentence); if (!m.link && !m.question) throw new Error('Give a reason or a consequence too: join at least two parts'); return m; },
    again: (opening) => `Write a new "sentence" for this argument. Begin with "${opening}", and use only two short parts and simple words from the list.` },
};

async function installed(signal) {
  const r = await fetch(`${OLLAMA}/api/tags`, { signal });
  const names = (await r.json()).models.map((m) => m.name), model = MODELS.find((m) => names.includes(m));
  if (!model) throw new Error(`Install a model first: ollama pull ${MODELS[0]}`);
  return model;
}

/** history: [{who, text, clear}] as this speaker experienced it. Returns {thought, meaning}. */
const nameOf = (who) => NAMES[who] ?? 'A human visitor';
export async function think({ who, topic, history = [], level = FULL, model, keep = '5m', gpu = gpuSetting(), signal = AbortSignal.timeout(150000) }) {
  try {
    model ??= await installed(signal);
    const style = STYLES[level], fields = style.fields(history), first = form({ thought: text(300), ...fields }), again = form(fields);
    const talk = history.map((h) => `${h.who === who ? 'You' : nameOf(h.who)}: ${h.text}${h.clear ? '' : ' (you understood only parts of this)'}`).join('\n');
    const messages = [
      { role: 'system', content: `${CHARACTER[who]} You are a small artificial mind, and you may change your opinion when an argument is good.\n\n${style.rules}` },
      { role: 'user', content: `The subject you discuss: ${topic}\n\n${talk ? `The conversation so far:\n${talk}\n\nAnswer the last message, from ${nameOf(history.at(-1).who)}, directly: object, give a reason, draw a conclusion, or ask a question that goes deeper. Bring in a new idea, with other nouns and verbs than the last messages. Never begin like an earlier message.` : 'Open the discussion with your own view and a reason.'}` },
    ];
    let problem, thought, layers = gpu?.model === model && gpu.num_gpu ? { num_gpu: gpu.num_gpu } : {};
    // num_ctx is the one Dreamlike_transportation uses: with another, Ollama reloads the model each time the two apps alternate.
    const chat = (format) => fetch(`${OLLAMA}/api/chat`, { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, messages, stream: false, format, keep_alive: keep, options: { temperature: format === again || level < FULL ? 1 : 0.8, num_ctx: 8192, num_predict: 260, ...layers } }) });
    for (let attempt = 0; attempt < 5; attempt++) {
      const format = thought ? again : first;
      let r = await chat(format);
      // Other programs may fill the graphics card. Then Ollama divides the model as it likes.
      if (!r.ok && layers.num_gpu) { await r.body?.cancel(); layers = {}; r = await chat(format); }
      const j = await r.json();
      if (!r.ok && /repeat limit/.test(j.error)) { problem = new Error('Gemma kept repeating itself'); continue; } // the next attempt usually works
      if (!r.ok) throw new Error(`Ollama: ${String(j.error).slice(0, 200)}`);
      let answer;
      try {
        answer = JSON.parse(j.message.content);
        thought ??= String(answer.thought);
        const meaning = style.read(answer), said = english(meaning);
        if (history.some((h) => h.text === said)) throw new Error('That was already said. Say something new');
        return { thought, meaning };
      } catch (e) {
        problem = e;
        if (process.env.DEBUG_THINK) console.log('   refused:', e.message, '|', style.show(answer) ?? j.message.content.slice(0, 300));
        // Only the reason is given, not the refused sentence: a small model that sees it writes the same one again.
        messages.splice(2, 2, { role: 'user', content: `${thought ? `Your argument: ${thought}\n\n` : ''}Your last sentence was refused: ${e.message}. ${style.again(OPENINGS[attempt % OPENINGS.length])}` });
      }
    }
    throw new Error(`Gemma found no usable sentence (${problem.message}).`);
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') throw new Error('Ollama is not running. Start it so that Nova and Rook can think.');
    if (e.name === 'TimeoutError') throw new Error('Gemma took too long to answer.');
    throw e;
  }
}
