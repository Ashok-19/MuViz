// The soft heroes of a story, the ones that fly: cloth, dancer, pages, lantern, bird and wolf. Plain numbers, no drawing library.
//
// A hero is a few sheets of corners whose places are a pure function of time: hero.move(t, cue) gives the same picture whether the song
// was played up to t or jumped there. `cue` says where the hero goes and what the music does, each as a function of time (see cueOf).
// Weight and delay come from one idea used everywhere: what is far from the head does now what the head did a moment ago.
import { KIND } from './shape.js';
import { clamp, mix, smooth, wander, dice, TAU } from '../../voyage/maths.js';

const LAWS = ['order', 'hardness', 'growth', 'age', 'gravity', 'density', 'openness', 'scale', 'wetness', 'warmth', 'darkness', 'restlessness'];
const lawsOf = (laws = {}) => Object.fromEntries(LAWS.map((k) => [k, clamp(Number.isFinite(laws[k]) ? laws[k] : 0.5)]));

// ---------------------------------------------------------------------------------------------- small vector maths
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
/** a turned about the unit axis n. */
const about = (a, n, angle) => { const c = Math.cos(angle), s = Math.sin(angle), d = dot(n, a) * (1 - c), x = cross(n, a); return [a[0] * c + x[0] * s + n[0] * d, a[1] * c + x[1] * s + n[1] * d, a[2] * c + x[2] * s + n[2] * d]; };
/** What is left of `side` once its part along `dir` is taken away: how a frame is carried along a curve without twisting. */
const carry = (side, dir) => unit(sub(side, mul(dir, dot(side, dir))));
/** What was perpendicular to `rest` before, once `rest` has swung over to `dir` by the shortest way. Only breaks down when dir = -rest. */
const swung = (v, rest, dir) => { const k = dot(v, dir) / Math.max(1e-6, 1 + dot(rest, dir)); return [v[0] - (rest[0] + dir[0]) * k, v[1] - (rest[1] + dir[1]) * k, v[2] - (rest[2] + dir[2]) * k]; };
/** The sideways direction of a journey. It stays the same in a loop or a leap, which is why frames are built on it and not on "up". */
const sideways = (path, t) => { const v = velocity(path, t, 0.2), l = Math.hypot(v[0], v[2]) || 1; return [v[2] / l, 0, -v[0] / l]; };
// Turnings as four numbers. Blending these never passes through nothing, as blending directions does when they point apart.
const turnOf = (x, y, z) => { // from the three directions of a frame
  const t = x[0] + y[1] + z[2]; let q; if (t > 0) { const k = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / k, (z[0] - x[2]) / k, (x[1] - y[0]) / k, k / 4]; } else if (x[0] > y[1] && x[0] > z[2]) { const k = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [k / 4, (y[0] + x[1]) / k, (z[0] + x[2]) / k, (y[2] - z[1]) / k]; }
  else if (y[1] > z[2]) { const k = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / k, k / 4, (z[1] + y[2]) / k, (z[0] - x[2]) / k]; } else { const k = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / k, (z[1] + y[2]) / k, k / 4, (x[1] - y[0]) / k]; }
  return q[3] < 0 ? q.map((v) => -v) : q;
};
const twice = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; // b first, then a
const between = (a, b, k) => { const c = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], -1, 1), w = Math.acos(c), s = Math.sin(w); if (s < 1e-4) return k < 0.5 ? a : b; const p = Math.sin((1 - k) * w) / s, q = Math.sin(k * w) / s; return a.map((v, i) => v * p + b[i] * q); };
const frameOf = ([x, y, z, w]) => [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
const curve = (points, x) => { // Catmull-Rom through evenly spaced values, x from 0 to points.length - 1
  const n = points.length, i = Math.max(0, Math.min(n - 2, Math.floor(x))), f = x - i, p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n - 1, i + 2)];
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
};

// ---------------------------------------------------------------------------------------------- the cue: what the music and the journey do
/**
 * cue: { path(t) -> [x, y, z], beat(t) -> beats since the start, energy(t) 0..1, wind: [x, y, z], gesture(t) -> 0..1 }
 * Every part is optional. path is where the hero is; beat lets gestures land on the music; gesture, if given, says how far through the
 * hero's one remembered movement we are (0 or 1: not in it). Without it the gesture comes by itself every eight bars.
 */
export function cueOf(cue = {}) {
  const path = cue.path || ((t) => [Math.sin(t * 0.23) * 4, 8 + Math.sin(t * 0.31) * 1.6, t * 6]);
  const beat = cue.beat || ((t) => t * 1.6), energy = cue.energy || (() => 0.55), wind = cue.wind || [0.6, 0, -2.2];
  return { path, beat, energy: (t) => clamp(energy(t)), wind, gesture: cue.gesture || null, own: true };
}
const cueMade = new WeakMap(), DEFAULT = cueOf();
const useCue = (cue) => { if (!cue) return DEFAULT; if (cue.own) return cue; let c = cueMade.get(cue); if (!c) cueMade.set(cue, (c = cueOf(cue))); return c; };
/** How far through the gesture at t: a run of `length` beats that starts `from` beats into every 32. */
const gestureAt = (cue, t, from = 12, length = 6) => { if (cue.gesture) return clamp(cue.gesture(t)); const b = cue.beat(t), k = ((b % 32) + 32) % 32; return k < from || k > from + length ? 0 : (k - from) / length; };
/** A push on each beat that dies away, stronger on the first of the bar. */
const hitsAt = (cue, t, count = 3) => { const b = cue.beat(t), first = Math.floor(b), e = cue.energy(t); return Array.from({ length: count }, (_, k) => ({ age: b - (first - k), strength: e * ((((first - k) % 4) + 4) % 4 === 0 ? 1 : 0.45) })); };
/** Seconds that one beat lasts, near t. */
const beatSeconds = (cue, t) => clamp(0.5 / Math.max(0.2, cue.beat(t + 0.25) - cue.beat(t - 0.25)), 0.25, 1.5);
const velocity = (path, t, h = 0.06) => { const a = path(t - h), b = path(t + h); return [(b[0] - a[0]) / (2 * h), (b[1] - a[1]) / (2 * h), (b[2] - a[2]) / (2 * h)]; };

// ---------------------------------------------------------------------------------------------- sheets whose corners move
/** One material's worth of a hero. The faces are fixed when it is made; only the places of the corners change. */
export class Sheet {
  constructor(name, look) { this.name = name; this.look = look; this.uvs = []; this.tones = []; this.faces = []; this.count = 0; }
  /** uv: four numbers the material reads; tone: [kind, shade, luck]. Returns the corner's number. */
  corner(u, v, a, b, tone) { this.uvs.push(u, v, a, b); this.tones.push(tone[0], tone[1] ?? 1, tone[2] ?? 0.5, 0); return this.count++; }
  /** (nu + 1) by (nv + 1) corners; `at(u, v)` gives [uv, tone]. Returns the first corner's number. */
  grid(nu, nv, at) {
    const base = this.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [uv, tone] = at(i / nu, j / nv); this.corner(uv[0], uv[1], uv[2], uv[3], tone); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1; this.faces.push(a, b, c + 1, a, c + 1, c); }
    return base;
  }
  done() {
    const n = this.count; this.position = new Float32Array(n * 3); this.normal = new Float32Array(n * 3); this.before = new Float32Array(n * 3); this.uv = Float32Array.from(this.uvs); this.tone = Float32Array.from(this.tones); this.index = Uint32Array.from(this.faces);
    delete this.uvs; delete this.tones; delete this.faces; return this;
  }
  put(k, x, y, z) { const p = this.position; p[k * 3] = x; p[k * 3 + 1] = y; p[k * 3 + 2] = z; }
  /** Normals from the faces round each corner, the bigger face counting for more. */
  light() {
    const p = this.position, n = this.normal, idx = this.index; n.fill(0);
    for (let k = 0; k < idx.length; k += 3) {
      const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[c] += x; n[c + 1] += y; n[c + 2] += z;
    }
    for (let k = 0; k < n.length; k += 3) { const l = Math.sqrt(n[k] * n[k] + n[k + 1] * n[k + 1] + n[k + 2] * n[k + 2]); if (l > 1e-12) { n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; } else { n[k] = 0; n[k + 1] = 1; n[k + 2] = 0; } }
  }
}

/**
 * The frame every hero shares. `shape(t, cue)` places the corners around the hero's own place and says where that place is.
 * at: where it is in the world; middle: the middle of what is seen, from there (aim the camera at at + middle); lamps: its own lights.
 */
function hero(kind, length, sheets, shape, extra = {}) {
  const me = { kind, length, sheets, at: [0, 0, 0], middle: [0, 0, 0], lamps: [], t: undefined, ...extra };
  me.move = (t, cue) => {
    const c = useCue(cue), was = me.t === undefined ? null : [...me.at], near = was && Math.abs(t - me.t) < 0.2 && t !== me.t;
    if (near) for (const s of sheets) s.before.set(s.position);
    me.lamps = []; const got = shape(t, c, me); me.at = got.at; me.middle = got.middle || [0, 0, 0]; me.t = t;
    for (const s of sheets) {
      s.light();
      if (!near) s.before.set(s.position); else { const dx = was[0] - me.at[0], dy = was[1] - me.at[1], dz = was[2] - me.at[2], b = s.before; for (let k = 0; k < b.length; k += 3) { b[k] += dx; b[k + 1] += dy; b[k + 2] += dz; } }
    }
    return me;
  };
  me.triangles = sheets.reduce((n, s) => n + s.index.length / 3, 0);
  return me.move(0);
}

// ---------------------------------------------------------------------------------------------- the cloth
const CLOTH_STEPS = 24; // samples of the head's past

/** Where the head of the cloth is: the journey, a slow breathing in the air, and now and then a whole loop written in the sky. */
function clothHead(cue, t, B) {
  const p = cue.path(t), b = cue.beat(t), g = gestureAt(cue, t, 10, 5.5), turn = mix(g, smooth(0, 1, g), 0.6) * TAU, v = velocity(cue.path, t), f = unit([v[0], 0, v[2] + 1e-4]), R = B.loop * (g > 0 && g < 1 ? smooth(0, 0.25, g) * smooth(1, 0.75, g) : 0);
  const lift = R * (1 - Math.cos(turn)), back = -R * Math.sin(turn);
  return [p[0] + f[0] * back + Math.sin(t * 0.83 + B.phase) * 0.7 * B.air, p[1] + lift + Math.sin(b * Math.PI / 2 + 1) * 0.55 * cue.energy(t) + Math.sin(t * 1.37) * 0.35 * B.air, p[2] + f[2] * back];
}

/**
 * A long red scarf, free in the wind. It cannot stretch: its middle line is walked step by step from the head, each step pointing where the
 * air was blowing a moment ago, and waves, twist and the whip of each beat travel down it towards the loose end.
 */
