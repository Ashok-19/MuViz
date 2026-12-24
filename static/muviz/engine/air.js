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
  stone: { thick: 0.0044, lets: [0.95, 0.95, 1.0], top: [0.20, 0.24, 0.32], level: [0.26, 0.24, 0.25], deep: [0.035, 0.03, 0.035], sun: [1.0, 0.86, 0.7], fall: 0, surface: 0, shafts: 0.9, patches: 1.0, sunDir: [0.35, 0.75, 0.3], strength: 5, sky: 0.7, warmLamps: [1, 0.5, 0.2], spark: [1, 0.85, 0.6] },
  city: { thick: 0.0062, lets: [0.93, 0.95, 1.0], top: [0.045, 0.055, 0.130], level: [0.230, 0.165, 0.260], deep: [0.10, 0.07, 0.08], sun: [0.55, 0.65, 1.0], fall: 0, surface: 0, shafts: 0.35, patches: 1.0, sunDir: [-0.45, 0.6, 0.5], strength: 3.4, sky: 1.3, warmLamps: [1, 0.58, 0.25], spark: [1, 0.75, 0.42] },
  forest: { thick: 0.0075, lets: [0.93, 1.0, 0.93], top: [0.17, 0.24, 0.20], level: [0.11, 0.17, 0.14], deep: [0.015, 0.025, 0.018], sun: [1.0, 0.92, 0.7], fall: 0, surface: 0, shafts: 1.6, patches: 1.0, sunDir: [0.4, 0.7, 0.45], strength: 4, sky: 0.7, warmLamps: [1, 0.66, 0.3], spark: [1, 0.86, 0.5] },
  field: { thick: 0.0030, lets: [1.0, 0.95, 0.9], top: [0.20, 0.32, 0.52], level: [0.62, 0.50, 0.38], deep: [0.18, 0.15, 0.10], sun: [1.0, 0.82, 0.55], fall: 0, surface: 0, shafts: 0.5, patches: 0.8, sunDir: [0.6, 0.25, 0.7], strength: 4.6, sky: 1, warmLamps: [1, 0.6, 0.28], spark: [1, 0.9, 0.7] },
  cloud: { thick: 0.0044, lets: [1.0, 0.97, 0.95], top: [0.16, 0.26, 0.50], level: [0.60, 0.52, 0.52], deep: [0.42, 0.40, 0.48], sun: [1.0, 0.8, 0.6], fall: 0, surface: 0, shafts: 0.8, patches: 1.4, sunDir: [0.55, 0.3, 0.7], strength: 5, sky: 1.2, warmLamps: [1, 0.6, 0.3], spark: [1, 0.85, 0.6] },
};
/** The hour of the story: where the sun stands, what it and the sky look like, and how bright a world may become.
    tall: how high the sun is. disc: whether it can be seen. cover: clouds. stars. span: how far the light may swing with the music; a bright
    world has less room. lamps: how much the small lights matter. */
const HOURS = {
  'before dawn': { tall: 0.30, sun: [0.52, 0.60, 1.0], top: [0.045, 0.075, 0.200], level: [0.270, 0.180, 0.260], deep: [0.030, 0.033, 0.065], strength: 0.85, sky: 1.25, disc: 0, cover: 0.45, stars: 0.6, thick: 1.15, lamps: 1.15, span: 0.8 },
  'at first light': { tall: 0.20, sun: [1.0, 0.72, 0.50], top: [0.20, 0.32, 0.56], level: [0.60, 0.37, 0.31], deep: [0.18, 0.14, 0.19], strength: 0.95, sky: 0.85, disc: 0.9, cover: 0.5, stars: 0, thick: 0.9, lamps: 0.8, span: 0.26 },
  'under a white noon sun': { tall: 1.5, sun: [1.0, 0.96, 0.88], top: [0.075, 0.21, 0.56], level: [0.42, 0.53, 0.66], deep: [0.20, 0.20, 0.20], strength: 1.35, sky: 0.8, disc: 1, cover: 0.22, stars: 0, thick: 0.6, lamps: 0.4, span: 0.22 },
  'in the last light of day': { tall: 0.17, sun: [1.0, 0.50, 0.22], top: [0.12, 0.13, 0.33], level: [0.66, 0.27, 0.13], deep: [0.12, 0.06, 0.09], strength: 1.05, sky: 0.8, disc: 1, cover: 0.55, stars: 0.1, thick: 0.9, lamps: 0.9, span: 0.34 },
  'in the middle of the night': { tall: 0.75, sun: [0.50, 0.64, 1.0], top: [0.030, 0.054, 0.140], level: [0.100, 0.130, 0.245], deep: [0.022, 0.029, 0.056], strength: 1.9, sky: 2.5, disc: 0.30, cover: 0.35, stars: 1, thick: 0.95, lamps: 1.25, span: 1 },
  'under a storm sky': { tall: 0.60, sun: [0.74, 0.84, 0.95], top: [0.060, 0.075, 0.100], level: [0.230, 0.255, 0.285], deep: [0.045, 0.050, 0.060], strength: 0.95, sky: 1.5, disc: 0, cover: 0.95, stars: 0, thick: 1.25, lamps: 1.1, span: 0.55 },
};

