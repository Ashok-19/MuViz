// Solid things, built from simple parts with real edges. Plain numbers, no drawing library: the same code runs in a worker and in tests.
//
// Every corner carries a "tone" that tells the light what it is made of:
//   kind   what matter it is (see KIND)
//   shade  how open it is to the light, 0 in a deep corner, 1 in the open, and up to 1.3 on an edge that time has worn
//   luck   one number per part, so that two windows or two plates are never quite the same
//   rise   how high it lies in the whole thing, 0 to 1
export const KIND = { stone: 0, metal: 1, lit: 2, glass: 3, lamp: 4, growth: 5, skin: 6 };

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Places: a turn and a shift, as twelve numbers (three axes, then the origin). */
export const PLACE = {
  at: (x, y, z) => [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z],
  turn: (angle, x = 0, y = 0, z = 0) => { const c = Math.cos(angle), s = Math.sin(angle); return [c, 0, -s, 0, 1, 0, s, 0, c, x, y, z]; },
  tilt: (angle, x = 0, y = 0, z = 0) => { const c = Math.cos(angle), s = Math.sin(angle); return [1, 0, 0, 0, c, s, 0, -s, c, x, y, z]; },
  scale: (s) => [s, 0, 0, 0, s, 0, 0, 0, s, 0, 0, 0],
  /** Stands the y axis along a direction. */
  along: (dir, x = 0, y = 0, z = 0) => { const v = unit(dir), side = unit(cross(Math.abs(v[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], v)), other = cross(side, v); return [...side, ...v, ...other.map((n) => n), x, y, z]; },
  /** First b, then a. */
  join: (a, b) => {
    const out = new Array(12);
    for (let i = 0; i < 4; i++) { const x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2], w = i === 3 ? 1 : 0; for (let j = 0; j < 3; j++) out[i * 3 + j] = a[j] * x + a[3 + j] * y + a[6 + j] * z + w * a[9 + j]; }
    return out;
  },
};
const HOME = PLACE.at(0, 0, 0);

