// The light of a voyage. Each look is a whole sky set by hand, so that its colours belong together. A song chooses which looks it
// travels through and leans all of them towards its own hue; it never mixes colours at random.
//
// Colours are linear light. zenith, horizon: the sky above and at its edge. glow: the sky around the sun or moon. sun: its light.
// cloud: the shaded side of clouds. sea: light coming up through the water. spark: the voice, the letters, the lights in the sea.
import { clamp, mix } from './maths.js';

const hex = (code) => [1, 3, 5].map((i) => {
  const x = parseInt(code.slice(i, i + 2), 16) / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
});
const look = (c, n) => ({ rain: 0, ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, hex(v)])), ...n });

export const LOOKS = {
  // Before the sun: deep blue overhead, one warm line at the edge of the sea.
  bluehour: look({ zenith: '#0d1a3a', horizon: '#6f86b8', glow: '#ffb27a', sun: '#ffc79a', cloud: '#1f2c52', sea: '#0a4a5c', spark: '#ffcf8f' }, { height: 0.035, power: 1.6, disc: 0.5, stars: 0.35, exposure: 1.15 }),
  ember: look({ zenith: '#1c1838', horizon: '#e2683a', glow: '#ffb04a', sun: '#ff9a4d', cloud: '#3a2340', sea: '#0f4552', spark: '#ffd9a0' }, { height: 0.075, power: 4.2, disc: 1, stars: 0.05, exposure: 1.0 }),
  gold: look({ zenith: '#3b6ea3', horizon: '#ffd9a1', glow: '#ffe6b8', sun: '#ffd08a', cloud: '#7f86a8', sea: '#0d6a72', spark: '#fff1c9' }, { height: 0.2, power: 5.2, disc: 1, stars: 0, exposure: 0.85 }),
  rose: look({ zenith: '#2a2350', horizon: '#e58fa3', glow: '#ffc4b0', sun: '#ffab9a', cloud: '#4b3563', sea: '#1c4a6b', spark: '#ffd0dc' }, { height: 0.06, power: 3.2, disc: 0.8, stars: 0.15, exposure: 1.0 }),
  moon: look({ zenith: '#070c1c', horizon: '#33507d', glow: '#b9d2ff', sun: '#cfe0ff', cloud: '#111a30', sea: '#063b4a', spark: '#a8d8ff' }, { height: 0.32, power: 1.5, disc: 0.9, stars: 1, exposure: 1.35 }),
  storm: look({ zenith: '#10161f', horizon: '#4f6673', glow: '#a9c4c9', sun: '#b8d0d2', cloud: '#141b24', sea: '#0d5a58', spark: '#d9f2ff' }, { height: 0.24, power: 1.1, disc: 0, stars: 0, exposure: 1.2, rain: 1 }),
  aurora: look({ zenith: '#050a1a', horizon: '#1d5a62', glow: '#7dffd0', sun: '#a6ffe0', cloud: '#0c1a2a', sea: '#05664f', spark: '#8dffc8' }, { height: 0.4, power: 1.1, disc: 0.25, stars: 1, exposure: 1.4 }),
  neon: look({ zenith: '#0a0620', horizon: '#c2256f', glow: '#ff5fa2', sun: '#ff6f91', cloud: '#22103f', sea: '#1a2f8a', spark: '#6fe9ff' }, { height: 0.055, power: 3.2, disc: 1, stars: 0.5, exposure: 1.1 }),
};
const COLOURS = ['zenith', 'horizon', 'glow', 'sun', 'cloud', 'sea', 'spark'];
const NUMBERS = ['height', 'power', 'disc', 'stars', 'exposure'];

// Turning a hue in Oklab keeps the lightness the eye sees.
const toLab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const fromLab = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => Math.max(0, x));
};
/** The same look, leaning by `turn` radians. */
export function lean(name, turn) {
  const from = LOOKS[name], out = { ...from, name }, c = Math.cos(turn), s = Math.sin(turn);
  for (const k of COLOURS) { const [L, a, b] = toLab(from[k]); out[k] = fromLab([L, a * c - b * s, a * s + b * c]); }
  return out;
}
/** Between two looks. Colours meet in Oklab, so no muddy grey lies between them. */
export function between(a, b, k) {
  k = clamp(k); const out = {};
  for (const c of COLOURS) { const x = toLab(a[c]), y = toLab(b[c]); out[c] = fromLab(x.map((v, i) => mix(v, y[i], k))); }
  for (const n of NUMBERS) out[n] = mix(a[n], b[n], k);
  return out;
}

/** Which looks suit this song, in the order they are travelled: from where it starts, through its middle, to its height, and out. */
export function chooseLooks(temper, r) {
  const { power, joy, sad, tender, machine, wild, grit } = temper;
  const start = r.pick({ bluehour: 1, moon: 0.4 + sad, aurora: 0.25 + 0.4 * tender, storm: 0.2 * grit });
  const heart = r.pick({ ember: 0.6 + 0.5 * wild, rose: 0.5 + tender + 0.3 * joy, moon: 0.3 + 0.9 * sad, neon: machine * power * 1.3, gold: 0.7 * joy, [start]: 0 });
  const peak = r.pick({ ember: 0.5 + 0.6 * wild, storm: 0.3 + 0.5 * grit + 0.4 * power * (1 - joy), neon: machine * power, aurora: 0.4 + 0.3 * machine, gold: 0.9 * joy * (1 - sad), [heart]: 0, [start]: 0 });
  const turn = r.pick({ rose: 0.6 + 0.5 * tender, moon: 0.7 + 0.4 * sad, aurora: 0.6 + 0.3 * machine, ember: 0.5, neon: 0.8 * machine * power, [start]: 0, [heart]: 0, [peak]: 0 });
  const end = r.pick({ gold: 0.5 + joy, rose: 0.6 + 0.4 * tender, moon: 0.4 + sad, bluehour: 0.4, [peak]: 0, [heart]: 0.1 });
  return { start, heart, turn, peak, end };
}
