// The machine heroes: a car with one working headlight, a night train, an old walking machine and a great bronze drum.
// Same rules as shape.js: plain numbers, no drawing library, the same seed gives the same thing.
//
// How they move: every corner belongs to exactly one rigid part (a "bone"). `pose` turns the state of the music (distance travelled,
// time, strikes) into one matrix per bone, and the graphics card moves each corner by its bone. Nothing is rebuilt while it plays.
//   rig    per corner: [bone, finish, flex, spare]. finish refines the matter for the look in `dress`; flex marks a skin that gives.
//   tone   as everywhere, so the plain material shows these things sensibly too.
// At rest every bone matrix is the identity, so a hero that nobody poses is simply itself.
import { Shape, KIND, PLACE } from './shape.js';
import { clamp, mix, smooth, TAU, dice } from '../../voyage/maths.js';

const LAW_NAMES = ['order', 'hardness', 'growth', 'age', 'gravity', 'density', 'openness', 'scale', 'wetness', 'warmth', 'darkness', 'restlessness'];
const lawsOf = (laws = {}) => Object.fromEntries(LAW_NAMES.map((k) => [k, clamp(Number.isFinite(laws[k]) ? laws[k] : 0.5)]));

/** What a part is finished with, for the look in `dress`. 0 leaves it to its tone kind. */
export const FINISH = {
  plain: 0, paint: 1, primer: 2, chrome: 3, rubber: 4, whitewall: 5, bronze: 6, gold: 7, verdigris: 8, brass: 9, iron: 10, wood: 11,
  leather: 12, cloth: 13, enamel: 14, rust: 15, moss: 16, eye: 17, tail: 18, soot: 19, livery: 20, cream: 21, coal: 22, leaf: 23, lamp: 24, rope: 25,
};

// ---------------------------------------------------------------------------------------------- small vector maths
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const span = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
/** Some direction at right angles to v. */
const sideOf = (v) => unit(cross(Math.abs(v[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], v));

/** A smooth curve through points (Catmull-Rom), asked at 0..1 along its knots. Knots may be of any size. */
function spline(points, knots = span(points.length - 1)) {
  const n = points.length;
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > knots[i + 1]) i++;
    const t = clamp((x - knots[i]) / (knots[i + 1] - knots[i])),
      p0 = points[Math.max(0, i - 1)],
      p1 = points[i],
      p2 = points[i + 1],
      p3 = points[Math.min(n - 1, i + 2)];
    return p1.map((v, k) => {
      const a = i ? (p2[k] - p0[k]) * 0.5 : p2[k] - p1[k],
        b = i < n - 2 ? (p3[k] - p1[k]) * 0.5 : p2[k] - p1[k],
        t2 = t * t,
        t3 = t2 * t;
      return v * (2 * t3 - 3 * t2 + 1) + a * (t3 - 2 * t2 + t) + p2[k] * (-2 * t3 + 3 * t2) + b * (t3 - t2);
    });
  };
}
/** A value along [x, value] pairs, straight between them. */
function along(pairs) {
  return (x) => {
    let i = 0;
    while (i < pairs.length - 2 && x > pairs[i + 1][0]) i++;
    const [x0, y0] = pairs[i],
      [x1, y1] = pairs[i + 1];
    return mix(y0, y1, clamp((x - x0) / (x1 - x0)));
  };
}

// ---------------------------------------------------------------------------------------------- the builder
/**
 * A Shape whose corners also know their bone and finish, with the parts machines are made of. Everything goes through `quad` and
 * `tri`, which cut long strips into pieces so that no face is ever a sliver.
 */
class Rig extends Shape {
  constructor(r, laws, detail) {
    super();
    this.r = r;
    this.L = laws;
    this.near = detail >= 0.5;
    this.g = [];
    this.bone = 0;
    this.finishId = 0;
    this.flex = 0;
    this.bones = [];
    this.lamps = [];
    this.newBone('root', -1, [0, 0, 0]);
  }
  point(p, n, tone) {
    this.g.push(this.bone, this.finishId, this.flex, 0);
    return super.point(p, n, tone);
  }
  finish() {
    return { ...super.finish(), rig: Float32Array.from(this.g) };
  }

  // -------------------------------------------------------------------------- parts that move
  /** A rigid part that can be moved by itself. pivot is in model space. */
  newBone(name, parent, pivot, more = {}) {
    this.bones.push({ name, parent: typeof parent === 'string' ? this.id(parent) : parent, pivot: [...pivot], ...more });
    return this.bones.length - 1;
  }
  id(name) {
    return this.bones.findIndex((b) => b.name === name);
  }
  /** Everything built inside belongs to the bone. */
  on(bone, make) {
    const was = this.bone;
    this.bone = typeof bone === 'string' ? this.id(bone) : bone;
    make();
    this.bone = was;
  }
  as(finish, make) {
    const was = this.finishId;
    this.finishId = finish;
    make();
    this.finishId = was;
  }
  /** A tone with its own luck. */
  tone(kind, shade = 1) {
    return [kind, shade, this.r()];
  }
  world(p) {
    const m = this.place;
    return [0, 1, 2].map((c) => m[c] * p[0] + m[3 + c] * p[1] + m[6 + c] * p[2] + m[9 + c]);
  }
  lamp(p, power = 1, kind = 'warm') {
    this.lamps.push({ p: this.world(p), bone: this.bone, power, kind });
  }

  // -------------------------------------------------------------------------- faces
  tri(a, b, c, tone, na, nb, nc) {
    const n = na ? null : unit(cross(sub(b, a), sub(c, a)));
    const tones = Array.isArray(tone[0]) ? tone : [tone, tone, tone];
    const i = this.point(a, na || n, tones[0]),
      j = this.point(b, nb || na || n, tones[1]),
      k = this.point(c, nc || na || n, tones[2]);
    this.i.push(i, j, k);
  }
  /** Four corners anticlockwise, with a normal at each if the surface is round. Long strips are cut across. */
  quad(p, tone, n = null) {
    const e = [0, 1, 2, 3].map((k) => len(sub(p[(k + 1) % 4], p[k])));
    const one = Math.max(e[0], e[2]),
      two = Math.max(e[1], e[3]);
    const cuts = Math.min(24, Math.ceil(Math.max(one / Math.max(two, 1e-6), two / Math.max(one, 1e-6)) / 60));
    const tones = Array.isArray(tone[0]) ? tone : [tone, tone, tone, tone];
    if (cuts > 1) {
      const longOne = one > two;
      const q = longOne ? p : [p[1], p[2], p[3], p[0]],
        m = n && (longOne ? n : [n[1], n[2], n[3], n[0]]),
        t = longOne ? tones : [tones[1], tones[2], tones[3], tones[0]];
      for (let c = 0; c < cuts; c++) {
        const u = c / cuts,
          v = (c + 1) / cuts,
          at = (a, i, j, k) => lerp(a[i], a[j], k);
        const P = [at(q, 0, 1, u), at(q, 0, 1, v), at(q, 3, 2, v), at(q, 3, 2, u)];
        const N = m && [at(m, 0, 1, u), at(m, 0, 1, v), at(m, 3, 2, v), at(m, 3, 2, u)].map(unit);
        this.quad4(P, [t[0], t[1], t[2], t[3]], N);
      }
      return;
    }
    this.quad4(p, tones, n);
  }
  quad4(p, tones, n) {
    const flat = n ? null : unit(add(cross(sub(p[1], p[0]), sub(p[2], p[0])), cross(sub(p[2], p[0]), sub(p[3], p[0]))));
    const at = p.map((q, k) => this.point(q, n ? n[k] : flat, tones[k]));
    for (const [a, b, c] of [
      [0, 1, 2],
      [0, 2, 3],
    ]) {
      const u = sub(p[b], p[a]),
        v = sub(p[c], p[a]);
      if (len(cross(u, v)) > 1e-7) this.i.push(at[a], at[b], at[c]);
    }
  }

  // -------------------------------------------------------------------------- solids
  /**
   * A box about its centre with chamfered edges. The chamfers take the normals of the faces beside them, so a few triangles read as
   * a rounded, worked edge that catches the light. skip: faces nobody will see, as 'x+', 'y-' and so on.
   */
  block(c, size, tone, bevel = 0.02, { skip = '', edge = 1.22 } = {}) {
    const h = size.map((s) => s / 2),
      e = Math.min(bevel, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
    const worn = [tone[0], Math.min(1.3, (tone[1] ?? 1) * edge), tone[2]];
    const axisN = (a, s) => [0, 1, 2].map((k) => (k === a ? s : 0));
    // A corner of face (a, s): on the face, pulled in by the chamfer along the other two axes.
    const corner = (a, s, b, sb, d, sd) => {
      const p = [...c];
      p[a] += s * h[a];
      p[b] += sb * (h[b] - e);
      p[d] += sd * (h[d] - e);
      return p;
    };
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1]) {
        if (skip.includes('xyz'[a] + (s < 0 ? '-' : '+'))) continue;
        const b = (a + 1) % 3,
          d = (a + 2) % 3;
        const loop = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        if (s < 0) loop.reverse();
        this.quad(
          loop.map(([u, v]) => corner(a, s, b, u, d, v)),
          tone,
          loop.map(() => axisN(a, s)),
        );
      }
    if (e < 1e-4 || !this.near) return;
    // Edges: strips that join two faces.
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3,
        d = (a + 2) % 3;
      for (const sb of [-1, 1])
        for (const sd of [-1, 1]) {
          const p0 = corner(b, sb, d, sd, a, -1),
            p1 = corner(b, sb, d, sd, a, 1),
            q0 = corner(d, sd, b, sb, a, -1),
            q1 = corner(d, sd, b, sb, a, 1);
          const nb = axisN(b, sb),
            nd = axisN(d, sd);
          if (sb * sd > 0) this.quad([p0, q0, q1, p1], worn, [nb, nd, nd, nb]);
          else this.quad([p0, p1, q1, q0], worn, [nb, nb, nd, nd]);
        }
    }
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const x = corner(0, sx, 1, sy, 2, sz),
            y = corner(1, sy, 2, sz, 0, sx),
            z = corner(2, sz, 0, sx, 1, sy);
          if (sx * sy * sz > 0) this.tri(x, y, z, worn, axisN(0, sx), axisN(1, sy), axisN(2, sz));
          else this.tri(x, z, y, worn, axisN(0, sx), axisN(2, sz), axisN(1, sy));
        }
  }
  /** Turned on a lathe about an axis: rings of [radius, distance along the axis]. Outward when the profile runs anticlockwise. */
  turn(origin, axis, rings, sides, tone, opts) {
    // Flat steps of a profile are cut so that no ring of faces is a sliver.
    const out = [rings[0]];
    for (let j = 1; j < rings.length; j++) {
      const [r0, y0] = rings[j - 1],
        [r1, y1] = rings[j];
      const step = Math.hypot(r1 - r0, y1 - y0),
        wide = (Math.max(r0, r1) * TAU) / sides;
      const cuts = Math.min(10, Math.ceil(step / Math.max(1e-4, wide * 30)));
      for (let c = 1; c <= cuts; c++) out.push([mix(r0, r1, c / cuts), mix(y0, y1, c / cuts)]);
    }
    this.within(PLACE.along(axis, origin[0], origin[1], origin[2]), () => this.lathe(out, sides, tone, opts));
  }
  /** A round bar from a to b, its ends chamfered. r2: radius at b. */
  rod(a, b, r, sides, tone, { r2 = r, caps = true, bevel = 0.18 } = {}) {
    const d = sub(b, a),
      h = len(d);
    if (h < 1e-4) return;
    const e = Math.min(Math.min(r, r2) * bevel, h * 0.3),
      rings = caps
        ? [
            [0, 0],
            [r - e, 0],
            [r, e],
            [r2, h - e],
            [r2 - e, h],
            [0, h],
          ]
        : [
            [r, 0],
            [r2, h],
          ];
    this.turn(a, d, rings, sides, tone);
  }
  /** A torus about an axis: big radius R, thickness r. section: corners round its thickness; around: round the axis. */
  hoop(c, axis, R, r, section, around, tone, { from = 0, sweep = TAU } = {}) {
    const rings = span(section).map((u) => [R + Math.cos(u * TAU - Math.PI) * r, Math.sin(u * TAU - Math.PI) * r]);
    // The profile starts inside, goes under, out and over: anticlockwise, so it faces outwards.
    this.turn(c, axis, rings, around, tone, { from, sweep });
  }
  /** A pipe along points; long runs are cut into pieces no thinner than a face may be. */
  pipe(points, r, sides, tone, { caps = false } = {}) {
    const radius = typeof r === 'number' ? points.map(() => r) : r;
    const P = [points[0]],
      R = [radius[0]];
    for (let k = 1; k < points.length; k++) {
      const d = len(sub(points[k], points[k - 1])),
        wide = (TAU * Math.max(radius[k], radius[k - 1])) / sides;
      if (d < wide * 0.04) continue;
      const cuts = Math.min(30, Math.ceil(d / Math.max(1e-4, wide * 40)));
      for (let c = 1; c <= cuts; c++) {
        P.push(lerp(points[k - 1], points[k], c / cuts));
        R.push(mix(radius[k - 1], radius[k], c / cuts));
      }
    }
    if (P.length < 2) return;
    this.tube(P, R, sides, tone);
    if (caps)
      for (const [k, j] of [
        [0, 1],
        [P.length - 1, P.length - 2],
      ]) {
        const out = unit(sub(P[k], P[j])),
          s = sideOf(out),
          o = cross(out, s);
        const ring = span(sides).map((u) => add(P[k], add(mul(s, Math.cos(u * TAU) * R[k]), mul(o, Math.sin(u * TAU) * R[k]))));
        for (let q = 0; q < sides; q++) this.tri(P[k], ring[q], ring[q + 1], tone, out);
      }
  }
  /**
   * A cross-section drawn along a path: frames, mouldings, fenders, beams. section: [a, b] points anticlockwise, a across and b up.
   * Flat from facet to facet, smooth along the path.
   */
  sweep(points, section, tone, { up = [0, 1, 0], closed = false, caps = true, size = () => 1 } = {}) {
    const n = points.length,
      m = section.length;
    const frames = points.map((p, k) => {
      const before = closed ? points[(k + n - 1) % n] : points[Math.max(0, k - 1)],
        after = closed ? points[(k + 1) % n] : points[Math.min(n - 1, k + 1)];
      const dir = unit(sub(after, before)),
        x = unit(cross(up, dir)),
        y = cross(dir, x);
      return section.map(([a, b]) => add(p, add(mul(x, a * size(k / (n - 1))), mul(y, b * size(k / (n - 1))))));
    });
    for (let k = 0; k + 1 < n + (closed ? 1 : 0); k++) {
      const A = frames[k % n],
        B = frames[(k + 1) % n];
      for (let q = 0; q < m; q++) {
        const s = (q + 1) % m;
        this.quad([A[s], A[q], B[q], B[s]], tone);
      }
    }
    if (caps && !closed)
      for (let q = 1; q + 1 < m; q++) {
        this.tri(frames[0][0], frames[0][q], frames[0][q + 1], tone);
        this.tri(frames[n - 1][0], frames[n - 1][q + 1], frames[n - 1][q], tone);
      }
  }
  /**
   * A skin over chosen stations. at(u, v) gives the point; the slope of that function gives the light, so it is smooth across every
   * face. cell(i, j) says what each face is: a tone, or { tone, finish, inset }, or null for a hole. flip if it faces the wrong way.
   */
  grid(us, vs, at, cell, { flip = false } = {}) {
    const e = 1e-4;
    const normal = (u, v) => {
      let n = cross(sub(at(u + e, v), at(u - e, v)), sub(at(u, v + e), at(u, v - e)));
      // Where the rows close to a point the slope vanishes; take it from a little further in.
      if (len(n) < 1e-12)
        n = cross(sub(at(u + e, v + (v > 0.5 ? -0.02 : 0.02)), at(u - e, v + (v > 0.5 ? -0.02 : 0.02))), sub(at(u, v + 0.02), at(u, v - 0.02)));
      return mul(unit(n), flip ? -1 : 1);
    };
    const P = vs.map((v) => us.map((u) => [at(u, v), normal(u, v)]));
    for (let j = 0; j + 1 < vs.length; j++)
      for (let i = 0; i + 1 < us.length; i++) {
        let c = cell(i, j);
        if (!c) continue;
        if (Array.isArray(c)) c = { tone: c };
        const q = [P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]];
        if (flip) q.reverse();
        const p = q.map(([x, n]) => (c.inset ? add(x, mul(n, -c.inset)) : x));
        this.as(c.finish ?? this.finishId, () =>
          this.quad(
            p,
            c.tone,
            q.map((x) => x[1]),
          ),
        );
      }
  }
  /** A domed rivet head standing on a surface. */
  rivet(p, n, r, tone) {
    this.turn(
      p,
      n,
      [
        [r, 0],
        [r * 0.72, r * 0.55],
        [0, r * 0.75],
      ],
      5,
      [tone[0], Math.min(1.3, tone[1] * 1.15), tone[2]],
    );
  }
  /** A row of rivets from a to b on a surface with normal n. */
  rivets(a, b, n, r, gap, tone) {
    if (!this.near) return;
    const count = Math.max(1, Math.round(len(sub(b, a)) / gap));
    for (let k = 0; k <= count; k++) this.rivet(lerp(a, b, k / count), n, r, tone);
  }
  /** A hexagonal bolt on a washer. */
  bolt(p, n, r, tone) {
    this.turn(
      p,
      n,
      [
        [r * 1.35, 0],
        [r, r * 0.25],
        [r, r * 0.8],
        [r * 0.6, r],
        [0, r],
      ],
      6,
      tone,
      { smooth: false },
    );
  }
  /** A spring: a wire wound from a to b. */
  coil(a, b, R, r, turns, tone) {
    const d = sub(b, a),
      v = unit(d),
      s = sideOf(v),
      o = cross(v, s),
      n = Math.ceil(turns * 9);
    const pts = span(n).map((t) =>
      add(add(a, mul(d, t)), add(mul(s, Math.cos(t * turns * TAU) * R), mul(o, Math.sin(t * turns * TAU) * R))),
    );
    this.pipe(pts, r, 4, tone);
  }
  /** A rough lump of twenty faces: coal, stones, clods, the heart of a moss cushion. */
  blob(c, r, tone, squash = 0.8) {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [
      [-1, t, 0],
      [1, t, 0],
      [-1, -t, 0],
      [1, -t, 0],
      [0, -1, t],
      [0, 1, t],
      [0, -1, -t],
      [0, 1, -t],
      [t, 0, -1],
      [t, 0, 1],
      [-t, 0, -1],
      [-t, 0, 1],
    ].map((q) => {
      const d = unit(q),
        k = r * this.r.in(0.7, 1.3);
      return [c[0] + d[0] * k, c[1] + d[1] * k * squash, c[2] + d[2] * k];
    });
    const f = '0 11 5 0 5 1 0 1 7 0 7 10 0 10 11 1 5 9 5 11 4 11 10 2 10 7 6 7 1 8 3 9 4 3 4 2 3 2 6 3 6 8 3 8 9 4 9 5 2 4 11 6 2 10 8 6 7 9 8 1'
      .split(' ')
      .map(Number);
    for (let k = 0; k < f.length; k += 3) {
      const [a, b, d] = [v[f[k]], v[f[k + 1]], v[f[k + 2]]];
      this.tri(a, b, d, [tone[0], tone[1] * this.r.in(0.75, 1.15), tone[2]]);
    }
  }
  /** A leaf or a blade of grass: two faces, bent along its middle. */
  leaf(root, dir, up, length, width, tone) {
    const d = unit(dir),
      s = unit(cross(d, up)),
      u = cross(s, d);
    const mid = add(root, add(mul(d, length * 0.5), mul(u, length * 0.12))),
      tip = add(root, add(mul(d, length), mul(u, -length * 0.08)));
    const L = add(mid, mul(s, width / 2)),
      R = add(mid, mul(s, -width / 2));
    this.tri(root, L, tip, tone, u);
    this.tri(root, tip, R, tone, u);
  }

  // -------------------------------------------------------------------------- letters
  /** Painted or raised figures. at: the middle of the first one; right and up: unit directions on the surface. */
  write(text, at, right, up, height, tone, thick = 0.14) {
    const n = unit(cross(right, up)),
      w = height * 0.56,
      t = height * thick;
    [...text].forEach((ch, k) => {
      const o = add(at, mul(right, k * w * 1.45));
      for (const s of GLYPHS[ch] || []) {
        const pts = s.map(([x, y]) => add(o, add(mul(right, (x - 0.5) * w), mul(up, (y - 0.5) * height))));
        for (let i = 0; i + 1 < pts.length; i++) {
          const d = unit(sub(pts[i + 1], pts[i])),
            side = mul(unit(cross(n, d)), t / 2);
          const a = sub(pts[i], mul(d, t * 0.4)),
            b = add(pts[i + 1], mul(d, t * 0.4)),
            lift = mul(n, t * 0.35 + (i % 3) * 0.0007);
          this.quad(
            [sub(a, side), sub(b, side), add(b, side), add(a, side)].map((p) => add(p, lift)),
            tone,
          );
        }
      }
    });
  }
}

/** Strokes of the figures and the few letters that are painted on machines, in a square from 0 to 1. */
const GLYPHS = (() => {
  const P = (s) => s.split('|').map((line) => line.split(' ').map((q) => [+q[0] / 2, +q[1] / 4]));
  return {
    0: P('00 20 24 04 00'),
    1: P('03 14 10'),
    2: P('04 24 22 02 00 20'),
    3: P('04 24 20 00|02 22'),
    4: P('14 01 21|23 20'),
    5: P('24 04 02 22 20 00'),
    6: P('24 04 00 20 22 02'),
    7: P('04 24 10'),
    8: P('00 20 24 04 00|02 22'),
    9: P('22 02 04 24 20 00'),
    R: P('00 04 24 22 02|12 20'),
    N: P('00 04 20 24'),
    E: P('24 04 00 20|02 12'),
    X: P('00 24|04 20'),
    '-': P('02 22'),
  };
})();

// ---------------------------------------------------------------------------------------------- what every hero hands back
function deliver(s, kind, more) {
  const shape = s.finish();
  return {
    ...shape,
    kind,
    bones: s.bones,
    lights: s.lamps.map((l) => l.p),
    lightBone: s.lamps.map((l) => l.bone),
    lightPower: s.lamps.map((l) => l.power),
    lightKind: s.lamps.map((l) => l.kind),
    ...more,
  };
}

/** The strong colour of a hero: from cold teal through oxblood to a hot orange red, by the warmth of the world. */
function heroPaint(r, L) {
  const stops = [
    [0.004, 0.07, 0.11],
    [0.005, 0.1, 0.085],
    [0.19, 0.006, 0.007],
    [0.38, 0.026, 0.004],
    [0.5, 0.13, 0.003],
  ];
  const x = clamp(L.warmth + r.in(-0.08, 0.08)) * (stops.length - 1),
    i = Math.min(stops.length - 2, Math.floor(x));
  return lerp(stops[i], stops[i + 1], x - i);
}

// ============================================================================================== the car
// A long-serving coupe of the old kind: separate rounded wings, running boards, a split windscreen. It has lived: one headlight is
// smashed and taped, that wing was replaced and never painted, a hubcap is gone, the luggage is roped to the roof.
// Built 4.9 long, nose to +z, +x the driver's side, wheels on y = 0.

const CAR = { wheel: 0.385, front: 1.5, rear: -1.45, half: 0.8 };
const bump = (d, w) => Math.exp(-(d * d) / (w * w));

/** The lines of the body: cross-sections along z, and the shell of the cabin above the waist. */
function carLines(L) {
  const wide = 1 + 0.08 * (L.gravity - 0.5),
    tall = 1 - 0.1 * (L.gravity - 0.5);
  //            z      half width, top, bottom
  const hull = spline(
    [
      [0.04, 0.72, 0.68],
      [0.4, 0.86, 0.56],
      [0.6, 0.99, 0.47],
      [0.7, 1.06, 0.41],
      [0.73, 1.09, 0.62],
      [0.76, 1.11, 0.38],
      [0.76, 1.11, 0.38],
      [0.68, 1.15, 0.4],
      [0.56, 1.13, 0.48],
      [0.49, 1.1, 0.66],
      [0.43, 1.04, 0.54],
      [0.37, 0.97, 0.5],
      [0.04, 0.76, 0.7],
    ],
    [-2.34, -2.24, -2.06, -1.86, -1.45, -0.95, 0.3, 0.6, 1.02, 1.5, 1.95, 2.12, 2.19],
  );
  const section = (z) => {
    const [w, t, b] = hull(z);
    return [w * wide, t * tall, b];
  };
  const round = (z) => mix(2.5, 3.3, smooth(1.0, 0.2, z)) + 2.4 * (L.hardness - 0.5);
  const body = (u, z) => {
    const [w, t, b] = section(z),
      n = round(z),
      a = u * Math.PI,
      c = Math.cos(a),
      y = Math.pow(Math.max(0, Math.sin(a)), 2 / n);
    const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w * (1 - 0.07 * (1 - y) ** 2);
    return [x, b + (t - b) * y, z];
  };
  const roofUp = along([
    [-1.7, 0],
    [-1.52, 0.17],
    [-1.2, 0.4],
    [-0.8, 0.57],
    [-0.3, 0.63],
    [0.1, 0.6],
    [0.26, 0.54],
    [0.6, 0],
  ]);
  const soft = (z) => (roofUp(z - 0.06) + 2 * roofUp(z) + roofUp(z + 0.06)) / 4;
  const half = [
    [1.0, -0.06],
    [0.985, 0.14],
    [0.935, 0.5],
    [0.86, 0.8],
    [0.77, 0.93],
    [0.46, 0.995],
    [0, 1.01],
  ];
  const keys = [0, 0.07, 0.18, 0.3, 0.37, 0.43, 0.5];
  const shell = spline(
    [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])],
    [...keys, ...keys.slice(0, -1).reverse().map((k) => 1 - k)],
  );
  const cabin = (u, z) => {
    const [w, t] = section(z),
      [x, y] = shell(u);
    const narrow = 0.95 - 0.2 * smooth(-0.9, -1.65, z);
    return [x * w * narrow, t - 0.035 + soft(z) * tall * y, z];
  };
  /** The u at which the body's side is at height y. side: 1 the driver's, -1 the other. */
  const atHeight = (y, z, side) => {
    const [, t, b] = section(z),
      a = Math.asin(Math.pow(clamp((y - b) / (t - b), 0.001, 0.999), round(z) / 2)) / Math.PI;
    return side > 0 ? a : 1 - a;
  };
  /** A point on the body's side, a little proud of it. */
  const flank = (y, z, side, lift = 0.008) => {
    const p = body(atHeight(y, z, side), z);
    return [p[0] + side * lift, p[1], p[2]];
  };
  return { section, body, cabin, atHeight, flank, wide, tall };
}

