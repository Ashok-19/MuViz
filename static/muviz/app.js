// The player. Add a song, it plays, and the screen belongs to the music.
import { LiveEar } from './listen.js';
import { PALETTES } from './palettes.js';
import { readTags, aacFromMp4, isMp4 } from './tags.js';
import { parseLrc, lengthOf, drift, shift } from './lyrics.js';
import * as store from './store.js';

const $ = id => document.getElementById(id), body = document.body, server = body.dataset.server === '1', MAP_V = 5;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, phone = matchMedia('(pointer: coarse)').matches;
const audio = new Audio(); audio.preload = 'auto'; audio.playsInline = true;
let ear = null, songs = [], now = null, map = null, token = 0, url = null, clock = 0, quietAt = 0, last = 0, lines = null, wake = null, ctx = null, tap = null;

// ── Picture ──
// The painter works in a thread of its own where the browser can do that, and on this page where it can't.
let canvas = $('stage'), filming = false, made = null, post = null, painter = null, handed = false, seen = [2, 2];
const opt = { pixels: phone ? 420000 : 950000, small: phone, calm }, sorry = 'This browser cannot draw the visuals. The music will still play.';
function news(m) {
  if (m.none) { here(); return; } if (m.up) body.classList.add('drawn'); if (m.film) { filming = true; made?.(m.film); }
  if (m.lost || m.broken) { filming = false; made?.(null); }
  if (m.lost || m.broken) { console.error('MuViz: the visuals stopped.', m.broken || 'graphics reset'); say(m.lost ? 'Your graphics card stopped the visuals. The music carries on; reload the page to bring them back.' : 'The visuals ran into a problem on this device. The music carries on.', null, null, 9000); }
}
function startPainter() {
  if (canvas.transferControlToOffscreen && window.Worker) try {
    const w = new Worker(new URL('./paint.js', import.meta.url), { type: 'module' }); let up = false;
    w.onmessage = ({ data }) => { up = up || !!data.up; news(data); }; w.onerror = e => { if (!up) { up = true; w.terminate(); news({ none: true }); } else console.error('MuViz:', e.message); };
    const off = canvas.transferControlToOffscreen(); handed = true; post = m => w.postMessage(m); off.width = seen[0]; off.height = seen[1]; w.postMessage({ canvas: off, opt }, [off]); return;
  } catch (e) { console.warn('MuViz: drawing on the page itself.', e); }
  here();
}
// A canvas that was handed over can't be taken back, so the page draws on a fresh one.
function here() {
  if (handed) { const c = canvas.cloneNode(false); canvas.replaceWith(c); canvas = c; handed = false; touch(c); } post = null; canvas.width = seen[0]; canvas.height = seen[1];
  import('./painter.js').then(({ Painter }) => { painter = new Painter(canvas, opt, news); post = m => painter.on(m); if (now && body.classList.contains('playing')) stageShow(); }).catch(e => { console.warn('MuViz: no visuals.', e); say(sorry, null, null, 9000); });
}
// The film: every song has one of its own, made in a thread of its own. Phones, reduced motion and songs that can't be read ahead keep the
// painter above, and so does any computer on which the film can't be made.
let film = null, cinema = !phone && !calm && !!window.Worker && !!canvas.transferControlToOffscreen;
const send = m => { if (film) film.post(m); else post?.(m); };
function closeFilm() { if (!film) return; film.work.terminate(); film.canvas.remove(); film = null; }
/** Resolves to what was made of the song, or to null when this computer can't do it. */
function openFilm(song) {
  closeFilm(); return new Promise(res => {
    const c = el('canvas', 'film'); c.setAttribute('aria-hidden', 'true'); c.width = seen[0]; c.height = seen[1]; c.style.visibility = 'hidden'; canvas.after(c); let me = null, timer = 0;
    const end = (v, why) => { clearTimeout(timer); if (!v && film === me) { console.warn('MuViz: no film for this song.', why || ''); closeFilm(); } res(v); };
    try {
      const work = new Worker(new URL('./film.js', import.meta.url), { type: 'module' }), off = c.transferControlToOffscreen(); me = film = { work, canvas: c, post: m => work.postMessage(m) }; timer = setTimeout(() => end(null, 'it took too long'), 75000);
      work.onerror = e => end(null, e.message); work.onmessage = ({ data: m }) => {
        if (film !== me) return; if (m.step) step(m.step, m.share); if (m.pace) body.dataset.pace = `${m.pace.rate} a second, ${m.pace.width} x ${m.pace.height}, ${m.pace.by}`; if (m.film) { c.style.visibility = ''; touch(c); filming = true; end(m.film); }
        // Once it has begun, the other painter takes over in the middle of the song.
        if (m.broken || m.slow) { const begun = filming; if (/no graphics card|too slow/.test(m.broken || 'too slow')) cinema = false; end(null, m.broken || 'too slow'); if (begun && now) { filming = false; stageShow(); } }
      }; work.postMessage({ canvas: off, song }, [off]);
    } catch (e) { end(null, e); }
  });
}
function size() { const d = Math.min(devicePixelRatio || 1, 2), k = Math.min(d, 1920 / Math.max(innerWidth, innerHeight)); seen = [Math.max(2, Math.round(innerWidth * k)), Math.max(2, Math.round(innerHeight * k))]; post?.({ size: seen }); film?.post({ size: seen }); drawShape(); }

