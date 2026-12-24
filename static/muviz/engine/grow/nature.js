// What stands in places that nobody built: columns of layered stone, blades of ice, great trees, tall grass. The same rules as shape.js:
// plain numbers, the same dice give the same thing, and a far version with few faces.
import { Shape, KIND, PLACE } from './shape.js';
import { clamp, mix, smooth, TAU } from '../../voyage/maths.js';

const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise in three directions, -1 to 1. */
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j), c = f(z - k);
  const row = (q, w) => mix(hash(i, j + q, k + w), hash(i + 1, j + q, k + w), a), side = (w) => mix(row(0, w), row(1, w), b);
  return mix(side(0), side(1), c) * 2 - 1;
}

/** A column that wind and water left standing: beds of hard and soft stone, split by upright joints, broken at the top. */
export function spire(r, laws, { height = 60, width = 18, detail = 1 } = {}) {
  const s = new Shape(), seed = r.int(1, 9999), hard = laws.hardness ?? 0.5, age = laws.age ?? 0.5, nu = detail ? 88 : 18, nv = detail ? 96 : 16, waist = r.in(0.55, 0.95), lean = [r.in(-0.12, 0.12), r.in(-0.12, 0.12)], oval = r.in(0.65, 1), turn = r.in(0, TAU);
  const beds = [0]; while (beds[beds.length - 1] < 1) beds.push(beds[beds.length - 1] + r.in(0.02, 0.085)); const soft = beds.map(() => r());
  const at = (u, v) => {
    const a = u * TAU, x = Math.cos(a), z = Math.sin(a), y = v * height; let k = 0; while (k + 1 < beds.length && beds[k + 1] < v) k++;
    const inBed = (v - beds[k]) / ((beds[k + 1] ?? 1.1) - beds[k]), ledge = soft[k] * 0.16 * (0.4 + hard) * smooth(0, 0.18, inBed) * smooth(1, 0.8, inBed);
    const joints = Math.abs(noise(x * 2.4 + seed, y * 0.018, z * 2.4)) ** 0.6, broad = noise(x * 1.1, y * 0.035 + seed, z * 1.1), fine = noise(x * 7, y * 0.32, z * 7 + seed);
    const foot = 1 + 0.75 * Math.exp(-v * 9), top = smooth(1.0, 0.86 + 0.1 * broad, v), body = mix(1, waist, smooth(0, 0.45, v)) * mix(1, 0.72, smooth(0.45, 1, v));
    const R = width / 2 * foot * body * (0.80 + 0.26 * joints + 0.22 * broad + 0.06 * fine * (1 + age) - ledge) * mix(0.02, 1, Math.sqrt(top));
    return [Math.cos(a + turn) * R + lean[0] * y * v, y, Math.sin(a + turn) * R * oval + lean[1] * y * v];
  };
  s.sheet(nu, nv, (u, v) => at(1 - u, clamp(v)), (u, v) => { let k = 0; while (k + 1 < beds.length && beds[k + 1] < v) k++; const a = (1 - u) * TAU; return [KIND.stone, 0.62 + 0.5 * Math.abs(noise(Math.cos(a) * 2.4 + seed, v * height * 0.018, Math.sin(a) * 2.4)) ** 0.6 - soft[k] * 0.18, soft[k]]; });
  return s.finish();
}

/** Blades of ice pushed up out of the floor, leaning on each other. */
export function blades(r, laws, { height = 30, width = 12, detail = 1 } = {}) {
  const s = new Shape(), n = detail ? r.int(6, 10) : 4;
  for (let k = 0; k < n; k++) {
    const main = k === 0, h = height * (main ? 1 : r.in(0.25, 0.75)), w = width * (main ? 0.26 : r.in(0.09, 0.2)), a = r.in(0, TAU), off = main ? 0 : width * r.in(0.12, 0.5), tilt = main ? r.in(-0.14, 0.14) : r.in(0.12, 0.5), luck = r(), sides = r.int(5, 6), cut = r.in(0.72, 0.9);
    const place = PLACE.join(PLACE.turn(a, Math.sin(a) * off, -0.6, Math.cos(a) * off), PLACE.tilt(tilt));
    s.within(place, () => s.lathe([[w * 0.9, 0], [w, h * 0.12], [w * 0.86, h * cut], [w * 0.4, h * mix(cut, 1, 0.7)], [0, h]], sides, (j) => [KIND.stone, [0.6, 0.85, 1, 1.2, 1.3][j], luck], { smooth: false, from: r.in(0, 1) }));
  }
  return s.finish();
}

