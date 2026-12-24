#!/usr/bin/env node
// Runs a folder of songs through the engine and says whether it tells them apart and reads them as expected.
//   node tools/exam/run.mjs <songs folder> --out <folder> [--only tune|check] [--jobs 2] [--engine <folder>]

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deserialize, serialize } from 'node:v8';
import { Worker, isMainThread, parentPort, threadId, workerData } from 'node:worker_threads';
import {
  LIMITS, checkExpectations, expectationSummary, failed, judge, namedInSource, pairs, traitNames, traitStats
} from './rules.mjs';
import { renderSheet } from './sheet.mjs';

export const RATE = 22050;
// Raise when the way results are decoded or stored changes, so that old cache files are not trusted.
const CACHE_VERSION = 1;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const APP = join(REPO, 'static/muviz');

const sha = (...chunks) => chunks.reduce((h, c) => h.update(c), createHash('sha256')).digest('hex').slice(0, 24);
const message = e => String(e?.message || e).split('\n')[0];

// ---------------------------------------------------------------- cache keys

const IMPORTS = /(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew\s+URL\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g;

/** A hash over a module and every local file it pulls in, so that a change to a helper also counts. */
export function sourceHash(entry) {
  const seen = new Map(), todo = [resolve(entry)];
  while (todo.length) {
    const file = todo.pop();
    if (seen.has(file)) continue;
    let text = null;
    try { text = readFileSync(file); } catch { /* a missing import is part of the state too */ }
    seen.set(file, text);
    if (text) for (const m of text.toString().matchAll(IMPORTS)) todo.push(resolve(dirname(file), m[1]));
  }
  const root = dirname(resolve(entry));
  return sha(...[...seen.keys()].sort().flatMap(f => [relative(root, f), '\0', seen.get(f) ?? 'missing', '\0']));
}

export const cacheKey = (...parts) => sha(JSON.stringify([CACHE_VERSION, RATE, ...parts]));

function readCache(path) {
  try { return deserialize(readFileSync(path)); } catch { return undefined; }
}

function writeCache(path, value) {
  const tmp = `${path}.${process.pid}.${threadId}.tmp`;
  writeFileSync(tmp, serialize(value));
  renameSync(tmp, path);
}

// ---------------------------------------------------------------- one song's sound (in a worker)

/** ffmpeg through a pipe, to two Float32Arrays. */
export function decode(file) {
  return new Promise((done, reject) => {
    const args = ['-v', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-f', 'f32le', '-ac', '2', '-ar', String(RATE), 'pipe:1'];
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let errors = '';
    child.stdout.on('data', c => chunks.push(c));
    child.stderr.on('data', c => { errors = (errors + c).slice(-2000); });
    child.on('error', e => reject(new Error(`cannot run ffmpeg: ${message(e)}`)));
    child.on('close', code => {
      const bytes = Buffer.concat(chunks), n = Math.floor(bytes.length / 8);
      if (code !== 0 || !n) return reject(new Error(`ffmpeg could not decode: ${errors.trim().split('\n').pop() || `code ${code}`}`));
      const left = new Float32Array(n), right = new Float32Array(n);
      for (let i = 0; i < n; i++) { left[i] = bytes.readFloatLE(i * 8); right[i] = bytes.readFloatLE(i * 8 + 4); }
      done({ left, right });
    });
  });
}

/** analyse() and measure() for one file, each taken from the cache when audio and sources are unchanged. */
async function readSound({ file, cacheDir, engineDir }) {
  const cached = { map: false, measures: false }, errors = [];
  let audio;
  try { audio = sha(readFileSync(file)); } catch (e) { return { errors: [`audio: ${message(e)}`], cached }; }
  const analyseFile = join(APP, 'analyse.js'), measuresFile = join(engineDir, 'measures.js');
  const mapKey = cacheKey(audio, sourceHash(analyseFile)), mapPath = join(cacheDir, `map-${mapKey}.bin`);
  const measuresPath = join(cacheDir, `measures-${cacheKey(mapKey, sourceHash(measuresFile))}.bin`);

  let map = readCache(mapPath), measures = readCache(measuresPath), sound;
  cached.map = map !== undefined;
  cached.measures = measures !== undefined;
  const pcm = async () => sound ||= await decode(file);
  try {
    if (!cached.map) {
      const { analyse } = await import(pathToFileURL(analyseFile).href);
      const { left, right } = await pcm();
      map = analyse(left, right, RATE);
      writeCache(mapPath, map);
    }
  } catch (e) {
    return { errors: [`analyse: ${message(e)}`], cached };
  }
  if (!cached.measures) {
    let measure;
    // A module that will not load is reported once by the main thread, not once per song.
    try { ({ measure } = await import(pathToFileURL(measuresFile).href)); } catch { /* reported by loadEngine */ }
    if (typeof measure === 'function') {
      try {
        const { left, right } = await pcm();
        measures = await measure(left, right, RATE, map);
        writeCache(measuresPath, measures);
      } catch (e) {
        errors.push(`measure: ${message(e)}`);
      }
    }
  }
  return { map, measures, errors, cached };
}

function inWorker(job) {
  return new Promise(done => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { examJob: job } });
    let result = null;
    worker.on('message', m => { result = m; });
    worker.on('error', e => { result = { errors: [`worker: ${message(e)}`], cached: {} }; });
    worker.on('exit', code => done(result || { errors: [`worker stopped with code ${code}`], cached: {} }));
  });
}

