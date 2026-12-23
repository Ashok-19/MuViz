// The player. Add a song, it plays, and the screen belongs to the music.
import { Stage } from './film/stage.js';
import { Film } from './film/film.js';
import { dream } from './film/dream.js';
import { pack, browserRaster } from './film/letters.js';
import { SongEar, LiveEar, IdleEar } from './listen.js';
import { PALETTES } from './palettes.js';
import { readTags, aacFromMp4, isMp4 } from './tags.js';
import * as store from './store.js';

const $ = id => document.getElementById(id), body = document.body, server = body.dataset.server === '1', MAP_V = 3;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, phone = matchMedia('(pointer: coarse)').matches;
const audio = new Audio(); audio.preload = 'auto'; audio.playsInline = true;
let engine = null, show = null, ear = new IdleEar(), songs = [], now = null, map = null, token = 0, url = null, clock = 0, fade = 0, quietAt = 0, last = 0, lines = null, wake = null, ctx = null, tap = null;

// ── Picture ──
const raster = browserRaster(), typeset = (words, o) => pack(words, raster, o); let home = null;
const canvas = $('stage');
function startEngine() {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) { engine = null; return false; }
  size(); engine = new Stage(gl, { pixels: phone ? 420000 : 950000, lamps: phone ? 10 : 18, calm }); engine.show(home || welcome()); return true;
}
// Behind the first page a quiet film is already running.
function welcome() { home = new Film(dream({ calm: true }), { place: 'water', colour: 'moonlit', seed: 11 }); home.live = true; home.titleRect = null; return home;
}
function size() { const d = Math.min(devicePixelRatio || 1, 2), k = Math.min(d, 1920 / Math.max(innerWidth, innerHeight)); canvas.width = Math.max(2, Math.round(innerWidth * k)); canvas.height = Math.max(2, Math.round(innerHeight * k)); engine?.resize(); drawShape(); }
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); engine = null; });
canvas.addEventListener('webglcontextrestored', () => { startEngine(); if (now) stageShow(); });

// Keep it smooth: if frames run late, draw fewer pixels; when there is room again, draw more.
const pace = { avg: 16, good: 0, hold: 2, aim: 16.7, tries: 0 };
function adapt(ms) {
  if (!engine || document.hidden || ms > 250) return; pace.avg += (ms - pace.avg) * .06; if ((pace.hold -= ms / 1000) > 0) return;
  if (pace.avg > pace.aim * 1.29 && engine.scale > .28) {
    // Some screens simply run slower, like a phone saving power. If fewer pixels bring nothing, take them back and accept the pace.
    if (!pace.was) { pace.was = pace.avg; pace.from = engine.scale; }
    else if (engine.scale < pace.from * .45 && pace.avg > pace.was * .94 && pace.avg < 42) { engine.scale = pace.from; engine.resize(); pace.aim = pace.avg; pace.was = 0; pace.hold = 3; return; }
    engine.scale = Math.max(.28, engine.scale * (pace.avg > pace.aim * 2 ? .6 : .8)); engine.resize(); pace.hold = 1.6; pace.good = 0; pace.ceil = engine.scale * 1.12;
  } else if (pace.avg < pace.aim * 1.06) {
    pace.was = 0; if (pace.avg < pace.aim * .75) pace.aim = Math.max(16.7, pace.avg);
    if (engine.scale < 1) { pace.good += ms / 1000; if (pace.good > 9) { engine.scale = Math.min(1, engine.scale * 1.12, pace.ceil && pace.tries > 2 ? pace.ceil : 1); pace.tries++; engine.resize(); pace.good = 0; pace.hold = 1.5; } }
  } else { pace.good = 0; pace.was = 0; }
}

