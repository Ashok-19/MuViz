// Builds the world a song has asked for, and films it. Scenes follow the parts of the song: a part that comes back brings its scene
// back, further along than last time. The shots inside a scene are found by trying many and keeping the ones that frame it best.
import { clamp, mix, ss, dice, TAU, unit, add, sub, times, cross, dot, len, turn, qmul, qrot, upTo, noise } from './tools.js';
import { decide } from './genes.js';
import { grow, plain } from './grow.js';
import { strongest } from './read.js';

const FACES = ['heart', 'moon', 'sun', 'star', 'eye', 'figure', 'pair', 'head', 'door', 'bolt', 'bird'];
const STRIDE = 12, LAND = 128; // numbers per thing: place, size, turn, luck, order, tint, distance from the middle

// ── Order: how many things share one place. All of these answer with points on a disc of radius 1. ──
const ORDERS = {
  lone: (r, n) => { const o = [[0, 0, 1]]; for (let i = 0; i < Math.min(3, n * .02); i++) { const a = r() * TAU, d = r.in(.4, .95); o.push([Math.cos(a) * d, Math.sin(a) * d, r.in(.3, .7)]); } return o; },
  rows: (r, n, g) => { const k = Math.max(2, Math.round(Math.sqrt(n) * r.in(.25, .6))), m = Math.round(n / k), a = g.lean, o = []; for (let i = 0; i < k; i++) for (let j = 0; j < m; j++) { const x = (i / (k - 1) - .5) * 1.7, z = (j / Math.max(1, m - 1) - .5) * 1.8; o.push([x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a), 1]); } return o; },
  grid: (r, n, g) => { const k = Math.round(Math.sqrt(n)), o = [], hex = r.yes(.5); for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) o.push([((i + (hex && j % 2 ? .5 : 0)) / (k - 1) - .5) * 1.8, (j / (k - 1) - .5) * 1.8, 1]); void g; return o; },
  rings: (r, n) => { const k = Math.max(2, Math.round(Math.sqrt(n) * .42)), o = []; for (let i = 1; i <= k; i++) { const m = Math.max(3, Math.round(n * 2 * i / (k * (k + 1)))), off = r() * TAU; for (let j = 0; j < m; j++) { const a = j / m * TAU + off; o.push([Math.cos(a) * i / k, Math.sin(a) * i / k, 1.15 - .3 * i / k]); } } return o; },
  spiral: (r, n) => { const arms = r.yes(.5) ? 0 : r.int(1, 5), o = [], w = r.in(1.2, 3.4); for (let i = 0; i < n; i++) { const u = (i + .5) / n, d = Math.sqrt(u), a = arms ? (i % arms) / arms * TAU + u * w * TAU * .5 : i * 2.399963; o.push([Math.cos(a) * d, Math.sin(a) * d, .5 + .7 * d]); } return o; },
  tree: (r, n) => { const k = r.int(3, 5), maps = [...Array(k)].map((_, i) => { const a = i / k * TAU + r.in(-.4, .4), s = r.in(.36, .54); return [Math.cos(a) * .56, Math.sin(a) * .56, s, r.in(-1, 1)]; }), o = [], go = (x, z, s, a, d) => { o.push([x, z, s * 1.1]); if (!d || o.length > n) return; for (const [mx, mz, ms, ma] of maps) { const c = Math.cos(a), q = Math.sin(a); go(x + (mx * c - mz * q) * s, z + (mx * q + mz * c) * s, s * ms, a + ma, d - 1); } }; go(0, 0, 1, 0, Math.min(6, Math.floor(Math.log(n + 2) / Math.log(k)))); return o; },
  scatter: (r, n) => { const o = []; for (let i = 0; i < n * 3 && o.length < n; i++) { const a = r() * TAU, d = Math.sqrt(r()), s = .25 + 1.1 * r() ** 3, x = Math.cos(a) * d, z = Math.sin(a) * d; if (n < 260 && o.some(p => Math.hypot(p[0] - x, p[1] - z) < (p[2] + s) * .45 / Math.sqrt(n))) continue; o.push([x, z, s]); } return o; },
  wave: (r, n) => { const k = Math.max(2, Math.round(Math.sqrt(n) * .5)), m = Math.round(n / k), q = r.in(1, 3), A = r.in(.1, .3), o = []; for (let i = 0; i < k; i++) for (let j = 0; j < m; j++) { const x = (j / (m - 1) - .5) * 1.9; o.push([x, (i / (k - 1) - .5) * 1.5 + A * Math.sin(x * q * 3.1 + i * .35), .75 + .35 * Math.sin(x * 4 + i)]); } return o; },
  burst: (r, n) => { const k = r.int(5, 17), m = Math.max(2, Math.round(n / k)), o = []; for (let i = 0; i < k; i++) { const a = i / k * TAU + r.in(-.1, .1); for (let j = 0; j < m; j++) { const d = .12 + .88 * (j / m) ** .8; o.push([Math.cos(a) * d, Math.sin(a) * d, .35 + .9 * d]); } } return o; }
};
const COUNT = { object: [12, 130], land: [60, 460], chamber: [150, 620], plan: [60, 700], wall: [40, 520], shaft: [80, 620], swarm: [60, 700] };

