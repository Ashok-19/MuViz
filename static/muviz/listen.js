// What the music is doing at this very moment, for the visuals.
// SongEar reads the map made by analyse.js. LiveEar listens as it plays, for streams that can't be read ahead.
import { BANDS } from './analyse.js';

export const ROWS = 256, PER_SEC = 20, PAST = 80; // the window of time the shaders can see: 4 s back, 8.8 s ahead
export const CURVES = ['level', 'low', 'kick', 'snare', 'hat', 'voice', 'melody', 'tension'];
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const ss = x => x * x * (3 - 2 * x);

function blank() {
  return { t: 0, level: 0, slow: 0, low: 0, kick: 0, snare: 0, hat: 0, voice: 0, melody: .5, air: .5, tension: 0, flow: 0, beat: 0, beatPhase: 0, bar: 0, barPhase: 0, bpm: 110, drop: 0, sinceDrop: 99, toDrop: 99, energy: .5, section: 0, sectionT: 0, sectionLife: 0 };
}

// Drum rolls and double kicks stay visible but stop flashing the whole picture: never more than about three full hits a second.
function gentle(map) {
  const hits = [...Array.from(map.kickTimes, t => [t, 'kick']), ...Array.from(map.snareTimes, t => [t, 'snare'])].sort((a, b) => a[0] - b[0]), out = { kick: map.curves.kick.slice(), snare: map.curves.snare.slice() }; let full = -9;
  const soft = { kick: [], snare: [] }; for (const [t, k] of hits) { const near = t - full < .3 && t - full > .03; if (!near) full = t; soft[k].push([t, near ? .38 : 1]); }
  for (const k of ['kick', 'snare']) soft[k].forEach(([t, w], i) => { if (w === 1) return; const a = Math.max(0, Math.round(t * map.rate) - 1), b = Math.min(map.frames, Math.round((soft[k][i + 1]?.[0] ?? t + 1) * map.rate) - 1), before = out[k][Math.max(0, a - 1)]; for (let j = a; j < b; j++) out[k][j] = Math.max(out[k][j] * w, Math.min(out[k][j], before * Math.exp(-(j - a) / map.rate / .16))); });
  return out;
}

export class SongEar {
  constructor(map) {
    this.map = map; this.f = blank(); this.bands = new Uint8Array(BANDS * ROWS); this.lines = new Float32Array(ROWS * CURVES.length); this.now = new Float32Array(BANDS); this.frac = 0;
    this.curves = { ...map.curves, ...gentle(map) }; this.half = map.bpm > 150 ? 2 : 1;
    this.live = false; this.bi = 0; this.ba = 0; this.last = -1;
  }
  curve(name, t) {
    const a = this.curves[name], x = clamp(t * this.map.rate, 0, a.length - 1.001), i = x | 0, k = x - i;
    return a[i] * (1 - k) + (a[i + 1] ?? a[i]) * k;
  }
  // Index of the last mark at or before t, remembered between frames.
  find(list, t, hint) { let i = Math.min(hint, list.length - 1); if (list[i] > t || i < 0) i = 0; while (i + 1 < list.length && list[i + 1] <= t) i++; return i; }
  sectionAt(t) { const s = this.map.sections; let i = 0; while (i + 1 < s.length && s[i + 1].start <= t) i++; return i; }
  update(t, dt) {
    const m = this.map, f = this.f; f.t = t; f.dt = dt;
    for (const c of ['level', 'slow', 'low', 'kick', 'snare', 'hat', 'voice', 'melody', 'air', 'tension', 'flow']) f[c] = this.curve(c, t);
    const b = this.bi = this.find(m.beats, t, this.bi), b0 = m.beats[b] ?? 0, b1 = m.beats[b + 1] ?? b0 + 60 / m.bpm;
    f.beatPhase = clamp((t - b0) / Math.max(.05, b1 - b0)); f.beat = b + f.beatPhase; f.bpm = m.bpm;
    if (this.half === 2) { f.beat /= 2; f.beatPhase = f.beat - Math.floor(f.beat); } // very fast songs are felt, and shown, at half time
    const r = this.ba = this.find(m.bars, t, this.ba), r0 = m.bars[r] ?? 0, r1 = m.bars[r + 1] ?? r0 + 240 / m.bpm;
    f.barPhase = clamp((t - r0) / Math.max(.05, r1 - r0)); f.bar = r + f.barPhase;
    f.sinceDrop = 99; f.toDrop = 99; let power = 1;
    for (const d of m.drops) { if (d.t <= t) { f.sinceDrop = t - d.t; power = d.s; } else { f.toDrop = d.t - t; break; } }
    f.drop = power * Math.exp(-f.sinceDrop * .9);
    const s = this.sectionAt(t), S = m.sections[s]; f.section = s; f.sectionT = t - S.start; f.sectionLife = clamp(f.sectionT / Math.max(.1, S.end - S.start));
    // Energy glides between sections, but jumps on a drop.
    const P = m.sections[s - 1], g = S.drop || !P ? 1 : ss(clamp(f.sectionT / 2)); f.energy = (P ? P.energy : S.energy) * (1 - g) + S.energy * g;
    const q = t * PER_SEC, base = Math.floor(q); this.frac = q - base;
    if (base !== this.last) {
      this.last = base; const step = m.rate / PER_SEC;
      for (let y = 0; y < ROWS; y++) {
        const i = Math.round((base + y - PAST) * step), ok = i >= 0 && i < m.frames;
        for (let k = 0; k < BANDS; k++) this.bands[y * BANDS + k] = ok ? m.spec[i * BANDS + k] : 0;
        for (let c = 0; c < CURVES.length; c++) this.lines[c * ROWS + y] = ok ? this.curves[CURVES[c]][i] : c === 6 ? .5 : 0;
      }
    }
    const i = clamp(Math.round(t * m.rate), 0, m.frames - 1) * BANDS, up = 1 - Math.exp(-dt * 30), dn = 1 - Math.exp(-dt * 7);
    for (let k = 0; k < BANDS; k++) { const v = m.spec[i + k] / 212; this.now[k] += (v - this.now[k]) * (v > this.now[k] ? up : dn); }
    return f;
  }
}

