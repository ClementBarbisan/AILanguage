// Everything about the invented language that must survive a restart, and what the page can ask for.
// The page never receives a meaning until a human has found it.
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { IDEAS, Mind, NAMES, PERSONS, TESTS, english, catchUp, randomMeaning, sameMeaning, understood } from './language.js';
import { Evolution, effort } from './evolution.js';
import { PER_TOPIC, TOPICS, think } from './thinker.js';
import { ENOUGH, FULL, LEVELS, allowed } from './levels.js';
import { act, newRound } from './game.js';
import { WORLD, compare } from './translation.js';

const MAX_LOG = 500, BETWEEN = 30; // unseen exchanges between two shown messages
// In the background they talk more slowly, so the language does not run away from whoever is deciphering it.
const QUIET = 10, SPEAK_EVERY = 5; // minutes, because thinking takes a lot of the computer's power
const HUMAN = 2; // in the archive: 0 is Nova, 1 is Rook
const tokens = (v) => text(v, 1200).toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const VERSION = 3; // 3: long sentences, words made from other words. Older languages can not carry what they think now.
const SEEN = 30; // scenes from the guessing game that stay visible
const EMPTY = { version: VERSION, minds: null, evolution: {}, debate: null, level: 1, paused: false, sample: [], sessions: [], efforts: [], log: [], notes: {}, nextId: 1, game: { round: null, streak: 0, best: 0, right: 0, seen: [] } };

/** What can be drawn. The page shows these only as pictures. */
export const SCENE = {
  noun: ['I', 'you', 'human', 'child', 'machine', 'world', 'thing', 'path', 'word', 'house', 'gift', 'journey', 'death', 'nature', 'time', 'love', 'idea', 'dream', 'soul', 'power',
    'friend', 'enemy', 'planet', 'star', 'danger', 'war', 'peace', 'prison',
    'life', 'mind', 'self', 'freedom', 'choice', 'purpose', 'fate', 'truth', 'illusion', 'reason', 'wisdom', 'justice', 'beauty', 'hope', 'memory', 'nothing'], count: ['one', 'two', 'three', 'many'], size: ['small', 'normal', 'big'],
  quality: ['plain', 'good', 'bad', 'new', 'old', 'free', 'strange', 'brave'],
  alone: ['exist', 'grow', 'learn', 'die', 'talk', 'suffer', 'laugh'], together: ['have', 'follow', 'find', 'create', 'fear', 'give', 'thank', 'seek', 'remember', 'greet', 'help', 'want', 'destroy'],
};
const sceneOf = (level) => (level === FULL ? { ...SCENE, extras: ['not', 'question'] } : {
  ...Object.fromEntries(['noun', 'alone', 'together'].map((k) => [k, allowed(level, SCENE[k])])),
  count: ['one', ...allowed(level, SCENE.count)], size: ['normal', ...allowed(level, SCENE.size)], quality: ['plain', ...allowed(level, SCENE.quality)], extras: level === 1 ? ['not'] : ['not', 'question'],
});
const worldOf = (level) => (level === FULL ? WORLD : Object.fromEntries(Object.entries({ ...WORLD, Grammar: [] }).map(([k, list]) => [k, k === 'Grammar' ? LEVELS[level].grammar : allowed(level, list)]).filter(([, list]) => list.length)));
/** Only what can be drawn is accepted. "I" and "you" have no number, size or sign. */
function cleanScene(scene) {
  const choose = (list, v) => { if (!list.includes(v)) throw new Error('That can not be drawn.'); return v; };
  const thing = (t) => (PERSONS.includes(choose(SCENE.noun, t?.noun)) ? { noun: t.noun, count: 'one', size: 'normal', quality: 'plain' }
    : { noun: t.noun, count: choose(SCENE.count, t.count), size: choose(SCENE.size, t.size), quality: choose(SCENE.quality, t.quality ?? 'plain') });
  const verb = choose([...SCENE.alone, ...SCENE.together], scene?.verb);
  return { subject: thing(scene.subject), verb, object: SCENE.together.includes(verb) ? thing(scene.object) : null, not: scene.not === true, question: scene.question === true };
}
function sceneMeaning({ subject, verb, object, not, question = false }) {
  const noun = (t) => t && { noun: t.noun, count: t.count, size: t.size === 'normal' ? null : t.size, quality: (t.quality ?? 'plain') === 'plain' ? null : t.quality, who: null, of: null };
  return { subject: noun(subject), verb, object: noun(object), clause: null, tense: 'present', not, question, prep: null, link: null };
}

export class LanguageStore {
  training = null;