/** How each step of the story is lit: how open the light, how thick the air, how strong the lamps. */
const LIGHT = { alone: [0.80, 1.1, 0.95], leave: [0.75, 1.05, 1], travel: [0.9, 1, 1], return: [1, 0.95, 1.15], quiet: [0.78, 1.1, 0.85], gather: [0.48, 1.35, 0.8], blow: [1.1, 1.15, 1.2], peak: [1.85, 0.7, 1.5], after: [1.35, 0.8, 1.25], last: [0.72, 1.05, 0.9] };

/** Which hour comes after which. A storm clears in the evening. */
const NEXT = { 'before dawn': 'at first light', 'at first light': 'under a white noon sun', 'under a white noon sun': 'in the last light of day', 'in the last light of day': 'in the middle of the night', 'in the middle of the night': 'before dawn', 'under a storm sky': 'in the last light of day' };
/** Time does not stand still in a place either: the longer one stays, the further the day has moved on by the end. u: how much of the stay is over. */
export function airDuring(now, later, u, seconds) { return airBetween(now, later, smooth(0.12, 1, u) * clamp((seconds - 14) / 34, 0, 0.8)); }
export const later = (hour) => NEXT[hour] ?? hour;

export function airOf(treatment, laws) {
  const a = { disc: 0, cover: 0, stars: 0, span: 1, tall: 0.6, ...PLACES[treatment.cast.ground] }, H = HOURS[treatment.cast.hour];
  a.under = treatment.cast.ground === 'deep' ? 1 : 0; a.back ??= 0.34; a.halos ??= 0.7;
  if (H) {
    // Deep down the hour is only a tint; in the open it is nearly everything.
    const k = { deep: 0.12, city: 0.55 }[treatment.cast.ground] ?? 0.72;
    for (const name of ['top', 'level', 'deep', 'sun']) a[name] = blend(a[name], H[name], k); a.tall = mix(a.tall, H.tall, k); a.strength *= mix(1, H.strength, k); a.sky *= mix(1, H.sky, k); a.thick *= mix(1, H.thick, k); a.warmLamps = times(a.warmLamps, mix(1, H.lamps, k));
    if (k > 0.5) Object.assign(a, { disc: H.disc, cover: H.cover, stars: H.stars, span: H.span });
  }
  const dim = mix(1.15, 0.72, laws.darkness), tint = laws.warmth > 0.5 ? [1.12, 1, 0.88] : [0.9, 1, 1.12], k = Math.abs(laws.warmth - 0.5) * 1.4;
  for (const name of ['top', 'level', 'deep']) a[name] = times(blend(a[name], a[name].map((v, i) => v * tint[i]), k), dim); a.thick *= mix(1.2, 0.8, laws.openness); return a;
}
/** One air on its way to another. Water has a surface: when a world leaves the sea, that sinks past us, and the sea is gone. */
export function airBetween(a, b, k) {
  if (k <= 0 || a === b) return a; if (k >= 1) return b; const out = {}; for (const name of Object.keys(a)) { const v = a[name], w = b[name]; out[name] = w === undefined || typeof v === 'string' ? v : Array.isArray(v) ? blend(v, w, k) : mix(v, w, k); }
  if (a.surface !== b.surface) { const wet = a.surface ? a : b, s = a.surface ? k : 1 - k; out.surface = mix(wet.surface, -60, Math.min(1, s * 1.25)); out.fall = wet.fall; } return out;
}
/** The light at a moment of the story. Changes take two bars; the great moment takes half a beat. */
export function lightAt(arc, t, beat) {
  let i = 0; while (i + 1 < arc.length && arc[i + 1].start <= t) i++; const now = LIGHT[arc[i].role] || LIGHT.travel, was = i ? LIGHT[arc[i - 1].role] || LIGHT.travel : now.map((v) => v * 0.2), quick = arc[i].role === 'peak' || arc[i].role === 'blow';
  const k = smooth(0, 1, clamp((t - arc[i].start) / (quick ? beat * 0.7 : beat * 8))), [open, thick, lamps] = now.map((v, j) => mix(was[j], v, k)); return { open, thick, lamps };
}
