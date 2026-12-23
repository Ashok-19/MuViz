// Words as shapes of light: each word is drawn once, then turned into a picture of distances to its outline,
// so that it can glow like a neon tube or stand as solid type at any size.
import { drawEmblem } from './emblems.js';
const INF = 1e9;
function edt1(f, d, v, z, n) { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = INF; } k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; } }
function edt(g, w, h) { const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1); for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; edt1(f, d, v, z, h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; } for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; edt1(f, d, v, z, w); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; } return g; }
/** alpha 0..255 → distance 0..255, 128 on the outline. */
export function distances(a, w, h, reach) { const o = new Float64Array(w * h), i = new Float64Array(w * h); for (let k = 0; k < a.length; k++) { const c = a[k] / 255; o[k] = c >= .5 ? c > .99 ? 0 : (Math.max(0, .5 - c)) ** 2 : INF; i[k] = c < .5 ? c < .01 ? 0 : (Math.max(0, c - .5)) ** 2 : INF; } edt(o, w, h); edt(i, w, h); const r = new Uint8Array(w * h); for (let k = 0; k < r.length; k++) r[k] = Math.max(0, Math.min(255, 128 + (Math.sqrt(i[k]) - Math.sqrt(o[k])) / reach * 127)); return r; }
/** Pack drawn words under each other. raster(text, px) gives { w, h, a } with room around the letters. */
export function pack(words, raster, { width = 1024, px = 84, reach = 13, font = 'sans' } = {}) {
  const pics = words.map(t => { if (t.pic) return drawEmblem(t.pic, 170); const stack = t.stack, w = t.t ?? t; let r = raster(w, stack ? Math.min(px, 780 / [...w].length) : px, stack, font); if (r.w > width) r = raster(w, Math.floor(px * width / r.w * .98), false, font); r.stack = stack; return r; }); let x = 0, y = 0, row = 0; const at = pics.map(p => { if (x + p.w > width) { x = 0; y += row; row = 0; } const q = [x, y]; x += p.w; row = Math.max(row, p.h); return q; }), height = y + row, a = new Uint8Array(width * height);
  pics.forEach((p, i) => { const [X, Y] = at[i]; for (let j = 0; j < p.h; j++) a.set(p.a.subarray(j * p.w, Math.min((j + 1) * p.w, j * p.w + width - X)), (Y + j) * width + X); });
  return { w: width, h: height, data: distances(a, width, height, reach), rects: pics.map((p, i) => ({ u0: at[i][0] / width, v0: at[i][1] / height, u1: (at[i][0] + p.w) / width, v1: (at[i][1] + p.h) / height, a: p.w / p.h, stack: !!p.stack })) };
}
/** Seven voices for lettering, each with its Tamil and Devanagari companion. */
export const FACES = { sans: ['instrument-sans-latin-wght-normal', 'sans-ta', 'serif-hi'], narrow: ['narrow', 'sans-ta', 'round-hi'], serif: ['serif', 'serif-ta', 'serif-hi'], round: ['round', 'round-ta', 'round-hi'], script: ['script', 'round-ta', 'round-hi'], mono: ['mono', 'sans-ta', 'round-hi'], light: ['light', 'serif-ta', 'serif-hi'] };
/** Fetch the lettering a film needs. Works on the page and in a worker; without it the system's own letters are used. */
const RANGE = ['U+0000-024F,U+2000-206F,U+20A0-20CF', 'U+0B80-0BFF,U+200C-200D', 'U+0900-097F,U+200C-200D'], got = new Map();
export function face(font, base) {
  const set = globalThis.document?.fonts || globalThis.fonts; if (!set || typeof FontFace === 'undefined') return Promise.resolve(); if (!got.has(font)) got.set(font, Promise.all((FACES[font] || FACES.sans).map((f, i) => { const F = new FontFace('Film-' + font, `url("${new URL(f + '.woff2', base)}")`, { unicodeRange: RANGE[i], weight: '100 900' }); set.add(F); return F.load().catch(() => {}); }))); return got.get(font);
}
/** The browser's own letters, so that every script the listener reads can glow. */
export function browserRaster() {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(8, 8) : document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); return (t, px, stack, font = 'sans') => { const set = () => { x.font = `700 ${px}px "Film-${font}", "Noto Sans Tamil", "Nirmala UI", "Noto Sans Devanagari", system-ui, sans-serif`; x.textBaseline = 'alphabetic'; x.textAlign = 'left'; }; set(); const pad = Math.ceil(px * .24), rows = stack ? [...t] : [t], w = Math.min(4096, Math.ceil(Math.max(...rows.map(r => x.measureText(r).width))) + pad * 2), step = px * .92, h = Math.ceil(px * 1.42 + step * (rows.length - 1)); c.width = w; c.height = h; set(); x.fillStyle = '#fff'; x.textAlign = 'center'; rows.forEach((r, i) => x.fillText(r, w / 2, Math.round(px * 1.02 + i * step))); const d = x.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return { w, h, a }; };
}
