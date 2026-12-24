// The pass rules of the exam, as pure functions over plain data: no audio, no files.
// A song here is { file, title, artist, use, traits: { name: 0..1 } }.

export const LIMITS = { apart: 0.15, spread: 0.35, high: 0.85, low: 0.15, share: 0.6 };
// Values such as 0.5 - 0.35 land a hair under 0.15; a hair must not fail a song.
const HAIR = 1e-9;

const isNumber = v => typeof v === 'number' && Number.isFinite(v);

/** Every trait name, in the order first seen. */
export function traitNames(songs) {
  const names = new Set();
  for (const s of songs) for (const n of Object.keys(s.traits || {})) names.add(n);
  return [...names];
}

/** Root mean square difference over the traits both songs have; null if they share none. */
export function distance(a, b) {
  let sum = 0, count = 0;
  for (const n of Object.keys(a || {})) {
    if (!isNumber(a[n]) || !isNumber(b?.[n])) continue;
    sum += (a[n] - b[n]) ** 2;
    count++;
  }
  return count ? Math.sqrt(sum / count) : null;
}

/** All pairs of songs by index, closest first. */
export function pairs(songs) {
  const out = [];
  for (let i = 0; i < songs.length; i++) for (let j = i + 1; j < songs.length; j++) {
    const d = distance(songs[i].traits, songs[j].traits);
    if (d !== null) out.push({ a: i, b: j, d });
  }
  return out.sort((x, y) => x.d - y.d);
}

/** Range of each trait over the songs, and how many songs sit at either end. */
export function traitStats(songs) {
  return traitNames(songs).map(name => {
    const values = songs.map(s => s.traits?.[name]).filter(isNumber), n = values.length;
    const min = n ? Math.min(...values) : null, max = n ? Math.max(...values) : null;
    const share = test => n ? values.filter(test).length / n : 0;
    return {
      name, count: n, min, max, spread: n ? max - min : 0,
      high: share(v => v > LIMITS.high), low: share(v => v < LIMITS.low)
    };
  });
}

/** Values that would quietly spoil the other rules: missing, not a number, or outside 0..1. */
export function badValues(songs) {
  const names = traitNames(songs), bad = [];
  songs.forEach((s, song) => {
    for (const name of names) {
      const v = s.traits?.[name];
      if (!isNumber(v) || v < -HAIR || v > 1 + HAIR) bad.push({ song, name, value: v });
    }
  });
  return bad;
}

const rule = (id, name, judged, failures, why) => ({
  id, name, status: judged ? (failures.length ? 'FAIL' : 'PASS') : 'n/a', failures: judged ? failures : [], note: judged ? '' : why
});

/** The three rules of the plan, plus one that stops broken numbers from passing. `label` names a song by index. */
export function judge(songs, label = i => songs[i].file) {
  const stats = traitStats(songs), all = pairs(songs), enough = songs.length >= 2 && stats.length > 0;
  const why = stats.length ? 'needs at least two songs' : 'no traits to judge';
  const bad = badValues(songs);
  const close = all.filter(p => p.d < LIMITS.apart - HAIR);
  const flat = stats.filter(t => t.spread < LIMITS.spread - HAIR);
  const stuck = stats.flatMap(t => [
    ...(t.high > LIMITS.share + HAIR ? [`${t.name}: above ${LIMITS.high} in ${Math.round(t.high * 100)}% of songs`] : []),
    ...(t.low > LIMITS.share + HAIR ? [`${t.name}: under ${LIMITS.low} in ${Math.round(t.low * 100)}% of songs`] : [])
  ]);
  const apart = rule('apart', `every pair at least ${LIMITS.apart} apart`, enough,
    close.map(p => `${label(p.a)}  <>  ${label(p.b)}: ${p.d.toFixed(3)}`), why);
  // Songs without a single shared trait have no distance; that is not the same as being apart.
  if (enough && all.length < songs.length * (songs.length - 1) / 2) {
    apart.status = 'FAIL';
    apart.failures.push('some pairs share no trait and cannot be compared');
  }
  return [
    rule('values', 'every trait is a number from 0 to 1 for every song', stats.length > 0,
      bad.map(b => `${label(b.song)}: ${b.name} = ${b.value === undefined ? 'missing' : String(b.value)}`), 'no traits to judge'),
    apart,
    rule('spread', `every trait has a spread of at least ${LIMITS.spread}`, enough,
      flat.map(t => `${t.name}: flat, spread ${t.spread.toFixed(2)}`), why),
    rule('stuck', `no trait above ${LIMITS.high} or under ${LIMITS.low} for more than ${LIMITS.share * 100}% of songs`, enough, stuck, why)
  ];
}

