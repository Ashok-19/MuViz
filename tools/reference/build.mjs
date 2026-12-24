// Turns the reference shelf into numbers: one row of measures per song, and nothing that says which song.
// Usage: node tools/reference/build.mjs <folder> <out.js> [--jobs 2] [--measures module.js]
// Each track's result is cached in <folder>/numbers, so a rerun (also after an interruption) is quick.
import { execFile, fork } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const run = promisify(execFile);
const SELF = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SELF), '../..');
const ANALYSE = join(ROOT, 'static/muviz/analyse.js');
const RATE = 22050, SEED = 20240611;
const MIN_SECONDS = 100, SILENT_DB = -50;

const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const measuresPath = resolve(option('--measures', join(ROOT, 'static/muviz/engine/measures.js')));

/** Decodes straight into memory: decoded audio never reaches the disk. */
async function decode(path) {
  const { stdout } = await run('ffmpeg', ['-nostdin', '-v', 'error', '-i', path, '-vn', '-ac', '2', '-ar', String(RATE),
    '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 200e6 });
  const frames = Math.floor(stdout.length / 8), left = new Float32Array(frames), right = new Float32Array(frames);
  let energy = 0;
  for (let i = 0; i < frames; i++) {
    left[i] = stdout.readFloatLE(i * 8);
    right[i] = stdout.readFloatLE(i * 8 + 4);
    energy += (left[i] * left[i] + right[i] * right[i]) / 2;
  }
  return { left, right, seconds: frames / RATE, db: 10 * Math.log10(energy / Math.max(1, frames) + 1e-12) };
}

/** Runs in a child process: measures the tracks it is handed, one after another. */
async function work() {
  const { analyse } = await import(pathToFileURL(ANALYSE));
  const { measure } = await import(pathToFileURL(measuresPath));
  process.on('message', async ({ path, cache, stamp }) => {
    try {
      const audio = await decode(path);
      const result = { stamp, seconds: audio.seconds, db: audio.db };
      if (audio.seconds >= MIN_SECONDS && audio.db >= SILENT_DB) {
        const map = analyse(audio.left, audio.right, RATE);
        result.song = measure(audio.left, audio.right, RATE, map).song;
      }
      writeFileSync(cache + '.tmp', JSON.stringify(result));
      renameSync(cache + '.tmp', cache);
      process.send({ ok: true });
    } catch (error) {
      process.send({ ok: false, error: String(error.message).split('\n')[0] });
    }
  });
  process.send({ ready: true });
}

/** Hash of the analysis and measuring code with everything they import, so a change to either redoes the work. */
function codeHash() {
  const hash = createHash('sha256'), seen = new Set();
  const add = (path) => {
    if (seen.has(path) || !existsSync(path)) return;
    seen.add(path);
    const source = readFileSync(path, 'utf8');
    hash.update(source);
    for (const [, name] of source.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) add(resolve(dirname(path), name));
  };
  add(ANALYSE);
  add(measuresPath);
  return hash.digest('hex').slice(0, 16);
}

function readCache(job) {
  if (!existsSync(job.cache)) return null;
  const result = JSON.parse(readFileSync(job.cache, 'utf8'));
  return result.stamp === job.stamp ? result : null;
}

async function measureAll(jobs, count) {
  const queue = jobs.filter((job) => !readCache(job));
  if (!queue.length) return;
  let done = 0;
  console.log(`measuring ${queue.length} of ${jobs.length} tracks`);
  const worker = () => new Promise((finish) => {
    const child = fork(SELF, ['--worker', '--measures', measuresPath]);
    let job = null;
    child.on('message', (message) => {
      if (job) {
        done++;
        console.log(`${done} ${job.file}${message.ok ? '' : `  FAILED: ${message.error}`}`);
      }
      job = queue.shift();
      if (job) child.send(job);
      else child.kill();
    });
    child.on('exit', () => {
      // A track that takes its worker down is left out; a new worker carries on with the rest.
      if (job) console.error(`a worker stopped on ${job.file}`);
      finish(job && queue.length ? worker() : undefined);
    });
  });
  await Promise.all(Array.from({ length: Math.min(count, queue.length) }, worker));
}

/** Shuffle with a fixed seed: the same shelf gives the same file, and order says nothing about sources. */
function shuffle(list) {
  let state = SEED;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const round = (x) => typeof x === 'number' && Number.isFinite(x) ? Number(x.toPrecision(4)) : null;
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** Sanity check on the terminal: kinds, lengths and loudness, without names. */
function report(tracks) {
  console.log('\nkind          tracks   median s   median dB');
  for (const kind of [...new Set(tracks.map((t) => t.kind))].sort()) {
    const group = tracks.filter((t) => t.kind === kind);
    console.log(`${kind.padEnd(14)}${String(group.length).padStart(6)}${median(group.map((t) => t.seconds)).toFixed(0).padStart(11)}` +
      `${median(group.map((t) => t.db)).toFixed(1).padStart(12)}`);
  }
}

function write(out, tracks) {
  const names = [...new Set(tracks.flatMap((t) => Object.keys(t.song)))];
  const rows = shuffle(tracks.map((t) => ({ kind: t.kind, row: names.map((name) => round(t.song[name])) })));
  for (const [i, name] of names.entries()) {
    const holes = rows.filter((r) => r.row[i] === null).length;
    if (holes) console.log(`warning: ${name} has no number for ${holes} tracks`);
  }
  const command = 'node tools/reference/build.mjs <audio folder> <this file> --jobs 2';
  const text = [
    `// Measures of the reference songs, one row per song, numbers only. Made by: ${command}`,
    'export default {',
    '  v: 1,',
    `  count: ${rows.length},`,
    `  names: ${JSON.stringify(names)},`,
    '  rows: [',
    ...rows.map((r) => `    ${JSON.stringify(r.row)},`),
    '  ],',
    `  kinds: ${JSON.stringify(rows.map((r) => r.kind))},`,
    '};',
    '',
  ].join('\n');
  writeFileSync(out, text);
  console.log(`\nwrote ${out}: ${rows.length} rows, ${names.length} measures`);
}

async function main() {
  const [folder, out] = args;
  if (!folder || !out || folder.startsWith('--') || out.startsWith('--')) {
    console.error('usage: node build.mjs <folder> <out.js> [--jobs 2] [--measures module.js]');
    process.exit(2);
  }
  if (!existsSync(measuresPath)) {
    console.error(`no measuring module at ${measuresPath}`);
    process.exit(2);
  }
  const shelf = JSON.parse(readFileSync(join(folder, 'shelf.json'), 'utf8'));
  const cacheFolder = join(folder, 'numbers'), code = codeHash();
  mkdirSync(cacheFolder, { recursive: true });
  const jobs = shelf.filter((t) => /^[a-z_]+-\d+\.mp3$/.test(t.file) && existsSync(join(folder, t.file))).map((t) => {
    const path = join(folder, t.file), info = statSync(path);
    return { file: t.file, kind: t.kind, path, cache: join(cacheFolder, `${t.file}.json`),
      stamp: `${code}:${info.size}:${Math.round(info.mtimeMs)}` };
  });
  await measureAll(jobs, Math.max(1, Number(option('--jobs', 2)) || 1));

  const tracks = jobs.map((job) => ({ kind: job.kind, ...readCache(job) })).filter((t) => t.song);
  const dropped = shelf.length - tracks.length;
  if (dropped) console.log(`${dropped} tracks left out (missing, broken, silent or failed)`);
  if (!tracks.length) {
    console.error('nothing to write');
    process.exit(1);
  }
  report(tracks);
  write(out, tracks);
}

if (args[0] === '--worker') await work();
else await main();