/** Wheels: tyre with grooves and blocks, white band, pressed rim and a hubcap, or none. Turns about x. */
function carWheel(s, side, hubcap, wear) {
  const R = CAR.wheel,
    N = s.near ? 40 : 10,
    axis = [side, 0, 0],
    rubber = s.tone(KIND.stone, 0.22);
  if (!s.near) {
    s.as(FINISH.rubber, () =>
      s.turn([0, 0, 0], axis, [[0, -0.1], [R - 0.03, -0.11], [R, -0.06], [R, 0.06], [R - 0.03, 0.11], [R - 0.14, 0.1]], N, rubber),
    );
    s.as(hubcap ? FINISH.chrome : FINISH.rust, () =>
      s.turn([0, 0, 0], axis, [[R - 0.14, 0.1], [0, 0.12]], N, s.tone(KIND.metal, hubcap ? 1.2 : 0.8)),
    );
    return;
  }
  s.as(FINISH.rubber, () => {
    const g = 0.013;
    s.turn(
      [0, 0, 0],
      axis,
      [
        [R - 0.145, -0.085],
        [R - 0.085, -0.117],
        [R - 0.025, -0.108],
        [R, -0.075],
        [R, -0.046],
        [R - g, -0.038],
        [R, -0.03],
        [R, -0.008],
        [R - g, 0],
        [R, 0.008],
        [R, 0.03],
        [R - g, 0.038],
        [R, 0.046],
        [R, 0.075],
        [R - 0.025, 0.108],
        [R - 0.085, 0.117],
        [R - 0.145, 0.085],
      ],
      N,
      rubber,
    );
    // Shoulder blocks: they are what shows that it turns.
    for (let k = 0; k < 30; k++)
      for (const a of [-1, 1])
        s.within(PLACE.tilt(((k + (a > 0 ? 0.5 : 0)) / 30) * TAU), () =>
          s.block([a * 0.088, R - 0.012, 0], [0.04, 0.026, 0.045], rubber, 0, { skip: 'y-' }),
        );
  });
  s.as(FINISH.whitewall, () =>
    s.turn([0, 0, 0], axis, [[R - 0.062, 0.1195], [R - 0.13, 0.101]], N, s.tone(KIND.stone, 1 - wear * 0.45)),
  );
  // The pressed steel wheel behind the cap, with its row of slots.
  s.as(hubcap ? FINISH.paint : FINISH.rust, () =>
    s.turn(
      [0, 0, 0],
      axis,
      [
        [R - 0.14, 0.09],
        [R - 0.148, 0.062],
        [R - 0.172, 0.052],
        [R - 0.19, 0.072],
        [0.1, 0.07],
        [0.06, 0.085],
      ],
      N,
      s.tone(KIND.metal, 0.85),
    ),
  );
  s.as(FINISH.chrome, () => s.hoop([side * 0.092, 0, 0], axis, R - 0.143, 0.011, 5, N, s.tone(KIND.metal, 1.25)));
  s.as(FINISH.soot, () => {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      s.turn([side * 0.066, Math.sin(a) * 0.165, Math.cos(a) * 0.165], axis, [[0.024, 0.008], [0, 0.009]], 7, s.tone(KIND.glass, 0.1));
    }
  });
  if (hubcap) {
    s.as(FINISH.chrome, () => {
      s.turn(
        [0, 0, 0],
        axis,
        [
          [0.125, 0.068],
          [0.13, 0.085],
          [0.115, 0.095],
          [0.105, 0.09],
          [0.085, 0.108],
          [0.045, 0.122],
          [0.035, 0.14],
          [0, 0.144],
        ],
        s.near ? 24 : 8,
        s.tone(KIND.metal, 1.22),
      );
      // Two ears to prise it off by, which also show the spin.
      for (const a of [0, Math.PI]) s.within(PLACE.tilt(a), () => s.block([side * 0.12, 0.062, 0], [0.02, 0.05, 0.02], s.tone(KIND.metal, 1.3), 0.006));
    });
  } else {
    s.as(FINISH.iron, () => {
      s.turn([side * 0.07, 0, 0], axis, [[0.075, 0], [0.07, 0.05], [0.04, 0.06], [0, 0.062]], 10, s.tone(KIND.metal, 0.8));
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        s.bolt([side * 0.07, Math.sin(a) * 0.11, Math.cos(a) * 0.11], axis, 0.02, s.tone(KIND.metal, 1.15));
      }
    });
  }
}

/** A rounded wing: a skin over a side profile, with a second skin inside and a bead round its lip. */
function carWing(s, lines, { path, inner, side, z0, z1, finish, dent, tone }) {
  const profile = spline(path.map((p) => [p[1]]), path.map((p) => p[0]));
  const across = spline(
    [
      [inner, 0.0],
      [inner + 0.14, 0.07],
      [0.86, 0.09],
      [0.955, 0.062],
      [1.005, 0.0],
      [1.0, -0.075],
    ],
    [0, 0.25, 0.55, 0.72, 0.88, 1],
  );
  const at = (lift) => (u, v) => {
    const z = mix(z0, z1, u),
      [x, dy] = across(v);
    // The ends of the wing draw in, so it reads as pressed from one sheet.
    const end = 1 - 0.14 * (smooth(0.82, 1, u) + smooth(0.18, 0, u));
    const knock = dent ? dent.depth * bump(u - dent.u, 0.11) * bump(v - 0.6, 0.22) : 0;
    return [side * (inner + (x - inner) * end * lines.wide), profile(z)[0] + dy * (1 - 0.3 * smooth(0.8, 1, u)) - knock - lift, z];
  };
  const nu = s.near ? 30 : 7,
    nv = s.near ? [0, 0.12, 0.25, 0.4, 0.55, 0.64, 0.72, 0.8, 0.88, 0.94, 1] : [0, 0.3, 0.72, 1];
  // u runs forwards and v outwards: faces up on the driver's side, so turn it over on the other.
  s.as(finish, () => s.grid(span(nu), nv, at(0), () => tone, { flip: side < 0 }));
  if (!s.near) return;
  s.as(FINISH.iron, () => s.grid(span(16), [0, 0.3, 0.6, 0.85, 1], at(0.035), () => s.tone(KIND.metal, 0.35), { flip: side > 0 }));
  s.as(finish, () => {
    s.pipe(span(36).map((u) => at(0.012)(u, 1)), 0.022, 7, [tone[0], 1.2, tone[2]]);
    for (const u of [0, 1]) s.pipe(span(10).map((v) => at(0.014)(u, v)), 0.02, 6, tone, { caps: true });
  });
  return at(0);
}

function carHead(s, side, lit, L) {
  const at = [side * 0.655, 1.055, 1.99],
    fwd = [0, 0, 1],
    N = s.near ? 24 : 8;
  s.as(FINISH.chrome, () => {
    s.turn(at, fwd, [[0.02, -0.25], [0.085, -0.21], [0.14, -0.12], [0.165, -0.01], [0.168, 0.03]], N, s.tone(KIND.metal, 1.05));
    s.turn(at, fwd, [[0.168, 0.03], [0.18, 0.045], [0.178, 0.064], [0.158, 0.072], [0.142, 0.05]], N, s.tone(KIND.metal, 1.28));
  });
  // Its stalk down to the wing.
  s.as(FINISH.paint, () => s.rod([at[0], 0.9, 1.9], [at[0], 0.99, 1.93], 0.06, 9, s.tone(KIND.metal, 0.9), { r2: 0.04 }));
  const centre = [at[0], at[1], at[2] + 0.05];
  if (lit) {
    s.as(FINISH.lamp, () => s.turn(centre, fwd, [[0.143, 0], [0.12, 0.028], [0.075, 0.05], [0, 0.062]], N, s.tone(KIND.lamp, 1)));
    s.lamp([at[0], at[1], at[2] + 0.3], 1, 'beam');
    if (s.near)
      s.as(FINISH.chrome, () => {
        // A stone guard over the good one.
        for (const d of [-0.07, 0, 0.07])
          s.pipe(span(8, -1, 1).map((q) => [at[0] + d, at[1] + q * 0.16, at[2] + 0.075 + 0.055 * (1 - q * q)]), 0.006, 5, s.tone(KIND.metal, 1.2));
      });
    return;
  }
  s.as(FINISH.soot, () => s.turn(at, fwd, [[0.143, 0.045], [0.08, -0.06], [0, -0.08]], N, s.tone(KIND.glass, 0.05)));
  if (!s.near) return;
  // Glass still held by the rim, in jagged pieces.
  s.as(FINISH.plain, () => {
    for (let k = 0; k < 11; k++) {
      if (s.r.yes(0.2)) continue;
      const a = (k / 11) * TAU,
        b = ((k + 0.9) / 11) * TAU,
        reach = s.r.in(0.03, 0.12 - 0.04 * L.age),
        m = (a + b) / 2 + s.r.in(-0.2, 0.2);
      const rim = (q, rr) => [centre[0] + Math.cos(q) * rr, centre[1] + Math.sin(q) * rr, centre[2] + 0.02 * (1 - rr / 0.143)];
      s.tri(rim(a, 0.143), rim(b, 0.143), rim(m, 0.143 - reach), s.tone(KIND.glass, 1.2), [0.25 * Math.cos(a), 0.25 * Math.sin(a), 0.93]);
    }
  });
  // A strip of yellowed tape across what is left, and a shorter one that was meant to hold it.
  s.as(FINISH.cream, () => {
    for (const [a, y, w] of [[0.55, 0.005, 0.345], [0.36, -0.075, 0.13]])
      s.within(PLACE.join(PLACE.at(centre[0], centre[1] + y, centre[2] + 0.036), rotZ(a)), () =>
        s.block([0, 0, 0], [w, 0.034, 0.005], [KIND.stone, 0.75, 0.9], 0.002),
      );
  });
  const wire = spline([[at[0] - 0.02, at[1] - 0.12, at[2] + 0.02], [at[0] - 0.1, at[1] - 0.22, at[2] + 0.12], [at[0] - 0.14, at[1] - 0.4, at[2] + 0.05]]);
  s.as(FINISH.iron, () => s.pipe(span(8).map(wire), 0.008, 5, s.tone(KIND.metal, 0.5), { caps: true }));
}

function carCabin(s, lines, L) {
  const near = s.near;
  const paint = s.tone(KIND.metal, 1),
    glass = s.tone(KIND.glass, 0.9);
  const us = near
    ? [0, 0.035, 0.07, 0.11, 0.15, 0.2, 0.25, 0.3, 0.33, 0.37, 0.41, 0.455, 0.487, 0.513, 0.545, 0.59, 0.63, 0.67, 0.7, 0.75, 0.8, 0.85, 0.89, 0.93, 0.965, 1]
    : [0, 0.07, 0.3, 0.4, 0.5, 0.6, 0.7, 0.93, 1];
  const vs = near
    ? [-1.68, -1.55, -1.45, -1.35, -1.22, -1.1, -1.0, -0.92, -0.78, -0.64, -0.52, -0.42, -0.28, -0.12, 0.04, 0.16, 0.25, 0.31, 0.38, 0.45, 0.52, 0.6]
    : [-1.68, -1.35, -0.92, -0.52, -0.42, 0.16, 0.31, 0.52, 0.6];
  const region = (u, z) => {
    const side = u < 0.5 ? u : 1 - u,
      face = side > 0.07 && side < 0.3;
    if (face && z > -0.42 && z < 0.16) return u < 0.5 ? 'open' : 'window';
    if (face && z > -0.92 && z < -0.52) return 'window';
    if (z > 0.31 && z < 0.52 && side > 0.08 && side < 0.49) return 'screen';
    if (z > -1.45 && z < -1.1 && side > 0.37) return 'window';
    return 'body';
  };
  s.grid(us, vs, lines.cabin, (i, j) => {
    const u = (us[i] + us[i + 1]) / 2,
      z = (vs[j] + vs[j + 1]) / 2,
      what = region(u, z);
    // The driver has wound the window half down: we can see in.
    if (what === 'open') return u > 0.12 && near ? null : { tone: glass, finish: FINISH.plain, inset: 0.012 };
    if (what !== 'body') return { tone: glass, finish: FINISH.plain, inset: 0.012 };
    return { tone: paint, finish: FINISH.paint };
  });
  const onCabin = (u, z, lift) => {
    const p = lines.cabin(u, z),
      q = lines.cabin(0.5, z);
    const out = unit([p[0], (p[1] - q[1]) * 0.4 + 0.25, 0]);
    return add(p, mul(out, lift));
  };
  const frame = (u0, u1, z0, z1, r = 0.014) => {
    const pts = [
      ...span(8).map((t) => onCabin(mix(u0, u1, t), z0, 0.006)),
      ...span(8).map((t) => onCabin(u1, mix(z0, z1, t), 0.006)),
      ...span(8).map((t) => onCabin(mix(u1, u0, t), z1, 0.006)),
      ...span(8).map((t) => onCabin(u0, mix(z1, z0, t), 0.006)),
    ];
    s.pipe(pts, r, near ? 7 : 3, s.tone(KIND.metal, 1.25));
  };
  s.as(FINISH.chrome, () => {
    frame(0.07, 0.3, -0.42, 0.16);
    frame(0.7, 0.93, -0.42, 0.16);
    if (!near) return;
    frame(0.07, 0.3, -0.92, -0.52);
    frame(0.7, 0.93, -0.92, -0.52);
    frame(0.08, 0.49, 0.31, 0.52, 0.017);
    frame(0.51, 0.92, 0.31, 0.52, 0.017);
    frame(0.37, 0.63, -1.45, -1.1);
    // Rain gutters.
    for (const u of [0.345, 0.655]) s.pipe(span(20, -1.45, 0.28).map((z) => onCabin(u, z, 0.012)), 0.013, 6, s.tone(KIND.metal, 1.2), { caps: true });
  });
  if (!near) return onCabin;
  // A crack across the other windscreen, from one blow.
  if (L.age > 0.2)
    s.as(FINISH.plain, () => {
      for (const [du, dz, n] of [[0.11, 0.07, 6], [-0.07, 0.09, 4], [0.05, -0.08, 4]]) {
        let u = 0.72,
          z = 0.41;
        const pts = [onCabin(u, z, -0.008)];
        for (let k = 0; k < n * L.age; k++) {
          u = clamp(u + du / n + s.r.in(-0.012, 0.012), 0.53, 0.9);
          z = clamp(z + dz / n + s.r.in(-0.012, 0.012), 0.33, 0.5);
          pts.push(onCabin(u, z, -0.008));
        }
        s.pipe(pts, 0.0042, 3, [KIND.stone, 1.3, 0.2]);
      }
    });
  return onCabin;
}

/** What shows through the open window: seat, dash with two small lights, the wheel, a charm that swings. */
function carInside(s, lines) {
  const dark = s.tone(KIND.stone, 0.12);
  s.as(FINISH.leather, () => {
    s.block([0, 0.95, -0.55], [1.25, 0.55, 0.16], s.tone(KIND.stone, 0.45), 0.07);
    for (let k = -3; k <= 3; k++) s.rod([k * 0.16, 0.8, -0.465], [k * 0.16, 1.2, -0.47], 0.028, 6, s.tone(KIND.stone, 0.4));
    s.block([0, 0.74, -0.25], [1.25, 0.14, 0.5], s.tone(KIND.stone, 0.4), 0.05);
  });
  s.as(FINISH.soot, () => s.block([0, 0.55, -0.2], [1.2, 0.05, 1.3], dark, 0));
  // The lining across from the open window, so that one looks into a dim room and not at the back of the paint.
  s.as(FINISH.leather, () => {
    const lining = (u, z) => {
      const p = lines.cabin(u, z),
        c = lines.cabin(0.5, z);
      return [p[0] * 0.96, p[1] - 0.02 * clamp(p[1] / c[1]), p[2]];
    };
    s.grid(span(8, 0.52, 0.99), span(8, -0.9, 0.3), lining, () => [KIND.stone, 0.22, 0.4], { flip: true });
  });
  s.as(FINISH.wood, () => s.block([0, 1.0, 0.36], [1.3, 0.17, 0.12], s.tone(KIND.stone, 0.7), 0.04));
  for (const [x, r] of [[0.36, 0.06], [0.2, 0.042]]) {
    s.as(FINISH.plain, () => s.turn([x, 1.01, 0.295], [0, 0.1, -1], [[r, 0], [0, 0.004]], 12, [KIND.lit, 1, 0.001]));
    s.as(FINISH.brass, () => s.hoop([x, 1.01, 0.29], [0, 0.1, -1], r + 0.006, 0.008, 4, 14, s.tone(KIND.metal, 1.2)));
  }
  s.lamp([0.33, 1.06, 0.2], 0.12, 'inside');
  s.as(FINISH.iron, () => {
    const c = [0.36, 1.08, 0.08],
      axis = [0, 0.42, -0.9];
    s.hoop(c, axis, 0.2, 0.018, 6, 28, s.tone(KIND.metal, 0.8));
    const side = sideOf(unit(axis)),
      up = cross(unit(axis), side);
    for (const a of [0.5, 2.62, 4.7]) s.rod(c, add(c, add(mul(side, Math.cos(a) * 0.2), mul(up, Math.sin(a) * 0.2))), 0.013, 5, s.tone(KIND.metal, 0.9));
    s.rod(c, [0.36, 0.92, 0.42], 0.025, 7, s.tone(KIND.metal, 0.5));
  });
  const hang = [0.02, 1.57, 0.2],
    bone = s.newBone('charm', 'body', s.world(hang), { swing: 1 });
  s.on(bone, () => {
    s.as(FINISH.iron, () => s.pipe([hang, [0.02, 1.4, 0.2]], 0.004, 4, s.tone(KIND.metal, 0.6)));
    s.as(FINISH.brass, () => s.hoop([0.02, 1.36, 0.2], [0, 0, 1], 0.035, 0.01, 5, 12, s.tone(KIND.metal, 1.25)));
    s.as(FINISH.cloth, () => s.leaf([0.02, 1.32, 0.2], [0.1, -1, 0], [0, 0, 1], 0.14, 0.035, [KIND.stone, 1.1, 0.5]));
  });
}

/** A leather case roped to the roof, with a rolled blanket: how much is carried follows the density of the world. */
function carLuggage(s, lines, L) {
  const top = (z) => lines.cabin(0.5, z)[1];
  s.as(FINISH.chrome, () => {
    for (const x of [-0.45, 0.45]) {
      const rail = span(12, -1.0, 0.12).map((z) => [x, lines.cabin(x > 0 ? 0.405 : 0.595, z)[1] + 0.085, z]);
      s.pipe(rail, 0.017, 7, s.tone(KIND.metal, 1.2), { caps: true });
      for (const z of [-0.95, -0.45, 0.07]) {
        const y = lines.cabin(x > 0 ? 0.405 : 0.595, z)[1];
        s.rod([x * 1.03, y - 0.02, z], [x, y + 0.085, z], 0.014, 6, s.tone(KIND.metal, 1.1));
      }
    }
    for (const z of [-0.92, -0.62, -0.32, 0.02])
      s.pipe([[-0.45, lines.cabin(0.595, z)[1] + 0.085, z], [0.45, lines.cabin(0.405, z)[1] + 0.085, z]], 0.012, 6, s.tone(KIND.metal, 1.1));
  });
  const strap = (z, w, y0, y1, d) =>
    s.as(FINISH.iron, () => {
      s.block([d, (y0 + y1) / 2, z], [w, y1 - y0, 0.035], s.tone(KIND.stone, 0.35), 0.008);
    });
  const base = top(-0.45) + 0.11;
  const yaw = s.r.in(-0.16, 0.16) * (1.2 - L.order);
  s.within(PLACE.turn(yaw, 0.03, base, -0.62), () => {
    s.as(FINISH.leather, () => s.block([0, 0.13, 0], [0.74, 0.26, 0.46], s.tone(KIND.stone, 1), 0.06));
    s.as(FINISH.brass, () => {
      for (const x of [-0.34, 0.34])
        for (const y of [0.03, 0.23])
          for (const z of [-0.2, 0.2]) s.block([x, y, z], [0.085, 0.07, 0.075], s.tone(KIND.metal, 1.2), 0.02);
      s.pipe(span(8, -1, 1).map((q) => [q * 0.1, 0.27 + 0.045 * (1 - q * q), 0.235]), 0.014, 6, s.tone(KIND.metal, 1));
    });
    for (const x of [-0.2, 0.2])
      s.as(FINISH.iron, () => {
        s.block([x, 0.13, 0], [0.05, 0.285, 0.49], s.tone(KIND.stone, 0.3), 0.008);
        s.as(FINISH.brass, () => s.block([x, 0.17, 0.25], [0.07, 0.05, 0.015], s.tone(KIND.metal, 1.2), 0.006));
      });
  });
  if (L.density > 0.25) {
    const y = top(-0.1) + 0.2,
      r = 0.1 + 0.035 * L.density;
    s.as(FINISH.cloth, () => {
      s.rod([-0.4, y, -0.08], [0.38, y - 0.015, -0.1], r, 16, [KIND.stone, 0.75, 0.3], { bevel: 0.45 });
      for (const [x, sx] of [[-0.4, -1], [0.38, 1]])
        for (const q of [0.33, 0.62]) s.hoop([x + sx * 0.002, y - 0.008, -0.09], [sx, 0, 0], r * q, 0.011, 4, 14, [KIND.stone, 0.55, 0.7]);
    });
    for (const x of [-0.25, 0.22]) s.as(FINISH.iron, () => s.hoop([x, y - 0.008, -0.09], [1, 0, 0], r + 0.008, 0.014, 4, 16, s.tone(KIND.stone, 0.35)));
  }
  if (L.density > 0.55) {
    s.as(FINISH.wood, () => s.block([0.05, base + 0.34, -0.66], [0.42, 0.16, 0.3], s.tone(KIND.stone, 0.9), 0.025));
    strap(-0.66, 0.46, base + 0.25, base + 0.435, 0.05);
  }
}

function carFront(s, lines, L) {
  const near = s.near;
  // The grille: a tall shield of bars in a heavy bright frame.
  const shield = [
    [0, 0.99],
    [0.2, 0.96],
    [0.3, 0.86],
    [0.29, 0.66],
    [0.2, 0.5],
    [0, 0.45],
    [-0.2, 0.5],
    [-0.29, 0.66],
    [-0.3, 0.86],
    [-0.2, 0.96],
  ];
  const ring = spline([...shield, shield[0]]);
  const zf = 2.21;
  s.as(FINISH.chrome, () =>
    s.pipe(
      span(near ? 48 : 10).map((t) => {
        const [x, y] = ring(t);
        return [x * lines.wide, y, zf - 0.1 * (x * x * 4)];
      }),
      0.033,
      near ? 9 : 4,
      s.tone(KIND.metal, 1.25),
    ),
  );
  s.as(FINISH.soot, () => {
    for (let k = 0; k < shield.length; k++) {
      const a = shield[k],
        b = shield[(k + 1) % shield.length];
      s.tri([0, 0.72, 2.17], [a[0], a[1], 2.13], [b[0], b[1], 2.13], s.tone(KIND.glass, 0.05), [0, 0, 1]);
    }
  });
  const half = along([[0.45, 0.02], [0.5, 0.2], [0.66, 0.285], [0.86, 0.29], [0.96, 0.2], [0.99, 0.02]]);
  s.as(FINISH.chrome, () => {
    for (let y = 0.52; y < 0.93; y += near ? 0.058 : 0.15) {
      const w = half(y) * lines.wide,
        bent = L.age > 0.45 && Math.abs(y - 0.636) < 0.03 ? 1 : 0;
      s.pipe(
        span(near ? 14 : 2, -1, 1).map((q) => [q * w, y - bent * 0.05 * bump(q - 0.35, 0.25), zf + 0.015 - 0.06 * q * q]),
        0.012,
        near ? 6 : 3,
        s.tone(KIND.metal, 1.1),
      );
    }
    if (near) s.pipe(span(8, 0.48, 0.99).map((y) => [0, y, zf + 0.04 - 0.02 * (y - 0.7)]), 0.02, 8, s.tone(KIND.metal, 1.3), { caps: true });
  });
}

function carBumpers(s, L) {
  const section = [[0.028, -0.055], [0.04, -0.02], [0.04, 0.02], [0.028, 0.055], [-0.02, 0.045], [-0.02, -0.045]];
  for (const [z, sign] of [[2.38, 1], [-2.5, -1]]) {
    const sag = L.age * 0.07 * (sign < 0 ? 1 : 0.3);
    const path = span(s.near ? 24 : 5, -1.02, 1.02).map((x) => [x, 0.47 - sag * smooth(0, 1, x), z - sign * 0.26 * x ** 4 - sign * 0.03 * x * x]);
    s.as(FINISH.chrome, () => {
      s.sweep(sign > 0 ? path : [...path].reverse(), section, s.tone(KIND.metal, 1.2));
      if (!s.near) return;
      for (const x of [-0.42, 0.42]) {
        const y = 0.47 - sag * smooth(0, 1, x);
        s.turn([x, y - 0.13, z + sign * 0.035], [0, 1, 0], [[0, 0], [0.035, 0.015], [0.048, 0.09], [0.05, 0.19], [0.036, 0.26], [0, 0.29]], 12, s.tone(KIND.metal, 1.22));
      }
    });
    s.as(FINISH.iron, () => {
      for (const x of [-0.45, 0.45]) s.block([x, 0.45, z - sign * 0.17], [0.07, 0.04, 0.32], s.tone(KIND.metal, 0.5), 0.008);
    });
  }
}

/** A number plate: a dark tin with pale figures and a bolt at each end. */
function carPlate(s, at, facing, number, tilt) {
  const right = [facing * Math.cos(tilt), Math.sin(tilt) * facing, 0],
    up = [-Math.sin(tilt), Math.cos(tilt), 0];
  const n = [0, 0, facing];
  s.as(FINISH.iron, () => {
    const c = (x, y, q) => add(at, add(add(mul(right, x), mul(up, y)), mul(n, q)));
    s.quad([c(-0.19, -0.07, 0), c(0.19, -0.07, 0), c(0.19, 0.07, 0), c(-0.19, 0.07, 0)], s.tone(KIND.metal, 0.55));
  });
  s.as(FINISH.cream, () => {
    s.write(number, add(at, add(mul(right, -0.125), mul(n, 0.004))), right, up, 0.085, [KIND.stone, 1.2, 0.4]);
    for (const x of [-0.16, 0.16]) s.rivet(add(at, mul(right, x)), n, 0.014, [KIND.stone, 1.1, 0.2]);
  });
}

function carUnder(s) {
  const iron = s.tone(KIND.metal, 0.45);
  s.as(FINISH.iron, () => {
    for (const x of [-0.4, 0.4]) s.sweep(span(10, -2.3, 2.25).map((z) => [x, 0.41 + 0.14 * bump(z - CAR.rear, 0.3) + 0.14 * bump(z - CAR.front, 0.3), z]), [[0.03, -0.045], [0.03, 0.045], [-0.03, 0.045], [-0.03, -0.045]], iron);
    for (const z of [-2.0, -0.7, 0.35, 1.95]) s.block([0, 0.41, z], [0.8, 0.06, 0.07], iron, 0.01);
    // Leaf springs: the steel that lets the body ride.
    for (const z of [CAR.front, CAR.rear])
      for (const x of [-0.5, 0.5])
        for (let k = 0; k < 4; k++)
          s.pipe(span(8, -1, 1).map((q) => [x, 0.3 - k * 0.018 + 0.14 * q * q, z + q * (0.42 - k * 0.07)]), 0.011, 4, iron);
    s.pipe([[0, 0.38, 0.6], [0, 0.385, CAR.rear]], 0.035, 8, iron);
    s.rod([-0.44, 0.33, 0.9], [-0.44, 0.33, -0.4], 0.11, 12, s.tone(KIND.metal, 0.5));
    s.pipe([[-0.3, 0.34, 1.8], [-0.44, 0.33, 0.9]], 0.035, 7, iron);
    s.pipe([[-0.44, 0.33, -0.4], [-0.5, 0.3, -1.0], [-0.5, 0.56, -1.45], [-0.5, 0.36, -1.9], [-0.5, 0.36, -2.52]], 0.035, 8, iron);
    s.block([0, 0.5, 1.72], [0.7, 0.45, 0.5], s.tone(KIND.metal, 0.3), 0.08);
  });
  s.as(FINISH.chrome, () => s.hoop([-0.5, 0.36, -2.52], [0, 0, 1], 0.037, 0.008, 4, 12, s.tone(KIND.metal, 1.2)));
}