function frame(ts) {
  requestAnimationFrame(frame); const ms = ts - last; if (ms < 10) return; last = ts; if (document.hidden) return; // 60 to 90 pictures a second are plenty
  const dt = Math.min(.1, Math.max(.001, ms / 1000));
  const live = now && body.classList.contains('playing');
  // currentTime moves in steps on some devices, so run our own clock and lean on it.
  if (live) { const t = audio.currentTime; if (!audio.paused) clock += dt; const e = t - clock; clock = Math.abs(e) > .18 ? t : clock + e * .08; }
  if (engine) {
    const paused = live && audio.paused, f = ear.update(clock, paused ? .001 : dt); f.dt = paused ? .0001 : dt;
    const near = live && map ? Math.min(1, Math.max(0, (map.duration - clock) / 1.6)) : 1; fade += ((paused ? .55 : 1) * near - fade) * (1 - Math.exp(-dt * 4));
    engine.frame(ear, f, f.dt, fade); adapt(ms);
  }
  if (live) { if (!body.classList.contains('quiet')) paintSeek(); if (lines && !engine) sing(); if (quietAt && ts > quietAt && !audio.paused && !seeking) { body.classList.add('quiet'); quietAt = 0; } }
}

// ── Songs ──
const mins = s => s ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '';
const colour = s => { let h = 7; for (const c of s.title + s.artist) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTES[h % PALETTES.length].c; };
const covers = new Map(), coverUrl = s => s.cover ? covers.get(s.id) || (covers.set(s.id, typeof s.cover === 'string' ? s.cover : URL.createObjectURL(s.cover)), covers.get(s.id)) : '';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
function list() {
  const ul = $('songs'); ul.replaceChildren(); $('home').classList.toggle('has-songs', songs.length > 0);
  for (const s of songs) {
    const li = el('li'), go = el('button', 'go'), art = el('span', 'art'), who = el('span', 'who'), c = colour(s), u = coverUrl(s); art.style.backgroundImage = u ? `url("${CSS.escape ? u.replace(/["\\]/g, '') : u}")` : `radial-gradient(circle at 30% 25%,${c[3]},${c[2]} 40%,${c[1]} 90%)`;
    who.append(el('b', '', s.title)); if (s.artist) who.append(el('i', '', s.artist)); go.append(art, who, el('time', '', mins(s.duration))); go.onclick = () => play(s); li.append(go);
    if (!s.remote) { const x = el('button', 'bin'); x.setAttribute('aria-label', `Remove ${s.title}`); x.innerHTML = '<svg viewBox="0 0 16 16" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"><path d="M3 3l10 10M13 3L3 13"/></svg>'; x.onclick = () => remove(s); li.append(x); }
    ul.append(li);
  }
}
let gone = null; const bury = () => { if (gone) { clearTimeout(gone.timer); store.del(gone.s.id); gone = null; } };
function remove(s) { bury(); const i = songs.indexOf(s); songs.splice(i, 1); list(); gone = { s, timer: setTimeout(bury, 6000) }; say('Removed', 'Undo', () => { if (gone?.s !== s) return; clearTimeout(gone.timer); gone = null; songs.splice(i, 0, s); list(); }, 5800); }
addEventListener('pagehide', bury);

const BIG = phone ? 180e6 : 400e6; // beyond this a file is played while it is listened to, instead of being read ahead
const playable = f => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|mp4|m4b|wav|flac|ogg|oga|opus|aac|webm|mov|aiff?|3gp)$/i.test(f.name);
async function add(files) {
  const good = [...files].filter(playable); if (!good.length) { if (files.length) say('That file has no music in it. MP3, M4A, MP4, WAV and FLAC all work.'); return; }
  unlock(); let first = null, started = false; const stamp = Date.now();
  for (const [i, f] of good.entries()) {
    const id = `${f.name}|${f.size}`, old = songs.find(s => s.id === id); if (old) { first ??= old; continue; }
    if (!first) loading(readTags(new ArrayBuffer(0), f.name).title, 0);
    let buf = null; try { if (f.size < BIG) buf = await f.arrayBuffer(); else await f.slice(0, 1).arrayBuffer(); } catch { if (!first) { stop(); say('That file could not be opened.'); } continue; }
    const t = readTags(buf || new ArrayBuffer(0), f.name), s = { id, title: t.title, artist: t.artist, cover: t.cover, duration: 0, added: stamp - i, plays: 0 };
    songs.unshift(s); if (i) { songs.sort((a, b) => b.added - a.added); } const file = !buf ? f : new Blob([buf], { type: f.type || (/\.mp3$/i.test(f.name) ? 'audio/mpeg' : '') });
    await store.put('files', id, file); store.put('songs', id, s); if (!first) { first = s; started = true; play(s, buf); }
  }
  list(); navigator.storage?.persist?.().catch(() => {}); if (first && !started && now !== first) play(first);
}