// ---------------------------------------------------------------- nothing is written for one song

// Words of five letters and more that turn up in any program or any list of everyday English. A title made of them says nothing
// about whether the code was written for that song. Short on purpose: a warning too many costs one look.
const ORDINARY = new Set(`
about above after again against alone along among angel another anything around array attack await away beach beautiful
because before begin behind being believe below better between beyond black blind blood board bones brain break breath
bright bring broken brother build burning cannot carry catch cause chain chance change check child children circle city
class clean clear close cloud color colour come coming const could count country cover crazy cross crowd crying curve
dance dancing danger darkness death deep desert devil didnt dream dreams drink drive drown drums during early earth
empty enough entry error evening every everybody everyone everything export face faith falling false family father feel
feeling feels field fight final finally find fire first flame floor flower follow forever forget found freedom friend
friends from front function future garden getting ghost girls given glass going gonna good gotta great green ground
grown happy hard hate have heart hearts heaven heavy hello help here hide high hold holding home honey hope house
hundred hurt import inside instead just keep killing kind kings knife know knows land last later laugh leave left letter
level life light lights like listen little live living lonely long look looking lose losing lost love lover loving lucky
magic make making match maybe mean measure memory middle might mind mine miracle mirror miss missing moment money month
moon more morning mother mountain move moving much music must myself name need never night nights nobody noise north
nothing number object ocean often only other ourselves outside over paper paradise party pass past peace people perfect
piano picture piece place planet play please point poison power pretty promise proud pulse queen question quiet radio
rain raise reach ready real really reason record remember return right river road rock room rose round running sad safe
same save scared scream season second secret see seem sense shadow shake shall shame shape sharp shine ship shoot short
should shout show side sign silence silver simple since sing singing sister skin sleep slow small smile smoke snow some
somebody someone something sometimes song songs soon sorry sorrow soul sound south space speak speed spend spirit spring
stand star stars start state stay steady still stone stop storm story strange street strength string strong sugar summer
sunday sunset sunshine super sure sweet table take taking talk tears tell tender thank that their them then there these
they thing things think this those though thought three through throw thunder tight time times tired today together
tomorrow tonight touch toward town track tragedy train trouble true trust truth turn twenty under until upon value very
voice wait waiting wake walk walking wall want wanted wanting watch water wave weather week weight welcome well were west
what wheel when where which while white whole wild will wind window winter wish with without woman women wonder wonderful
wont word words work world worry worth would write wrong year years yellow yesterday young your yourself
`.trim().split(/\s+/));

