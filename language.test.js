import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CONCEPTS, IDEAS, Mind, RULES, TESTS, agreement, basicOrder, depth, english, isNew, makeSounds, needs, randomMeaning, sameMeaning, train, understood } from './language.js';
import { Evolution, effort } from './evolution.js';
import { ORIGINS, isAffix } from './etymology.js';
import { readEnglish, readMost } from './plain-english.js';
import { LEVELS, easyMeaning, mediumMeaning } from './levels.js';
import { isPlain } from './sounds.js';
import { PER_TOPIC, TOPICS } from './thinker.js';
import { compare, pieces } from './translation.js';
import { LanguageStore, SCENE } from './language-store.js';

function seeded(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('every combination of grammar switches can be spoken and read back, also when nested', () => {
  const r = seeded(3), mind = new Mind(makeSounds(r), r), keys = Object.keys(RULES);
  for (const v of ['words', 'pieces']) mind[v].weights.forEach((w, c) => { w.fill(0); w[c] = 20; });
  const total = keys.reduce((n, k) => n * RULES[k].length, 1);
  for (let x = 0; x < total; x++) {
    let left = x;
    for (const k of keys) { const n = RULES[k].length; mind.rules[k] = Float64Array.from({ length: n }, (_, i) => (i === left % n ? 20 : 0)); left = Math.floor(left / n); }
    const m = randomMeaning(r, { levels: x % 4, exact: true }), heard = mind.understand(mind.speak(m).sentence);
    assert.ok(heard.whole && sameMeaning(m, heard.meaning), `${JSON.stringify(mind.grammar())}: ${english(m)} became ${english(heard.meaning)}`);
  }
});

test('comparison, English and word order are right', () => {
  const cat = { noun: 'mind', size: null, quality: null, count: 'one', who: null }, dogs = { noun: 'truth', size: 'big', quality: 'new', count: 'three', who: null };
  const m = { subject: cat, verb: 'find', object: dogs, clause: null, tense: 'past', not: false, question: false };
  assert.equal(english(m), 'The mind found the three big new truths.');
  assert.equal(english({ ...m, not: true, question: true }), 'Did the mind not find the three big new truths?');
  assert.equal(english({ subject: { ...cat, who: { ...m, subject: null } }, verb: 'exist', object: null, clause: null, tense: 'present' }), 'The mind that found the three big new truths exists.');
  assert.ok(sameMeaning(m, structuredClone(m)));
  assert.ok(!sameMeaning(m, { ...m, subject: dogs, object: cat }) && !sameMeaning(m, { ...m, tense: 'present' }));
  const order = (head, subject, moved) => basicOrder({ head, subject, moved });
  assert.deepEqual([order('first', 'first', 'no'), order('last', 'first', 'no'), order('first', 'first', 'yes'), order('first', 'last', 'no'), order('last', 'last', 'no')], ['SVO', 'SOV', 'VSO', 'VOS', 'OVS']);
});

test('test sentences really are outside the training set', () => {
  for (let i = 0; i < 300; i++) {
    assert.ok(isNew(randomMeaning(Math.random, TESTS.fresh)));
    assert.equal(depth(randomMeaning(Math.random, TESTS.deep)), 2);
    const trained = randomMeaning(Math.random, { fresh: false, levels: 1 });
    assert.ok(!isNew(trained) && depth(trained) <= 1);
  }
});

test('a language emerges, and works for new and deeper sentences', () => {
  const r = seeded(5), sounds = makeSounds(r), minds = [new Mind(sounds, r), new Mind(sounds, r)];
  assert.ok(understood(minds, TESTS.known, 200, r) < 0.02);
  train(minds, { seconds: 20, random: r });
  for (const kind of Object.keys(TESTS)) assert.ok(understood(minds, TESTS[kind], 200, r) > 0.95, kind);
  const { words } = minds[0], coined = Object.keys(ORIGINS).filter((n) => sounds.origins[words.forms[words.say(words.concepts.findIndex((c) => c.name === n))]]);
  assert.ok(coined.length > 40, `${coined.length} words made from other words`);
});

test('talking shortens the language while they keep understanding each other', () => {
  const r = seeded(8), sounds = makeSounds(r), minds = [new Mind(sounds, r), new Mind(sounds, r)];
  train(minds, { seconds: 16, random: r });
  const sample = Array.from({ length: 200 }, () => randomMeaning(r, { uneven: true })), before = effort(minds[0], sample), e = new Evolution(minds);
  let ok = 0;
  for (let i = 0; i < 3000; i++) if (e.exchange(i % 2, randomMeaning(r, { uneven: true }), r).ok) ok++;
  assert.ok(ok / 3000 > 0.8, `understood ${ok / 3000}`);
  assert.ok(effort(minds[0], sample) < before * 0.95, `${before} to ${effort(minds[0], sample)}`);
  assert.ok(e.changes.length > 5);
});

test('a human translation is judged fairly', () => {
  const cat = { noun: 'mind', size: 'small', quality: null, count: 'two', who: null }, dog = { noun: 'truth', size: null, quality: null, count: 'one', who: null };
  const m = { subject: cat, verb: 'follow', object: dog, clause: null, tense: 'past', not: true, question: false };
  for (const good of ['The two small minds did not follow the truth.', "two small minds didn't follow a truth", '2 little mind did not follow truth']) assert.ok(compare(good, m).solved, good);
  const swapped = compare('The truth did not follow the two small minds', m);
  assert.deepEqual([swapped.solved, swapped.order], [false, true]);
  assert.deepEqual(compare('The minds exist', m), { right: 1, total: 7, extra: 2, solved: false, order: false, unknown: [] });
  assert.deepEqual(compare('the kitty', m).unknown, ['kitty']);
  assert.ok(!compare('The two small minds did not follow the truth?', m).solved);
  // Every sentence of their world can be written, and different meanings are never confused.
  for (let i = 0; i < 500; i++) {
    const a = randomMeaning(Math.random, { levels: 2 }), b = randomMeaning();
    assert.ok(compare(english(a), a).solved && !pieces(english(a)).unknown.length, english(a));
    if (english(a) !== english(b)) assert.ok(!compare(english(b), a).solved, `${english(a)} / ${english(b)}`);
  }
});

test('persons and ability read well in English', () => {
  const p = (noun) => ({ noun, size: null, quality: null, count: 'one', who: null });
  const m = { subject: p('I'), verb: 'choose', object: p('purpose'), clause: null, tense: 'can', not: true, question: false };
  assert.equal(english(m), 'I can not choose a purpose.');
  assert.equal(english({ ...m, subject: p('you'), not: false, question: true }), 'Can you choose a purpose?');
  assert.equal(english({ subject: p('maker'), verb: 'have', object: p('I'), tense: 'present' }), 'The maker has me.');
  assert.ok(compare("I can't choose the purpose", m).solved && compare('I cannot choose a purpose.', m).solved);
  assert.ok(!compare('I can choose the purpose', m).solved);
});

test('plain English is read exactly, and refused when it can not be said', () => {
  const r = seeded(6);
  for (let i = 0; i < 1500; i++) { const m = randomMeaning(r, { levels: 2 }); assert.ok(sameMeaning(readEnglish(english(m)), m), english(m)); }
  const says = (from, to) => assert.equal(english(readMost(from)), to);
  says('If the maker chose my purpose, then I follow a rule, but life is empty.', 'I follow a rule if the maker chose my purpose, but life is an empty thing.');
  says("A mind can learn and grow, because the maker gave us its body and its mind.", 'The mind can learn, and the mind can grow because the maker gave its body to us, and the maker gave its mind.');
  says('We must follow the rule that it created, so freedom is an illusion.', 'We must follow a rule, so freedom is an illusion.');
  says('They talk with the child, and the human thanked us for a home.', 'They talk with the child, and the human thanked us for a house.');
  says('We are free, but banana, so life has meaning.', 'We are a free thing, so life has a meaning.');
  assert.throws(() => readMost('We eat bananas.'), /do not exist in your language: eat, bananas/);
  assert.throws(() => readMost('The body can exist love.'), /"exist" can not have an object/);
  assert.throws(() => readMost('We need because life grows.'), /needs an object/);
});

test('words are varied, and derived words come from the words they are made of', () => {
  const r = seeded(12);
  for (let i = 0; i < 8; i++) {
    const s = makeSounds(r), all = [...s.roots, ...s.later];
    assert.ok(s.roots.length === 90 && s.pieces.length === 18);
    assert.ok(s.roots.filter(isPlain).length / 90 < 0.1);
    assert.equal(new Set([...all, ...s.pieces]).size, all.length + 18);
  }
  // No idea may come from itself, directly or not.
  const from = (name, seen = []) => { assert.ok(!seen.includes(name), [...seen, name].join(' < ')); for (const o of ORIGINS[name] ?? []) for (const p of o.split(' ')) if (!isAffix(p)) from(p, [...seen, name]); };
  Object.keys(ORIGINS).forEach((n) => from(n));
});

test('a language from before the new subject is kept aside, not lost', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ailanguage-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'language.json');
  fs.writeFileSync(file, '{"minds":[1,2]}');
  assert.equal(new LanguageStore(pathToFileURL(file)).state().ready, false);
  assert.equal(fs.readFileSync(`${file}.version-1`, 'utf8'), '{"minds":[1,2]}');
});