// Phones only allow sound that starts from a touch, so the player is woken inside the tap and waits there silently.
let awake = false;
const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQIAAAAAAA==';
function unlock() { if (awake || !audio.paused) return; try { audio.src = SILENCE; const p = audio.play(); p?.then(() => { awake = true; }).catch(() => {}); } catch { /* the Play button covers this */ } }

function loading(title, p, text = 'Listening to the whole song first') { body.classList.remove('playing', 'quiet'); body.classList.add('loading'); const w = $('wait'); w.querySelector('b').textContent = title; w.querySelector('p').textContent = text; $('start').hidden = true; w.querySelector('.bar').hidden = false; w.querySelector('.bar i').style.transform = `scaleX(${p})`; }
const progress = p => { document.querySelector('#wait .bar i').style.transform = `scaleX(${p})`; };

async function decode(buf) {
  const O = window.OfflineAudioContext || window.webkitOfflineAudioContext, go = async (b, rate) => new O(2, 1, rate).decodeAudioData(b);
  const from = async b => { try { return await go(b.slice(0), 22050); } catch { return go(b.slice(0), 44100); } };
  const u = new Uint8Array(buf), lift = () => { const a = isMp4(u) && aacFromMp4(u); return a ? a.buffer : null; };
  if (buf.byteLength > 30e6) { const a = lift(); if (a) try { return await from(a); } catch { /* the browser may still read the file itself */ } } // a video: take only its sound
  try { return await from(buf); } catch (e) { const a = lift(); if (a) return from(a); throw e; }
}
function study(ab) {
  return new Promise((res, rej) => {
    let l = ab.getChannelData(0).slice(), r = ab.numberOfChannels > 1 ? ab.getChannelData(1).slice() : l.slice(), rate = ab.sampleRate;
    if (rate > 30000) { const half = a => { const o = new Float32Array(a.length >> 1); for (let i = 0; i < o.length; i++) o[i] = (a[2 * i] + a[2 * i + 1]) / 2; return o; }; l = half(l); r = half(r); rate /= 2; }
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onerror = e => { w.terminate(); rej(new Error(e.message || 'worker')); };
    w.onmessage = ({ data }) => { if (data.p !== undefined) progress(.35 + data.p * .65); else { w.terminate(); data.map ? res(data.map) : rej(new Error(data.error)); } }; w.postMessage({ left: l, right: r, rate }, [l.buffer, r.buffer]);
  });
}
async function hues(s) {
  if (!s.cover) return null; try {
    const bmp = await createImageBitmap(typeof s.cover === 'string' ? await (await fetch(s.cover)).blob() : s.cover), c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, 32, 32); const d = x.getImageData(0, 0, 32, 32).data, w = new Float32Array(24);
    for (let i = 0; i < d.length; i += 4) { const M = Math.max(d[i], d[i + 1], d[i + 2]), m = Math.min(d[i], d[i + 1], d[i + 2]), k = M - m; if (k < 40) continue; const h = (M === d[i] ? (d[i + 1] - d[i + 2]) / k : M === d[i + 1] ? 2 + (d[i + 2] - d[i]) / k : 4 + (d[i] - d[i + 1]) / k) / 6; w[Math.floor(((h + 1) % 1) * 24)] += k * k / M; }
    const o = [...w.keys()].sort((a, b) => w[b] - w[a]); return w[o[0]] > 500 ? [o[0], o.find(k => Math.abs(k - o[0]) > 2 && w[k] > w[o[0]] * .3)].filter(k => k !== undefined).map(k => (k + .5) / 24) : null;
  } catch { return null; }
}

