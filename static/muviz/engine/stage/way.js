// The way the hero travels: how fast, and where that leads. It is laid out for the whole song before the first picture, so that a
// thing can stand exactly where a bar begins, and so that we know what will ever be seen.
import { intensities } from '../../voyage/journey.js';
import { clamp, mix, smooth, wander, even } from '../../voyage/maths.js';

const RATE = 20; // steps per second of song

/** The same speeds, but from beat to beat always a whole number of steps. */
function marched(v, beats, stride) {
  const n = v.length, out = Float32Array.from(v), total = new Float64Array(n + 1); for (let i = 0; i < n; i++) total[i + 1] = total[i] + v[i] / RATE;
  const at = (t) => { const q = clamp(t * RATE, 0, n - 1e-6), i = q | 0; return mix(total[i], total[i + 1], q - i); }, marks = [[0, 0]];
  for (const t of beats) { const [t0, far] = marks[marks.length - 1]; if (t - t0 < 0.12) continue; marks.push([t, far + Math.max(1, Math.round((at(t) - at(t0)) / stride)) * stride]); }
  const [t1, end] = marks[marks.length - 1]; marks.push([n / RATE + 1, end + (at(n / RATE) - at(t1))]);
  let k = 0, was = 0; for (let i = 1; i < n; i++) { const t = i / RATE; while (marks[k + 1][0] < t) k++; const [a, p] = marks[k], [b, q] = marks[k + 1], far = mix(p, q, (t - a) / (b - a)); out[i] = (far - was) * RATE; was = far; } return out;
}

export class Way {
  /** step: metres between two footfalls, for those who walk; then every beat finds a foot on the ground.
      pace: how fast the hero moves in the calmest and in the strongest part, metres per second. */
  constructor(map, seed, { slow = 2.5, fast = 9, bend = 1, height = () => 0, step: stride = 0 } = {}) {
    const n = Math.ceil((map.duration + 14) * RATE), force = intensities(map.sections), S = map.sections; this.map = map; this.count = n;
    const curve = (name, t) => map.curves[name][clamp(Math.round(t * map.rate), 0, map.frames - 1)] || 0, speed = new Float32Array(n);
    for (let i = 0, k = 0; i < n; i++) { const t = Math.min(i / RATE, map.duration); while (k + 1 < S.length && S[k + 1].start <= t) k++; speed[i] = mix(slow, fast, force[k]) * (0.8 + 0.4 * curve('slow', t)) * (1 - 0.4 * curve('tension', t)); }
    const v = even(speed, RATE * 0.8);
    for (const d of map.drops) for (let i = Math.max(0, Math.floor((d.t - 0.8) * RATE)); i < Math.min(n, (d.t + 6) * RATE); i++) { const x = i / RATE - d.t; v[i] *= x < 0 ? mix(1, 0.35, smooth(-0.8, -0.05, x)) : 1 + 1.3 * d.s * Math.exp(-x * 0.9); }
    this.speed = stride ? marched(v, map.beats, stride) : even(v, 3); this.x = new Float64Array(n); this.y = new Float64Array(n); this.z = new Float64Array(n); this.turn = new Float32Array(n); this.far = new Float64Array(n); let far = 0;
    for (let i = 1; i < n; i++) { const step = this.speed[i] / RATE; this.far[i] = far += step; const h = this.turn[i] = bend * (0.55 * wander(far / 260, seed) + 0.25 * wander(far / 90, seed + 5)); this.x[i] = this.x[i - 1] + Math.sin(h) * step; this.z[i] = this.z[i - 1] + Math.cos(h) * step; }
    this.turn[0] = this.turn[1];
    for (let i = 0; i < n; i++) this.y[i] = height(i / RATE, this.x[i], this.z[i]);
    this.y = Float64Array.from(even(this.y, RATE * 1.5)); this.length = far;
  }
  sample(list, t) { const q = clamp(t * RATE, 0, this.count - 1.001), i = q | 0; return mix(list[i], list[i + 1], q - i); }
  /** Where the hero is at a moment, and which way it looks. */
  at(t) { return { x: this.sample(this.x, t), y: this.sample(this.y, t), z: this.sample(this.z, t), heading: this.sample(this.turn, t), speed: this.sample(this.speed, t), far: this.sample(this.far, t) }; }
  /** When the hero has come this many metres. */
  when(far) { let a = 0, b = this.count - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.far[m] <= far) a = m; else b = m; } return (a + clamp((far - this.far[a]) / (this.far[b] - this.far[a] || 1))) / RATE; }
  /** The step of the way that lies beside a point, going by z alone. */
  near(x, z) { void x; let a = 0, b = this.count - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.z[m] < z) a = m; else b = m; } return a; }
  /** The nearest the way ever comes to a point, seen from above. */
  distanceTo(x, z, step = 8) { return this.nearest(x, z, step).distance; }
  /** The same, and how high the way runs there. */
  nearest(x, z, step = 8) {
    // It never turns back, so the search starts beside the point and ends where the way is already too far ahead or behind.
    let a = 0, b = this.count - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.z[m] < z) a = m; else b = m; }
    let best = Infinity, at = a; const near = (i) => { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < best) { best = d; at = i; } return (this.z[i] - z) ** 2 <= best; };
    for (let i = a; i >= 0 && near(i); i -= step); for (let i = b; i < this.count && near(i); i += step); return { distance: Math.sqrt(best), y: this.y[at] };
  }
}
