export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const mix = (a, b, k) => a + (b - a) * k;
export const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
/** The same luck every time for the same seed. */
export function dice(seed) { let s = (seed * 2654435761) >>> 0 || 1; const roll = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; for (let i = 0; i < 8; i++) roll(); return roll; }
/** A colour by lightness, strength and hue the way the eye judges them (OKLCH), as linear light. */
export function lch(L, C, h) {
  h *= Math.PI / 180; for (let k = 0; k < 24; k++) { const a = C * Math.cos(h), b = C * Math.sin(h), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3, o = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]; if (Math.min(...o) >= -.0005) return o.map(x => Math.max(0, x)); C *= .94; } return [L ** 3, L ** 3, L ** 3];
}
export const hex = c => '#' + c.map(x => Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * Math.pow(Math.min(1, x), 1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('');