function frame(ts) {
  requestAnimationFrame(frame); const ms = ts - last; if (ms < 10) return; last = ts; if (document.hidden) return; // 60 to 90 pictures a second are plenty
  const dt = Math.min(.1, Math.max(.001, ms / 1000)), live = !!now && body.classList.contains('playing');
  // currentTime moves in steps on some devices, so run our own clock and lean on it.
  if (live) { const t = audio.currentTime; if (!audio.paused) clock += dt; const e = t - clock; clock = Math.abs(e) > .18 ? t : clock + e * .08; }
  if (film ? filming : post) {
    const paused = live && audio.paused, m = { now: { clock, live, paused, near: live && map ? Math.min(1, Math.max(0, (map.duration - clock) / 1.6)) : 1 } };
    if (live && ear && !film) { ear.update(clock, paused ? .001 : dt); m.heard = { f: ear.f, bands: ear.bands, lines: ear.lines, now: ear.now, frac: ear.frac }; } send(m); if (!film) painter?.paint(ts);
  }
  if (live) { if (!body.classList.contains('quiet')) paintSeek(); if (lines && !filming) sing(); if (quietAt && ts > quietAt && !audio.paused && !seeking) { body.classList.add('quiet'); quietAt = 0; } }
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
let gone = null; const bury = () => { if (gone) { clearTimeout(gone.timer); store.del(gone.s.id); store.del('film|' + gone.s.id); spots.del(gone.s.id); casts.del(gone.s.id); gone = null; } };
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
    const t = readTags(buf || new ArrayBuffer(0), f.name), s = { id, title: t.title, artist: t.artist, cover: t.cover, genre: t.genre, duration: 0, added: stamp - i, plays: 0 };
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
const step = (text, p) => { if (!body.classList.contains('loading')) return; document.querySelector('#wait p').textContent = text; progress(p); };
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

// A song's world grows out of its sound, its words and its cover, and it is the same world every time you play it, each time in another light.
// The choices behind the other songs' worlds are passed along, so that a new one can keep away from all of them.
let again = 0; const spots = store.memo('muviz-worlds', 200), casts = store.memo('muviz-casts', 200);
async function stageShow() {
  const s = now; if (map && cinema) {
    post?.({ now: { clock: 0, live: false, paused: true, near: 1, hidden: true } }); // the other painter rests
    const made = await openFilm({ map, info: { title: s.title, artist: s.artist, again, recipe: await store.get('maps', 'film|' + s.id), others: casts.all().filter(([id]) => id !== s.id).slice(-12).map(([, v]) => v) }, words: { lines: found, on: singing } }); if (now !== s) { closeFilm(); return; }
    if (made) { casts.set(s.id, made.recipe.treatment.cast); if (!again) store.put('maps', 'film|' + s.id, made.recipe); return; }
  }
  closeFilm(); const genes = spots.get(s.id), others = spots.all().filter(([id]) => id !== s.id).slice(-30).map(([, v]) => v); ear = map ? null : new LiveEar(tap, ctx.sampleRate); if (!post) return;
  const done = new Promise(res => { made = v => { made = null; if (v && now === s) spots.set(s.id, v.genes); res(); }; setTimeout(res, 9000); });
  post({ song: { map, info: { title: s.title, artist: s.artist, genre: s.genre, hues: s.hues, words: (s.lrc || []).map(l => l.w).join(' '), theme: (s.plays || 0) + again, genes, others }, words: { lines: found, on: singing } } }); await done;
}

async function play(s, buf) {
  const me = ++token; unlock(); ctx?.resume?.(); if (awake) audio.pause(); lines = null; tell('look'); $('words').className = ''; $('title').className = '';
  now = null; map = null; ear = null; found = null; again = 0; filming = false; closeFilm(); post?.({ idle: 'wait' }); loading(s.title, .04); const heard = words(s);
  let file; try {
    if (s.remote) { file = await store.get('files', s.id); if (!file) { const r = await fetch(s.url); if (!r.ok) throw new Error('gone'); file = await r.blob(); store.put('files', s.id, file); } } else file = await store.get('files', s.id);
    if (!file) throw new Error('gone');
  } catch { if (me === token) { stop(); say(s.remote ? 'That song is no longer on the server.' : 'That song is no longer on this device. Add it again to play it.'); } return; }
  if (me !== token) return; let m = null; const known = await store.get('maps', s.id); if (known?.k === MAP_V) m = known.m;
  if (!m) try {
    if (file.size > BIG) throw new Error('long'); buf ??= await file.arrayBuffer(); if (buf.byteLength > 90e6 && !isMp4(new Uint8Array(buf))) throw new Error('long'); progress(.1); const ab = await decode(buf); if (me !== token) return; if (ab.duration > 1500) throw new Error('long'); progress(.35);
    m = await study(ab); store.put('maps', s.id, { k: MAP_V, m });
  } catch (e) { console.warn('MuViz: playing without reading ahead.', e); m = null; }
  if (me !== token) return; s.hues ??= await hues(s); await Promise.race([heard, new Promise(r => setTimeout(r, 1500))]); if (me !== token) return;
  if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(file); map = m; now = s; if (m) { const met = Math.abs((s.duration || 0) - m.duration) < 3; s.duration = m.duration;
    // The first question was asked by name alone. Now that the length is known, the words of just this recording are better than those of another.
    if (!met && server && !(found && Math.abs((s.lrcLength || 0) - m.duration) < 1.6)) { const was = [s.lrc, s.lrcLength]; delete s.lrc; delete s.lrcLength; delete s.off; found = null; await Promise.race([words(s, true), new Promise(r => setTimeout(r, 4000))]); if (me !== token) return; if (!s.lrc && was[0]) { Object.defineProperty(s, 'lrc', { value: was[0], configurable: true }); Object.defineProperty(s, 'lrcLength', { value: was[1], configurable: true }); found = s.lrc; tell('have'); } }
    if (found && s.off === undefined) fit(s); } else if (!found) heard.then(() => { if (me === token && !found) tell('none'); });
  audio.src = url; if (!m && !listenLive()) { unplayable(s); return; }
  clock = 0; progress(1); await stageShow(); if (me !== token) return;
  try { await audio.play(); if (me === token) began(); } catch (e) {
    if (me !== token) return;
    if (e.name === 'NotAllowedError') { document.querySelector('#wait p').textContent = s.artist || 'Ready'; document.querySelector('#wait .bar').hidden = true; const b = $('start'); b.hidden = false; b.focus(); b.onclick = () => { ctx?.resume(); audio.play().then(began).catch(() => unplayable(s)); }; }
    else if (e.name !== 'AbortError') unplayable(s);
  }
}
function unplayable(s) { stop(); if (!s.plays && !s.remote) { songs = songs.filter(x => x !== s); store.del(s.id); spots.del(s.id); list(); } say('This browser could not play that file.'); }
function listenLive() { try { if (!tap) { ctx = new (window.AudioContext || window.webkitAudioContext)(); tap = ctx.createAnalyser(); const src = ctx.createMediaElementSource(audio); src.connect(tap); tap.connect(ctx.destination); } ctx.resume(); return true; } catch { return false; } }

function began() {
  awake = true; const s = now; s.plays = (s.plays || 0) + 1; if (!s.remote) store.put('songs', s.id, s); body.classList.remove('loading'); body.classList.add('playing', 'quiet'); quietAt = 0;
  for (const p of ['title', 'name']) { $(p).querySelector('b').textContent = s.title; $(p).querySelector('i').textContent = s.artist; } if (!filming) { $('title').className = 'on'; setTimeout(() => { if (now === s) $('title').className = ''; }, 4200); }
  if (state === 'look' && !server) tell('none'); $('next').hidden = songs.length < 2; document.title = s.title + (s.artist ? ` · ${s.artist}` : ''); drawShape(); keepAwake(); if (found) offer();
  if ('mediaSession' in navigator) { const a = coverUrl(s); navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, artwork: a ? [{ src: a }] : [] }); }
}
function stop() { token++; audio.pause(); now = null; map = null; lines = null; clock = 0; ear = null; filming = false; made?.(null); closeFilm(); body.classList.remove('playing', 'loading', 'quiet'); $('title').className = $('words').className = ''; post?.({ idle: 'home' }); document.title = 'MuViz'; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); wake?.release?.().catch(() => {}); wake = null; list(); }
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
function touch(c) { c.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') { if (body.classList.contains('quiet')) stir(3600); else { body.classList.add('quiet'); quietAt = 0; } } else toggle(); }); c.addEventListener('dblclick', () => { if (FS && now) full(); }); } touch(canvas);
$('deck').addEventListener('pointerdown', () => stir(4000)); $('deck').addEventListener('focusin', () => stir(5000));
addEventListener('keydown', e => {
  if (e.key === 'Escape' && body.classList.contains('loading')) { stop(); return; }
  if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey || !now) return; const k = e.key.toLowerCase();
  if (k === ' ' && e.target.tagName === 'BUTTON') return; const jump = d => { audio.currentTime = Math.max(0, Math.min((audio.duration || 1e9) - .2, audio.currentTime + d)); stir(); };
  const act = { ' ': toggle, k: toggle, arrowright: () => jump(5), arrowleft: () => jump(-5), arrowup: () => { audio.volume = Math.min(1, audio.volume + .06); }, arrowdown: () => { audio.volume = Math.max(0, audio.volume - .06); }, f: () => FS && full(), m: () => { audio.muted = !audio.muted; }, l: () => $('lyrics').click(), n: () => { again++; if (film) { const t = clock; audio.pause(); body.classList.add('loading'); step('Making another film', 0); stageShow().then(() => { body.classList.remove('loading'); audio.currentTime = t; audio.play().catch(() => {}); }); } else stageShow(); }, escape: () => { if (!document.fullscreenElement) stop(); } }[k]; if (act) { e.preventDefault(); act(); }
});
if ('mediaSession' in navigator) for (const [a, f] of [['play', () => audio.play()], ['pause', () => audio.pause()], ['nexttrack', next], ['seekto', d => { audio.currentTime = d.seekTime; }]]) try { navigator.mediaSession.setActionHandler(a, f); } catch { /* not offered here */ }
document.addEventListener('visibilitychange', () => { send({ now: { clock, live: !!now, paused: audio.paused, near: 1, hidden: document.hidden } }); if (!document.hidden) { last = performance.now(); if (now && !audio.paused) keepAwake(); } });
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