export function cloth(r, laws, { length = 16, detail = 1 } = {}) {
  const L = lawsOf(laws), nu = detail ? 220 : 48, nv = detail ? 24 : 6, width = length * 0.175 * r.in(0.94, 1.06), luck = r();
  const B = {
    phase: r.in(0, TAU), loop: length * 0.32 * r.in(0.9, 1.1), air: 0.6 + 0.8 * (1 - L.gravity), droop: 0.08 + L.gravity * 0.42, speed: 9 + 4 * L.restlessness,
    wave: (0.72 + 0.55 * L.restlessness) * (1.05 - 0.25 * L.order), twist: r.side() * r.in(0.8, 1.15), roll: r.side() * r.in(0.95, 1.2), crease: 0.6 + 0.8 * L.hardness, chaos: 1 - L.order, p: [r.in(0, TAU), r.in(0, TAU), r.in(0, TAU), r.in(0, TAU), r.in(0, TAU)],
  };
  const body = new Sheet('cloth', 'silk'), tone = [KIND.skin, 1, luck];
  body.grid(nu, nv, (u, v) => [[u * length, v * 2 - 1, width, length], tone]);
  // The fringe: tassels at both ends, and here and there a thread pulled loose from the long sides.
  const threads = new Sheet('threads', 'thread'), strands = [], seg = detail ? 6 : 3, tassels = detail ? 34 : 8;
  const strand = (s, v, long, thick, out, kind) => strands.push({ s, v, long, thick, out, phase: r.in(0, TAU), rate: r.in(5, 9), splay: r.in(-0.35, 0.35), lift: r.in(-0.3, 0.3), base: threads.grid(seg, 1, (a, w) => [[a, w, kind, r()], [KIND.skin, 1, r()]]) });
  for (const end of [0, 1]) for (let k = 0; k < tassels; k++) strand(end, ((k + 0.5) / tassels) * 1.94 - 0.97, width * r.in(0.16, 0.3) * (1 + L.age * 0.3), width * 0.012 * r.in(0.8, 1.6), end ? 1 : -1, 0);
  for (let k = 0, n = detail ? 26 + Math.round(L.age * 50) : 0; k < n; k++) strand(r.in(0.03, 0.97), r.side(), width * r.in(0.08, 0.24) * (0.6 + L.age), width * 0.0035, 0, 1);

  const P = new Float64Array((nu + 1) * 3), S = new Float64Array((nu + 1) * 3), N = new Float64Array((nu + 1) * 3), D = new Float64Array((nu + 1) * 3);
  const at3 = (a, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]], set3 = (a, i, v) => { a[i * 3] = v[0]; a[i * 3 + 1] = v[1]; a[i * 3 + 2] = v[2]; };

  function shape(t, cue, me) {
    const at = clothHead(cue, t, B), e = cue.energy(t), span = length / B.speed, hits = hitsAt(cue, t, 4), bs = beatSeconds(cue, t);
    // The air the cloth passes through, as it was: the wind, less the head's own motion.
    const vx = [], vy = [], vz = [];
    for (let k = 0; k <= CLOTH_STEPS; k++) {
      const q = t - (k / CLOTH_STEPS) * span, a = clothHead(cue, q - 0.07, B), b = clothHead(cue, q + 0.07, B);
      const w = unit([cue.wind[0] - (b[0] - a[0]) / 0.14, cue.wind[1] - (b[1] - a[1]) / 0.14, cue.wind[2] - (b[2] - a[2]) / 0.14]);
      vx.push(w[0]); vy.push(w[1]); vz.push(w[2]);
    }
    const ds = length / nu, across0 = mul(sideways(cue.path, t), -1); let pos = [0, 0, 0], side = null;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, s = u * length, x = u * CLOTH_STEPS, late = t - s / B.speed, free = smooth(0, 0.3, u), e1 = cue.energy(late);
      let d = unit([curve(vx, x), curve(vy, x) - B.droop * u * u * 1.5, curve(vz, x)]);
      side = carry(side || across0, d);
      const up = cross(d, side), twist = B.roll + B.twist * (1.25 * Math.sin(s * 0.29 - t * 1.45 + B.p[0]) + 0.55 * Math.sin(s * 0.63 - t * 2.3 + B.p[1])) + B.chaos * 0.8 * wander(s * 0.3 - t * 1.1, 11);
      const flat = about(side, d, twist), face = cross(d, flat);
      // Long slow S-curves that can be read from far away, the quicker flutter of the free end, and the crack of the whip after a beat.
      const big = Math.sin(s * 0.46 - t * 2.7 + B.p[2]) * 0.95 + Math.sin(s * 0.27 - t * 1.6 + B.p[3]) * 0.6, quick = Math.sin(s * 1.25 - t * 6.4 + B.p[4]) * 0.3 * u + B.chaos * wander(s * 0.9 - t * 4.2, 5) * 0.35;
      let whip = 0; for (const h of hits) { const c = h.age * bs * B.speed * 1.15; whip += Math.exp(-(((s - c) / 1.1) ** 2)) * h.strength * Math.sin((s - c) * 1.8); }
      const bend = (B.wave * (big * (0.55 + 0.6 * e1) + quick * (0.4 + e)) + whip * 0.9) * free, sway = B.wave * 0.55 * Math.sin(s * 0.38 - t * 2.05 + B.p[1]) * free;
      d = unit([d[0] + up[0] * bend + side[0] * sway, d[1] + up[1] * bend + side[1] * sway, d[2] + up[2] * bend + side[2] * sway]);
      set3(P, i, pos); set3(D, i, d); const f = carry(flat, d); set3(S, i, f); set3(N, i, cross(d, f)); void face;
      pos = [pos[0] + d[0] * ds, pos[1] + d[1] * ds, pos[2] + d[2] * ds];
    }
    // Across the width: folds that run slantwise, small creases, edges that curl, and a gathered waist here and there.
    const half = width / 2;
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * 2 - 1;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, s = u * length, gather = 1 - 0.2 * Math.max(0, Math.sin(s * 0.52 - t * 1.2 + B.p[3])) ** 2 - 0.05 * Math.sin(s * 2.1 - t * 3 + v), env = 0.45 + 0.55 * u;
        // Long pleats that wander from side to side (silk hangs in them), with slanting folds and small creases crossing.
        const pleat = 0.13 * Math.sin(v * 5.2 + 1.9 * Math.sin(s * 0.42 - t * 1.3 + B.p[1]) + s * 0.25) * (0.55 + 0.45 * Math.sin(s * 0.7 - t * 2 + v + B.p[4]));
        const fold = env * (pleat + 0.17 * Math.sin(v * 2.4 + s * 0.85 - t * 3.3 + B.p[0]) + 0.07 * Math.sin(v * 5.6 - s * 1.9 + t * 2.2 + B.p[2]) + B.crease * 0.035 * Math.sin(v * 11 + s * 5.1 - t * 4.4) * Math.sin(s * 1.3 + v * 3))
          + 0.14 * v * v * v * v * Math.sin(s * 1.4 - t * 2.6 + v);
        const across = v * half * gather, off = fold * half, k = (j * (nu + 1) + i);
        body.put(k, P[i * 3] + S[i * 3] * across + N[i * 3] * off, P[i * 3 + 1] + S[i * 3 + 1] * across + N[i * 3 + 1] * off, P[i * 3 + 2] + S[i * 3 + 2] * across + N[i * 3 + 2] * off);
      }
    }
    const cornerOf = (u, v) => { const i = Math.round(u * nu), j = Math.round((v + 1) / 2 * nv), k = (j * (nu + 1) + i) * 3; return [body.position[k], body.position[k + 1], body.position[k + 2]]; };
    for (const q of strands) {
      const i = Math.round(q.s * nu), root = cornerOf(q.s, q.v), d = at3(D, i), side = at3(S, i), n = at3(N, i);
      // Loose threads hang back along the wind; tassels run on from the end they are tied to, then give in to the air.
      let dir = q.out ? add(mul(d, q.out < 0 ? -0.25 : 1), add(mul(side, q.splay), mul(n, q.lift))) : add(d, mul(side, q.v * 0.5));
      let p = root;
      for (let a = 0; a <= seg; a++) {
        const k = a / seg, flutter = Math.sin(t * q.rate - k * 4 + q.phase) * 0.5 * k, stream = q.out < 0 ? k * 1.6 : k * 0.5;
        const h = unit([dir[0] + d[0] * stream + n[0] * flutter, dir[1] + d[1] * stream + n[1] * flutter - k * B.droop * 1.3, dir[2] + d[2] * stream + n[2] * flutter]);
        const w = unit(cross(h, n)), thick = q.thick * (a === 0 ? 1.4 : 1 - k * 0.65);
        for (const [row, sign] of [[0, -1], [1, 1]]) threads.put(q.base + row * (seg + 1) + a, p[0] + w[0] * thick * sign, p[1] + w[1] * thick * sign, p[2] + w[2] * thick * sign);
        p = add(p, mul(h, q.long / seg));
      }
    }
    const m = Math.round(nu * 0.36);
    return { at, middle: at3(P, m) };
  }
  return hero('cloth', length, [body.done(), threads.done()], shape, { width });
}

// ---------------------------------------------------------------------------------------------- shared by things made of strips
/**
 * Lays a strip along points: three corners across, the middle one raised, so that it has a crease to catch the light.
 * pts: flat x, y, z of nu + 1 points; side: flat directions of its width; wide(u) its half width.
 */
function lay(sheet, base, nu, pts, sides, wide, raise = 0.45) {
  for (let i = 0; i <= nu; i++) {
    const k = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(nu, i + 1) * 3, tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], tz = pts[b + 2] - pts[a + 2];
    let sx = sides[k], sy = sides[k + 1], sz = sides[k + 2]; const tl = tx * tx + ty * ty + tz * tz || 1, q = (sx * tx + sy * ty + sz * tz) / tl; sx -= tx * q; sy -= ty * q; sz -= tz * q;
    // Where its width points along the strip it can't be laid; it grows thin there instead of turning over at once.
    const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1e-6, half = wide(i / nu) * Math.min(1, l * 2.5), w = half / l; sx *= w; sy *= w; sz *= w;
    const nx = ty * sz - tz * sy, ny = tz * sx - tx * sz, nz = tx * sy - ty * sx, m = raise * half / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    sheet.put(base + i, pts[k] - sx, pts[k + 1] - sy, pts[k + 2] - sz);
    sheet.put(base + nu + 1 + i, pts[k] + nx * m, pts[k + 1] + ny * m, pts[k + 2] + nz * m);
    sheet.put(base + 2 * (nu + 1) + i, pts[k] + sx, pts[k + 1] + sy, pts[k + 2] + sz);
  }
}

// ---------------------------------------------------------------------------------------------- the dancer
// Sixteen joints, in heights of the whole figure, facing +z, the pelvis at 0.
// pelvis, chest, neck, head, shoulder elbow hand (left), the same (right), hip knee foot (left), the same (right)
const stance = (...j) => j.flat();
const LEG_L = [[0.055, -0.02, 0], [0.04, -0.26, 0.012], [0.022, -0.51, 0]], LEG_R = [[-0.055, -0.02, 0], [-0.04, -0.26, 0.012], [-0.022, -0.51, 0]];
const UP = [[0, 0, 0], [0, 0.165, 0.006], [0, 0.29, 0.012], [0, 0.37, 0.02]];
const POSES = {
  gather: stance(...UP, [0.095, 0.265, 0], [0.17, 0.13, 0.06], [0.04, 0.04, 0.14], [-0.095, 0.265, 0], [-0.17, 0.13, 0.06], [-0.04, 0.04, 0.14], ...LEG_L, ...LEG_R),
  arabesque: stance([0, 0, 0], [0, 0.15, 0.07], [0, 0.25, 0.15], [0, 0.33, 0.18], [0.095, 0.23, 0.12], [0.25, 0.27, 0.12], [0.41, 0.33, 0.09], [-0.095, 0.23, 0.12], [-0.15, 0.29, 0.29], [-0.16, 0.37, 0.44], ...LEG_L, [-0.055, -0.02, 0], [-0.07, -0.01, -0.25], [-0.09, 0.07, -0.5]),
  crown: stance(...UP, [0.095, 0.27, 0], [0.21, 0.41, 0.03], [0.05, 0.54, 0.05], [-0.095, 0.27, 0], [-0.21, 0.41, 0.03], [-0.05, 0.54, 0.05], ...LEG_L, [-0.055, -0.02, 0], [-0.21, -0.17, 0.1], [-0.035, -0.27, 0.06]),
  leap: stance([0, 0, 0], [0, 0.16, -0.01], [0, 0.285, 0], [0, 0.365, 0.035], [0.095, 0.26, 0.01], [0.12, 0.34, 0.2], [0.09, 0.44, 0.35], [-0.095, 0.26, -0.01], [-0.25, 0.28, -0.11], [-0.41, 0.3, -0.21], [0.055, -0.02, 0], [0.065, -0.1, 0.24], [0.075, -0.15, 0.49], [-0.055, -0.02, 0], [-0.065, -0.12, -0.23], [-0.075, -0.16, -0.48]),
  sweep: stance([0, 0, 0], [0.07, 0.15, 0], [0.15, 0.24, 0], [0.205, 0.29, 0.02], [0.2, 0.18, 0], [0.34, 0.09, 0.07], [0.36, -0.07, 0.14], [0.06, 0.29, 0], [0.04, 0.46, 0], [0.21, 0.54, 0.02], [0.055, -0.02, 0], [0.15, -0.24, 0.01], [0.26, -0.47, 0], [-0.055, -0.02, 0], [-0.075, -0.27, 0.01], [-0.1, -0.51, 0]),
  fold: stance([0, -0.08, -0.03], [0, 0.04, 0.09], [0, 0.11, 0.18], [0, 0.14, 0.245], [0.095, 0.1, 0.14], [0.27, 0.11, 0.02], [0.43, 0.2, -0.12], [-0.095, 0.1, 0.14], [-0.27, 0.11, 0.02], [-0.43, 0.2, -0.12], [0.055, -0.1, -0.03], [0.12, -0.27, 0.15], [0.06, -0.48, 0.02], [-0.055, -0.1, -0.03], [-0.12, -0.27, 0.15], [-0.06, -0.48, 0.02]),
};
const DANCE = ['gather', 'arabesque', 'sweep', 'crown', 'gather', 'fold', 'leap', 'crown'].map((k) => POSES[k]); // two beats each
const BONES = [[0, 1, 0.062, 34], [1, 2, 0.052, 16], [4, 5, 0.026, 8], [5, 6, 0.018, 7], [7, 8, 0.026, 8], [8, 9, 0.018, 7], [10, 11, 0.038, 9], [11, 12, 0.025, 8], [13, 14, 0.038, 9], [14, 15, 0.025, 8], [4, 7, 0.03, 8]];
const HIST = 56, HIST_STEP = 1 / 34;