export class Shape {
  constructor() { this.p = []; this.n = []; this.t = []; this.i = []; this.place = HOME; this.stack = []; }
  /** Everything built inside `make` stands at `place`, relative to where we already are. */
  within(place, make) { this.stack.push(this.place); this.place = PLACE.join(this.place, place); make(this); this.place = this.stack.pop(); return this; }
  point(p, n, tone) {
    const m = this.place; this.p.push(m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9], m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10], m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11]);
    const v = unit([m[0] * n[0] + m[3] * n[1] + m[6] * n[2], m[1] * n[0] + m[4] * n[1] + m[7] * n[2], m[2] * n[0] + m[5] * n[1] + m[8] * n[2]]);
    this.n.push(...v); this.t.push(tone[0], tone[1] ?? 1, tone[2] ?? 0.5, 0); return this.p.length / 3 - 1;
  }
  /** A flat face through points given anticlockwise as seen from outside. tones: one for all, or one per corner. */
  face(points, tone) {
    const n = unit(cross(sub(points[1], points[0]), sub(points[2], points[0]))), each = Array.isArray(tone[0]), at = points.map((p, k) => this.point(p, n, each ? tone[k] : tone));
    for (let k = 2; k < at.length; k++) this.i.push(at[0], at[k - 1], at[k]);
    return this;
  }
  /** A box standing on y = 0, with cut edges: an edge that catches light is what makes a thing look made and not drawn. */
  box(w, h, d, tone, edge = 0) {
    const x = w / 2, z = d / 2, e = Math.min(edge, w * 0.45, h * 0.45, d * 0.45), foot = [tone[0], (tone[1] ?? 1) * 0.55, tone[2]], worn = [tone[0], 1.3, tone[2]];
    if (e <= 0) {
      this.face([[-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]], [foot, foot, tone, tone]); this.face([[x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z]], [foot, foot, tone, tone]);
      this.face([[x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]], [foot, foot, tone, tone]); this.face([[-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]], [foot, foot, tone, tone]);
      return this.face([[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]], tone);
    }
    const ring = [[-x + e, z], [x - e, z], [x, z - e], [x, -z + e], [x - e, -z], [-x + e, -z], [-x, -z + e], [-x, z - e]], top = h - e;
    for (let k = 0; k < 8; k++) { const a = ring[k], b = ring[(k + 1) % 8], s = (q) => [q[0] * (1 - e / x), q[1] * (1 - e / z)], A = s(a), B = s(b); this.face([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]], [foot, foot, tone, tone]); this.face([[a[0], top, a[1]], [b[0], top, b[1]], [B[0], h, B[1]], [A[0], h, A[1]]], worn); }
    return this.face(ring.map((q) => [q[0] * (1 - e / x), h, q[1] * (1 - e / z)]), tone);
  }
  /** Turned on a lathe: rings of [radius, height] from bottom to top. sides: how many; smooth: round, or with flat sides. */
  lathe(rings, sides, tone, { smooth = true, from = 0, sweep = Math.PI * 2 } = {}) {
    const at = (k) => from + sweep * k / sides, each = (j) => (typeof tone === 'function' ? tone(j) : tone);
    for (let j = 0; j + 1 < rings.length; j++) {
      const [r0, y0] = rings[j], [r1, y1] = rings[j + 1], slope = unit([y1 - y0, r0 - r1, 0]);
      for (let k = 0; k < sides; k++) {
        const a = at(k), b = at(k + 1), P = (r, y, q) => [Math.sin(q) * r, y, Math.cos(q) * r];
        if (!smooth) { const pts = [P(r0, y0, a), P(r0, y0, b), P(r1, y1, b), P(r1, y1, a)]; if (r0 < 1e-5) pts.splice(0, 1); else if (r1 < 1e-5) pts.splice(2, 1); this.face(pts, each(j)); continue; }
        const N = (q) => [Math.sin(q) * slope[0], slope[1], Math.cos(q) * slope[0]], i = [this.point(P(r0, y0, a), N(a), each(j)), this.point(P(r0, y0, b), N(b), each(j)), this.point(P(r1, y1, b), N(b), each(j + 1)), this.point(P(r1, y1, a), N(a), each(j + 1))];
        if (r0 > 1e-5) this.i.push(i[0], i[1], i[2]); if (r1 > 1e-5) this.i.push(i[0], i[2], i[3]);
      }
    }
    return this;
  }
  /** A pipe along points. radius: a number, or one per point. */
  tube(points, radius, sides, tone) {
    let prev = null, side = null; const N = points.length;
    points.forEach((p, k) => {
      const dir = unit(sub(points[Math.min(N - 1, k + 1)], points[Math.max(0, k - 1)])); side = unit(cross(side ? cross(dir, side) : Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], dir)); const up = cross(dir, side), r = typeof radius === 'number' ? radius : radius[k], ring = [];
      for (let q = 0; q <= sides; q++) { const a = q / sides * Math.PI * 2, n = side.map((v, i) => v * Math.cos(a) + up[i] * Math.sin(a)); ring.push(this.point(p.map((v, i) => v + n[i] * r), n, typeof tone === 'function' ? tone(k) : tone)); }
      if (prev) for (let q = 0; q < sides; q++) this.i.push(prev[q], prev[q + 1], ring[q + 1], prev[q], ring[q + 1], ring[q]);
      prev = ring;
    });
    return this;
  }
  /** Any surface over a grid: at(u, v) gives a point, u and v from 0 to 1. Its own slope gives the light. */
  sheet(nu, nv, at, tone) {
    const e = 1e-3, base = this.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = at(u, v), du = sub(at(u + e, v), at(u - e, v)), dv = sub(at(u, v + e), at(u, v - e)); this.point(p, unit(cross(du, dv)), typeof tone === 'function' ? tone(u, v) : tone); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1; this.i.push(a, b, c + 1, a, c + 1, c); }
    return this;
  }
  add(other) { const base = this.p.length / 3; for (let k = 0; k < other.p.length; k += 3) { this.point([other.p[k], other.p[k + 1], other.p[k + 2]], [other.n[k], other.n[k + 1], other.n[k + 2]], other.t.slice(k / 3 * 4, k / 3 * 4 + 3)); } for (const i of other.i) this.i.push(base + i); return this; }
  finish() {
    let low = Infinity, high = -Infinity; for (let k = 1; k < this.p.length; k += 3) { low = Math.min(low, this.p[k]); high = Math.max(high, this.p[k]); }
    for (let k = 0; k < this.p.length / 3; k++) this.t[k * 4 + 3] = (this.p[k * 3 + 1] - low) / Math.max(1e-6, high - low);
    return { position: Float32Array.from(this.p), normal: Float32Array.from(this.n), tone: Float32Array.from(this.t), index: Uint32Array.from(this.i) };
  }
}