/** The same picture of the moment, worked out as the song plays. No looking ahead, so it only reacts. */
export class LiveEar {
  constructor(analyser, rate) {
    analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0; this.a = analyser; this.rate = rate; this.f = blank(); this.live = true;
    this.db = new Float32Array(analyser.frequencyBinCount); this.now = new Float32Array(BANDS); this.bands = new Uint8Array(BANDS * ROWS); this.lines = new Float32Array(ROWS * CURVES.length).fill(0); this.frac = 0;
    this.raw = new Float32Array(BANDS); this.prev = new Float32Array(BANDS); this.peak = 2; this.mean = { k: .1, s: .1, h: .1 }; this.tick = 0; this.lastKick = -1; this.gaps = []; this.long = .4;
  }
  update(t, dt) {
    const f = this.f, a = this.a; dt = Math.min(dt, .1); a.getFloatFrequencyData(this.db); const hz = this.rate / a.fftSize;
    let lv = 0, lo = 0, dk = 0, dsn = 0, dh = 0, cen = 0, vo = 0, vp = 0, vb = 0;
    for (let k = 0; k < BANDS; k++) {
      const i0 = 38 * Math.pow(276, k / BANDS) / hz, i1 = Math.max(i0 + 1, 38 * Math.pow(276, (k + 1) / BANDS) / hz); let v = -140; for (let i = i0 | 0; i < i1; i++) if (this.db[i] > v) v = this.db[i];
      const x = clamp((v + 88 + k * .55) / 62, 0, 1.3), d = Math.max(0, x - this.prev[k]); this.prev[k] = x; this.raw[k] = x; lv += x; cen += x * k;
      if (k < 9) { lo += x; dk += d; } else if (k > 28 && k < 40) dsn += d; else if (k >= 40) dh += d; if (k > 12 && k < 29) { vo += x; if (x > vp) { vp = x; vb = k; } }
    }
    this.peak += (Math.max(lv, 6) - this.peak) * (lv > this.peak ? .2 : 1 - Math.exp(-dt / 12)); const g = 1 / this.peak * BANDS * .8;
    const env = (cur, v, up, dn) => cur + (v - cur) * (1 - Math.exp(-dt / (v > cur ? up : dn)));
    const hit = (key, d, cur, fall) => { const m = this.mean, on = d > m[key] * 2.2 + .25; m[key] += (d - m[key]) * (1 - Math.exp(-dt * 1.5)); return [Math.max(cur * Math.exp(-dt / fall), on ? clamp(d / (m[key] * 6 + .5), .3, 1) : 0), on]; };
    const level = clamp(Math.pow(lv * g / BANDS, 1.7)); f.level = env(f.level, level, .03, .2); f.slow = env(f.slow, level, .5, .9); f.low = env(f.low, clamp(lo * g / 9 - .15), .02, .2); this.long += (f.slow - this.long) * dt / 14;
    let k; [f.kick, k] = hit('k', dk, f.kick, .16); f.snare = hit('s', dsn, f.snare, .13)[0]; f.hat = hit('h', dh, f.hat, .06)[0];
    f.voice = env(f.voice, clamp((vp * 16 / Math.max(vo, .5) - 1.2) * 1.6) * level, .06, .3); f.melody = env(f.melody, clamp((vb - 12) / 17), .08, .08); f.air = env(f.air, lv ? clamp(cen / lv / BANDS * 1.8 - .3) : .3, .1, .3);
    if (k && t - this.lastKick > .24) { const d = t - this.lastKick; this.lastKick = t; if (d < 1.5) { this.gaps.push(d); if (this.gaps.length > 14) this.gaps.shift(); let b = 60 / this.gaps.slice().sort((x, y) => x - y)[this.gaps.length >> 1]; while (b < 75) b *= 2; while (b > 170) b /= 2; f.bpm += (b - f.bpm) * .2; } const e = f.beat - Math.round(f.beat); f.beat -= e * .35; }
    f.beat += dt * f.bpm / 60; f.beatPhase = f.beat - Math.floor(f.beat); f.bar = f.beat / 4; f.barPhase = f.bar - Math.floor(f.bar);
    f.flow += dt * (.12 + .95 * f.slow * f.slow + .35 * f.low * f.slow + f.kick * .45); f.t = t; f.dt = dt; f.energy = clamp(f.slow * 1.1); f.sectionT += dt;
    f.sinceDrop += dt; if (f.slow > this.long + .22 && f.low > .5 && f.sinceDrop > 14) f.sinceDrop = 0; f.drop = Math.exp(-f.sinceDrop * .9); f.toDrop = 99; f.tension = 0;
    this.tick += dt * PER_SEC; while (this.tick >= 1) {
      this.tick -= 1; const at = PAST; this.bands.copyWithin(0, BANDS, BANDS * (at + 1)); for (let i = 0; i < BANDS; i++) this.bands[at * BANDS + i] = clamp(this.now[i] / 1.2) * 255;
      for (let y = at + 1; y < ROWS; y++) for (let i = 0; i < BANDS; i++) this.bands[y * BANDS + i] = this.bands[Math.max(0, at - (y - at) % at) * BANDS + i]; // the road ahead mirrors what was just heard
      CURVES.forEach((c, r) => { const o = r * ROWS; this.lines.copyWithin(o, o + 1, o + at + 1); this.lines.fill(f[c], o + at, o + ROWS); });
    }
    this.frac = this.tick; for (let i = 0; i < BANDS; i++) this.now[i] = env(this.now[i], clamp(Math.pow(this.raw[i] * g, 2) * .9, 0, 1.2), .03, .15);
    return f;
  }
}