const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().normalize('NFC');
const tokens = s => s.match(/[\p{L}\p{M}\p{N}]+/gu) || [];
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The token may not continue on either side, so that a short name is not found inside a longer word.
const wholeWords = list => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${list.map(escapeRe).join("[\\s_.'’\\-]+")}(?![\\p{L}\\p{M}\\p{N}])`, 'u');

/** A title or artist field as the names a person would type: with and without bracketed extras, and each artist apart. */
function namesIn(song) {
  const out = [];
  const add = (kind, text) => { if (text && tokens(text).length) out.push({ kind, text: text.trim() }); };
  const title = fold(song.title), artist = fold(song.artist);
  add('title', title);
  add('title', title.replace(/[([].*?[)\]]/g, ' ').replace(/\s[-–—]\s.*$/, ''));
  for (const m of title.matchAll(/\b(?:feat|ft)\b\.?\s+([^)\]]+)/g)) add('artist', m[1]);
  add('artist', artist);
  for (const part of artist.split(/\s*(?:[,;&/]|\bfeat\b\.?|\bft\b\.?|\sx\s)\s*/)) add('artist', part);
  return out;
}

/** What to search for: whole names of two or more words fail, single words only warn. */
export function needles(songs) {
  const out = new Map();
  const add = (words, level, what, file) => {
    const key = words.join(' ');
    if (!out.has(key) || (level === 'FAIL' && out.get(key).level !== 'FAIL')) out.set(key, { re: wholeWords(words), level, what, file });
  };
  for (const s of songs) {
    for (const { kind, text } of namesIn(s)) {
      const units = text.split(/[\s_\-–—]+/).filter(u => tokens(u).length), words = tokens(text);
      if (units.length >= 2) add(words, 'FAIL', `${kind} "${text}"`, s.file);
      else if (text.length >= 3) add(words, 'WARNING', `one-word ${kind} "${text}"`, s.file);
      for (const w of words) if ([...w].length >= 5 && !ORDINARY.has(w)) add([w], 'WARNING', `word "${w}" from the ${kind}`, s.file);
    }
  }
  return [...out.values()];
}

/** sources = [{ name, text }]. The rule that nothing in the engine was written for one of the songs. */
export function namedInSource(songs, sources) {
  const folded = sources.map(s => ({ name: s.name, text: fold(s.text) }));
  const found = { FAIL: [], WARNING: [] };
  for (const n of needles(songs)) for (const src of folded) {
    const m = n.re.exec(src.text);
    if (m) found[n.level].push(`${src.name}:${src.text.slice(0, m.index).split('\n').length}: ${n.what} (song ${n.file})`);
  }
  const status = !sources.length ? 'n/a' : found.FAIL.length ? 'FAIL' : found.WARNING.length ? 'WARNING' : 'PASS';
  return {
    id: 'names', name: 'nothing is written for one song (no title or artist in the engine)', status,
    failures: [...found.FAIL, ...found.WARNING.map(w => `look at: ${w}`)], note: sources.length ? '' : 'no engine source found'
  };
}

// ---------------------------------------------------------------- expectations

/** Which songs an expectation is about: 'tune', 'check', or 'mixed' when it compares across the two. */
const groupOf = (a, b) => a.use === b.use ? a.use : 'mixed';

/**
 * expect = [{ trait, more, less, by }]: song `more` must exceed song `less` in `trait` by at least `by`.
 * `songs` are the ones in this run; `known` lists every file of the folder, so that a pair left out by --only
 * is skipped while a misspelt file fails.
 */
export function checkExpectations(expect, songs, known = songs.map(s => s.file)) {
  const byFile = new Map(songs.map(s => [s.file, s])), names = traitNames(songs);
  return (expect || []).map(e => {
    const out = { trait: e?.trait, more: e?.more, less: e?.less, by: e?.by ?? 0, group: null, got: null };
    const fail = note => ({ ...out, status: 'FAIL', note });
    if (!e || typeof e.trait !== 'string' || !isNumber(out.by)) return fail('badly formed entry');
    for (const f of [e.more, e.less]) if (!known.includes(f)) return fail(`no song with file ${String(f)}`);
    const a = byFile.get(e.more), b = byFile.get(e.less);
    if (!a || !b) return { ...out, status: 'skipped', note: 'song not in this run' };
    out.group = groupOf(a, b);
    if (!names.length) return { ...out, status: 'skipped', note: 'no traits to judge' };
    if (!names.includes(e.trait)) return fail(`no trait called ${e.trait}`);
    const x = a.traits?.[e.trait], y = b.traits?.[e.trait];
    if (!isNumber(x) || !isNumber(y)) return fail('trait missing for one of the two songs');
    out.got = x - y;
    return { ...out, status: out.got >= out.by - HAIR ? 'PASS' : 'FAIL', note: '' };
  });
}

/** Counts per group, so that the songs tuned on and the songs held back are read apart. */
export function expectationSummary(results) {
  const out = {};
  for (const r of results) {
    if (r.status === 'skipped') continue;
    const g = out[r.group || 'broken'] ||= { passed: 0, total: 0 };
    g.total++;
    if (r.status === 'PASS') g.passed++;
  }
  return out;
}

export const failed = (rules, expectations = []) => rules.some(r => r.status === 'FAIL') || expectations.some(e => e.status === 'FAIL');
