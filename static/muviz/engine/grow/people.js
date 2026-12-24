// People who dance in the street: small in the picture, many, and never still. A figure is ten rigid parts; `steps` says where each of
// them is at a beat, and the graphics card moves hundreds of figures by the same few answers.
import { Shape, KIND } from './shape.js';
import { mix, smooth, TAU } from '../../voyage/maths.js';

/** Parts, and the joint each hangs on: body, head, upper arms, lower arms, thighs, shins (left, right). Metres, for somebody 1.75 tall. */
export const JOINTS = [[0, 0.95, 0], [0, 1.48, 0], [0.20, 1.40, 0], [-0.20, 1.40, 0], [0.20, 1.12, 0], [-0.20, 1.12, 0], [0.10, 0.92, 0], [-0.10, 0.92, 0], [0.10, 0.50, 0], [-0.10, 0.50, 0]];
const PARENT = [-1, 0, 0, 0, 2, 3, 0, 0, 6, 7];

/** A round body along points: [x, y, z, half width, half depth] from one end to the other, closed at both. */
function flesh(s, rings, n, tone) {
  const at = (u, w0) => { const v = Math.min(1, Math.max(0, w0)), x = v * (rings.length - 1), k = Math.min(rings.length - 2, Math.floor(x)), f = smooth(0, 1, x - k), a = rings[k], b = rings[k + 1], q = a.map((c, i) => mix(c, b[i], i > 2 ? f : x - k)), end = Math.sqrt(Math.max(0, 1 - Math.max(0, Math.abs(v - 0.5) * 2 - 0.86) ** 2 / 0.0196)), w = u * TAU; return [q[0] + Math.cos(w) * q[3] * end, q[1], q[2] + Math.sin(w) * q[4] * end]; };
  s.sheet(n, (rings.length - 1) * (n > 7 ? 4 : 2), at, tone);
}
/** One dancer, standing. The fourth number of each corner's tone is its part; kind lit marks the small lamp each carries at the wrist. */
export function figure({ detail = 1 } = {}) {
  const s = new Shape(), part = [], n = detail ? 14 : 5, cloth = [KIND.skin, 1, 0.5], skin = [KIND.stone, 1, 0.5], hair = [KIND.metal, 1, 0.5], glow = [KIND.lit, 1, 0.5]; const on = (k, make) => { const from = s.p.length / 3; make(); for (let i = from; i < s.p.length / 3; i++) part[i] = k; };
  // Chest, waist and hips in one line, and a skirt that falls in folds from the waist.
  on(0, () => {
    flesh(s, [[0, 0.90, 0, 0.13, 0.10], [0, 0.98, 0, 0.145, 0.105], [0, 1.08, 0.005, 0.112, 0.085], [0, 1.22, 0.012, 0.135, 0.098], [0, 1.34, 0.008, 0.158, 0.098], [0, 1.42, 0, 0.115, 0.075], [0, 1.47, 0, 0.05, 0.05]], n, cloth);
    s.sheet(detail ? 40 : 10, detail ? 7 : 2, (u, w0) => { const v = Math.max(0, w0), w = u * TAU, fold = 1 + v * 0.13 * Math.sin(w * 9 + Math.sin(w * 2) * 1.5), R = mix(0.135, 0.34, v ** 0.8) * fold; return [Math.cos(w) * R, 1.02 - v * 0.60, Math.sin(w) * R * 0.92]; }, cloth);
  });
  on(1, () => {
    flesh(s, [[0, 1.45, 0, 0.045, 0.045], [0, 1.53, 0.005, 0.043, 0.047]], detail ? 10 : 4, skin); flesh(s, [[0, 1.51, 0.018, 0.035, 0.04], [0, 1.56, 0.018, 0.062, 0.075], [0, 1.64, 0.008, 0.076, 0.093], [0, 1.72, 0, 0.066, 0.082], [0, 1.755, 0, 0.03, 0.04]], n, skin);
    flesh(s, [[0, 1.60, -0.045, 0.062, 0.05], [0, 1.67, -0.022, 0.085, 0.088], [0, 1.74, -0.008, 0.076, 0.088], [0, 1.775, -0.008, 0.035, 0.04]], n, hair); if (detail) flesh(s, [[0, 1.60, -0.10, 0.03, 0.03], [0, 1.64, -0.115, 0.045, 0.042], [0, 1.68, -0.10, 0.03, 0.03]], 8, hair);
  });
  for (const side of [1, -1]) {
    const k = side > 0 ? 0 : 1, x = side * 0.20, h = side * 0.09, m = detail ? 9 : 4;
    on(2 + k, () => flesh(s, [[side * 0.165, 1.42, 0, 0.055, 0.055], [x, 1.37, 0, 0.056, 0.056], [x, 1.25, 0, 0.044, 0.046], [x, 1.10, 0, 0.036, 0.038]], m, cloth));
    on(4 + k, () => { flesh(s, [[x, 1.13, 0, 0.036, 0.038], [x, 1.02, 0.004, 0.035, 0.036], [x, 0.88, 0.008, 0.022, 0.026], [x, 0.82, 0.012, 0.020, 0.036], [x, 0.74, 0.016, 0.012, 0.026]], m, skin); if (detail) flesh(s, [[x, 0.865, 0.008, 0.028, 0.032], [x, 0.885, 0.008, 0.028, 0.032]], 8, glow); });
    on(6 + k, () => flesh(s, [[h, 0.95, 0, 0.082, 0.085], [h, 0.78, 0, 0.076, 0.080], [h, 0.52, 0, 0.052, 0.056], [h, 0.46, 0, 0.045, 0.05]], m, cloth));
    on(8 + k, () => { flesh(s, [[h, 0.53, 0, 0.050, 0.054], [h, 0.38, -0.012, 0.050, 0.056], [h, 0.12, 0, 0.030, 0.034], [h, 0.04, 0.005, 0.034, 0.042]], m, skin); if (detail) flesh(s, [[h, 0.0, 0.05, 0.036, 0.10], [h, 0.05, 0.035, 0.034, 0.075]], 8, skin); });
  }
  const g = s.finish(); for (let i = 0; i < part.length; i++) g.tone[i * 4 + 3] = part[i]; return g;
}