/** How far the figure has turned: always a little, and in the gesture four whole times round. */
const spinAt = (cue, t) => { const b = cue.beat(t), n = Math.floor((b - 10) / 32), g = gestureAt(cue, t, 10, 7); return b * (Math.PI / 7) + (cue.gesture ? smooth(0, 1, g) * TAU * 4 : (n + (b - 10 - n * 32 >= 7 ? 1 : g * g * (3 - 2 * g))) * TAU * 4) + cue.energy(t) * 0.6; };

/** The sixteen joints as the figure itself knows them, x beats and a half through its dance; whirl: how far drawn up into the crown. */
function stanceAt(x, whirl) {
  const i = Math.floor(x), f = x - i, k = smooth(0, 1, smooth(0.12, 1, f)), P0 = DANCE[(i + 7) % 8], P1 = DANCE[i % 8], P2 = DANCE[(i + 1) % 8], P3 = DANCE[(i + 2) % 8], C = POSES.crown, out = new Array(48);
  for (let a = 0; a < 48; a++) out[a] = mix(P1[a] + 0.5 * k * (P2[a] - P0[a] + k * (2 * P0[a] - 5 * P1[a] + 4 * P2[a] - P3[a] + k * (3 * (P1[a] - P2[a]) + P3[a] - P0[a]))), C[a], whirl * 0.9);
  return out;
}
/** For every limb a direction that it never points away from in the whole dance. Ribbons are wound from there, so they never jump. */
const RESTS = BONES.map(([a, b]) => {
  const seen = []; for (let x = 0; x < 8; x += 0.125) for (const w of [0, 0.5, 1]) { const J = stanceAt(x, w); seen.push(unit([0, 1, 2].map((c) => J[b * 3 + c] - J[a * 3 + c]))); }
  let best = null, top = -2; for (let k = 0; k < 400; k++) { const y = 1 - (k + 0.5) / 200, q = Math.sqrt(1 - y * y), g = k * 2.399963, d = [Math.cos(g) * q, y, Math.sin(g) * q], worst = seen.reduce((n, v) => Math.min(n, dot(v, d)), 1); if (worst > top) { top = worst; best = d; } }
  const e1 = unit(cross(Math.abs(best[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0], best)); return { rest: best, e1, e2: cross(best, e1) };
});

/** The sixteen joints at a moment, in the world about the path, written into `out`. */
function poseAt(cue, t, H, B, out, o = 0) {
  const b = cue.beat(t), x = (((b / 2 + B.start) % 8) + 8) % 8, g = gestureAt(cue, t, 10, 7), whirl = smooth(0, 0.2, g) * smooth(1, 0.8, g), J = stanceAt(x, whirl);
  const p = cue.path(t), spin = spinAt(cue, t) * B.turn, c = Math.cos(spin), s = Math.sin(spin);
  // A leap on the pose made for it, and a rise while she whirls.
  const hop = x - 6, jump = Math.max(0, 1 - hop * hop * 1.3) * 0.34 * (0.5 + cue.energy(t)) + whirl * 0.12 + Math.sin(b * Math.PI) * 0.014;
  for (let j = 0; j < 16; j++) {
    const q = j * 3, v = [J[q], J[q + 1], J[q + 2]];
    out[o + q] = p[0] + (v[0] * c + v[2] * s) * H; out[o + q + 1] = p[1] + (v[1] + jump) * H; out[o + q + 2] = p[2] + (v[2] * c - v[0] * s) * H;
  }
  return spin;
}

/**
 * A dancer with no face and no skin: hundreds of loose ribbons wound round nothing. Her skirt opens as she turns and each ribbon follows
 * the turn a little late, so a spin draws spirals; her hands and head write their own paths in long streamers.
 */
export function dancer(r, laws, { height = 9, detail = 1 } = {}) {
  const L = lawsOf(laws), H = height, full = detail >= 1, few = full ? 1 : detail ? 0.5 : 0.28, broad = full ? 1 : detail ? 1.7 : 1, B = { start: r.int(0, 7), turn: r.side(), droop: 0.55 + L.gravity * 0.9, wild: 0.5 + L.restlessness, neat: L.order, rag: L.age };
  const skirt = new Sheet('skirt', 'ribbon'), body = new Sheet('body', 'ribbon'), long = new Sheet('streamers', 'ribbon'), list = [];
  const ribbon = (sheet, nu, info) => { const tone = [KIND.skin, 1, r()], mark = r(); list.push({ sheet, nu, ...info, ph: r.in(0, TAU), ph2: r.in(0, TAU), luck: mark, base: sheet.grid(nu, 2, (u, v) => [[u, v * 2 - 1, info.glow, mark], tone]) }); };
  const many = (n) => Math.max(2, Math.round(n * few * (0.75 + 0.5 * L.density)));
  // The skirt, three layers of it: short and full on top, long underneath.
  for (let layer = 0; layer < 3; layer++) for (let k = 0, n = many([76, 66, 50][layer]); k < n; k++) {
    // Short in front, where the legs are, and longest behind: a train.
    const angle = (k + r.in(-0.3, 0.3) * (1 - L.order)) / n * TAU, behind = 0.5 - 0.5 * Math.sin(angle);
    ribbon(skirt, full ? 18 : 9, { type: 'skirt', layer, angle, long: H * [0.26, 0.4, 0.55][layer] * (0.62 + 0.75 * behind * behind) * r.in(0.82, 1.15) * (1 - r() * L.age * 0.3), wide: H * r.in(0.012, 0.023), lag: r.in(0.75, 1.05), glow: [0.2, 0.45, 0.75][layer] });
  }
  // The body: ribbons wound round each limb, crossing both ways, some with an end come loose.
  for (const [i, [a, b, thick, n]] of BONES.entries()) for (let k = 0, m = many(n * 1.15); k < m; k++) ribbon(body, full ? 13 : 7, { type: 'wrap', a, b, rest: RESTS[i], thick: H * thick * r.in(0.55, 1.05), angle: r.in(0, TAU), turns: r.side() * r.in(0.5, 1.4), from: r.in(-0.05, 0.35), to: r.in(0.65, 1.08), wide: H * thick * r.in(0.22, 0.38), glow: 0.1 });
  for (let k = 0, n = many(26); k < n; k++) ribbon(body, full ? 13 : 7, { type: 'head', tilt: r.in(-1.2, 1.2), yaw: r.in(0, TAU), wide: H * r.in(0.008, 0.014), arc: r.in(2.4, 4.6), glow: 0.15 });
  // Streamers: from the hands, long enough to draw; from the crown of the head like hair; a few from the feet.
  for (const [joint, n, len, lag] of [[6, 16, 0.85, 1.1], [9, 16, 0.85, 1.1], [3, 30, 0.5, 0.65], [12, 5, 0.34, 0.5], [15, 5, 0.34, 0.5], [2, 10, 0.75, 1.0]]) {
    for (let k = 0, m = many(n); k < m; k++) ribbon(long, full ? 24 : 10, { type: 'trail', joint, long: H * len * r.in(0.45, 1.15), lag: lag * r.in(0.55, 1.1), wide: H * r.in(0.006, 0.014), dir: unit([r.in(-1, 1), r.in(-1, 0.6), r.in(-1, 1)]), glow: r.in(0.4, 1) });
  }

  const hist = new Float64Array(HIST * 48), spins = new Float64Array(HIST), pts = new Float64Array(40 * 3), sides = new Float64Array(40 * 3), sheets = [skirt, body, long];
  function shape(t, cue, me) {
    for (let k = 0; k < HIST; k++) spins[k] = poseAt(cue, t - k * HIST_STEP, H, B, hist, k * 48);
    const at = [...cue.path(t)];
    // Joint j as it was `ago` seconds back, from the place she is now.
    const J = (j, ago) => { const x = clamp(ago / HIST_STEP, 0, HIST - 1.001), i = x | 0, f = x - i, a = i * 48 + j * 3, b = a + 48; return [mix(hist[a], hist[b], f) - at[0], mix(hist[a + 1], hist[b + 1], f) - at[1], mix(hist[a + 2], hist[b + 2], f) - at[2]]; };
    const S = (ago) => { const x = clamp(ago / HIST_STEP, 0, HIST - 1.001), i = x | 0; return mix(spins[i], spins[i + 1], x - i); };
    const whirlAt = (ago) => Math.abs(S(ago) - S(ago + 0.14)) / 0.14; // how fast she turns, radians a second
    const speeds = []; for (let k = 0; k <= 26; k++) speeds.push(whirlAt(k * 0.045));
    const wAt = (ago) => curve(speeds, clamp(ago / 0.045, 0, 26)), e = cue.energy(t), put = (arr, i, x, y, z) => { arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z; };
    for (const q of list) {
      const { nu, type } = q;
      if (type === 'skirt') {
        const ds = q.long / nu, hipNow = J(0, 0), hipLate = J(0, 0.1), rad = H * (0.045 + q.layer * 0.006);
        let p = null;
        for (let i = 0; i <= nu; i++) {
          const u = i / nu, ago = u * q.lag * 0.62, w = wAt(ago), az = q.angle + S(ago) * B.turn + Math.sin(u * 4.2 - t * 3.1 + q.ph) * 0.17 * u * B.wild * (1 - B.neat * 0.5);
          // Turning throws the hem out and up; standing still it hangs, and waves of the last turn still run down it.
          const fling = 1 - Math.exp(-((w / (3.4 * B.droop)) ** 2) - 0.02 * w);
          const el = clamp(0.92 - q.layer * 0.16 + fling * (0.85 + q.layer * 0.08) - u * 0.62 * B.droop * (1 - fling) + Math.sin(u * 5.5 - t * 4.6 + q.ph2) * 0.22 * u + Math.sin(u * 2.3 - t * 2.2 + q.angle * 3) * 0.3 * u * (0.5 + e) + u * u * Math.sin(q.ph) * 0.35, -0.1, 1.75);
          if (!p) p = [hipNow[0] + Math.cos(az) * rad, hipNow[1] + H * 0.015, hipNow[2] + Math.sin(az) * rad];
          // The air she moves through drags the hems back, and they ripple in it.
          const drag = u * u * q.long * 0.55 * (1 - fling * 0.7), ripple = Math.sin(u * 6.5 - t * 5.3 + q.angle * 5) * u * u * H * 0.02 * B.wild;
          put(pts, i, p[0] + (hipLate[0] - hipNow[0]) * u + cue.wind[0] * drag * 0.25 + Math.cos(az) * ripple, p[1] + (hipLate[1] - hipNow[1]) * u * 1.3 + drag * 0.3, p[2] + (hipLate[2] - hipNow[2]) * u - drag + Math.sin(az) * ripple);
          const tw = Math.sin(u * 3 - t * 2.4 + q.ph) * 0.7 * u; put(sides, i, -Math.sin(az) * Math.cos(tw), Math.sin(tw), Math.cos(az) * Math.cos(tw));
          const se = Math.sin(el); p = [p[0] + Math.cos(az) * se * ds, p[1] - Math.cos(el) * ds, p[2] + Math.sin(az) * se * ds];
        }
      } else if (type === 'wrap') {
        const A = J(q.a, 0.012), C = J(q.b, 0.012), axis = unit(sub(C, A)), len = Math.hypot(C[0] - A[0], C[1] - A[1], C[2] - A[2]);
        // The limb as the figure knows it, its ribbons swung over from where the limb rests, and all of it turned with her.
        const cs = Math.cos(S(0.012)), sn = Math.sin(S(0.012)), own = [axis[0] * cs - axis[2] * sn, axis[1], axis[0] * sn + axis[2] * cs], [e1, e2] = [q.rest.e1, q.rest.e2].map((v) => { const w = swung(v, q.rest.rest, own); return [w[0] * cs + w[2] * sn, w[1], w[2] * cs - w[0] * sn]; });
        for (let i = 0; i <= nu; i++) {
          const u = i / nu, along = mix(q.from, q.to, u), ang = q.angle + q.turns * u * TAU + Math.sin(t * 1.3 + q.ph) * 0.25;
          // Full in the middle of the limb, drawn in at the joints; each breathes a little away from it.
          const swell = q.thick * (0.7 + 0.45 * Math.sin(Math.PI * clamp(along)) + 0.16 * Math.sin(u * 7 - t * 5 + q.ph2) * B.wild), c = Math.cos(ang), s = Math.sin(ang);
          const nx = e1[0] * c + e2[0] * s, ny = e1[1] * c + e2[1] * s, nz = e1[2] * c + e2[2] * s;
          put(pts, i, A[0] + axis[0] * len * along + nx * swell, A[1] + axis[1] * len * along + ny * swell, A[2] + axis[2] * len * along + nz * swell);
          const tx = -e1[0] * s + e2[0] * c, ty = -e1[1] * s + e2[1] * c, tz = -e1[2] * s + e2[2] * c, lean = q.turns * TAU * swell / Math.max(0.1, len * (q.to - q.from));
          put(sides, i, axis[0] - tx * lean * 0.3, axis[1] - ty * lean * 0.3, axis[2] - tz * lean * 0.3);
        }
      } else if (type === 'head') {
        const c0 = J(3, 0.02), rad = H * 0.043, spin = S(0.02) * B.turn + q.yaw, ct = Math.cos(q.tilt), st = Math.sin(q.tilt), u1 = [Math.cos(spin), 0, -Math.sin(spin)], u2 = [Math.sin(spin) * st, ct, Math.cos(spin) * st];
        for (let i = 0; i <= nu; i++) {
          const u = i / nu, a = u * q.arc + q.ph, swell = rad * (1 + 0.1 * Math.sin(a * 3 + q.ph2)), c = Math.cos(a) * swell, s = Math.sin(a) * swell * 1.18;
          put(pts, i, c0[0] + u1[0] * c + u2[0] * s, c0[1] + u1[1] * c + u2[1] * s, c0[2] + u1[2] * c + u2[2] * s);
          const n = cross(u1, u2); put(sides, i, n[0], n[1], n[2]);
        }
      } else {
        const hand = q.joint === 6 || q.joint === 9, spread = H * (hand ? 0.02 : 0.035);
        for (let i = 0; i <= nu; i++) {
          const u = i / nu, ago = u * q.lag, p = J(q.joint, ago), sinks = u * u * q.long * 0.36 * B.droop, flow = u * q.long * 0.42, spin = S(ago) * B.turn * 0.0;
          // Where the joint was is where the streamer is now; what length the movement leaves over hangs and flutters.
          const wx = Math.sin(u * 7.3 - t * 4.1 + q.ph) * u * H * 0.035 * B.wild, wy = Math.sin(u * 5.1 - t * 3.3 + q.ph2) * u * H * 0.033 * B.wild, wz = Math.cos(u * 6.2 - t * 3.7 + q.ph) * u * H * 0.035 * B.wild;
          put(pts, i, p[0] + q.dir[0] * (spread * Math.min(1, u * 6) + flow * 0.5) + wx + spin, p[1] + q.dir[1] * flow * 0.4 - sinks + wy, p[2] + q.dir[2] * (spread * Math.min(1, u * 6) + flow * 0.5) - flow * 0.25 + wz);
          const tw = q.ph + u * 5 - t * 2.6; put(sides, i, Math.cos(tw), Math.sin(tw * 0.7), Math.sin(tw));
        }
      }
      const tip = type === 'wrap' || type === 'head' ? 0.6 : 0.12;
      lay(q.sheet, q.base, nu, pts, sides, (u) => broad * q.wide * (type === 'skirt' ? (0.5 + 0.7 * Math.sin(u * 2.4)) * (u > 0.6 ? 1 - ((u - 0.6) / 0.4) * 0.88 : 1) : mix(1, tip, u * u)) * (u > 0.93 ? mix(1, 0.25, (u - 0.93) / 0.07) : 1));
    }
    const chest = J(1, 0);
    me.lamps = [{ x: chest[0], y: chest[1], z: chest[2], reach: 7 + H * 2.2, r: 1, g: 0.45, b: 0.14, strength: 5 + H * H * (0.16 + 0.2 * e) }];
    me.voice = e; me.heart = chest;
    return { at, middle: [0, H * 0.02, 0] };
  }
  return hero('dancer', H, sheets.map((s) => s.done()), shape);
}

// ---------------------------------------------------------------------------------------------- the flock of pages
/** The stream the pages fly in: where the journey was a moment ago, winding a little as it goes. */
function streamAt(cue, t, B, late) {
  const q = t - late, p = cue.path(q), v = velocity(cue.path, q), f = unit([v[0], v[1], v[2] + 1e-4]), side = unit(cross([0, 1, 0], f)), up = cross(f, side);
  const back = late * B.trail, wind = Math.sin(late * 2.1 - t * 1.25 + B.phase) * B.snake * Math.min(1, late * 1.3), lift = Math.sin(late * 2.9 - t * 1.75 + B.phase * 2) * B.snake * 0.62 * Math.min(1, late * 1.3);
  return { p: [p[0] - f[0] * back + side[0] * wind + up[0] * lift, p[1] - f[1] * back + side[1] * wind + up[1] * lift, p[2] - f[2] * back + side[2] * wind + up[2] * lift], f, side, up };
}

/**
 * Hundreds of written pages let loose. They stream after their leader like starlings, beat like wings on the music, and once in a while
 * wind themselves into a turning ball and burst out of it again.
 */
export function pages(r, laws, { count = 360, size = 1.15, detail = 1 } = {}) {
  const L = lawsOf(laws), n = Math.round((detail ? count : count * 0.22) * (0.65 + 0.7 * L.density)), nu = detail ? 6 : 2, nv = detail ? 4 : 1;
  const B = { phase: r.in(0, TAU), trail: 5.2 * (1.15 - 0.3 * L.gravity), snake: 1.9 + 2.2 * (1 - L.order), reach: 2.15, roll: 0.55 + 0.9 * (1 - L.order), loose: 0.35 + 0.8 * (1 - L.order), wild: 0.45 + L.restlessness, span: 16 };
  const sheet = new Sheet('pages', 'ink'), list = [];
  for (let k = 0; k < n; k++) {
    // Most are small; a handful are large and lead, so that the eye has something to hold.
    const lead = k < 9, late = lead ? r.in(0, 0.5) : Math.pow(r(), 1.15) * 2.5, big = lead ? r.in(1.5, 2.1) : r.in(0.6, 1.15), luck = r(), stray = !lead && r.yes(0.05 + 0.07 * L.openness);
    const w = size * big * (L.age > 0.6 && r.yes(L.age - 0.5) ? r.in(0.45, 0.8) : 1) * 0.74, h = size * big;
    const q = { late, w, h, lead, luck, angle: r.in(0, TAU), out: (stray ? r.in(1.7, 2.8) : Math.sqrt(r()) * 1.05) * (lead ? 0.6 : 1), ph: r.in(0, TAU), ph2: r.in(0, TAU), ph3: r.in(0, TAU), rate: r.in(0.85, 1.25), curl: r.in(-1, 1), ball: [r.in(-1, 1), r.in(0, TAU)], tilt: r.in(-1, 1), seed: r.int(1, 99999) };
    const tone = [KIND.stone, 1, luck];
    q.base = sheet.grid(nu, nv, (u, v) => [[u, v, luck, w / h], tone]); list.push(q);
  }
  function shape(t, cue, me) {
    const at = [...cue.path(t)], g = gestureAt(cue, t, 12, 9), ball = smooth(0, 0.32, g) * smooth(1, 0.66, g), burst = smooth(0.62, 0.76, g) * smooth(1, 0.78, g), e = cue.energy(t), beat = cue.beat(t);
    // The stream is worked out at a few places along it and read off between them.
    const N = 40, line = []; for (let i = 0; i <= N; i++) line.push(streamAt(cue, t, B, i / N * 2.6));
    const read = (late) => { const x = clamp(late / 2.6 * N, 0, N - 1e-3), i = x | 0, f = x - i, a = line[i], b = line[i + 1]; return { p: lerp(a.p, b.p, f), f: lerp(a.f, b.f, f), side: lerp(a.side, b.side, f), up: lerp(a.up, b.up, f) }; };
    const heart = read(0.55).p, spin = beat * 0.42;
    for (const q of list) {
      const s = read(q.late), swirl = q.angle + t * 0.55 * (q.lead ? 0.5 : 1) - q.late * 2.4, breathe = 1 + 0.32 * Math.sin(q.late * 4.6 - t * 2.3 + B.phase) + 0.14 * Math.sin(beat * Math.PI - q.late * 5) * e;
      const rad = B.reach * q.out * breathe * (0.25 + 0.75 * smooth(0, 0.7, q.late + 0.12) * (1 - 0.55 * smooth(1.5, 2.6, q.late)));
      const flit = (a, b) => Math.sin(t * a * q.rate + q.ph * b) * B.loose;
      let p = [0, 1, 2].map((c) => s.p[c] + (s.side[c] * Math.cos(swirl) + s.up[c] * Math.sin(swirl) * 0.72) * rad + [flit(1.7, 1), flit(2.3, 2) * 0.7, flit(1.3, 3)][c]);
      // Which way the page faces: along the stream, rolled and pitched by its own restlessness.
      let along = unit(add(s.f, [flit(0.9, 4) * 0.55, flit(1.1, 5) * 0.45, flit(0.7, 6) * 0.55])), across = carry(add(s.side, mul(s.up, Math.sin(swirl * 1.0) * 0.5 + flit(1.4, 7) * 0.4)), along);
      across = about(across, along, q.tilt * B.roll + 0.35);
      if (ball > 0) {
        // Rings turning round one another, each page lying along its ring.
        const band = Math.round(q.ball[0] * 4), y = band / 4.4 + q.ball[0] * 0.02, around = q.ball[1] + spin * (band % 2 ? 1.25 : -0.9), R = 4.4 * (0.93 + 0.1 * Math.min(1, q.out)) * (1 + 0.07 * Math.sin(beat * TAU - band * 0.7)) * (1 + burst * 1.5), ring = Math.sqrt(Math.max(0, 1 - y * y * 0.92));
        const target = [heart[0] + Math.cos(around) * ring * R, heart[1] + y * R * 0.9, heart[2] + Math.sin(around) * ring * R], k = smooth(0, 1, clamp(ball * 1.35 - q.late * 0.13));
        p = lerp(p, target, k);
        // In its ring it lies along the ring and stands across it, and that whole frame goes round.
        const stand = unit([-y, ring, 0]), lies = twice([0, Math.sin(-around / 2), 0, Math.cos(around / 2)], turnOf([0, 0, 1], stand, cross([0, 0, 1], stand)));
        [along, across] = frameOf(between(turnOf(along, across, cross(along, across)), lies, k));
      }
      const face = cross(along, across);
      // Each beat the pages strike like wings, the stroke running back along the flock; between beats they curl and flutter.
      const stroke = Math.sin((beat - q.late * 0.9) * TAU * 0.5 + q.ph * 0.25 * (1 - L.order)), flap = stroke * (0.25 + 0.75 * e) * 0.95 + Math.sin(t * 7.3 * q.rate + q.ph2) * 0.16 * B.wild, curl = q.curl * 0.3 * (0.6 + L.age);
      for (let j = 0; j <= nv; j++) {
        const v = j / nv * 2 - 1;
        for (let i = 0; i <= nu; i++) {
          const u = i / nu * 2 - 1, au = Math.abs(u), bend = flap * au * (0.55 + 0.45 * au), x = u * q.w * 0.5 * Math.cos(bend * 0.8), y = v * q.h * 0.5;
          const z = Math.sin(bend) * au * q.w * 0.5 + curl * q.h * 0.14 * (v * v - 0.33) + Math.max(0, u * v - 0.35) * q.curl * q.w * 0.28 + Math.sin(v * 3 + t * 6 + q.ph3) * q.h * 0.022 * B.wild;
          sheet.put(q.base + j * (nu + 1) + i, p[0] - at[0] + across[0] * x + along[0] * y + face[0] * z, p[1] - at[1] + across[1] * x + along[1] * y + face[1] * z, p[2] - at[2] + across[2] * x + along[2] * y + face[2] * z);
        }
      }
    }
    const mid = sub(heart, at), tail = sub(read(1.4).p, at);
    me.lamps = [mid, tail].map((m, k) => ({ x: m[0], y: m[1], z: m[2], reach: 16, r: 1, g: 0.66, b: 0.25, strength: (k ? 3 : 6) * (0.35 + e) })); me.voice = e;
    return { at, middle: lerp(mid, tail, 0.22 * (1 - ball)) };
  }
  return hero('pages', 16, [sheet.done()], shape);
}

// ---------------------------------------------------------------------------------------------- round things, and sparks
/** A tube along points (flat x, y, z): the sheet holds (nu + 1) by (sides + 1) corners from `base`. radius(u), and a squash across.
    from: where its first seam points, or a function of u for where it points all along. Give one that moves with the body and never lies along
    the tube, or the tube will twist at once. */
function sleeve(sheet, base, nu, sides, pts, radius, squash = 1, from = [1, 0, 0]) {
  const all = typeof from === 'function'; let [sx, sy, sz] = all ? from(0) : from;
  for (let i = 0; i <= nu; i++) {
    if (all) [sx, sy, sz] = from(i / nu);
    const k = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(nu, i + 1) * 3; let tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], tz = pts[b + 2] - pts[a + 2]; const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const q = sx * tx + sy * ty + sz * tz; sx -= tx * q; sy -= ty * q; sz -= tz * q; let l = Math.sqrt(sx * sx + sy * sy + sz * sz); if (l < 0.2) { sx = -tz; sy = 0; sz = tx; l = Math.sqrt(sx * sx + sz * sz); if (l < 0.2) { sx = 0; sy = tz; sz = -ty; l = Math.sqrt(sy * sy + sz * sz); } } sx /= l; sy /= l; sz /= l;
    const ux = ty * sz - tz * sy, uy = tz * sx - tx * sz, uz = tx * sy - ty * sx, rad = radius(i / nu);
    for (let j = 0; j <= sides; j++) { const an = j / sides * TAU, c = Math.cos(an) * rad, s = Math.sin(an) * rad * squash; sheet.put(base + j * (nu + 1) + i, pts[k] + sx * c + ux * s, pts[k + 1] + sy * c + uy * s, pts[k + 2] + sz * c + uz * s); }
  }
}
/** Small bright points that leave a source, rise and go out. from(ago) says where the source was that many seconds ago. */
function sparks(r, count, life, rise, spread, size) {
  const sheet = new Sheet('sparks', 'spark'), list = Array.from({ length: count }, () => ({ phase: r(), rate: r.in(0.7, 1.3), x: r.in(-1, 1), z: r.in(-1, 1), y: r.in(0.6, 1.3), a: r.in(0, TAU), size: size * r.in(0.5, 1.5) }));
  for (const s of list) { s.base = sheet.count; const luck = r(); for (let k = 0; k < 4; k++) sheet.corner(k & 1 ? 1 : -1, k & 2 ? 1 : -1, luck, 0, [KIND.lamp, 1, luck]); const b = s.base; sheet.faces.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  const set = (t, from, burst = 0) => {
    for (const s of list) {
      const age = (((t * s.rate / life + s.phase) % 1) + 1) % 1, p = from(age * life), out = spread * (0.2 + age) * (1 + burst), w = s.size * (1 - age) * Math.min(1, age * 20) * (0.6 + 0.4 * Math.sin(t * 23 + s.a * 9)) * (1 + burst * 0.8);
      const x = p[0] + s.x * out + Math.sin(t * 2.1 + s.a + age * 6) * spread * 0.9 * age, y = p[1] + age * rise * s.y * (1 + burst * 0.6), z = p[2] + s.z * out + Math.cos(t * 1.7 + s.a + age * 5) * spread * 0.9 * age;
      for (let k = 0; k < 4; k++) sheet.put(s.base + k, x, y, z);
      // The corners all sit on the point; the material spreads them to face the camera by this size.
      for (let k = 0; k < 4; k++) sheet.uv[(s.base + k) * 4 + 3] = w;
    }
  };
  return { sheet, set };
}

// ---------------------------------------------------------------------------------------------- the lantern
/**
 * A paper lantern with a flame in it, the only warm light. It floats: it bobs, leans against every change of pace a moment late, and
 * trails paper tails and sparks. Its one gesture is a sigh: the flame leaps, the paper swells bright, and up it goes.
 */
export function lantern(r, laws, { size = 4.4, detail = 1 } = {}) {
  const L = lawsOf(laws), H = size, R = H * 0.36 * r.in(0.94, 1.08), nu = detail ? 112 : 32, nv = detail ? 66 : 18, ribs = 9 + r.int(0, 3), staves = detail ? 10 : 8;
  const B = { phase: r.in(0, TAU), lean: 0.6 + 0.8 * (1 - L.gravity), sag: 0.028 + 0.03 * L.age, squash: r.in(0.94, 1.04) };
  const paper = new Sheet('paper', 'lantern'), frame = new Sheet('frame', 'wood'), tails = new Sheet('tails', 'tassel'), flame = new Sheet('flame', 'flame');
  const seed = r(); paper.grid(nu, nv, (u, v) => [[u, v, seed, ribs], [KIND.lamp, 1, seed]]);
  // Profile: narrow at the open foot, full a little above the middle, drawn in to the crown.
  const profile = (v) => R * curve([0.56, 0.82, 0.96, 1.02, 1.0, 0.91, 0.74, 0.5, 0.3], v * 8), height = (v) => (v - 0.5) * H * B.squash;
  const ring = detail ? 64 : 16, hoops = [[0.0, 0.028], [0.012, 0.012], [1.0, 0.035], [0.985, 0.014]].map(([v, th]) => ({ v, th: th * H * 0.6, base: frame.grid(ring, 5, (u) => [[u, 0, 0, 0], [KIND.growth, 1, r()]]) }));
  const wires = [0, 1, 2, 3].map((k) => ({ k, base: frame.grid(10, 4, (u) => [[u, 0, 0, 0], [KIND.metal, 1, r()]]) })), handle = frame.grid(20, 4, (u) => [[u, 0, 0, 0], [KIND.growth, 1, r()]]);
  const tailSeg = detail ? 30 : 8, strips = Array.from({ length: detail ? 9 : 4 }, (_, k) => ({ a: (k / 9) * TAU + r.in(-0.2, 0.2), long: H * r.in(0.5, 1.25) * (1 - 0.3 * L.age * r()), wide: H * r.in(0.016, 0.03), ph: r.in(0, TAU), lag: r.in(0.5, 0.9), base: tails.grid(tailSeg, 2, (u, v) => [[u, v * 2 - 1, 0, r()], [KIND.skin, 1, r()]]) }));
  const threads = Array.from({ length: detail ? 46 : 8 }, () => ({ a: r.in(0, TAU), rad: Math.sqrt(r()), long: H * r.in(0.16, 0.34), ph: r.in(0, TAU), base: tails.grid(8, 1, (u, v) => [[u, v * 2 - 1, 1, r()], [KIND.skin, 1, r()]]) }));
  const cord = tails.grid(8, 2, (u, v) => [[u, v * 2 - 1, 1, 0.5], [KIND.skin, 1, 0.5]]);
  const fire = flame.grid(20, 18, (u, v) => [[u, v, 0, 0], [KIND.lamp, 1, 0.5]]), glints = sparks(r, detail ? 110 : 20, 3.2, H * 1.3, H * 0.5, H * 0.0065);

  /** Where the lantern is and how it leans, at any moment. */
  function pose(t, cue) {
    const b = cue.beat(t), g = gestureAt(cue, t, 14, 6), sigh = g > 0 && g < 1 ? smooth(0, 0.18, g) * smooth(1, 0.35, g) : 0, lift = g > 0 && g < 1 ? Math.sin(Math.PI * smooth(0.05, 1, g)) ** 2 : 0;
    const p = cue.path(t), v0 = velocity(cue.path, t - 0.55, 0.25), v1 = velocity(cue.path, t - 0.1, 0.25);
    const c = [p[0] + Math.sin(t * 0.61 + B.phase) * 0.55, p[1] + Math.sin(t * 0.93 + B.phase) * 0.42 + lift * H * 0.75 + Math.sin(b * Math.PI) * 0.07 * cue.energy(t), p[2] + Math.cos(t * 0.47 + B.phase) * 0.45];
    // The flame end leads: it leans the way it is pushed, and swings back late.
    const tiltX = clamp((v1[0] - v0[0]) * 0.07 + v1[0] * 0.012, -0.3, 0.3) + Math.sin(t * 1.13 + B.phase) * 0.085 * B.lean + lift * 0.16, tiltZ = clamp((v1[2] - v0[2]) * 0.07 + v1[2] * 0.022, -0.3, 0.3) + Math.sin(t * 0.87) * 0.07 * B.lean;
    const up = unit([Math.sin(tiltX), 1, Math.sin(tiltZ)]), side = carry([Math.cos(t * 0.17 + B.phase), 0, Math.sin(t * 0.17 + B.phase)], up), fwd = cross(side, up);
    const flicker = 1 + wander(t * 9, 3) * 0.14 + wander(t * 23, 4) * 0.08, beat = Math.exp(-(b - Math.floor(b)) * 4) * cue.energy(t);
    return { c, up, side, fwd, sigh, flare: flicker * (0.75 + 0.35 * beat) + sigh * 1.15, swell: 1 + beat * 0.018 + sigh * 0.09 };
  }
  const loc = (P, x, y, z) => [x * P.side[0] + y * P.up[0] + z * P.fwd[0], x * P.side[1] + y * P.up[1] + z * P.fwd[1], x * P.side[2] + y * P.up[2] + z * P.fwd[2]];
  const pts = new Float64Array(70 * 3), sides = new Float64Array(70 * 3), set = (arr, i, v) => { arr[i * 3] = v[0]; arr[i * 3 + 1] = v[1]; arr[i * 3 + 2] = v[2]; };

  function shape(t, cue, me) {
    const P = pose(t, cue), at = [...cue.path(t)], o = sub(P.c, at), W = (x, y, z) => add(o, loc(P, x, y, z));
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, rad = profile(v), y = height(v);
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, a = u * TAU;
        // Paper sags between the hoops and between the staves, and breathes with the fire in it.
        const between = Math.sin(v * ribs * Math.PI) ** 2, stave = Math.sin(u * staves * Math.PI) ** 2, sag = 1 - between * B.sag - stave * B.sag * 0.8 * (0.4 + between) + Math.sin(a * 3 + v * 11 + t * 2.4) * 0.006 + wander(u * 40 + v * 13, 9) * 0.008 * L.age;
        const q = rad * sag * (1 + (P.swell - 1) * Math.sin(v * Math.PI)), w = W(Math.sin(a) * q, y, Math.cos(a) * q);
        paper.put(j * (nu + 1) + i, w[0], w[1], w[2]);
      }
    }
    for (const h of hoops) { const rad = profile(h.v) * 1.008; for (let i = 0; i <= ring; i++) { const a = i / ring * TAU; set(pts, i, W(Math.sin(a) * rad, height(h.v), Math.cos(a) * rad)); } sleeve(frame, h.base, ring, 5, pts, () => h.th * 0.6); }
    for (const q of wires) { const a = q.k / 4 * TAU + 0.4; for (let i = 0; i <= 10; i++) { const u = i / 10; set(pts, i, W(Math.sin(a) * profile(0) * (1 - u), height(0) - H * 0.02 + u * u * H * 0.05, Math.cos(a) * profile(0) * (1 - u))); } sleeve(frame, q.base, 10, 4, pts, () => H * 0.004); }
    for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI; set(pts, i, W(Math.cos(a) * profile(1) * 0.7, height(1) + Math.sin(a) * H * 0.12, 0)); } sleeve(frame, handle, 20, 4, pts, () => H * 0.008);
    const heart = W(0, height(0) + H * 0.2, 0);
    // The fire: a drop that leans and licks.
    for (let j = 0; j <= 18; j++) {
      const v = j / 18, rad = H * 0.07 * Math.sin(Math.PI * Math.min(1, v * 0.62 + 0.38)) ** 1.2 * (1 - v * 0.2) * Math.min(1, v * 5 + 0.2) * (0.85 + 0.2 * P.flare), y = height(0) + H * 0.03 + v * H * 0.26 * (0.7 + 0.32 * P.flare);
      const lick = [wander(t * 5.3 - v * 2.2, 21) * H * 0.05 * v * v, wander(t * 4.7 - v * 2.6, 22) * H * 0.05 * v * v];
      for (let i = 0; i <= 20; i++) { const a = i / 20 * TAU, w = W(Math.sin(a) * rad + lick[0], y, Math.cos(a) * rad + lick[1]); flame.put(fire + j * 21 + i, w[0], w[1], w[2]); }
    }
    // Tails: each point of a tail is where the lantern's foot was a moment ago, and then it hangs.
    const past = []; for (let k = 0; k <= 12; k++) { const Q = pose(t - k * 0.09, cue); past.push({ ...Q, c: sub(Q.c, at) }); }
    const foot = (ago, x, y, z) => { const q = clamp(ago / 0.09, 0, 11.999), i = q | 0, f = q - i, a = past[i], b = past[i + 1]; return lerp(add(a.c, loc(a, x, y, z)), add(b.c, loc(b, x, y, z)), f); };
    for (const s of strips) {
      for (let i = 0; i <= tailSeg; i++) {
        const u = i / tailSeg, q = foot(u * s.lag, Math.sin(s.a) * profile(0), height(0), Math.cos(s.a) * profile(0)), wave = Math.sin(u * 6.5 - t * 3.6 + s.ph) * u * H * 0.07;
        set(pts, i, [q[0] + cue.wind[0] * u * u * s.long * 0.12 + Math.sin(s.a) * u * H * 0.12 + Math.cos(s.a) * wave, q[1] - u * s.long * 0.85 + u * u * s.long * 0.16, q[2] + cue.wind[2] * u * u * s.long * 0.14 + Math.cos(s.a) * u * H * 0.12 - Math.sin(s.a) * wave]);
        const tw = s.a + u * 2.4 * Math.sin(t * 1.3 + s.ph); set(sides, i, [Math.cos(tw), Math.sin(u * 4 - t * 2 + s.ph) * 0.2, -Math.sin(tw)]);
      }
      lay(tails, s.base, tailSeg, pts, sides, (u) => s.wide * (1 - u * u * 0.7), 0.25);
    }
    const knot = height(0) - H * 0.09;
    for (let i = 0; i <= 8; i++) { const u = i / 8, q = foot(u * 0.12, 0, height(0) - u * H * 0.09, 0); set(pts, i, q); set(sides, i, P.side); }
    lay(tails, cord, 8, pts, sides, (u) => H * (0.006 + u * u * u * 0.022), 1);
    for (const s of threads) {
      for (let i = 0; i <= 8; i++) {
        const u = i / 8, q = foot(0.12 + u * 0.3, Math.sin(s.a) * s.rad * H * 0.03, knot, Math.cos(s.a) * s.rad * H * 0.03);
        set(pts, i, [q[0] + Math.sin(s.a) * u * H * 0.04 * s.rad + Math.sin(u * 3 - t * 2.8 + s.ph) * u * H * 0.025, q[1] - u * s.long, q[2] + Math.cos(s.a) * u * H * 0.04 * s.rad]);
        set(sides, i, [Math.cos(s.a), 0, -Math.sin(s.a)]);
      }
      const nx = 9; for (let i = 0; i <= 8; i++) for (const [row, sg] of [[0, -1], [1, 1]]) flameless(tails, s.base + row * nx + i, pts, sides, i, H * 0.0035 * sg);
    }
    glints.set(t, (ago) => { const q = clamp(ago / 0.09, 0, 11.999), i = q | 0, c = lerp(past[i].c, past[i + 1].c, q - i); return [c[0], c[1] + height(1), c[2]]; }, P.sigh);
    me.heart = heart; me.flare = P.flare; me.voice = P.flare;
    me.lamps = [{ x: heart[0], y: heart[1], z: heart[2], reach: H * 9, r: 1, g: 0.54, b: 0.18, strength: H * H * 1.5 * P.flare }];
    return { at, middle: [o[0], o[1] - H * 0.22, o[2]] };
  }
  return hero('lantern', H * 1.5, [paper.done(), frame.done(), tails.done(), flame.done(), glints.sheet.done()], shape);
}
/** A plain thread: two corners either side of a point. */
function flameless(sheet, k, pts, sides, i, w) { sheet.put(k, pts[i * 3] + sides[i * 3] * w, pts[i * 3 + 1] + sides[i * 3 + 1] * w, pts[i * 3 + 2] + sides[i * 3 + 2] * w); }