async function pool(items, limit, work) {
  const out = new Array(items.length);
  let next = 0;
  const lane = async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
}

// ---------------------------------------------------------------- the engine and the songs

/** Imports one function of the engine, or says exactly why it is not there. */
async function load(path, name) {
  const label = relative(REPO, path).startsWith('..') ? path : relative(REPO, path);
  if (!existsSync(path)) return { problem: `${label}: missing` };
  try {
    const fn = (await import(pathToFileURL(path).href))[name];
    return typeof fn === 'function' ? { fn } : { problem: `${label}: no exported function ${name}` };
  } catch (e) {
    return { problem: `${label}: failed to load: ${message(e)}` };
  }
}

async function loadEngine(engineDir) {
  const [measure, words, understand, lrc] = await Promise.all([
    load(join(engineDir, 'measures.js'), 'measure'), load(join(engineDir, 'words.js'), 'readWords'),
    load(join(engineDir, 'understand.js'), 'understand'), load(join(APP, 'lyrics.js'), 'parseLrc')
  ]);
  return { measure, words, understand, lrc, problems: [measure, words, understand, lrc].map(m => m.problem).filter(Boolean) };
}

/** The engine's own code, for the search for song names. reference.js holds numbers only. */
function engineSources(engineDir) {
  if (!existsSync(engineDir)) return [];
  return readdirSync(engineDir).filter(f => f.endsWith('.js') && f !== 'reference.js').sort()
    .map(f => ({ name: f, text: readFileSync(join(engineDir, f), 'utf8') }));
}

function readSongList(songsDir, only) {
  const path = join(songsDir, 'songs.json');
  const list = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(list) || !list.length) throw new Error('songs.json must be a non-empty array');
  const seen = new Set();
  list.forEach((s, i) => {
    if (typeof s?.file !== 'string' || !s.file) throw new Error(`songs.json entry ${i + 1} has no file`);
    if (s.use !== 'tune' && s.use !== 'check') throw new Error(`songs.json entry ${i + 1}: use must be "tune" or "check"`);
    if (seen.has(s.file)) throw new Error(`songs.json names the same file twice (entry ${i + 1})`);
    seen.add(s.file);
  });
  return { all: list, chosen: only ? list.filter(s => s.use === only) : list };
}

function readExpect(songsDir) {
  const path = join(songsDir, 'expect.json');
  if (!existsSync(path)) return { expect: [] };
  try {
    const expect = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(expect)) throw new Error('not an array');
    return { expect };
  } catch (e) {
    return { expect: [], problem: `expect.json could not be read: ${message(e)}` };
  }
}

/** understand's parts in one shape; times and kinds come from the analysis where understand leaves them out. */
export function normaliseParts(parts, sections = []) {
  return (Array.isArray(parts) ? parts : []).map((p, i) => {
    const s = sections[i] || {};
    const { start, end, label, kind, traits, ...rest } = p || {};
    const numbers = traits || Object.fromEntries(Object.entries(rest).filter(([k, v]) =>
      typeof v === 'number' && !['bar', 'bars', 'index'].includes(k)));
    return { start: start ?? s.start, end: end ?? s.end, label: kind ?? s.kind ?? label, traits: numbers };
  });
}