function carTrim(s, lines, L) {
  const onBody = (u, z, lift = 0.008) => {
    const p = lines.body(u, z),
      [, t, b] = lines.section(z);
    return add(p, mul(unit([p[0], (p[1] - (t + b) / 2) * 0.7, 0]), lift));
  };
  s.as(FINISH.chrome, () => {
    for (const side of [-1, 1]) {
      s.pipe(span(34, -2.14, 2.1).map((z) => lines.flank(0.935, z, side, 0.012)), 0.015, 6, s.tone(KIND.metal, 1.22), { caps: true });
      // Door handle and hinges.
      const h = lines.flank(0.99, -0.45, side, 0.045);
      s.rod([h[0], h[1], h[2] - 0.08], [h[0], h[1] - 0.008, h[2] + 0.07], 0.016, 8, s.tone(KIND.metal, 1.3));
      for (const z of [h[2] - 0.05, h[2] + 0.04]) s.rod(lines.flank(0.99, z, side, -0.02), [h[0], h[1], z], 0.012, 6, s.tone(KIND.metal, 1.1));
      for (const y of [0.6, 0.9]) s.rod(lines.flank(y, 0.4, side, 0.022), lines.flank(y + 0.09, 0.4, side, 0.022), 0.018, 7, s.tone(KIND.metal, 1.1));
    }
    // The spine of the bonnet and the figure at its end: one swept wing.
    s.pipe(span(16, 0.62, 2.08).map((z) => onBody(0.5, z, 0.008)), 0.018, 7, s.tone(KIND.metal, 1.25), { caps: true });
    const tip = onBody(0.5, 1.98, 0.02);
    s.turn(tip, [0, 1, 0], [[0.05, 0], [0.025, 0.03], [0.018, 0.075], [0.035, 0.1], [0, 0.125]], 10, s.tone(KIND.metal, 1.3));
    for (const side of [-1, 1])
      for (let k = 0; k < 3; k++) {
        const root = add(tip, [side * 0.01, 0.095 - k * 0.016, -0.012 * k]),
          end = add(root, [side * (0.17 - k * 0.035), 0.08 - k * 0.036, -0.19 + k * 0.025]);
        const elbow = add(lerp(root, end, 0.5), [0, 0.028, 0.025]);
        s.pipe([root, elbow, end], [0.014, 0.009, 0.002], 5, s.tone(KIND.metal, 1.3));
      }
  });
  // Panel gaps: the doors and the bonnet are separate pieces.
  s.as(FINISH.soot, () => {
    const gap = s.tone(KIND.glass, 0.15);
    for (const side of [-1, 1]) {
      for (const z of [0.4, -0.62]) s.pipe(span(14, 0.47, 1.075).map((y) => lines.flank(y, z, side, 0.002)), 0.007, 4, gap);
      s.pipe(span(12, -0.62, 0.4).map((z) => lines.flank(0.47, z, side, 0.002)), 0.007, 4, gap);
      s.pipe(span(14, 0.62, 2.05).map((z) => lines.flank(0.84 + 0.0 * z, z, side, 0.002)), 0.006, 4, gap);
    }
    s.pipe(span(20).map((u) => onBody(u, 0.63, 0.002)), 0.008, 4, gap);
    s.pipe(span(18, 0.12, 0.88).map((u) => onBody(u, -1.72, 0.002)), 0.007, 4, gap);
  });
  // Slots to let the engine breathe.
  for (const side of [-1, 1])
    for (let k = 0; k < 7; k++) {
      const z = 0.86 + k * 0.085;
      s.as(FINISH.paint, () => s.rod(lines.flank(0.7, z, side, 0.012), lines.flank(0.81, z + 0.02, side, 0.016), 0.015, 6, s.tone(KIND.metal, 1.15)));
      s.as(FINISH.soot, () => s.rod(lines.flank(0.71, z + 0.03, side, 0.004), lines.flank(0.8, z + 0.048, side, 0.006), 0.01, 4, s.tone(KIND.glass, 0.05)));
    }
  // Mirrors: one whole, of the other only the stalk.
  for (const side of [-1, 1]) {
    const root = lines.flank(1.07, 0.3, side, 0),
      end = add(root, [side * 0.17, 0.12, -0.02]);
    s.as(FINISH.chrome, () => {
      s.pipe([root, add(root, [side * 0.1, 0.03, 0]), end], 0.012, 6, s.tone(KIND.metal, 1.1), { caps: true });
      if (side < 0) return;
      s.turn(end, [0, 0, 1], [[0, 0.06], [0.04, 0.05], [0.07, 0.015], [0.078, -0.01], [0.066, -0.018]].reverse(), 18, s.tone(KIND.metal, 1.2));
      s.as(FINISH.plain, () => s.turn(add(end, [0, 0, -0.012]), [0, 0, -1], [[0.066, 0.006], [0, 0.008]], 18, s.tone(KIND.glass, 1.25)));
    });
  }
  // A riveted patch where the rust went through.
  if (L.age > 0.35) {
    const at = (u, v) => lines.flank(mix(0.56, 0.78, v), mix(-1.02, -0.72, u), -1, 0.014);
    s.as(FINISH.primer, () => s.grid(span(5), span(4), at, () => s.tone(KIND.metal, 0.9)));
    s.as(FINISH.rust, () => {
      for (let k = 0; k <= 4; k++) {
        for (const v of [0.08, 0.92]) s.rivet(at(k / 4, v), [-1, 0, 0], 0.014, s.tone(KIND.metal, 1.2));
        for (const u of [0.05, 0.95]) s.rivet(at(u, 0.08 + 0.21 * k), [-1, 0, 0], 0.014, s.tone(KIND.metal, 1.2));
      }
    });
  }
}

/** The aerial on the wing, in three lengths that whip one after another, with a strip of cloth at the top. */
function carAerial(s, L) {
  const root = [0.8, 0.99, -1.95],
    tall = 0.75 + 0.5 * L.restlessness,
    pts = span(3).map((t) => add(root, [0, t * tall, -t * t * 0.18]));
  let parent = 'body';
  for (let k = 0; k < 3; k++) {
    const bone = s.newBone('aerial' + k, parent, s.world(pts[k]), { whip: k });
    s.on(bone, () => {
      s.as(FINISH.chrome, () => s.pipe([pts[k], pts[k + 1]], [0.012 - k * 0.002, 0.01 - k * 0.002], 5, s.tone(KIND.metal, 1.2)));
      if (k === 2)
        s.as(FINISH.cloth, () => {
          const top = pts[3];
          for (let j = 0; j < 7; j++) {
            const p = (t, e) => add(top, [0.03 * Math.sin(t * 9), -0.015 - e * 0.15 * (1 - t * 0.75) - 0.04 * t * t, -t * 0.5]);
            s.quad([p(j / 7, 0), p(j / 7, 1), p((j + 1) / 7, 1), p((j + 1) / 7, 0)], [KIND.stone, 1.15, 0.5]);
          }
          s.blob(top, 0.02, [KIND.stone, 1.2, 0.5], 1);
        });
    });
    parent = 'aerial' + k;
  }
}

export function car(r, laws, { length = 4.9, detail = 1 } = {}) {
  const L = lawsOf(laws),
    s = new Rig(r, L, detail),
    k = length / 4.9,
    near = s.near;
  const colour = heroPaint(r, L);
  s.within(PLACE.scale(k), () => {
    const lines = carLines(L);
    const body = s.newBone('body', 'root', s.world([0, 0.7, 0]), { role: 'body' });
    const corners = [['FL', 1, CAR.front], ['FR', -1, CAR.front], ['RL', 1, CAR.rear], ['RR', -1, CAR.rear]];
    const lost = r.yes(0.5) ? 'RL' : 'FL';
    for (const [name, side, z] of corners) {
      const hub = [side * CAR.half, CAR.wheel, z];
      let parent = 'root';
      if (z > 0) {
        s.newBone('steer' + name, 'root', s.world(hub), { steer: true });
        parent = 'steer' + name;
      }
      const wheel = s.newBone('wheel' + name, parent, s.world(hub), { roll: CAR.wheel * k });
      s.on(wheel, () => s.within(PLACE.at(...hub), () => carWheel(s, side, !(name === lost && L.age > 0.15), L.age)));
      s.on(parent, () => s.as(FINISH.iron, () => s.within(PLACE.at(...hub), () => s.turn([-side * 0.12, 0, 0], [side, 0, 0], [[0, 0], [0.13, 0.01], [0.14, 0.05], [0.05, 0.08]], near ? 14 : 6, s.tone(KIND.metal, 0.4)))));
    }
    // The axles stay with the wheels while the body rides above them.
    s.as(FINISH.iron, () => {
      for (const z of [CAR.front, CAR.rear]) s.rod([-CAR.half + 0.1, CAR.wheel, z], [CAR.half - 0.1, CAR.wheel, z], 0.045, near ? 9 : 4, s.tone(KIND.metal, 0.45));
      if (near) s.blob([0, CAR.wheel, CAR.rear], 0.15, s.tone(KIND.metal, 0.5), 0.9);
    });
    s.on(body, () => {
      const paint = s.tone(KIND.metal, 1);
      const zs = near
        ? [-2.34, -2.31, -2.26, -2.18, -2.06, -1.9, -1.72, -1.56, -1.45, -1.32, -1.15, -0.95, -0.72, -0.5, -0.3, -0.1, 0.1, 0.3, 0.45, 0.6, 0.8, 1.02, 1.25, 1.5, 1.72, 1.95, 2.08, 2.15, 2.19]
        : [-2.34, -2.18, -1.7, -1.0, 0.3, 0.9, 1.5, 2.08, 2.19];
      const us = near ? [0, 0.015, 0.035, 0.065, 0.1, 0.15, 0.2, 0.25, 0.31, 0.37, 0.44, 0.5, 0.56, 0.63, 0.69, 0.75, 0.8, 0.85, 0.9, 0.935, 0.965, 0.985, 1] : [0, 0.08, 0.25, 0.5, 0.75, 0.92, 1];
      // Where the window is down we must not see into the body from above, so the deck under the cabin is left open.
      s.as(FINISH.paint, () =>
        s.grid(us, zs, lines.body, (i, j) => {
          const u = (us[i] + us[i + 1]) / 2,
            z = (zs[j] + zs[j + 1]) / 2;
          return z > -0.72 && z < 0.3 && u > 0.36 && u < 0.64 ? null : { tone: paint };
        }),
      );
      s.as(FINISH.iron, () => s.grid([0, 0.5, 1], zs, (u, z) => [mix(-1, 1, u) * lines.section(z)[0] * 0.93, lines.section(z)[2], z], (i, j) => s.tone(KIND.metal, 0.3)));
      carCabin(s, lines, L);
      if (near) {
        carInside(s, lines);
        carTrim(s, lines, L);
        carUnder(s);
        carLuggage(s, lines, L);
      } else s.as(FINISH.leather, () => s.block([0, 1.86, -0.55], [0.75, 0.25, 0.46], s.tone(KIND.stone, 1), 0));
      // The wings. The right front one is a replacement that nobody ever painted, and it has been knocked since.
      const front = [[0.55, 0.44], [0.72, 0.53], [0.9, 0.76], [1.15, 0.93], [1.5, 0.98], [1.86, 0.93], [2.12, 0.8], [2.3, 0.6]];
      const rear = [[-2.22, 0.56], [-2.05, 0.77], [-1.78, 0.92], [-1.45, 0.975], [-1.15, 0.91], [-0.93, 0.75], [-0.75, 0.52], [-0.62, 0.44]];
      for (const side of [-1, 1]) {
        const odd = side < 0;
        carWing(s, lines, {
          path: front,
          inner: 0.4,
          side,
          z0: 0.55,
          z1: 2.3,
          finish: odd ? FINISH.primer : FINISH.paint,
          dent: odd && L.age > 0.1 ? { u: 0.72, depth: 0.09 * L.age } : null,
          tone: s.tone(KIND.metal, 1),
        });
        carWing(s, lines, { path: rear, inner: 0.66, side, z0: -2.22, z1: -0.62, finish: FINISH.paint, tone: s.tone(KIND.metal, 1) });
        // Running board between them.
        s.as(FINISH.iron, () => s.block([side * 0.83 * lines.wide, 0.415, -0.03], [0.34, 0.05, 1.32], s.tone(KIND.metal, 0.6), 0.015));
        if (near) {
          s.as(FINISH.rubber, () => {
            for (let q = 0; q < 5; q++) s.block([side * (0.71 + q * 0.06) * lines.wide, 0.447, -0.03], [0.028, 0.014, 1.2], s.tone(KIND.stone, 0.3), 0.005);
          });
          s.as(FINISH.chrome, () => {
            s.pipe([[side * 1.0 * lines.wide, 0.43, -0.66], [side * 1.0 * lines.wide, 0.43, 0.6]], 0.018, 7, s.tone(KIND.metal, 1.2), { caps: true });
            s.rivets([side * 0.98 * lines.wide, 0.38, -0.55], [side * 0.98 * lines.wide, 0.38, 0.5], [side, 0, 0], 0.014, 0.15, s.tone(KIND.metal, 1.1));
          });
          s.as(FINISH.rubber, () => s.block([side * 0.84, 0.3, -1.97], [0.28, 0.3, 0.025], s.tone(KIND.stone, 0.25), 0.008));
        }
        // Lamps at the back, red.
        const tail = [side * 0.8 * lines.wide, 0.79, -2.19];
        s.as(FINISH.chrome, () => s.turn(tail, [0, 0.15, -1], [[0.05, -0.05], [0.062, 0.02], [0.048, 0.04]], near ? 14 : 5, s.tone(KIND.metal, 1.15)));
        s.as(FINISH.tail, () => s.turn(tail, [0, 0.15, -1], [[0.048, 0.035], [0.03, 0.062], [0, 0.07]], near ? 14 : 5, [KIND.lamp, 0.5, 0.2]));
        s.lamp([tail[0], tail[1], tail[2] - 0.12], 0.2, 'tail');
      }
      carHead(s, 1, true, L);
      carHead(s, -1, false, L);
      carFront(s, lines, L);
      carBumpers(s, L);
      // Spare wheel on the tail.
      s.within(PLACE.join(PLACE.at(0, 0.82, -2.44), PLACE.turn(Math.PI / 2)), () => s.within(PLACE.scale(0.92), () => carWheel(s, 1, true, L.age)));
      s.as(FINISH.iron, () => s.block([0, 0.8, -2.3], [0.16, 0.3, 0.14], s.tone(KIND.metal, 0.4), 0.02));
      if (near) {
        carPlate(s, [0.02, 0.46, 2.45], 1, '7E-304', -0.06 - 0.1 * L.age);
        carPlate(s, [0.55, 0.62, -2.47], -1, '7E-304', 0.03);
        carAerial(s, L);
        for (const [u, sweep] of [[0.36, 1], [0.64, -1]]) {
          const foot = add(lines.cabin(u, 0.525), [0, 0.02, 0.012]),
            end = add(lines.cabin(u - sweep * 0.13, 0.43), [0, 0.022, 0.012]);
          const axis = unit([0, 0.29, 0.54].map((v, i) => (i === 1 ? 0.55 : i === 2 ? 0.83 : v)));
          const bone = s.newBone('wiper' + (sweep > 0 ? 'L' : 'R'), 'body', s.world(foot), { wipe: 1, axis });
          s.on(bone, () =>
            s.as(FINISH.iron, () => {
              s.pipe([foot, lerp(foot, end, 0.55), end], 0.007, 4, s.tone(KIND.metal, 0.7), { caps: true });
              s.pipe([lerp(foot, end, 0.3), add(end, [0, -0.008, 0.008])], 0.011, 4, s.tone(KIND.stone, 0.2), { caps: true });
              s.bolt(foot, axis, 0.016, s.tone(KIND.metal, 1.1));
            }),
          );
        }
      }
    });
  });
  const beam = s.lamps.find((l) => l.kind === 'beam');
  return deliver(s, 'car', { length, colours: { paint: colour }, beam: beam && { from: beam.p, dir: unit([0.02, -0.07, 1]), bone: beam.bone } });
}

// ============================================================================================== the night train
// An old express that still runs: a black engine with a brass dome, its tender, and sleeping carriages with their windows lit.
// Built at full size, rails on y = 0 and x = +-0.72, nose to +z. The whole train is centred on the origin.

const GAUGE = 0.72,
  DRIVER = 0.85,
  CRANK = 0.36,
  SMALL = 0.45,
  BOILER = 2.55,
  CAR_LONG = 13.6;
/** Where a crank pin sits when its wheel has turned by a, measured from the top, around a centre (y, z). */
const pin = (y, z, a) => [y + Math.cos(a) * CRANK, z + Math.sin(a) * CRANK];
const DRIVERS = [1.75, -0.15, -2.05],
  CROSSHEAD = 0.95;
const PHASE = { L: 0, R: Math.PI / 2 };

/** One axle with both its wheels. Spoked drivers carry a counterweight; small wheels are plain discs. */
function trainAxle(s, z, radius, driver) {
  const y = radius,
    N = s.near ? (driver ? 36 : 20) : 8,
    black = s.tone(KIND.metal, 0.75);
  s.as(FINISH.iron, () => s.rod([-GAUGE - 0.05, y, z], [GAUGE + 0.05, y, z], 0.08, s.near ? 8 : 3, black, { caps: false }));
  for (const side of [-1, 1]) {
    const c = [side * GAUGE, y, z],
      axis = [side, 0, 0];
    if (!s.near) {
      s.as(FINISH.iron, () => s.turn(c, axis, [[0, -0.05], [radius, -0.05], [radius, 0.07], [0, 0.08]], N, black));
      continue;
    }
    // The steel tyre with its flange on the inside of the rail; worn bright where it runs.
    s.as(FINISH.chrome, () =>
      s.turn(c, axis, [[radius * 0.86, -0.085], [radius + 0.055, -0.078], [radius + 0.05, -0.05], [radius, -0.04], [radius - 0.008, 0.062], [radius - 0.06, 0.07]], N, s.tone(KIND.metal, 0.9)),
    );
    s.as(FINISH.iron, () => {
      s.turn(c, axis, [[radius - 0.06, 0.07], [radius - 0.13, 0.066], [radius - 0.15, 0.01], [radius - 0.15, -0.03], [radius * 0.86, -0.085]], N, black);
      // The hub.
      s.turn(c, axis, [[radius * 0.3, -0.05], [radius * 0.28, 0.07], [radius * 0.18, 0.1], [radius * 0.16, 0.13], [0, 0.135]], driver ? 16 : 10, black);
      const spokes = driver ? 14 : 8;
      for (let k = 0; k < spokes; k++) {
        const a = (k / spokes) * TAU;
        const out = (rr) => [c[0] + side * 0.012, y + Math.cos(a) * rr, z + Math.sin(a) * rr];
        s.rod(out(radius * 0.24), out(radius - 0.13), driver ? 0.042 : 0.036, 6, black, { r2: driver ? 0.028 : 0.026, caps: false });
      }
      if (!driver) return;
      // The counterweight: a crescent opposite the crank pin.
      const a0 = (side > 0 ? PHASE.L : PHASE.R) + Math.PI;
      const rim = (a, rr, lift) => [c[0] + side * lift, y + Math.cos(a) * rr, z + Math.sin(a) * rr];
      for (let k = 0; k < 8; k++) {
        const a = a0 - 0.95 + (k / 8) * 1.9,
          b = a0 - 0.95 + ((k + 1) / 8) * 1.9,
          deep = (q) => radius - 0.14 - 0.2 * Math.max(0, Math.cos(((q - a0) / 0.95) * (Math.PI / 2)));
        const quad = [rim(a, deep(a), 0.075), rim(a, radius - 0.1, 0.075), rim(b, radius - 0.1, 0.075), rim(b, deep(b), 0.075)];
        s.quad(side > 0 ? quad : [...quad].reverse(), black);
        const lip = [rim(a, deep(a), 0.02), rim(a, deep(a), 0.075), rim(b, deep(b), 0.075), rim(b, deep(b), 0.02)];
        s.quad(side > 0 ? lip : [...lip].reverse(), black);
      }
    });
    if (driver) {
      const [py, pz] = pin(y, z, side > 0 ? PHASE.L : PHASE.R);
      s.as(FINISH.chrome, () => s.turn([c[0] + side * 0.1, py, pz], axis, [[0.09, -0.04], [0.085, 0.06], [0.055, 0.08], [0.05, 0.24], [0.035, 0.26], [0, 0.262]], 12, s.tone(KIND.metal, 1.05)));
      s.as(FINISH.iron, () => s.rod([c[0] + side * 0.05, y, z], [c[0] + side * 0.085, py, pz], 0.1, 8, black, { r2: 0.1 }));
    }
  }
}

/** A four-wheeled truck under a carriage or tender: it turns to follow the line. */
function trainBogie(s, name, parent, z) {
  const bone = s.newBone(name, parent, s.world([0, SMALL, z]), { bogie: true, z: s.world([0, 0, z])[2] });
  const axles = [z + 0.82, z - 0.82];
  axles.forEach((az, k) => {
    const wheel = s.newBone(name + 'w' + k, bone, s.world([0, SMALL, az]), { roll: SMALL });
    s.on(wheel, () => trainAxle(s, az, SMALL, false));
  });
  s.on(bone, () => {
    const iron = s.tone(KIND.metal, 0.55);
    s.as(FINISH.iron, () => {
      for (const side of [-1, 1]) {
        const x = side * 0.95;
        s.block([x, 0.62, z], [0.09, 0.14, 2.5], iron, 0.02);
        if (!s.near) continue;
        // Axle boxes, their springs and the equalising bar that hangs between them.
        for (const az of axles) {
          s.block([x, SMALL, az], [0.17, 0.26, 0.28], iron, 0.04);
          s.turn([x + side * 0.085, SMALL, az], [side, 0, 0], [[0.085, 0], [0.075, 0.035], [0, 0.04]], 10, s.tone(KIND.metal, 1.1));
          for (const dz of [-0.2, 0.2]) s.coil([x, 0.38, az + dz], [x, 0.56, az + dz], 0.055, 0.016, 3.5, iron);
          s.rivets([x + side * 0.047, 0.66, az - 0.3], [x + side * 0.047, 0.66, az + 0.3], [side, 0, 0], 0.022, 0.15, iron);
        }
        s.pipe([[x, 0.57, z - 0.8], [x, 0.3, z - 0.34], [x, 0.3, z + 0.34], [x, 0.57, z + 0.8]], 0.04, 6, iron);
        for (const dz of [-0.22, 0.22]) s.coil([x, 0.31, z + dz], [x, 0.56, z + dz], 0.085, 0.022, 3, iron);
        for (const az of axles)
          for (const d of [-1, 1]) s.block([side * GAUGE, SMALL, az + d * (SMALL + 0.07)], [0.1, 0.3, 0.07], iron, 0.015);
      }
      s.block([0, 0.68, z], [1.9, 0.14, 0.42], iron, 0.02);
    });
  });
  return bone;
}