// ---------------------------------------------------------------------------------------------- the white bird
/**
 * A great white bird, the only white thing, its wing tips dark. Every flight feather is its own leaf on a jointed wing: the stroke goes
 * down broad and comes up folded, the tips follow late and bend under the load, and between strokes it holds still and glides.
 */
export function bird(r, laws, { span = 12, detail = 1 } = {}) {
  const L = lawsOf(laws), W = span, B = { phase: r.in(0, 2), full: 0.9 + 0.25 * r(), heavy: L.gravity, ragged: L.age };
  const body = new Sheet('body', 'down'), feathers = new Sheet('feathers', 'feather'), face = new Sheet('face', 'horn');
  const fu = detail ? 12 : 4, fv = detail ? 4 : 2, list = [];
  const feather = (info) => {
    const luck = r(), e = { ...info, ph: r.in(0, TAU), long: info.long * r.in(0.96, 1.04) * (info.dark > 0.5 && r.yes(L.age * 0.35) ? r.in(0.6, 0.85) : 1), base: feathers.grid(fu, fv, (u, v) => [[u, v * 2 - 1, info.dark, luck], [KIND.skin, 1, luck]]) };
    list.push(e);
  };
  for (const side of [-1, 1]) {
    // Primaries fan from the hand, secondaries run along the forearm, and two ranks of coverts lie over their roots.
    for (let k = 0; k < 11; k++) feather({ side, type: 'primary', k: k / 10, long: W * (0.185 + 0.09 * Math.sin((k / 10) * 2.3)), wide: W * (0.033 - 0.011 * (k / 10)), dark: 0.35 + 0.65 * smooth(0, 0.45, k / 10), layer: 0 });
    for (let k = 0; k < 16; k++) feather({ side, type: 'secondary', k: k / 15, long: W * (0.18 + 0.03 * (k / 15)), wide: W * 0.043, dark: k % 1 === 0 ? 0.12 : 0, layer: 0 });
    for (let k = 0; k < 6; k++) feather({ side, type: 'tertial', k: k / 5, long: W * (0.18 - 0.014 * k), wide: W * 0.048, dark: 0, layer: 0 });
    for (const [layer, n, long] of [[1, 24, 0.108], [2, 26, 0.064], [3, 24, 0.042]]) for (let k = 0; k < n; k++) feather({ side, type: 'covert', k: k / (n - 1), long: W * long * r.in(0.9, 1.15), wide: W * (0.026 + 0.006 * (layer === 1)), dark: 0, layer });
  }
  for (let k = 0; k < 13; k++) feather({ side: 0, type: 'tail', k: k / 12, long: W * (0.235 - 0.05 * Math.abs(k / 6 - 1) ** 2), wide: W * 0.027, dark: 0, layer: 0 });
  for (let k = 0; k < 9; k++) feather({ side: 0, type: 'rump', k: k / 8, long: W * 0.11, wide: W * 0.024, dark: 0, layer: 1 });
  // Body: one loft from the root of the tail to the root of the beak.
  const bu = detail ? 60 : 16, bs = detail ? 28 : 8, trunk = body.grid(bu, bs, (u, v) => [[u, v, 0, 0], [KIND.skin, 1, 0.5]]);
  const arms = [-1, 1].map((side) => ({ side, base: body.grid(24, 10, (u, v) => [[u, v, 1, 0], [KIND.skin, 1, 0.4]]) }));
  const beak = face.grid(10, 10, (u, v) => [[u, v, 0, 0], [KIND.stone, 1, 0.5]]), jaw = face.grid(8, 8, (u, v) => [[u, v, 0, 0], [KIND.stone, 1, 0.5]]);
  const eyes = [-1, 1].map((side) => ({ side, base: face.grid(6, 8, (u, v) => [[u, v, 1, 0], [KIND.glass, 1, 0.5]]) }));

  /** The stroke: where it is in the beat, how strong, and how much is glide. */
  function stroke(t, cue) {
    const b = cue.beat(t), g = gestureAt(cue, t, 14, 8), glide = g > 0 && g < 1 ? smooth(0, 0.12, g) * smooth(0.74, 0.62, g) : 0, deep = g > 0 && g < 1 ? smooth(0.68, 0.76, g) * smooth(1, 0.88, g) : 0, e = cue.energy(t);
    const x = (b / 2 + B.phase) % 1, f = x < 0 ? x + 1 : x, down = 0.56, ph = f < down ? Math.PI * 0.5 + (f / down) * Math.PI : Math.PI * 1.5 + ((f - down) / (1 - down)) * Math.PI;
    return { ph, amp: B.full * (0.4 + 0.75 * smooth(0.15, 0.75, e) + deep * 0.45) * (1 - glide * 0.92), glide, deep, g };
  }
  function attitude(t, cue) {
    const v = velocity(cue.path, t, 0.2), h = Math.atan2(v[0], v[2] + 1e-6), h2 = (() => { const q = velocity(cue.path, t + 0.5, 0.2); return Math.atan2(q[0], q[2] + 1e-6); })();
    const g = gestureAt(cue, t, 14, 8), turn = Math.atan2(Math.sin(h2 - h), Math.cos(h2 - h)), bank = clamp(-turn * 2, -0.6, 0.6) + (g > 0 && g < 1 ? Math.sin(Math.PI * smooth(0.1, 0.72, g)) * 0.75 : 0) + Math.sin(t * 0.47) * 0.06;
    const pitch = Math.atan2(v[1], Math.hypot(v[0], v[2]) + 1e-6) * 0.7;
    let f = unit([Math.sin(h) * Math.cos(pitch), Math.sin(pitch), Math.cos(h) * Math.cos(pitch)]), s = unit(cross([0, 1, 0], f)); s = about(s, f, bank); return { f, s, u: cross(f, s) };
  }
  const pts = new Float64Array(64 * 3), sides = new Float64Array(64 * 3);
  /** The upper side of a wing that is raised by el: it tips over with the wing, all the way up. */
  const above = (side, el) => [-side * Math.sin(el), Math.cos(el), 0];

  function shape(t, cue, me) {
    const at = [...cue.path(t)], A = attitude(t, cue), S = stroke(t, cue), bob = -Math.cos(S.ph) * 0.022 * W * S.amp * (0.6 + B.heavy) + Math.sin(t * 0.8) * 0.06;
    const world = (p) => [A.s[0] * p[0] + A.u[0] * (p[1] + bob) + A.f[0] * p[2], A.s[1] * p[0] + A.u[1] * (p[1] + bob) + A.f[1] * p[2], A.s[2] * p[0] + A.u[2] * (p[1] + bob) + A.f[2] * p[2]];
    // The wing's bones, for one side, as they are `late` radians of the stroke behind the shoulder.
    const wing = (side) => {
      const lift = (late) => Math.sin(S.ph - late) * S.amp, up = Math.cos(S.ph - 0.25), rising = (up + Math.sqrt(up * up + 0.1)) / 2 * S.amp * (1 - S.glide), loading = -Math.cos(S.ph - 0.5) * S.amp;
      const e1 = lift(0) * 0.52 + 0.14 + S.glide * 0.04, e2 = lift(0.45) * 0.72 + 0.12 - rising * 0.1, e3 = lift(1.05) * 0.95 + 0.02 + S.glide * 0.13;
      const w1 = 0.2 + rising * 0.3, w2 = -0.34 + rising * 0.12 + S.glide * 0.08, w3 = 0.16 + rising * 0.95;
      const dir = (el, back) => [side * Math.cos(el) * Math.cos(back), Math.sin(el), -Math.sin(back) * Math.cos(el)];
      const sh = [side * W * 0.027, W * 0.01, W * 0.055], el = add(sh, mul(dir(e1, w1), W * 0.105)), wr = add(el, mul(dir(e2, w2), W * 0.135)), ha = add(wr, mul(dir(e3, w3), W * 0.085));
      return { sh, el, wr, ha, e1, e2, e3, w3, rising, loading, dir };
    };
    const wings = { [-1]: wing(-1), 1: wing(1) };
    for (const q of list) {
      let root, d, flat, bend = 0, twist = 0;
      if (q.side) {
        const w = wings[q.side], k = q.k;
        if (q.type === 'primary') {
          // Outer primaries point along the hand; inner ones swing round to trail backwards. The outermost spread like fingers.
          const sweep = mix(1.34, 0.02, k ** 0.85) + w.rising * 0.55 * k + (1 - w.rising) * -0.06 * k;
          const el = mix(w.e2, w.e3, k) + (k > 0.55 ? (k - 0.55) * 0.3 * (w.loading + S.glide * 0.6) : 0);
          root = lerp(w.wr, w.ha, k * 0.95); d = w.dir(el, w.w3 * k + sweep); flat = above(q.side, el); bend = (w.loading * 0.17 + S.glide * 0.07) * k; twist = -w.loading * 0.25 * k;
        } else if (q.type === 'secondary' || q.type === 'tertial') {
          const tert = q.type === 'tertial'; root = tert ? lerp(w.sh, w.el, k) : lerp(w.el, w.wr, k); const el = (tert ? w.e1 * 0.4 : w.e2 * 0.55) - 0.04; d = w.dir(el, tert ? mix(1.75, 1.6, k) : mix(1.6, 1.36, k * k) + w.rising * 0.1); flat = above(q.side, el); bend = w.loading * 0.05;
        } else {
          // Coverts: short, over the roots, along the whole leading edge.
          const x = k * 2.85, seg = x < 1 ? [w.sh, w.el, x] : x < 2 ? [w.el, w.wr, x - 1] : [w.wr, w.ha, (x - 2) / 0.85];
          root = add(lerp(seg[0], seg[1], seg[2]), [0, W * 0.0045 * q.layer, W * (0.016 - 0.011 * (q.layer - 1) + 0.004)]); const el = mix(w.e1, w.e3, k) * 0.4 - 0.02; d = w.dir(el, 1.52 - 0.75 * smooth(0.6, 1, k)); flat = above(q.side, el);
        }
      } else if (q.type === 'tail') {
        const fan = (q.k - 0.5) * (0.75 + S.glide * 0.25 + 0.55 * S.deep + Math.sin(t * 1.9) * 0.08);
        root = [(q.k - 0.5) * W * 0.035, W * 0.003 - Math.abs(q.k - 0.5) * W * 0.008, -W * 0.15]; d = [Math.sin(fan), Math.sin(S.ph - 1.6) * 0.14 * S.amp - 0.02, -Math.cos(fan)]; flat = [0, 1, 0];
      } else {
        const a = (q.k - 0.5) * 2.2; root = [Math.sin(a) * W * 0.035, Math.cos(a) * W * 0.035, -W * 0.09]; d = unit([Math.sin(a) * 0.12, 0.02, -1]); flat = [Math.sin(a) * 0.7, Math.cos(a), 0];
      }
      d = unit(d); let n = carry(flat, d); const across = cross(d, n);
      if (twist) n = about(n, d, twist * (q.side || 1));
      const flutter = q.layer ? 0.012 : 0.02 * (0.4 + q.k);
      for (let i = 0; i <= fu; i++) {
        const u = i / fu, up = bend * u * u * q.long + Math.sin(t * 9.1 + q.ph - u * 4) * flutter * u * u * q.long * (1 - S.glide * 0.6);
        const p = world([root[0] + d[0] * q.long * u + n[0] * up, root[1] + d[1] * q.long * u + n[1] * up, root[2] + d[2] * q.long * u + n[2] * up]);
        pts[i * 3] = p[0]; pts[i * 3 + 1] = p[1]; pts[i * 3 + 2] = p[2];
      }
      // A vane: narrow at the quill, broad, rounded to its end, its front edge narrower than its back.
      const wx = world(across), o = world([0, 0, 0]), ax = sub(wx, o), nw = sub(world(n), o);
      for (let j = 0; j <= fv; j++) {
        const v = j / fv * 2 - 1;
        for (let i = 0; i <= fu; i++) {
          const u = i / fu, shape = Math.min(1, u * 3.2 + 0.25) * Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.55) / 0.47) ** 2)) * (q.type === 'primary' && u > 0.55 && q.k > 0.4 ? 1 - (u - 0.55) * 0.75 : 1);
          const lead = (q.type === 'primary' && (v * (q.side || 1)) > 0) ? 0.55 : 1, x = v * q.wide * 0.5 * shape * lead, lift = -v * v * q.wide * 0.12;
          feathers.put(q.base + j * (fu + 1) + i, pts[i * 3] + ax[0] * x + nw[0] * lift, pts[i * 3 + 1] + ax[1] * x + nw[1] * lift, pts[i * 3 + 2] + ax[2] * x + nw[2] * lift);
        }
      }
    }
    // Trunk, neck and head. The head holds level while the body bobs under it.
    const zs = [-0.18, -0.12, -0.05, 0.02, 0.085, 0.14, 0.185, 0.218, 0.242, 0.262], rs = [0.009, 0.021, 0.037, 0.043, 0.035, 0.02, 0.017, 0.0225, 0.019, 0.009], ys = [0.004, 0.0, -0.005, -0.004, 0.003, 0.012, 0.02, 0.025, 0.025, 0.023];
    for (let i = 0; i <= bu; i++) { const x = i / bu * (zs.length - 1), z = curve(zs, x) * W, y = curve(ys, x) * W - bob * smooth(5, 8, x) * 0.7; const p = world([0, y, z]); pts[i * 3] = p[0]; pts[i * 3 + 1] = p[1]; pts[i * 3 + 2] = p[2]; }
    sleeve(body, trunk, bu, bs, pts, (u) => curve(rs, u * (rs.length - 1)) * W * (1 + Math.sin(t * 2.3) * 0.008), 0.95, A.s);
    for (const arm of arms) {
      const w = wings[arm.side], chain = [w.sh, w.sh, w.el, w.wr, w.ha, w.ha];
      for (let i = 0; i <= 24; i++) { const x = i / 24 * 3 + 1, k = Math.min(3, Math.floor(x)), p = world(lerp(chain[k], chain[k + 1], x - k)); pts[i * 3] = p[0]; pts[i * 3 + 1] = p[1]; pts[i * 3 + 2] = p[2]; }
      sleeve(body, arm.base, 24, 10, pts, (u) => W * (0.021 - 0.016 * u ** 0.7), 0.55, A.f);
    }
    const hy = W * 0.028 - bob * 0.7, seg = (sheet, base, nu, sides, a, b, r0, r1, sag, squash) => { for (let i = 0; i <= nu; i++) { const u = i / nu, p = world([mix(a[0], b[0], u), mix(a[1], b[1], u) - u * u * sag, mix(a[2], b[2], u)]); pts[i * 3] = p[0]; pts[i * 3 + 1] = p[1]; pts[i * 3 + 2] = p[2]; } sleeve(sheet, base, nu, sides, pts, (u) => mix(r0, r1, u ** 0.8), squash, Math.abs(b[2] - a[2]) > 1e-6 ? A.s : A.f); };
    seg(face, beak, 10, 10, [0, hy - W * 0.003, W * 0.253], [0, hy - W * 0.008, W * 0.332], W * 0.0105, W * 0.0006, W * 0.008, 0.8);
    seg(face, jaw, 8, 8, [0, hy - W * 0.009, W * 0.252], [0, hy - W * 0.014, W * 0.31], W * 0.0065, W * 0.0006, W * 0.002, 0.6);
    for (const q of eyes) seg(face, q.base, 6, 8, [q.side * W * 0.0158, hy + W * 0.001, W * 0.244], [q.side * W * 0.0205, hy + W * 0.001, W * 0.244], W * 0.0044, W * 0.001, 0, 1);
    me.voice = cue.energy(t);
    const rim = world([0, W * 0.06, -W * 0.05]);
    me.lamps = [{ x: rim[0], y: rim[1], z: rim[2], reach: W, r: 0.75, g: 0.86, b: 1, strength: W * 0.35 }];
    return { at, middle: world([0, W * 0.02, -W * 0.02]) };
  }
  return hero('bird', W * 0.85, [body.done(), feathers.done(), face.done()], shape, { span: W });
}

