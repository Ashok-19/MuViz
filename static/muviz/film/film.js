// Writes a film for one song. The song is a road: every moment of it has a place, so a lamp stands where the
// beat falls, a tunnel is as long as the build-up, and the drop is the way out into the open.
// Nothing cuts. The picture changes because you have travelled somewhere else.
import { dice, clamp, mix, ss, lch } from './tools.js';
import { SETTINGS, SCHEMES, choose, words, capital } from './settings.js';
import { dotsOf } from './emblems.js';
import { Land } from './land.js';

const HZ = 30, palette = S => Object.fromEntries(['shadow', 'haze', 'key', 'accent', 'second', 'glow', 'window', 'dawn'].map(k => [k, lch(...S[k])])), tint = (a, b, k) => Object.fromEntries(Object.keys(a).map(n => [n, a[n].map((x, i) => mix(x, b[n][i], k))]));

export class Film {
  /** map: the whole song, read by analyse.js. info: title, artist, words (all lyric text, only for its mood), hues from the cover. */
  constructor(map, info = {}) {
    this.map = map; this.info = info; this.seed = info.seed || 1; this.rnd = dice(this.seed); this.dur = map.duration;
    const pick = choose(map, info, this.rnd); this.id = pick.id; this.set = { ...SETTINGS[pick.id], ...SETTINGS[pick.id].takes?.[pick.colour] }; this.colour = pick.colour; this.emblem = pick.emblem;
    this.colours(pick); this.parts(); this.acts(); this.travel(); this.road(); this.camera(); this.land = new Land(this); this.letters(); this.set.build(this, this.land); this.sign(); this.land.done();
  }
  /** The song's name, its words and its sign, drawn once for all the places they appear. */
  letters() {
    const i = this.info, T = this.set.type || {}, full = (i.title || '').replace(/\(.*?\)/g, '').trim(), W = words(i), up = T.caps ? capital : x => x, all = this.land.letters([{ t: up(full || 'MuViz') }, { pic: this.emblem }, ...W.map(w => ({ t: capital(w) })), ...W.filter(w => capital(w) === w.toUpperCase() && w.length < 12).map(w => ({ t: capital(w), stack: true }))], T.font);
    this.titleRect = full ? all[0] : null; this.mark = all[1]; this.flat = all.length ? [all[0], ...all.slice(2, 2 + W.length)] : []; this.signs = all.length ? [all[0], ...all.slice(2 + W.length)] : []; if (this.signs.length < 2) this.signs = this.flat; this.dots = dotsOf(this.emblem, 230, dice(this.seed + 5));
  }
  /** The song's own sign stands where the big moments are, and you go through it. */
  sign() { const L = this.land, m = this.mark; if (!m) return; const size = { palace: 7, velvet: 7, stage: 7.5, forest: 7, garden: 6.5 }[this.id] || 11, seen = []; for (const p of this.places) if (p.kind === 'peak' && (p.drop || p.jump > .12 || !seen.length)) { const s = this.at(p.a + 2.6) + 14; if (seen.some(q => Math.abs(q - s) < 160)) continue; seen.push(s); L.put('sheet', 19, 0, size * .42, s, [size, size, 1], 0, [m.u0, m.v0, m.u1, m.v1]); L.light(0, size * .8, s - 2.5, { hue: 1, power: 150, chan: 1, reach: 34, down: 0, size: .01, glow: 0 }); } this.stands = seen; }
  /** Three light sources and two darks. The shadows stay the same all night; the lamps and the accent carry the song. */
  colours({ scheme }) {
    const r = this.rnd, S = scheme; this.scheme = S;     this.pal = palette(S); this.turn = r();
  }
  /** Song parts become places. */
  parts() {
    const m = this.map, P = this.places = [], bar = 60 / m.bpm * m.metre; let calm = 0, mid = 0, peak = 0;
    // Loud and quiet are judged within the song: every song has its own peak and its own hush, and later choruses are a little bigger than the first.
    const rank = s => m.sections.reduce((a, q) => a + (q.energy < s.energy ? 1 : q === s ? .5 : q.energy === s.energy ? .5 : 0) * (q.end - q.start), 0) / this.dur, feel = m.sections.map(s => clamp(mix(s.energy, rank(s), .6) + .1 * (s.start / this.dur - .5)));
    m.sections.forEach((s, i) => {
      const next = m.sections[i + 1], prev = m.sections[i - 1], e = s.drop ? Math.max(.68, feel[i]) : feel[i], up = next ? feel[i + 1] - e : 0; let kind = e < .3 ? 'open' : e < .62 ? 'street' : 'peak'; if (i === m.sections.length - 1 && e < .55 && i) kind = 'end'; if (i === 0 && e < .5) kind = 'start';
      const p = { a: s.start, b: s.end, kind, e, s, drop: !!s.drop, n: kind === 'open' ? calm++ : kind === 'peak' ? peak++ : mid++, label: s.label };
      // The way into a drop is closed in: as long as the build-up when there is one, a short dark passage when there is not.
      if (next && (next.drop || up > .3)) { const room = p.b - p.a, want = next.drop && s.build ? clamp(p.b - s.build, 1.5, room * .7) : next.drop ? Math.min(room * .4, Math.max(1.6, bar)) : Math.min(room * .3, .9); const t = p.b - want; P.push({ ...p, b: t }); P.push({ ...p, a: t, kind: want > 1.2 ? 'inside' : 'under', drop: false, into: feel[i + 1], build: s.build && next.drop }); } else P.push(p);
      if (prev) p.jump = e - feel[i - 1];
    });
    // A part that comes back brings its own district back with it.
    const known = {}; let c = 0; for (const p of P) p.look = p.kind === 'peak' || p.kind === 'street' ? known[p.label] ??= c++ : 0;
    this.peakE = Math.max(...P.map(p => p.e));
  }
  /** A song is a journey in three acts: where you start, somewhere you didn't expect in the middle, and the way home, which is
   *  never quite the same as before. The light changes while you are under a roof, or in a quiet moment, never on a beat. */
  acts() {
    const P = this.places, S = this.set, D = this.dur, cut = (u, from) => { let best = -1, at = .17; for (let i = from; i < P.length; i++) { const p = P[i], roof = p.kind === 'inside' || p.kind === 'under', d = Math.abs(p.a / D - u) * (roof ? .5 : p.kind === 'open' ? .7 : 1); if (d < at) { at = d; best = i; } } return best; }, one = D > 60 ? cut(.36, 1) : -1, two = one > 0 ? cut(.70, one + 1) : -1; P.forEach((p, i) => { p.act = two > 0 && i >= two ? 2 : one > 0 && i >= one ? 1 : 0; });
    const base = { stars: S.sky === 3 ? .3 : S.sky > .5 ? 1 : 0, cloud: S.sky === 3 ? .85 : S.sky === 2 ? .35 : 1, aurora: S.sky === 2 ? 1 : 0, fog: S.fog, exposure: S.exposure || 1, rain: S.rain || 0, moon: { at: [-.35, .3, 1], c: [.75, .85, 1], r: .02, k: 0, ...S.moon }, dim: 1 };
    this.airs = [0, 1, 2].map(i => { const a = (S.acts || [])[i] || {}, other = [].concat(a.scheme || []).find(k => k !== this.colour), pal = other ? tint(this.pal, palette(SCHEMES[other]), a.mix ?? 1) : this.pal; return { ...base, ...a, moon: { ...base.moon, ...a.moon }, pal }; });
  }
  /** Sky, colours and weather at this moment. */
  air(t) {
    const P = this.places; let i = 0; while (i + 1 < P.length && P[i + 1].a <= t + .4) i++; let j = i; while (j > 0 && P[j].act === P[j - 1].act) j--; const A = this.airs[P[i].act]; if (!j) return { ...A, bits: A.bits || this.set.bits, rise: 1 }; const u = t + .4 - P[j].a, k = ss(0, 3.4, u); if (k >= 1) return { ...A, bits: A.bits || this.set.bits, rise: 1 };
    const B = this.airs[P[j - 1].act], m = (a, b) => typeof a === 'number' ? mix(a, b, k) : a.map((x, n) => mix(x, b[n], k)), o = {}; for (const n of ['stars', 'cloud', 'aurora', 'fog', 'exposure', 'rain']) o[n] = m(B[n], A[n]); o.moon = { at: m(B.moon.at, A.moon.at), c: m(B.moon.c, A.moon.c), r: m(B.moon.r, A.moon.r), k: B.moon.k * A.moon.k ? m(B.moon.k, A.moon.k) : k < .5 ? B.moon.k * (1 - 2 * k) : A.moon.k * (2 * k - 1) }; o.pal = tint(B.pal, A.pal, k);
    return { ...A, ...o, bits: (k < .5 ? B : A).bits || this.set.bits, rise: Math.abs(2 * k - 1) };
  }
  placeAt(t) { const P = this.places; let i = 0; while (i + 1 < P.length && P[i + 1].a <= t) i++; return P[i]; }
  curve(name, t) { const a = this.map.curves[name], x = clamp(t * this.map.rate, 0, Math.max(0, a.length - 1.001)), i = x | 0; return a[i] * (1 - x + i) + (a[i + 1] ?? a[i]) * (x - i); }
  /** How far you have come at every moment. Kicks push, drops launch, breakdowns drift. */
  travel() {
    const n = this.n = Math.ceil((this.dur + 12) * HZ), S = this.S = new Float32Array(n), E = this.E = new Float32Array(n), V = this.V = new Float32Array(n), [lo, hi] = this.set.pace, tempo = clamp((this.map.bpm - 70) / 90) * .3 + .85; let v = lo * .6, s = 0, e = 0, boost = 0;
    for (let i = 0; i < n; i++) {
      const t = i / HZ, p = this.placeAt(t), drop = p.drop && t - p.a < 1 / HZ; const k = (p.e - .15) / .75, goal = mix(lo, hi, Math.pow(clamp(k), 1.15)) * tempo * (p.build ? 1 + .5 * (t - p.a) / (p.b - p.a) : 1) * (t > this.dur - 3 ? .5 : 1); if (drop) { v = Math.max(v, goal * .9); boost = 1; }
      v += (goal - v) * (1 - Math.exp(-1 / HZ / (goal > v ? .7 : 1.3))); boost *= Math.exp(-1 / HZ / 1.1); e += (p.e - e) * (1 - Math.exp(-1 / HZ / (p.e > e ? .5 : 1.2)));
      const kick = t < this.dur ? this.curve('kick', t) : 0, now = v * (1 + .22 * kick * clamp(e * 1.4) + .55 * boost); S[i] = s; V[i] = now; E[i] = e; s += now / HZ;
    }
    this.length = s;
  }
  sample(a, t) { const x = clamp(t * HZ, 0, this.n - 1.001), i = x | 0; return a[i] * (1 - x + i) + a[i + 1] * (x - i); }
  at(t) { return t < 0 ? t * this.V[0] : this.sample(this.S, t); }
  timeAt(s) { let a = 0, b = this.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.S[m] <= s) a = m; else b = m; } return (a + clamp((s - this.S[a]) / Math.max(1e-4, this.S[b] - this.S[a]))) / HZ; }
  /** The line of the road: long bends and slow rises, as sums of sines so that shaders can bend the world the same way. */
  road() { const r = this.rnd, [A, B] = this.set.bends; this.way = [[A * (.8 + .4 * r()), 1 / (190 + 60 * r()), r() * 6.28], [A * .26, 1 / (83 + 20 * r()), r() * 6.28], [B, 1 / (150 + 60 * r()), r() * 6.28]]; }
  wx(z) { const [a, b] = this.way; return a[0] * Math.sin(z * a[1] + a[2]) + b[0] * Math.sin(z * b[1] + b[2]); }
  wy(z) { const c = this.way[2]; return c[0] * Math.sin(z * c[1] + c[2]); }
  /** One camera for the whole song. It climbs, sinks and leans, but it never blinks. */
  camera() {
    const n = this.n, keys = ['h', 'd', 'x', 'tilt', 'fov'], T = {}, now = {}, vel = {}, shots = this.set.shots; for (const k of keys) T[k] = this['c_' + k] = new Float32Array(n);
    const turn = {}; const shot = p => { if (p.shot) return p.shot; const list = shots[p.kind] || shots.street, i = turn[p.kind] = (turn[p.kind] ?? Math.floor(this.rnd() * list.length)) + 1; return p.shot = list[i % list.length]; };
    // Long parts drift from one position to another halfway.
    const beats = []; for (const p of this.places) { const L = p.b - p.a, m = p.kind === 'inside' || p.kind === 'under' ? 1 : Math.max(1, Math.round(L / 13)); for (let k = 0; k < m; k++) { const a = p.a + L * k / m, s = k ? (() => { const q = { kind: p.kind }; return shot(q); })() : shot(p); beats.push({ a, s, drop: !k && p.drop, lead: k || p.drop || p.kind === 'inside' ? 0 : .8 }); } }
    const closed = this.places.filter(p => p.kind === 'inside' || p.kind === 'under'); let roof = 0; // duck before you go in
    let j = -1, w = 1.4; for (let i = 0; i < n; i++) {
      const t = i / HZ; while (j + 1 < beats.length && beats[j + 1].a - beats[j + 1].lead <= t) { j++; w = beats[j].drop ? .45 : 1.7; } const goal = beats[Math.max(0, j)].s; w += ((beats[Math.max(0, j)].drop ? .8 : 1.7) - w) / HZ;
      while (roof < closed.length && closed[roof].b < t) roof++; const R = closed[roof], cap = R ? 2.6 + Math.max(0, R.a - .3 - t) * 5 : 99;
      for (const k of keys) { if (i === 0) { now[k] = (shots.first || goal)[k]; vel[k] = 0; } const f = 2 / w, a = f * f * (goal[k] - now[k]) - 2 * f * vel[k]; vel[k] += a / HZ; now[k] += vel[k] / HZ; if (k === 'h' && now.h > cap) { now.h = cap; vel.h = Math.min(vel.h, -5); if (R.a < t) vel.h = 0; } T[k][i] = now[k]; }
    }
  }
  /** A song that can't be read ahead has no fixed road: it is travelled as fast as it sounds. */
  clock(f, dt) { this.now = (this.now ?? 30) + dt * (.45 + 1.1 * f.slow); if (this.now > this.dur - 30) this.now = 30; return this.now; }
  /** Everything the picture needs to know about the moment. */
  view(t, f, calm = false) {
    const s = this.at(t), v = this.sample(this.V, t), e = this.sample(this.E, t), top = this.set.pace[1] * 1.1, q = clamp(v / top), c = {}; for (const k of ['h', 'd', 'x', 'tilt', 'fov']) c[k] = this.sample(this['c_' + k], t);
    const sway = (a, b, k) => Math.sin(t * a + k) * .6 + Math.sin(t * b + k * 2.3) * .4, D = c.d + 14, bend = (this.wx(s + D) - this.wx(s)) / D, rise = (this.wy(s + D) - this.wy(s)) / D, far = (this.wx(s + 60) - 2 * this.wx(s + 30) + this.wx(s)) / 900;
    const shake = calm ? 0 : (.012 + .05 * q * q) * (.4 + f.level) + .05 * f.kick * e + .12 * Math.exp(-f.sinceDrop * 3), j = (k, w) => (Math.sin(t * 43.1 * w + k) + Math.sin(t * 61.7 * w + k * 3.1) * .7) * shake;
    const hero = this.hero(t, s + c.d);
    const x = c.x + sway(.31, .73, 1) * .5 + hero.x * .55, y = Math.max(.5, c.h + sway(.41, .9, 4) * .12 * Math.min(3, c.h) + j(1, 1) * .35), yaw = Math.atan(bend + (hero.x * .75 - x) / D) + j(5, .7) * .02 + sway(.17, .37, 9) * .012, pitch = Math.atan(rise - (y - .9) / D * .72) + c.tilt + j(8, .8) * .016, roll = clamp(far * (this.set.lean ?? 120), -.07, .07) + sway(.23, .51, 2) * .012 + j(3, .5) * .01;
    return { s, v, q, e, x, y, yaw, pitch, roll, fov: c.fov + 14 * q * q + (calm ? 0 : 9 * Math.exp(-f.sinceDrop * 1.6) + 1.6 * f.kick * e), hero, place: this.placeAt(t) };
  }
  hero(t, s) { const k = this.set.hero; return { x: (k.x || 0) + (k.roam || 0) * (Math.sin(t * .27 + 1) * .6 + Math.sin(t * .11) * .4), y: k.y || 0, s }; }
  /** Exposure, set by hand for each moment the way a camera operator rides it: dim before the drop, wide open on it. */
  stop(t, f, v, calm) { const breath = f.toDrop < .35 && !calm ? 1 - .75 * Math.pow(1 - f.toDrop / .35, .7) : 1, open = ss(-.2, 2.6, t) * (1 - .8 * ss(this.dur - 3, this.dur, t)); return (.92 + .3 * f.slow + (calm ? 0 : .05 * f.kick + .5 * Math.exp(-f.sinceDrop * 3.2))) * breath * mix(.25, 1, open); }
}