// ── Lyrics: part of the picture whenever properly timed ones exist, unless you turn them off ──
const pref = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* fine */ } } }; let found = null, singing = pref.get('muviz-words') !== 'off';
let state = 'look', asked = 0;
/** The Lyrics button is always there, and always says where things stand. */
function tell(to) { state = to; const b = $('lyrics'); b.dataset.state = to; b.setAttribute('aria-pressed', to === 'have' && singing); b.querySelector('span').textContent = to === 'none' ? 'No lyrics' : 'Lyrics'; b.setAttribute('aria-label', to === 'have' ? 'Lyrics' : to === 'none' ? 'No lyrics found for this song' : 'Looking for lyrics'); }
/** once: the song's length is known by now, which finds the right recording more often than its name alone. */
async function words(s, again = false) {
  const me = ++asked, over = v => { if (me === asked && (!now || now === s)) tell(v); }; if (s.lrc) { found = s.lrc; over('have'); return; } if (!server) { over('none'); return; }
  try {
    const r = await fetch(`/api/lyrics/?${new URLSearchParams({ title: s.title, artist: s.artist, duration: Math.round(s.duration || 0) })}`), text = r.status === 200 ? await r.text() : '', l = parseLrc(text);
    if (l.length < 4) { if (again || s.duration) over('none'); return; } Object.defineProperty(s, 'lrc', { value: l, configurable: true }); Object.defineProperty(s, 'lrcLength', { value: lengthOf(text), configurable: true }); if (now && now !== s) return; found = l; over('have'); if (map && now === s) fit(s); if (now === s && found) offer();
  } catch { over('none'); }
}
// Another recording of the same song can start earlier or later: move the words to where the voice is.
function fit(s) { if (!map || !s.lrc) return; if (s.off === undefined) { const d = drift(s.lrc, map, s.lrcLength); Object.defineProperty(s, 'off', { value: d.lost ? null : d.by, configurable: true }); } found = s.off === null ? null : shift(s.lrc, s.off); if (!found) { lines = null; tell('none'); } }
// Words that arrive late join the world that is already there.
function offer() { tell('have'); lines = singing ? found : null; send({ words: { lines: found, on: singing } }); }
$('lyrics').onclick = () => {
  if (state === 'look') { say('Still looking for this song’s lyrics.'); return; } if (state === 'none') { const s = now; say('No timed lyrics were found for this song.', server && s ? 'Look again' : null, () => { tell('look'); words(s, true); }, 5200); return; }
  singing = !singing; pref.set('muviz-words', singing ? 'on' : 'off'); tell('have'); lines = singing ? found : null; send({ words: { on: singing } }); if (!lines) $('words').className = '';
};
// Only used where the picture itself can't carry the words.
function sing() { let i = -1; while (i + 1 < lines.length && lines[i + 1].t <= clock + .12) i++; const l = lines[i], w = $('words'), on = l && l.w && clock - l.t < 9; if (on && w.textContent !== l.w) w.textContent = l.w; w.className = on ? 'on' : ''; }