function trainEngine(s, L) {
  const near = s.near,
    black = s.tone(KIND.metal, 0.95),
    frame = s.tone(KIND.metal, 0.55),
    N = near ? 40 : 10;
  const brass = () => s.tone(KIND.metal, 1.15),
    steel = () => s.tone(KIND.metal, 1.05);
  // ---- the frame, the decks and what lies under the boiler
  s.as(FINISH.iron, () => {
    for (const x of [-0.55, 0.55]) s.block([x, 1.14, 0.55], [0.08, 0.55, 9.2], frame, 0.015);
    for (const side of [-1, 1]) {
      s.block([side * 1.14, 1.82, 0.9], [0.52, 0.08, 6.2], frame, 0.015);
      // The deck steps down to the buffer beam.
      s.sweep([[side * 1.14, 1.82, 4.0], [side * 1.14, 1.55, 4.55], [side * 1.14, 1.42, 5.1]], [[0.26, -0.035], [0.26, 0.035], [-0.26, 0.035], [-0.26, -0.035]], frame);
    }
    s.block([0, 1.22, 5.14], [2.75, 0.38, 0.2], frame, 0.04);
    for (const z of [-2.9, -1.1, 0.8, 3.0]) s.block([0, 1.2, z], [1.1, 0.4, 0.12], frame, 0.02);
    // The saddle the smokebox sits on.
    s.block([0, 1.55, 3.95], [1.15, 0.5, 0.95], frame, 0.12);
  });
  if (near) {
    s.as(FINISH.brass, () => {
      for (const side of [-1, 1]) s.pipe([[side * 1.405, 1.8, -2.15], [side * 1.405, 1.8, 4.0]], 0.02, 6, brass());
    });
    s.as(FINISH.iron, () => {
      for (const side of [-1, 1]) s.rivets([side * 1.41, 1.83, -2.0], [side * 1.41, 1.83, 3.9], [side, 0, 0], 0.022, 0.21, frame);
      s.rivets([-1.3, 1.34, 5.25], [1.3, 1.34, 5.25], [0, 0, 1], 0.026, 0.2, frame);
      s.rivets([-1.3, 1.1, 5.25], [1.3, 1.1, 5.25], [0, 0, 1], 0.026, 0.2, frame);
      // Buffers.
      for (const x of [-0.95, 0.95]) {
        s.turn([x, 1.22, 5.24], [0, 0, 1], [[0.14, 0], [0.12, 0.05], [0.08, 0.08], [0.075, 0.42], [0.21, 0.46], [0.22, 0.52], [0, 0.55]], 18, steel());
      }
      s.coil([0, 1.0, 5.25], [0, 0.75, 5.55], 0.07, 0.022, 3, frame);
    });
  }
  // ---- the pilot: bars fanned out to sweep the line, one of them bent
  s.as(FINISH.iron, () => {
    const bars = near ? 8 : 3;
    for (const side of [-1, 1]) {
      s.pipe([[0, 0.2, 6.25], [side * 0.72, 0.2, 5.72], [side * 1.32, 0.22, 5.12]], 0.055, near ? 7 : 3, frame, { caps: true });
      for (let k = 1; k <= bars; k++) {
        const t = k / (bars + 1),
          top = [side * t * 1.3, 1.02, 5.26],
          foot = [side * t * 1.32, 0.21, mix(6.22, 5.14, t)];
        const bent = side < 0 && k === 5 && L.age > 0.3;
        if (bent) s.pipe([top, add(lerp(top, foot, 0.55), [-0.04, 0, 0.3 * L.age]), add(foot, [0.1, 0.05, 0.1])], 0.035, 5, frame, { caps: true });
        else s.rod(top, foot, 0.035, near ? 6 : 3, frame);
      }
    }
    s.pipe([[0, 1.04, 5.3], [0, 0.2, 6.27]], 0.055, near ? 7 : 3, frame);
    s.pipe([[-1.3, 1.02, 5.26], [1.3, 1.02, 5.26]], 0.05, near ? 7 : 3, frame, { caps: true });
  });
  // ---- boiler and smokebox
  s.as(FINISH.iron, () => {
    s.turn([0, BOILER, -2.2], [0, 0, 1], [[0.9, 0], [0.9, 5.75]], N, black);
    s.turn([0, BOILER, 3.5], [0, 0, 1], [[0.9, 0], [0.955, 0.05], [0.955, 1.18], [0.9, 1.25], [0.82, 1.27], [0, 1.27]], N, s.tone(KIND.metal, 0.7));
  });
  if (near)
    s.as(FINISH.brass, () => {
      for (const z of [-1.3, -0.1, 1.15, 2.35, 3.45]) s.hoop([0, BOILER, z], [0, 0, 1], 0.91, 0.028, 6, N, brass());
    });
  if (near) {
    // Rivet rings and the door of the smokebox with its hinges and wheel.
    s.as(FINISH.iron, () => {
      for (const z of [3.6, 4.62])
        for (let k = 0; k < 40; k++) {
          const a = (k / 40) * TAU,
            n = [Math.cos(a), Math.sin(a), 0];
          s.rivet([n[0] * 0.952, BOILER + n[1] * 0.952, z], n, 0.026, black);
        }
      s.turn([0, BOILER, 4.75], [0, 0, 1], [[0.74, 0], [0.73, 0.06], [0.55, 0.13], [0.3, 0.18], [0.1, 0.2], [0, 0.2]], N, s.tone(KIND.metal, 0.85));
      for (const y of [BOILER + 0.3, BOILER - 0.3]) {
        s.pipe([[0.78, y, 4.84], [0.3, y, 4.97], [-0.25, y, 4.97]], 0.028, 6, steel(), { caps: true });
        s.rod([0.78, y - 0.09, 4.84], [0.78, y + 0.09, 4.84], 0.04, 8, steel());
      }
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * TAU;
        s.bolt([Math.cos(a) * 0.79, BOILER + Math.sin(a) * 0.79, 4.77], [0, 0, 1], 0.028, black);
      }
    });
    s.as(FINISH.chrome, () => {
      s.hoop([0, BOILER, 5.02], [0, 0, 1], 0.16, 0.022, 5, 18, steel());
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + 0.5;
        s.rod([0, BOILER, 5.0], [Math.cos(a) * 0.16, BOILER + Math.sin(a) * 0.16, 5.02], 0.016, 5, steel());
      }
    });
  }
  // ---- chimney, domes, bell and whistle
  const stack = 4.45 + 0.25 * (L.gravity < 0.5 ? 0.5 - L.gravity : 0);
  s.as(FINISH.iron, () => s.turn([0, 3.38, 4.05], [0, 1, 0], [[0.4, 0], [0.3, 0.12], [0.25, 0.25], [0.29, stack - 3.62], [0.4, stack - 3.55], [0.42, stack - 3.4], [0.36, stack - 3.36], [0.26, stack - 3.38], [0.22, stack - 4.0]], near ? 24 : 8, black));
  s.as(FINISH.brass, () => {
    s.turn([0, 3.35, 1.75], [0, 1, 0], [[0.48, 0], [0.42, 0.12], [0.4, 0.5], [0.34, 0.68], [0.2, 0.78], [0, 0.81]], near ? 24 : 8, brass());
    if (near) s.hoop([0, 3.5, 1.75], [0, 1, 0], 0.425, 0.025, 6, 24, brass());
  });
  s.as(FINISH.iron, () => {
    s.turn([0, 3.35, 2.9], [0, 1, 0], [[0.42, 0], [0.34, 0.1], [0.34, 0.38], [0.25, 0.5], [0, 0.55]], near ? 20 : 6, black);
    if (near) {
      for (const x of [-0.25, 0.25]) s.pipe([[x, 3.82, 2.9], [x * 2.6, 3.6, 2.9], [x * 3.8, 3.0, 2.96], [x * 4.2, 1.9, 3.02]], 0.022, 5, frame);
      for (const z of [-1.45, -1.72]) s.turn([0, 3.42, z], [0, 1, 0], [[0.1, 0], [0.06, 0.08], [0.055, 0.28], [0.09, 0.32], [0, 0.4]], 12, s.tone(KIND.metal, 0.9));
    }
  });
  if (near) {
    s.as(FINISH.brass, () => {
      s.turn([0.28, 3.38, -0.95], [0, 1, 0], [[0.04, 0], [0.035, 0.28], [0.08, 0.32], [0.08, 0.46], [0.03, 0.5], [0, 0.52]], 12, brass());
      s.pipe([[0.28, 3.86, -0.95], [0.28, 3.9, -1.3], [0.34, 3.86, -2.0]], 0.012, 4, brass());
    });
    // The bell hangs in a yoke and swings on the beat.
    const hang = [0, 3.9, 0.55];
    s.as(FINISH.iron, () => {
      for (const x of [-0.24, 0.24]) s.pipe([[x * 1.25, 3.36, 0.55], [x, 3.92, 0.55]], 0.035, 7, frame, { caps: true });
    });
    const bell = s.newBone('bell', 'loco', s.world(hang), { bell: true });
    s.on(bell, () =>
      s.as(FINISH.brass, () => {
        s.pipe([[-0.24, 3.9, 0.55], [0.24, 3.9, 0.55]], 0.028, 7, brass(), { caps: true });
        s.turn([0, 3.45, 0.55], [0, 1, 0], [[0.2, 0], [0.22, 0.035], [0.16, 0.08], [0.125, 0.18], [0.115, 0.3], [0.07, 0.37], [0, 0.39]], 20, brass());
        s.blob([0, 3.44, 0.55], 0.04, brass(), 1);
      }),
    );
    // Handrails along the boiler on their posts.
    s.as(FINISH.chrome, () => {
      for (const side of [-1, 1]) {
        const x = side * 0.99,
          y = BOILER + 0.36;
        s.pipe([[x, y, -2.1], [x, y, 4.3], [side * 0.6, y + 0.62, 4.82]], 0.024, 7, steel(), { caps: true });
        for (const z of [-1.8, -0.55, 0.65, 1.9, 3.0, 4.2]) s.rod([side * 0.86, y - 0.04, z], [x, y, z], 0.022, 6, steel());
      }
    });
    // Pipes, the air pump with its fins, a tool chest and a sand pipe.
    s.as(FINISH.iron, () => {
      for (const side of [-1, 1]) {
        s.pipe([[side * 0.92, 2.2, -2.0], [side * 0.96, 2.16, 0.2], [side * 0.98, 2.02, 1.1], [side * 1.0, 1.9, 2.8], [side * 0.95, 1.7, 4.3]], 0.045, 7, frame);
        s.pipe([[side * 0.78, 2.1, -1.9], [side * 0.9, 1.98, -0.6], [side * 0.93, 1.96, 1.6], [side * 0.8, 1.7, 2.2], [side * 0.75, 1.2, 2.4]], 0.028, 5, frame);
        for (const z of [-0.9, 0.3, 1.5]) s.pipe([[side * 0.6, 3.25, z], [side * 0.93, 2.7, z + 0.04], [side * 0.99, 2.16, z + 0.06]], 0.018, 4, frame);
      }
      s.turn([1.18, 1.86, 2.6], [0, 1, 0], [[0.2, 0], [0.22, 0.04], [0.19, 0.08], [0.19, 0.62], [0.22, 0.66], [0.2, 0.72], [0.09, 0.76], [0.09, 0.9], [0, 0.93]], 18, black);
      for (let k = 0; k < 6; k++) s.hoop([1.18, 2.02 + k * 0.085, 2.6], [0, 1, 0], 0.195, 0.022, 4, 18, black);
      s.block([-1.17, 2.04, 0.5], [0.34, 0.36, 0.95], black, 0.04);
      for (const z of [0.18, 0.82]) s.block([-1.35, 2.12, z], [0.02, 0.12, 0.09], steel(), 0.006);
    });
  }
  // ---- cylinders and the guides the crosshead slides in
  s.as(FINISH.iron, () => {
    for (const side of [-1, 1]) {
      s.turn([side * 1.12, CROSSHEAD, 3.42], [0, 0, 1], [[0, 0], [0.27, 0.01], [0.3, 0.08], [0.43, 0.1], [0.43, 1.12], [0.3, 1.14], [0.27, 1.22], [0, 1.24]], near ? 22 : 8, black);
      s.block([side * 1.06, 1.45, 4.03], [0.5, 0.26, 0.95], black, 0.06);
      if (!near) continue;
      for (const z of [3.5, 4.56])
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * TAU;
          s.bolt([side * 1.12 + Math.cos(a) * 0.36, CROSSHEAD + Math.sin(a) * 0.36, z + (z < 4 ? -0.0 : 0.04)], [0, 0, z < 4 ? -1 : 1], 0.03, steel());
        }
    }
  });
  s.as(FINISH.chrome, () => {
    for (const side of [-1, 1])
      for (const y of [CROSSHEAD - 0.17, CROSSHEAD + 0.17]) s.block([side * 1.16, y, 2.72], [0.1, 0.055, 1.4], steel(), 0.01);
  });
  // ---- the drivers
  for (const [k, z] of DRIVERS.entries()) {
    const wheel = s.newBone('driver' + k, 'loco', s.world([0, DRIVER, z]), { roll: DRIVER });
    s.on(wheel, () => trainAxle(s, z, DRIVER, true));
  }
  for (const [k, z] of [4.55, 3.0].entries()) {
    const wheel = s.newBone('lead' + k, 'loco', s.world([0, SMALL, z]), { roll: SMALL });
    s.on(wheel, () => trainAxle(s, z, SMALL, false));
  }
  // Splashers: the covers over the tops of the big wheels.
  s.as(FINISH.iron, () => {
    for (const side of [-1, 1])
      for (const z of DRIVERS) {
        const arc = span(near ? 10 : 4, -1.0, 1.0).map((a) => [side * 0.86, DRIVER + Math.cos(a) * 0.98, z - Math.sin(a) * 0.98]);
        s.sweep(arc, [[0.14, -0.025], [0.14, 0.025], [-0.14, 0.025], [-0.14, -0.025]], frame);
      }
  });
  // ---- rods: the coupling rod rides on all three pins, the main rod drives the middle one
  for (const side of [-1, 1]) {
    const S = side > 0 ? 'L' : 'R',
      phase = PHASE[S];
    const pins = DRIVERS.map((z) => pin(DRIVER, z, phase));
    const couple = s.newBone('rod' + S, 'loco', s.world([0, pins[1][0], pins[1][1]]), { couple: phase });
    s.on(couple, () =>
      s.as(FINISH.chrome, () => {
        const x = side * 0.97;
        for (let k = 0; k < 2; k++)
          s.block([x, pins[k][0], (pins[k][1] + pins[k + 1][1]) / 2], [0.055, 0.105, pins[k][1] - pins[k + 1][1]], steel(), 0.015);
        for (const p of pins) {
          s.turn([x - side * 0.04, p[0], p[1]], [side, 0, 0], [[0.13, 0], [0.13, 0.085], [0.07, 0.1], [0, 0.1]], near ? 16 : 6, steel());
          if (near) s.bolt([x + side * 0.062, p[0], p[1]], [side, 0, 0], 0.035, brass());
        }
      }),
    );
    // The crosshead slides; the main rod joins it to the crank.
    const [py, pz] = pins[1],
      long = 3.35,
      hz = pz + Math.sqrt(long * long - (py - CROSSHEAD) ** 2);
    const head = s.newBone('head' + S, 'loco', s.world([side * 1.16, CROSSHEAD, hz]), { slide: phase, long });
    s.on(head, () =>
      s.as(FINISH.chrome, () => {
        s.block([side * 1.16, CROSSHEAD, hz], [0.15, 0.27, 0.34], steel(), 0.04);
        s.rod([side * 1.13, CROSSHEAD, hz + 0.15], [side * 1.13, CROSSHEAD, hz + 1.25], 0.055, near ? 10 : 4, steel(), { caps: false });
      }),
    );
    const main = s.newBone('main' + S, 'loco', s.world([0, CROSSHEAD, hz]), { drive: phase, long });
    s.on(main, () =>
      s.as(FINISH.chrome, () => {
        const x = side * 1.14,
          a = [x, CROSSHEAD, hz],
          b = [x, py, pz];
        s.sweep([a, lerp(a, b, 0.5), b], [[0.025, -0.05], [0.025, 0.05], [-0.025, 0.05], [-0.025, -0.05]], steel(), { size: (t) => 0.85 + 0.45 * t });
        for (const [c, r] of [[a, 0.085], [b, 0.115]]) s.turn([c[0] - side * 0.045, c[1], c[2]], [side, 0, 0], [[r, 0], [r, 0.085], [r * 0.5, 0.1], [0, 0.1]], near ? 14 : 6, steel());
      }),
    );
  }
  trainCab(s, L);
  // ---- the headlamp, which is what one sees first
  const lamp = [0, 3.68, 4.72];
  s.as(FINISH.iron, () => {
    s.block([0, 3.37, 4.55], [0.5, 0.1, 0.6], frame, 0.02);
    s.turn([0, lamp[1], 4.45], [0, 0, 1], [[0, 0], [0.22, 0.02], [0.3, 0.1], [0.3, 0.5], [0.34, 0.52], [0.34, 0.6], [0.29, 0.62]], near ? 24 : 8, black);
    s.turn([0, lamp[1] + 0.27, 4.72], [0, 1, 0], [[0.1, 0], [0.08, 0.14], [0.13, 0.17], [0, 0.26]], near ? 12 : 4, black);
  });
  s.as(FINISH.lamp, () => s.turn([0, lamp[1], 5.02], [0, 0, 1], [[0.29, 0], [0.22, 0.05], [0, 0.08]], near ? 24 : 8, s.tone(KIND.lamp, 1.1)));
  s.lamp([0, lamp[1], 5.55], 1.4, 'beam');
  if (near)
    s.as(FINISH.brass, () => {
      s.hoop([0, lamp[1], 5.08], [0, 0, 1], 0.3, 0.025, 6, 28, brass());
      for (const x of [-0.12, 0.12]) s.pipe(span(8, -1, 1).map((q) => [x, lamp[1] + q * 0.29, 5.09 + 0.05 * (1 - q * q)]), 0.012, 4, brass());
      // The number, on a plate over the smokebox door.
      s.as(FINISH.soot, () => s.block([0, 3.12, 5.0], [0.62, 0.24, 0.05], s.tone(KIND.metal, 0.3), 0.012));
      s.write('407', [-0.17, 3.12, 5.03], [1, 0, 0], [0, 1, 0], 0.17, brass(), 0.16);
    });
}

/** The cab: open at the back, an arched roof, warm light from the fire inside. */
function trainCab(s, L) {
  const near = s.near,
    black = s.tone(KIND.metal, 0.9),
    brass = () => s.tone(KIND.metal, 1.15);
  const z0 = -4.0,
    z1 = -2.15,
    half = 1.42;
  s.as(FINISH.iron, () => s.block([0, 1.72, (z0 + z1) / 2], [half * 2, 0.12, z1 - z0], black, 0.02));
  for (const side of [-1, 1]) {
    const x = side * half;
    // Side sheet with its window: built as the bands around the opening.
    s.as(FINISH.livery, () => {
      s.block([x, 2.21, (z0 + z1) / 2], [0.07, 0.88, z1 - z0], black, 0.02);
      s.block([x, 3.5, (z0 + z1) / 2], [0.07, 0.24, z1 - z0], black, 0.02);
      s.block([x, 3.02, z1 - 0.2], [0.07, 0.74, 0.4], black, 0.02);
      s.block([x, 3.02, z0 + 0.3], [0.07, 0.74, 0.6], black, 0.02);
      s.block([x, 3.02, z1 - 0.88], [0.07, 0.74, 0.07], black, 0.012);
    });
    if (near) {
      s.as(FINISH.brass, () => {
        for (const y of [2.66, 3.39]) s.block([x + side * 0.03, y, z1 - 0.78], [0.05, 0.05, 0.9], brass(), 0.012);
        for (const z of [z1 - 0.38, z1 - 1.24]) s.block([x + side * 0.03, 3.02, z], [0.05, 0.7, 0.05], brass(), 0.012);
        s.pipe([[x + side * 0.08, 1.5, z0 + 0.05], [x + side * 0.08, 3.1, z0 + 0.05]], 0.022, 6, brass(), { caps: true });
        s.write('407', [x + side * 0.04, 2.22, side > 0 ? z1 - 0.65 : z1 - 1.25], [0, 0, -side], [0, 1, 0], 0.34, brass(), 0.15);
      });
      s.as(FINISH.iron, () => {
        for (const y of [1.82, 2.6]) s.rivets([x + side * 0.036, y, z0 + 0.12], [x + side * 0.036, y, z1 - 0.12], [side, 0, 0], 0.022, 0.16, black);
        for (const y of [0.55, 1.05]) s.block([x + side * 0.02, y, z0 + 0.25], [0.3, 0.05, 0.4], black, 0.012);
        for (const z of [z0 + 0.06, z0 + 0.44]) s.pipe([[x, 1.7, z], [x + side * 0.12, 0.55, z]], 0.018, 5, black);
      });
    }
    // Front sheet beside the boiler, with a round window.
    s.as(FINISH.livery, () => s.block([side * 1.1, 2.6, z1], [0.62, 1.65, 0.07], black, 0.015));
    s.as(FINISH.plain, () => s.turn([side * 1.12, 3.08, z1 + 0.02], [0, 0, 1], [[0.17, 0.02], [0, 0.025]], near ? 18 : 6, [KIND.lit, 1, 0.001]));
    if (near) s.as(FINISH.brass, () => s.hoop([side * 1.12, 3.08, z1 + 0.045], [0, 0, 1], 0.19, 0.028, 6, 20, brass()));
  }
  s.as(FINISH.livery, () => s.block([0, 3.62, z1], [1.6, 0.4, 0.07], black, 0.015));
  // The roof, a low arch that overhangs, with a lifted vent.
  s.as(FINISH.iron, () => {
    const roof = (u, v) => {
      const x = mix(half + 0.14, -half - 0.14, u);
      return [x, 3.66 + 0.34 * (1 - (x / (half + 0.14)) ** 2), mix(z0 - 0.3, z1 + 0.22, v)];
    };
    const U = span(near ? 14 : 4),
      V = span(near ? 6 : 1);
    s.grid(U, V, roof, () => black);
    if (near) {
      s.grid(U, V, (u, v) => add(roof(u, v), [0, -0.05, 0]), () => [KIND.metal, 0.3, 0.5], { flip: true });
      for (const v of [0, 1]) s.pipe(U.map((u) => add(roof(u, v), [0, -0.025, 0])), 0.035, 6, black, { caps: true });
      s.block([0, 4.05, (z0 + z1) / 2 - 0.2], [0.9, 0.1, 0.8], black, 0.025);
    }
  });
  // Inside: the back of the boiler and the fire door standing a little open.
  s.as(FINISH.iron, () => s.turn([0, BOILER, -2.2], [0, 0, -1], [[0.9, 0], [0.86, 0.06], [0.5, 0.1], [0, 0.12]], near ? 24 : 8, black));
  s.as(FINISH.plain, () => s.turn([0, 2.15, -2.34], [0, 0, -1], [[0.27, 0], [0, 0.01]], near ? 16 : 6, [KIND.lit, 1.3, 0.001]));
  if (near) {
    s.as(FINISH.iron, () => {
      s.hoop([0, 2.15, -2.36], [0, 0, 1], 0.3, 0.05, 6, 20, black);
      s.block([0.34, 2.15, -2.45], [0.06, 0.55, 0.3], black, 0.02);
      for (const [x, y] of [[-0.5, 2.9], [0.48, 2.95], [0, 3.15]]) {
        s.turn([x, y, -2.33], [0, 0, -1], [[0.1, 0], [0.11, 0.05], [0, 0.06]], 12, brass());
        s.pipe([[x, y - 0.08, -2.36], [x * 1.5, 2.2, -2.4], [x * 1.3, 1.8, -2.6]], 0.02, 4, black);
      }
      for (const x of [-0.95, 0.95]) s.block([x, 2.0, -3.2], [0.36, 0.45, 0.4], black, 0.05);
    });
  }
  s.lamp([0, 2.3, -2.8], 0.8, 'fire');
}

function trainTender(s, L) {
  const near = s.near,
    black = s.tone(KIND.metal, 0.95),
    frame = s.tone(KIND.metal, 0.55),
    brass = () => s.tone(KIND.metal, 1.15);
  s.as(FINISH.iron, () => {
    s.block([0, 1.12, 0], [2.6, 0.28, 5.3], frame, 0.04);
    for (const z of [-2.66, 2.66]) s.block([0, 1.12, z], [2.75, 0.34, 0.14], frame, 0.03);
  });
  s.as(FINISH.livery, () => {
    s.block([0, 2.02, -0.1], [2.75, 1.5, 4.8], black, 0.09, { skip: 'y+' });
    // The flared top of the bunker.
    for (const side of [-1, 1]) s.sweep([[side * 1.36, 2.76, -2.45], [side * 1.36, 2.76, 2.25]], [[side * 0.16, 0.34], [side * 0.11, 0.37], [-0.035, 0.02], [0.035, -0.02]].map(([a, b]) => [a, b]), black);
    s.block([0, 2.94, -2.47], [2.9, 0.38, 0.09], black, 0.025);
  });
  if (near) {
    s.as(FINISH.brass, () => {
      for (const side of [-1, 1]) {
        const x = side * 1.39;
        for (const y of [1.55, 2.5]) s.block([x, y, -0.1], [0.025, 0.045, 3.9], brass(), 0.008);
        for (const z of [-2.05, 1.85]) s.block([x, 2.025, z], [0.025, 0.995, 0.045], brass(), 0.008);
        s.pipe([[side * 1.53, 3.13, -2.45], [side * 1.53, 3.13, 2.25]], 0.03, 6, brass(), { caps: true });
      }
    });
    s.as(FINISH.iron, () => {
      for (const side of [-1, 1])
        for (const y of [1.36, 2.72]) s.rivets([side * 1.385, y, -2.35], [side * 1.385, y, 2.15], [side, 0, 0], 0.022, 0.17, black);
      // Ladder, filler hatch and hose at the back.
      for (const x of [0.55, 0.95]) s.pipe([[x, 0.75, -2.66], [x, 1.4, -2.62], [x, 3.2, -2.58], [x, 3.35, -2.35]], 0.025, 6, black, { caps: true });
      for (let y = 0.95; y < 3.1; y += 0.32) s.pipe([[0.55, y, -2.6], [0.95, y, -2.6]], 0.018, 5, black);
      s.rivets([-1.25, 2.6, -2.51], [0.3, 2.6, -2.51], [0, 0, -1], 0.022, 0.16, black);
      for (const x of [-0.95, 0.95]) s.turn([x, 1.15, -2.73], [0, 0, -1], [[0.13, 0], [0.08, 0.06], [0.075, 0.28], [0.2, 0.32], [0, 0.38]], 16, black);
    });
  }
  // Coal, heaped unevenly, with the shovel plate in front.
  s.as(FINISH.coal, () => {
    const heap = near ? 260 : 18,
      size = near ? 0.17 : 0.55;
    for (let k = 0; k < heap; k++) {
      const x = s.r.in(-1.15, 1.15),
        z = s.r.in(-2.15, 1.75),
        high = 2.72 + 0.62 * (1 - (x / 1.3) ** 2) * (0.55 + 0.45 * Math.sin(z * 1.4 + 1)) * (1 - ((z + 0.2) / 2.5) ** 2);
      s.blob([x, high + s.r.in(-0.12, 0.07), z], size * s.r.in(0.6, 1.25), s.tone(KIND.stone, 0.3 + s.r() * 0.5), 0.75);
    }
    s.block([0, 2.7, -0.2], [2.6, 0.08, 4.4], s.tone(KIND.stone, 0.15), 0);
  });
  // A lantern hung at the back corner.
  s.as(FINISH.brass, () => {
    s.turn([-1.2, 2.96, -2.6], [0, 1, 0], [[0, 0], [0.09, 0.01], [0.09, 0.05], [0.06, 0.07]], near ? 10 : 4, brass());
    s.turn([-1.2, 3.17, -2.6], [0, 1, 0], [[0.07, 0], [0.1, 0.03], [0.04, 0.09], [0, 0.13]], near ? 10 : 4, brass());
  });
  s.as(FINISH.tail, () => s.turn([-1.2, 3.03, -2.6], [0, 1, 0], [[0.065, 0], [0.072, 0.07], [0.06, 0.14]], near ? 10 : 4, [KIND.lamp, 0.6, 0.3]));
  s.lamp([-1.2, 3.1, -2.75], 0.25, 'tail');
}

/** One lit or dark window in the side of a carriage: a frame, the pane, and what one sees of the people's things. */
function trainWindow(s, L, side, z, lit, kind) {
  const x = side * 1.42,
    y = 2.62,
    w = 0.78,
    h = 0.92,
    near = s.near,
    brass = () => s.tone(KIND.metal, 1.1);
  const face = (dx, dy, dz, ww, hh, tone) => {
    const c = [x + side * dx, y + dy, z + dz],
      q = [
        [c[0], c[1] - hh / 2, c[2] + (side * ww) / 2],
        [c[0], c[1] - hh / 2, c[2] - (side * ww) / 2],
        [c[0], c[1] + hh / 2, c[2] - (side * ww) / 2],
        [c[0], c[1] + hh / 2, c[2] + (side * ww) / 2],
      ];
    s.quad(q, tone, [0, 1, 2, 3].map(() => [side, 0, 0]));
  };
  const luck = lit ? 0.001 + s.r() * 0.007 : s.r();
  if (!near) {
    s.as(FINISH.plain, () => face(0.012, 0, 0, w, h, lit ? [KIND.lit, 1, luck] : [KIND.glass, 0.8, luck]));
    return;
  }
  s.as(FINISH.plain, () => face(0.008, 0, 0, w, h, lit ? [KIND.lit, 1, luck] : [KIND.glass, 0.9, luck]));
  s.as(FINISH.brass, () => {
    for (const dy of [-h / 2 - 0.025, h / 2 + 0.025]) s.block([x + side * 0.03, y + dy, z], [0.05, 0.05, w + 0.1], brass(), 0.014);
    for (const dz of [-w / 2 - 0.025, w / 2 + 0.025]) s.block([x + side * 0.03, y, z + dz], [0.05, h, 0.05], brass(), 0.014);
    s.block([x + side * 0.028, y + 0.17, z], [0.03, 0.028, w], brass(), 0.008);
  });
  s.as(FINISH.cream, () => s.block([x + side * 0.04, y - h / 2 - 0.085, z], [0.09, 0.055, w + 0.18], s.tone(KIND.stone, 0.9), 0.015));
  if (!lit) {
    if (kind === 'broken') {
      // A pane gone and boarded across.
      s.as(FINISH.wood, () => {
        for (const [dy, a] of [[-0.18, 0.12], [0.14, -0.07], [0.3, 0.04]])
          s.within(PLACE.join(PLACE.at(x + side * 0.05, y + dy, z), rotX(a)), () => s.block([0, 0, 0], [0.025, 0.17, w + 0.06], s.tone(KIND.stone, 0.8), 0.006));
      });
    }
    return;
  }
  // One curtain drawn well across, the other barely: nobody in a sleeping carriage hangs them alike.
  if (kind !== 'blind')
    s.as(FINISH.leather, () => {
      const wide = s.r.side();
      for (const d of [-1, 1]) {
        const drawn = d === wide ? s.r.in(0.24, 0.42) : s.r.in(0.05, 0.11),
          hang = along([[0, 0.75], [0.3, 0.55], [1, 1]]);
        const p = (t, inner) => [x + side * (0.015 + 0.012 * Math.sin((inner * 3 + t) * 9)), y - h / 2 + t * h, z + d * (w / 2 - inner * drawn * hang(t))];
        for (let k = 0; k < 6; k++) {
          const q = [p(k / 6, 1), p(k / 6, 0), p((k + 1) / 6, 0), p((k + 1) / 6, 1)];
          s.quad(d * side > 0 ? q : [...q].reverse(), [KIND.stone, 0.95, 0.3]);
        }
      }
    });
  s.as(FINISH.leather, () => face(0.02, h / 2 - (kind === 'blind' ? 0.25 : 0.06), 0, w, kind === 'blind' ? 0.5 : 0.12, [KIND.stone, 1.1, 0.4]));
  if (kind === 'plant') {
    s.as(FINISH.soot, () => {
      s.block([x + side * 0.022, y - 0.36, z + 0.1], [0.02, 0.2, 0.17], [KIND.stone, 0.2, 0.5], 0.004);
      for (let k = 0; k < 9; k++) s.leaf([x + side * 0.03, y - 0.27, z + 0.1], [0, s.r.in(0.4, 1), s.r.in(-0.8, 0.8)], [side, 0, 0], s.r.in(0.12, 0.3), 0.08, [KIND.stone, 0.2, 0.5]);
    });
  }
  if (kind === 'lamp') {
    s.as(FINISH.soot, () => {
      s.rod([x + side * 0.03, y - 0.46, z - 0.12], [x + side * 0.03, y - 0.18, z - 0.12], 0.012, 5, [KIND.stone, 0.2, 0.5]);
      s.turn([x + side * 0.03, y - 0.2, z - 0.12], [0, 1, 0], [[0.12, 0], [0.06, 0.13], [0, 0.14]], 8, [KIND.stone, 0.3, 0.5]);
    });
  }
}