/** A great old tree: roots that grip the ground, a trunk in long folds, limbs that fork, and leaves in clouds where the light is. */
export function tree(r, laws, { height = 60, width = 5, detail = 1, leaves = 1 } = {}) {
  const s = new Shape(), seed = r.int(1, 9999), nu = detail ? 40 : 10, nv = detail ? 40 : 7, roots = r.int(5, 8), at0 = r.in(0, TAU), top = height * 0.72, sway = [r.in(-1, 1), r.in(-1, 1)].map((v) => v * height * 0.05), R0 = width / 2, bark = (shade, luck) => [KIND.stone, shade, luck];
  const middle = (v) => [sway[0] * Math.sin(v * 2.6), v * top, sway[1] * Math.sin(v * 2.1 + 0.6)], thick = (v) => R0 * mix(1, 0.34, v ** 0.8);
  s.sheet(nu, nv, (u, v) => {
    const a = (1 - u) * TAU, q = clamp(v), flare = Math.exp(-q * 13), fold = 0.5 + 0.5 * Math.cos((a - at0) * roots), c = middle(q), R = thick(q) * (1 + flare * (0.6 + 2.3 * fold ** 2) + 0.10 * noise(Math.cos(a) * 3, q * 7 + seed, Math.sin(a) * 3) + 0.06 * noise(Math.cos(a) * 9, q * 3, Math.sin(a) * 9 + seed));
    return [c[0] + Math.cos(a) * R, c[1] - 0.8, c[2] + Math.sin(a) * R];
  }, (u, v) => bark(0.7 + 0.3 * noise(u * 40, v * 6, seed), 0.3 + 0.3 * noise(u * 9, v * 3, seed)));
  const tips = [], limb = (p, dir, long, thickness, depth) => {
    const pts = [p], d = [...dir], n = detail ? 6 : 3; for (let k = 0; k < n; k++) { const last = pts[pts.length - 1]; d[0] += r.in(-0.22, 0.22); d[2] += r.in(-0.22, 0.22); d[1] += depth ? 0.10 : 0.16; const l = Math.hypot(...d); pts.push(last.map((v, i) => v + d[i] / l * long / n)); }
    s.tube(pts, (detail ? pts.map((_, k) => thickness * mix(1, 0.42, k / n)) : thickness * 0.7), detail ? (depth ? 5 : 8) : 3, bark(0.85, 0.35)); const end = pts[pts.length - 1];
    if (depth >= (detail ? 2 : 1)) { tips.push(end); return; }
    for (let k = 0, m = depth ? 2 : 3; k < m; k++) { const a = r.in(0, TAU), from = pts[Math.max(2, n - k)] || end; limb(from, [d[0] * 0.6 + Math.cos(a) * 0.8, 0.35 + r() * 0.3, d[2] * 0.6 + Math.sin(a) * 0.8], long * r.in(0.5, 0.7), thickness * 0.45, depth + 1); }
    tips.push(end);
  };
  for (let k = 0, n = r.int(6, 8); k < n; k++) { const v = mix(0.55, 1, k / (n - 1)), a = at0 + k * 2.4 + r.in(-0.3, 0.3); limb(middle(v), [Math.cos(a), 0.35 + v * 0.5, Math.sin(a)], height * r.in(0.16, 0.26), thick(v) * 0.5, 0); }
  // Leaves: small bent faces, thick at the edge of each cloud and thin inside, so that light comes through.
  const each = Math.round((detail ? 95 : 9) * leaves), big = height * (detail ? 0.013 : 0.040);
  for (const t of tips) { const cloud = height * r.in(0.055, 0.10), luck = r(); for (let k = 0; k < each; k++) { const a = r.in(0, TAU), y = r.in(-0.7, 1), q = Math.sqrt(Math.max(0, 1 - y * y)), d = cloud * (0.45 + 0.55 * Math.sqrt(r())), p = [t[0] + Math.cos(a) * q * d * 1.25, t[1] + y * d * 0.62, t[2] + Math.sin(a) * q * d * 1.25], b = r.in(0, TAU), w = big * r.in(0.6, 1.4), ex = [Math.cos(b) * w, r.in(-0.4, 0.4) * w, Math.sin(b) * w], ey = [-Math.sin(b) * w * 0.55, r.in(-0.5, 0.5) * w, Math.cos(b) * w * 0.55], tone = [KIND.growth, 0.55 + 0.45 * clamp(0.5 + y * 0.6), luck * 0.6 + r() * 0.4]; s.face([p.map((v, i) => v - ex[i]), p.map((v, i) => v + ey[i]), p.map((v, i) => v + ex[i]), p.map((v, i) => v - ey[i])], tone); } }
  return s.finish();
}