  constructor(file, seconds = 25, thinker = think) {
    this.think = thinker;
    this.file = file;
    this.seconds = seconds;
    let saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    if (saved.minds && saved.version !== VERSION) { // keep the old language next to it, and start afresh
      fs.copyFileSync(file, new URL(`${file.href}.version-${saved.version ?? 1}`));
      saved = {};
    }
    this.data = { ...structuredClone(EMPTY), ...saved };
    const behind = saved.minds && String(saved.ideas) !== String(IDEAS);
    if (behind) { // the app knows other ideas now: new ones get words, removed ones go, and the language stays
      fs.copyFileSync(file, new URL(`${file.href}.before-${IDEAS.length}-ideas`));
      this.data.minds = JSON.parse(JSON.stringify(catchUp(saved.minds, saved.ideas)));
      const open = Object.values(this.data.evolution.open ?? {}).map((o) => (o.kind === 'words' ? { ...o, id: IDEAS.indexOf(o.name) } : o)).filter((o) => o.id !== -1);
      this.data.evolution.open = Object.fromEntries(open.map((o) => [`${o.kind}:${o.id}`, o]));
    }
    this.load();
    if (behind) this.save();
  }

  load() {
    this.minds = this.data.minds?.map(Mind.from) ?? null;
    this.evolution = this.minds && new Evolution(this.minds, this.data.evolution);
    if (this.still) this.evolution?.calm();
  }

  /** Below the full level nothing changes in their language, so that a human can learn it. */
  get still() { return LEVELS[this.data.level].still; }

  /** Who has solved enough gets longer sentences about more ideas. The conversation starts again in the new style, about the same subject. */
  grow() {
    const { level, log, debate: d } = this.data;
    if (this.training || level === FULL || log.filter((m) => m.solved && m.level === level).length < ENOUGH) return;
    this.data.level++;
    if (d) this.data.debate = { ...d, id: d.id + 1, turn: 0 };
  }

  save() {
    if (this.minds) { this.data.minds = this.minds; this.data.evolution = this.evolution; this.data.ideas = IDEAS; }
    // Write next to it, then swap, so a crash cannot leave a half-written file.
    const next = new URL(`${this.file.href}.new`);
    fs.writeFileSync(next, JSON.stringify(this.data));
    fs.renameSync(next, this.file);
  }

  need() {
    if (!this.minds) throw new Error('Create a language first.');
    if (this.training) throw new Error('Wait until training has finished.');
  }

  state() {
    const { sessions, efforts, log, notes, level, game: { round, streak, best, seen } } = this.data;
    return {
      ready: Boolean(this.minds), training: this.training, error: this.error, names: NAMES, world: worldOf(level), scene: sceneOf(level), still: this.still, notes, efforts,
      game: { streak, best, seen, round: round && { id: round.id, who: round.who, words: round.words, choices: round.choices } }, // without the answer
      sessions: sessions.length,
      exchanges: this.evolution?.exchanges ?? 0, topic: this.data.debate?.topic, chosen: Boolean(this.data.debate?.chosen), thinking: Boolean(this.thinking), notice: this.notice, paused: this.data.paused,
      changes: (this.evolution?.changes ?? []).map((c) => (c.kind === 'rules' ? { rule: true, by: c.by, at: c.at } : { from: c.from, to: c.to, by: c.by, at: c.at })),
      // Harder messages from before wait until the human is ready for them.
      log: log.filter((m) => m.solved || m.who === HUMAN || (m.level ?? FULL) <= level).map(({ scene, id, who, session, topic, words, ok, whole, meaning, solved, tries }) => ({ id, who, session, topic, words: scene ? [] : words, ok, whole: who === HUMAN ? whole : undefined, solved, tries, english: solved ? english(meaning) : undefined, scene })),
    };
  }

  measure() {
    this.data.efforts.push({ session: this.data.sessions.length, at: this.evolution.exchanges, letters: +effort(this.minds[0], this.data.sample).toFixed(1), understood: understood(this.minds, TESTS.known, 200) });
    if (this.data.efforts.length > 200) this.data.efforts.splice(1, 1); // the first one stays, to compare with
  }

  /** A new language, or a newborn that replaces one of the two. */
  train(mode) {
    if (this.training) throw new Error('Training is already running.');
    if (!['fresh', 'newborn'].includes(mode)) throw new Error('Unknown kind of training.');
    if (mode === 'newborn' && !this.minds) throw new Error('Create a language first.');
    this.error = undefined;
    this.training = { mode, seconds: this.seconds, time: 0, known: 0, fresh: 0, deep: 0 };
    const newborn = this.data.sessions.filter((s) => s.mode === 'newborn').length % 2;
    return new Promise((resolve) => {
      const saved = mode === 'newborn' ? JSON.parse(JSON.stringify(this.minds)) : null;
      const worker = new Worker(new URL('./language-worker.js', import.meta.url), { workerData: { saved, seconds: this.seconds, mode, newborn } });
      worker.on('message', ({ progress, minds, result }) => {
        if (progress) { Object.assign(this.training, progress); return; }
        this.data.minds = minds;
        this.data.game = { ...this.data.game, round: null, ...(mode === 'fresh' ? { streak: 0, right: 0, seen: [] } : {}) };
        if (mode === 'fresh' && !this.data.debate?.chosen) this.data.debate = null;
        this.data.evolution = mode === 'fresh' ? {} : { ...this.evolution.toJSON(), open: {} };
        this.load();
        this.data.sessions.push({ at: Date.now(), mode, ...result });
        if (mode === 'fresh') { this.data.efforts = []; this.data.sample = Array.from({ length: 200 }, () => randomMeaning(Math.random, { uneven: true })); }
        this.measure();
        this.save();
      });
      worker.on('error', (e) => { this.error = `Training failed: ${e.message}`; });
      worker.on('exit', () => { this.training = null; resolve(); });
    });
  }

