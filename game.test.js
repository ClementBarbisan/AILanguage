import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Mind, english, makeSounds } from './language.js';
import { LanguageStore } from './language-store.js';
import { readEnglish } from './plain-english.js';
import { pool } from './game.js';

/** Two who already share every word, so that no training is needed. */
function store(t, level = 1) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ailanguage-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const sounds = makeSounds(Math.random), mind = new Mind(sounds, Math.random);
  for (const v of ['words', 'pieces']) mind[v].weights.forEach((w, c) => { w.fill(0); w[c] = 20; });
  const file = pathToFileURL(path.join(dir, 'language.json')), s = new LanguageStore(file, 1, async () => { throw new Error('no thinking here'); });
  s.data.minds = JSON.parse(JSON.stringify([mind, mind]));
  s.data.level = level;
  s.load(); s.save();
  return s;
}
const differences = (a, b) => ['subject', 'object'].flatMap((k) => ['noun', 'count', 'size', 'quality'].map((d) => a[k]?.[d] !== b[k]?.[d])).concat(a.verb !== b.verb, a.not !== b.not).filter(Boolean).length;

test('guess the scene: one picture fits, the others get closer, and the answer stays secret', (t) => {
  for (const level of [1, 2, 3]) {
    const s = store(t, level), language = JSON.stringify(s.minds), save = s.save;
    s.save = () => {};
    for (let i = 0; i < 120; i++) {
      s.play();
      const { round } = s.data.game, streak = s.data.game.streak, shown = s.state().game.round, scene = round.choices[round.answer];
      assert.deepEqual(Object.keys(shown).sort(), ['choices', 'id', 'who', 'words']);
      assert.equal(new Set(round.choices.map((c) => JSON.stringify(c))).size, 4);
      s.play();
      assert.equal(s.data.game.round, round, 'an open question stays');
      if (streak >= 6) for (const c of round.choices) if (c !== scene) assert.ok(differences(c, scene) <= (c.subject.noun !== scene.subject.noun || c.object?.noun !== scene.object?.noun ? 4 : 1), JSON.stringify([c, scene]));
      // Their sentence describes the right picture, and acting it out gives that picture back.
      const acted = s.minds[round.who].understand(round.words);
      assert.ok(acted.whole);
      const wrong = i % 30 === 29, r = s.guess(round.id, wrong ? (round.answer + 1) % 4 : round.answer);
      assert.deepEqual([r.right, r.answer, r.streak], [!wrong, round.answer, wrong ? 0 : streak + 1]);
      assert.deepEqual(s.state().game.seen.at(-1).scene, scene);
      assert.deepEqual(s.order(round.words.join(' '))[0].scene, scene);
    }
    assert.equal(s.state().game.best, 29);
    assert.equal(s.state().game.seen.length, 30);
    assert.equal(JSON.stringify(s.minds), language, 'playing does not change the language');
    s.save = save; s.save();
    assert.equal(new LanguageStore(s.file).state().game.best, 29);
  }
});

test('the game begins with few ideas, and refuses what is not a choice', (t) => {
  const s = store(t, 1);
  assert.deepEqual([pool(s.state().scene, 0).nouns.length, pool(s.state().scene, 0).verbs.length, pool(s.state().scene, 0).not], [5, 4, false]);
  assert.ok(pool(s.state().scene, 9).nouns.length > 5);
  s.play();
  const { id } = s.data.game.round;
  for (const bad of [-1, 4, '1', null, 1.5]) assert.throws(() => s.guess(id, bad), /one of the pictures/);
  assert.throws(() => s.guess(id + 1, 0), /is over/);
  s.guess(id, 0);
  assert.throws(() => s.guess(id, 0), /is over/);
});

test('orders: they act out what they understood, also when it is wrong or only a part', (t) => {
  const s = store(t, 3), say = (x) => s.minds[0].speak(readEnglish(x)).sentence, order = (w) => s.order(w.join(' '))[0];
  const words = say('Two big machines do not fear many children.'), a = order(words);
  assert.deepEqual([a.whole, a.more, a.unknown, a.scene.subject.noun, a.scene.subject.count, a.scene.subject.size, a.scene.verb, a.scene.object.count, a.scene.not], [true, false, [], 'machine', 'two', 'big', 'fear', 'many', true]);
  assert.ok(!JSON.stringify(s.order(words.join(' '))).includes(english(readEnglish('Two big machines do not fear many children.'))));
  // Every order of the words and every part of them gives something to act, or nothing at all, but never an error.
  const w = say('The child follows the machine.');
  for (const v of [[...w].reverse(), w.slice(1), w.slice(0, 1), [...w, 'zzqx']]) assert.ok(order(v).scene);
  assert.deepEqual(order([...w, 'zzqx']).unknown, ['zzqx']);
  assert.deepEqual([order(['zzqx']).scene, order(['zzqx']).whole], [null, false]);
  // What can not be drawn is left out, and they say so.
  const abstract = order(say('The child knows that the machine exists.'));
  assert.deepEqual([abstract.whole, abstract.more, abstract.scene.subject.noun, abstract.scene.verb], [true, true, 'child', null]);
  assert.throws(() => s.order(' !? '), /in their language/);
  // No way around the puzzles: open questions and unsolved messages are not acted out.
  s.play();
  assert.throws(() => s.order(s.data.game.round.words.join(' ')), /still a puzzle/);
  const m = { id: 900, who: 0, session: 0, words: w, meaning: readEnglish('The child follows the machine.'), solved: false, tries: 0 };
  s.data.log.push(m);
  assert.throws(() => s.order(w.join(' ').toUpperCase()), /still a puzzle/);
  m.solved = true;
  assert.ok(order(w).whole);
});
