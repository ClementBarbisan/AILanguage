// Optional language: the AIs may define their own signs, if that helps the task.
const MAX_SIGNS = 20;
const FORGET_AFTER = 3; // conversations in a row without using a sign

export const HOW_TO_TALK = `HOW YOU TALK
Only the result counts, so talk in whatever way completes the task best. Plain words are fine. If a sign of your own would be clearer or shorter than words, define it with a line such as DEFINE sign = meaning. You both remember it, also in later conversations. When your understanding of a sign changes, DEFINE it again with the new meaning. When it is no longer useful, write DROP sign. Do not invent signs for show.`;

/** New signs defined in a message, as [sign, meaning] pairs. */
export function findSigns(text) {
  return [...text.matchAll(/\bDEFINE[ \t]+[`"']?([^\s=`"']{1,16})[`"']?[ \t]*=[ \t]*(\S.{0,159}?)(?=\.\s|\.?$|\s+(?:DEFINE|DROP|ANSWER)\b)/gm)].map((m) => [m[1], m[2].trim()]);
}

/** What the pair has invented. saved: the signs from earlier conversations. */
export class SharedLanguage {
  constructor(saved = []) {
    this.signs = new Map(saved.map(({ sign, ...s }) => [sign, { ...s, now: 0 }]));
    this.known = this.signs.size;
  }

  /** Reads one message. Returns the changes it makes to the language. */
  hear(speech) {
    const changes = [];
    const isUsed = (sign) => new RegExp(`(^|[^\\p{L}\\p{N}_])${sign.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}_])`, 'u').test(speech.replace(/\b(DEFINE|DROP)[ \t]+\S+/g, ''));
    for (const [sign, s] of this.signs) if (isUsed(sign)) { s.uses++; s.now++; }
    for (const [sign, meaning] of findSigns(speech)) {
      const old = this.signs.get(sign);
      if (old?.meaning === meaning || (!old && this.signs.size >= MAX_SIGNS)) continue;
      this.signs.set(sign, { meaning, uses: old?.uses ?? 0, now: old?.now ?? 0, idle: 0, before: old ? [...old.before, old.meaning].slice(-5) : [] });
      changes.push({ sign, meaning, was: old?.meaning });
    }
    for (const [, sign] of speech.matchAll(/\bDROP[ \t]+[`"']?([^\s`"',;]{1,16})/g)) {
      const name = this.signs.has(sign) ? sign : sign.replace(/\.$/, '');
      if (this.signs.delete(name)) changes.push({ sign: name, dropped: true });
    }
    return changes;
  }

  prompt() {
    if (!this.signs.size) return HOW_TO_TALK;
    return `${HOW_TO_TALK}\nSIGNS YOU BOTH KNOW\n${[...this.signs].map(([sign, s]) => `${sign} = ${s.meaning}`).join('\n')}`;
  }

  list() {
    return [...this.signs].map(([sign, s]) => ({ sign, ...s }));
  }

  /** The signs to remember. At the end of a conversation, signs nobody uses fade away. */
  save(ended) {
    return this.list().map(({ now, ...s }) => (ended ? { ...s, idle: now ? 0 : s.idle + 1 } : s)).filter((s) => s.idle < FORGET_AFTER);
  }
}