/** A sleeping carriage. last: it ends in an open platform with a rail. */
function trainCarriage(s, L, k, last) {
  const near = s.near,
    wall = s.tone(KIND.metal, 0.95),
    frame = s.tone(KIND.metal, 0.55),
    brass = () => s.tone(KIND.metal, 1.15);
  const back = last ? -5.0 : -6.2,
    front = 6.2,
    mid = (back + front) / 2,
    long = front - back;
  s.as(FINISH.iron, () => {
    s.block([0, 1.28, 0], [2.7, 0.2, 12.6], frame, 0.03);
    // Truss rods: the old way of keeping a long wooden floor from sagging.
    for (const x of [-1.05, 1.05]) {
      s.pipe([[x, 1.18, -4.6], [x, 0.58, -1.7], [x, 0.58, 1.7], [x, 1.18, 4.6]], 0.03, near ? 6 : 3, frame);
      for (const z of [-1.7, 1.7]) s.rod([x * 0.95, 1.2, z], [x, 0.58, z], 0.04, near ? 7 : 3, frame);
    }
    if (near) {
      s.rod([-0.55, 0.85, -0.9], [-0.55, 0.85, 1.3], 0.24, 16, frame, { bevel: 0.4 });
      for (const z of [-0.5, 0.9]) s.hoop([-0.55, 0.85, z], [0, 0, 1], 0.245, 0.018, 4, 18, brass());
      s.block([0.6, 0.86, 0.2], [0.62, 0.48, 1.5], frame, 0.05);
      for (const z of [-0.3, 0.2, 0.7]) s.block([0.93, 0.86, z], [0.03, 0.38, 0.4], frame, 0.012);
      s.pipe([[0.3, 1.1, -5.9], [0.3, 1.0, -2], [0.32, 0.72, 0.2], [0.3, 1.0, 2.4], [0.3, 1.1, 5.9]], 0.04, 6, frame);
    }
  });
  // The shell: walls in the livery, a cream band where the windows are.
  s.as(FINISH.livery, () => {
    for (const side of [-1, 1]) {
      s.block([side * 1.39, 1.73, mid], [0.06, 0.72, long], wall, 0.02);
      s.block([side * 1.39, 3.31, mid], [0.06, 0.44, long], wall, 0.02);
    }
    for (const z of [back, front]) s.block([0, 2.45, z], [2.72, 2.16, 0.08], wall, 0.03);
  });
  s.as(FINISH.cream, () => {
    for (const side of [-1, 1]) s.block([side * 1.385, 2.6, mid], [0.05, 1.0, long - 0.04], s.tone(KIND.metal, 0.9), 0.012);
  });
  const n = 9,
    first = back + (last ? 1.05 : 1.45),
    gap = (front - 1.45 - first) / (n - 1);
  for (const side of [-1, 1])
    for (let w = 0; w < n; w++) {
      const lit = s.r() < 0.78 - 0.3 * L.age + 0.1 * L.darkness;
      const kind = lit ? (s.r.yes(0.14) ? 'plant' : s.r.yes(0.13) ? 'lamp' : s.r.yes(0.18 * (1.2 - L.order)) ? 'blind' : 'curtain') : s.r.yes(L.age * 0.45) ? 'broken' : 'dark';
      trainWindow(s, L, side, first + w * gap, lit, kind);
    }
  if (near)
    for (const side of [-1, 1]) {
      // Pilasters between the windows, panels below, a gilt line, and the doors at the ends.
      s.as(FINISH.livery, () => {
        for (let w = 0; w <= n; w++) {
          const z = first + (w - 0.5) * gap;
          if (z < back + 0.1 || z > front - 0.1) continue;
          s.block([side * 1.425, 2.6, z], [0.03, 1.12, Math.min(0.24, gap - 0.88)], wall, 0.01);
          s.block([side * 1.425, 1.74, z], [0.03, 0.54, 0.07], wall, 0.01);
        }
        for (const y of [1.45, 2.04, 3.14]) s.block([side * 1.43, y, mid], [0.045, 0.06, long - 0.1], wall, 0.015);
      });
      s.as(FINISH.brass, () => {
        for (const y of [1.53, 1.96]) s.block([side * 1.424, y, mid], [0.012, 0.022, long - 0.2], brass(), 0);
        s.write(String(21 + k * 6), [side * 1.432, 1.75, side > 0 ? 0.2 : -0.2], [0, 0, -side], [0, 1, 0], 0.26, brass(), 0.14);
        for (const z of [back + 0.16, back + 0.6, front - 0.16, front - 0.6]) s.pipe([[side * 1.44, 1.45, z], [side * 1.48, 1.5, z], [side * 1.48, 2.9, z], [side * 1.44, 2.95, z]], 0.018, 5, brass());
      });
      s.as(FINISH.iron, () => {
        for (const z of [back + 0.38, front - 0.38]) {
          for (const [y, x] of [[1.0, 1.42], [0.68, 1.5]]) s.block([side * x, y, z], [0.3, 0.05, 0.6], frame, 0.012);
          for (const d of [-0.3, 0.3]) s.pipe([[side * 1.3, 1.25, z + d], [side * 1.62, 0.65, z + d]], 0.018, 5, frame);
        }
        s.rivets([side * 1.425, 3.47, back + 0.2], [side * 1.425, 3.47, front - 0.2], [side, 0, 0], 0.018, 0.24, wall);
        s.rivets([side * 1.425, 1.4, back + 0.2], [side * 1.425, 1.4, front - 0.2], [side, 0, 0], 0.018, 0.24, wall);
      });
    }
  // The roof: two low curves and the raised clerestory with its little panes.
  s.as(FINISH.iron, () => {
    const eave = (side) => (u, v) => {
      const a = u * 1.35;
      return [side * (1.5 - 0.62 * (1 - Math.cos(a)) / (1 - Math.cos(1.35))), 3.52 + 0.3 * Math.sin(a) / Math.sin(1.35), mix(back - 0.25, front + 0.25, v)];
    };
    const top = (u, v) => {
      const x = mix(0.92, -0.92, u);
      return [x, 4.08 + 0.22 * (1 - (x / 0.92) ** 2), mix(back + 0.2, front - 0.2, v)];
    };
    const U = span(near ? 6 : 2),
      V = span(near ? 14 : 1);
    s.grid(U, V, eave(1), () => wall);
    s.grid(U, V, eave(-1), () => wall, { flip: true });
    s.grid(span(near ? 10 : 3), V, top, () => wall);
    for (const side of [-1, 1]) s.block([side * 0.86, 3.96, mid], [0.06, 0.28, long - 0.45], wall, 0.015);
    for (const z of [back + 0.22, front - 0.22]) s.block([0, 3.97, z], [1.75, 0.3, 0.06], wall, 0.015);
    if (!near) return;
    for (const side of [-1, 1]) {
      s.pipe([[side * 1.5, 3.52, back - 0.25], [side * 1.5, 3.52, front + 0.25]], 0.03, 6, wall, { caps: true });
      s.pipe([[side * 0.93, 4.09, back + 0.2], [side * 0.93, 4.09, front - 0.2]], 0.035, 6, wall, { caps: true });
    }
    // Ribs across the roof, ventilators, and a stove pipe.
    for (let z = back + 0.9; z < front - 0.6; z += 1.55) s.pipe(span(10).map((u) => add(top(u, 0), [0, 0.008, z - back - 0.2])), 0.022, 5, wall);
    for (let z = back + 1.6; z < front - 1; z += 2.4 - L.density) {
      s.turn([s.r.in(-0.25, 0.25), 4.27, z], [0, 1, 0], [[0.1, 0], [0.07, 0.1], [0.18, 0.14], [0.14, 0.22], [0, 0.24]], 10, frame);
    }
    s.pipe([[0.55, 4.15, front - 1.6], [0.55, 4.52, front - 1.6], [0.55, 4.6, front - 1.75]], 0.075, 9, frame, { caps: true });
  });
  if (near)
    s.as(FINISH.plain, () => {
      for (const side of [-1, 1])
        for (let z = back + 0.7; z < front - 0.6; z += 0.62) {
          const x = side * 0.892,
            q = [[x, 3.89, z + side * 0.2], [x, 3.89, z - side * 0.2], [x, 4.03, z - side * 0.2], [x, 4.03, z + side * 0.2]];
          s.quad(q, [KIND.lit, 0.85, s.r.yes(0.8) ? 0.0021 : 0.01]);
        }
    });
  // What grows on a train that has stood in the open: cushions of moss along the roof.
  const green = near ? Math.round(70 * clamp(L.growth * 1.5 - 0.35)) : 0;
  s.as(FINISH.moss, () => {
    for (let i = 0; i < green; i++) {
      const x = s.r.side() * s.r.in(0.75, 1.3),
        z = s.r.in(back, front);
      s.blob([x, x * x < 0.85 ? 4.12 : 3.82 - 0.4 * (Math.abs(x) - 1), z], s.r.in(0.05, 0.17), s.tone(KIND.growth, s.r.in(0.6, 1.1)), 0.4);
    }
  });
  // Ends: the bellows that join the carriages, and a lamp over the door.
  for (const [z, d] of [[front, 1], [back, -1]]) {
    if (last && d < 0) continue;
    s.as(FINISH.soot, () => {
      for (let q = 0; q < (near ? 4 : 1); q++) s.block([0, 2.35, z + d * (0.1 + q * 0.11)], [1.15 - (q % 2) * 0.12, 2.0 - (q % 2) * 0.12, 0.07], s.tone(KIND.stone, 0.25), 0.025);
    });
  }
  if (last) trainPlatform(s, L, back);
  for (const z of [first + gap, mid, front - 2.2]) s.lamp([0, 2.6, z], 0.55, 'window');
}

/** The open platform at the tail of the train: a rail, two red lamps and a ribbon someone tied there. */
function trainPlatform(s, L, end) {
  const near = s.near,
    frame = s.tone(KIND.metal, 0.6),
    brass = () => s.tone(KIND.metal, 1.2),
    z = end - 1.25;
  s.as(FINISH.iron, () => s.block([0, 1.34, end - 0.65], [2.6, 0.08, 1.3], frame, 0.02));
  s.as(FINISH.brass, () => {
    const rail = [[-1.28, 2.42, end - 0.05], [-1.24, 2.42, z + 0.2], [-0.85, 2.42, z], [0.85, 2.42, z], [1.24, 2.42, z + 0.2], [1.28, 2.42, end - 0.05]];
    s.pipe(rail, 0.035, near ? 8 : 3, brass());
    s.pipe(rail.map((p) => [p[0], 1.55, p[2]]), 0.022, near ? 6 : 3, brass());
    for (let k = -6; k <= 6; k += near ? 1 : 6) s.pipe([[k * 0.14, 1.36, z], [k * 0.14, 2.42, z]], 0.018, near ? 6 : 3, brass());
    for (const x of [-1.26, 1.26]) for (const dz of [0.25, 0.75]) s.pipe([[x, 1.36, z + dz], [x, 2.42, z + dz]], 0.018, near ? 6 : 3, brass());
    if (near) for (let k = -6; k < 6; k++) s.hoop([k * 0.14 + 0.07, 1.98, z], [0, 0, 1], 0.062, 0.01, 4, 10, brass());
  });
  s.as(FINISH.iron, () => {
    const awning = (u, v) => {
      const x = mix(1.45, -1.45, u);
      return [x, 3.56 + 0.26 * (1 - (x / 1.45) ** 2) - 0.05 * (1 - v), mix(z - 0.1, end - 0.2, v)];
    };
    s.grid(span(near ? 8 : 2), [0, 1], awning, () => frame);
    if (near) s.pipe(span(12).map((u) => awning(u, 0)), 0.04, 6, frame, { caps: true });
  });
  s.as(FINISH.wood, () => s.block([0, 2.35, end - 0.06], [0.8, 1.9, 0.06], s.tone(KIND.stone, 0.8), 0.015));
  s.as(FINISH.plain, () => s.quad([[0.25, 2.55, end - 0.1], [-0.25, 2.55, end - 0.1], [-0.25, 3.05, end - 0.1], [0.25, 3.05, end - 0.1]], [KIND.lit, 1, 0.003]));
  for (const x of [-1.05, 1.05]) {
    s.as(FINISH.iron, () => s.turn([x, 2.72, end - 0.12], [0, 0, -1], [[0.13, 0], [0.14, 0.18], [0.11, 0.2]], near ? 14 : 5, frame));
    s.as(FINISH.tail, () => s.turn([x, 2.72, end - 0.3], [0, 0, -1], [[0.11, 0], [0.07, 0.06], [0, 0.08]], near ? 14 : 5, [KIND.lamp, 0.7, 0.3]));
    s.lamp([x, 2.72, end - 0.5], 0.3, 'tail');
  }
  if (!near) return;
  const tie = [0.7, 2.42, z],
    parent = s.id('car' + s.lastCar);
  const bone = s.newBone('ribbon', parent, s.world(tie), { ribbon: true });
  s.on(bone, () =>
    s.as(FINISH.cloth, () => {
      const p = (t, e) => add(tie, [0.1 * Math.sin(t * 7) * t + 0.15 * t, -0.55 * t * t + (e ? -0.13 * (1 - t * 0.6) : 0), -t * 1.5]);
      for (let k = 0; k < 16; k++) s.quad([p(k / 16, 0), p(k / 16, 1), p((k + 1) / 16, 1), p((k + 1) / 16, 0)], [KIND.stone, 1.2, 0.5]);
      s.blob(tie, 0.06, [KIND.stone, 1, 0.5], 1);
    }),
  );
}

/** The night train. cars: how many carriages behind the tender. Its true length is in the result. */
export function train(r, laws, { cars = 2, detail = 1 } = {}) {
  const L = lawsOf(laws),
    s = new Rig(r, L, detail);
  cars = Math.max(1, Math.round(cars));
  const engine = 12.3,
    tender = 6.1,
    total = engine + tender + cars * CAR_LONG,
    nose = total / 2;
  const colour = heroPaint(r, L).map((v) => v * 0.6);
  s.lastCar = cars;
  const vehicle = (name, z, half, make) => {
    const bone = s.newBone(name, 'root', [0, 0, z], { vehicle: true, z, half });
    s.on(bone, () => s.within(PLACE.at(0, 0, z), () => make(bone)));
  };
  vehicle('loco', nose - 6.3, 3.6, () => trainEngine(s, L));
  vehicle('tender', nose - engine - 2.9, 1.7, () => {
    trainBogie(s, 'tbf', 'tender', 1.6);
    trainBogie(s, 'tbr', 'tender', -1.6);
    trainTender(s, L);
  });
  for (let k = 1; k <= cars; k++) {
    vehicle('car' + k, nose - engine - tender - (k - 0.5) * CAR_LONG, 4.6, () => {
      trainBogie(s, 'c' + k + 'f', 'car' + k, 4.4);
      trainBogie(s, 'c' + k + 'r', 'car' + k, -4.4);
      trainCarriage(s, L, k, k === cars);
    });
    // The coupling to what is in front.
    const z = nose - engine - tender - (k - 1) * CAR_LONG;
    s.as(FINISH.iron, () => s.on('car' + k, () => s.rod([0, 1.1, z + 0.45], [0, 1.1, z - 0.75], 0.09, detail ? 7 : 3, s.tone(KIND.metal, 0.5))));
  }
  const chimney = [0, 4.55, nose - 6.3 + 4.05];
  return deliver(s, 'train', { length: total, colours: { livery: colour, chrome: [0.17, 0.165, 0.16] }, smoke: { from: chimney, bone: s.id('loco') }, beam: { from: s.lamps.find((l) => l.kind === 'beam').p, dir: unit([0, -0.05, 1]), bone: s.id('loco') } });
}

/** The line it runs on: rails, sleepers that are no two alike, and broken stone between them. Centred, along z. */
export function track(r, laws, { length = 40, detail = 1 } = {}) {
  const L = lawsOf(laws),
    s = new Rig(r, L, detail),
    near = s.near;
  s.as(FINISH.iron, () => {
    for (const x of [-GAUGE, GAUGE]) {
      s.block([x, -0.03, 0], [0.085, 0.06, length], s.tone(KIND.metal, 1.05), 0.012);
      if (!near) continue;
      s.block([x, -0.095, 0], [0.04, 0.07, length], s.tone(KIND.metal, 0.6), 0);
      s.block([x, -0.145, 0], [0.16, 0.03, length], s.tone(KIND.metal, 0.6), 0.006);
    }
  });
  for (let z = -length / 2 + 0.3; z < length / 2; z += near ? 0.62 : 1.24) {
    const yaw = s.r.in(-0.05, 0.05) * (1.4 - L.order);
    s.within(PLACE.turn(yaw, s.r.in(-0.05, 0.05), -0.23, z), () => {
      s.as(FINISH.wood, () => s.block([0, 0, 0], [2.6, 0.14, s.r.in(0.24, 0.3)], s.tone(KIND.stone, s.r.in(0.45, 0.8)), near ? 0.025 : 0, { skip: 'y-' }));
      if (near)
        s.as(FINISH.iron, () => {
          for (const x of [-GAUGE, GAUGE]) for (const d of [-0.11, 0.11]) s.bolt([x + d, 0.075, 0], [0, 1, 0], 0.028, s.tone(KIND.metal, 0.8));
        });
    });
  }
  const stones = Math.round(length * (near ? 22 : 1.5));
  s.as(FINISH.plain, () => {
    for (let k = 0; k < stones; k++) {
      const x = s.r.in(-1.9, 1.9),
        out = Math.max(0, Math.abs(x) - 1.3);
      const size = (near ? s.r.in(0.05, 0.11) : 0.4) * (1 - out * 0.3);
      s.blob([x, -0.31 - out * 0.3 + s.r.in(-0.03, 0.04), s.r.in(-length / 2, length / 2)], size, s.tone(KIND.stone, s.r.in(0.05, 0.4)), 0.6);
    }
  });
  return deliver(s, 'track', { length });
}

// ============================================================================================== the walking machine
// A tender of some field that is gone, still on its rounds. A hunched body of riveted plates, legs that bend backwards, two arms that
// do not match, and a head that is mostly one eye: the other was lost and the hole plated over. Moss and a young tree ride on it.
// Built facing +z, +x its left, feet on y = 0.

const LEG = { hip: [0.92, 3.75, -0.15], knee: [1.02, 2.35, -1.3], ankle: [1.08, 0.55, -0.1] };
const EYE = [0.02, 5.62, 2.3];
const powed = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

/** A point of a rounded form: theta round the upright axis from the front, phi from the bottom to the top. */
function ovoid([a, b, c], round, theta, phi) {
  const ring = powed(Math.cos(phi), round);
  return [a * ring * powed(Math.sin(theta), round), b * powed(Math.sin(phi), round), c * ring * powed(Math.cos(theta), round)];
}

/**
 * One plate of armour: a piece of a rounded form, with a rolled edge and a row of rivets. Plates laid side by side, with the dark of the
 * frame in the gaps between them, are what make a body read as built by hand.
 */
function plate(s, size, round, [t0, t1], [p0, p1], finish, { rivet = 0.032, gap = 0.36, lift = 0 } = {}) {
  const tone = s.tone(KIND.metal, 1),
    big = size.map((v) => v + lift),
    at = (u, v) => ovoid(big, round, mix(t0, t1, u), mix(p0, p1, v));
  const wide = (t1 - t0) * Math.max(size[0], size[2]),
    high = (p1 - p0) * size[1];
  const nu = s.near ? Math.max(3, Math.round(wide / 0.16)) : Math.max(1, Math.round(wide / 1.2)),
    nv = s.near ? Math.max(3, Math.round(high / 0.16)) : Math.max(1, Math.round(high / 1.0));
  s.as(finish, () => {
    s.grid(span(nu), span(nv), at, () => tone);
    if (!s.near) return;
    const rim = [
      ...span(nu).map((u) => at(u, 0)),
      ...span(nv).slice(1).map((v) => at(1, v)),
      ...span(nu).slice(1).map((u) => at(1 - u, 1)),
      ...span(nv).slice(1).map((v) => at(0, 1 - v)),
    ];
    s.pipe(rim, 0.028, 5, [tone[0], 1.24, tone[2]]);
  });
  if (!s.near) return;
  s.as(finish, () => {
    const put = (u, v) => {
      const n = unit(cross(sub(at(u + 0.004, v), at(u - 0.004, v)), sub(at(u, v + 0.004), at(u, v - 0.004))));
      if (len(n) > 0.5) s.rivet(at(u, v), n, rivet, tone);
    };
    const du = Math.min(0.3, 0.11 / Math.max(0.2, wide)),
      dv = Math.min(0.3, 0.11 / Math.max(0.2, high)),
      across = Math.max(1, Math.round(wide / gap)),
      up = Math.max(1, Math.round(high / gap));
    for (let k = 0; k <= across; k++) for (const v of [dv, 1 - dv]) put(mix(du, 1 - du, k / across), v);
    for (let k = 1; k < up; k++) for (const u of [du, 1 - du]) put(u, mix(dv, 1 - dv, k / up));
  });
}

/** A round joint seen from the side: a drum with a toothed rim, a ring of bolts and a cap. */
function joint(s, at, side, r, wide, teeth = 0) {
  const iron = s.tone(KIND.metal, 0.8),
    steel = s.tone(KIND.metal, 1.12),
    N = s.near ? 28 : 8;
  s.as(FINISH.iron, () =>
    s.turn([at[0] - (side * wide) / 2, at[1], at[2]], [side, 0, 0], [[0, 0], [r * 0.9, 0.01], [r, wide * 0.14], [r, wide * 0.86], [r * 0.9, wide], [r * 0.55, wide * 1.04], [0, wide * 1.04]], N, iron),
  );
  if (!s.near) return;
  const face = at[0] + side * (wide / 2 + wide * 0.04);
  s.as(FINISH.brass, () => s.turn([face, at[1], at[2]], [side, 0, 0], [[r * 0.36, 0], [r * 0.32, 0.06], [r * 0.16, 0.09], [r * 0.12, 0.15], [0, 0.16]], 18, steel));
  s.as(FINISH.iron, () => {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      s.bolt([face, at[1] + Math.cos(a) * r * 0.66, at[2] + Math.sin(a) * r * 0.66], [side, 0, 0], r * 0.085, steel);
    }
  });
  s.as(FINISH.rust, () => {
    for (let k = 0; k < teeth; k++)
      s.within(PLACE.join(PLACE.at(...at), rotX((k / teeth) * TAU)), () => s.block([0, r + 0.035, 0], [wide * 0.55, 0.09, (r * 2.9) / teeth], steel, 0.018, { skip: 'y-' }));
  });
}

/** A limb bone: two flat girders side by side with braces between, hoses behind, and a curved guard over the front. */
function girder(s, a, b, wide, deep, finish, { cover = true, coverWide = 1 } = {}) {
  const iron = s.tone(KIND.metal, 0.75),
    dir = unit(sub(b, a)),
    long = len(sub(b, a)),
    ahead = unit(cross([1, 0, 0], dir)),
    front = ahead[2] < 0 ? mul(ahead, -1) : ahead;
  const at = (t, x = 0, f = 0) => add(lerp(a, b, t), add([x, 0, 0], mul(front, f)));
  s.as(FINISH.iron, () => {
    for (const x of [-wide / 2, wide / 2])
      s.sweep([at(0, x), at(0.3, x * 1.06), at(0.7, x * 1.06), at(1, x)], [[0.045, -deep / 2], [0.045, deep / 2], [-0.045, deep / 2], [-0.045, -deep / 2]], iron, { up: front });
    for (const t of [0.2, 0.5, 0.8]) s.rod(at(t, -wide / 2), at(t, wide / 2), 0.06, s.near ? 8 : 3, iron, { caps: false });
    if (!s.near) return;
    s.pipe([at(0.2, -wide / 2), at(0.5, wide / 2), at(0.8, -wide / 2)], 0.035, 6, iron);
    for (const x of [-wide / 2, wide / 2]) s.rivets(at(0.12, x * 1.22, deep * 0.3), at(0.88, x * 1.22, deep * 0.3), [Math.sign(x), 0, 0], 0.028, 0.22, iron);
    for (const x of [-wide * 0.2, wide * 0.16])
      s.pipe([at(0.05, x, -deep * 0.4), at(0.3, x * 1.5, -deep * 0.95), at(0.7, x, -deep * 0.8), at(0.95, x * 0.6, -deep * 0.4)], 0.05, 7, s.tone(KIND.stone, 0.3));
  });
  if (!cover) return;
  const guard = (u, v) => {
    const q = mix(1.25, -1.25, u),
      swell = 0.82 + 0.3 * Math.sin(v * Math.PI);
    return at(mix(0.16, 0.84, v), Math.sin(q) * (wide / 2 + 0.11) * swell * coverWide, Math.cos(q) * (deep / 2 + 0.2) * swell);
  };
  const tone = s.tone(KIND.metal, 1),
    edge = [tone[0], 1.25, tone[2]];
  s.as(finish, () => {
    const flip = dot(cross(sub(guard(0.6, 0.5), guard(0.4, 0.5)), sub(guard(0.5, 0.6), guard(0.5, 0.4))), front) < 0;
    s.grid(span(s.near ? 10 : 3), span(s.near ? Math.ceil(long * 3) : 1), guard, () => tone, { flip });
    if (!s.near) return;
    for (const u of [0, 1]) s.pipe(span(12).map((v) => guard(u, v)), 0.03, 5, edge, { caps: true });
    for (const v of [0, 1]) s.pipe(span(12).map((u) => guard(u, v)), 0.03, 5, edge, { caps: true });
    for (const v of [0.07, 0.93]) for (let k = 1; k < 8; k++) s.rivet(guard(k / 8, v), unit(sub(guard(k / 8, v), at(mix(0.16, 0.84, v)))), 0.032, tone);
  });
}

/** A cushion of moss with tufts of grass: they gather where water would lie. */
function moss(s, at, r, hang = 0) {
  if (r <= 0.02) return;
  s.as(FINISH.moss, () => {
    const n = s.near ? 18 : 1;
    for (let k = 0; k < n; k++) {
      const q = k ? [s.r.in(-1, 1) * r, s.r.in(-0.12, 0.2) * r, s.r.in(-1, 1) * r] : [0, 0, 0];
      s.blob(add(at, q), r * (k ? s.r.in(0.18, 0.4) : 0.55), s.tone(KIND.growth, s.r.in(0.65, 1.1)), 0.6);
    }
  });
  if (!s.near) return;
  s.as(FINISH.leaf, () => {
    for (let k = 0; k < r * 170; k++) {
      const a = s.r() * TAU,
        d = Math.sqrt(s.r()) * r * 1.2;
      const root = add(at, [Math.cos(a) * d, r * 0.25, Math.sin(a) * d]);
      s.leaf(root, [Math.cos(a) * s.r.in(0.1, 0.8), 1, Math.sin(a) * s.r.in(0.1, 0.8)], [Math.cos(a), 0, Math.sin(a)], s.r.in(0.08, 0.24), 0.03, [KIND.growth, s.r.in(0.8, 1.25), s.r()]);
    }
  });
  if (hang > 0) vine(s, add(at, [0, -r * 0.2, r * 0.6]), hang);
}

/** A trailing stem with leaves. */
function vine(s, top, long) {
  const sway = [s.r.in(-0.25, 0.25), 0, s.r.in(-0.15, 0.3)],
    path = spline([top, add(top, [sway[0] * 0.3, -long * 0.3, sway[2]]), add(top, [sway[0], -long * 0.7, sway[2] * 0.7]), add(top, [sway[0] * 0.8, -long, sway[2]])]);
  s.as(FINISH.moss, () => s.pipe(span(s.near ? 12 : 3).map(path), s.near ? 0.016 : 0.03, 3, s.tone(KIND.growth, 0.7)));
  s.as(FINISH.leaf, () => {
    const n = Math.round(long * (s.near ? 22 : 2));
    for (let k = 0; k < n; k++) {
      const t = s.r(),
        a = s.r() * TAU;
      s.leaf(path(t), [Math.cos(a), s.r.in(-0.9, 0.1), Math.sin(a)], [0, 1, 0], s.r.in(0.08, 0.17) * (s.near ? 1 : 2.4), s.near ? 0.07 : 0.14, [KIND.growth, s.r.in(0.75, 1.25), s.r()]);
    }
  });
}

/** Stems that trail from an arm, a part of their own so that they can swing. */
function vines(s, parent, at, long, phase) {
  const bone = s.newBone('vine' + phase, parent, s.world(at), { vine: phase });
  s.on(bone, () => {
    for (let k = 0; k < (s.near ? 3 : 1); k++) vine(s, add(at, [s.r.in(-0.14, 0.14), 0, s.r.in(-0.14, 0.14)]), long * s.r.in(0.55, 1));
  });
}

/** The young tree on its shoulder. */
function sapling(s, root, L) {
  const bone = s.newBone('sapling', 'torso', s.world(root), { sapling: true });
  const tall = 1.15 + 0.7 * L.growth;
  s.on(bone, () => {
    const stem = spline([root, add(root, [0.06, tall * 0.4, -0.06]), add(root, [-0.05, tall * 0.72, 0.05]), add(root, [0.08, tall, 0.02])]);
    s.as(FINISH.wood, () => s.pipe(span(s.near ? 10 : 3).map(stem), span(s.near ? 10 : 3).map((t) => mix(0.075, 0.018, t)), s.near ? 7 : 3, s.tone(KIND.stone, 0.9), { caps: true }));
    const limbs = s.near ? 9 : 3;
    for (let k = 0; k < limbs; k++) {
      const t = 0.35 + (0.65 * (k + 1)) / limbs,
        a = k * 2.4 + s.r(),
        from = stem(Math.min(1, t)),
        reach = (1.05 - t * 0.6) * 0.75;
      const end = add(from, [Math.cos(a) * reach, reach * 0.55, Math.sin(a) * reach]);
      s.as(FINISH.wood, () => s.pipe([from, add(lerp(from, end, 0.55), [0, 0.06, 0]), end], [0.026, 0.016, 0.007], s.near ? 5 : 3, s.tone(KIND.stone, 0.9)));
      s.as(FINISH.leaf, () => {
        for (let j = 0; j < (s.near ? 42 : 4); j++) {
          const b = s.r() * TAU,
            twig = add(lerp(from, end, s.r.in(0.45, 1.1)), [s.r.in(-0.13, 0.13), s.r.in(-0.08, 0.13), s.r.in(-0.13, 0.13)]);
          s.leaf(twig, [Math.cos(b), s.r.in(-0.5, 0.6), Math.sin(b)], [0, 1, 0], s.near ? s.r.in(0.08, 0.15) : 0.3, s.near ? 0.065 : 0.22, [KIND.growth, s.r.in(0.85, 1.3), s.r()]);
        }
      });
    }
  });
}

