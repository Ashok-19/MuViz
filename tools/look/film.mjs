// Films moments of a real song with the engine:
//   node tools/look/film.mjs <song.mp3> <out folder> --at 12,60,170 [--title "..."] [--lyrics file.lrc] [--size 960x540] [--frames 8] [--name x] [--others casts.json] [--hero car] [--ground ice] [--judge yes] [--words no]
//   --speed 30,93,176 measures how long pictures take there instead; --link 60-70,170-180 how much they follow the music
// What was read from the song is kept in the out folder, so that a second run starts at once.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'; import v8 from 'node:v8';
import { open, savePng } from './browser.mjs'; import { analyse } from '../../static/muviz/analyse.js'; import { measure } from '../../static/muviz/engine/measures.js'; import { readWords } from '../../static/muviz/engine/words.js'; import { understand } from '../../static/muviz/engine/understand.js'; import { direct } from '../../static/muviz/engine/director.js'; import { READY } from '../../static/muviz/engine/heroes.js'; import { lawsOf } from '../../static/muviz/engine/laws.js'; import { parseLrc } from '../../static/muviz/lyrics.js'; import { fingerprint } from '../../static/muviz/voyage/journey.js';
const [song, out, ...rest] = process.argv.slice(2), arg = (k, d) => { const i = rest.indexOf('--' + k); return i < 0 ? d : rest[i + 1]; };
if (!out) { console.error('usage: film.mjs <song> <out folder> --at seconds,seconds ...'); process.exit(2); }
fs.mkdirSync(out, { recursive: true }); const key = crypto.createHash('sha1').update(fs.readFileSync(song)).digest('hex').slice(0, 12), kept = path.join(out, `heard-${key}.v8`); let heard;
if (fs.existsSync(kept)) heard = v8.deserialize(fs.readFileSync(kept)); else {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', song, '-ac', '2', '-ar', '22050', '-f', 'f32le', '-'], { maxBuffer: 1 << 29 }), a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = a.length >> 1, L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { L[i] = a[2 * i]; R[i] = a[2 * i + 1]; }
  const map = analyse(L, R, 22050); heard = { map, measures: measure(L, R, 22050, map) }; fs.writeFileSync(kept, v8.serialize(heard));
}
const { map, measures } = heard, lrc = arg('lyrics', ''), lines = lrc ? parseLrc(fs.readFileSync(lrc, 'utf8')) : [], words = readWords({ title: arg('title', ''), lines, duration: map.duration }), profile = understand({ map, measures, words }), seed = fingerprint(map);
const treatment = direct({ profile, map, seed, can: arg('hero') ? [arg('hero')] : READY, where: arg('ground') ? [arg('ground')] : null, others: arg('others') ? JSON.parse(fs.readFileSync(arg('others'), 'utf8')) : [] }), laws = lawsOf(profile, treatment.cast.ground), [width, height] = arg('size', '960x540').split('x').map(Number), at = arg('at', '30').split(',').map(Number), name = arg('name', 'film');
console.log(treatment.premise); console.log(Object.entries(laws).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', '));
// Typed arrays travel to the browser as text.
const pack = (o) => (ArrayBuffer.isView(o) ? { $: o.constructor.name, d: Buffer.from(o.buffer, o.byteOffset, o.byteLength).toString('base64') } : Array.isArray(o) ? o.map(pack) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, pack(v)])) : o), slim = { ...map, spec: new Uint8Array(map.spec.length) };
const { page, problems, close } = await open(), t0 = Date.now(); void slim;
try {
  await page.evaluate(async (o) => { const { Reel } = await import('/tools/look/reel.js'); window.reel = await Reel.make(o); }, { map: pack(map), treatment, laws, seed, lines: arg('words') === 'no' ? [] : lines, traits: profile.traits, width, height, without: arg('without', '').split(',').filter(Boolean) }); console.log('built in', ((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(await page.evaluate(() => window.reel.facts)));
  if (arg('judge')) { const { left, ...r } = await page.evaluate(() => window.reel.judge()); console.log('judge', JSON.stringify(r), 'still wrong:', left.map((l) => `${l.from}s ${l.wrong.join('+')}`).join(', ') || 'nothing'); }
  const clip = arg('clip', ''); // from-to in seconds: a moving picture with the song's own sound
  if (clip) {
    const [a, b] = clip.split('-').map(Number), fps = +arg('fps', 24), file = path.join(out, `${name}.mp4`), { spawn } = await import('node:child_process'), start = Date.now(), ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-ss', String(a), '-t', String(b - a), '-i', song, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    await page.evaluate((t) => window.reel.start(t), a); for (let i = 0; i < (b - a) * fps; i++) { const j = await page.evaluate(([t, d]) => window.reel.next(t, d), [a + i / fps, 1 / fps]); if (!ff.stdin.write(Buffer.from(j, 'base64'))) await new Promise((ok) => ff.stdin.once('drain', ok)); if (i % 24 === 23) console.log(`${i + 1} pictures, ${((Date.now() - start) / 1000 / (i + 1)).toFixed(2)}s each`); }
    ff.stdin.end(); await new Promise((ok) => ff.on('close', ok)); console.log('wrote', file);
  } else if (arg('link')) {
    for (const part of arg('link').split(',')) { const [a, b] = part.split('-').map(Number); console.log(part.padEnd(10), JSON.stringify(await page.evaluate(([a, b]) => window.reel.link(a, b), [a, b]))); }
  } else if (arg('speed')) {
    console.log(await page.evaluate(async () => { const { vendor, architecture, description } = (await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }))?.info ?? {}; return `${vendor} ${architecture} ${description}`; }));
    for (const t of arg('speed').split(',').map(Number)) { const r = await page.evaluate(([t, n]) => window.reel.speed(t, n), [t, +arg('frames', 60)]); console.log(`${t}s`.padEnd(6), `${(1000 / r.ms).toFixed(1)} pictures a second |`, JSON.stringify(r)); }
  } else for (const t of at) { const s = Date.now(), r = await page.evaluate(([t, n]) => window.reel.at(t, n), [t, +arg('frames', 8)]); savePng(path.join(out, `${name}-${String(t).padStart(3, '0')}.png`), r.png); console.log(t + 's', r.shot.size, r.shot.move, '|', r.triangles, 'triangles |', ((Date.now() - s) / 1000).toFixed(1) + 's'); }
} catch (e) { console.error(String(e.stack || e).slice(0, 1500)); process.exitCode = 1; }
if (problems.length) console.error('browser said:\n' + [...new Set(problems)].slice(0, 4).join('\n').slice(0, 2500)); await close();