/** Words and traits of one song. These are cheap, so they are never cached: their modules change most. */
async function understandSong(entry, sound, engine, songsDir) {
  const errors = [...sound.errors], notes = [];
  const { map, measures } = sound;
  const song = {
    file: entry.file, title: entry.title, artist: entry.artist, use: entry.use,
    duration: map?.duration, measures: measures?.song || null, words: null, traits: {}, parts: []
  };
  let lines = [];
  if (entry.lyrics && engine.lrc.fn) {
    try { lines = engine.lrc.fn(readFileSync(resolve(songsDir, entry.lyrics), 'utf8')).filter(l => l.w); }
    catch (e) { errors.push(`lyrics: ${message(e)}`); }
  } else if (!entry.lyrics) notes.push('no lyrics');
  let words;
  if (engine.words.fn) {
    try {
      words = await engine.words.fn({ title: entry.title || '', lines, duration: map?.duration || 0 });
      song.words = words;
    } catch (e) { errors.push(`readWords: ${message(e)}`); }
  }
  if (map && engine.understand.fn) {
    try {
      const result = await engine.understand.fn({ map, measures, words });
      if (!result?.traits || typeof result.traits !== 'object') throw new Error('returned no traits');
      song.traits = result.traits;
      song.parts = normaliseParts(result.parts, map.sections);
    } catch (e) { errors.push(`understand: ${message(e)}`); }
  }
  // Without traits the timeline still shows where the parts lie.
  if (!song.parts.length) song.parts = normaliseParts((map?.sections || []).map(() => ({})), map?.sections);
  return { song, errors, notes };
}

const inside = (child, parent) => child === parent || child.startsWith(parent + sep);

/** The real path, following links, of a path whose tail may not exist yet. */
function real(path) {
  const full = resolve(path);
  if (existsSync(full)) return realpathSync(full);
  const up = dirname(full);
  return up === full ? full : join(real(up), relative(up, full));
}