// ── Links, and songs kept on the server ──
if (!server) $('or').hidden = true; $('paste').onclick = () => { $('or').hidden = true; $('link').hidden = false; $('url').focus(); };
$('link').onsubmit = async e => { e.preventDefault(); unlock(); const me = ++token; loading('Fetching your song', .05, 'This can take a little while'); try { const r = await fetch('/api/link/', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ url: $('url').value }) }), d = await r.json(); if (me !== token) return; if (!r.ok) throw new Error(d.error); $('url').value = ''; const s = fromServer(d); songs = songs.filter(x => x.id !== s.id); songs.unshift(s); play(s); } catch (x) { if (me === token) { stop(); say(x.message && !/fetch|JSON/i.test(x.message) ? x.message : 'That link could not be opened.'); } } };
const fromServer = d => ({ id: 'server-' + d.id, title: d.title, artist: d.artist || '', duration: d.duration || 0, cover: d.cover || null, url: d.url, remote: true, plays: 0, added: 0 });

let sayT = 0; function say(text, action, fn, ms = 4200) { const s = $('say'); s.replaceChildren(document.createTextNode(text)); if (action) { const b = el('button', '', action); b.onclick = () => { s.className = ''; fn(); }; s.append(b); } s.className = 'on'; clearTimeout(sayT); sayT = setTimeout(() => { s.className = ''; }, ms); }
let depth = 0; addEventListener('dragenter', e => { e.preventDefault(); if (e.dataTransfer?.types.includes('Files')) { depth++; body.classList.add('dragging'); } }); addEventListener('dragover', e => e.preventDefault()); addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; body.classList.remove('dragging'); } }); addEventListener('drop', e => { e.preventDefault(); depth = 0; body.classList.remove('dragging'); add(e.dataTransfer.files); });

(async () => {
  knob(); size(); document.documentElement.dataset.ready = '1'; setTimeout(startPainter, 30); requestAnimationFrame(t => { last = t; frame(t); });
  await store.ready(); songs = await store.all(); list();
  if (server) try { const r = await fetch('/api/library/'); if (r.ok) { songs.push(...(await r.json()).songs.map(fromServer)); list(); } } catch { /* offline: this device's songs still play */ }
  if (body.dataset.start) { const s = songs.find(x => x.id === 'server-' + body.dataset.start); if (s) play(s); }
})();