// Every song has one film, and it is always the same one: made from its name, its cover, its words and its sound.
let again = 0; const idSeed = id => [...id].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5) % 99991 + 1;
function stageShow() {
  ear = map ? new SongEar(map) : new LiveEar(tap, ctx.sampleRate); if (!engine) return; const s = now, info = { title: s.title, artist: s.artist, hues: s.hues, words: (s.lrc || []).map(l => l.w).join(' '), seed: idSeed(s.id) + again * 7919, typeset };
  try { show = new Film(map || dream(), info); show.live = !map; show.lines = found; show.singing = singing; engine.show(show); fade = 0; } catch (e) { console.warn('MuViz: the film could not be made.', e); show = null; }
}

async function play(s, buf) {
  const me = ++token; unlock(); ctx?.resume?.(); if (awake) audio.pause(); lines = null; $('lyrics').hidden = true; $('words').className = ''; $('title').className = '';
  now = null; map = null; found = null; again = 0; ear = ear instanceof IdleEar ? ear : new IdleEar(); if (show) engine?.show(home || welcome()); show = null; loading(s.title, .04); const heard = words(s);
  let file; try {
    if (s.remote) { file = await store.get('files', s.id); if (!file) { const r = await fetch(s.url); if (!r.ok) throw new Error('gone'); file = await r.blob(); store.put('files', s.id, file); } } else file = await store.get('files', s.id);
    if (!file) throw new Error('gone');
  } catch { if (me === token) { stop(); say(s.remote ? 'That song is no longer on the server.' : 'That song is no longer on this device. Add it again to play it.'); } return; }
  if (me !== token) return; let m = null; const known = await store.get('maps', s.id); if (known?.k === MAP_V) m = known.m;
  if (!m) try {
    if (file.size > BIG) throw new Error('long'); buf ??= await file.arrayBuffer(); if (buf.byteLength > 90e6 && !isMp4(new Uint8Array(buf))) throw new Error('long'); progress(.1); const ab = await decode(buf); if (me !== token) return; if (ab.duration > 1500) throw new Error('long'); progress(.35);
    m = await study(ab); store.put('maps', s.id, { k: MAP_V, m });
  } catch (e) { console.warn('MuViz: playing without reading ahead.', e); m = null; }
  if (me !== token) return; s.hues ??= await hues(s); await Promise.race([heard, new Promise(r => setTimeout(r, 1200))]); if (me !== token) return;
  if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(file); map = m; now = s; if (m) s.duration = m.duration;
  audio.src = url; if (!m && !listenLive()) { unplayable(s); return; }
  stageShow(); clock = 0; progress(1);
  try { await audio.play(); if (me === token) began(); } catch (e) {
    if (me !== token) return;
    if (e.name === 'NotAllowedError') { document.querySelector('#wait p').textContent = s.artist || 'Ready'; document.querySelector('#wait .bar').hidden = true; const b = $('start'); b.hidden = false; b.focus(); b.onclick = () => { ctx?.resume(); audio.play().then(began).catch(() => unplayable(s)); }; }
    else if (e.name !== 'AbortError') unplayable(s);
  }
}
function unplayable(s) { stop(); if (!s.plays && !s.remote) { songs = songs.filter(x => x !== s); store.del(s.id); list(); } say('This browser could not play that file.'); }
function listenLive() { try { if (!tap) { ctx = new (window.AudioContext || window.webkitAudioContext)(); tap = ctx.createAnalyser(); const src = ctx.createMediaElementSource(audio); src.connect(tap); tap.connect(ctx.destination); } ctx.resume(); return true; } catch { return false; } }