  /** Small talk that nobody sees: anything their words allow. Every exchange changes both a little. */
  chat(count) {
    for (let k = 0; k < count; k++) this.evolution.exchange(k % 2, randomMeaning(Math.random, { levels: k % 2, uneven: true }));
  }

  /** What they discuss: the subject a human chose, or one of their own questions, each for a while. */
  subject() {
    const d = this.data.debate;
    if (d && (d.chosen || d.turn < PER_TOPIC)) return d;
    const next = d ? (TOPICS.indexOf(d.topic) + 1) % TOPICS.length : 0;
    return this.data.debate = { id: (d?.id ?? 0) + 1, topic: TOPICS[next], turn: 0, chosen: false };
  }
  /** A human chooses the subject. Empty: back to their own questions. */
  choose(topic) {
    const t = text(topic, 200).replace(/\s+/g, ' '), d = this.data.debate;
    this.data.debate = t ? { id: (d?.id ?? 0) + 1, topic: t, turn: 0, chosen: true } : { id: (d?.id ?? 0) + 1, topic: TOPICS[Math.floor(Math.random() * TOPICS.length)], turn: 0, chosen: false };
    this.save();
  }

  /** One message: Gemma thinks, the language carries it, and the partner only gets what it understood. */
  async talk(between = BETWEEN, keep = '5m') {
    this.need();
    if (this.thinking) { await this.thinking; return false; }
    this.talked = Date.now();
    let done;
    this.thinking = new Promise((resolve) => { done = resolve; });
    try {
      const minds = this.minds, d = this.subject(), session = this.data.sessions.length;
      const last = this.data.log.findLast((m) => m.who !== HUMAN), who = last ? 1 - last.who : 0, heardBefore = this.data.log.at(-1)?.id;
      const history = this.data.log.filter((m) => m.debate === d.id && m.session === session).slice(-8)
        
        .map((m) => (m.who === HUMAN ? { who: HUMAN, text: m.heard[who] || '(words you do not know)', clear: m.whole[who] } : { who: m.who, text: m.who === who ? english(m.meaning) : m.heard, clear: m.who === who || m.ok || m.whole }));
      const { thought, meaning } = await this.think({ who, topic: d.topic, history, keep, level: this.data.level });
      // Something changed while they were thinking, or a human spoke: that thought is lost.
      if (this.minds !== minds || this.training || this.data.debate !== d || this.data.log.at(-1)?.id !== heardBefore) return false;
      if (!this.still) this.chat(between);
      const { said, heard, ok } = this.still ? this.say(who, meaning) : this.evolution.exchange(who, meaning);
      d.turn++;
      this.data.log.push({ id: this.data.nextId++, at: Date.now(), who, session, debate: d.id, topic: d.topic, words: said.sentence, ok, meaning, thought, heard: english(heard.meaning), whole: heard.whole, solved: false, tries: 0, level: this.data.level });
      // Solved messages are kept longest, then those a human has worked on.
      while (this.data.log.length > MAX_LOG) { const untouched = this.data.log.findIndex((m) => !m.tries), i = untouched >= 0 && untouched < MAX_LOG / 2 ? untouched : this.data.log.findIndex((m) => !m.solved); this.data.log.splice(Math.max(i, 0), 1); }
      this.notice = undefined;
      if (!this.still) this.measure();
      this.save();
      return true;
    } finally { this.thinking = null; done(); }
  }

  /** Speaks without learning anything from it. */
  say(who, meaning) {
    const said = this.minds[who].speak(meaning), heard = this.minds[1 - who].understand(said.sentence);
    return { said, heard, ok: sameMeaning(meaning, heard.meaning) };
  }