export async function runExam({ songsDir, outDir, only = null, jobs = 2, engineDir = join(APP, 'engine') }) {
  songsDir = real(songsDir);
  outDir = real(outDir);
  engineDir = resolve(engineDir);
  if (inside(outDir, songsDir)) throw new Error('the out folder must not be inside the songs folder');
  // The sheet and cache name songs, and no song may be named inside the repository.
  if (inside(outDir, real(REPO))) throw new Error('the out folder must be outside the repository');
  const { all, chosen } = readSongList(songsDir, only);
  if (!chosen.length) throw new Error(`no song has use "${only}"`);
  const cacheDir = join(outDir, 'cache');
  mkdirSync(cacheDir, { recursive: true });

  const engine = await loadEngine(engineDir);
  const sounds = await pool(chosen, jobs, entry => inWorker({ file: resolve(songsDir, entry.file), cacheDir, engineDir }));
  const read = [];
  // One after another: these are light, and a module may keep state.
  for (let i = 0; i < chosen.length; i++) read.push(await understandSong(chosen[i], sounds[i], engine, songsDir));

  const songs = read.map(r => r.song);
  const label = i => songs[i].title || songs[i].file;
  const songErrors = read.flatMap((r, i) => r.errors.map(e => `${label(i)}: ${e}`));
  const { expect, problem } = readExpect(songsDir);
  const complete = [...engine.problems, ...(problem ? [problem] : [])];
  const rules = [
    { id: 'engine', name: 'every part of the engine ran', status: complete.length ? 'FAIL' : 'PASS', failures: complete, note: '' },
    { id: 'songs', name: 'every song was read without error', status: songErrors.length ? 'FAIL' : 'PASS', failures: songErrors, note: '' },
    // All songs of the folder, also those --only leaves out: the engine must name none of them.
    namedInSource(all, engineSources(engineDir)),
    ...judge(songs, label)
  ];
  const expectations = checkExpectations(expect, songs, all.map(s => s.file));
  const judged = rules.some(r => r.id === 'apart' && r.status !== 'n/a');
  const bad = failed(rules, expectations);
  const data = {
    title: 'Exam', verdict: bad ? 'FAIL' : judged ? 'PASS' : 'NOT JUDGED',
    subtitle: `${songs.length} songs${only ? ` (${only} only)` : ''}, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    rules, problems: complete, traits: traitNames(songs), stats: traitStats(songs), songs, pairs: pairs(songs), expectations, limits: LIMITS
  };
  const sheet = join(outDir, 'sheet.html');
  writeFileSync(sheet, renderSheet(data));
  const stats = {
    analysed: sounds.filter(s => !s.cached.map).length,
    measured: sounds.filter(s => !s.cached.measures && s.measures !== undefined).length,
    notes: read.flatMap((r, i) => r.notes.map(n => `${label(i)}: ${n}`))
  };
  return { data, failed: bad, sheet, stats };
}

// ---------------------------------------------------------------- the terminal

// Titles come from files; control characters in them must not steer the terminal.
const plain = v => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
const fit = (v, n) => { const c = [...plain(v)]; return c.length > n ? `${c.slice(0, n - 1).join('')}~` : c.join('') + ' '.repeat(n - c.length); };
const num = v => typeof v === 'number' && Number.isFinite(v) ? v.toFixed(2) : '-';

export function report(data) {
  const out = [], { songs, traits, rules, expectations } = data;
  const name = i => `${i + 1}. ${songs[i].title || songs[i].file}`;
  if (data.problems.length) out.push('PROBLEMS', ...data.problems.map(p => `  ${plain(p)}`), '');

  if (traits.length) {
    // Blocks of eight keep the table inside an ordinary terminal.
    for (let k = 0; k < traits.length; k += 8) {
      const block = traits.slice(k, k + 8);
      out.push(`${fit('song', 30)} ${fit('use', 5)} ${block.map(t => fit(t, 9)).join(' ')}`);
      songs.forEach((s, i) => out.push(`${fit(name(i), 30)} ${fit(s.use, 5)} ${block.map(t => fit(num(s.traits[t]), 9)).join(' ')}`));
      out.push('');
    }
    out.push(`${fit('trait', 16)} lowest highest spread`);
    for (const t of data.stats) out.push(`${fit(t.name, 16)} ${fit(num(t.min), 6)} ${fit(num(t.max), 7)} ${num(t.spread)}`);
    out.push('');
  } else out.push('No traits: nothing to compare.', '');

  const pair = p => `  ${p.d.toFixed(3)}  ${plain(name(p.a))}  <>  ${plain(name(p.b))}`;
  if (data.pairs.length) {
    out.push('Closest pairs', ...data.pairs.slice(0, 5).map(pair), 'Furthest pairs', ...data.pairs.slice(-3).reverse().map(pair), '');
  }

  for (const r of rules) {
    out.push(`${fit(r.status, 7)}  ${r.name}${r.note ? ` (${r.note})` : ''}`);
    const shown = r.failures.slice(0, 12);
    out.push(...shown.map(f => `           ${plain(f)}`));
    if (r.failures.length > shown.length) out.push(`           ... and ${r.failures.length - shown.length} more (all in the sheet)`);
  }

  if (expectations.length) {
    out.push('', 'Expectations');
    for (const [group, g] of Object.entries(expectationSummary(expectations))) out.push(`  ${group}: ${g.passed} of ${g.total} met`);
    for (const e of expectations.filter(e => e.status !== 'skipped')) {
      const got = e.got === null ? '' : `, got ${e.got.toFixed(2)}`;
      out.push(plain(`  ${e.status}  [${e.group || '-'}] ${e.trait}: ${e.more} over ${e.less} by ${e.by}${got}${e.note ? ` (${e.note})` : ''}`));
    }
    const skipped = expectations.filter(e => e.status === 'skipped').length;
    if (skipped) out.push(`  ${skipped} skipped: ${[...new Set(expectations.filter(e => e.status === 'skipped').map(e => e.note))].join(', ')}`);
  }
  out.push('', `Exam: ${data.verdict}`);
  return out.join('\n');
}

export function parseArgs(argv) {
  const options = { only: null, jobs: 2 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--out') options.outDir = value();
    else if (a === '--engine') options.engineDir = value();
    else if (a === '--only') {
      options.only = value();
      if (options.only !== 'tune' && options.only !== 'check') throw new Error('--only is tune or check');
    } else if (a === '--jobs') {
      options.jobs = Number(value());
      if (!Number.isInteger(options.jobs) || options.jobs < 1) throw new Error('--jobs is a whole number of 1 or more');
    } else if (a.startsWith('--') || options.songsDir) throw new Error(`unknown argument ${a}`);
    else options.songsDir = a;
  }
  if (!options.songsDir || !options.outDir) throw new Error('a songs folder and --out are needed');
  return options;
}

async function main() {
  const started = Date.now();
  const { data, failed: bad, sheet, stats } = await runExam(parseArgs(process.argv.slice(2)));
  console.log(report(data));
  console.log(`Sheet: ${sheet}`);
  console.log(`${data.songs.length} songs in ${((Date.now() - started) / 1000).toFixed(1)} s `
    + `(${stats.analysed} analysed, ${stats.measured} measured, the rest from cache)`);
  process.exitCode = bad ? 1 : 0;
}

if (!isMainThread && workerData?.examJob) {
  parentPort.postMessage(await readSound(workerData.examJob));
} else if (isMainThread && process.argv[1] && real(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => {
    console.error(`exam: ${message(e)}\nusage: node tools/exam/run.mjs <songs folder> --out <folder> [--only tune|check] [--jobs 2]`);
    process.exitCode = 2;
  });
}
