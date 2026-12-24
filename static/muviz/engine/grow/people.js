// People who dance in the street: small in the picture, many, and never still. A figure is ten rigid parts; `steps` says where each of
// them is at a beat, and the graphics card moves hundreds of figures by the same few answers.
import { Shape, KIND } from './shape.js';
import { mix, smooth, TAU } from '../../voyage/maths.js';

/** Parts, and the joint each hangs on: body, head, upper arms, lower arms, thighs, shins (left, right). Metres, for somebody 1.75 tall. */
export const JOINTS = [[0, 0.95, 0], [0, 1.48, 0], [0.20, 1.40, 0], [-0.20, 1.40, 0], [0.20, 1.12, 0], [-0.20, 1.12, 0], [0.10, 0.92, 0], [-0.10, 0.92, 0], [0.10, 0.50, 0], [-0.10, 0.50, 0]];
const PARENT = [-1, 0, 0, 0, 2, 3, 0, 0, 6, 7];

/** One dancer, standing. The fourth number of each corner's tone is its part; kind lit marks what glows (sash, bangles, crown). */
export function figure({ detail = 1 } = {}) {
  const s = new Shape(), part = [], n = detail ? 8 : 4, cloth = [KIND.skin, 1, 0.5], skin = [KIND.stone, 1, 0.5], glow = [KIND.lit, 1, 0.5]; const on = (k, make) => { const from = s.p.length / 3; make(); for (let i = from; i < s.p.length / 3; i++) part[i] = k; };
  const limb = (a, b, r0, r1, tone) => s.tube([a, a.map((v, i) => mix(v, b[i], 0.5)), b], [r0, (r0 + r1) / 2 * 1.08, r1], n, tone);
  on(0, () => { s.lathe([[0.02, 1.47], [0.15, 1.42], [0.17, 1.25], [0.12, 1.08], [0.15, 0.95]].reverse(), n, cloth); s.lathe([[0.30, 0.62], [0.26, 0.72], [0.15, 0.96]], n + 2, cloth); s.lathe([[0.158, 0.955], [0.158, 0.985]], n, glow); s.lathe([[0.302, 0.622], [0.297, 0.645]], n + 2, glow); });
  on(1, () => { s.lathe([[0.045, 1.46], [0.05, 1.53], [0.085, 1.58], [0.10, 1.66], [0.08, 1.75], [0.0, 1.79]], n, skin); s.lathe([[0.104, 1.70], [0.106, 1.722]], n, glow); });
  for (const side of [1, -1]) { const k = side > 0 ? 0 : 1; on(2 + k, () => limb([side * 0.20, 1.41, 0], [side * 0.20, 1.12, 0], 0.052, 0.040, cloth)); on(4 + k, () => { limb([side * 0.20, 1.13, 0], [side * 0.20, 0.86, 0], 0.038, 0.028, skin); s.lathe([[0.041, 0.885], [0.041, 0.91]], n, glow); for (let q = s.p.length / 3 - 1; q >= 0 && part[q] === undefined && Math.abs(s.p[q * 3]) < 0.06; q--) s.p[q * 3] += side * 0.20; }); on(6 + k, () => limb([side * 0.10, 0.94, 0], [side * 0.10, 0.50, 0], 0.085, 0.058, cloth)); on(8 + k, () => limb([side * 0.10, 0.51, 0], [side * 0.10, 0.04, 0.02], 0.055, 0.036, skin)); }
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