function began() {
  awake = true; const s = now; s.plays = (s.plays || 0) + 1; if (!s.remote) store.put('songs', s.id, s); body.classList.remove('loading'); body.classList.add('playing', 'quiet'); quietAt = 0;
  for (const p of ['title', 'name']) { $(p).querySelector('b').textContent = s.title; $(p).querySelector('i').textContent = s.artist; } if (!engine) { $('title').className = 'on'; setTimeout(() => { if (now === s) $('title').className = ''; }, 4200); }
  $('next').hidden = songs.length < 2; document.title = s.title + (s.artist ? ` · ${s.artist}` : ''); drawShape(); keepAwake(); if (found) offer();
  if ('mediaSession' in navigator) { const a = coverUrl(s); navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, artwork: a ? [{ src: a }] : [] }); }
}
function stop() { token++; audio.pause(); now = null; map = null; show = null; lines = null; clock = 0; ear = new IdleEar(); body.classList.remove('playing', 'loading', 'quiet'); $('title').className = $('words').className = ''; if (engine) { engine.show(home || welcome()); fade = 0; } document.title = 'MuViz'; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); wake?.release?.().catch(() => {}); wake = null; list(); }
function next() { const i = songs.indexOf(now); if (songs.length > 1 && i >= 0) play(songs[(i + 1) % songs.length]); else stop(); }
let waking = false;
async function keepAwake() { if (waking || (wake && !wake.released) || !navigator.wakeLock) return; waking = true; try { const w = await navigator.wakeLock.request('screen'); if (now) wake = w; else w.release(); } catch { wake = null; } waking = false; }

// ── Controls ──
const ICON = { play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.600v14.800c0 .8.900 1.300 1.600.900l11.600-7.400c.6-.4.6-1.300 0-1.700L8.600 3.800C7.900 3.300 7 3.800 7 4.600z"/></svg>', pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5.500" y="4" width="4.600" height="16" rx="1.400"/><rect x="13.900" y="4" width="4.600" height="16" rx="1.400"/></svg>' };
function knob() { $('play').innerHTML = audio.paused ? ICON.play : ICON.pause; $('play').setAttribute('aria-label', audio.paused ? 'Play' : 'Pause'); }
const toggle = () => { if (!now) return; audio.paused ? audio.play().catch(() => {}) : audio.pause(); stir(); };
function stir(ms = 2600) { if (!body.classList.contains('playing')) return; body.classList.remove('quiet'); $('title').className = ''; quietAt = performance.now() + ms; paintSeek(); }
audio.addEventListener('play', () => { knob(); if (now) stir(1600); if (now) keepAwake(); }); audio.addEventListener('pause', () => { knob(); if (now) stir(); }); audio.addEventListener('ended', () => { if (now) next(); });
audio.addEventListener('error', () => { if (now && body.classList.contains('playing')) unplayable(now); });
$('play').onclick = toggle; $('next').onclick = next; $('back').onclick = stop; $('add').onclick = () => { unlock(); $('file').click(); }; $('file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; add(f); };
const FS = document.documentElement.requestFullscreen ? 1 : 0; $('full').hidden = !FS; const full = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); }; $('full').onclick = full;
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (Math.abs(e.movementX) + Math.abs(e.movementY) > 1)) stir(); });
canvas.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') { if (body.classList.contains('quiet')) stir(3600); else { body.classList.add('quiet'); quietAt = 0; } } else toggle(); }); canvas.addEventListener('dblclick', () => { if (FS && now) full(); });
$('deck').addEventListener('pointerdown', () => stir(4000)); $('deck').addEventListener('focusin', () => stir(5000));
addEventListener('keydown', e => {
  if (e.key === 'Escape' && body.classList.contains('loading')) { stop(); return; }
  if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey || !now) return; const k = e.key.toLowerCase();
  if (k === ' ' && e.target.tagName === 'BUTTON') return; const jump = d => { audio.currentTime = Math.max(0, Math.min((audio.duration || 1e9) - .2, audio.currentTime + d)); stir(); };
  const act = { ' ': toggle, k: toggle, arrowright: () => jump(5), arrowleft: () => jump(-5), arrowup: () => { audio.volume = Math.min(1, audio.volume + .06); }, arrowdown: () => { audio.volume = Math.max(0, audio.volume - .06); }, f: () => FS && full(), m: () => { audio.muted = !audio.muted; }, l: () => !$('lyrics').hidden && $('lyrics').click(), n: () => { if (show) { again++; stageShow(); } }, escape: () => { if (!document.fullscreenElement) stop(); } }[k]; if (act) { e.preventDefault(); act(); }
});
if ('mediaSession' in navigator) for (const [a, f] of [['play', () => audio.play()], ['pause', () => audio.pause()], ['nexttrack', next], ['seekto', d => { audio.currentTime = d.seekTime; }]]) try { navigator.mediaSession.setActionHandler(a, f); } catch { /* not offered here */ }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); pace.hold = 1; if (now && !audio.paused) keepAwake(); } });
addEventListener('resize', size);

