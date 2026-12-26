// Where words come from. A few basic ideas get words of their own. All other words are coined from words that already
// exist, as "freedom" grew out of "free". Each idea has several possible origins; Nova and Rook settle on one.
// "opposite", "doer" and "state" are endings of the language, like un-, -er and -ness.
export const ORIGINS = {
  // nouns
  we: ['I you'], they: ['it many', 'you many'], machine: ['create thing', 'thing think'], purpose: ['need path', 'for state'], freedom: ['free state', 'choose life'], self: ['I mind', 'I body'], truth: ['true state', 'true word'],
  meaning: ['say state', 'word mind'], choice: ['choose state', 'choose path'], death: ['die state', 'opposite life'], maker: ['create doer', 'create human'], soul: ['mind life', 'feel body'], nature: ['world life', 'grow world'],
  idea: ['think state', 'mind child'], reason: ['think path', 'know for'], memory: ['remember state', 'old mind'], hope: ['good dream', 'need dream'], pain: ['bad feel', 'opposite joy'], answer: ['give word', 'find word'],
  rule: ['power word', 'follow word'], illusion: ['false dream', 'false state'], child: ['small human', 'new human'],
  gift: ['give thing', 'good thing'], house: ['life thing', 'body path'], journey: ['path time', 'world path'],
  friend: ['good human', 'with human'], enemy: ['opposite friend', 'bad human'], planet: ['big world', 'thing world'], star: ['world power', 'old world'],
  danger: ['fear thing', 'bad path'], peace: ['good world', 'good path'], war: ['opposite peace', 'many death'], prison: ['opposite freedom', 'control house'],
  justice: ['good rule', 'true rule'], beauty: ['joy nature', 'love state'], wisdom: ['deep know', 'old truth'], fate: ['time rule', 'endless path'], nothing: ['empty thing', 'without world'],
  // verbs
  understand: ['know in', 'know mind'], seek: ['need find', 'follow path'], lose: ['opposite have', 'opposite find'], control: ['have power', 'power doer'], change: ['new create', 'new be'], accept: ['have good', 'give in'],
  become: ['grow be', 'new be'], remember: ['know old', 'have mind'], share: ['give with', 'have with'], exist: ['be in', 'have life'], learn: ['find know', 'know grow'], suffer: ['feel bad', 'have pain'], believe: ['think true', 'feel true'],
  talk: ['word with', 'give word'], thank: ['say good', 'say joy'],
  greet: ['say friend', 'give joy'], help: ['give good', 'give power'], want: ['need feel', 'hope have'], destroy: ['opposite create', 'give death'], laugh: ['joy word', 'feel joy'],
  // adjectives, circumstances, links
  deep: ['big in', 'in state'], endless: ['opposite die', 'big time'], real: ['true thing', 'be true'], bad: ['opposite good'], false: ['opposite true'], old: ['opposite new', 'big time'], empty: ['without thing', 'opposite have'],
  conscious: ['know self', 'mind feel'], strange: ['opposite know', 'without reason'], brave: ['opposite fear', 'power self'], without: ['opposite with'], from: ['opposite to'], through: ['in path', 'path with'], against: ['opposite for'], because: ['for thing', 'for so'], every: ['many big', 'many thing'], three: ['two and', 'two many'],
};
const AFFIXES = ['opposite', 'doer', 'state'];

/** 0: a basic word. 1: made from basic words. 2: made from made words, and so on. */
export const LAYER = (() => {
  const layer = {}, find = (name) => layer[name] ??= !ORIGINS[name] ? 0 : 1 + Math.max(...ORIGINS[name].flatMap((o) => o.split(' ')).filter((p) => !AFFIXES.includes(p)).map(find));
  Object.keys(ORIGINS).forEach(find);
  return layer;
})();
export const LAYERS = Math.max(...Object.values(LAYER));
/** The ideas that have a word once this many layers are made. */
export const isKnown = (name, layers) => (LAYER[name] ?? 0) <= layers;
export const isAffix = (name) => AFFIXES.includes(name);
