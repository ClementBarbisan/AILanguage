// Everything about the invented language that must survive a restart, and what the page can ask for.
// The page never receives a meaning until a human has found it.
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { IDEAS, Mind, NAMES, TESTS, english, catchUp, randomMeaning, understood } from './language.js';
import { Evolution, effort } from './evolution.js';
import { PER_TOPIC, TOPICS, think } from './thinker.js';
import { WORLD, compare } from './translation.js';

const MAX_LOG = 500, BETWEEN = 30; // unseen exchanges between two shown messages
// In the background they talk more slowly, so the language does not run away from whoever is deciphering it.
const QUIET = 10, SPEAK_EVERY = 5; // minutes, because thinking takes a lot of the computer's power
const HUMAN = 2; // in the archive: 0 is Nova, 1 is Rook
const tokens = (v) => text(v, 1200).toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const VERSION = 3; // 3: long sentences, words made from other words. Older languages can not carry what they think now.
const EMPTY = { version: VERSION, minds: null, evolution: {}, debate: null, paused: false, sample: [], sessions: [], efforts: [], log: [], asked: [], notes: {}, nextId: 1 };

/** What can be drawn. The page shows these only as pictures. */
export const SCENE = {
  noun: ['human', 'child', 'machine', 'world', 'thing', 'path', 'word', 'house', 'gift', 'journey', 'death', 'nature', 'time', 'love', 'idea', 'dream', 'soul', 'power'], count: ['one', 'two', 'three', 'many'], size: ['normal', 'small', 'big'],
  alone: ['exist', 'grow', 'learn', 'die', 'talk', 'suffer'], together: ['have', 'follow', 'find', 'create', 'fear', 'give', 'thank', 'seek', 'remember'],
};
const MAX_ASKED = 60;
function sceneMeaning({ subject, verb, object, not }) {
  const noun = (t) => t && { noun: t.noun, count: t.count, size: t.size === 'normal' ? null : t.size, quality: null, who: null, of: null };
  return { subject: noun(subject), verb, object: noun(object), clause: null, tense: 'present', not, question: false, prep: null, link: null };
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
    if (behind) { // the app knows new ideas: they get words, and the language stays
      fs.copyFileSync(file, new URL(`${file.href}.before-new-words`));
      this.data.minds = JSON.parse(JSON.stringify(catchUp(saved.minds, saved.ideas)));
      const open = Object.values(this.data.evolution.open ?? {}).map((o) => (o.kind === 'words' ? { ...o, id: IDEAS.indexOf(o.name) } : o));
      this.data.evolution.open = Object.fromEntries(open.map((o) => [`${o.kind}:${o.id}`, o]));
    }
    this.load();
    if (behind) this.save();
  }

  load() {
    this.minds = this.data.minds?.map(Mind.from) ?? null;
    this.evolution = this.minds && new Evolution(this.minds, this.data.evolution);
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
    const { sessions, efforts, log, notes } = this.data;
    return {
      ready: Boolean(this.minds), training: this.training, error: this.error, names: NAMES, world: WORLD, scene: SCENE, asked: this.answers(), notes, efforts, sessions: sessions.length,
      exchanges: this.evolution?.exchanges ?? 0, topic: this.data.debate?.topic, chosen: Boolean(this.data.debate?.chosen), thinking: Boolean(this.thinking), notice: this.notice, paused: this.data.paused,
      changes: (this.evolution?.changes ?? []).map((c) => (c.kind === 'rules' ? { rule: true, by: c.by, at: c.at } : { from: c.from, to: c.to, by: c.by, at: c.at })),
      log: log.map(({ id, who, session, topic, words, ok, whole, meaning, solved, best, tries }) => ({ id, who, session, topic, words, ok, whole: who === HUMAN ? whole : undefined, solved, best, tries, english: solved ? english(meaning) : undefined })),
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
      const { thought, meaning } = await this.think({ who, topic: d.topic, history, keep });
      // Something changed while they were thinking, or a human spoke: that thought is lost.
      if (this.minds !== minds || this.training || this.data.debate !== d || this.data.log.at(-1)?.id !== heardBefore) return false;
      this.chat(between);
      const { said, heard, ok } = this.evolution.exchange(who, meaning);
      d.turn++;
      this.data.log.push({ id: this.data.nextId++, at: Date.now(), who, session, debate: d.id, topic: d.topic, words: said.sentence, ok, meaning, thought, heard: english(heard.meaning), whole: heard.whole, solved: false, best: 0, tries: 0 });
      // Solved messages are kept longest, then those a human has worked on.
      while (this.data.log.length > MAX_LOG) { const untouched = this.data.log.findIndex((m) => !m.tries), i = untouched >= 0 && untouched < MAX_LOG / 2 ? untouched : this.data.log.findIndex((m) => !m.solved); this.data.log.splice(Math.max(i, 0), 1); }
      this.notice = undefined;
      this.measure();
      this.save();
      return true;
    } finally { this.thinking = null; done(); }
  }

  /** A human points at a scene, and both describe it. This does not change the language. */
  ask(scene) {
    this.need();
    const choose = (list, v) => { if (!list.includes(v)) throw new Error('That can not be drawn.'); return v; };
    const thing = (t) => ({ noun: choose(SCENE.noun, t?.noun), count: choose(SCENE.count, t.count), size: choose(SCENE.size, t.size) });
    const verb = choose([...SCENE.alone, ...SCENE.together], scene?.verb), clean = { subject: thing(scene.subject), verb, object: SCENE.together.includes(verb) ? thing(scene.object) : null, not: scene.not === true };
    const meaning = sceneMeaning(clean);
    const answer = { id: this.data.nextId++, at: Date.now(), exchange: this.evolution.exchanges, session: this.data.sessions.length, scene: clean, words: this.minds.map((m) => m.speak(meaning).sentence) };
    this.data.asked = [...this.data.asked, answer].slice(-MAX_ASKED);
    this.save();
    return { ...answer, gone: [[], []], order: [false, false] };
  }
  /** Earlier answers, with the words that Nova or Rook would no longer use for that scene. */
  answers() {
    if (!this.minds) return this.data.asked;
    const key = `${this.evolution.exchanges} ${this.data.sessions.length} ${this.data.asked.at(-1)?.id}`;
    if (this.compared?.key !== key) {
      this.compared = { key, list: this.data.asked.map((a) => {
        const now = this.minds.map((m) => m.speak(sceneMeaning(a.scene)).sentence), gone = a.words.map((w, i) => w.filter((x) => !now[i].includes(x)));
        return { ...a, gone, order: a.words.map((w, i) => !gone[i].length && String(w) !== String(now[i])) };
      }) };
    }
    return this.compared.list;
  }

  /** A human joins the conversation, in their language only. Each of the two understands what it can. */
  join(sentence) {
    this.need();
    const words = tokens(sentence);
    if (!words.length) throw new Error('Write a sentence in their language first.');
    const d = this.subject(), heard = this.minds.map((m) => m.understand(words)), known = this.minds.map((m) => words.some((w) => m.analyse(w)));
    this.data.log.push({ id: this.data.nextId++, at: Date.now(), who: HUMAN, session: this.data.sessions.length, debate: d.id, topic: d.topic, words, heard: heard.map((h, i) => (known[i] ? english(h.meaning) : '')), whole: heard.map((h) => h.whole), solved: false, best: 0, tries: 1 });
    this.save();
  }
  /** Makes sure that someone answers the human. */
  async answer() {
    try { while (this.data.log.at(-1)?.who === HUMAN && !this.training) await this.talk(QUIET); } catch (e) { this.notice = e.message; }
  }

  /** Called by the server every minute, also when nobody is watching. */
  async background(quietFor = 45000) {
    if (!this.minds || this.training || this.thinking || this.data.paused || Date.now() - (this.talked ?? 0) < quietFor) return false;
    this.minutes = (this.minutes ?? 0) + 1;
    if (this.minutes % SPEAK_EVERY) { this.chat(QUIET); this.measure(); this.save(); return true; }
    try { return await this.talk(QUIET, '20s'); } catch (e) { this.notice = e.message; return false; }
  }

  pause(paused) { this.data.paused = paused === true; this.save(); }

  /** A human tests a translation of one message. */
  test(id, guess) {
    const m = this.data.log.find((x) => x.id === id);
    if (!m || m.who === HUMAN) throw new Error('That message is no longer in the archive.');
    if (!text(guess, 800)) throw new Error('Write a translation first.');
    const r = compare(text(guess, 800), m.meaning);
    m.tries++;
    m.best = Math.max(m.best, r.right / r.total);
    m.solved ||= r.solved;
    this.save();
    return { ...r, english: m.solved ? english(m.meaning) : undefined };
  }

  /** A human speaks: how much of what they meant reaches Nova and Rook? */
  speak(sentence, meant) {
    this.need();
    const words = tokens(sentence);
    if (!words.length || !text(meant, 800)) throw new Error('Write both the sentence and what you mean.');
    return this.minds.map((m, i) => { const u = m.understand(words), r = compare(text(meant, 800), u.meaning); return { name: NAMES[i], whole: u.whole, solved: r.solved && u.whole, right: r.right, extra: r.extra, order: r.order, unknown: r.unknown }; });
  }

  note(word, note) {
    if (!/^[a-z]{1,40}$/.test(word)) throw new Error('A word has only letters.');
    const t = text(note, 200);
    if (t) this.data.notes[word] = t; else delete this.data.notes[word];
    this.save();
  }
}
