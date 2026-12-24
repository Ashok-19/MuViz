// Gathers the reference shelf: freely licensed songs of many kinds from archive.org.
// Usage: node tools/reference/collect.mjs <folder> [--seconds 90] [--skip skip.json] [--list]
// Safe to stop and run again: it carries on where it left off. Audio must stay outside the repo.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const run = promisify(execFile);
const AGENT = 'reference-shelf-builder/1.0';
const PER_KIND = 10, PER_ARTIST = 2;
const FILE_CAP = 12e6, TOTAL_CAP = 800e6, FREE_MARGIN = 1e9;
const MIN_SECONDS = 120, MAX_SECONDS = 420;
const PAUSE = 800;

// Curated sources only. Open uploads often carry a free licence on music the uploader does not own.
const LABELS = 'collection:netlabels';
const SUNG = 'subject:(vocal OR vocals OR voice OR singer OR songs)';

// need: at least one must appear in the item's subjects or title. avoid: none may.
const KINDS = [
  { kind: 'pop', need: /pop/, avoid: /instrumental|ambient|noise|experimental|drone/,
    queries: [`${LABELS} AND subject:(pop) AND ${SUNG}`, `${LABELS} AND subject:(indiepop OR "indie pop" OR "pop rock" OR synthpop)`] },
  { kind: 'hiphop', need: /hip.?hop|\brap\b/, avoid: /instrumental|trip.?hop|beats|ambient|experimental/,
    queries: [`${LABELS} AND subject:(rap OR "hip hop" OR hiphop) AND subject:(rap OR mc OR vocals)`,
      `${LABELS} AND subject:("hip hop" OR hiphop OR rap)`] },
  { kind: 'rock', need: /rock|punk|grunge/, avoid: /ambient|electro|techno|drone|metal|noise|experimental|post.?rock|disco|vaporwave|synth/,
    queries: [`${LABELS} AND subject:(rock OR "indie rock" OR punk OR "garage rock")`] },
  { kind: 'metal', need: /metal|hardcore|grindcore/, avoid: /ambient|drone|noise|acoustic|electronica|chiptune|christmas|porn/,
    queries: [`${LABELS} AND subject:("heavy metal" OR "power metal" OR "doom metal" OR "thrash metal" OR "stoner metal")`,
      `${LABELS} AND subject:(metal OR "death metal" OR metalcore)`] },
  { kind: 'dance', need: /techno|house|trance|drum.?(and|&|n).?bass|electro|dance|edm/,
    avoid: /ambient|experimental|noise|downtempo|chill|dub techno|idm/,
    queries: [`${LABELS} AND subject:(techno OR house OR trance OR "drum and bass" OR electro) AND subject:(dance OR club)`,
      `${LABELS} AND subject:(house OR trance OR "tech house" OR "drum and bass")`] },
  { kind: 'ambient', need: /ambient|drone/, avoid: /techno|house|rock|hip.?hop|noise|dance|jazz/,
    queries: [`${LABELS} AND subject:(ambient)`] },
  { kind: 'folk', need: /folk|acoustic/, avoid: /instrumental|electronic|ambient|experimental|noise|drone|metal/,
    queries: [`${LABELS} AND subject:(folk OR acoustic) AND ${SUNG}`, `${LABELS} AND subject:(folk OR "acoustic folk" OR antifolk)`] },
  { kind: 'classical', need: /classical|symphon|sonata|concerto|quartet|chopin|bach|mozart|beethoven|musopen/,
    avoid: /electronic|ambient|jazz|rock|noise|experimental|hip.?hop|dance|industrial|metal|remix|computer|avant|percussion|improvis|abstract|post.?folk/, old: true,
    queries: ['collection:(musopen OR musopen-chopin) OR identifier:(musopen*)',
      `${LABELS} AND subject:("classical music" OR baroque OR "string quartet" OR symphony OR "classical piano")`,
      `${LABELS} AND subject:(classical)`] },
  { kind: 'jazz_soul', need: /jazz|soul|funk|swing|blues/, avoid: /hip.?hop|trip.?hop|beats|noise|ambient|free jazz|avant|experimental|electro|drum|post.?rock|children|plunder|sample|sound sculpture|anti.?rock/,
    queries: [`${LABELS} AND subject:(jazz OR soul OR funk)`, `${LABELS} AND subject:(soul OR blues OR "rhythm and blues")`] },
  { kind: 'songwriter', need: /song.?writer|ballad|acoustic/, avoid: /instrumental|electro|experimental|noise|metal|drone|dance|idm|glitch|trip.?hop/,
    queries: [`${LABELS} AND subject:("singer-songwriter" OR "singer songwriter" OR songwriter OR ballad)`] },
  // Indian art music from a research collection with stated licences, then other non-Western music with voice.
  { kind: 'world_voice', need: /carnatic|hindustani|saraga|african|arab|oriental|india|ethno|world|latin|reggae|flamenco/,
    avoid: /instrumental|experimental|collage|trance|noise|drone|industrial/, old: true, mixed: true,
    queries: ['subject:(saraga) AND subject:(carnatic)', 'subject:(saraga) AND subject:(hindustani)',
      `${LABELS} AND subject:(african OR arabic OR indian OR oriental OR afrobeat OR flamenco) AND ${SUNG}`,
      `${LABELS} AND subject:(world OR ethno OR latin) AND ${SUNG}`, 'subject:(saraga)'] },
];