/** A patch of tall grass, bent one way by the wind that always blows here; some blades carry seed. */
export function grass(r, laws, { size = 7, detail = 1 } = {}) {
  const s = new Shape(), n = detail ? 420 : 80, wind = r.in(-0.4, 0.4);
  for (let k = 0; k < n; k++) {
    const a = r.in(0, TAU), d = Math.sqrt(r()) * size / 2, x = Math.cos(a) * d, z = Math.sin(a) * d, h = size * r.in(0.11, 0.24) * (1 - 0.35 * (d / size * 2) ** 3), w = size * (detail ? 0.0042 : 0.013) * r.in(0.7, 1.3), turn = r.in(0, TAU), bend = h * r.in(0.25, 0.6), cx = Math.cos(turn) * w, cz = Math.sin(turn) * w, dx = Math.cos(wind) * bend, dz = Math.sin(wind) * bend, luck = r();
    const at = (v) => [x + dx * v * v, h * v * (1 - 0.18 * v), z + dz * v * v], P = [0, 0.45, 0.8].map(at), tip = at(1), t = (v) => [KIND.growth, 0.35 + 0.75 * v, luck];
    s.face([[P[0][0] - cx, P[0][1], P[0][2] - cz], [P[0][0] + cx, P[0][1], P[0][2] + cz], [P[1][0] + cx * 0.8, P[1][1], P[1][2] + cz * 0.8], [P[1][0] - cx * 0.8, P[1][1], P[1][2] - cz * 0.8]], [t(0), t(0), t(0.45), t(0.45)]);
    if (detail) s.face([[P[1][0] - cx * 0.8, P[1][1], P[1][2] - cz * 0.8], [P[1][0] + cx * 0.8, P[1][1], P[1][2] + cz * 0.8], [P[2][0] + cx * 0.5, P[2][1], P[2][2] + cz * 0.5], [P[2][0] - cx * 0.5, P[2][1], P[2][2] - cz * 0.5]], [t(0.45), t(0.45), t(0.8), t(0.8)]);
    const q = detail ? P[2] : P[1], m = detail ? 0.5 : 0.8; s.face([[q[0] - cx * m, q[1], q[2] - cz * m], [q[0] + cx * m, q[1], q[2] + cz * m], tip], [t(0.8), t(0.8), t(1)]);
  }
  return s.finish();
}

/** Forms of floor that the land of stone and sand can't give. (x, z, off): off is how far from the way, sideways. */
export const FLOORS = {
  /** An ocean of clouds: heaps upon heaps, soft on top. */
  cloud: (seed) => (x, z, off) => { const heap = (w, k) => 1 - Math.abs(noise(x / w, k + seed, z / w)); return heap(95, 1) ** 2 * 17 + heap(38, 5) ** 2 * 8 + heap(15, 9) ** 2 * 2.6 + heap(6, 13) * 0.7 - 14 + smooth(40, 220, Math.abs(off)) * 9; },
  /** Open water: level; its waves are the light's work. */
  water: () => () => 0,
  /** A frozen sea: slabs that broke, froze again a little higher or lower, and were pushed up along their seams. */
  ice: (seed) => (x, z, off) => { const wx = x + noise(x / 40, seed, z / 40) * 14, wz = z + noise(x / 40, seed + 9, z / 40) * 14, slab = noise(Math.floor(wx / 26) * 1.7, seed, Math.floor(wz / 34) * 1.3), seam = Math.min(Math.abs(wx / 26 - Math.round(wx / 26)) * 26, Math.abs(wz / 34 - Math.round(wz / 34)) * 34); return slab * 0.45 + Math.exp(-seam * 0.9) * (0.8 + 1.4 * Math.max(0, noise(x / 9, seed + 3, z / 9))) * smooth(7, 20, Math.abs(off)) + noise(x / 5, seed, z / 5) * 0.06; },
};