/** The dance: for each move the bends of all joints as [x, y, z] turns, for a place within two beats. up: the hop. */
const MOVES = [
  // Both arms thrown up on the beat, knees giving.
  (p) => { const h = Math.abs(Math.sin(p * TAU)), w = Math.sin(p * TAU); return { up: h * 0.14, body: [0.08 - h * 0.1, w * 0.25, w * 0.08], head: [-0.15, -w * 0.2, 0], armL: [-2.5 - h * 0.35, 0, 0.35 + w * 0.2], armR: [-2.5 - h * 0.35, 0, -0.35 + w * 0.2], foreL: [-0.5 + h * 0.4, 0, 0], foreR: [-0.5 + h * 0.4, 0, 0], legL: [-0.45 * (1 - h), 0, 0.12], legR: [-0.45 * (1 - h), 0, -0.12], shinL: [0.8 * (1 - h), 0, 0], shinR: [0.8 * (1 - h), 0, 0] }; },
  // Low, from foot to foot, fists beating.
  (p) => { const w = Math.sin(p * TAU), a = Math.max(0, w), b = Math.max(0, -w), q = Math.sin(p * TAU * 2); return { up: -0.10 + 0.08 * Math.abs(w), body: [0.30, w * 0.5, w * 0.16], head: [-0.25, -w * 0.3, 0], armL: [-1.2 - q * 0.5, 0, 0.5], armR: [-1.2 + q * 0.5, 0, -0.5], foreL: [-1.6, 0, 0], foreR: [-1.6, 0, 0], legL: [-0.5 - a * 0.9, 0, 0.22], legR: [-0.5 - b * 0.9, 0, -0.22], shinL: [0.8 + a * 0.6, 0, 0], shinR: [0.8 + b * 0.6, 0, 0] }; },
  // One arm to the sky, the other on the hip, the whole body swinging.
  (p) => { const w = Math.sin(p * TAU), h = Math.abs(w); return { up: h * 0.05, body: [0, w * 0.7, w * 0.22], head: [-0.2, w * 0.2, 0], armL: [-2.9, 0, 0.15 + w * 0.35], armR: [0.35, 0, -0.75], foreL: [-0.2, 0, 0], foreR: [-1.3, 0, 0.6], legL: [-0.25 - w * 0.25, 0, 0.16], legR: [-0.25 + w * 0.25, 0, -0.16], shinL: [0.45, 0, 0], shinR: [0.45, 0, 0] }; },
  // Turning, arms wide.
  (p) => { const h = Math.abs(Math.sin(p * TAU)); return { up: h * 0.08, turn: p * TAU, body: [-0.08, 0, 0], head: [-0.15, 0, 0], armL: [-0.3, 0, 1.45 + h * 0.25], armR: [-0.3, 0, -1.45 - h * 0.25], foreL: [-0.35, 0, 0.2], foreR: [-0.35, 0, -0.2], legL: [-0.3 * h, 0, 0.1], legR: [0.25 * h, 0, -0.1], shinL: [0.5 * h, 0, 0], shinR: [0.4 * (1 - h), 0, 0] }; },
];
const NAMES = ['body', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR'];
const turn = ([x, y, z]) => { const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z); return [c * e + d * b * f, a * f, -d * e + c * b * f, -c * f + d * b * e, a * e, d * f + c * b * e, d * a, -b, c * a]; };
const times = (A, B) => { const o = new Array(12); for (let i = 0; i < 4; i++) { const x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2], w = i === 3 ? 1 : 0; for (let j = 0; j < 3; j++) o[i * 3 + j] = A[j] * x + A[3 + j] * y + A[6 + j] * z + w * A[9 + j]; } return o; };

/** Writes one matrix (16 numbers) for each part into out, for a beat. A move lasts eight beats and passes into the next within one. */
export function steps(beat, out, o = 0) {
  const b = Math.max(0, beat), i = Math.floor(b / 8), f = b / 8 - i, k = smooth(0.875, 1, f), p = (b / 2) % 1, A = MOVES[i % MOVES.length](p), B = MOVES[(i + 1) % MOVES.length](p), world = [], up = mix(A.up, B.up, k), spin = mix(A.turn ?? 0, B.turn ?? 0, k);
  NAMES.forEach((name, q) => { const r = A[name].map((v, c) => mix(v, B[name][c], k)); if (!q) r[1] += spin; const J = JOINTS[q], m = turn(r), at = [J[0] - (m[0] * J[0] + m[3] * J[1] + m[6] * J[2]), J[1] - (m[1] * J[0] + m[4] * J[1] + m[7] * J[2]), J[2] - (m[2] * J[0] + m[5] * J[1] + m[8] * J[2])]; if (!q) at[1] += up; world[q] = PARENT[q] < 0 ? [...m, ...at] : times(world[PARENT[q]], [...m, ...at]); });
  world.forEach((m, q) => { for (let c = 0; c < 4; c++) { for (let j = 0; j < 3; j++) out[o + q * 16 + c * 4 + j] = m[c * 3 + j]; out[o + q * 16 + c * 4 + 3] = c === 3 ? 1 : 0; } }); return out;
}