const NOT_MUSIC = /podcast|thekas|demonstration|spoken|speech|interview|audio.?book|lecture|sermon|discourse|radio.?show|\bmix(es|tape)?\b|dj.?set|live.?set|field.?record|sound.?effect|sample.?pack|poetry|lesson/;
const BAD_FILE = /intro|outro|interlude|skit|remix|rmx|interview|medley|continuous|full.?album|_sample/i;

const args = process.argv.slice(2);
const folder = args[0];
if (!folder || folder.startsWith('--')) {
  console.error('usage: node collect.mjs <folder> [--seconds 90] [--skip skip.json] [--list]');
  process.exit(2);
}
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const deadline = Date.now() + Number(option('--seconds', 90)) * 1000;
const skip = new Set(option('--skip') ? JSON.parse(readFileSync(option('--skip'), 'utf8')) : []);

mkdirSync(folder, { recursive: true });
const statePath = join(folder, 'state.json');
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { tracks: [], tried: [], searches: {} };

function save() {
  writeFileSync(statePath + '.tmp', JSON.stringify(state));
  renameSync(statePath + '.tmp', statePath);
  const shelf = state.tracks.map(({ file, kind, identifier, licence }) => ({ file, kind, identifier, licence }));
  writeFileSync(join(folder, 'shelf.json'), JSON.stringify(shelf, null, 1));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// curl rather than fetch so the system proxy is honoured. Arguments are an array: remote text never meets a shell.
async function curl(url, extra = []) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(PAUSE * (attempt + 1));
    try {
      const { stdout } = await run('curl', ['-sS', '-L', '--proto', '=https', '--proto-redir', '=https', '-A', AGENT,
        '-w', '\n%{http_code}', ...extra, url], { maxBuffer: 30e6 });
      const cut = stdout.lastIndexOf('\n'), code = Number(stdout.slice(cut + 1));
      if (code === 200) return stdout.slice(0, cut);
      if (code === 429) {
        console.error('archive.org is limiting requests. Stopping.');
        save();
        process.exit(4);
      }
      if (code === 401 || code === 403 || code === 404) return null;
    } catch (error) {
      if (error.code === 63) return null; // larger than --max-filesize
    }
  }
  return null;
}

async function json(url) {
  const body = await curl(url, ['--max-time', '40']);
  try { return JSON.parse(body); } catch { return null; }
}