function walkerLeg(s, L, side) {
  const S = side > 0 ? 'L' : 'R';
  const flip = (p) => [p[0] * side, p[1], p[2]];
  const hip = flip(LEG.hip),
    knee = flip(LEG.knee),
    ankle = flip(LEG.ankle);
  const thigh = s.newBone('thigh' + S, 'root', s.world(hip), { part: 'thigh' }),
    shin = s.newBone('shin' + S, 'root', s.world(knee), { part: 'shin' }),
    foot = s.newBone('foot' + S, 'root', s.world(ankle), { part: 'foot' });
  s.on(thigh, () => {
    // One guard is missing and the frame shows.
    girder(s, hip, knee, 0.42, 0.34, FINISH.enamel, { cover: !(side < 0 && L.age > 0.3), coverWide: 1.15 });
    joint(s, hip, side, 0.5, 0.52, s.near ? 18 : 0);
  });
  s.on(shin, () => {
    joint(s, knee, side, 0.36, 0.6, s.near ? 14 : 0);
    girder(s, knee, ankle, 0.34, 0.28, FINISH.enamel);
    moss(s, add(knee, [side * 0.05, 0.32, -0.14]), 0.19 * clamp(L.growth + L.age * 0.5), 0.7);
  });
  s.on(foot, () => walkerFoot(s, ankle, side));
  // A strut that lengthens and shortens as the knee works.
  const top = add(lerp(hip, knee, 0.22), [0, 0.12, 0.5]),
    low = add(lerp(knee, ankle, 0.42), [0, 0, 0.3]);
  const barrel = s.newBone('barrel' + S, 'root', s.world(top), { strut: true, from: thigh, to: shin, other: s.world(low) });
  const slide = s.newBone('slide' + S, 'root', s.world(low), { strut: true, from: shin, to: thigh, other: s.world(top) });
  s.on(barrel, () => {
    s.as(FINISH.iron, () => {
      s.rod(top, lerp(top, low, 0.62), 0.11, s.near ? 14 : 5, s.tone(KIND.metal, 0.85), { bevel: 0.3 });
      s.hoop(top, [1, 0, 0], 0.09, 0.05, 6, 12, s.tone(KIND.metal, 1));
      if (s.near) for (const t of [0.12, 0.5]) s.hoop(lerp(top, low, t), unit(sub(low, top)), 0.115, 0.025, 4, 16, s.tone(KIND.metal, 1.2));
    });
  });
  s.on(slide, () => {
    s.as(FINISH.chrome, () => s.rod(low, lerp(low, top, 0.72), 0.055, s.near ? 10 : 4, s.tone(KIND.metal, 1.1)));
    s.as(FINISH.iron, () => s.hoop(low, [1, 0, 0], 0.08, 0.045, 6, 12, s.tone(KIND.metal, 1)));
  });
}

function walkerFoot(s, ankle, side) {
  const [x, , z] = ankle,
    iron = s.tone(KIND.metal, 0.8);
  joint(s, ankle, side, 0.24, 0.62);
  s.as(FINISH.iron, () => {
    s.turn([x, 0.14, z], [0, 1, 0], [[0.45, 0], [0.42, 0.08], [0.26, 0.17], [0.19, 0.36], [0, 0.38]], s.near ? 20 : 6, iron);
    s.block([x, 0.09, z], [0.78, 0.18, 0.86], iron, 0.07);
  });
  // Three broad toes spread ahead and a spur behind, each a plate with a claw.
  for (const [a, long] of [[-0.52, 0.95], [0, 1.12], [0.52, 0.95], [Math.PI, 0.7]]) {
    const d = [Math.sin(a), 0, Math.cos(a)],
      from = [x + d[0] * 0.3, 0.12, z + d[2] * 0.3],
      to = [x + d[0] * long, 0.075, z + d[2] * long],
      tip = [x + d[0] * (long + 0.28), 0.04, z + d[2] * (long + 0.28)];
    s.as(FINISH.enamel, () => s.sweep([from, lerp(from, to, 0.5), to], [[0.17, -0.075], [0.12, 0.07], [-0.12, 0.07], [-0.17, -0.075]], s.tone(KIND.metal, 1), { size: (t) => 1.05 - 0.35 * t }));
    s.as(FINISH.iron, () => {
      s.sweep([to, lerp(to, tip, 0.55), tip], [[0.09, -0.05], [0.05, 0.07], [-0.05, 0.07], [-0.09, -0.05]], iron, { size: (t) => 1 - 0.75 * t });
      if (s.near) {
        s.rod(add(from, [0, 0.1, 0]), add(to, [0, 0.07, 0]), 0.033, 6, iron);
        s.bolt(add(to, [0, 0.05, 0]), [0, 1, 0], 0.05, s.tone(KIND.metal, 1.1));
      }
    });
  }
  moss(s, [x, 0.33, z - 0.1], 0.13);
}

function walkerBody(s, L) {
  const near = s.near;
  const stout = 1 + 0.2 * (L.gravity - 0.5),
    round = 0.86 - 0.42 * (L.hardness - 0.5),
    size = [1.52 * stout, 1.3 * stout, 1.28];
  const seat = PLACE.join(PLACE.at(0, 5.28, -0.12), rotX(0.34)),
    half = Math.PI / 2;
  const on = (theta, phi, lift = 0) => apply(seat, ovoid(size.map((v) => v + lift), round, theta, phi));
  s.within(seat, () => {
    // The dark frame seen in every gap between the plates.
    s.as(FINISH.iron, () => s.grid(span(near ? 24 : 8), span(near ? 14 : 5), (u, v) => ovoid(size.map((q) => q * 0.93), round, u * TAU - Math.PI, mix(-half, half, v)), () => [KIND.metal, 0.22, 0.5]));
    const P = (t, p, finish, more) => plate(s, size, round, t, p, finish, more);
    // Shoulders and back: the carapace, plate by plate.
    const top = [0.56, 1.44];
    P([-0.74, 0.74], [0.6, 1.08], FINISH.enamel);
    P([0.8, 2.3], top, L.age > 0.55 ? FINISH.rust : FINISH.enamel);
    P([-2.3, -0.8], top, FINISH.enamel);
    P([2.36, TAU - 2.36], [0.56, 1.3], FINISH.enamel, { lift: 0.02 });
    // Chest and flanks.
    P([-0.62, 0.62], [-0.1, 0.52], FINISH.enamel, { lift: 0.035 });
    P([0.68, 1.5], [-0.42, 0.5], FINISH.enamel);
    P([-1.5, -0.68], [-0.42, 0.5], FINISH.primer);
    P([1.56, 2.6], [-0.3, 0.5], FINISH.enamel);
    P([-2.6, -1.56], [-0.3, 0.5], FINISH.enamel);
    P([2.66, TAU - 2.66], [-0.55, 0.5], FINISH.rust);
    P([-1.2, 1.2], [-1.0, -0.48], FINISH.iron, { gap: 0.3 });
    if (near) walkerChest(s, size, round);
  });
  // Exhaust stacks behind: one straight, one bent over.
  s.as(FINISH.rust, () => {
    for (const [x, tall, bend] of [[0.55, 1.15, 0], [-0.62, 0.95, 1]]) {
      const foot = on(Math.PI - x * 0.7, 0.62),
        pts = [foot, add(foot, [0, tall * 0.55, -0.24]), add(foot, [-bend * 0.18 * L.age, tall, -0.34 - bend * 0.3 * L.age])];
      s.pipe(pts, [0.17, 0.14, 0.15], near ? 14 : 5, s.tone(KIND.metal, 0.9));
      if (near) for (const p of pts.slice(1)) s.hoop(p, unit(sub(p, pts[0])), 0.155, 0.032, 5, 18, s.tone(KIND.metal, 1.2));
    }
  });
  // Ribbed hoses from under the carapace down into the hips, slack with age.
  for (const x of [-1, 1]) {
    const from = on(Math.PI - x * 0.75, -0.55, -0.1),
      path = spline([from, [x * 0.95, 4.15, -1.25 - 0.1 * L.age], [x * 0.72, 3.85, -0.85], [x * 0.45, 3.82, -0.5]]);
    s.as(FINISH.rubber, () => s.pipe(span(near ? 14 : 4).map(path), 0.11, near ? 10 : 4, s.tone(KIND.stone, 0.45)));
    if (near) s.as(FINISH.brass, () => { for (let k = 1; k < 8; k++) s.hoop(path(k / 8), unit(sub(path(k / 8 + 0.03), path(k / 8 - 0.03))), 0.115, 0.02, 4, 14, s.tone(KIND.metal, 1.05)); });
  }
  // What grows on it: thick on the back and shoulders, where rain lies.
  const green = clamp(0.25 + 0.75 * L.growth + 0.3 * L.age - 0.15);
  const beds = [[Math.PI, 1.15, 0.42], [-2.2, 0.95, 0.38], [2.3, 0.9, 0.3], [-1.5, 0.82, 0.3], [1.55, 0.72, 0.24], [2.9, 0.55, 0.3], [-0.4, 1.3, 0.24], [-2.9, 0.25, 0.22]];
  beds.forEach(([t, p, big], k) => {
    if (k / beds.length > green + 0.2) return;
    moss(s, on(t + s.r.in(-0.15, 0.15), p, 0.02), big * (0.45 + 0.7 * green), k % 2 ? s.r.in(0.5, 1.5) * green : 0);
  });
  sapling(s, on(2.05, 1.0, -0.06), L);
}

/** A hatch in the chest with louvres, a number long faded, lifting eyes and a pressure dial. */
function walkerChest(s, size, round) {
  const front = size[2] + 0.04;
  s.as(FINISH.iron, () => {
    s.hoop([0, -0.3, front - 0.08], [0, 0, 1], 0.4, 0.07, 8, 28, s.tone(KIND.metal, 0.9));
    for (let k = -3; k <= 3; k++) s.block([0, -0.3 + k * 0.095, front - 0.09], [2 * Math.sqrt(Math.max(0.01, 0.13 - (k * 0.095) ** 2)), 0.05, 0.08], s.tone(KIND.metal, 0.6), 0.015);
    for (let k = 0; k < 10; k++) s.bolt([Math.cos((k / 10) * TAU) * 0.4, -0.3 + Math.sin((k / 10) * TAU) * 0.4, front - 0.02], [0, 0, 1], 0.038, s.tone(KIND.metal, 1.15));
  });
  s.as(FINISH.cream, () => {
    const q = ovoid(size.map((v) => v + 0.06), round, -0.42, 0.24);
    s.write('R-3', add(q, [0, 0, 0.015]), unit([Math.cos(-0.42), 0, -Math.sin(-0.42) * 1.2]), [0, 0.94, -0.34], 0.26, [KIND.stone, 1.1, 0.5], 0.18);
  });
  s.as(FINISH.brass, () => {
    s.turn([0.86, 0.02, size[2] - 0.2], [0.45, 0, 1], [[0.19, 0], [0.19, 0.1], [0.15, 0.13]], 20, s.tone(KIND.metal, 1.2));
    for (const x of [-1, 1]) s.hoop([x * 0.62, size[1] - 0.06, 0.25], [1, 0, 0], 0.14, 0.035, 6, 16, s.tone(KIND.metal, 1));
  });
  s.as(FINISH.cream, () => s.turn([0.918, 0.02, size[2] - 0.075], [0.45, 0, 1], [[0.15, 0], [0, 0.012]], 20, [KIND.stone, 1.2, 0.5]));
}

function walkerHead(s, L) {
  const near = s.near;
  const head = s.newBone('head', 'torso', s.world([0, 5.55, 1.2]), { head: true });
  s.on(head, () => {
    const seat = PLACE.join(PLACE.at(0, 5.66, 1.68), rotX(0.08)),
      size = [0.72, 0.66, 0.66];
    // The neck: a ribbed hose over a short mast.
    s.as(FINISH.iron, () => {
      s.rod([0, 5.45, 0.8], [0, 5.62, 1.45], 0.22, near ? 14 : 5, s.tone(KIND.metal, 0.6));
      if (near) for (let k = 0; k < 6; k++) s.hoop(lerp([0, 5.45, 0.82], [0, 5.62, 1.3], k / 5), [0, 0.3, 1], 0.27, 0.05, 6, 20, s.tone(KIND.stone, 0.35));
    });
    s.within(seat, () => {
      s.as(FINISH.iron, () => s.grid(span(near ? 20 : 8), span(near ? 10 : 4), (u, v) => ovoid(size.map((q) => q * 0.92), 0.8, u * TAU - Math.PI, mix(-1.57, 1.57, v)), () => [KIND.metal, 0.25, 0.5]));
      plate(s, size, 0.8, [0.72, 2.2], [-0.62, 0.72], FINISH.enamel, { rivet: 0.028, gap: 0.24 });
      plate(s, size, 0.8, [-2.2, -0.72], [-0.62, 0.72], FINISH.enamel, { rivet: 0.028, gap: 0.24 });
      plate(s, size, 0.8, [2.26, TAU - 2.26], [-0.62, 0.72], FINISH.rust, { rivet: 0.028, gap: 0.24 });
      plate(s, size, 0.8, [-Math.PI + 0.02, Math.PI - 0.02], [0.77, 1.5], FINISH.enamel, { rivet: 0.026, gap: 0.3 });
      plate(s, size, 0.8, [-1.1, 1.1], [-1.35, -0.68], FINISH.iron, { rivet: 0.022, gap: 0.2 });
    });
    walkerEye(s);
    // Where the other eye was: a plate bolted across, never matching.
    const patch = [-0.52, 6.04, 2.05],
      out = unit([-0.55, 0.45, 0.7]);
    s.as(FINISH.primer, () => s.turn(patch, out, [[0.22, -0.06], [0.22, 0.05], [0.17, 0.08], [0, 0.09]], near ? 8 : 5, s.tone(KIND.metal, 0.9), { smooth: false }));
    if (near) {
      s.as(FINISH.rust, () => {
        const sx = sideOf(out),
          sy = cross(out, sx);
        const p = (a, b) => add(patch, add(mul(out, 0.1), add(mul(sx, a), mul(sy, b))));
        s.pipe([p(-0.15, -0.1), p(0.15, 0.12)], 0.035, 4, s.tone(KIND.metal, 1), { caps: true });
        for (const [a, b] of [[-0.14, 0.1], [0.13, -0.11], [-0.15, -0.1], [0.15, 0.12]]) s.bolt(p(a, b), out, 0.035, s.tone(KIND.metal, 1.15));
      });
      // Dials at the sides of the head and a bent aerial.
      for (const side of [-1, 1]) joint(s, [side * 0.73, 5.62, 1.62], side, 0.23, 0.18);
      s.as(FINISH.brass, () => {
        s.pipe([[0.72, 5.8, 1.5], [0.9, 6.25, 1.38], [0.9, 6.62, 1.3], [1.12, 6.85, 1.36]], [0.028, 0.022, 0.018, 0.012], 6, s.tone(KIND.metal, 1.2));
        s.blob([1.12, 6.85, 1.36], 0.05, s.tone(KIND.metal, 1.2), 1);
      });
    }
    moss(s, [-0.14, 6.3, 1.4], 0.22 * clamp(L.growth + L.age * 0.6 - 0.15), 0.55);
  });
}

/** The eye: a deep brass barrel, rings within rings, the light at the bottom of them, and two lids of plate. */
function walkerEye(s) {
  const near = s.near,
    [ex, ey, ez] = EYE,
    N = near ? 40 : 12,
    brass = () => s.tone(KIND.metal, 1.18);
  s.as(FINISH.iron, () => s.turn([ex, ey, ez - 0.5], [0, 0, 1], [[0, 0], [0.5, 0.02], [0.56, 0.12], [0.56, 0.42], [0.52, 0.45]], N, s.tone(KIND.metal, 0.7)));
  s.as(FINISH.brass, () => {
    s.turn([ex, ey, ez - 0.05], [0, 0, 1], [[0.52, 0], [0.54, 0.09], [0.5, 0.16], [0.44, 0.14], [0.41, 0.05], [0.4, -0.06]], N, brass());
    if (near) for (let k = 0; k < 14; k++) s.bolt([ex + Math.cos((k / 14) * TAU) * 0.475, ey + Math.sin((k / 14) * TAU) * 0.475, ez + 0.1], [0, 0, 1], 0.028, brass());
  });
  s.as(FINISH.soot, () => s.turn([ex, ey, ez - 0.11], [0, 0, 1], [[0.4, 0], [0.31, 0.0], [0, -0.005]], N, s.tone(KIND.glass, 0.1)));
  s.as(FINISH.eye, () => s.turn([ex, ey, ez - 0.095], [0, 0, 1], [[0.3, 0], [0.26, 0.05], [0.17, 0.095], [0, 0.125]], N, [KIND.lamp, 0.62, 0.5]));
  s.as(FINISH.iron, () => {
    // Rings across the light and the dark pupil that makes it look somewhere.
    s.hoop([ex, ey, ez + 0.012], [0, 0, 1], 0.205, 0.016, 5, N, s.tone(KIND.metal, 0.5));
    s.turn([ex, ey, ez + 0.022], [0, 0, 1], [[0.115, 0], [0.095, 0.02], [0, 0.028]], N, s.tone(KIND.metal, 0.1));
    if (!near) return;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.3;
      s.rod([ex + Math.cos(a) * 0.21, ey + Math.sin(a) * 0.21, ez + 0.005], [ex + Math.cos(a + 0.5) * 0.4, ey + Math.sin(a + 0.5) * 0.4, ez - 0.03], 0.011, 4, s.tone(KIND.metal, 0.9), { caps: false });
    }
  });
  s.as(FINISH.eye, () => s.blob([ex - 0.035, ey + 0.045, ez + 0.055], 0.017, [KIND.lamp, 1.3, 0.5], 1));
  s.lamp([ex, ey, ez + 0.45], 1, 'eye');
  // Lids that come down over it: this is how it blinks, frowns and sleeps.
  for (const [name, sign] of [['lidTop', 1], ['lidLow', -1]]) {
    const lid = s.newBone(name, 'head', s.world([ex, ey, ez - 0.06]), { lid: sign });
    s.on(lid, () => {
      // Drawn back above (or below) the eye, ready to swing about the axle through its middle.
      const R = 0.6 + (sign > 0 ? 0.02 : 0);
      const at = (u, v) => {
        const a = mix(-1.45, 1.45, u),
          b = mix(0.95, 2.05, v);
        return [ex + Math.sin(a) * R * sign, ey + sign * Math.sin(b) * R * Math.cos(a * 0.25), ez - 0.06 + Math.cos(b) * R * Math.cos(a)];
      };
      const tone = s.tone(KIND.metal, 1);
      s.as(sign > 0 ? FINISH.enamel : FINISH.rust, () => {
        s.grid(span(near ? 16 : 4), span(near ? 6 : 2), at, () => tone);
        if (near) s.pipe(span(20).map((u) => at(u, 0)), 0.036, 6, [tone[0], 1.25, tone[2]], { caps: true });
      });
      for (const u of [0, 1]) s.as(FINISH.iron, () => s.turn(at(u, 0.35), [u ? sign : -sign, 0, 0], [[0.09, 0], [0.07, 0.07], [0, 0.08]], near ? 12 : 5, s.tone(KIND.metal, 1)));
    });
  }
}

function walkerArm(s, L, side) {
  const S = side > 0 ? 'L' : 'R',
    near = s.near;
  const shoulder = [side * 1.84, 5.42, 0.05],
    elbow = [side * 2.22, 3.85, -0.2],
    wrist = [side * 2.24, 2.55, 0.62];
  const upper = s.newBone('arm' + S, 'torso', s.world(shoulder), { arm: side }),
    fore = s.newBone('fore' + S, 'arm' + S, s.world(elbow), { fore: side }),
    hand = s.newBone('hand' + S, 'fore' + S, s.world(wrist), { hand: side });
  s.on(upper, () => {
    joint(s, shoulder, side, 0.47, 0.5, near ? 16 : 0);
    s.within(PLACE.join(PLACE.at(shoulder[0] + side * 0.1, shoulder[1] + 0.08, shoulder[2]), rotZ(-side * 0.35)), () =>
      plate(s, [0.66, 0.62, 0.72], 0.75, side > 0 ? [0.1, 3.04] : [-3.04, -0.1], [0.12, 1.45], side > 0 ? FINISH.enamel : FINISH.primer, { gap: 0.28 }),
    );
    girder(s, shoulder, elbow, 0.28, 0.24, FINISH.iron, { cover: side > 0 });
    moss(s, [shoulder[0] + side * 0.18, shoulder[1] + 0.72, shoulder[2] - 0.05], 0.3 * clamp(L.growth + L.age * 0.4), 0.9);
  });
  vines(s, 'arm' + S, [shoulder[0] + side * 0.5, shoulder[1] + 0.2, shoulder[2] - 0.2], 1.7 * clamp(L.growth + 0.2), side > 0 ? 1 : 2);
  s.on(fore, () => {
    joint(s, elbow, side, 0.3, 0.48, near ? 12 : 0);
    if (side > 0) girder(s, elbow, wrist, 0.34, 0.3, FINISH.enamel, { coverWide: 1.2 });
    else walkerJib(s, elbow, wrist);
  });
  if (side < 0) vines(s, 'fore' + S, [elbow[0] - 0.2, elbow[1], elbow[2]], 1.2 * clamp(L.growth + 0.15), 3);
  s.on(hand, () => (side > 0 ? walkerClaw(s, wrist) : walkerHook(s, wrist)));
}

/** The other forearm is not its own: a length of old lattice jib, lashed on. */
function walkerJib(s, elbow, wrist) {
  const near = s.near;
  const corner = (k, t) => add(lerp(elbow, wrist, t), [(k % 2 ? 1 : -1) * 0.16, (k < 2 ? 1 : -1) * 0.1, (k < 2 ? 1 : -1) * 0.15]);
  s.as(FINISH.rust, () => {
    for (let k = 0; k < 4; k++) s.pipe([corner(k, 0.05), corner(k, 1)], 0.04, near ? 6 : 3, s.tone(KIND.metal, 1), { caps: true });
    for (let j = 0; j < (near ? 6 : 2); j++)
      for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]]) s.pipe([corner(a, 0.08 + j * 0.145), corner(b, 0.2 + j * 0.145)], 0.022, near ? 5 : 3, s.tone(KIND.metal, 0.9));
  });
  s.as(FINISH.leather, () => {
    for (const t of [0.18, 0.78]) for (let k = 0; k < (near ? 4 : 1); k++) s.hoop(lerp(elbow, wrist, t + k * 0.025), unit(sub(wrist, elbow)), 0.25, 0.026, 5, 14, s.tone(KIND.stone, 0.8));
  });
}

/** Three fingers of three joints and a thumb, thick as branches. */
function walkerClaw(s, wrist) {
  const iron = s.tone(KIND.metal, 0.85),
    near = s.near;
  joint(s, wrist, 1, 0.2, 0.34);
  s.as(FINISH.enamel, () => s.block(add(wrist, [0, -0.26, 0.08]), [0.5, 0.36, 0.34], s.tone(KIND.metal, 1), 0.09));
  for (const [x, z, curl] of [[-0.2, 0.2, 1], [0.02, 0.26, 1], [0.24, 0.2, 1], [-0.24, -0.1, -0.7]]) {
    const a = add(wrist, [x, -0.42, z * 0.7]),
      b = add(a, [x * 0.25, -0.38, curl * 0.2]),
      c = add(b, [-x * 0.1, -0.3, -curl * 0.02]),
      d = add(c, [-x * 0.2, -0.17, -curl * 0.17]);
    s.as(FINISH.iron, () => {
      s.rod(a, b, 0.075, near ? 8 : 4, iron);
      s.rod(b, c, 0.062, near ? 8 : 3, iron);
      s.rod(c, d, 0.048, near ? 7 : 3, iron, { r2: 0.012 });
      if (near) for (const p of [a, b, c]) s.turn(add(p, [-0.085, 0, 0]), [1, 0, 0], [[0, 0], [0.07, 0.01], [0.072, 0.16], [0, 0.17]], 10, s.tone(KIND.metal, 1.15));
    });
  }
}

/** A hook on a short chain, where a hand was. */
function walkerHook(s, wrist) {
  const near = s.near,
    steel = s.tone(KIND.metal, 1.05);
  s.as(FINISH.iron, () => {
    s.turn(add(wrist, [0, 0.04, 0]), [0, -1, 0], [[0, 0], [0.19, 0.01], [0.21, 0.12], [0.1, 0.24], [0, 0.25]], near ? 16 : 6, s.tone(KIND.metal, 0.8));
    for (let k = 0; k < (near ? 5 : 2); k++) s.hoop(add(wrist, [0, -0.3 - k * 0.13, 0]), k % 2 ? [1, 0, 0] : [0, 0, 1], 0.075, 0.022, 5, 12, steel);
    const top = add(wrist, [0, -0.92, 0]);
    const curve = spline([top, add(top, [0, -0.25, 0.02]), add(top, [0, -0.48, 0.18]), add(top, [0, -0.36, 0.4]), add(top, [0, -0.14, 0.38])]);
    s.pipe(span(near ? 16 : 5).map(curve), span(near ? 16 : 5).map((t) => mix(0.085, 0.016, t * t)), near ? 9 : 4, steel, { caps: true });
  });
}

/** The walking machine. height: from its feet to the top of its back, not counting the tree. */
export function walker(r, laws, { height = 8, detail = 1 } = {}) {
  const L = lawsOf(laws),
    s = new Rig(r, L, detail),
    k = height / 7.3;
  const ochre = lerp([0.4, 0.245, 0.055], heroPaint(r, L), 0.3);
  s.within(PLACE.scale(k), () => {
    s.newBone('pelvis', 'root', s.world([0, 3.75, -0.15]), { pelvis: true });
    s.newBone('torso', 'pelvis', s.world([0, 4.1, -0.15]), { torso: true });
    s.on('pelvis', () => walkerHips(s));
    s.on('torso', () => walkerBody(s, L));
    walkerHead(s, L);
    for (const side of [1, -1]) walkerArm(s, L, side);
    for (const side of [1, -1]) walkerLeg(s, L, side);
  });
  return deliver(s, 'walker', { length: 3.4 * k, height, stride: 2.7 * k, scale: k, colours: { enamel: ochre }, spark: [1.0, 0.5, 0.13] });
}

function walkerHips(s) {
  const iron = s.tone(KIND.metal, 0.7);
  s.as(FINISH.iron, () => {
    s.rod([-LEG.hip[0] + 0.15, LEG.hip[1], LEG.hip[2]], [LEG.hip[0] - 0.15, LEG.hip[1], LEG.hip[2]], 0.26, s.near ? 18 : 6, iron);
    s.block([0, 3.82, -0.15], [1.05, 0.62, 0.82], iron, 0.14);
    s.turn([0, 3.95, -0.15], [0, 1, 0], [[0.62, 0], [0.66, 0.1], [0.55, 0.2], [0.4, 0.3], [0.4, 0.5]], s.near ? 28 : 8, s.tone(KIND.metal, 0.85));
    if (s.near) for (let q = 0; q < 16; q++) s.bolt([Math.cos((q / 16) * TAU) * 0.58, 4.14, -0.15 + Math.sin((q / 16) * TAU) * 0.58], [0, 1, 0], 0.045, s.tone(KIND.metal, 1.1));
  });
  s.as(FINISH.enamel, () => s.block([0, 3.66, 0.32], [0.82, 0.5, 0.16], s.tone(KIND.metal, 1), 0.06));
  if (s.near)
    s.as(FINISH.iron, () => {
      for (const x of [-0.3, 0.3]) for (const y of [3.5, 3.82]) s.bolt([x, y, 0.405], [0, 0, 1], 0.05, s.tone(KIND.metal, 1.1));
    });
}