/** One place: which things stand where. */
function scene(W, spec) {
  const { g, t } = W.genome, r = dice(W.genome.seed * 13 + spec.i * 911), sp = spec.space, S = { ...spec, r, R: 6, ortho: 0, water: null, land: null, up: 0 }, D = [];
  if (sp === 'ink' || sp === 'ridge') { S.items = new Float32Array(0); S.n = 0; S.R = 2; if (sp === 'ridge') { const mode = r.pick({ 0: 1.2, 1: 1, 2: 1 }) * 1; S.ridge = { mode, rows: r.int(26, mode ? 54 : 70), high: mode ? r.in(.5, .9) : r.in(.5, 1), thick: r.in(.006, .016), hump: r.yes(.7) ? 1 : 0, fold: mode ? 1 : r.yes(.35) ? 1 : 0 }; S.R = mode === 1 ? 2.2 : 1.8; } else S.ink = inkOf(W, r); if (W.kit.hero) D.push(0, 0, 0, 1, 0, 0, 0, 1, r(), 0, 0, 0, W.kit.hero.id); S.items = Float32Array.from(D); S.n = D.length / 13; return S; }
  const [lo, hi] = COUNT[sp], order = spec.order, n = Math.round(mix(lo, hi, spec.amount ** 1.6) * (order === 'lone' ? .3 : 1)), P = ORDERS[order](r, n, g), jit = g.jitter * .5 / Math.sqrt(P.length), hero = W.kit.hero, main = W.kit.main, small = W.kit.small, area = Math.sqrt(1 / P.length);
  const put = (p, s, q, o, form, tint = 0) => D.push(p[0], p[1], p[2], s, q[0], q[1], q[2], q[3], r(), o, clamp(tint), len(p), form.id), yaw = a => turn([0, 1, 0], a), tiltd = (d, a) => qmul(upTo(d), yaw(a));
  const face = r.pick({ same: 1, out: 1, luck: .8 }), rot = (x, z, i) => face === 'same' ? g.lean * 2 : face === 'out' ? Math.atan2(x, z) : i * 2.4, pick = (i, s) => (s < .5 || (i * 7919) % 100 < 18) && small ? small : main, tintOf = (i, o) => W.genome.look.two > .3 ? o : (i * 0.618) % 1 < .16 ? 1 : 0;
  const list = P.map(([x, z, s], i) => [x + (r() - .5) * jit * 2, z + (r() - .5) * jit * 2, s, i, i / P.length]);
  if (sp === 'object') {
    S.R = 1; put([0, 0, 0], 1, ['flower', 'blades', 'rings', 'spiral'].includes(hero.kind) ? qmul(yaw(g.lean), turn([1, 0, 0], r.in(.5, 1.3))) : yaw(g.lean), 0, hero); const shell = r.yes(.5), tl = turn([1, 0, .4], r.in(-.7, .7)); S.R = 1.25; if (order !== 'lone') { const k = r.in(1.35, 2.3), w = mix(.5, 1.6, area * 4); for (const [x, z, s, i, o] of list) { const d = Math.hypot(x, z) + 1e-3; let p; if (shell) { const a = d * Math.PI * .95, b = Math.atan2(z, x); p = times([Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)], k); } else p = qrot(tl, [x / d * (1.3 + d * k), r.in(-.05, .05) * (1 + d), z / d * (1.3 + d * k)]); put(p, s * area * w * .62, tiltd(unit(p), i), o, pick(i, s), tintOf(i, o)); } S.R = shell ? k + .2 : 1.3 + k; }
    if (g.ground !== 'none' && r.yes(.45)) { S.floor = { kind: g.ground === 'mirror' ? 'mirror' : 'floor', y: -1.02 }; D.forEach((v, i) => { if (i % 13 === 1 && v < -.95) D[i] = Math.abs(v) - .6; }); }
  } else if (sp === 'land') {
    const kind = g.ground === 'none' || g.ground === 'mirror' ? 'mirror' : g.ground; S.land = land(kind, dice(W.genome.seed + 3 + spec.i), t); S.floor = { kind, y: 0 }; S.R = 34; const H = S.land.at, big = r.in(6, 15), far = r.in(4, 16), ha = r() * TAU, hx = Math.cos(ha) * far, hz = Math.sin(ha) * far; put([hx, H(hx, hz) + big * r.in(.55, .95), hz], big, yaw(r() * 6), 0, hero, .0); S.hero = [hx, H(hx, hz) + big * .8, hz]; S.big = big;
    for (const [x, z, s, i, o] of list) { const X = x * 44, Z = z * 44; if (Math.hypot(X - hx, Z - hz) < big * 1.1) continue; const f = pick(i, s), k = s * mix(1.1, 4.6, area * 3.4) * (f === small ? .5 : 1); put([X, H(X, Z) + k * (f === small ? .45 : .82), Z], k, qmul(yaw(rot(x, z, i)), turn([1, 0, .3], (r() - .5) * g.jitter * .7)), o, f, tintOf(i, o)); }
  } else if (sp === 'chamber') {
    S.R = 9; const tall = r.in(.8, 1.7), open = r.in(1.9, 2.8), deep = r.yes(.5); for (const [x, z, s, i, o] of list) { const d = Math.min(1, Math.hypot(x, z)), a = d * open, b = Math.atan2(z, x), dir = [Math.sin(a) * Math.cos(b), Math.cos(a) * tall, Math.sin(a) * Math.sin(b)], p = times(dir, 9 * (1 + (deep ? .16 * Math.sin(i * 1.7) : 0))), k = s * area * 31; put(p, k, tiltd(times(unit(dir), -1), i * .5), o, pick(i, s), tintOf(i, o)); } put([0, -.3, 0], r.in(1.5, 3), yaw(0), 0, hero); if (g.ground === 'mirror' || g.ground === 'floor') S.floor = { kind: g.ground, y: -5.2 };
  } else if (sp === 'plan') {
    S.R = 11; S.ortho = r.yes(.62) ? 1 : 0; S.steep = r.pick({ top: 1, iso: 1 }); for (const [x, z, s, i, o] of list) put([x * 11, 0, z * 11], s * area * 14.5, yaw(rot(x, z, i)), o, pick(i, s), tintOf(i, o)); if (order === 'rings' || order === 'burst' || order === 'spiral') put([0, .4, 0], 1.6, yaw(0), 0, hero, 1); S.floor = { kind: g.ground === 'mirror' ? 'mirror' : 'floor', y: -.9 };
  } else if (sp === 'wall') {
    S.R = 8; S.ortho = r.yes(.5) ? 1 : 0; for (const [x, z, s, i, o] of list) put([x * 11, z * 7.5, (r() - .5) * 2 * g.jitter * 2 + 1.4 * noise(x * 2, z * 2, spec.i)], s * area * 10.5, face === 'luck' ? turn([r() - .5, r() - .5, r() - .5], r() * 3) : qmul(turn([1, 0, 0], r.yes(.5) ? Math.PI / 2 : 0), yaw(rot(x, z, i))), o, pick(i, s), tintOf(i, o)); if (g.thing) put([0, 0, 2.4], 2.6, yaw(0), 0, hero, 1);
  } else if (sp === 'shaft') {
    S.R = 5.5; S.tall = 64; for (const [x, z, s, i, o] of list) { const a = x * Math.PI * (order === 'rows' || order === 'grid' || order === 'wave' ? 1.1 : 1.7) + z * g.lean * 2, y = z * 32, q = 5.5 * (1 + (i % 3) * .10), p = [Math.cos(a) * q, y, Math.sin(a) * q]; put(p, s * area * 34, tiltd([-Math.cos(a), g.lean * .6, -Math.sin(a)], i), o, pick(i, s), tintOf(i, o)); } for (let i = -2; i < 3; i++) put([r.in(-1, 1), i * 13 + 4, r.in(-1, 1)], r.in(.7, 1.5), yaw(i), .5, hero, 1);
  } else { // a swarm: no floor, no walls
    S.R = 9; const flat = r.in(.25, 1); for (const [x, z, s, i, o] of list) { const y = (((i * .754877) % 1) * 2 - 1) * Math.sqrt(Math.max(0, 1.05 - x * x - z * z)) * flat; put([x * 10, y * 10, z * 10], s * area * r.in(6, 13), turn([r() - .5, r() - .5, r() - .5], r() * 6), o, pick(i, s), tintOf(i, o)); } put([0, 0, 0], r.in(1.2, 2.6), yaw(0), 0, hero, 0);
  }
  S.items = Float32Array.from(D); S.n = D.length / 13; if (S.floor?.kind === 'mirror') S.water = S.floor.y; return S;
}
/** The lie of the land. */
function land(kind, r, t) {
  const A = { mirror: 0, dunes: r.in(1.2, 3), hills: r.in(3, 8), floor: 0, map: r.in(2, 5) }[kind], q = { dunes: r.in(.05, .1), hills: r.in(.035, .07), map: r.in(.05, .09) }[kind] || .05, a = r() * 90, s = 2.6, wind = r.in(1.5, 4), rough = kind === 'hills' ? .35 : 0, terr = kind === 'map' ? r.in(.6, 1.2) : 0;
  const at = (x, z) => { if (!A) return 0; const d = Math.hypot(x, z), calm = ss(4, 26, d) * .85 + .15; let h; if (kind === 'dunes') { const n = noise(x * q + a, z * q * wind, 0); h = (1 - Math.abs(n)) ** 2; } else { h = .5 + .5 * noise(x * q + a, z * q); h += rough * (1 - Math.abs(noise(x * q * s + a, z * q * s))) * h; } h *= A * calm * (1 + d * .012); if (terr) { const i = Math.floor(h / terr), u = h / terr - i; h = (i + ss(.72, 1, u)) * terr; } return h; };
  const size = 90, data = new Float32Array(LAND * LAND); for (let j = 0; j < LAND; j++) for (let i = 0; i < LAND; i++) data[j * LAND + i] = at(((i + .5) / LAND * 2 - 1) * size, ((j + .5) / LAND * 2 - 1) * size); void t; return { kind, at, data, size, flat: !A };
}
function inkOf(W, r) { const { t, g } = W.genome; const way = r.pick({ write: .6 + t.voice + .5 * t.tender, wells: .7, ring: .5 + .4 * t.power, pour: .4 + .7 * (t.does.fall || 0) + .3 * t.sad, twin: .4 + .5 * (t.does.meet || 0) + .4 * (t.does.part || 0) }); return { way, n: r.int(2, 5), keep: mix(.05, .5, t.pace * t.power) * r.in(.7, 1.3), curl: mix(2, 16, r() * (.3 + t.power)), stir: r.in(.01, .06) * (1 + t.power), pull: { fall: -1, flood: -.5, rise: 1, burn: 1.2 }[strongest(t.does, 1)[0]] * r.in(.02, .07) || 0, relief: r.pick({ 0: 1 + t.tender, .5: .8, 1: .6 + .5 * t.power }) * 1, shine: r.yes(.25 + .5 * t.machine) ? r.in(.4, 1) : 0, map: r.yes(.25) ? 1 : 0, press: g.thing ? r.in(.5, 1) : r.yes(.5) ? r.in(.3, .8) : 0, size: r.in(.6, 1.4), turn: r.side() * r.in(.1, .5) }; }

