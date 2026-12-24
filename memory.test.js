import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Memory, findLessons } from './memory.js';
import { SharedLanguage } from './signs.js';

test('memory survives a restart and can be cleared', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iatalk-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = pathToFileURL(path.join(dir, 'memory.json'));
  const m = new Memory(file);
  m.data.lessons.routes = ['check capacity'];
  m.recordIdea('MERGE', true);
  m.save();
  const again = new Memory(file);
  assert.match(again.prompt('routes'), /MERGE: accepted 1 of 1[\s\S]*check capacity/);
  assert.equal(again.prompt('own'), '');
  again.forget();
  assert.equal(new Memory(file).prompt('routes'), '');
});

test('ideas that keep failing are tried later', () => {
  const m = new Memory();
  m.recordIdea('A', false); m.recordIdea('A', false); m.recordIdea('B', true);
  assert.deepEqual(m.rank(['A', 'B', 'C']), ['B', 'C', 'A']);
});

test('the meaning of a sign can change, be dropped, or fade', () => {
  let l = new SharedLanguage();
  l.hear('DEFINE $R = ruin');
  l.hear('$R works');
  l = new SharedLanguage(l.save(true));
  assert.deepEqual(l.hear('DEFINE $R = ruin, then rebuild'), [{ sign: '$R', meaning: 'ruin, then rebuild', was: 'ruin' }]);
  assert.deepEqual(l.save()[0], { sign: '$R', meaning: 'ruin, then rebuild', uses: 1, idle: 0, before: ['ruin'] });
  for (let i = 0; i < 2; i++) l = new SharedLanguage(l.save(true));
  assert.equal(l.signs.size, 1);
  assert.equal(l.save(true).length, 0);
  assert.deepEqual(l.hear('DROP $R.'), [{ sign: '$R', dropped: true }]);
  assert.equal(l.signs.size, 0);
});

test('lessons are read from the reflection', () => {
  assert.deepEqual(findLessons('Hm.\n- LESSON: copy routes first\n**LESSON:** keep steps small\nno lesson: x'), ['copy routes first', 'keep steps small']);
});