// ---------------------------------------------------------------------------------------------- the wolf of smoke
// Twenty joints, metres for a wolf 7 long, facing +z, ground under its paws at y = 0.
// 0 hips, 1 loin, 2 chest, 3 neck, 4 head, 5 nose, 6 ear L, 7 ear R, 8..13 the tail; legs (hip knee hock paw) are worked out from the hips
const WOLF_HIST = 20, WOLF_STEP = 0.055, WJ = 31;
/** One leg's joints for a moment of the gallop. p: 0..1 through this leg's own cycle; hind or fore. */
function leg(root, p, hind, side, amp) {
  const stance = 0.42, swing = p < stance ? 1 - (p / stance) * 2 : -Math.cos(((p - stance) / (1 - stance)) * Math.PI), lift = p < stance ? 0 : Math.sin(((p - stance) / (1 - stance)) * Math.PI);
  const reach = swing * (hind ? 1.15 : 1.05) * amp, paw = [root[0] + side * 0.06, Math.max(0, lift * (hind ? 0.95 : 1.15) * amp), root[2] + reach + (hind ? -0.15 : 0.1)];
  const mid = lerp(root, paw, 0.5), fold = lift * amp;
  const knee = hind ? [mix(root[0], paw[0], 0.3), mix(root[1], paw[1], 0.34), mid[2] + 0.55 - fold * 0.1] : [mix(root[0], paw[0], 0.4), mix(root[1], paw[1], 0.45), mid[2] - 0.34 + fold * 0.1];
  const hock = hind ? [mix(root[0], paw[0], 0.8), mix(root[1], paw[1], 0.7) + 0.12, paw[2] - 0.45 - fold * 0.2] : [mix(root[0], paw[0], 0.85), mix(root[1], paw[1], 0.8), paw[2] + 0.02 - fold * 0.55];
  return [knee, hock, paw];
}
/** The whole skeleton at a moment, in the world about the path. Returns how far the leap has gone. */
function wolfPose(cue, t, S, B, out, o) {
  const b = cue.beat(t), x = b * 0.5 + B.phase, p = x - Math.floor(x), e = cue.energy(t), amp = 0.72 + 0.45 * e, g = gestureAt(cue, t, 14, 6), leap = g > 0 && g < 1 ? Math.sin(Math.PI * smooth(0.08, 0.85, g)) : 0;
  const bound = Math.sin(p * TAU), arch = Math.cos(p * TAU) * 0.3 * amp * (1 - leap), up = 2.5 + Math.sin(p * TAU + 0.9) * 0.3 * amp + leap * 3.2;
  const J = [[0, up - bound * 0.2, -1.75 + arch * 0.6], [0, up + 0.16 + arch * 0.75, -0.6], [0, up + 0.06 + bound * 0.22, 0.85 - arch * 0.3]];
  const nod = Math.sin(p * TAU + 2) * 0.14 * amp, howl = leap * 0.5;
  J.push([0, J[2][1] + 0.48 + nod * 0.5 + howl * 0.6, 1.65 - arch * 0.3], [0, J[2][1] + 0.7 + nod + howl * 1.1, 2.3 - arch * 0.3 - howl * 0.3]);
  J.push([0, J[4][1] - 0.2 + howl * 0.75, J[4][2] + 0.92 - howl * 0.35]);
  for (const s of [1, -1]) J.push([s * 0.37, J[4][1] + 0.72, J[4][2] - 0.42]);
  let prev = [0, J[0][1] + 0.12, -2.1];
  for (let k = 0; k < 6; k++) { const q = [Math.sin(b * Math.PI * 0.5 - k * 0.7) * 0.1 * k, prev[1] + 0.13 - k * 0.075 + Math.sin(p * TAU - k * 0.85) * 0.13 * amp + leap * 0.1, prev[2] - 0.54]; J.push(q); prev = q; }
  const G = leap;
  for (const [root, offset, hind, side] of [[J[0], 0.02, true, 1], [J[0], 0.14, true, -1], [J[2], 0.52, false, -1], [J[2], 0.66, false, 1]]) {
    const hip = [side * 0.42, root[1] - 0.22, root[2] + (hind ? 0.02 : 0.1)], q = (((p + offset) % 1) + 1) % 1;
    let chain = leg(hip, q, hind, side, amp);
    if (G > 0) { const fly = leg(hip, hind ? 0.38 : 0.97, hind, side, 1.15); chain = chain.map((c, i) => lerp(c, [fly[i][0], fly[i][1] + J[0][1] - 2.5 + (i === 2 ? 0.35 : 0.15), fly[i][2]], smooth(0, 0.6, G))); }
    J.push(hip, ...chain);
  }
  // 30: the point of the lower jaw, which hangs open and pants, wide in the leap.
  J.push([0, J[4][1] - 0.5 - 0.08 * Math.max(0, Math.sin(p * TAU)) - leap * 0.12 + howl * 0.7, J[4][2] + 0.68 - howl * 0.25]);
  const path = cue.path(t), v = velocity(cue.path, t, 0.2), h = Math.atan2(v[0], v[2] + 1e-6), c = Math.cos(h), s = Math.sin(h);
  for (let j = 0; j < WJ; j++) { const q = J[j]; out[o + j * 3] = path[0] + (q[0] * c + q[2] * s) * S; out[o + j * 3 + 1] = path[1] + (q[1] - 2.6) * S; out[o + j * 3 + 2] = path[2] + (q[2] * c - q[0] * s) * S; }
  return g > 0 && g < 1 ? smooth(0.02, 0.2, g) * smooth(0.55, 0.3, g) + smooth(0.62, 0.8, g) * smooth(1, 0.86, g) * 0.6 : 0;
}
// The body as chains of joints with a thickness at each, and how much smoke clings to it.
const WOLF = [
  { j: [0, 1, 2], r: [0.6, 0.5, 0.9], puffs: 1.0 }, { j: [2, 3, 4], r: [0.8, 0.54, 0.48], puffs: 0.55 }, { j: [4, 5], r: [0.42, 0.12], puffs: 0.05, sharp: 1 }, { j: [4, 30], r: [0.3, 0.07], puffs: 0.02, sharp: 1 }, { j: [0, 8], r: [0.56, 0.3], puffs: 0.2 },
  { j: [4, 6], r: [0.22, 0.015], puffs: 0.02, sharp: 1 }, { j: [4, 7], r: [0.22, 0.015], puffs: 0.02, sharp: 1 }, { j: [8, 9, 10, 11, 12, 13], r: [0.26, 0.38, 0.42, 0.36, 0.22, 0.03], puffs: 0.6 },
  ...[14, 18].map((a) => ({ j: [0, a, a + 1, a + 2, a + 3], r: [0.46, 0.46, 0.22, 0.13, 0.15], puffs: 0.09 })), ...[22, 26].map((a) => ({ j: [2, a, a + 1, a + 2, a + 3], r: [0.52, 0.38, 0.18, 0.12, 0.15], puffs: 0.09 })),
];