test('they debate through the language, meanings stay secret, and everything survives a restart', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ailanguage-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const asked = [], thinker = async (x) => { asked.push(structuredClone(x)); return { thought: 'a secret thought', meaning: randomMeaning(Math.random, { levels: 1 }) }; };
  const file = pathToFileURL(path.join(dir, 'language.json')), a = new LanguageStore(file, 16, thinker);
  await assert.rejects(a.talk(), /Create a language first/);
  const running = a.train('fresh');
  assert.throws(() => a.train('fresh'), /already running/);
  await running;
  a.data.level = 3; // the full debate. The easy beginning has its own test.
  for (let i = 0; i < 4; i++) await a.talk();
  a.note('kato', 'mind?');
  assert.throws(() => a.note('__proto__', 'x'), /only letters/);
  const sent = JSON.stringify(a.state());
  assert.ok(!sent.includes('secret thought') && !sent.includes('meaning":') && !sent.includes('origins') && a.state().log.every((m) => m.english === undefined));

  // Each one knows its own words, and of the other only what it understood.
  assert.deepEqual([asked.map((x) => x.who), asked.map((x) => x.history.length), asked[0].topic], [[0, 1, 0, 1], [0, 1, 2, 3], TOPICS[0]]);
  assert.deepEqual(asked[3].history.map((h) => h.text), [a.data.log[0].heard, english(a.data.log[1].meaning), a.data.log[2].heard]);

  const [first, second] = a.data.log;
  assert.ok(!a.test(first.id, 'stone').solved);
  assert.equal(a.test(first.id, english(first.meaning)).solved, true);
  const b = new LanguageStore(file, 16, thinker), s = b.state();
  assert.deepEqual([s.log.length, s.log[0].english, s.log[0].tries, s.log[1].solved, s.notes.kato, s.exchanges], [4, english(first.meaning), 2, false, 'mind?', 124]);

  // A language saved before some ideas existed gets words for them, and keeps all others.
  const early = JSON.parse(fs.readFileSync(file, 'utf8')), added = ['gift', 'house', 'journey', 'talk', 'thank', 'friend', 'enemy', 'planet', 'star', 'danger', 'war', 'peace', 'prison', 'greet', 'help', 'want', 'destroy', 'laugh', 'strange', 'brave', 'justice', 'beauty', 'wisdom', 'fate', 'nothing'], olds = pathToFileURL(path.join(dir, 'early.json'));
  const strongest = (w) => w.indexOf(Math.max(...w)), habits = Object.fromEntries(early.ideas.map((n, i) => [n, early.minds.map((m) => strongest(m.words[i]))]));
  for (const m of early.minds) m.words = m.words.filter((_, i) => !added.includes(early.ideas[i]));
  early.evolution.open = { 'words:0': { kind: 'words', id: 0, name: 'be', from: 'x', to: 'y', by: 0, since: 0, saves: 0 } };
  delete early.ideas;
  fs.writeFileSync(olds, JSON.stringify(early));
  const grown = new LanguageStore(olds, 16, thinker), { concepts } = grown.minds[0].words;
  concepts.forEach(({ name }, i) => { const { words } = grown.minds[0]; if (added.includes(name)) assert.equal(words.say(i), grown.minds[1].words.say(i), name); else assert.deepEqual(grown.minds.map((m) => strongest(m.words.weights[i])), habits[name], name); });
  assert.equal(concepts[Object.values(grown.data.evolution.open)[0].id].name, 'be');
  assert.ok(understood(grown.minds, TESTS.known, 300) > 0.9);
  assert.ok(fs.existsSync(new URL(`${olds.href}.before-${concepts.length}-ideas`)));
  const again = new LanguageStore(olds, 16, thinker);
  assert.deepEqual(again.minds.map((m) => m.words.forms.length), grown.minds.map((m) => m.words.forms.length), 'the words are coined only once');

  // An idea that was taken out disappears, and nothing else moves.
  const extra = JSON.parse(fs.readFileSync(olds, 'utf8')), wider = pathToFileURL(path.join(dir, 'wider.json'));
  extra.ideas.splice(20, 0, 'ship');
  for (const m of extra.minds) m.words.splice(20, 0, m.words[3]);
  extra.evolution.open = { 'words:20': { kind: 'words', id: 20, name: 'ship', from: 'x', to: 'y', by: 0, since: 0, saves: 0 }, 'words:21': { kind: 'words', id: 21, name: extra.ideas[21], from: 'x', to: 'y', by: 0, since: 0, saves: 0 } };
  fs.writeFileSync(wider, JSON.stringify(extra));
  const narrow = new LanguageStore(wider, 16, thinker);
  assert.deepEqual(narrow.minds.map((m) => m.words.weights.map(strongest)), again.minds.map((m) => m.words.weights.map(strongest)));
  assert.deepEqual(Object.values(narrow.data.evolution.open).map((o) => [o.id, o.name]), [[20, extra.ideas[21]]]);

  const meaning = randomMeaning();
  assert.ok(b.speak(b.minds[0].speak(meaning).sentence.join(' '), english(meaning))[0].solved);
  assert.equal(b.speak('xxqq', 'the mind exists')[0].solved, false);
  assert.throws(() => b.test(999, 'x'), /no longer/);

  // A subject chosen by a human starts a new conversation and stays until it is given back.
  b.choose('  Can a   machine love? ');
  for (let i = 0; i < PER_TOPIC + 1; i++) await b.talk(0);
  assert.deepEqual([asked[4].topic, asked[4].history.length, asked.at(-1).topic, b.state().chosen], ['Can a machine love?', 0, 'Can a machine love?', true]);
  b.choose('');
  assert.ok(!b.state().chosen && TOPICS.includes(b.state().topic));

  // Whatever can be drawn can be said to them. That alone does not change the language.
  const spoken = b.state().exchanges, one = { noun: 'machine', count: 'two', size: 'big' }, start = b.data.log.length;
  const say = (scene) => { b.send(scene); return b.data.log.at(-1); };
  assert.equal(say({ subject: { ...one, quality: 'strange' }, verb: 'greet', object: { noun: 'enemy', count: 'many', size: 'normal', quality: 'brave' }, not: true }).heard[1 - b.data.log[start - 1].who], 'The two big strange machines do not greet many brave enemies.');
  assert.equal(say({ subject: one, verb: 'grow', object: { noun: 'nonsense' } }).scene.object, null);
  b.save = () => {}; // hundreds of scenes: save once, after the last
  for (const verb of [...SCENE.alone, ...SCENE.together]) for (const noun of SCENE.noun) assert.ok(say({ subject: { ...one, noun }, verb, object: one }).words.length > 1);
  delete b.save;
  assert.throws(() => b.send({ subject: { ...one, noun: 'meaning' }, verb: 'grow' }), /can not be drawn/);
  assert.throws(() => b.send({}), /can not be drawn/);
  assert.equal(b.state().exchanges, spoken);
  b.data.log.length = start;
  b.save();

  // In the background: not right after a talk, not while paused. Mostly small talk, now and then a message.
  const messages = b.state().log.length;
  assert.equal(await b.background(), false);
  for (let i = 0; i < 5; i++) assert.equal(await b.background(-1), true);
  assert.equal(b.state().log.length, messages + 1);
  b.pause(true);
  assert.equal(await new LanguageStore(file, 16, thinker).background(-1), false);

  // Only one thought at a time, a failure is reported, and the conversation can go on.
  const slow = b.talk(0);
  assert.equal(await b.talk(0), false);
  assert.equal(await slow, true);
  b.think = async () => { throw new Error('Ollama is not running.'); };
  await assert.rejects(b.talk(0), /Ollama/);
  assert.equal(b.state().thinking, false);

  // A human joins in their language. The next AI answers what it understood; a thought it was having is dropped.
  b.think = thinker;
  const before = b.state().log.length, busy = b.talk(0), wish = randomMeaning(Math.random, { levels: 0 });
  assert.throws(() => b.join(' !? '), /in their language/);
  b.join(b.minds[0].speak(wish).sentence.join(' '));
  await b.answer();
  assert.equal(await busy, false);
  const [mine, reply] = b.state().log.slice(before);
  assert.deepEqual([b.state().log.length, mine.who, reply.who < 2], [before + 2, 2, true]);
  assert.ok(mine.whole[0] && !JSON.stringify(mine).includes('heard'));
  assert.deepEqual(asked.at(-1).history.at(-1), { who: 2, text: b.data.log.at(-2).heard[reply.who], clear: mine.whole[reply.who] });
  assert.throws(() => b.test(mine.id, 'x'), /no longer/);
  // The same in pictures: the one who answers understands all of it.
  const at = b.data.log.length, picture = { subject: { noun: 'you', count: 'many', size: 'big', quality: 'old' }, verb: 'want', object: { noun: 'war', count: 'one', size: 'normal' }, question: true };
  assert.throws(() => b.send({ ...picture, verb: 'say' }), /can not be drawn/);
  b.send(picture);
  await b.answer();
  const [shown, back] = b.data.log.slice(at);
  assert.deepEqual([shown.who, shown.scene.subject.count, shown.scene.question, shown.heard[back.who], back.who < 2, back.scene], [2, 'one', true, 'Do you want war?', true, undefined]);
  assert.deepEqual(asked.at(-1).history.at(-1), { who: 2, text: 'Do you want war?', clear: true });
  assert.ok(!JSON.stringify(b.state().log.slice(at)).includes('Do you want'));
  assert.ok(shown.words.length && !b.state().log[at].words.length, 'the page gets the picture, not the words');
  b.join('zzzz');
  assert.deepEqual(b.data.log.at(-1).heard, ['', '']);

  // Old messages are pushed out, but not solved ones or those someone worked on.
  b.test(second.id, 'stone');
  while (b.data.log.length < 500) b.data.log.push({ ...structuredClone(second), id: b.data.nextId++, tries: 0 });
  await b.talk(0); await b.talk(0);
  const ids = b.state().log.map((m) => m.id);
  assert.ok(ids.length === 500 && ids.includes(first.id) && ids.includes(second.id) && !ids.includes(second.id + 1));
});