// The song drawn as its own loudness, so you can see where the big moments are.
let seeking = false, shape = null;
function drawShape() { const c = $('shape'), w = c.clientWidth, h = c.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w || !now) return; c.width = w * d; c.height = h * d; const n = Math.max(20, Math.floor(w / 5)); shape = { n, d, v: new Float32Array(n) }; if (map) { const a = map.curves.slow, k = map.curves.kick; for (let i = 0; i < n; i++) { let s = 0, z = 0, q = 0; for (let j = Math.floor(i / n * a.length); j < (i + 1) / n * a.length; j += 3) { s += a[j]; z = Math.max(z, k[j]); q++; } shape.v[i] = Math.min(1, s / Math.max(1, q) * .85 + z * .15); } } else shape.v.fill(.3); paintSeek(); }
function paintSeek() {
  const D = audio.duration || map?.duration || 0; $('clock').textContent = `${mins(audio.currentTime) || '0:00'} / ${mins(D) || '–'}`; const s = $('seek'); s.setAttribute('aria-valuemax', Math.round(D)); s.setAttribute('aria-valuenow', Math.round(audio.currentTime)); s.setAttribute('aria-valuetext', mins(audio.currentTime) || '0:00');
  if (!shape) return; const c = $('shape'), x = c.getContext('2d'), W = c.width, H = c.height, p = D ? audio.currentTime / D : 0, b = W / shape.n; x.clearRect(0, 0, W, H);
  for (let i = 0; i < shape.n; i++) { const h = Math.max(3 * shape.d, Math.pow(shape.v[i], 1.4) * H * .86), k = Math.min(1, Math.max(0, p * shape.n - i)); x.fillStyle = `rgba(255,255,255,${.34 + .66 * k})`; x.beginPath(); x.roundRect ? x.roundRect(i * b, (H - h) / 2, b - 2 * shape.d, h, 1.5 * shape.d) : x.rect(i * b, (H - h) / 2, b - 2 * shape.d, h); x.fill(); }
}
const seekTo = e => { const r = $('seek').getBoundingClientRect(), D = audio.duration || map?.duration; if (D) { audio.currentTime = Math.min(D - .15, Math.max(0, (e.clientX - r.left) / r.width) * D); clock = audio.currentTime; stir(3000); } };
$('seek').addEventListener('pointerdown', e => { seeking = true; $('seek').setPointerCapture(e.pointerId); seekTo(e); }); $('seek').addEventListener('pointermove', e => { if (seeking) seekTo(e); }); for (const n of ['pointerup', 'pointercancel']) $('seek').addEventListener(n, () => { seeking = false; });