/**
 * A wolf made of smoke over embers. A dark body you can read at once runs a true gallop inside its own smoke, which is left behind where
 * the body was a moment ago; an ember heart burns through from inside. In its gesture it leaps, comes apart, and gathers again.
 */
export function wolf(r, laws, { length = 10, detail = 1 } = {}) {
  const L = lawsOf(laws), S = length / 7.6, B = { phase: r.in(0, 1), loose: 0.6 + 0.8 * (1 - L.order), trail: 0.7 + 0.7 * L.restlessness + L.age * 0.3 };
  const core = new Sheet('core', 'soot'), smoke = new Sheet('smoke', 'smoke'), eyes = new Sheet('eyes', 'ember');
  const chains = WOLF.map((c) => { const nu = (detail ? 9 : 3) * (c.j.length - 1), sides = detail ? 18 : 6; return { ...c, nu, sides, seed: r.int(1, 999), base: core.grid(nu, sides, (u, v) => [[u, v, c.sharp || 0, r()], [KIND.skin, 1, 0.5]]) }; });
  const total = WOLF.reduce((n, c) => n + c.puffs, 0), puffs = [];
  const count = Math.round((detail ? 1300 : 220) * (0.75 + 0.5 * L.density));
  for (let n = 0; n < count; n++) {
    let x = r() * total, c = 0; while (c < WOLF.length - 1 && (x -= WOLF[c].puffs) > 0) c++;
    // Three kinds: smoke that clings, curls that lift off the back, and what is left far behind.
    const roll = r(), kind = roll < 0.62 ? 0 : roll < 0.84 ? 1 : 2, a = r.in(0, TAU), lag = kind === 0 ? r.in(0, 0.05) : kind === 1 ? r.in(0.05, 0.4) : r.in(0.3, 1.0);
    const q = { c, u: r(), a, out: kind === 0 ? r.in(0.4, 0.95) : r.in(0.8, 1.4), lag, kind, size: (kind === 0 ? r.in(0.11, 0.23) : kind === 1 ? r.in(0.13, 0.28) : r.in(0.2, 0.44)) * S, ph: r.in(0, TAU), x: r.in(-1, 1), y: r(), z: r.in(-1, 1), rate: r.in(0.6, 1.4) };
    q.base = smoke.count; const luck = r(); for (let k = 0; k < 4; k++) smoke.corner(k & 1 ? 1 : -1, k & 2 ? 1 : -1, luck, q.size, [KIND.skin, 1, luck]); smoke.faces.push(q.base, q.base + 1, q.base + 3, q.base, q.base + 3, q.base + 2); puffs.push(q);
  }
  // Tufts: ragged locks that stream back from the ruff, spine, chest, elbows, cheeks and tail. They are what says wolf.
  const locks = [], lock = (chain, from, to, n, long, lift, spread) => {
    for (let k = 0; k < Math.round(n * (detail ? 1 : 0.25)); k++) locks.push({ c: chain, u: mix(from, to, (k + r()) / Math.max(1, Math.round(n * (detail ? 1 : 0.25)))), long: long * S * r.in(0.6, 1.35), lift: lift + r.in(-0.25, 0.25), turn: r.in(-spread, spread), ph: r.in(0, TAU), base: core.grid(6, 5, (u, v) => [[u, v, 0.7, r()], [KIND.skin, 1, 0.5]]) });
  };
  lock(1, 0.02, 0.85, 46, 0.85, 0.5, 2.0); lock(0, 0.0, 1.0, 30, 0.6, 0.55, 0.8); lock(1, 0.0, 0.7, 14, 0.7, -0.6, 0.7); lock(7, 0.1, 0.9, 34, 0.75, 0.3, 3.1); lock(2, 0.0, 0.3, 8, 0.5, -0.2, 2.2); lock(1, 0.84, 1.0, 14, 0.5, -0.25, 2.4); lock(1, 0.88, 0.98, 8, 0.36, 0.3, 1.2);
  for (const c of [8, 9, 10, 11]) lock(c, 0.2, 0.55, 5, 0.42, -0.3, 0.6);
  const eye = [-1, 1].map((side) => ({ side, base: eyes.grid(8, 8, (u, v) => [[u, v, 1, 0], [KIND.lamp, 1, 0.5]]) }));
  const embers = sparks(r, detail ? 150 : 30, 2.1, 2.2 * S, 0.8 * S, 0.05 * S);
  const hist = new Float64Array(WOLF_HIST * WJ * 3), pts = new Float64Array(64 * 3);

  function shape(t, cue, me) {
    let burst = 0; for (let k = 0; k < WOLF_HIST; k++) { const b = wolfPose(cue, t - k * WOLF_STEP, S, B, hist, k * WJ * 3); if (!k) burst = b; }
    const at = [...cue.path(t)], e = cue.energy(t), lateral = sideways(cue.path, t), forward = [-lateral[2], 0, lateral[0]];
    // It runs, leaps and bends in one plane, and frames are built on the direction that looks out of it. Only the first piece of a leg, from the
    // middle of the body to the hip, points that way itself.
    const aside = (c, u) => (c.j.length === 5 ? unit(lerp(forward, lateral, smooth(0.12, 0.42, u))) : lateral);
    const J = (j, ago) => { const x = clamp(ago / WOLF_STEP, 0, WOLF_HIST - 1.001), i = x | 0, f = x - i, a = (i * WJ + j) * 3, b = a + WJ * 3; return [mix(hist[a], hist[b], f) - at[0], mix(hist[a + 1], hist[b + 1], f) - at[1], mix(hist[a + 2], hist[b + 2], f) - at[2]]; };
    /** A point along a chain of joints, and the chain's thickness there. */
    const along = (c, u, ago) => {
      const x = clamp(u) * (c.j.length - 1), i = Math.min(c.j.length - 2, Math.floor(x)), f = x - i, a = J(c.j[i], ago), b = J(c.j[i + 1], ago), p = lerp(a, b, f), r = mix(c.r[i], c.r[i + 1], f) * S;
      // A folded leg has pieces that shrink to nothing and turn over, so what grows on it also minds where the leg as a whole points.
      return { p, r, d: c.j.length === 5 ? add(sub(b, a), mul(sub(J(c.j[4], ago), J(c.j[1], ago)), 0.6)) : sub(b, a) };
    };
    for (const c of chains) {
      const radii = [];
      for (let i = 0; i <= c.nu; i++) {
        const u = i / c.nu, q = along(c, u, 0);
        pts[i * 3] = q.p[0]; pts[i * 3 + 1] = q.p[1]; pts[i * 3 + 2] = q.p[2];
        // The surface boils; the head, ears and muzzle hold their shape.
        radii.push(q.r * (c.sharp ? 0.94 : 0.8 + 0.22 * wander(u * c.nu * 0.45 - t * 3.3, c.seed)) * (1 - burst * 0.75));
      }
      sleeve(core, c.base, c.nu, c.sides, pts, (u) => radii[Math.round(u * c.nu)] * (c.sharp && u > 0.86 ? Math.sqrt(Math.max(0.01, 1 - ((u - 0.86) / 0.14) ** 2)) : 1), 1, (u) => aside(c, u));
    }
    for (const q of locks) {
      const chain = WOLF[q.c];
      const h = along(chain, q.u, 0), back = unit(mul(h.d, chain.j[0] === 8 ? 1 : -1)), top = unit(cross(aside(chain, q.u), back)), side = cross(back, top);
      const out = add(mul(top, Math.cos(q.turn) * Math.sign(q.lift || 1)), mul(side, Math.sin(q.turn))), wave = Math.sin(t * 9 + q.ph);
      let p = add(h.p, mul(out, h.r * 0.72));
      for (let i = 0; i <= 6; i++) {
        const u = i / 6; pts[i * 3] = p[0]; pts[i * 3 + 1] = p[1]; pts[i * 3 + 2] = p[2];
        const dir = unit(add(add(mul(back, 0.55 + u * 0.8), mul(out, Math.abs(q.lift) * (1 - u * 0.8))), [wave * u * 0.22, u * 0.3 + Math.sin(t * 7 + q.ph - u * 4) * u * 0.3, 0]));
        p = add(p, mul(dir, q.long / 6 * (1 - burst * 0.5)));
      }
      sleeve(core, q.base, 6, 5, pts, (u) => h.r * 0.3 * (1 - u) * (1 - burst * 0.7) + 0.008 * S, 0.45, aside(chain, q.u));
    }
    for (const q of puffs) {
      const c = WOLF[q.c], lag = q.lag * B.trail * (1 + burst * 0.6), h = along(c, q.u, lag), d = unit(h.d), e1 = carry(aside(c, q.u), d), e2 = cross(d, e1);
      const turn = q.a + t * q.rate * (q.kind ? 1.3 : 0.5), rad = h.r * q.out * (c.sharp ? 0.55 : 1);
      // What is left behind rises and curls; in the leap all of it flies apart and comes back.
      const age = q.kind ? lag : 0, curlx = Math.sin(t * 2.2 * q.rate + q.ph + age * 5) * age * 0.75 * S * B.loose, curlz = Math.cos(t * 1.8 * q.rate + q.ph * 2 + age * 4) * age * 0.75 * S * B.loose, scatter = burst * (0.5 + q.y) * 2.6 * S * (q.kind ? 1 : 0.75);
      const x = h.p[0] + (e1[0] * Math.cos(turn) + e2[0] * Math.sin(turn)) * rad + curlx + q.x * scatter, y = h.p[1] + (e1[1] * Math.cos(turn) + e2[1] * Math.sin(turn)) * rad + age * age * 1.5 * S + age * 0.45 * S + (q.y - 0.3) * scatter, z = h.p[2] + (e1[2] * Math.cos(turn) + e2[2] * Math.sin(turn)) * rad + curlz + q.z * scatter;
      const w = q.size * (c.sharp && q.kind === 0 ? 0.55 : 1) * (1 + age * 1.25) * (1 - (q.kind === 2 ? smooth(0.55, 1, q.lag) * 0.8 : 0)) * (1 + 0.15 * Math.sin(t * 3 + q.ph));
      for (let k = 0; k < 4; k++) { smoke.put(q.base + k, x, y, z); const o = (q.base + k) * 4; smoke.uv[o + 3] = w; smoke.uv[o + 2] = q.kind + q.y * 0.99; }
    }
    const head = J(4, 0), nose = J(5, 0), chest = J(2, 0), fwd = unit(sub(nose, head)), side = unit(cross([0, 1, 0], fwd)), up = cross(fwd, side);
    for (const q of eye) {
      for (let i = 0; i <= 8; i++) { const u = i / 8 - 0.5; const p = add(head, add(mul(side, q.side * (0.3 - u * 0.05) * S), add(mul(up, (0.16 + u * 0.09) * S), mul(fwd, (0.33 + u * 0.2) * S)))); pts[i * 3] = p[0]; pts[i * 3 + 1] = p[1]; pts[i * 3 + 2] = p[2]; }
      sleeve(eyes, q.base, 8, 8, pts, (u) => 0.055 * S * Math.sin(Math.PI * clamp(u, 0.03, 0.97)), 0.6);
    }
    embers.set(t, (ago) => J(2, ago), burst);
    const heart = add(chest, [0, -0.1 * S, 0]), beat = cue.beat(t), throb = Math.exp(-(beat - Math.floor(beat)) * 3.5);
    me.heart = heart; me.flare = 0.55 + 0.5 * throb * (0.4 + e) + burst; me.voice = e;
    me.lamps = [{ x: heart[0], y: heart[1] - 0.6 * S, z: heart[2], reach: length * 2.2, r: 1, g: 0.33, b: 0.07, strength: length * length * 0.3 * me.flare }, { x: nose[0], y: nose[1] + 0.3 * S, z: nose[2] + 0.2 * S, reach: length * 0.6, r: 1, g: 0.4, b: 0.1, strength: length * 0.3 }];
    return { at, middle: add(J(1, 0.04), [0, -0.1 * S, -0.3 * S]) };
  }
  return hero('wolf', length, [core.done(), smoke.done(), eyes.done(), embers.sheet.done()], shape);
}

/** By the names the director casts them with. */
export const FLYERS = { cloth, masks: dancer, letters: pages, lantern, bird, wolf };