/** What a LiveEar on the page has heard, carried over to where the pictures are drawn. */
export class HeardEar {
  constructor() { this.f = blank(); this.live = true; this.bands = new Uint8Array(BANDS * ROWS); this.lines = new Float32Array(ROWS * CURVES.length); this.now = new Float32Array(BANDS); this.frac = 0; }
  take(h) { Object.assign(this, h); }
  update() { return this.f; }
}

/** A slow breath for the moments with no music: the welcome screen, and while a song is being read. */
export class IdleEar {
  constructor() { this.f = blank(); this.bands = new Uint8Array(BANDS * ROWS).fill(40); this.lines = new Float32Array(ROWS * CURVES.length).fill(.25); this.now = new Float32Array(BANDS).fill(.2); this.frac = 0; this.t = 40; }
  update(_, dt) {
    const f = this.f, t = this.t += dt, s = Math.sin; Object.assign(f, { t, dt, level: .4 + .1 * s(t * .4), slow: .42 + .08 * s(t * .23), low: .3 + .16 * s(t * .5), hat: Math.max(0, s(t * 1.7)) * .25, voice: .4 + .3 * s(t * .31), melody: .5 + .3 * s(t * .37), air: .5, energy: .35, flow: f.flow + dt * .24, beat: f.beat + dt * .55, bar: f.bar + dt * .14 });
    f.beatPhase = f.beat % 1; f.barPhase = f.bar % 1; return f;
  }
}
