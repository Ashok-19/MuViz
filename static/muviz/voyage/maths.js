// Small maths shared by the voyage. No drawing here.
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/** A repeatable source of chance: the same seed always gives the same numbers. */
export function dice(seed) {
  let s = (seed >>> 0) || 1;
  const roll = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  roll.in = (a, b) => a + (b - a) * roll();
  roll.int = (a, b) => Math.floor(roll.in(a, b + 1));
  roll.side = () => (roll() < 0.5 ? -1 : 1);
  roll.yes = (p) => roll() < p;
  /** One key of an object, by its weight. */
  roll.pick = (odds) => {
    const all = Object.entries(odds).filter(([, w]) => w > 0);
    let x = roll() * all.reduce((sum, [, w]) => sum + w, 0);
    for (const [key, w] of all) if ((x -= w) <= 0) return key;
    return all[all.length - 1][0];
  };
  return roll;
}

const hash = (i, seed) => {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(seed | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
/** Smooth chance along a line, -1 to 1. */
export function wander(x, seed) {
  const i = Math.floor(x), f = x - i, k = f * f * f * (f * (f * 6 - 15) + 10);
  return mix(hash(i, seed), hash(i + 1, seed), k);
}

/** Even out a curve: each value leans on its neighbours within `reach` samples, in both directions, so nothing arrives late. */
export function even(values, reach) {
  const out = Float32Array.from(values), k = 1 - Math.exp(-1 / Math.max(0.001, reach));
  for (let i = 1; i < out.length; i++) out[i] = mix(out[i - 1], out[i], k);
  for (let i = out.length - 2; i >= 0; i--) out[i] = mix(out[i + 1], out[i], k);
  return out;
}