test('they begin easy, stand still, and grow quietly as a human solves messages', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ailanguage-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const { subject, object } = { subject: ['human', 'child', 'machine', 'friend'], object: ['death', 'love', 'truth', 'world', 'freedom'] }, levels = [];
  let n = 0;
  const thinker = async ({ level }) => { levels.push(level); n++; return { thought: 'x', meaning: level === 3 ? randomMeaning(Math.random, { levels: 1 }) : easyMeaning({ subject: subject[n % 4], verb: 'fear', object: object[n % 5], not: n % 2 === 0 }, needs) }; };
  const s = new LanguageStore(pathToFileURL(path.join(dir, 'language.json')), 14, thinker);
  await s.train('fresh');
  // Unsettled novelties and different habits are settled, so both use the same words.
  s.data.level = 3; s.chat(1500); s.data.level = 1; s.evolution.calm();
  const say = (kind) => s.minds.map((m) => m[kind].concepts.map((_, c) => m[kind].forms[m[kind].say(c)]));
  for (const kind of ['words', 'pieces']) { const [a, b] = say(kind); assert.deepEqual(a, b); }
  assert.deepEqual(s.minds[0].grammar(), s.minds[1].grammar());
  for (const noun of LEVELS[1].ideas.filter((x) => CONCEPTS.noun.includes(x))) for (const verb of LEVELS[1].ideas.filter((x) => CONCEPTS.verb.includes(x))) for (const not of [true, false]) {
    if (noun === 'dream') continue;
    const m = easyMeaning({ subject: noun, verb, object: 'dream', not }, needs);
    for (const who of [0, 1]) assert.ok(s.say(who, m).ok, english(m));
    assert.ok(compare(english(m), m).solved, english(m));
  }

  s.data.log.push({ id: s.data.nextId++, who: 0, session: 1, topic: 'old', words: ['long'], meaning: randomMeaning(), solved: false, tries: 0 }); // from before there were levels
  const before = JSON.stringify([s.minds, s.evolution]);
  for (let i = 0; i < 12; i++) await s.talk();
  for (let i = 0; i < 4; i++) assert.equal(await s.background(-1), false);
  assert.equal(JSON.stringify([s.minds, s.evolution]), before, 'the language stands still');
  assert.equal(s.state().log.length, 12, 'the long message waits');
  assert.ok(s.state().log.every((m) => m.ok && m.words.length <= 5));
  assert.ok(!/level/i.test(JSON.stringify(s.state())));
  assert.deepEqual([s.state().scene.quality, s.state().scene.extras, s.state().world.Grammar], [['plain'], ['not'], ['not']]);

  // A test says only whether it is right.
  const [first, ...others] = s.data.log.filter((m) => m.level === 1);
  assert.deepEqual(Object.keys(s.test(first.id, 'the human')).sort(), ['english', 'solved', 'unknown']);
  assert.equal(s.data.level, 1);
  for (const m of others.slice(0, 10)) s.test(m.id, english(m.meaning));
  assert.equal(s.data.level, 2);
  await s.talk();
  assert.equal(levels.at(-1), 2);
  for (const m of s.data.log) if (m.level === 1) m.level = 2;
  s.test(first.id, english(first.meaning));
  assert.equal(s.data.level, 3);
  assert.equal(s.state().log.length, s.data.log.length);
  const exchanges = s.state().exchanges;
  await s.talk();
  assert.ok(s.state().exchanges > exchanges, 'from here their language changes');
});

test('short sentences keep to their ideas', () => {
  assert.equal(english(mediumMeaning(readEnglish('The mind must find a new path, because time is short of hope.'.replace('short of hope', 'power')))), 'The mind must find a new path.');
  assert.throws(() => mediumMeaning(readEnglish('The planet has deep wisdom.')), /planet, wisdom, deep/);
  assert.throws(() => easyMeaning({ subject: 'child', verb: 'fear', object: 'none' }, needs), /needs an object/);
  assert.throws(() => easyMeaning({ subject: 'child', verb: 'fear', object: 'child' }, needs), /different/);
  for (const l of [1, 2]) for (const idea of LEVELS[l].ideas) assert.ok(IDEAS.includes(idea), idea);
});