export class World {
  /** map: the whole song, read by analyse.js. info: title, artist, words, genre, hues from the cover, theme (which play this is), others (the choices made for other songs). */
  constructor(map, info = {}) {
    this.map = map; this.info = info; this.dur = map.duration; const W = this.genome = decide(map, info); this.g = W.g; this.pal = W.pal; this.look = W.look; this.story = strongest(W.t.does, 3); this.type = W.type; this.live = false; this.lines = null; this.singing = false;
    this.grow(); this.write(); this.film();
  }
  grow() {
    const { g, h, seed, t } = this.genome, L = this.forms = [], calm = plain(h, dice(seed + 5)), make = (kind, size, k) => { const m = grow(kind, k === 1 ? h : calm, seed + k * 37, size); m.kind = kind; m.id = L.length; m.R = m[0].R; m.fine = size > 60 ? 1 : size > 30 ? .55 : .3; L.push(m); return m; }, only = [g.space, g.second].every(s => s === 'ridge'); if (only) { this.kit = {}; return; }
    const crowd = [g.space, g.second].some(s => COUNT[s]); this.kit = { hero: make(g.thing || g.way, 78, 1) }; this.faces = FACES.includes(this.kit.hero.kind); if (crowd) { this.kit.main = make(g.thing2 && t.tender > .3 && h.rich > .75 ? g.thing2 : g.thing ? g.way : g.way2, 44, 2); this.kit.small = make(h.rich > .55 ? 'pebble' : 'post', 24, 3); }
  }
  /** Sections of the song become scenes. */
  write() {
    const { g, seed } = this.genome, m = this.map, r = dice(seed + 77), S = m.sections, w = {}; for (const s of S) { const q = w[s.label] ||= { label: s.label, time: 0, e: 0 }; q.time += s.end - s.start; q.e += s.energy * (s.end - s.start); }
    const by = Object.values(w).map(q => ({ ...q, e: q.e / q.time })).sort((a, b) => b.e * Math.sqrt(b.time) - a.e * Math.sqrt(a.time)), most = this.dur < 70 ? 2 : this.dur < 150 ? 3 : 4, spec = [{ space: g.space, order: g.order, law: g.law, amount: g.amount }, { space: g.second, order: g.order2, law: g.law2, amount: r() }, { space: g.space, order: g.order2, law: g.law, amount: clamp(1 - g.amount + r.in(-.2, .2)) }, { space: g.second, order: g.order, law: g.law, amount: clamp(g.amount + r.in(-.3, .3)) }].map((s, i) => ({ ...s, i }));
    const use = Math.min(most, Math.max(1, by.length)); this.scenes = spec.slice(0, use).map(s => scene(this, s)); this.of = {}; by.forEach((q, i) => { this.of[q.label] = i % use; });
    this.parts = S.map(s => ({ a: s.start, b: s.end, e: s.energy, drop: !!s.drop, build: s.build, scene: this.of[s.label], label: s.label })); const seen = {}; for (const p of this.parts) p.visit = seen[p.scene] = (seen[p.scene] ?? -1) + 1;
    // Two parts in a row in the same scene are one stay, unless the music really lets go between them.
    this.visits = seen;
  }
  /** Where to cut. On the bar, mostly every few bars, faster when the song is; at a drop always. */
  film() {
    const { g, t, seed } = this.genome, m = this.map, r = dice(seed + 401 + this.genome.theme * 77), bars = m.bars, bar = 60 / m.bpm * m.metre, near = x => { let b = bars[0] ?? x, d = 1e9; for (const v of bars) if (Math.abs(v - x) < d) { d = Math.abs(v - x); b = v; } return d < bar * .6 ? b : x; }, S = this.shots = [], calm = clamp(1.05 - t.power + .3 * t.sad); let last = null;
    this.parts.forEach((p, k) => {
      const prev = this.parts[k - 1], sc = this.scenes[p.scene], slow = sc.space === 'ink' ? 2.6 : sc.space === 'ridge' ? 1.6 : 1, want = mix(mix(9.5, 24, calm), mix(4.2, 15, calm), p.e) * slow * (g.camera === 'snap' ? .75 : g.camera === 'locked' ? 1.25 : 1), step = Math.max(1, Math.pow(2, Math.round(Math.log2(want / bar)))) * bar; let a = p.a; const cuts = [p.a]; for (let x = p.a + step; x < p.b - step * .55; x += step) cuts.push(near(x)); cuts.push(p.b);
      for (let i = 0; i + 1 < cuts.length; i++) {
        a = cuts[i]; const b = cuts[i + 1]; if (b - a < .4) continue; const fresh = i === 0 && (!prev || prev.scene !== p.scene), hit = i === 0 && p.drop, law = r.yes(.62) ? g.camera : r.yes(.6) ? g.camera2 : r.pick({ push: 1, orbit: 1, glide: 1, reveal: .6 });
        const s = { a, b, scene: p.scene, part: k, e: p.e, visit: p.visit, hit }; s.cam = this.frame(sc, law, r, last, s); s.cut = !k && !i ? null : hit ? { kind: 0, time: .001 } : fresh || calm > .55 ? { kind: { dissolve: 0, bleed: 1, light: 2, bright: 3, iris: 4, slice: 5, hard: 0 }[g.cut], time: g.cut === 'hard' && calm < .5 ? .001 : g.cut === 'slice' ? .22 : clamp(mix(.35, 2.4, calm) * (fresh ? 1.2 : .8), .2, (b - a) * .4), dir: r() * TAU, grain: r.in(1.5, 6) } : { kind: 0, time: .001 }; S.push(s); last = s;
      }
    }); if (!S.length) S.push({ a: 0, b: this.dur, scene: 0, part: 0, e: .5, visit: 0, cam: this.frame(this.scenes[0], 'orbit', r, null, {}) });
  }
  /** Look for a good shot: try many, keep the one that is clear of things, well filled, and unlike the last. */
  frame(S, law, r, last, shot) {
    const g = this.g, sp = S.space, t = this.genome.t, D = r.in; let best = null, top = -1e9; const N = S.n, I = S.items, tries = sp === 'ink' ? 1 : 26;
    for (let q = 0; q < tries; q++) {
      const c = { law, to: [0, 0, 0], az: r() * TAU, el: D(-.1, .5), d: 4, fov: D(28, 50), side: r.side() * D(.05, .22), rise: D(-.08, .14), roll: law === 'hand' || t.wild > .5 && r.yes(.4) ? D(-.16, .16) : 0, ortho: 0 };
      if (sp === 'object' || sp === 'ink') { c.d = law === 'macro' ? (g.thing ? D(2, 2.7) : D(1.7, 2.3)) : D(g.thing ? 2.7 : 2.5, g.thing ? 4.3 : 4.4) * Math.sqrt(S.R / 1.25) * 34 / c.fov; if (sp === 'ink') { c.az = D(-.5, .5); c.el = D(-.1, .2); c.d = D(3, 4.4) * 34 / c.fov; c.side = r.side() * D(0, .16); } if (law === 'macro') c.to = [D(-.4, .4), D(-.4, .5), D(-.4, .4)]; }
      else if (sp === 'land') { c.fov = D(26, 58); c.to = r.yes(.7) ? S.hero.slice() : [D(-14, 14), 2, D(-14, 14)]; c.d = law === 'macro' ? S.big * D(1.7, 2.4) : D(1.8, 4.6) * S.big * 38 / c.fov; c.el = r.yes(.75) ? D(-.02, .12) : D(.2, .55); c.side *= 1.5; }
      else if (sp === 'chamber') { c.fov = D(52, 86); c.d = D(1.5, 6.4); c.el = r.yes(.6) ? D(-.6, .1) : D(.1, .8); c.to = r.yes(.6) ? [0, D(-1, 2), 0] : [D(-3, 3), D(0, 5), D(-3, 3)]; }
      else if (sp === 'plan') { c.ortho = S.ortho; c.fov = S.ortho ? D(5, 12) * (law === 'macro' ? .5 : 1) : D(34, 60); c.el = S.steep === 'top' ? 1.5 : D(.5, .95); c.d = S.ortho ? 40 : D(9, 20); c.to = law === 'reveal' || r.yes(.5) ? [0, 0, 0] : [D(-5, 5), 0, D(-5, 5)]; c.side = 0; }
      else if (sp === 'wall') { c.ortho = S.ortho; c.fov = S.ortho ? D(4, 7.5) * (law === 'macro' ? .5 : 1) : D(20, 44); c.az = D(-.6, .6) * (S.ortho ? .5 : 1) + Math.PI / 2; c.el = D(-.2, .25); c.d = S.ortho ? 40 : D(9, 20); c.to = [D(-4, 4), D(-2.4, 2.4), 0]; c.side = 0; }
      else if (sp === 'shaft') { c.fov = D(56, 92); c.d = D(1, 3.4); c.el = r.pick({ up: 1, down: 1, level: .6 }); c.el = c.el === 'up' ? D(-1.45, -.9) : c.el === 'down' ? D(.9, 1.45) : D(-.3, .3); c.to = [0, D(-20, 20), 0]; c.ride = r.side() * D(.4, 1.5); }
      else if (sp === 'ridge') { const m = S.ridge.mode; c.fov = D(26, 46); c.d = D(3.4, 5.2) * 34 / c.fov; c.az = m ? r() * TAU : -Math.PI / 2 + D(-.22, .22); c.el = m === 1 ? D(.5, 1.45) : m ? D(-.3, .5) : D(.16, .6); c.to = [0, m ? 0 : .35, m ? 0 : .5]; c.side *= .5; }
      else { c.fov = D(36, 74); c.d = law === 'macro' ? D(2.5, 5) : D(5, 15); c.el = D(-.9, .9); c.to = r.yes(.6) ? [0, 0, 0] : [D(-5, 5), D(-4, 4), D(-5, 5)]; }
      this.lightFor(c, r, S); this.moves(c, r, S); let s = r() * .5; if (N && sp !== 'ink') for (const u of [0, .5, 1]) { const v = this.eye(c, u, 0, S), tan = Math.tan(c.fov * Math.PI / 360); let hit = 0, full = 0, count = 0; for (let i = 0; i < N; i++) { const o = i * 13, w = I[o + 3] * this.forms[I[o + 12]].R * .8, d = [I[o] - v.p[0], I[o + 1] - v.p[1], I[o + 2] - v.p[2]], z = dot(d, v.f), L = len(d); if (!c.ortho && L < w * 1.05 + .25) hit += 1; if (z < .2) continue; const k = c.ortho ? c.fov : z * tan, x = Math.abs(dot(d, v.r)) / k / 1.7, y = Math.abs(dot(d, v.u)) / k, a = w / k; if (x < 1 && y < 1) { count++; full += Math.min(.5, a * a); if (!c.ortho && a > 1.6) hit += .5; } } s -= hit * 3; const aim = sp === 'object' ? .55 : .8; s += 1.4 - Math.abs(Math.log((full + .02) / aim)) * .8 + Math.min(1, count / 12) * .6; if (S.land && v.p[1] < S.land.at(v.p[0], v.p[2]) + .5) s -= 4; if (S.floor && !S.land && v.p[1] < S.floor.y + .25) s -= 4; }
      if (last && last.scene === shot.scene) { const o = last.cam, k = Math.abs(Math.log(c.d / o.d * Math.tan(c.fov / 115) / Math.tan(o.fov / 115))); s += Math.min(1, k) * 1.2 + Math.min(1, Math.abs(Math.sin((c.az - o.az) / 2)) + Math.abs(c.el - o.el)) * .8; }
      if (s > top) { top = s; best = c; }
    }
    return best;
  }
  /** Light is set for each shot, as on a film set: from the side to carve a form, with a coloured lamp behind it; or the other way round. Never flat from the front. */
  lightFor(c, r, S) {
    const p = this.pal, L = this.look, back = r.yes(p.light ? .2 : .35), w = r.side(), low = L.sun[1], off = back ? r.in(125, 165) : r.in(48, 82), a = c.az + w * off * Math.PI / 180, up = S.space === 'plan' || c.ortho ? r.in(.35, .7) : clamp(low * r.in(.7, 1.4) + (back ? .12 : 0), .08, 1.3), b = c.az - w * (back ? r.in(48, 72) : r.in(95, 145)) * Math.PI / 180; c.sun = unit([Math.cos(a), up, Math.sin(a)]); c.kick = unit([Math.cos(b), r.in(-.4, .5), Math.sin(b)]);
  }
  /** What the camera does between the first and the last moment of a shot. */
  moves(c, r, S) {
    const D = r.in, m = c.m = { az: 0, el: 0, d: 0, x: 0, y: 0, z: 0, fov: 0, roll: 0, ease: 1 }, L = c.law, w = r.side(); if (L === 'locked') { m.d = -.012; } else if (L === 'push') { m.d = D(-.34, -.16) * (r.yes(.8) ? 1 : -1); m.az = D(-.08, .08); } else if (L === 'orbit') { m.az = w * D(.35, 1.1); m.el = D(-.1, .1); } else if (L === 'crane') { m.el = w * D(.18, .42); m.y = w * D(.05, .3); m.d = D(-.1, .1); } else if (L === 'glide') { m.x = w * D(.35, .8); m.az = D(-.1, .1); } else if (L === 'macro') { m.x = w * D(.10, .3); m.y = D(-.12, .12); m.az = w * D(.1, .35); } else if (L === 'hand') { m.d = D(-.2, .1); m.az = D(-.2, .2); c.shake = 1; } else if (L === 'snap') { m.az = w * D(.5, 1.2); m.d = D(-.25, .1); c.snap = 1; } else if (L === 'reveal') { m.d = D(.5, 1.1); m.el = D(-.05, .25); m.ease = 2; if (S.space === 'land' || S.space === 'object') m.fov = D(-.15, .1); }
    if (c.ortho) m.roll = w * D(.05, .5) * (L === 'locked' ? .1 : 1); if (S.space === 'shaft') { m.az = w * D(.2, .9); m.roll = w * D(0, .5); } if (S.space === 'swarm' && L !== 'locked') m.az += w * D(.1, .4);
  }
  eye(c, u, beat, S, time = 0) {
    const m = c.m; if (c.snap) { const k = beat, i = Math.floor(k), q = k - i; u = clamp(u * .25 + (i + 1 - Math.pow(1 - clamp(q * 2.6), 3) - Math.floor(c.b0 ?? 0)) * .125 * .75); } else if (m.ease > 1) u = 1 - (1 - u) ** m.ease;
    const az = c.az + m.az * (u - .5), el = clamp(c.el + m.el * (u - .5), -1.52, 1.52), d = c.d * (m.d > .4 ? mix(.72, .72 + m.d, u) : 1 + m.d * (u - .5)), ce = Math.cos(el), out = [Math.cos(az) * ce, Math.sin(el), Math.sin(az) * ce], f = times(out, -1), r0 = unit(cross(f, Math.abs(f[1]) > .995 ? [Math.cos(az), 0, Math.sin(az)] : [0, 1, 0])).map(x => -x), rr = times(r0, -1), up = cross(rr, f), span = c.ortho ? c.fov : d * Math.tan(c.fov * Math.PI / 360);
    let to = add(add(c.to, rr, (m.x * (u - .5) * 2 - c.side * 1.5) * span), up, (m.y * (u - .5) * 2 - c.rise) * span); if (c.ride) to = [to[0], to[1] + c.ride * time, to[2]]; const p = add(to, out, d), roll = c.roll + m.roll * (u - .5), k = Math.cos(roll), s = Math.sin(roll); if (S?.land) p[1] = Math.max(p[1], S.land.at(p[0], p[2]) + .6);
    return { p, f, r: add(times(rr, k), up, s), u: add(times(up, k), rr, -s), d, fov: c.fov * (1 + m.fov * (u - .5)) };
  }
  curve(name, t) { const a = this.map.curves[name]; if (!a) return 0; const x = clamp(t * this.map.rate, 0, Math.max(0, a.length - 1.001)), i = x | 0; return a[i] * (1 - x + i) + (a[i + 1] ?? a[i]) * (x - i); }
  clock(f, dt) { this.now = (this.now ?? 20) + dt * (.45 + 1.1 * f.slow); if (this.now > this.dur - 20) this.now = 20; return this.now; }
  /** Everything the picture needs to know about this moment. */
  view(t, f, calm) {
    const S = this.shots; let i = this.at ?? 0; if (!S[i] || S[i].a > t) i = 0; while (i + 1 < S.length && S[i + 1].a <= t) i++; this.at = i; const s = S[i], sc = this.scenes[s.scene], c = s.cam, u = clamp((t - s.a) / Math.max(.1, s.b - s.a)); if (c.b0 === undefined && c.snap) c.b0 = f.beat; const flow = f.flow || 0; if (s.flow0 === undefined || t < s.seen) s.flow0 = flow; s.seen = t;
    const v = this.eye(c, u, f.beat, sc, flow - s.flow0), E = this.E = mix(this.E ?? s.e, s.e, .04), sh = (c.shake ? 1 : .25) * (calm ? 0 : 1), j = (k, w) => (noise(t * w, k) + .5 * noise(t * w * 2.3, k + 9)) * sh; const kick = f.kick * (calm ? 0 : 1) * this.genome.t.power;
    if (!c.ortho && sc.space !== 'ink') { v.f = unit(add(add(v.f, v.r, j(1, .7) * .018), v.u, j(5, .8) * .014 + kick * .004 * E)); v.r = unit(cross(v.f, v.u)); v.u = cross(v.r, v.f); }
    v.fov *= 1 - .025 * kick * E - (f.tension || 0) * .16; const cut = s.cut && t - s.a < s.cut.time ? { k: (t - s.a) / s.cut.time, ...s.cut } : null, breath = f.toDrop < .3 && !calm ? 1 - .7 * (1 - f.toDrop / .3) : 1, open = ss(-.1, 2.2, t) * (1 - ss(this.dur - 3.2, this.dur - .2, t)), story = clamp(t / this.dur), day = this.story.includes('dawn') ? mix(.8, 1.25, story) : this.story.includes('dusk') ? mix(1.15, .82, story) : 1;
    return { ...v, i, sun: c.sun, kickDir: c.kick, shot: s, scene: sc, along: u, e: s.e, E, story, cut, stop: (1 + (calm ? 0 : .35 * Math.exp(-f.sinceDrop * 3) + .06 * kick)) * breath * day * mix(.03, 1, this.live ? 1 : open), ortho: c.ortho ? 1 : 0, flow, focus: sc.space === 'land' ? Math.max(4, len(sub(sc.hero || [0, 0, 0], v.p))) : c.law === 'macro' ? Math.max(.6, v.d - .8) : Math.max(.8, v.d - (sc.space === 'object' ? .5 : 0)) };
  }
  /** Move every thing to where the music has it now. Writes place, size, turn, light, tint, luck, order. */
  pose(v, f, ear) {
    const S = v.scene, n = S.n, I = S.items, g = this.g, W = this.genome.t, law = S.law, o = this.out && this.out.length >= n * STRIDE ? this.out : (this.out = new Float32Array(Math.max(1, n) * STRIDE)), T = v.flow, E = clamp(.25 + .9 * v.E), beat = f.beat, bi = Math.floor(beat), bp = beat - bi, R = S.R || 1, line = (k, s) => { const x = clamp(s, -3.9, 8.6) * 20 + 80 + ear.frac, i = Math.floor(x), a = ear.lines, q = k * 256; return a[q + i] + (a[q + i + 1] - a[q + i]) * (x - i); };
    const st = this.story, spread = st.includes('part') ? mix(.8, 1.45, v.story) : st.includes('meet') ? mix(1.3, .82, v.story) : 1, glow = this.look.glow, one = S.space === 'object', born = law === 'grow' ? .12 + 1.05 * Math.max(v.along * .7 + .3 * v.e, Math.min(1, v.shot.visit * .4 + v.story)) : 2, tall = S.space === 'shaft' ? 32 : S.space === 'land' ? 26 : R * 1.1;
    for (let i = 0; i < n; i++) {
      const k = i * 13, q = i * STRIDE, luck = I[k + 8], ord = I[k + 9], dist = I[k + 11]; let x = I[k], y = I[k + 1], z = I[k + 2], s = I[k + 3], qx = I[k + 4], qy = I[k + 5], qz = I[k + 6], qw = I[k + 7], lit = 0; const hero = I[k + 12] === this.kit.hero?.id, delay = dist / R * .55, near = -delay, band = ear.now[Math.floor(luck * 44)] || 0;
      const spin = (ax, ay, az, a) => { const h = Math.sin(a / 2), c = Math.cos(a / 2), X = ax * h, Y = ay * h, Z = az * h, a0 = X * qw + c * qx + Y * qz - Z * qy, b0 = Y * qw + c * qy + Z * qx - X * qz, c0 = Z * qw + c * qz + X * qy - Y * qx, d0 = c * qw - X * qx - Y * qy - Z * qz; qx = a0; qy = b0; qz = c0; qw = d0; };
      const dir = 1 / (dist + 1e-3);
      if (hero && law !== 'still') spin(0, 1, 0, T * .16 * (1 + W.pace));
      if (law === 'spin') { spin(luck - .5, .8, ord - .5, T * (.35 + luck) * (hero ? .3 : 1)); s *= 1 + .12 * line(2, near); }
      else if (law === 'breathe') { s *= 1 + (hero ? .10 : .38) * (line(1, near) - .3) * E; }
      else if (law === 'rise' || law === 'fall') { if (!hero || S.space === 'shaft') { const w = (S.space === 'land' ? (luck < .45 ? 1 : 0) : 1) * (law === 'rise' ? 1 : -1), H = tall * 2, u = y + tall + w * T * (.5 + luck) * (S.space === 'object' ? .16 : S.space === 'shaft' ? 1.4 : .8); if (w) { y = ((u % H) + H) % H - tall; const e = Math.min(1, (tall - Math.abs(y)) / tall * 5); s *= e; } } }
      else if (law === 'wave') { const a = line(2, near * 1.6) * .7 + line(1, near * 1.6) * .5, m = (hero ? .08 : 1) * E * a; if (S.space === 'plan' || S.space === 'land') { y += m * (S.space === 'plan' ? 2.6 : 2.2); lit += m * .4 * glow; } else { x -= x * dir * m * R * .13; y -= y * dir * m * R * .13; z -= z * dir * m * R * .13; } }
      else if (law === 'step') { const e = 1 - Math.pow(1 - clamp((bp - ord * .35) * 3.2), 3), a = (bi % 8 + e) * Math.PI / 2 * (luck < .5 ? 1 : -1); if (!hero) { if (S.space === 'wall') spin(0, 0, 1, a); else spin(0, 1, 0, a); s *= 1 + .22 * f.kick * ((bi + i) % 4 === 0 ? 1 : 0); } }
      else if (law === 'drift') { const a = T * .22, w = (hero ? .05 : .34) * (one ? .35 : 1) * Math.min(3, R * .3); x += Math.sin(a * (.6 + luck) + luck * 40) * w; y += Math.sin(a * (.5 + ord) + luck * 70) * w; z += Math.cos(a * (.7 + luck * .5) + luck * 20) * w; spin(.3, .7, .2, a * (.4 + luck * .5)); }
      else if (law === 'swing') { const a = Math.sin((beat * .5 + ord * .6) * Math.PI) * (.18 + .4 * E) * (hero ? .5 : 1); spin(0, 0, 1, a); y += Math.abs(Math.sin(beat * Math.PI)) * s * .22 * E; }
      else if (law === 'burst') { const a = (line(2, near * .8) ** 1.5 * .5 + 1.2 * Math.exp(-f.sinceDrop * 1.1)) * E * (hero ? .0 : 1) * (one ? .5 : R * .16); x += x * dir * a; y += y * dir * a; z += z * dir * a; spin(luck - .5, .5, ord - .5, T * .3 + a * .5); }
      else if (law === 'grow') { if (!hero) { const e = ss(ord - .08, ord + .02, born); s *= e * (1 + .15 * line(5, near)); } }
      else if (law === 'orbit') { if (!hero) { const a = T * .30 / (.4 + dist / R) * (S.space === 'shaft' ? .5 : 1), c = Math.cos(a), w = Math.sin(a), X = x * c - z * w; z = x * w + z * c; x = X; spin(0, 1, 0, -a); } }
      else if (!hero) s *= 1 + .05 * line(1, near);
      if (S.space === 'plan' && law !== 'wave') y += .9 * band * E * (hero ? .3 : 1); if (S.space === 'wall') z += 1.1 * band * E * (hero ? 0 : 1); if (spread !== 1 && !hero) { x *= spread; z *= spread; if (S.space !== 'land' && S.space !== 'plan') y *= spread; }
      // Some things have a face: a heart, a moon, a person. Each shot finds them turned towards it, a little off, and gently swaying.
      if (hero && this.faces) { if (v.shot.turned === undefined) { const e = this.eye(v.shot.cam, .5, 0, S); v.shot.turned = Math.atan2(e.p[0] - x, e.p[2] - z) + (((v.i * .618) % 1) - .5) * .9; } const w = v.shot.turned + .16 * Math.sin(T * .5) + (law === 'spin' ? .5 * Math.sin(T * .8) : 0); qx = 0; qy = Math.sin(w / 2); qz = 0; qw = Math.cos(w / 2); if (law === 'swing') spin(Math.sin(w), 0, Math.cos(w), Math.sin(beat * .5 * Math.PI) * .22 * E); }
      if (glow) lit += glow * (hero ? .25 + .6 * f.voice : (.12 + 2.2 * band * band + 1.2 * line(2, near)) * (luck > .35 ? 1 : .15)); else if (W.machine > .5 && luck > .9) lit += 1.6 * line(3, near);
      o[q] = x; o[q + 1] = y; o[q + 2] = z; o[q + 3] = Math.max(0, s); o[q + 4] = qx; o[q + 5] = qy; o[q + 6] = qz; o[q + 7] = qw; o[q + 8] = lit; o[q + 9] = I[k + 10]; o[q + 10] = luck; o[q + 11] = ord;
    }
    return o;
  }
}
export { STRIDE, LAND };
