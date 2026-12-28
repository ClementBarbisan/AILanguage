// How the language changes while they talk. Now and then a speaker says a word slightly differently
// or builds a sentence in a new way. The partner may pick it up, or the speaker drops it again.
// What saves effort and is still understood spreads more easily, so messages tend to get shorter.
import { RULES, sameMeaning } from './language.js';

const INNOVATE = 0.06;      // chance per exchange that the speaker tries something new
const RULE_SHARE = 0.12;    // how many of those concern grammar instead of a word
const MAX_OPEN = 3;         // unsettled novelties at the same time
const PLASTIC = 4;          // habits stay weak enough to change

const best = (x) => { let b = 0; for (let i = 1; i < x.length; i++) if (x[i] > x[b]) b = i; return b; };
/** How many letters must change to turn one word into the other. */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = next; }
  return row.at(-1);
}
const key = (kind, id) => `${kind}:${id}`;

export class Evolution {
  /** saved: what was stored by toJSON. */
  constructor(minds, saved = {}) {
    this.minds = minds;
    this.exchanges = saved.exchanges ?? 0;
    this.changes = saved.changes ?? [];
    this.open = saved.open ?? {};
  }
  toJSON() { return { exchanges: this.exchanges, changes: this.changes, open: this.open }; }

  now(mind, item) { return item.kind === 'rules' ? RULES[item.id][best(mind.rules[item.id])] : mind[item.kind].forms[mind[item.kind].say(item.id)]; }

  /** The speaker changes one habit that matters for this sentence. */
  innovate(who, said, random) {
    const mind = this.minds[who], rule = random() < RULE_SHARE;
    const options = rule ? said.tried.map((t) => ({ kind: 'rules', id: t.rule })) : said.used.map((u) => ({ kind: u.vocabulary, id: u.c }));
    const item = options[Math.floor(random() * options.length)];
    if (this.open[key(item.kind, item.id)] || this.now(this.minds[0], item) !== this.now(this.minds[1], item)) return false;
    const from = this.now(mind, item);
    let weights, choice;
    if (rule) {
      weights = mind.rules[item.id];
      const others = RULES[item.id].map((_, i) => i).filter((i) => RULES[item.id][i] !== from);
      choice = others[Math.floor(random() * others.length)];
    } else {
      const v = mind[item.kind];
      weights = v.weights[item.id];
      // Clipping (a word loses its end, as in lab for laboratory) or a sound change (a very similar form).
      // Either way the form must not belong to another meaning.
      const taken = new Set(this.minds.flatMap((m) => m[item.kind].concepts.map((_, c) => m[item.kind].say(c))));
      const free = v.forms.map((f, i) => ({ i, d: f === from ? Infinity : f.length < from.length && (from.startsWith(f) || from.startsWith(f.slice(0, -1))) ? random() * 2 : distance(f, from) <= (from.length > 4 ? 2 : 1) ? 1 + random() : Infinity })).filter(({ i, d }) => !taken.has(i) && d < Infinity).sort((a, b) => a.d - b.d);
      if (!free.length) return false;
      choice = free[0].i;
    }
    const to = rule ? RULES[item.id][choice] : mind[item.kind].forms[choice];
    weights[choice] = Math.max(...weights) + 0.5;
    this.open[key(item.kind, item.id)] = { ...item, name: rule ? item.id : mind[item.kind].concepts[item.id].name, from, to, by: who, since: this.exchanges, saves: rule ? { counted: 1, agreement: 1, object: 1 }[item.id] ? (['unmarked', 'no', 'none'].includes(to) ? 1 : -1) : 0 : Math.sign(from.length - to.length) };
    return true;
  }

  /** One exchange between two people who already share a language. Both learn from it. */
  exchange(who, m, random = Math.random) {
    this.exchanges++;
    const speaker = this.minds[who], listener = this.minds[1 - who];
    let said = speaker.speak(m);
    if (random() < INNOVATE && Object.keys(this.open).length < MAX_OPEN && this.innovate(who, said, random)) said = speaker.speak(m);
    const heard = listener.understand(said.sentence), ok = sameMeaning(m, heard.meaning);
    // Easier forms are picked up faster. Forms that cost more effort rarely catch on.
    const appeal = (k) => [0.1, 0.4, 0.8][(this.open[k]?.saves ?? 0) + 1];
    const relax = (w) => { const top = Math.max(...w); if (top > PLASTIC) for (let i = 0; i < w.length; i++) w[i] -= top - PLASTIC; };

    for (const { vocabulary, c, f } of said.used) {
      speaker[vocabulary].reward(c, f, ok ? 0.1 : -0.1);
      // The listener finds out what was meant, and pays most attention to what sounded new.
      listener[vocabulary].learn(c, f, listener[vocabulary].say(c) === f ? 0.1 : this.pull(key(vocabulary, c), f, listener[vocabulary].forms, appeal));
      relax(speaker[vocabulary].weights[c]); relax(listener[vocabulary].weights[c]);
    }
    for (const { rule, option } of said.tried) {
      const novel = best(listener.rules[rule]) !== option;
      for (const [w, amount] of [[speaker.rules[rule], ok ? 0.1 : -0.1], [listener.rules[rule], novel ? this.pull(key('rules', rule), option, RULES[rule], appeal) : 0.1]]) { w[option] += amount; relax(w); }
    }
    return { said, heard, ok, news: this.settle() };
  }

  /** Both use the same words and rules again. Whatever was still undecided goes back to what it was. */
  calm() {
    const prefer = (w, i) => { w[i] = Math.max(...w) + 1; };
    for (const kind of ['words', 'pieces']) {
      this.minds[0][kind].concepts.forEach((_, id) => {
        const item = { kind, id }, open = this.open[key(kind, id)], [a, b] = this.minds.map((m) => this.now(m, item));
        if (a === b) return;
        for (const m of this.minds) {
          const v = m[kind], f = v.place.get(open?.from ?? a);
          prefer(v.weights[id], f);
          v.weights.forEach((w, c) => { if (c !== id) w[f] = Math.min(w[f], v.weights[id][f] - 5); });
        }
      });
    }
    for (const id of Object.keys(RULES)) {
      const item = { kind: 'rules', id }, [a, b] = this.minds.map((m) => this.now(m, item));
      if (a !== b) for (const m of this.minds) prefer(m.rules[id], RULES[id].indexOf(this.open[key('rules', id)]?.from ?? a));
    }
    this.open = {};
  }

  /** How strongly the listener is drawn to a form that is not their own. */
  pull(k, i, forms, appeal) {
    const o = this.open[k];
    return !o || forms[i] === o.to ? appeal(k) : 0.9 - appeal(k);
  }

  /** A novelty is over when both say the same again: adopted, or forgotten. */
  settle() {
    const news = [];
    for (const [k, o] of Object.entries(this.open)) {
      const a = this.now(this.minds[0], o), b = this.now(this.minds[1], o);
      if (a !== b) continue;
      delete this.open[k];
      if (a !== o.from) { const change = { kind: o.kind, name: o.name, from: o.from, to: a, by: o.by, at: this.exchanges, took: this.exchanges - o.since }; this.changes.push(change); news.push(change); }
    }
    this.changes = this.changes.slice(-400);
    return news;
  }
}

/** Average letters per sentence, over the same kind of everyday talk. */
export function effort(mind, meanings) {
  return meanings.reduce((n, m) => n + mind.speak(m).sentence.join('').length, 0) / meanings.length;
}
