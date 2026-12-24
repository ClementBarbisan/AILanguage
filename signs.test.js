import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SharedLanguage, findSigns } from './signs.js';
import { splitAnswer } from './engine.js';

test('signs are found only where they are defined', () => {
  assert.deepEqual(findSigns('Hello\nDEFINE ~R = ruin and recreate\n- DEFINE `T2` = tail swap\nI DEFINE nothing here'), [['~R', 'ruin and recreate'], ['T2', 'tail swap']]);
  assert.deepEqual(findSigns('Wrong. DEFINE ok = right time. ANSWER: x'), [['ok', 'right time']]);
  assert.deepEqual(findSigns('const a = 5'), []);
});

test('the pair remembers signs and counts real use, not the definition', () => {
  const l = new SharedLanguage();
  const say = (t) => l.hear(t);
  say('DEFINE $R = ruin');
  assert.deepEqual(l.list().map((s) => [s.sign, s.meaning, s.uses]), [['$R', 'ruin', 0]]);
  assert.match(l.prompt(), /\$R = ruin/);
  say('Now apply $R, twice.');
  say('$Rx is something else');
  assert.equal(l.list()[0].uses, 1);
});

test('the shared answer is separated from the discussion', () => {
  assert.deepEqual(splitAnswer('Hi.\n\n**ANSWER:**\nIt is 5.'), ['Hi.', 'It is 5.']);
  assert.deepEqual(splitAnswer('Hi.\nANSWER: It is 5.\nSure.'), ['Hi.', 'It is 5.\nSure.']);
  assert.deepEqual(splitAnswer('The answer is not here'), ['The answer is not here', '']);
});
