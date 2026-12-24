// The judge. Before the film begins it looks at a small picture of every shot and asks what an art director would ask first. A shot
// that fails is sent back to the operator, who finds another place. The limits come from pictures that were directed by people
// (docs/design-system.md).
export const LOOK = { width: 96, height: 54 };

/** pixels: rgba, 8 bits, one small picture. Measures it. */
export function measure(pixels, width = LOOK.width, height = LOOK.height) {
  const L = new Float32Array(width * height); let mean = 0; for (let i = 0; i < L.length; i++) { L[i] = (0.3 * pixels[i * 4] + 0.59 * pixels[i * 4 + 1] + 0.11 * pixels[i * 4 + 2]) / 255; mean += L[i] / L.length; }
  let same = 0, all = 0; for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const a = L[y * width + x] - mean, b = L[y * width + width - 1 - x] - mean; same += a * b; all += a * a; }
  const sorted = Float32Array.from(L).sort(), at = (q) => sorted[Math.floor(q * (sorted.length - 1))], tile = 6; let bare = 0, tiles = 0;
  for (let y = 0; y + tile <= height; y += tile) for (let x = 0; x + tile <= width; x += tile) { let lo = 1, hi = 0; for (let j = 0; j < tile; j++) for (let i = 0; i < tile; i++) { const v = L[(y + j) * width + x + i]; if (v < lo) lo = v; if (v > hi) hi = v; } tiles++; if (hi - lo < 0.018) bare++; }
  let black = 0; for (const v of L) if (v < 0.025) black++;
  return { mirror: all > 1e-6 ? same / all : 1, spread: at(0.95) - at(0.05), bare: bare / tiles, black: black / L.length, bright: mean };
}
/** What is wrong with a picture; an empty list when nothing is. dark: this step of the story is meant to be dark.
    hero: { alone, seen }, the shares of the picture that it would fill with nothing in front of it, and that it really fills. */
export function faults(m, { dark = false, hero = null } = {}) {
  const out = []; if (hero) { if (hero.alone < 0.0012) out.push('no hero'); else if (hero.seen < hero.alone * 0.8) out.push('hidden'); else if (hero.seen > 0.7) out.push('too close'); } if (m.black > (dark ? 0.6 : 0.35)) out.push('black'); if (m.bare > (dark ? 0.55 : 0.36)) out.push('empty'); if (m.mirror > 0.7) out.push('mirrored'); if (m.spread < (dark ? 0.12 : 0.2)) out.push('flat'); if (m.bright > 0.8) out.push('washed out');
  return out;
}
/** What stays of a picture in the memory: its colours, coarsely, and where they are. pixels as above. */
export function trace(pixels, width = LOOK.width, height = LOOK.height, across = 8, down = 5) {
  const out = new Float32Array(across * down * 3), n = new Float32Array(across * down); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const k = Math.min(down - 1, Math.floor(y * down / height)) * across + Math.min(across - 1, Math.floor(x * across / width)); n[k]++; for (let c = 0; c < 3; c++) out[k * 3 + c] += pixels[(y * width + x) * 4 + c] / 255; } return out.map((v, i) => v / n[Math.floor(i / 3)]);
}
/** How different two pictures stay in the memory, 0 to 1. Below about 0.07 one feels to have seen it already. */
export const differs = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / a.length); };
export const SEEN = 0.07;

/** One number for choosing between places that all have something wrong: less is better. Not seeing the hero is worse than anything else. */
export const blame = (list, hero) => list.reduce((n, f) => n + ({ 'no hero': 4, hidden: 3, 'too close': 2 }[f] ?? 1), 0) + (hero?.alone ? 1 - Math.min(1, hero.seen / hero.alone) : 0);
