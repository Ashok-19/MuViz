// The light and the medium of a place: water, haze, cloud or cold clear air. Set from the ground of the story, its hour and the laws of
// its world, and then led by the story itself: dark while the hero is alone, held back before the great moment, wide open on it.
import { clamp, mix, smooth } from '../voyage/maths.js';

const blend = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), times = (a, k) => a.map((v) => v * k);

/** thick: per metre. lets: how far each colour gets. top, level, deep: what hangs in the distance above, ahead and below. */
const PLACES = {
  deep: { thick: 0.0095, lets: [0.80, 0.97, 1.0], top: [0.045, 0.40, 0.62], level: [0.006, 0.085, 0.150], deep: [0.0005, 0.007, 0.016], sun: [0.42, 0.88, 1.0], fall: 0.0050, surface: 150, shafts: 3.4, back: 0.34, halos: 0.5, stone: [0.082, 0.098, 0.104], patches: 0.7, sunDir: [0.34, 0.74, 0.58], strength: 9, sky: 0.75, tall: 0.95, warmLamps: [1, 0.60, 0.26], spark: [1, 0.80, 0.46] },
  water: { thick: 0.0032, lets: [0.9, 0.97, 1.0], top: [0.05, 0.10, 0.20], level: [0.12, 0.19, 0.30], deep: [0.02, 0.035, 0.06], sun: [1.0, 0.85, 0.7], fall: 0, surface: 0, shafts: 0.35, patches: 0.9, sunDir: [0.5, 0.35, 0.75], strength: 2.6, sky: 0.9, warmLamps: [1, 0.62, 0.3], spark: [1, 0.82, 0.5] },
  sand: { thick: 0.0042, lets: [1.0, 0.9, 0.78], top: [0.22, 0.30, 0.44], level: [0.62, 0.36, 0.19], deep: [0.25, 0.12, 0.06], sun: [1.0, 0.78, 0.5], fall: 0, surface: 0, shafts: 0.5, patches: 1.1, sunDir: [0.75, 0.3, 0.5], strength: 5, sky: 0.8, warmLamps: [1, 0.55, 0.22], spark: [1, 0.93, 0.8] },
  ice: { thick: 0.0040, lets: [0.93, 0.98, 1.0], top: [0.12, 0.20, 0.36], level: [0.34, 0.46, 0.60], deep: [0.10, 0.15, 0.22], sun: [0.95, 0.9, 1.0], fall: 0, surface: 0, shafts: 0.3, patches: 0.8, sunDir: [0.6, 0.22, 0.7], strength: 3, sky: 1.1, warmLamps: [1, 0.62, 0.3], spark: [1, 0.72, 0.35] },
  stone: { thick: 0.0052, lets: [0.95, 0.95, 1.0], top: [0.20, 0.24, 0.32], level: [0.26, 0.24, 0.25], deep: [0.035, 0.03, 0.035], sun: [1.0, 0.86, 0.7], fall: 0, surface: 0, shafts: 0.9, patches: 1.0, sunDir: [0.35, 0.75, 0.3], strength: 5, sky: 0.7, warmLamps: [1, 0.5, 0.2], spark: [1, 0.85, 0.6] },
  city: { thick: 0.0062, lets: [0.93, 0.95, 1.0], top: [0.025, 0.035, 0.075], level: [0.09, 0.08, 0.15], deep: [0.05, 0.04, 0.05], sun: [0.55, 0.65, 1.0], fall: 0, surface: 0, shafts: 0.35, patches: 1.0, sunDir: [-0.45, 0.6, 0.5], strength: 1.5, sky: 0.6, warmLamps: [1, 0.58, 0.25], spark: [1, 0.75, 0.42] },
  forest: { thick: 0.0075, lets: [0.93, 1.0, 0.93], top: [0.17, 0.24, 0.20], level: [0.11, 0.17, 0.14], deep: [0.015, 0.025, 0.018], sun: [1.0, 0.92, 0.7], fall: 0, surface: 0, shafts: 1.6, patches: 1.0, sunDir: [0.4, 0.7, 0.45], strength: 4, sky: 0.7, warmLamps: [1, 0.66, 0.3], spark: [1, 0.86, 0.5] },
  field: { thick: 0.0030, lets: [1.0, 0.95, 0.9], top: [0.20, 0.32, 0.52], level: [0.62, 0.50, 0.38], deep: [0.18, 0.15, 0.10], sun: [1.0, 0.82, 0.55], fall: 0, surface: 0, shafts: 0.5, patches: 0.8, sunDir: [0.6, 0.25, 0.7], strength: 4.6, sky: 1, warmLamps: [1, 0.6, 0.28], spark: [1, 0.9, 0.7] },
  cloud: { thick: 0.0065, lets: [1.0, 0.97, 0.95], top: [0.16, 0.26, 0.50], level: [0.60, 0.52, 0.52], deep: [0.42, 0.40, 0.48], sun: [1.0, 0.8, 0.6], fall: 0, surface: 0, shafts: 0.8, patches: 1.4, sunDir: [0.55, 0.3, 0.7], strength: 5, sky: 1.2, warmLamps: [1, 0.6, 0.3], spark: [1, 0.85, 0.6] },
};
/** How each step of the story is lit: how open the light, how thick the air, how strong the lamps. */
const LIGHT = { alone: [0.42, 1.25, 0.8], leave: [0.75, 1.05, 1], travel: [0.9, 1, 1], return: [1, 0.95, 1.15], quiet: [0.55, 1.2, 0.7], gather: [0.38, 1.45, 0.7], blow: [1.1, 1.15, 1.2], peak: [2.1, 0.62, 1.9], after: [1.5, 0.75, 1.4], last: [0.6, 1.05, 0.9] };

export function airOf(treatment, laws) {
  const a = { ...PLACES[treatment.cast.ground] }, dim = mix(1.15, 0.72, laws.darkness), tint = laws.warmth > 0.5 ? [1.12, 1, 0.88] : [0.9, 1, 1.12], k = Math.abs(laws.warmth - 0.5) * 1.4;
  for (const name of ['top', 'level', 'deep']) a[name] = times(blend(a[name], a[name].map((v, i) => v * tint[i]), k), dim); a.thick *= mix(1.2, 0.8, laws.openness); return a;
}
/** The light at a moment of the story. Changes take two bars; the great moment takes half a beat. */
export function lightAt(arc, t, beat) {
  let i = 0; while (i + 1 < arc.length && arc[i + 1].start <= t) i++; const now = LIGHT[arc[i].role] || LIGHT.travel, was = i ? LIGHT[arc[i - 1].role] || LIGHT.travel : now.map((v) => v * 0.2), quick = arc[i].role === 'peak' || arc[i].role === 'blow';
  const k = smooth(0, 1, clamp((t - arc[i].start) / (quick ? beat * 0.7 : beat * 8))), [open, thick, lamps] = now.map((v, j) => mix(was[j], v, k)); return { open, thick, lamps };
}