// ============================================================================================== the great bronze drum
// Taller than two people, made to be rolled to where it is needed and beaten on both faces. Each face is a skin of thin bronze raised
// into rings around a many-pointed star, worn to gold where it has been struck for generations. Between the two heavy hoops: a
// hammered barrel, a cradle of ropes that keeps the faces tight, four ring handles with tassels.
// Built 4.6 across, its axle along x, resting on y = 0: it rolls along z.

const DRUM = { R: 2.3, face: 1.98, half: 1.55, hoop: 1.66 };

/** A point of a body turned about the axle: x along it, rad from it, a round it (0 at the top, towards +z). */
const round = (x, rad, a) => [x, DRUM.R + Math.cos(a) * rad, Math.sin(a) * rad];

/** How far the face stands out at radius q (0 to 1) and angle a, what it is finished with there and how open it lies. */
function faceRelief(q, a, rays) {
  const crest = (at, wide) => Math.exp(-(((q - at) / wide) ** 2));
  // The star: straight-sided rays about a raised boss.
  const part = Math.abs((((a / TAU) * rays) % 1) - 0.5) * 2,
    tip = mix(0.19, 0.4, part ** 1.6);
  const star = smooth(tip + 0.015, tip - 0.015, q),
    boss = smooth(0.14, 0.05, q);
  // Rings that divide the face into bands, and what is chased into each band.
  const rings = [0.45, 0.6, 0.75, 0.9].reduce((sum, at) => sum + crest(at, 0.011) + 0.6 * crest(at + 0.033, 0.009), 0);
  const teeth = q > 0.485 && q < 0.565 ? smooth(0.1, -0.1, Math.abs(((a / TAU) * rays * 4) % 1 - 0.5) * 2 - (q - 0.485) / 0.08) : 0;
  const beads = crest(0.675, 0.022) * smooth(0.35, 0.8, Math.cos(a * rays * 5));
  const wave = crest(0.825 + 0.028 * Math.sin(a * rays * 2), 0.012);
  const comb = q > 0.925 && q < 0.975 ? smooth(0.2, 0.7, Math.sin(a * rays * 8)) : 0;
  const rise = star * 0.035 + boss * 0.075 + rings * 0.026 + teeth * 0.016 + beads * 0.03 + wave * 0.022 + comb * 0.012;
  const gold = q < tip + 0.012 || (q > 0.445 && q < 0.462);
  return { rise, gold, shade: 0.74 + Math.min(0.56, rise * 13) };
}

/** One beaten face. side: 1 towards +x, -1 the other. Its corners carry how freely they can give when struck. */
function drumFace(s, L, side) {
  const rays = L.order > 0.45 ? 12 : 14,
    near = s.near;
  const around = near ? rays * 12 : 24,
    out = near
      ? [0, 0.05, 0.09, 0.14, 0.17, 0.2, 0.23, 0.26, 0.29, 0.32, 0.35, 0.38, 0.41, 0.438, 0.45, 0.462, 0.485, 0.505, 0.525, 0.545, 0.565, 0.589, 0.6, 0.611, 0.633, 0.655, 0.675, 0.695, 0.72, 0.739, 0.75, 0.761, 0.783, 0.805, 0.82, 0.835, 0.855, 0.875, 0.889, 0.9, 0.911, 0.928, 0.95, 0.972, 1]
      : [0, 0.19, 0.45, 0.75, 1];
  const at = (q, a) => {
    const f = faceRelief(q, a, rays);
    // The middle is beaten a little hollow.
    const dish = -0.05 * L.age * Math.exp(-(((q - 0.16) / 0.12) ** 2));
    return { p: round(side * (DRUM.half + (near ? f.rise : 0) + 0.05 * (1 - q * q) + dish), q * DRUM.face, a), f };
  };
  const grid = out.map((q) => span(around).map((u) => at(q, u * TAU)));
  const normal = (j, i) => {
    const along = sub(grid[Math.min(out.length - 1, j + 1)][i].p, grid[Math.max(0, j - 1)][i].p),
      across = sub(grid[j][(i + 1) % around].p, grid[j][(i + around - 1) % around].p);
    const n = j === 0 ? [side, 0, 0] : unit(cross(along, across));
    return n[0] * side < 0 ? mul(n, -1) : n;
  };
  const luck = s.r();
  const corner = (j, i) => {
    const g = grid[j][i];
    s.flex = side * Math.max(0.001, 1 - out[j] ** 2);
    s.finishId = g.f.gold ? FINISH.gold : FINISH.bronze;
    return s.point(g.p, normal(j, i % around), [KIND.metal, g.f.gold ? 0.92 + 0.2 * (g.f.shade - 0.5) : g.f.shade, luck]);
  };
  const was = s.finishId;
  const index = out.map((_, j) => span(around).map((u, i) => (j === 0 && i > 0 ? null : corner(j, i))));
  for (let j = 0; j + 1 < out.length; j++)
    for (let i = 0; i < around; i++) {
      const a = j === 0 ? index[0][0] : index[j][i],
        b = j === 0 ? index[0][0] : index[j][i + 1],
        c = index[j + 1][i + 1],
        d = index[j + 1][i];
      // Seen from +x the angle runs clockwise.
      if (side > 0) {
        s.i.push(a, d, c);
        if (j > 0) s.i.push(a, c, b);
      } else {
        s.i.push(a, c, d);
        if (j > 0) s.i.push(a, b, c);
      }
    }
  s.finishId = was;
  s.flex = 0;
  s.lamp([side * (DRUM.half + 0.55), DRUM.R, 0], 0.6, 'struck');
}

/** The barrel: swelling in the middle and beaten all over, so that it glints in a hundred small flats. */
function drumBarrel(s, L) {
  const near = s.near,
    around = near ? 72 : 16,
    rows = near ? 22 : 4,
    jitter = 0.004 + 0.006 * L.hardness,
    lean = 0.09 + 0.1 * L.hardness;
  const radius = (x) => 1.86 + (0.2 + 0.14 * (L.gravity - 0.5)) * Math.cos((x / DRUM.half) * 1.35);
  const dent = (x, a) => 0.2 * L.age * bump(x - 0.55, 0.35) * bump(wrap(a - 1.1), 0.22);
  const lumps = Array.from({ length: rows + 1 }, () => Array.from({ length: around }, () => [s.r.in(-1, 1), s.r.in(-1, 1), s.r.in(-1, 1), s.r.in(0.85, 1.1)]));
  // Each corner of the lattice sits a little in or out and leans a little its own way: hundreds of shallow blows.
  const at = (j, i) => {
    const [h, tx, ta, shade] = lumps[j][(i + around) % around],
      x = mix(-DRUM.half, DRUM.half, j / rows),
      a = ((i + (j % 2) * 0.5) / around) * TAU,
      inner = near && j && j < rows;
    const p = round(x, radius(x) + (inner ? h * jitter : 0) - dent(x, a), a);
    const slope = (radius(x + 0.05) - radius(x - 0.05)) / 0.1,
      n = unit([-slope + (inner ? tx * lean : 0), Math.cos(a) - (inner ? ta * lean * Math.sin(a) : 0), Math.sin(a) + (inner ? ta * lean * Math.cos(a) : 0)]);
    return { p, n, shade };
  };
  s.as(FINISH.bronze, () => {
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < around; i++) {
        const shift = j % 2 ? -1 : 0,
          a = at(j, i),
          b = at(j, i + 1),
          c = at(j + 1, i + shift + 1),
          d = at(j + 1, i + shift),
          luck = ((j * 7 + i * 3) % 11) / 11;
        const tri = (...q) => s.tri(q[0].p, q[1].p, q[2].p, q.map((v) => [KIND.metal, v.shade, luck]), q[0].n, q[1].n, q[2].n);
        tri(a, c, d);
        tri(a, b, c);
      }
  });
  return radius;
}

/** Raised bands around the barrel, chased and studded. */
function drumBands(s, radius, L) {
  const near = s.near,
    N = near ? 96 : 16;
  const band = (x, wide, proud, finish) =>
    s.as(finish, () =>
      s.turn([x - wide / 2, DRUM.R, 0], [1, 0, 0], [[radius(x - wide / 2) - 0.02, 0], [radius(x) + proud, 0.02], [radius(x) + proud, wide - 0.02], [radius(x + wide / 2) - 0.02, wide]], N, s.tone(KIND.metal, 1)),
    );
  band(0, 0.62, 0.05, FINISH.bronze);
  for (const x of [-1.05, 1.05]) band(x, 0.14, 0.045, FINISH.brass);
  if (!near) return;
  for (const x of [-0.27, 0.27]) s.as(FINISH.brass, () => s.hoop([x, DRUM.R, 0], [1, 0, 0], radius(x) + 0.055, 0.035, 6, N, s.tone(KIND.metal, 1.15)));
  // A running zigzag between two rows of beads: the drum's one long line.
  const teeth = 40,
    lift = radius(0) + 0.066;
  s.as(FINISH.gold, () => {
    for (let k = 0; k < teeth; k++) {
      const a = (k / teeth) * TAU;
      s.pipe([round(-0.15, lift, a), round(0.15, lift, a + TAU / teeth / 2), round(-0.15, lift, a + TAU / teeth)], 0.017, 4, s.tone(KIND.metal, 0.9));
    }
  });
  s.as(FINISH.bronze, () => {
    for (let k = 0; k < teeth * 2; k++) {
      const a = ((k + 0.5) / (teeth * 2)) * TAU;
      for (const x of [-0.21, 0.21]) s.rivet(round(x, lift - 0.02, a), round(0, 1, a).map((v, i) => (i === 1 ? v - DRUM.R : v)), 0.032, s.tone(KIND.metal, 1.1));
    }
  });
}

/** A heavy hoop with a flat running face, studded on its outer side: it is what the drum rolls on. */
function drumHoop(s, L, side) {
  const near = s.near,
    N = near ? 96 : 20,
    x = side * DRUM.hoop;
  const R = DRUM.R;
  s.as(FINISH.bronze, () =>
    s.turn(
      [x - side * 0.21, R, 0],
      [side, 0, 0],
      [[DRUM.face - 0.06, 0.05], [1.99, -0.02], [2.1, 0], [R - 0.07, 0.04], [R - 0.015, 0.1], [R - 0.015, 0.34], [R - 0.07, 0.4], [2.12, 0.43], [DRUM.face + 0.03, 0.4], [DRUM.face, 0.3]],
      N,
      s.tone(KIND.metal, 1),
    ),
  );
  // The iron tyre, dented and bright where it meets the ground.
  s.as(FINISH.iron, () => s.turn([x - side * 0.11, R, 0], [side, 0, 0], [[R - 0.025, 0], [R, 0.015], [R, 0.225], [R - 0.025, 0.24]], N, [KIND.metal, 1.22, 0.4]));
  if (!near) return;
  const outer = x + side * 0.215,
    studs = Math.round(30 + 14 * L.density),
    gone = s.r.int(0, studs - 1);
  for (let k = 0; k < studs; k++) {
    const a = (k / studs) * TAU;
    if (k === gone && L.age > 0.3) {
      s.as(FINISH.soot, () => s.turn(round(outer - side * 0.01, 2.14, a), [side, 0, 0], [[0.05, 0], [0, 0.012]], 8, s.tone(KIND.glass, 0.1)));
      continue;
    }
    s.as(FINISH.bronze, () =>
      s.turn(round(outer - side * 0.02, 2.14, a), [side, 0, 0], [[0.085, 0], [0.085, 0.025], [0.062, 0.035], [0.052, 0.08], [0.028, 0.105], [0, 0.11]], 10, s.tone(KIND.metal, 1.17)),
    );
  }
  s.as(FINISH.brass, () => {
    for (const rr of [2.0, 2.255]) s.hoop([outer - side * 0.03, R, 0], [1, 0, 0], rr, 0.018, 5, N, s.tone(KIND.metal, 1.2));
  });
  // Rope nails on the tyre edge, so the eye has something to count as it turns.
  s.as(FINISH.iron, () => {
    for (let k = 0; k < studs * 2; k++) s.rivet(round(x, R - 0.004, (k / (studs * 2)) * TAU), [0, Math.cos((k / (studs * 2)) * TAU), Math.sin((k / (studs * 2)) * TAU)], 0.028, s.tone(KIND.metal, 1.1));
  });
}

/** The cradle of rope between the hoops, pulled into a V at every second lug, with a wooden slider on each. */
function drumRopes(s, L) {
  const near = s.near,
    n = near ? Math.round(14 + 4 * L.density) : 8;
  const x = DRUM.hoop - 0.2,
    rad = 2.16;
  const lugs = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU,
      b = ((k + 0.5) / n) * TAU,
      c = ((k + 1) / n) * TAU;
    lugs.push([x, a], [-x, b]);
    const broken = k === 3 && L.age > 0.45;
    for (const [from, to, half] of [[round(x, rad, a), round(-x, rad, b), 0], [round(-x, rad, b), round(x, rad, c), 1]]) {
      // The rope lies over the swell of the barrel.
      const path = (t) => {
        const p = lerp(from, to, t),
          dy = p[1] - DRUM.R,
          d = Math.hypot(dy, p[2]) || 1,
          bow = (rad + 0.02 * Math.sin(t * Math.PI)) / d;
        return [p[0], DRUM.R + dy * bow, p[2] * bow];
      };
      const end = broken && half === 1 ? 0.3 : 1;
      // Laid rope: its strands show as a swelling that winds along it.
      const pts = span(near ? Math.round(44 * end) : 2, 0, end),
        thick = near ? pts.map((t, i) => 0.05 * (i % 2 ? 1.14 : 0.88)) : 0.055;
      s.as(FINISH.rope, () => s.pipe(pts.map(path), thick, near ? 6 : 3, [KIND.stone, 1.1, s.r()], { caps: end < 1 }));
    }
    if (near && !broken) {
      const mid = lerp(round(-x, rad + 0.04, b), round(x, rad + 0.04, c), 0.5),
        other = lerp(round(x, rad + 0.04, a), round(-x, rad + 0.04, b), 0.5),
        tie = lerp(mid, other, 0.5),
        d = Math.hypot(tie[1] - DRUM.R, tie[2]);
      const lifted = [tie[0], DRUM.R + ((tie[1] - DRUM.R) / d) * (rad + 0.03), (tie[2] / d) * (rad + 0.03)];
      if (k % 2 === 0) s.as(FINISH.leather, () => s.pipe([mid, lifted, other], 0.055, 8, s.tone(KIND.stone, 0.9), { caps: true }));
    }
  }
  if (!near) return;
  for (const [lx, a] of lugs) {
    const side = Math.sign(lx),
      n2 = [0, Math.cos(a), Math.sin(a)];
    s.as(FINISH.iron, () => {
      s.rod(round(lx + side * 0.06, 2.1, a), round(lx - side * 0.05, 2.17, a), 0.05, 8, s.tone(KIND.metal, 0.9));
      s.hoop(round(lx - side * 0.07, 2.17, a), n2, 0.055, 0.02, 5, 12, s.tone(KIND.metal, 1.1));
    });
  }
}

/** A handle: a boss on the middle band, a great ring through it, and a tassel that always hangs straight down. */
function drumHandle(s, L, radius, a, k) {
  const near = s.near,
    n = [0, Math.cos(a), Math.sin(a)],
    foot = round(0, radius(0) + 0.04, a),
    tip = round(0, radius(0) + 0.19, a);
  s.as(FINISH.brass, () => s.turn(foot, n, [[0.24, 0], [0.23, 0.05], [0.13, 0.08], [0.1, 0.16], [0.05, 0.19], [0, 0.2]], near ? 20 : 6, s.tone(KIND.metal, 1.12)));
  // The ring hangs from the boss: part of the same swinging weight as the tassel.
  const bone = s.newBone('tassel' + k, 'drum', s.world(tip), { tassel: a });
  s.on(bone, () => {
    s.as(FINISH.bronze, () => s.hoop(add(tip, [0.02, -0.2, 0]), [1, 0, 0], 0.22, 0.036, 8, near ? 28 : 8, s.tone(KIND.metal, 1.2)));
    const knot = add(tip, [0.02, -0.5, 0]);
    s.as(FINISH.cloth, () => {
      s.pipe([add(tip, [0.02, -0.4, 0]), knot], 0.022, near ? 6 : 3, [KIND.stone, 1.1, 0.5]);
      s.turn(add(knot, [0, -0.25, 0]), [0, 1, 0], [[0.04, 0], [0.15, 0.02], [0.14, 0.13], [0.09, 0.21], [0, 0.27]], near ? 14 : 5, [KIND.stone, 0.9, 0.5]);
      const threads = near ? 70 : 6,
        long = 0.75 + 0.4 * L.restlessness;
      for (let t = 0; t < threads; t++) {
        const q = (t / threads) * TAU,
          r0 = s.r.in(0.03, 0.13),
          from = add(knot, [Math.cos(q) * r0, -0.22, Math.sin(q) * r0]),
          mid = add(knot, [Math.cos(q) * r0 * 1.7, -0.22 - long * 0.5, Math.sin(q) * r0 * 1.7]),
          end = add(knot, [Math.cos(q) * r0 * 2 + s.r.in(-0.03, 0.03), -0.22 - long * s.r.in(0.75, 1.1), Math.sin(q) * r0 * 2]);
        const w = [-Math.sin(q) * (near ? 0.018 : 0.07), 0, Math.cos(q) * (near ? 0.018 : 0.07)];
        const tone = [KIND.stone, s.r.in(0.75, 1.2), 0.5];
        s.quad([sub(from, w), add(from, w), add(mid, w), sub(mid, w)], tone);
        s.tri(sub(mid, w), add(mid, w), end, tone);
      }
    });
    s.as(FINISH.brass, () => s.hoop(add(knot, [0, -0.04, 0]), [0, 1, 0], 0.085, 0.02, 4, near ? 14 : 6, s.tone(KIND.metal, 1.2)));
  });
}

/** What time has done: a crack held by bow-shaped staples, and a riveted patch on the barrel. */
function drumRepairs(s, L, radius) {
  if (!s.near || L.age <= 0.15) return;
  const side = 1;
  const onFace = (q, a, lift) => {
    const f = faceRelief(q, a, L.order > 0.45 ? 12 : 14);
    return round(side * (DRUM.half + f.rise + 0.05 * (1 - q * q) + lift), q * DRUM.face, a);
  };
  // The crack runs in from the rim; it gives with the skin.
  const path = [];
  let a = 2.25,
    q = 0.985;
  while (q > 1 - 0.55 * L.age) {
    path.push([q, a]);
    q -= 0.045;
    a += s.r.in(-0.05, 0.05);
  }
  const free = (point, make) => {
    s.flex = side * (1 - point ** 2);
    make();
    s.flex = 0;
  };
  s.as(FINISH.soot, () => {
    for (let k = 0; k + 1 < path.length; k++)
      free(path[k][0], () => s.pipe([onFace(...path[k], 0.004), onFace(...path[k + 1], 0.004)], 0.016 * (k / path.length < 0.5 ? 1 : 0.6), 4, [KIND.glass, 0.1, 0.5]));
  });
  // Bow-shaped clamps of brass hold the two lips together.
  s.as(FINISH.brass, () => {
    for (let k = 1; k + 1 < path.length; k += 2) {
      const [pq, pa] = path[k],
        across = 0.11 / (pq * DRUM.face),
        along = 0.055;
      free(pq, () => {
        const corner = (da, dq) => onFace(pq + dq, pa + da, 0.022),
          neck = [corner(0, -along * 0.12), corner(0, along * 0.12)];
        for (const d of [-1, 1]) {
          const q = [neck[0], corner(d * across, -along / 2), corner(d * across, along / 2), neck[1]];
          s.quad(d > 0 ? q : [...q].reverse(), s.tone(KIND.metal, 1.1));
          s.rivet(corner(d * across * 0.7, 0), [side, 0, 0], 0.022, s.tone(KIND.metal, 1.2));
        }
      });
    }
  });
  // A patch of newer metal over a split in the barrel.
  const patch = (u, v) => round(mix(-1.0, -0.45, v), radius(mix(-1.0, -0.45, v)) + 0.035, mix(-0.85, -0.45, u));
  s.as(FINISH.iron, () => {
    s.grid(span(8), span(6), patch, () => [KIND.metal, 0.95, 0.7], { flip: true });
    for (let k = 0; k <= 5; k++)
      for (const [u, v] of [[k / 5, 0.07], [k / 5, 0.93], [0.07, k / 5], [0.93, k / 5]]) {
        const p = patch(u, v);
        s.rivet(p, unit([0, p[1] - DRUM.R, p[2]]), 0.028, [KIND.metal, 1.25, 0.6]);
      }
  });
}

/** The great drum. size: its height, which is also how far across it is. */
export function drum(r, laws, { size = 4.6, detail = 1 } = {}) {
  const L = lawsOf(laws),
    s = new Rig(r, L, detail),
    k = size / (DRUM.R * 2);
  const tassel = heroPaint(r, L).map((v) => Math.min(1, v * 1.5));
  s.within(PLACE.scale(k), () => {
    const roller = s.newBone('drum', 'root', s.world([0, DRUM.R, 0]), { roll: DRUM.R * k });
    s.on(roller, () => {
      for (const side of [1, -1]) {
        drumFace(s, L, side);
        drumHoop(s, L, side);
      }
      const radius = drumBarrel(s, L);
      drumBands(s, radius, L);
      drumRopes(s, L);
      drumRepairs(s, L, radius);
    });
    // The handles are drawn after, because each has a part of its own riding on the drum.
    const radius = (x) => 1.86 + (0.2 + 0.14 * (L.gravity - 0.5)) * Math.cos((x / DRUM.half) * 1.35);
    for (let h = 0; h < 4; h++) s.on(roller, () => drumHandle(s, L, radius, (h / 4) * TAU + 0.4, h));
  });
  return deliver(s, 'drum', {
    length: size,
    colours: { cloth: tassel },
    spark: [1.0, 0.62, 0.18],
    skin: { y: DRUM.R * k, radius: DRUM.face * k, faces: DRUM.half * k },
  });
}

// ============================================================================================== how they move
// One small function per way of moving. Each gives the turn and shift of a part about its pivot; parts ride on their parents.

const rotX = (a) => PLACE.tilt(a);
const rotY = (a) => PLACE.turn(a);
const rotZ = (a) => [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1, 0, 0, 0];
function rotAbout(axis, a) {
  const [x, y, z] = unit(axis),
    c = Math.cos(a),
    s = Math.sin(a),
    k = 1 - c;
  return [c + x * x * k, x * y * k + z * s, x * z * k - y * s, x * y * k - z * s, c + y * y * k, y * z * k + x * s, x * z * k + y * s, y * z * k - x * s, c + z * z * k, 0, 0, 0];
}
/** Turn about a pivot, then shift. */
const about = (pivot, turn, shift = [0, 0, 0]) =>
  PLACE.join(PLACE.at(...add(pivot, shift)), PLACE.join(turn, PLACE.at(-pivot[0], -pivot[1], -pivot[2])));
const STILL = PLACE.at(0, 0, 0);
const apply = (m, p) => [0, 1, 2].map((c) => m[c] * p[0] + m[3 + c] * p[1] + m[6 + c] * p[2] + m[9 + c]);

/** Lay a vehicle on a line by its two bogies: the place between them and the way it then points. */
function onLine(path, z, half) {
  const a = path(z + half),
    b = path(z - half);
  return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], yaw: Math.atan2(a[0] - b[0], 2 * half) };
}

/** Where a foot is in its stride: up to `duty` it stands, and slides back under the body exactly as fast as the body goes on. */
function footfall(cycle, stride, duty = 0.64) {
  const p = cycle - Math.floor(cycle),
    reach = (stride * duty) / 2;
  if (p < duty) return { z: reach - p * stride, y: 0, toe: 0 };
  const q = (p - duty) / (1 - duty),
    q2 = q * q,
    q3 = q2 * q,
    // It leaves and lands at the speed of the ground, so there is no jerk at either end.
    ground = -(1 - duty) / duty,
    way = (q3 - 2 * q2 + q) * ground + (-2 * q3 + 3 * q2) + (q3 - q2) * ground;
  return { z: -reach + way * stride * duty, y: Math.sin(q * Math.PI), toe: Math.sin(q * TAU) * -0.28 };
}

/** The knee of a leg in the plane it swings in ([y, z] pairs), bent backwards. */
function bendLeg(hip, ankle, thigh, shin) {
  const dy = ankle[0] - hip[0],
    dz = ankle[1] - hip[1],
    d = clamp(Math.hypot(dy, dz), Math.abs(thigh - shin) + 1e-3, thigh + shin - 1e-3);
  const aim = Math.atan2(dz, dy),
    open = Math.acos(clamp((thigh * thigh + d * d - shin * shin) / (2 * thigh * d), -1, 1));
  const t = Math.sin(aim + open) < Math.sin(aim - open) ? aim + open : aim - open;
  return [hip[0] + Math.cos(t) * thigh, hip[1] + Math.sin(t) * thigh];
}
/** The slope from one [y, z] point to another, measured from straight up towards the front. */
const angleOf = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
const flat = (p) => [p[1], p[2]];
/** Put the part whose pivot was at `from` with that pivot at `to`, turned. */
const put = (from, turn, to) => PLACE.join(PLACE.at(...to), PLACE.join(turn, PLACE.at(-from[0], -from[1], -from[2])));

/** Both legs of the walker: where each bone must be for the feet to stay put while the body passes over them. */
function walkerLegs(m, cycle, march, drop, sway) {
  const out = {};
  const pivot = (name) => m.bones.find((b) => b.name === name).pivot;
  for (const side of [1, -1]) {
    const S = side > 0 ? 'L' : 'R',
      hip0 = pivot('thigh' + S),
      knee0 = pivot('shin' + S),
      ankle0 = pivot('foot' + S);
    const step = footfall(cycle + (side > 0 ? 0 : 0.5), m.stride);
    const ankle = [ankle0[0], ankle0[1] + step.y * 0.6 * m.scale * march, ankle0[2] + step.z * march];
    const hip = [hip0[0] + sway, hip0[1] + drop, hip0[2]];
    const thigh = Math.hypot(knee0[1] - hip0[1], knee0[2] - hip0[2]),
      shin = Math.hypot(ankle0[1] - knee0[1], ankle0[2] - knee0[2]);
    const knee = bendLeg(flat(hip), flat(ankle), thigh, shin);
    out['thigh' + S] = put(hip0, rotX(wrap(angleOf(flat(hip), knee) - angleOf(flat(hip0), flat(knee0)))), hip);
    out['shin' + S] = put(knee0, rotX(wrap(angleOf(knee, flat(ankle)) - angleOf(flat(knee0), flat(ankle0)))), [knee0[0] + sway * 0.5, knee[0], knee[1]]);
    out['foot' + S] = put(ankle0, rotX(-step.toe * march), ankle);
  }
  return out;
}

/** How the upper body of the walker moves. */
function walkerUpper(b, { time, kick, look, open, march, cycle, wave }) {
  if (b.torso)
    return about(b.pivot, PLACE.join(rotX(0.012 * Math.sin(time * 1.3) + march * 0.035 * Math.cos(cycle * 2 * TAU) + kick * 0.07), PLACE.join(rotY(-0.09 * march * wave), rotZ(-0.035 * march * wave))));
  if (b.head) return about(b.pivot, PLACE.join(rotY(look[0] + 0.06 * march * wave), rotX(-look[1] - kick * 0.08 + 0.018 * Math.sin(time * 0.9))));
  if (b.lid) return about(b.pivot, rotX(b.lid * (1 - clamp(open)) * 1.12));
  if (b.arm) return about(b.pivot, PLACE.join(rotX(b.arm * 0.26 * march * wave - kick * 0.16), rotZ(b.arm * kick * 0.07)));
  if (b.fore) return about(b.pivot, rotX(march * (b.fore * 0.14 * wave - 0.08) - kick * 0.24));
  if (b.hand) return about(b.pivot, rotX(Math.min(1, time) * 0.1 * Math.sin(time * 1.7 + b.hand) + (b.hand < 0 ? march * 0.22 * Math.sin(cycle * TAU - 0.9) : 0)));
  if (b.vine !== undefined)
    {
    const alive = Math.min(1, time);
    return about(b.pivot, PLACE.join(rotZ(alive * 0.07 * Math.sin(time * 2.1 + b.vine * 2)), rotX(march * 0.16 * (Math.sin(cycle * 2 * TAU + b.vine) - Math.sin(b.vine) * (1 - alive)) + alive * 0.05 * Math.sin(time * 1.6 + b.vine))));
  }
  if (b.sapling) return about(b.pivot, PLACE.join(rotZ(0.035 * Math.sin(time * 1.9) + 0.03 * march * wave), rotX(0.03 * Math.sin(time * 2.6) + 0.05 * kick)));
  return STILL;
}