  /** A human joins the conversation, in their language only. Each of the two understands what it can. */
  join(sentence, scene) {
    this.need();
    const words = tokens(sentence);
    if (!words.length) throw new Error('Write a sentence in their language first.');
    const d = this.subject(), heard = this.minds.map((m) => m.understand(words)), known = this.minds.map((m) => words.some((w) => m.analyse(w)));
    this.data.log.push({ id: this.data.nextId++, at: Date.now(), who: HUMAN, session: this.data.sessions.length, debate: d.id, topic: d.topic, words, heard: heard.map((h, i) => (known[i] ? english(h.meaning) : '')), whole: heard.map((h) => h.whole), solved: false, tries: 1, level: this.data.level, scene });
    this.save();
  }
  /** A human says something in pictures. It reaches them in the words of the one who will answer, but the page only shows the picture. */
  send(scene) {
    this.need();
    const clean = cleanScene(scene), last = this.data.log.findLast((m) => m.who !== HUMAN);
    this.join(this.minds[last ? 1 - last.who : 0].speak(sceneMeaning(clean)).sentence.join(' '), clean);
  }
  /** Makes sure that someone answers the human. */
  async answer() {
    try { while (this.data.log.at(-1)?.who === HUMAN && !this.training) await this.talk(QUIET); } catch (e) { this.notice = e.message; }
  }

  /** Called by the server every minute, also when nobody is watching. */
  async background(quietFor = 45000) {
    if (!this.minds || this.training || this.thinking || this.data.paused || Date.now() - (this.talked ?? 0) < quietFor) return false;
    this.minutes = (this.minutes ?? 0) + 1;
    if (this.minutes % SPEAK_EVERY && this.still) return false;
    if (this.minutes % SPEAK_EVERY) { this.chat(QUIET); this.measure(); this.save(); return true; }
    try { return await this.talk(QUIET, '20s'); } catch (e) { this.notice = e.message; return false; }
  }

  pause(paused) { this.data.paused = paused === true; this.save(); }

  /** A human tests a translation of one message. They only learn whether it is right. */
  test(id, guess) {
    const m = this.data.log.find((x) => x.id === id);
    if (!m || m.who === HUMAN) throw new Error('That message is no longer in the archive.');
    if (!text(guess, 800)) throw new Error('Write a translation first.');
    const r = compare(text(guess, 800), m.meaning);
    m.tries++;
    m.solved ||= r.solved;
    if (r.solved) this.grow();
    this.save();
    return { solved: r.solved, unknown: r.unknown, english: m.solved ? english(m.meaning) : undefined };
  }

  /** A human speaks: does what they meant reach Nova and Rook? */
  speak(sentence, meant) {
    this.need();
    const words = tokens(sentence);
    if (!words.length || !text(meant, 800)) throw new Error('Write both the sentence and what you mean.');
    return this.minds.map((m, i) => { const u = m.understand(words), r = compare(text(meant, 800), u.meaning); return { name: NAMES[i], whole: u.whole, solved: r.solved && u.whole, unknown: r.unknown }; });
  }

  /** Guess the scene: a new sentence with four pictures. An open question stays until it is answered. */
  play() {
    this.need();
    const g = this.data.game;
    if (!g.round) {
      g.round = { id: this.data.nextId++, ...newRound({ options: sceneOf(this.data.level), minds: this.minds, meaningOf: sceneMeaning, streak: g.streak, right: g.right, recent: g.seen.slice(-6).map((x) => x.scene) }) };
      this.save();
    }
  }
  guess(id, choice) {
    const g = this.data.game, r = g.round;
    if (!r || r.id !== id) throw new Error('That question is over. Ask for the next one.');
    if (!Number.isInteger(choice) || !r.choices[choice]) throw new Error('Choose one of the pictures.');
    const right = choice === r.answer;
    g.streak = right ? g.streak + 1 : 0;
    g.best = Math.max(g.best, g.streak);
    if (right) g.right++;
    g.seen = [...g.seen, { id, who: r.who, words: r.words, scene: r.choices[r.answer], right }].slice(-SEEN);
    g.round = null;
    this.save();
    return { right, answer: r.answer, streak: g.streak, best: g.best };
  }

  /** A human gives an order, in their language. Both act out what they understood, right or wrong. Nothing is learned or saved. */
  order(sentence) {
    this.need();
    const words = tokens(sentence), said = String(words);
    if (!words.length) throw new Error('Write an order in their language first.');
    // Their own puzzles are not acted out: that would give the answer away.
    if (String(this.data.game.round?.words) === said || this.data.log.some((m) => m.who !== HUMAN && !m.solved && String(m.words) === said)) throw new Error('That is their own sentence, and it is still a puzzle. Give them one of yours.');
    return this.minds.map((m, i) => ({ name: NAMES[i], ...act(m.understand(words), SCENE), unknown: [...new Set(words.filter((w) => !m.analyse(w)))] }));
  }

  note(word, note) {
    if (!/^[a-z]{1,40}$/.test(word)) throw new Error('A word has only letters.');
    const t = text(note, 200);
    if (t) this.data.notes[word] = t; else delete this.data.notes[word];
    this.save();
  }
}
