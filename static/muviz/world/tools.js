export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const mix = (a, b, k) => a + (b - a) * k;
export const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const TAU = Math.PI * 2;
/** The same luck every time for the same seed. */
export function dice(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const roll = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  for (let i = 0; i < 8; i++) roll();
  roll.in = (a, b) => a + (b - a) * roll(); roll.int = (a, b) => Math.floor(a + (b - a + 1) * roll()); roll.yes = p => roll() < p; roll.side = () => roll() < .5 ? -1 : 1;
  /** One of the keys, by weight. */
  roll.pick = o => { const e = Object.entries(o).filter(([, w]) => w > 0); let t = roll() * e.reduce((a, [, w]) => a + w, 0); for (const [k, w] of e) if ((t -= w) <= 0) return k; return e[e.length - 1]?.[0]; };
  return roll;
}
/** A colour by lightness, strength and hue the way the eye judges them (OKLCH), as linear light. */
export function lch(L, C, h) {
  h *= Math.PI / 180;
  for (let k = 0; k < 24; k++) {
    const a = C * Math.cos(h), b = C * Math.sin(h), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    const o = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
    if (Math.min(...o) >= -.0005) return o.map(x => Math.max(0, x)); C *= .94;
  }
  return [L ** 3, L ** 3, L ** 3];
}
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], times = (a, k) => a.map(x => x * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], lerp = (a, b, k) => a.map((x, i) => mix(x, b[i], k));
// Turns, as quaternions.
export const turn = (axis, a) => { const s = Math.sin(a / 2), u = unit(axis); return [u[0] * s, u[1] * s, u[2] * s, Math.cos(a / 2)]; };
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qrot = (q, v) => { const u = [q[0], q[1], q[2]], t = times(cross(u, v), 2); return add(add(v, t, q[3]), cross(u, t)); };
/** The turn that points the y axis along d. */
export const upTo = d => { d = unit(d); if (d[1] < -.9999) return [1, 0, 0, 0]; const c = cross([0, 1, 0], d), w = 1 + d[1], l = Math.hypot(...c, w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; };
// Smooth noise that is the same everywhere it is asked for.
const P = new Float32Array(4096); { const r = dice(77); for (let i = 0; i < 4096; i++) P[i] = r() * 2 - 1; }
const H = (i, j, k) => P[((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) & 4095];
export function noise(x, y, z = 0) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); x -= i; y -= j; z -= k; x = x * x * (3 - 2 * x); y = y * y * (3 - 2 * y); z = z * z * (3 - 2 * z);
  const f = (a, b) => { const p = H(i, a, b), q = H(i + 1, a, b); return p + (q - p) * x; }, u = f(j, k), v = f(j + 1, k), p = f(j, k + 1), q = f(j + 1, k + 1), m = u + (v - u) * y; return m + (p + (q - p) * y - m) * z;
}