/**
 * How far a struck skin stands out at (u, v), in radii from the middle of the face. A strike: { u, v, age, force, face }. The wave
 * runs out from where it was hit and dies; `dress` works out the very same thing in the graphics card.
 */
export function skinPush(u, v, face, strikes = []) {
  let push = 0;
  for (const h of strikes) {
    if ((h.face || 1) !== face) continue;
    const d = Math.hypot(u - (h.u || 0), v - (h.v || 0)),
      front = smooth(0, 0.18, h.age * 2.4 - d);
    push += h.force * Math.exp(-h.age * 3.2) * Math.exp(-d * 1.3) * Math.cos(d * 14 - h.age * 26) * front;
  }
  return push;
}
/** How deep a skin goes when struck with force 1, in radii. */
const GIVE = 0.075;

const MOVES = {
  track: () => () => STILL,
  drum(m, state) {
    const { travel = 0, time = 0, kick = 0, swing = 0 } = state;
    const turn = travel / m.bones[1].roll;
    return (b) => {
      if (b.roll) return about(b.pivot, rotX(turn));
      if (b.tassel !== undefined) {
        // Carried round by the drum, it stays hanging: undo the roll of its parent and add its own swing.
        const alive = Math.min(1, time),
          sway = alive * 0.12 * Math.sin(time * 2.3 + b.tassel * 3) + swing + kick * 0.25 * Math.sin(b.tassel * 5 + 1) + 0.14 * (Math.sin(turn * 2 + b.tassel) - Math.sin(b.tassel));
        return about(b.pivot, PLACE.join(rotX(-turn), PLACE.join(rotX(sway), rotZ(alive * 0.06 * Math.sin(time * 1.7 + b.tassel)))));
      }
      return STILL;
    };
  },
  walker(m, state) {
    const { travel = 0, time = 0, kick = 0, look = [0, 0], open = 1 } = state;
    const march = state.march ?? (state.travel === undefined ? 0 : 1);
    const cycle = travel / m.stride,
      wave = Math.sin(cycle * TAU);
    // The body dips twice a stride and leans over whichever foot bears it.
    const drop = march * m.scale * (-0.1 - 0.075 * Math.cos(cycle * 2 * TAU)) - kick * 0.12 * m.scale,
      sway = march * 0.16 * m.scale * Math.sin(cycle * TAU + 0.35);
    const legs = walkerLegs(m, cycle, march, drop, sway),
      upper = { time, kick, look, open, march, cycle, wave };
    return (b) => {
      if (b.pelvis) return PLACE.join(PLACE.at(sway, drop, 0), about(b.pivot, rotY(0.06 * march * wave)));
      if (b.part) return legs[b.name];
      if (b.strut) {
        // A strut runs from a point on one bone to a point on the other: aim it, and hang it where its own end now is.
        const own = apply(legs[m.bones[b.from].name], b.pivot),
          far = apply(legs[m.bones[b.to].name], b.other);
        const swing = wrap(angleOf(flat(own), flat(far)) - angleOf(flat(b.pivot), flat(b.other)));
        return put(b.pivot, rotX(swing), own);
      }
      return walkerUpper(b, upper);
    };
  },

  train(m, state) {
    const { travel = 0, time = 0, kick = 0, path = null, beat = 0 } = state;
    const turn = travel / DRIVER;
    const yaws = [];
    return (b, i) => {
      if (b.vehicle) {
        // Each rocks a little on the joints of the rails, out of step with the next.
        const rock = 0.004 * Math.sin(travel * 0.9 + i * 2.1) * Math.sin(travel * 0.37 + i),
          hop = 0.014 * kick * Math.sin(i * 1.7 + 1);
        const line = path ? onLine(path, b.z, b.half) : { at: [0, 0], yaw: 0 };
        yaws[i] = line.yaw;
        return PLACE.join(PLACE.at(line.at[0], line.at[1] + Math.abs(hop), b.z), PLACE.join(rotY(line.yaw), PLACE.join(rotZ(rock), PLACE.at(0, 0, -b.z))));
      }
      if (b.bogie) return path ? about(b.pivot, rotY(path(b.z)[2] - (yaws[b.parent] || 0))) : STILL;
      if (b.roll) return about(b.pivot, rotX(travel / b.roll));
      // The rods follow the crank pins exactly: the coupling rod only shifts, the main rod also swings.
      if (b.couple !== undefined) {
        const [y0, z0] = pin(DRIVER, 0, b.couple),
          [y1, z1] = pin(DRIVER, 0, b.couple + turn);
        return PLACE.at(0, y1 - y0, z1 - z0);
      }
      if (b.slide !== undefined || b.drive !== undefined) {
        const phase = b.slide ?? b.drive;
        const reach = (a) => {
          const [y, z] = pin(DRIVER, DRIVERS[1], phase + a);
          return { y, z, head: z + Math.sqrt(b.long * b.long - (y - CROSSHEAD) ** 2) };
        };
        const was = reach(0),
          now = reach(turn);
        if (b.slide !== undefined) return PLACE.at(0, 0, now.head - was.head);
        // Both ends are known, so the rod's slope is too.
        const slope = (p) => Math.atan2(p.y - CROSSHEAD, p.head - p.z);
        // The pivot is the crosshead end, which only slides.
        return about(b.pivot, rotX(slope(now) - slope(was)), [0, 0, now.head - was.head]);
      }
      if (b.bell) return about(b.pivot, rotX(0.55 * kick * Math.sin(beat * Math.PI) + 0.12 * Math.sin(time * 3.1)));
      if (b.ribbon) return about(b.pivot, PLACE.join(rotY(0.22 * Math.sin(time * 5.3)), rotX(0.12 * Math.sin(time * 7.9) - 0.1 * kick)));
      return STILL;
    };
  },
  car(m, state) {
    const { travel = 0, time = 0, kick = 0, steer = 0, speed = 0, beat = 0 } = state;
    return (b) => {
      if (b.roll) return about(b.pivot, rotX(travel / b.roll));
      if (b.steer) return about(b.pivot, rotY(steer));
      if (b.role === 'body') {
        // On its springs: it dips on a hard beat and leans out of a turn.
        const road = Math.min(1, speed / 10);
        const y = -0.05 * kick + 0.008 * road * Math.sin(time * 14.3) * Math.sin(time * 5.1);
        return about(b.pivot, PLACE.join(rotX(-0.018 * kick + 0.004 * road * Math.sin(time * 9.7)), rotZ(steer * 0.12 + 0.005 * road * Math.sin(time * 6.3))), [0, y, 0]);
      }
      if (b.whip !== undefined)
        {
        const alive = Math.min(1, time);
        return about(b.pivot, PLACE.join(rotX(-Math.min(0.2, speed * 0.008) - alive * 0.05 * Math.sin(time * 8.5 - b.whip * 1.4) - kick * 0.09), rotZ(alive * 0.04 * Math.sin(time * 6.1 - b.whip))));
      }
      if (b.swing) return about(b.pivot, PLACE.join(rotZ(0.22 * Math.sin(time * 3.4) - steer * 0.8), rotX(0.12 * Math.sin(time * 2.7) + kick * 0.2)));
      if (b.wipe) {
        return about(b.pivot, rotAbout(b.axis, (0.5 - 0.5 * Math.cos(beat * Math.PI)) * 1.35 * (state.wipers ?? 1)));
      }
      return STILL;
    };
  },
};

/**
 * One matrix per bone (column major, 16 numbers each, ready for a uniform array or THREE.Matrix4.fromArray). They move rest corners in
 * the hero's own space; where the whole hero stands in the world is the renderer's business.
 *   travel  metres covered along the ground: wheels and legs follow it exactly, so nothing slides
 *   time    seconds       beat  beats since the start       kick  0..1, the pulse of the drums now       speed  metres a second
 *   steer   radians (car)         look  [yaw, pitch] and open 0..1 (the walker's head and eye)
 *   path    (z) => [x, y, heading]: a line for the train to follow       swing, strikes: see the drum
 */
export function pose(machine, state = {}) {
  const move = MOVES[machine.kind](machine, state);
  const world = [];
  const out = new Float32Array(machine.bones.length * 16);
  machine.bones.forEach((b, i) => {
    const local = move(b, i);
    world[i] = b.parent >= 0 ? PLACE.join(world[b.parent], local) : local;
    const m = world[i],
      o = i * 16;
    for (let c = 0; c < 4; c++) {
      out[o + c * 4] = m[c * 3];
      out[o + c * 4 + 1] = m[c * 3 + 1];
      out[o + c * 4 + 2] = m[c * 3 + 2];
      out[o + c * 4 + 3] = c === 3 ? 1 : 0;
    }
  });
  return out;
}
const boneMatrix = (matrices, i) => [0, 1, 2, 3].flatMap((c) => [matrices[i * 16 + c * 4], matrices[i * 16 + c * 4 + 1], matrices[i * 16 + c * 4 + 2]]);

/** The same motion worked out here, for pictures, tests and anything that must know where a corner is. */
export function posed(machine, matrices, strikes = []) {
  const position = new Float32Array(machine.position.length),
    normal = new Float32Array(machine.normal.length);
  const cache = machine.bones.map((_, i) => boneMatrix(matrices, i));
  for (let k = 0; k < machine.position.length / 3; k++) {
    let p = machine.position.subarray(k * 3, k * 3 + 3);
    const m = cache[machine.rig[k * 4]],
      n = machine.normal.subarray(k * 3, k * 3 + 3);
    let x = p[0];
    const flex = machine.rig[k * 4 + 2];
    if (flex && machine.skin) {
      const u = p[2] / machine.skin.radius,
        v = (p[1] - machine.skin.y) / machine.skin.radius,
        face = Math.sign(flex);
      x += skinPush(u, v, face, strikes) * flex * machine.skin.radius * GIVE;
    }
    p = [x, p[1], p[2]];
    for (let c = 0; c < 3; c++) {
      position[k * 3 + c] = m[c] * p[0] + m[3 + c] * p[1] + m[6 + c] * p[2] + m[9 + c];
      normal[k * 3 + c] = m[c] * n[0] + m[3 + c] * n[1] + m[6 + c] * n[2];
    }
  }
  return { ...machine, position, normal };
}
/** Where the hero's own lamps are now. */
export function lightsAt(machine, matrices) {
  return machine.lights.map((p, i) => apply(boneMatrix(matrices, machine.lightBone[i]), p));
}

// ============================================================================================== the look
// The plain material knows six kinds of matter. A hero is seen very close and needs more: paint over rust, chrome, bronze that turns
// gold where it is struck. Everything from the drawing library is handed in, so this file stays usable without it.

/** colour, roughness | metalness, how readily it rusts, how readily edges chip bare, unevenness */
const SURFACES = {
  plain: [[0.2, 0.19, 0.18], 0.85, 0, 0, 0, 0.3],
  paint: [[0.2, 0.02, 0.02], 0.26, 0.08, 0.55, 0.8, 0.16],
  primer: [[0.085, 0.082, 0.074], 0.82, 0, 1, 0.9, 0.55],
  chrome: [[0.72, 0.7, 0.68], 0.14, 1, 0.3, 0, 0.12],
  rubber: [[0.028, 0.028, 0.03], 0.72, 0, 0, 0, 0.4],
  whitewall: [[0.55, 0.5, 0.4], 0.6, 0, 0, 0, 0.35],
  bronze: [[0.42, 0.19, 0.05], 0.36, 0.95, 0, 0.6, 0.55],
  gold: [[1.0, 0.66, 0.22], 0.24, 1, 0, 0, 0.3],
  verdigris: [[0.07, 0.2, 0.16], 0.78, 0.2, 0, 0, 0.6],
  brass: [[0.62, 0.43, 0.15], 0.28, 1, 0.1, 0.3, 0.3],
  iron: [[0.045, 0.043, 0.046], 0.46, 0.75, 0.6, 0.6, 0.35],
  wood: [[0.2, 0.095, 0.038], 0.6, 0, 0, 0.3, 0.6],
  leather: [[0.14, 0.055, 0.024], 0.52, 0, 0, 0.5, 0.5],
  cloth: [[0.5, 0.05, 0.03], 0.9, 0, 0, 0, 0.3],
  enamel: [[0.42, 0.36, 0.22], 0.48, 0.15, 0.85, 1, 0.3],
  rust: [[0.2, 0.072, 0.024], 0.82, 0.35, 0, 0.3, 0.8],
  moss: [[0.072, 0.13, 0.022], 0.95, 0, 0, 0, 0.85],
  eye: [[0.02, 0.02, 0.02], 0.1, 0, 0, 0, 0],
  tail: [[0.12, 0.01, 0.008], 0.15, 0, 0, 0, 0],
  soot: [[0.01, 0.009, 0.009], 0.9, 0, 0, 0, 0.3],
  livery: [[0.02, 0.09, 0.07], 0.34, 0.2, 0.5, 0.8, 0.22],
  cream: [[0.62, 0.55, 0.38], 0.55, 0, 0.2, 0.3, 0.3],
  coal: [[0.014, 0.014, 0.017], 0.3, 0.2, 0, 0, 0.3],
  leaf: [[0.11, 0.2, 0.035], 0.6, 0, 0, 0, 0.7],
  lamp: [[0.05, 0.04, 0.02], 0.2, 0, 0, 0, 0],
  rope: [[0.46, 0.25, 0.085], 0.92, 0, 0, 0, 0.6],
};
/** The matter a part has if it was given none: by tone kind (stone, metal, lit, glass, lamp, growth, skin). */
const BY_KIND = ['plain', 'iron', 'lamp', 'eye', 'lamp', 'moss', 'leather'];

export const STRIKES = 8;

/**
 * The geometry and the one material of a hero.
 *   kit     { THREE: the drawing library, noiseAt: from draw/noise.js, matter: from draw/matter.js (its uniforms are shared, optional) }
 * Returns { geometry, material, position, positionWas, set(matrices), strike(list), colour(name, rgb) }. Call set() once a frame
 * with what pose() gave; positionWas holds the frame before, for motion blur, as the whale does with its beat.
 */
export function dress(machine, { THREE, noiseAt, matter = null }) {
  const T = THREE.TSL;
  const { uniform, uniformArray, attribute, varying, vec2, vec3, vec4, float, mix, smoothstep, step, clamp, max, abs, floor, fract, sin, cos, exp, length, int, select } = T;
  const count = machine.bones.length;
  const identity = () => Array.from({ length: count }, () => new THREE.Matrix4());
  const now = uniformArray(identity(), 'mat4'),
    was = uniformArray(identity(), 'mat4');

  const names = Object.keys(FINISH),
    first = new Array(names.length),
    second = new Array(names.length);
  for (const name of names) {
    const [c, rough, metal, rusty, chips, uneven] = SURFACES[name];
    first[FINISH[name]] = new THREE.Vector4(c[0], c[1], c[2], rough);
    second[FINISH[name]] = new THREE.Vector4(metal, rusty, chips, uneven);
  }
  const colourOf = (name, rgb) => first[FINISH[name]].set(rgb[0], rgb[1], rgb[2], first[FINISH[name]].w);
  for (const [name, rgb] of Object.entries(machine.colours || {})) colourOf(name, rgb);
  const surface = uniformArray(first, 'vec4'),
    surface2 = uniformArray(second, 'vec4'),
    kinds = uniformArray(BY_KIND.map((n) => FINISH[n]), 'float');

  const age = matter ? matter.age : uniform(0.5),
    wet = matter ? matter.wet : uniform(0.45),
    glow = matter ? matter.glow : uniform(6),
    time = matter ? matter.time : uniform(0),
    spark = uniform(new THREE.Vector3(1, 0.55, 0.2));
  if (machine.spark) spark.value.set(...machine.spark);

  // Skins that are struck: (across, up) on the face in radii, seconds since, force. The sign of force says which face.
  const hits = uniformArray(Array.from({ length: STRIKES }, () => new THREE.Vector4(0, 0, 99, 0)), 'vec4');
  const rig = attribute('rig', 'vec4'),
    tone = attribute('tone', 'vec4'),
    rest = T.positionGeometry;
  const struck = machine.skin; // { y, radius } of the faces that give
  const ripple = () => {
    if (!struck) return { push: vec3(0), tilt: vec3(0), flare: float(0) };
    const q = vec3(0, rest.y.sub(struck.y), rest.z).div(struck.radius),
      face = rig.z.sign();
    // The height of the wave at a spot (across, up) on this face, and the gold that flares there.
    const wave = (at, gold) => {
      let push = float(0);
      for (let i = 0; i < STRIKES; i++) {
        const h = hits.element(i),
          force = abs(h.w).mul(step(0, h.w.mul(face))),
          d = length(at.sub(h.xy)),
          front = smoothstep(0.0, 0.18, h.z.mul(2.4).sub(d));
        push = push.add(force.mul(exp(h.z.mul(-3.2))).mul(exp(d.mul(-1.3))).mul(cos(d.mul(14).sub(h.z.mul(26)))).mul(front));
        if (gold) {
          const spot = exp(d.mul(d).mul(-26)).mul(exp(h.z.mul(-2.6))),
            ring = exp(d.sub(h.z.mul(1.5)).mul(9).pow(2).negate()).mul(exp(h.z.mul(-2.2)));
          gold.value = gold.value.add(force.mul(spot.add(ring.mul(0.45))));
        }
      }
      return push;
    };
    const flare = { value: float(0) },
      at = vec3(q.z, q.y, 0).xy,
      e = 0.04;
    const here = wave(at, flare),
      free = abs(rig.z).mul(GIVE);
    // The slope of the wave tips the light, which is what makes it seen.
    const slope = vec3(0, wave(at.add(vec2(0, e)), null).sub(here), wave(at.add(vec2(e, 0)), null).sub(here)).mul(free.div(e)).negate();
    const skinOnly = step(0.0005, abs(rig.z));
    return { push: vec3(face.mul(here).mul(free).mul(struck.radius), 0, 0), tilt: slope.mul(skinOnly), flare: flare.value.mul(skinOnly) };
  };
  const skin = ripple();
  const move = (bones) => {
    const M = bones.element(int(rig.x.add(0.5)));
    return { p: M.mul(vec4(rest.add(skin.push), 1)).xyz, n: M.mul(vec4(T.normalGeometry.add(skin.tilt), 0)).xyz.normalize() };
  };
  const moved = move(now);
  const position = moved.p,
    positionWas = move(was).p;

  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  m.positionNode = T.Fn(() => {
    T.normalLocal.assign(moved.n);
    return position;
  })();

  // Which surface this is.
  const given = varying(rig.y),
    t = varying(tone),
    kind = int(floor(t.x.add(0.5)));
  const which = int(floor(select(given.greaterThan(0.5), given, kinds.element(kind)).add(0.5)));
  const is = (name) => step(abs(float(which).sub(FINISH[name])), 0.25);
  const S = surface.element(which),
    U = surface2.element(which);
  const shade = t.y,
    luck = t.z,
    open = clamp(shade, 0, 1);
  // Marks belong to the parts: they are looked up where each corner was built.
  const p = varying(rest),
    nw = varying(moved.n).normalize();
  const broad = noiseAt(p.mul(0.55)).r,
    fine = noiseAt(p.mul(3.7)).g,
    grit = noiseAt(p.mul(19)).b,
    runs = noiseAt(vec3(p.x.mul(5), p.y.mul(0.35), p.z.mul(5))).a,
    wall = abs(nw.y).oneMinus();

  const base = S.xyz.mul(luck.mul(0.24).add(0.88)).mul(fine.sub(0.5).mul(U.w).mul(1.2).add(1)).mul(grit.sub(0.5).mul(U.w).mul(0.6).add(1));
  const dirt = clamp(open.oneMinus().mul(0.95).add(smoothstep(0.52, 0.75, runs).mul(wall).mul(0.6)).add(broad.sub(0.5).mul(0.8)), 0, 1).mul(age);
  const low = smoothstep(1.3, 0.1, p.y).mul(0.14);
  const rusty = smoothstep(0.66, 0.8, broad.mul(0.62).add(fine.mul(0.42)).add(low).add(open.oneMinus().mul(0.12))).mul(age).mul(U.y);
  const rustColour = vec3(0.23, 0.078, 0.022).mul(grit.mul(1.3).add(0.35));
  let colour = mix(base, rustColour, rusty);
  // Runs of rust below the worst places.
  colour = mix(colour, colour.mul(vec3(1.25, 0.72, 0.45)), smoothstep(0.58, 0.72, runs).mul(wall).mul(U.y).mul(age).mul(0.55));
  colour = mix(colour, colour.mul(vec3(0.3, 0.27, 0.23)), dirt.mul(0.8));
  const chips = clamp(shade.sub(1).mul(3.6), 0, 1).mul(smoothstep(0.42, 0.62, fine.add(age.mul(0.12)))).mul(U.z);
  const bare = mix(vec3(0.3, 0.27, 0.23), S.xyz.mul(2.2).add(0.05), is('bronze'));
  colour = mix(colour, bare, chips.mul(age.mul(0.7).add(0.2)));
  // Bronze goes green where hands and weather do not reach.
  const patina = smoothstep(0.56, 0.8, broad.mul(0.5).add(fine.mul(0.35)).add(open.oneMinus().mul(0.8))).mul(is('bronze')).mul(age.mul(0.85).add(0.1));
  colour = mix(colour, vec3(0.055, 0.19, 0.155).mul(grit.mul(0.9).add(0.55)), patina);
  m.colorNode = colour.mul(open.mul(0.6).add(0.4));

  const slick = wet.mul(smoothstep(0.3, 0.7, broad).mul(0.5).add(0.5));
  const soft = max(max(is('moss'), is('cloth')), max(is('soot'), is('leaf'))).oneMinus();
  m.roughnessNode = clamp(S.w.add(fine.sub(0.5).mul(0.22)).add(dirt.mul(0.2)).add(rusty.mul(0.45)).add(patina.mul(0.4)).sub(chips.mul(0.12)).sub(slick.mul(0.3).mul(soft)), 0.06, 1);
  m.metalnessNode = U.x.mul(rusty.oneMinus()).mul(patina.mul(0.85).oneMinus()).mul(dirt.mul(0.45).oneMinus());

  // Unevenness of the surface: hardly any on lacquer, a lot on rust and moss.
  const rough = mix(mix(float(0.05), float(0.3), age), float(0.75), max(max(rusty, is('rust')), is('moss'))).add(is('bronze').mul(0.12)).add(is('rubber').mul(0.15));
  const bumps = noiseAt(p.mul(11)).rgb.sub(0.5).mul(rough).add(noiseAt(p.mul(1.9)).rgb.sub(0.5).mul(age.mul(0.14).add(0.03)));
  const local = varying(moved.n).add(bumps).normalize();
  m.normalNode = T.transformNormalToView(local).mul(T.faceDirection);

  // Lacquer, chrome and bronze are nothing without something to mirror. Rather than a picture of the surroundings, the sky is worked
  // out: ground below, a bright band at the horizon, the sky above, and one broad light. The renderer sets these from its own air.
  const c3 = (r, g, b) => uniform(new THREE.Vector3(r, g, b));
  const sky = { top: c3(0.16, 0.24, 0.42), level: c3(0.55, 0.52, 0.55), low: c3(0.05, 0.045, 0.045), key: c3(0.5, 0.65, 0.55), shine: c3(1.6, 1.35, 1.05) };
  const seen = T.positionWorld.sub(T.cameraPosition).normalize(),
    facing = T.modelWorldMatrix.mul(vec4(local, 0)).xyz.normalize(),
    out = facing.mul(T.dot(seen, facing).sign().negate());
  const back = T.reflect(seen, out).add(noiseAt(p.mul(2.3)).rgb.sub(0.5).mul(m.roughnessNode).mul(0.35)).normalize();
  const soft_ = m.roughnessNode;
  // Things stand about: patches of dark and light in what is mirrored, which is what tells chrome from white paint.
  const things = noiseAt(back.mul(3.1).add(vec3(0.3, 0.7, 0.1))).a.sub(0.5).mul(soft_.oneMinus().mul(2.4)).add(1).max(0.1);
  const around = mix(
    mix(sky.low, sky.level, smoothstep(soft_.mul(-0.6).sub(0.12), soft_.mul(0.4).add(0.03), back.y)),
    sky.top,
    smoothstep(0.02, soft_.add(0.55), back.y),
  ).mul(things).add(sky.shine.mul(T.pow(max(T.dot(back, sky.key.normalize()), 0), mix(float(90), float(3), soft_)).mul(mix(float(1.6), float(0.12), soft_))));
  const f0 = mix(vec3(0.04), m.colorNode, m.metalnessNode),
    glance = T.pow(clamp(T.dot(seen.negate(), out), 0, 1).oneMinus(), 5),
    gleam = max(soft_.oneMinus(), 0.12).mul(glance).mul(soft_.oneMinus()),
    mirrored = f0.mul(soft_.oneMinus().mul(0.75).add(0.25)).add(gleam).mul(around).mul(open.mul(0.75).add(0.25)).mul(smoothstep(0.95, 0.68, soft_).mul(0.85).add(0.15));

  // Lights: lamps, the eye, red tail glass, windows with a life behind them, and gold where a skin was just struck.
  const warm = vec3(1.0, 0.6, 0.26);
  const inside = noiseAt(p.mul(vec3(2.2, 1.3, 2.2))).a.sub(0.5).mul(2.4).add(0.66).clamp(0.12, 1.15);
  const lit = step(abs(float(kind).sub(KIND.lit)), 0.25).mul(step(fract(luck.mul(97.31)), 0.72));
  const windows = warm.mul(vec3(1, 0.96, 0.9)).mul(lit).mul(inside.mul(inside)).mul(fract(luck.mul(57.9)).mul(0.6).add(0.45)).mul(glow.mul(0.3));
  const lamps = warm.mul(vec3(1.0, 1.12, 1.25)).mul(is('lamp').mul(step(abs(float(kind).sub(KIND.lamp)), 0.25))).mul(glow).mul(shade);
  const eye = spark.mul(is('eye').mul(step(abs(float(kind).sub(KIND.lamp)), 0.25))).mul(glow.mul(0.6)).mul(shade.mul(shade).mul(shade));
  const tails = vec3(1.0, 0.05, 0.02).mul(is('tail')).mul(glow.mul(0.45));
  const flare = vec3(1.0, 0.56, 0.12).mul(varying(skin.flare)).mul(glow.mul(0.2));
  m.emissiveNode = windows.add(lamps).add(eye).add(tails).add(flare).add(mirrored);

  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['tone', 4], ['rig', 4]]) geometry.setAttribute(name, new THREE.BufferAttribute(machine[name], size));
  geometry.setIndex(new THREE.BufferAttribute(machine.index, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();

  return {
    geometry,
    material: m,
    position,
    positionWas,
    spark: spark.value,
    /** What shines and mirrors: { top, level, low, key, shine }, each a Vector3 uniform. Set from the air of the place. */
    sky,
    colour: colourOf,
    set(matrices) {
      now.array.forEach((M, i) => {
        was.array[i].copy(M);
        M.fromArray(matrices, i * 16);
      });
    },
    /** list: [{ face: 1 or -1, u, v, age, force }], the newest strikes; u and v in radii of the face. */
    strike(list) {
      hits.array.forEach((h, i) => {
        const s = list[i];
        if (s) h.set(s.u || 0, s.v || 0, s.age, s.force * (s.face || 1));
        else h.set(0, 0, 99, 0);
      });
    },
  };
}
