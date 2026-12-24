// What a song's lyrics feel like and which pictures they carry, worked out on the device from the word lists in lexicon.js.
import { ENTRIES, PHRASES, FUNCTION_WORDS, CLOSE_WORDS, CROWD_WORDS, NEGATORS, FILLER } from './lexicon.js';

const IMAGES = ('water fire earth sky night light city road flower ice body heart machine time break dance '
  + 'gold dream home war faith space apart').split(' ');
const LANGS = ['en', 'ta', 'hi', 'es', 'pt'];
const ROMANISED = new Set(['ta', 'hi']);
const PREFIX_MIN = 4; // shorter romanised stems hit unrelated words by accident
const NATIVE_PREFIX_MIN = 3; // Tamil letters carry a whole syllable, so three code points are already a word
const REPEAT_DECAY = .55; // each further hearing of a group counts for less, so a chorus can't drown the verses

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isLatin = token => /^[\p{Script=Latin}']+$/u.test(token);
const isTamil = token => /\p{Script=Tamil}/u.test(token);
const isDevanagari = token => /\p{Script=Devanagari}/u.test(token);

// Lyrics say the same words again and again, so the pure word helpers remember their answers.
function remember(work) {
  const known = new Map();
  return word => {
    let answer = known.get(word);
    if (answer === undefined) {
      if (known.size > 20000) known.clear();
      known.set(word, answer = work(word));
    }
    return answer;
  };
}

// ---- spelling ----

function tidy(text) {
  return String(text).normalize('NFC').toLowerCase()
    .replace(/\p{Cf}/gu, '')
    .replace(/[’‘`´]/g, "'")
    .normalize('NFD').replace(/\u093c/g, '').replace(/\u0901/g, '\u0902').normalize('NFC'); // Hindi dots are often left out
}

const plain = word => (/^[a-z']*$/.test(word) ? word // most words have no accents to take off
  : word.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC'));

// Romanised Tamil and Hindi are spelled by ear: fold the usual variants into one.
const fold = remember(word => {
  const folded = word.replace(/zh/g, 'l').replace(/w/g, 'v').replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u')
    .replace(/th/g, 't').replace(/dh/g, 'd').replace(/(.)\1+/g, '$1');
  return folded.length > 2 ? folded.replace(/h$/, '') : folded;
});

// The forms a stem takes when endings are glued to it.
function tamilStems(form) {
  const stems = [form];
  if (form.endsWith('ம்')) stems.push(`${form.slice(0, -2)}த்த`);
  else if (form.endsWith('\u0bcd') || form.endsWith('\u0bc1')) stems.push(form.slice(0, -1));
  if (isLatin(form) && form.length >= 5) {
    if (form.endsWith('am')) stems.push(`${form.slice(0, -1)}th`);
    if (form.endsWith('u')) stems.push(form.slice(0, -1));
  }
  return stems;
}

// ---- tables, built once ----

const addOnce = (map, key, value) => { if (!map.has(key)) map.set(key, value); };
const toEntry = ([, feel, heat, near, images], id) => ({ id, feel, heat, near, images });
const list = text => tidy(text).split(/\s+/).filter(Boolean);

function buildTable(lang) {
  const exact = new Map(), folded = new Map();
  ENTRIES[lang].forEach((row, i) => {
    const entry = toEntry(row, `${lang}:${i}`);
    for (const form of list(row[0])) {
      const stems = lang === 'ta' ? tamilStems(form) : [form];
      for (const stem of stems) {
        const key = lang === 'es' || lang === 'pt' ? plain(stem) : stem;
        addOnce(exact, key, entry);
        if (ROMANISED.has(lang) && isLatin(key)) addOnce(folded, fold(key), entry);
      }
    }
  });
  return { exact, folded };
}

function wordSet(text, lang) {
  const words = list(text);
  if (lang === 'es' || lang === 'pt') return new Set(words.map(plain));
  return new Set(words);
}

function buildTables() {
  const tables = {};
  for (const lang of LANGS) {
    const functions = wordSet(FUNCTION_WORDS[lang], lang);
    const negators = wordSet(NEGATORS[lang], lang);
    tables[lang] = {
      ...buildTable(lang),
      functions,
      negators,
      foldedFunctions: new Set(ROMANISED.has(lang) ? [...functions].filter(isLatin).map(fold) : []),
      foldedNegators: new Set(ROMANISED.has(lang) ? [...negators].filter(isLatin).map(fold) : []),
    };
  }
  return tables;
}

const TABLES = buildTables();
const CLOSE = new Set([...list(CLOSE_WORDS)].flatMap(w => [w, plain(w)]));
const CROWD = new Set([...list(CROWD_WORDS)].flatMap(w => [w, plain(w)]));
const FILL = new Set(list(FILLER));
const PHRASE_LIST = PHRASES
  .flatMap((row, i) => row[0].split('|').map(text => ({ words: list(text), entry: toEntry(row, `phrase:${i}`) })))
  .sort((a, b) => b.words.length - a.words.length);
const PHRASE_STARTS = new Map();
for (const phrase of PHRASE_LIST) {
  if (!PHRASE_STARTS.has(phrase.words[0])) PHRASE_STARTS.set(phrase.words[0], []);
  PHRASE_STARTS.get(phrase.words[0]).push(phrase);
}

// ---- looking a word up ----

// English endings: the listed form first, then what is left after taking an ending off.
function englishRoots(word) {
  const roots = [word];
  const add = (suffix, ...tails) => {
    if (!word.endsWith(suffix) || word.length - suffix.length < 3) return;
    const stem = word.slice(0, -suffix.length);
    for (const tail of tails) roots.push(stem + tail);
    if (/([^aeiou])\1$/.test(stem)) roots.push(stem.slice(0, -1));
  };
  add("'s", '');
  add('ies', 'y');
  add('ied', 'y');
  add('es', '', 'e');
  add('s', '');
  add('ed', '', 'e');
  add('ing', '', 'e');
  add('ly', '');
  add('ness', '');
  return roots;
}

const lookEnglish = remember(word => {
  for (const root of englishRoots(word)) {
    const hit = TABLES.en.exact.get(root);
    if (hit) return hit;
  }
  return null;
});

function lookTamil(word, withPrefix) {
  const { exact, folded } = TABLES.ta;
  const latin = isLatin(word);
  const direct = exact.get(word) || (latin ? folded.get(fold(word)) : null);
  // romanised Tamil words don't end in these letters, so such a word is not a stem with an ending
  if (direct || !withPrefix || /[bcdfgjkpqtvxz]$/.test(word)) return direct || null;
  const min = latin ? PREFIX_MIN : NATIVE_PREFIX_MIN;
  // the spelling as written goes first: folding makes some different words look alike
  for (const [map, text] of latin ? [[exact, word], [folded, fold(word)]] : [[exact, word]]) {
    for (let n = text.length - 1; n >= min; n--) {
      const hit = map.get(text.slice(0, n));
      if (hit) return hit;
    }
  }
  return null;
}

function lookUp(lang, word, withPrefix) {
  if (lang === 'en') return lookEnglish(word);
  if (lang === 'ta') return lookTamil(word, withPrefix);
  const table = TABLES[lang];
  if (lang === 'hi') return table.exact.get(word) || (isLatin(word) ? table.folded.get(fold(word)) : null) || null;
  const bare = plain(word);
  return table.exact.get(bare) || table.exact.get(bare.replace(/s$/, '')) || table.exact.get(bare.replace(/es$/, '')) || null;
}

const englishKnows = word => TABLES.en.functions.has(word) || TABLES.en.negators.has(word) || Boolean(lookEnglish(word));

function isFunction(lang, word) {
  const table = TABLES[lang];
  if (lang === 'es' || lang === 'pt') return table.functions.has(plain(word));
  if (table.functions.has(word)) return true;
  // folding turns some English words into Tamil or Hindi ones, so English words are only taken as written
  return ROMANISED.has(lang) && isLatin(word) && !englishKnows(word) && table.foldedFunctions.has(fold(word));
}

function isNegator(lang, word) {
  const table = TABLES[lang];
  if (lang === 'en') return table.negators.has(word) || word.endsWith("n't");
  if (lang === 'es' || lang === 'pt') return table.negators.has(plain(word));
  if (table.negators.has(word)) return true;
  return ROMANISED.has(lang) && isLatin(word) && !englishKnows(word) && table.foldedNegators.has(fold(word));
}

// ---- reading lines ----

// Clauses keep a "not" from reaching past a comma.
function splitLine(text) {
  return tidy(text).replace(/\[[^\]]*\]/g, ' ')
    .split(/[,.;:!?¡¿()"“”—–|।/-]+|\bbut\b|\bpero\b/u)
    .map(clause => (clause.match(/[\p{L}\p{M}']+/gu) || [])
      .map(w => w.replace(/^'+/, '').replace(/in'$/, 'ing').replace(/'+$/, ''))
      .filter(Boolean))
    .filter(clause => clause.length);
}

const isFiller = token => FILL.has(token) || /^(?:o+h*|a+h+|(?:la)+|(?:na)+|ye+a+h*|h*m+|u+h+|w+o+a*h*)$/.test(token);

// Which languages a line's Latin words point to. Function words decide; known content words only help.
const clues = remember(token => {
  const functions = LANGS.filter(l => isFunction(l, token) || isNegator(l, token));
  return { functions, content: functions.length ? [] : LANGS.filter(l => lookUp(l, token, false)) };
});

function scoreLine(tokens) {
  const score = Object.fromEntries(LANGS.map(l => [l, 0]));
  for (const token of tokens) {
    if (!isLatin(token) || isFiller(token)) continue;
    const { functions, content } = clues(token);
    for (const l of functions) score[l] += 1 / functions.length;
    for (const l of content) score[l] += .5 / content.length;
    if (/ñ/.test(token)) score.es += 1;
    if (/[ãõç]/.test(token)) score.pt += 1;
  }
  return score;
}

function best(score, fallback) {
  let top = null;
  for (const l of LANGS) {
    if (score[l] <= 0) continue;
    if (!top || score[l] > score[top] + 1e-9 || (Math.abs(score[l] - score[top]) <= 1e-9 && fallback[l] > fallback[top])) top = l;
  }
  return top;
}

// Find the group a word belongs to, and in which language: the line's own first, then English, then exact matches elsewhere.
function findWord(token, lineLang) {
  if (isTamil(token)) return { lang: 'ta', entry: lookUp('ta', token, true) };
  if (isDevanagari(token)) return { lang: 'hi', entry: lookUp('hi', token, false) };
  if (!isLatin(token)) return { lang: null, entry: null };
  // in a Tamil line an English word must not be mistaken for a Tamil stem with an ending on it, so prefixes are tried last
  const own = lineLang && lookUp(lineLang, token, false);
  if (own) return { lang: lineLang, entry: own };
  if (LANGS.some(l => isFunction(l, token))) return { lang: lineLang, entry: null };
  const english = lookEnglish(token);
  if (english) return { lang: 'en', entry: english };
  const stemmed = lineLang === 'ta' && lookTamil(token, true);
  if (stemmed) return { lang: 'ta', entry: stemmed };
  if (token.length >= PREFIX_MIN) {
    for (const lang of LANGS.slice(1)) {
      if (lang !== lineLang && borrowed(lang, token)) return { lang, entry: lookUp(lang, token, false) };
    }
  }
  return { lang: null, entry: null };
}

// A word from a language the line isn't in: short words are only trusted when spelled exactly as listed.
function borrowed(lang, token) {
  if (!lookUp(lang, token, false)) return false;
  return !ROMANISED.has(lang) || TABLES[lang].exact.has(token) || fold(token).length > PREFIX_MIN;
}

function matchPhrase(clause, at) {
  return (PHRASE_STARTS.get(clause[at]) || []).find(p => p.words.every((w, k) => clause[at + k] === w));
}

// Turn a clause into hits: one per known word or phrase, plus where the negators stand.
function readClause(clause, lineLang, tally) {
  const items = [];
  for (let i = 0; i < clause.length; i++) {
    const token = clause[i];
    const phrase = matchPhrase(clause, i);
    if (phrase) {
      items.push({ entry: phrase.entry, lang: 'en' });
      tally.content += 1;
      tally.langs.en += phrase.words.length;
      i += phrase.words.length - 1;
      continue;
    }
    const own = isTamil(token) ? 'ta' : isDevanagari(token) ? 'hi' : lineLang;
    if (CLOSE.has(token)) tally.close += 1;
    if (CROWD.has(token)) tally.crowd += 1;
    if (own && isNegator(own, token)) {
      items.push({ negator: own });
      tally.langs[own] += 1;
      tally.small.add(token);
    } else if (own && isFunction(own, token)) {
      items.push({});
      tally.langs[own] += 1;
      tally.small.add(token);
    } else if (!isFiller(token)) {
      const { lang, entry } = findWord(token, lineLang);
      items.push({ entry, lang });
      if (entry) tally.langs[lang] += 1;
      // small words of another language inside the line are not unknown content
      if (entry || !LANGS.some(l => isFunction(l, token))) tally.content += 1;
    }
  }
  return items;
}

// English, Spanish and Portuguese negate what follows; Tamil negates what came before; Hindi does either.
function markNegated(items) {
  items.forEach((item, at) => {
    if (!item.negator) return;
    const look = step => {
      for (let i = at + step, seen = 0; i >= 0 && i < items.length && seen < 3; i += step, seen++) {
        if (items[i].entry) return items[i];
      }
      return null;
    };
    const lang = item.negator;
    const target = lang === 'ta' ? look(-1) || look(1) : lang === 'hi' ? look(-1) || look(1) : look(1);
    if (target) target.negated = true;
  });
}

// ---- putting it together ----

function newSums() {
  const totals = { feel: 0, feelWeight: 0, heat: 0, heatWeight: 0, near: 0, nearWeight: 0 };
  return { ...totals, images: {}, heard: new Map(), known: new Set() };
}

function addHit(sums, item, boost) {
  const { entry, negated } = item;
  const key = `${entry.id}${negated ? '!' : ''}`;
  const times = sums.heard.get(key) || 0;
  sums.heard.set(key, times + 1);
  sums.known.add(entry.id);
  const weight = boost * REPEAT_DECAY ** times;
  const turn = { feel: negated ? -.6 : 1, heat: negated ? .3 : 1, near: 1, images: negated ? .35 : 1 };
  for (const name of ['feel', 'heat', 'near']) {
    if (!entry[name]) continue;
    sums[name] += weight * entry[name] * turn[name];
    sums[`${name}Weight`] += weight;
  }
  for (const [image, much] of Object.entries(entry.images)) {
    sums.images[image] = (sums.images[image] || 0) + weight * much * turn.images;
  }
}

// A weighted mean, pulled towards neutral while there is little to go on.
const mean = (total, weight) => clamp(1.25 * total / (weight + .6), -1, 1);

function scriptOf(text) {
  const counts = {
    latin: (text.match(/\p{Script=Latin}/gu) || []).length,
    tamil: (text.match(/\p{Script=Tamil}/gu) || []).length,
    devanagari: (text.match(/\p{Script=Devanagari}/gu) || []).length,
  };
  const total = counts.latin + counts.tamil + counts.devanagari;
  if (!total) return null;
  const used = Object.keys(counts).filter(k => counts[k] / total > .1);
  return used.length === 1 ? used[0] : 'mixed';
}

function languageOf(langs) {
  const total = LANGS.reduce((sum, l) => sum + langs[l], 0);
  if (!total) return null;
  const top = LANGS.reduce((a, b) => (langs[b] > langs[a] ? b : a));
  return langs[top] / total >= .8 ? top : 'mixed';
}

// Share of word pairs already heard: a chorus or a chant scores high, running verses near 0.
function repeatsOf(lines) {
  const seen = new Set();
  let pairs = 0, again = 0;
  for (const tokens of lines) {
    for (let i = 0; i < tokens.length; i++) {
      const pair = `${tokens[i]} ${tokens[i + 1] ?? ''}`;
      pairs++;
      if (seen.has(pair)) again++;
      seen.add(pair);
    }
  }
  return pairs ? again / pairs : 0;
}

function wordsPerSecond(lines, count, duration) {
  if (duration > 0) return count / duration;
  const times = lines.map(l => l.t).filter(Number.isFinite);
  if (times.length < 2) return 0;
  const span = Math.max(...times) - Math.min(...times);
  return span > 0 ? count / (span + span / (times.length - 1)) : 0;
}

export function readWords({ title = '', lines = [], duration = 0 } = {}) {
  const texts = [String(title || ''), ...lines.map(l => String(l?.w ?? ''))];
  const split = texts.map(splitLine);
  const flat = split.map(clauses => clauses.flat());
  const scores = flat.map(scoreLine);
  const songScore = Object.fromEntries(LANGS.map(l => [l, scores.reduce((sum, s) => sum + s[l], 0)]));
  const songLang = best(songScore, songScore);

  const sums = newSums();
  const tally = { content: 0, small: new Set(), close: 0, crowd: 0, langs: Object.fromEntries(LANGS.map(l => [l, 0])) };
  split.forEach((clauses, at) => {
    if (flat[at].every(isFiller)) return;
    const lineLang = best(scores[at], songScore) || songLang;
    const boost = at === 0 ? 1.5 : 1; // the title says what the song is about
    for (const clause of clauses) {
      const items = readClause(clause, lineLang, tally);
      markNegated(items);
      for (const item of items) if (item.entry) addHit(sums, item, boost);
    }
  });

  const found = [...sums.heard.values()].reduce((a, b) => a + b, 0);
  const trust = found ? clamp(sums.known.size / 8, 0, 1) * clamp(found / Math.max(1, tally.content) / .25, 0, 1) : 0;
  // without a known word, a stray "you" must not move anything
  const spoken = found ? Math.min(2, (tally.close + tally.crowd) * .25) : 0;
  const lean = tally.close + tally.crowd ? (tally.close - tally.crowd) / (tally.close + tally.crowd) : 0;
  const near = mean(sums.near + lean * spoken * .6, sums.nearWeight + spoken);
  const images = Object.fromEntries(IMAGES.map(name => [name, 1 - Math.exp(-(sums.images[name] || 0) / 1.5)]));
  const sung = flat.slice(1);

  return {
    trust,
    // small words alone can name the language, but one stray one among names can't
    language: found || tally.small.size >= 3 ? languageOf(tally.langs) : null,
    script: scriptOf(texts.join(' ')),
    feel: mean(sums.feel, sums.feelWeight),
    heat: mean(sums.heat, sums.heatWeight),
    near: .5 + .5 * near,
    images,
    perSecond: wordsPerSecond(lines, sung.reduce((n, t) => n + t.length, 0), duration),
    repeats: repeatsOf(sung),
    lines: lines.filter(l => l?.w && Number.isFinite(l.t)).map(l => ({ t: l.t, w: l.w })), // for asking single parts of the song
  };
}
