// What the pair keeps between conversations. The models are not retrained: they learn by
// rereading this memory at every turn, and they rewrite it at the end of each conversation.
import fs from 'node:fs';

const EMPTY = () => ({ conversations: 0, signs: [], lessons: { routes: [], own: [] }, ideas: {}, toolbox: [], scores: [] });
export const MAX_LESSONS = 8;

export class Memory {
  constructor(file) {
    this.file = file;
    this.data = EMPTY();
    if (file && fs.existsSync(file)) this.data = { ...this.data, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  }

  save() {
    if (!this.file) return;
    // Write next to it, then swap, so a crash cannot leave a half-written memory.
    const next = new URL(`${this.file.href}.new`);
    fs.writeFileSync(next, JSON.stringify(this.data, null, 1));
    fs.renameSync(next, this.file);
  }

  forget() {
    this.data = EMPTY();
    this.save();
  }

  /** Counts how an idea did. Measured by the referee, so this part of the memory is always true. */
  recordIdea(name, accepted, error) {
    const i = this.data.ideas[name] ??= { tried: 0, accepted: 0 };
    i.tried++;
    if (accepted) i.accepted++;
    if (error) i.lastError = error.slice(0, 160);
  }

  /** Ideas in the order to try them: promising or little-known ones first. */
  rank(names) {
    const value = (n) => { const i = this.data.ideas[n] ?? { tried: 0, accepted: 0 }; return (i.accepted + 1) / (i.tried + 2); };
    return [...names].sort((a, b) => value(b) - value(a));
  }

  prompt(kind) {
    const parts = [];
    const { ideas, lessons } = this.data;
    if (kind === 'routes' && Object.keys(ideas).length) {
      parts.push(`MEASURED IN ALL CONVERSATIONS SO FAR\n${Object.entries(ideas).map(([n, i]) => `${n}: accepted ${i.accepted} of ${i.tried}${i.lastError ? `, last failure: ${i.lastError}` : ''}`).join('\n')}`);
    }
    if (lessons[kind].length) parts.push(`YOUR OWN LESSONS FROM EARLIER CONVERSATIONS (they may be wrong, correct them when you learn better)\n${lessons[kind].map((l) => `- ${l}`).join('\n')}`);
    return parts.join('\n\n');
  }
}

export function findLessons(text) {
  return [...text.matchAll(/^[ \t*-]*LESSON[ \t*]*:[ \t*]*(\S.*)$/gm)].map((m) => m[1].trim().slice(0, 220)).slice(0, MAX_LESSONS);
}