const flat = (value) => [value].flat().filter(Boolean).join(' ; ');
const licenceOk = (url) => /^https?:\/\/creativecommons\.org\/(licenses|publicdomain)\//.test(String(url || ''));
const artistKey = (name) => String(name || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const yearOf = (doc) => Number(String(doc.year || doc.date || '').slice(0, 4)) || null;

async function search(query) {
  if (!state.searches[query]) {
    const fields = ['identifier', 'title', 'creator', 'year', 'date', 'licenseurl', 'subject'].map((f) => `&fl%5B%5D=${f}`).join('');
    const full = `mediatype:audio AND licenseurl:*creativecommons* AND (${query})`;
    const found = await json(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(full)}${fields}` +
      '&sort%5B%5D=downloads+desc&rows=150&output=json');
    if (!found?.response) {
      console.error('a search failed; run again later');
      return [];
    }
    state.searches[query] = found.response.docs;
    save();
  }
  return state.searches[query];
}

/** Judge an item from what its metadata says, before asking for its files. */
function suits(rule, doc) {
  const words = `${flat(doc.subject)} ; ${flat(doc.title)}`.toLowerCase();
  const year = yearOf(doc);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(String(doc.identifier))) return false;
  if (!licenceOk(doc.licenseurl) || NOT_MUSIC.test(words) || !rule.need.test(words)) return false;
  // Saraga items are tagged by tradition only, so the avoid list is applied to the rest.
  if (rule.avoid.test(words) && !(rule.mixed && /saraga/.test(words))) return false;
  return Boolean(rule.old || !year || year >= 2005);
}

function seconds(length) {
  const parts = String(length || '').split(':').map(Number);
  return parts.every(Number.isFinite) ? parts.reduce((total, n) => total * 60 + n, 0) : 0;
}

/** One MP3 of a fitting length and size. Starts at the second track: the first is often an opener. */
function pickFile(files, most) {
  const good = files
    .filter((f) => typeof f.name === 'string' && /\.mp3$/i.test(f.name) && !BAD_FILE.test(f.name))
    .filter((f) => Number(f.size) > 0 && Number(f.size) <= most && f.private !== 'true')
    .filter((f) => seconds(f.length) >= MIN_SECONDS && seconds(f.length) <= MAX_SECONDS)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  return good[1] || good[0] || null;
}

async function meanVolume(path) {
  const { stderr } = await run('ffmpeg', ['-nostdin', '-hide_banner', '-i', path, '-vn', '-af', 'volumedetect', '-f', 'null', '-'],
    { maxBuffer: 10e6 });
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(stderr)?.[1] ?? -99);
}

async function duration(path) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]);
  return Number(stdout) || 0;
}

function freeName(kind) {
  for (let n = 1; ; n++) {
    const file = `${kind}-${String(n).padStart(2, '0')}.mp3`;
    if (!state.tracks.some((t) => t.file === file)) return file;
  }
}

async function take(rule, doc) {
  const meta = await json(`https://archive.org/metadata/${doc.identifier}`);
  if (!meta?.files || !licenceOk(meta.metadata?.licenseurl)) return;
  const most = allowance();
  const chosen = pickFile(meta.files, most);
  if (!chosen) return;
  const artist = artistKey(chosen.artist || chosen.creator || flat(meta.metadata.creator));
  const known = artist && !/^(various|variousartists|unknown|va)$/.test(artist);
  if (known && state.tracks.filter((t) => t.artist === artist).length >= PER_ARTIST) return;

  const file = freeName(rule.kind), path = join(folder, file), part = path + '.part';
  const url = `https://archive.org/download/${doc.identifier}/${chosen.name.split('/').map(encodeURIComponent).join('/')}`;
  const got = await curl(url, ['--max-time', '60', '--max-filesize', String(FILE_CAP), '-o', part]);
  try {
    if (got === null || statSync(part).size > FILE_CAP) throw new Error('not fetched');
    const length = await duration(part), volume = await meanVolume(part);
    if (length < MIN_SECONDS || length > MAX_SECONDS + 2 || volume < -45) throw new Error('broken or near silent');
    renameSync(part, path);
    state.tracks.push({ file, kind: rule.kind, identifier: doc.identifier, licence: meta.metadata.licenseurl, artist,
      title: `${flat(meta.metadata.title)} / ${chosen.title || chosen.name}`, creator: chosen.artist || flat(meta.metadata.creator),
      subject: flat(meta.metadata.subject), year: yearOf(meta.metadata) || yearOf(doc), duration: Math.round(length),
      volume, bytes: statSync(path).size });
    console.log(`${file}  ${Math.round(length)} s  ${volume} dB`);
  } catch (error) {
    rmSync(part, { force: true });
    console.log(`skipped one for ${rule.kind}: ${error.message.split('\n')[0].slice(0, 80)}`);
  }
}

function drop() {
  for (const track of state.tracks.filter((t) => skip.has(t.identifier))) {
    rmSync(join(folder, track.file), { force: true });
    console.log(`removed ${track.file}`);
  }
  state.tracks = state.tracks.filter((t) => !skip.has(t.identifier));
}

const total = () => state.tracks.reduce((sum, t) => sum + t.bytes, 0);

/** The largest file to take now: less as the total cap nears, so the last kinds are not crowded out. */
function allowance() {
  const left = Math.max(1, KINDS.length * PER_KIND - state.tracks.length);
  return Math.min(FILE_CAP, Math.max(5e6, 1.25 * (TOTAL_CAP - total()) / left));
}

function room() {
  const disk = statfsSync(folder);
  return total() + FILE_CAP <= TOTAL_CAP && disk.bavail * disk.bsize > FREE_MARGIN;
}

/** Returns false when time or room ran out before this kind was finished. */
async function fill(rule) {
  const count = () => state.tracks.filter((t) => t.kind === rule.kind).length;
  for (const [q, query] of rule.queries.entries()) {
    // Where a kind mixes traditions, each query gets its own share so the first can't supply everything.
    const share = rule.mixed ? Math.ceil(PER_KIND * (q + 1) / rule.queries.length) : PER_KIND;
    if (count() >= share) continue;
    for (const doc of await search(query)) {
      if (count() >= share) break;
      const key = `${rule.kind}:${doc.identifier}`;
      if (state.tried.includes(key) || skip.has(doc.identifier) || !suits(rule, doc)) continue;
      if (state.tracks.some((t) => t.identifier === doc.identifier)) continue;
      if (Date.now() > deadline || !room()) return false;
      await take(rule, doc);
      state.tried.push(key);
      save();
    }
  }
  return true;
}

if (args.includes('--list')) {
  for (const t of state.tracks) console.log([t.file, t.year, t.creator, t.title, t.subject.slice(0, 110)].join(' | '));
  process.exit(0);
}

drop();
save();
let finished = true;
for (const rule of KINDS) {
  finished = await fill(rule);
  if (!finished) break;
}
save();
for (const { kind } of KINDS) console.log(`${kind}: ${state.tracks.filter((t) => t.kind === kind).length}`);
console.log(`${state.tracks.length} tracks, ${(total() / 1e6).toFixed(0)} MB.`);
console.log(finished ? 'Done.' : room() ? 'Time is up: run again to continue.' : 'No room left.');