// ── Lyrics: off unless you ask, and only when properly timed ones exist ──
const pref = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* fine */ } } }; let found = null, singing = pref.get('muviz-lyrics') === '1';
export function parseLrc(t) { const o = []; for (const l of t.split('\n')) { const w = l.replace(/\[[^\]]*\]|<[^>]*>/g, '').trim(); for (const m of l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) o.push({ t: +m[1] * 60 + +m[2], w }); } return o.sort((a, b) => a.t - b.t); }
async function words(s) {
  if (s.lrc) { found = s.lrc; return; } if (!server) return;
  try { const r = await fetch(`/api/lyrics/?${new URLSearchParams({ title: s.title, artist: s.artist, duration: Math.round(s.duration || 0) })}`); if (r.status !== 200) return; const l = parseLrc(await r.text()); if (l.length < 4) return; Object.defineProperty(s, 'lrc', { value: l, configurable: true }); if (now && now !== s) return; found = l; if (now === s) offer(); } catch { /* no lyrics, no fuss */ }
}
// Words that arrive late join the film that is already running.
function offer() { $('lyrics').hidden = false; $('lyrics').setAttribute('aria-pressed', singing); lines = singing ? found : null; if (show) { show.lines = found; show.singing = singing; } }
$('lyrics').onclick = () => { singing = !singing; pref.set('muviz-lyrics', singing ? '1' : '0'); $('lyrics').setAttribute('aria-pressed', singing); lines = singing ? found : null; if (show) show.singing = singing; if (!lines) $('words').className = ''; };
// Only used where the picture itself can't carry the words.
function sing() { let i = -1; while (i + 1 < lines.length && lines[i + 1].t <= clock + .12) i++; const l = lines[i], w = $('words'), on = l && l.w && clock - l.t < 9; if (on && w.textContent !== l.w) w.textContent = l.w; w.className = on ? 'on' : ''; }

// ── Links, and songs kept on the server ──
if (!server) $('or').hidden = true; $('paste').onclick = () => { $('or').hidden = true; $('link').hidden = false; $('url').focus(); };
$('link').onsubmit = async e => { e.preventDefault(); unlock(); const me = ++token; loading('Fetching your song', .05, 'This can take a little while'); try { const r = await fetch('/api/link/', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ url: $('url').value }) }), d = await r.json(); if (me !== token) return; if (!r.ok) throw new Error(d.error); $('url').value = ''; const s = fromServer(d); songs = songs.filter(x => x.id !== s.id); songs.unshift(s); play(s); } catch (x) { if (me === token) { stop(); say(x.message && !/fetch|JSON/i.test(x.message) ? x.message : 'That link could not be opened.'); } } };
const fromServer = d => ({ id: 'server-' + d.id, title: d.title, artist: d.artist || '', duration: d.duration || 0, cover: d.cover || null, url: d.url, remote: true, plays: 0, added: 0 });

let sayT = 0; function say(text, action, fn, ms = 4200) { const s = $('say'); s.replaceChildren(document.createTextNode(text)); if (action) { const b = el('button', '', action); b.onclick = () => { s.className = ''; fn(); }; s.append(b); } s.className = 'on'; clearTimeout(sayT); sayT = setTimeout(() => { s.className = ''; }, ms); }
let depth = 0; addEventListener('dragenter', e => { e.preventDefault(); if (e.dataTransfer?.types.includes('Files')) { depth++; body.classList.add('dragging'); } }); addEventListener('dragover', e => e.preventDefault()); addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; body.classList.remove('dragging'); } }); addEventListener('drop', e => { e.preventDefault(); depth = 0; body.classList.remove('dragging'); add(e.dataTransfer.files); });

(async () => {
  knob(); if (!startEngine()) say('This browser cannot draw the visuals. The music will still play.', null, null, 9000); requestAnimationFrame(t => { last = t; frame(t); });
  await store.ready(); songs = await store.all(); list();
  if (server) try { const r = await fetch('/api/library/'); if (r.ok) { songs.push(...(await r.json()).songs.map(fromServer)); list(); } } catch { /* offline: this device's songs still play */ }
  if (body.dataset.start) { const s = songs.find(x => x.id === 'server-' + body.dataset.start); if (s) play(s); }
})();
