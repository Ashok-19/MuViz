// Grows solid forms for one song. A form is first a rule for "how far is this point from the surface" (so shapes can be folded,
// twisted, hollowed and melted together), and is then turned once into a mesh that any graphics card draws with ease.
import { clamp, mix, TAU, noise, dice, unit, cross, sub, add, len, qrot, turn } from './tools.js';

// ── Rules of form ──
const hyp = Math.hypot, abs = Math.abs, max = Math.max, min = Math.min, pow = Math.pow;
const smin = (a, b, k) => { if (k < 1e-4) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; }, smax = (a, b, k) => -smin(-a, -b, k);
/** From a ball (e = 2) to a cube (e = 9) to a spiky star (e < 1.2), with one number. */
const quad = (cx, cy, cz, rx, ry, rz, e) => { const m = min(rx, ry, rz); return (x, y, z) => { x = abs(x - cx) / rx; y = abs(y - cy) / ry; z = abs(z - cz) / rz; const q = max(x, y, z); if (q > 3) return (hyp(x, y, z) - 1.6) * m; return (pow(pow(x, e) + pow(y, e) + pow(z, e), 1 / e) - 1) * m; }; };
const rod = (a, b, r0, r1) => { const d = sub(b, a), L = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-6; return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], h = clamp((px * d[0] + py * d[1] + pz * d[2]) / L); return hyp(px - d[0] * h, py - d[1] * h, pz - d[2] * h) - mix(r0, r1, h); }; };
const ring = (R, r, y0 = 0, flat = 1) => (x, y, z) => hyp(hyp(x, z) - R, (y - y0) / flat) - r;
const all = (fs, k) => fs.length === 1 ? fs[0] : (x, y, z) => { let d = 1e3; for (const f of fs) d = smin(d, f(x, y, z), k); return d; };
const fold = (n, f, off = 0) => { const s = TAU / n; return (x, y, z) => { const r = hyp(x, z), a = Math.atan2(z, x), q = abs(((a + off) % s + s * 1.5) % s - s / 2); return f(r * Math.cos(q), y, r * Math.sin(q)); }; };
const wring = (k, f) => (x, y, z) => { const c = Math.cos(y * k), s = Math.sin(y * k); return f(x * c - z * s, y, x * s + z * c); };
const lean = (k, f) => (x, y, z) => f(x - k * y * y, y, z);
const tip = (q, f) => (x, y, z) => { const [a, b, c] = qrot(q, [x, y, z]); return f(a, b, c); };
const move = (dx, dy, dz, s, f) => (x, y, z) => f((x - dx) / s, (y - dy) / s, (z - dz) / s) * s;
const rough = (a, q, f) => a < .002 ? f : (x, y, z) => { const d = f(x, y, z); return abs(d) > a * 3 ? d : d + a * (noise(x * q, y * q, z * q) + .5 * noise(x * q * 2.1 + 5, y * q * 2.1, z * q * 2.1)); };
const steps = (n, k, f) => (x, y, z) => { const t = y * n, i = Math.floor(t), u = t - i; return f(x, mix(y, (i + .5) / n, k * (u < .82 ? 1 : (1 - u) / .18)), z); };
const gyroid = (q, t, ph) => (x, y, z) => (abs(Math.sin(x * q + ph) * Math.cos(y * q) + Math.sin(y * q) * Math.cos(z * q + ph) + Math.sin(z * q + ph) * Math.cos(x * q + ph)) - t) / q * .6;
const cells = (q, t, seed) => (x, y, z) => { x *= q; y *= q; z *= q; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = 9, b = 9; for (let l = -1; l < 2; l++) for (let m = -1; m < 2; m++) for (let n = -1; n < 2; n++) { const u = i + l, v = j + m, w = k + n, h = Math.sin(u * 127.1 + v * 311.7 + w * 74.7 + seed) * 43758.5453, r = h - Math.floor(h), h2 = r * 917.3, r2 = h2 - Math.floor(h2), h3 = r2 * 617.7, r3 = h3 - Math.floor(h3), d = hyp(u + r - x, v + r2 - y, w + r3 - z); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return (t - (b - a)) / q * .5; };

/** The song's own way of building: every form it grows shares these habits, which is what makes them belong together. */
export function habits(r, t) {
  const soft = clamp(.5 + .55 * t.tender - .6 * t.grit + r.in(-.35, .35) + (t.machine < .3 ? .15 : -.05));
  return {
    soft, e: soft > .55 ? r.in(1.7, 2.6) : r.yes(.3) ? r.in(.85, 1.2) : r.in(3.5, 9), melt: mix(.01, .22, soft * r()), sides: r.pick({ 2: 1, 3: 1.6, 4: 1.2, 5: 1.3, 6: 1.2, 7: .7, 8: .7, 12: .5 }) * 1,
    twist: r.yes(.45) ? r.side() * r.in(.6, 3.2) : r.in(-.25, .25), bend: r.yes(.3) ? r.in(-.3, .3) : 0, taper: r.in(-.2, .75), steps: r.yes(.22 + .2 * (1 - soft)) ? r.int(5, 16) : 0,
    hollow: r.pick({ none: 1.1, gyroid: 1 + t.machine * .4, cells: .8 + t.tender * .5, slots: .5 + t.machine, bands: .6 }), hole: r.in(2.2, 6.5), wall: r.in(.16, .5), rough: r.yes(.3 + .3 * t.grit) ? r.in(.01, .05) * (1 + t.grit) : 0, grain: r.in(2, 7), rich: r.in(.3, 1), branch: r.in(.35, .95), spread: r.in(.3, 1.1)
  };
}
function dress(f, h, r, much = 1) {
  if (h.steps && r.yes(.8)) f = steps(h.steps, .85, f); if (abs(h.twist) > .3) f = wring(h.twist * much, f); if (h.bend) f = lean(h.bend * much, f);
  const cut = h.hollow === 'gyroid' ? gyroid(h.hole * 1.6, h.wall * .8, r() * 6) : h.hollow === 'cells' ? cells(h.hole * .75, h.wall * .55, r() * 90) : h.hollow === 'slots' ? (x, y) => abs(((y * h.hole + 40) % 1) - .5) / h.hole - .22 / h.hole * (1.2 - h.wall) : h.hollow === 'bands' ? (x, y, z) => abs(((hyp(x, y, z) * h.hole + 40) % 1) - .5) / h.hole - .25 / h.hole * (1.2 - h.wall) : null;
  if (cut && much > .2) { const g = f, deep = h.hollow === 'cells' ? .10 : 1, core = r.yes(.5) ? .16 : .5; f = (x, y, z) => { const d = g(x, y, z); if (d > .25) return d; return smin(smax(d, -max(cut(x, y, z), -deep - d), h.melt * .3 + .01), d + core, .02); }; }
  return rough(h.rough * much, h.grain, f);
}

// ── Kinds of growth. Each one is a way of growing, not a model: numbers from the song decide what comes out. ──
export const GROWTH = {
  /** Masses stacked and melted around an axis. */
  totem(h, r) { const n = r.int(3, 7), parts = []; let y = -.92; for (let i = 0; i < n; i++) { const g = 1.84 / n, w = mix(.5, .5 - .42 * h.taper, i / n) * r.in(.45, 1.15), out = h.sides > 2 && r.yes(.55) ? r.in(.1, .4) : 0; parts.push(quad(out, y + g / 2, 0, w, g * r.in(.5, .75), w * r.in(.6, 1), h.e)); y += g; } return dress(fold(h.sides, all(parts, h.melt + .015)), h, r, .8); },
  /** Space folded into itself: small rules, endless detail. */
  folded(h, r) { const it = r.int(3, 5), s = r.in(1.55, 2.15), off = [r.in(.25, .75), r.in(.3, .9), r.in(.2, .7)], q1 = turn([r() - .5, r() - .5, r() - .5], r.in(-.7, .7)), e = h.e, box = [r.in(.28, .5), r.in(.28, .6), r.in(.28, .5)], k = 1 / pow(s, it), core = quad(0, 0, 0, ...box, e); const f = (x, y, z) => { for (let i = 0; i < it; i++) { x = abs(x); y = abs(y); z = abs(z); if (x < y) { const t = x; x = y; y = t; } if (x < z) { const t = x; x = z; z = t; } if (y < z) { const t = y; y = z; z = t; } [x, y, z] = qrot(q1, [x, y, z]); x = x * s - off[0] * (s - 1) * 1.1; y = y * s - off[1] * (s - 1) * 1.1; z = z * s - off[2] * (s - 1) * .8; } return core(x, y, z) * k; }; return smaxBall(h.twist && r.yes(.4) ? wring(h.twist * .5, f) : f, .97); },
  /** Rings within rings. */
  rings(h, r) { const n = r.int(2, 6), fs = []; for (let i = 0; i < n; i++) { const R = .9 * (1 - i / (n + .6)), t = r.in(.025, .1) * (R + .3); fs.push(tip(turn([r() - .5, r() * .3, r() - .5], r.in(-1.4, 1.4)), h.soft > .5 ? ring(R - t, t) : (x, y, z) => max(abs(hyp(x, z) - R + t) - t, abs(y) - t * 1.8))); } if (r.yes(.6)) fs.push(quad(0, 0, 0, .16, .16, .16, h.e)); return all(fs, h.melt * .3); },
  /** Something that branches: coral, antlers, lightning, roots. */
  branch(h, r) { const fs = [], go = (p, d, L, w, k) => { const q = add(p, d, L); fs.push(rod(p, q, w, w * .72)); if (!k) { if (h.rich > .7) fs.push(quad(...q, w * 2.2, w * 2.2, w * 2.2, h.e)); return; } const n = r.yes(.35) ? 3 : 2; for (let i = 0; i < n; i++) go(q, unit(add(add(d, [r() - .5, r() - .35, r() - .5], h.spread * 1.5), [0, .15, 0])), L * r.in(.68, .88), w * .7, k - 1); }; go([0, -.96, 0], unit([r.in(-.15, .15), 1, r.in(-.15, .15)]), .5, .085, 5); return rough(h.rough * .6, h.grain, near(fs, .02 + h.melt * .3)); },
  /** A shell that grows by turning. */
  spiral(h, r) { const g = r.in(.10, .2), n = r.in(2.2, 4), y1 = r.in(0, .9), thin = r.in(.3, .55), fs = []; for (let i = 0; i < 74; i++) { const a = i / 74 * TAU * n, R = .72 * Math.exp(g * (a - TAU * n)), w = R * thin; fs.push([Math.cos(a) * R * .95, y1 * (R / .72 - .45) - .1, Math.sin(a) * R * .95, w]); } const rib = r.yes(.6) ? r.int(14, 40) : 0, open = h.soft > .4; return (x, y, z) => { let d = 9, m = 0; for (let i = 0; i < fs.length; i++) { const p = fs[i], q = hyp(x - p[0], y - p[1], z - p[2]) - p[3]; if (q < d) { d = q; m = i; } } let o = d; for (let i = 0; i < fs.length; i++) { const p = fs[i]; o = smin(o, hyp(x - p[0], y - p[1], z - p[2]) - p[3], .03); } if (rib) o += .012 * Math.sin(m / 74 * rib * TAU + Math.atan2(z, x) * 0); return open && m > 70 ? max(o, -(d + .05)) : o; }; },
  /** Prisms pushing out of one seed. */
  crystal(h, r) { const n = r.int(6, 16), fs = [], up = r.yes(.6), sd = r.pick({ 4: 1, 6: 2, 3: .7 }) * 1; for (let i = 0; i < n; i++) { const d = unit([r.in(-1, 1), up ? r.in(.2, 1.3) : r.in(-1, 1), r.in(-1, 1)]), L = r.in(.4, 1) * (i ? 1 : 1.1), w = r.in(.06, .17), a = r() * 6; const ax = unit(cross(d, [.3, 1, .2])), az = cross(d, ax), o = up ? -.75 : 0; fs.push((x, y, z) => { y -= o; const h = x * d[0] + y * d[1] + z * d[2], u = x * ax[0] + y * ax[1] + z * ax[2], v = x * az[0] + y * az[1] + z * az[2], rr = hyp(u, v), t = Math.atan2(v, u) + a, s = TAU / sd, q = ((t % s) + s * 1.5) % s - s / 2, e = rr * Math.cos(q) - w; return max(e, h - L * (up ? 1.5 : .95) + max(0, e + w) * .9, -h - .1); }); } return near(fs, .004); },
  /** Liquid masses. */
  drops(h, r) { const n = r.int(4, 10), fs = []; for (let i = 0; i < n; i++) { const a = r() * TAU, q = r.in(.1, .62), s = r.in(.14, .42) * (1.2 - q); fs.push(quad(Math.cos(a) * q, r.in(-.6, .6), Math.sin(a) * q, s, s * r.in(.8, 1.5), s, 2)); } return dress(all(fs, r.in(.15, .4)), { ...h, steps: 0 }, r, h.rich > .6 ? .7 : .1); },
  /** A block with its inside cut away. */
  carved(h, r) { const f = quad(0, 0, 0, r.in(.35, .85), r.in(.55, .95), r.in(.35, .85), h.soft > .5 ? r.in(2, 4) : 9); return dress(f, { ...h, hollow: h.hollow === 'none' ? r.pick({ gyroid: 1, cells: 1, slots: .5 }) : h.hollow }, r, .9); },
  /** Blades set around a middle, like a flower, a turbine or a saw. */
  blades(h, r) { const n = h.sides * r.int(1, 2) + r.int(0, 3), l = r.in(.55, .85), w = r.in(.08, .24), t = r.in(.014, .045), rise = r.in(-.2, .8), curl = r.in(-1, 1.6), rows = r.int(1, 3), fs = []; for (let k = 0; k < rows; k++) { const s = 1 - k * .27, u = rise + k * .35; fs.push(fold(n + 0, (x, y, z) => { const q = clamp(x / l / s), Y = y - u * x * .6 - curl * x * x * .5 + .25 - k * .10, W = w * s * Math.sin(Math.PI * clamp(q * .9 + .1)) ** .7; return max(abs(Y) - t, abs(z) - W, x - l * s, .05 - x) * .75; }, k * Math.PI / n)); } fs.push(quad(0, -.12, 0, .15, .17, .15, h.e)); return all(fs, h.melt * .2 + .01); },
  /** A tower of floors, each one a little different from the last. */
  tower(h, r) { const n = r.int(3, 6), fs = []; let y = -.96, w = r.in(.3, .5), d = w * r.in(.6, 1); for (let i = 0; i < n; i++) { const g = r.in(.2, .55) * 1.92 / n * 2.2; fs.push(quad(r.in(-.05, .05), y + g / 2, r.in(-.05, .05), w, g / 2, d, h.soft > .65 ? 3.4 : 12)); y += g; w *= r.in(.55, .92); d *= r.in(.6, .95); if (y > .8) break; } const sl = r.in(9, 26), v = r.yes(.5); return dress((x, y, z) => { let q = all0(fs, x, y, z); return q + .012 * (v ? Math.sign(Math.sin(x * sl * 3) * Math.sin(z * sl * 3)) : Math.sign(Math.sin(y * sl * 3))); }, { ...h, steps: 0, hollow: 'none' }, r, .4); },
  /** A plain post or slab, for crowds, colonnades and debris. */
  post(h, r) { const w = r.in(.12, .4), f = quad(0, 0, 0, w, .95, w * r.in(.5, 1), h.e > 3 ? 10 : 3); return dress(h.sides > 2 && r.yes(.5) ? fold(h.sides, quad(w * .3, 0, 0, w * .8, .95, w * .5, h.e > 3 ? 10 : 3)) : f, h, r, .6); },
  pebble(h, r) { return rough(.05, 2.4, quad(0, 0, 0, r.in(.5, .9), r.in(.35, .8), r.in(.5, .9), h.soft > .5 ? 2 : r.in(1.1, 6))); }
};
const all0 = (fs, x, y, z) => { let d = 1e3; for (const f of fs) d = min(d, f(x, y, z)); return d; }, smaxBall = (f, R) => (x, y, z) => max(f(x, y, z), hyp(x, y, z) - R);
// Many parts: a coarse map says which of them are close by, and only those are asked.
function near(fs, k) {
  const G = 14, map = new Array(G ** 3), w = 2.4 / G;
  const cell = (i, j, l) => { const o = (l * G + j) * G + i; if (map[o]) return map[o]; const x = -1.2 + (i + .5) * w, y = -1.2 + (j + .5) * w, z = -1.2 + (l + .5) * w, d = fs.map(f => f(x, y, z)), m = min(...d) + w * 1.8; return map[o] = fs.filter((_, q) => d[q] < m); };
  return (x, y, z) => { const c = cell(clamp(Math.floor((x + 1.2) / w), 0, G - 1), clamp(Math.floor((y + 1.2) / w), 0, G - 1), clamp(Math.floor((z + 1.2) / w), 0, G - 1)); let a = 1e3, b = 1e3; for (let i = 0; i < c.length; i++) { const d = c[i](x, y, z); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return smin(a, b, k); };
}

// ── Things a song can be about. The words name them; the song's habits decide how they are built. ──
const sil = (depth, round, f2) => (x, y, z) => { const d = f2(x, y), w = abs(z) - depth; return min(max(d, w), 0) + hyp(max(d, 0), max(w, 0)) - round; };
export const THINGS = {
  heart(h, r) { const k = r.in(.95, 1.1), f = (x, y, z) => { x *= 1.22; y = y * 1.18 * k + .12; z *= 1.3; const a = x * x + 2.25 * z * z + y * y - 1, v = a * a * a - (x * x + .1125 * z * z) * y * y * y; return Math.cbrt(v) * .3; }; return dress(f, { ...h, twist: 0, bend: 0, steps: 0, hollow: h.hollow === 'gyroid' ? 'none' : h.hollow, wall: h.wall * .6 }, r, h.rich > .4 ? .7 : .1); },
  moon(h, r) { const o = r.in(.24, .42); return rough(.015, 5, (x, y, z) => smax(hyp(x, y, z) - .9, .74 - hyp(x - o, y - .16, z), .03)); },
  sun(h, r) { const n = r.int(10, 20), l = r.in(.8, .97), core = r.in(.36, .52), wavy = r.yes(.4) ? .09 : 0; return all([h.hollow === 'none' ? quad(0, 0, 0, core, core, core, 2) : dress(quad(0, 0, 0, core, core, core, 2), { ...h, twist: 0, bend: 0 }, r, .5), (x, y, z) => { const q = hyp(x, y), a = Math.atan2(y, x) + wavy * Math.sin(q * 16), s = TAU / n, i = Math.floor(a / s + .5), u = (a - i * s) * q, L = i % 2 ? l : l * .78, w = .085 * (1 - (q - core) / (L - core + .02)) + .012; return max(hyp(u, z) - w, q - L, core * .9 - q); }], .04); },
  star(h, r) { const n = r.pick({ 4: 1, 5: 1.4, 6: 1, 8: 1 }) * 1, f = quad(0, 0, 0, .34, .34, .34, h.e); return all([f, tip(turn([1, 0, 0], Math.PI / 2), fold(n, (x, y, z) => { const w = .26 * (1 - x / .97); return (max(abs(y), abs(z)) * .8 + .2 * hyp(y, z) - w) * .6; }))], .04 + h.melt * .2); },
  flower(h, r) { const g = r.int(2, 4), n = r.int(5, 9), fs = [quad(0, -.05, 0, .16, .16, .16, 2)], open = r.in(.3, 1.1); for (let k = 0; k < g; k++) { const s = .95 - k * .2, up = open + k * .45; fs.push(fold(n, (x, y, z) => { const q = clamp(x / s), Y = y - up * x * x * .9 - .05 * k + .22 + z * z * 1.1, W = .36 * s * pow(Math.sin(Math.PI * clamp(q * .86 + .1)), .6); return max(abs(Y) - .022, (abs(z) - W) * .8, x - s) * .7; }, k * Math.PI / n)); } return all(fs, .03); },
  bird(h, r) { const b = quad(0, 0, 0, .085, .085, .36, 2.2), up = r.in(.2, .7); return all([b, quad(0, .05, .36, .07, .07, .1, 2), (x, y, z) => { x = abs(x); const q = clamp(x / .95), Y = y - up * Math.sin(q * 2.2) * .45, c = .24 * (1 - q * .75), Z = z - .06 + q * q * .34; return max(abs(Y) - .02 - .03 * (1 - q), abs(Z) - c, x - .95) * .7; }, (x, y, z) => max(abs(y) - .015, abs(x) - .05 + (z + .3) * .35, z + .32, -z - .62) * .7], .05); },
  eye(h, r) { const lid = r.in(.4, .6); return all([quad(0, 0, 0, .42, .42, .42, 2), (x, y, z) => { const a = hyp(x, y * (1.9 - lid)) - .95 + .25 * x * x; return hyp(max(abs(a), 0), z * 1.2) - .06; }, (x, y, z) => { const a = hyp(x, y * (1.5 - lid * .4)) - .72; return hyp(a, z * 1.1) - .035; }], .06); },
  crown(h, r) { const n = r.int(5, 9); return all([(x, y, z) => max(abs(hyp(x, z) - .68 - y * .12) - .035, abs(y + .35) - .16), fold(n, (x, y, z) => { const Y = (y + .2) / .8, w = .2 * (1 - Y); return max(abs(x - .7 - y * .14) - .035, abs(z) - w, -y - .4, y - .62) * .8; }), fold(n, quad(.78, .62, 0, .075, .075, .075, 2)), (x, y, z) => hyp(hyp(x, z) - .7, y + .2) - .05], .02); },
  flame(h, r) { const k = r.in(1.6, 3); return wring(k, fold(r.int(2, 4), (x, y, z) => { const t = clamp((y + .95) / 1.9), w = .5 * Math.sin(Math.PI * pow(t, .55)) * (1 - t * .55); return (hyp(x - w * .45, z) - w * .55) * .6; })); },
  figure(h, r) { const hd = r.in(-.03, .03), coat = r.in(.14, .2), arm = r.in(.02, .10), hair = r.in(.075, .1); return all([quad(hd, .79, .01, .083, .105, .09, 2.2), quad(hd, .82, -.025, hair, .1, hair, 2), rod([0, .62, 0], [0, .7, 0], .045, .04), (x, y, z) => { const t = clamp((y + .35) / .95), w = mix(coat, .115, t) * (t > .8 ? 1 + (t - .8) * .9 : 1); return max((hyp(x, z * 1.45) - w) * .8, -.38 - y, y - .62); }, rod([.15, .55, 0], [.17 + arm, .02, .04], .043, .034), rod([-.15, .55, 0], [-.17 - arm * .6, .02, .02], .043, .034), rod([.065, -.3, 0], [.07, -.93, .01], .06, .042), rod([-.065, -.3, 0], [-.075, -.93, -.02], .06, .042), quad(.075, -.95, .05, .045, .03, .10, 3), quad(-.08, -.95, .02, .045, .03, .10, 3)], .035); },
  pair(h, r) { const a = THINGS.figure(h, r), b = THINGS.figure(h, r), q = r.in(.17, .24), s = r.in(.88, .97); return all([lean(.05, move(-q, 0, 0, 1, a)), lean(-.05, move(q, -1 + s, 0, s, tip(turn([0, 1, 0], Math.PI), b)))], .03); },
  /** A quiet face, more a memory of one than a portrait. */
  head(h, r) { const nose = r.in(.8, 1.1), jaw = r.in(.44, .54); const f = all([quad(0, .16, -.05, .56, .66, .62, 2.2), quad(0, -.36, .1, jaw, .5, .46, 2.3), (x, y, z) => { const t = clamp((.22 - y) / .42); return y > .3 || y < -.24 ? 1 : (hyp(x * 1.5, z - .5 - .17 * t * nose) - .07 - .05 * t) * .7; }, rod([-.25, .27, .47], [.25, .27, .47], .07, .07), quad(0, -.43, .52, .17, .04, .06, 2), quad(0, -.52, .51, .14, .045, .06, 2), quad(0, -.75, .42, .16, .12, .12, 2), rod([0, -.6, -.12], [0, -1.05, -.2], .27, .32)], .09), eye = quad(.21, .12, .55, .12, .055, .1, 2), eye2 = quad(-.21, .12, .55, .12, .055, .1, 2); const g = (x, y, z) => { const d = f(x, y, z); return smin(smax(d, -min(eye(x, y, z), eye2(x, y, z)) - .015, .05), max(d + .045, -.4 - d), .02); }; return h.hollow === 'none' || r.yes(.35) ? g : dress(g, { ...h, twist: 0, bend: 0, steps: h.steps ? 14 : 0 }, r, .6); },
  door(h, r) { const w = r.in(.34, .5), arch = r.yes(.5); return all([(x, y, z) => { const o = arch ? (y > .4 ? hyp(x, y - .4) - w : abs(x) - w) : max(abs(x) - w, y - .8), i = o; return max(max(i - .10, -i), abs(z) - .13, -y - .96); }, quad(0, -.93, .1, w + .24, .06, .34, 10), (x, y, z) => { const c = Math.cos(.9), s = Math.sin(.9), X = x + w, u = X * c - z * s, v = X * s + z * c; return max(abs(u - w) - w * .96, abs(v) - .02, abs(y + .08) - .82); }], .005); },
  gem(h, r) { const n = r.int(6, 10), t = r.in(.2, .4); return fold(n, (x, y) => max((x + y * .9 - .82) * .74, (x - y * 1.15 - 1.04 + .1) * .66, y - t, x - .84)); },
  tree(h, r) { const f = GROWTH.branch({ ...h, spread: .8, rich: .9, rough: 0 }, r), g = []; for (let i = 0; i < 9; i++) { const a = r() * TAU, q = r.in(0, .5); g.push(quad(Math.cos(a) * q, r.in(.15, .7), Math.sin(a) * q, r.in(.2, .36), r.in(.13, .26), r.in(.2, .36), 2)); } const c = rough(.09, 5, all(g, .1)); return h.soft > .35 ? (x, y, z) => min(f(x, y, z), c(x, y, z)) : f; },
  peak(h, r) { const s = r() * 50, a = r.in(.8, 1.3); return (x, y, z) => { const q = hyp(x, z), n = 1 - abs(noise(x * 2.2 + s, z * 2.2)) * .9, m = 1 - abs(noise(x * 5 + s, z * 5 + 9)); return max((y + .95 - 1.75 * pow(max(0, 1 - q * 1.02), a) * (.55 + .45 * n) - .16 * m * (1 - q)) * .45, q - .98, -y - .97); }; },
  engine(h, r) { const n = r.int(8, 18), fs = []; for (let k = 0; k < 3; k++) { const R = r.in(.45, .85), y = (k - 1) * .4, t = r.in(.08, .16); fs.push((x, Y, z) => { const q = hyp(x, z), a = Math.atan2(z, x), tooth = Math.sin(a * n + k) > 0 ? .07 : 0; return max(abs(q - R + .12) - .12 - tooth, abs(Y - y) - t); }); } fs.push(rod([0, -.95, 0], [0, .95, 0], .12, .12), fold(r.int(3, 6), rod([.12, 0, 0], [.7, 0, 0], .05, .05))); return tip(turn([1, 0, .3], r.in(.2, 1.3)), all(fs, .005)); },
  bolt(h, r) { // a flash of lightning, cut from sheet metal
    const k = r.in(.8, 1.2), P = [[.18, 1], [-.5 * k, -.06], [-.08, -.06], [-.26, -1], [.5 * k, .22], [.06, .22], [.46, 1]], th = r.in(.09, .2); return (x, y, z) => { let d = 9, side = 1; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[i], [bx, by] = P[j], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)); d = min(d, hyp(wx - ex * t, wy - ey * t, 0)); const c1 = y >= ay, c2 = y < by, c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) side = -side; } d *= side; const e = abs(z) - th * (1 - .35 * clamp(-d * 5)); return min(max(d, e), 0) + hyp(max(d, 0), max(e, 0), 0) - .012; }; },
  tower: (h, r) => GROWTH.tower(h, r), rings: (h, r) => GROWTH.rings(h, r)
};

// ── From rule to mesh ──
const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
/** Surface nets: one point per crossed cell, pulled onto the surface. n is the number of cells along one side. */
export function skin(f, n, B = 1.06) {
  const N = n + 1, step = 2 * B / n, g = new Float32Array(N * N * N).fill(9), at = i => -B + i * step;
  // Look coarsely first, then closely only where the surface can be.
  const q = 4, C = Math.ceil(n / q); for (let k = 0; k < C; k++) for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const c = f(at(i * q + q / 2), at(j * q + q / 2), at(k * q + q / 2)); if (abs(c) > step * q * 1.9) { if (c < 0) for (let z = k * q; z <= min(n, k * q + q); z++) for (let y = j * q; y <= min(n, j * q + q); y++) for (let x = i * q; x <= min(n, i * q + q); x++) { const o = (z * N + y) * N + x; if (g[o] === 9) g[o] = -9; } continue; } for (let z = k * q; z <= min(n, k * q + q); z++) for (let y = j * q; y <= min(n, j * q + q); y++) for (let x = i * q; x <= min(n, i * q + q); x++) { const o = (z * N + y) * N + x; if (abs(g[o]) === 9) g[o] = f(at(x), at(y), at(z)); } }
  const id = new Int32Array(n * n * n).fill(-1), P = [], I = [];
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (k * N + j) * N + i, v = [g[o], g[o + 1], g[o + N], g[o + N + 1], g[o + N * N], g[o + N * N + 1], g[o + N * N + N], g[o + N * N + N + 1]]; let m = 0; for (let c = 0; c < 8; c++) if (v[c] < 0) m++; if (!m || m === 8) continue;
    let x = 0, y = 0, z = 0, c = 0; for (const [a, b] of EDGE) { if ((v[a] < 0) === (v[b] < 0)) continue; const t = clamp(v[a] / (v[a] - v[b]), .02, .98), A = CORNER[a], D = CORNER[b]; x += mix(A[0], D[0], t); y += mix(A[1], D[1], t); z += mix(A[2], D[2], t); c++; }
    id[(k * n + j) * n + i] = P.length / 3; P.push(at(i + x / c), at(j + y / c), at(k + z / c));
  }
  const S = [n * n, n, 1], quadAt = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); };
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (k * N + j) * N + i, a = g[o] < 0, w = (k * n + j) * n + i; if (j && k && a !== g[o + 1] < 0) quadAt(id[w - S[0] - S[1]], id[w - S[0]], id[w - S[1]], id[w], a); if (i && k && a !== g[o + N] < 0) quadAt(id[w - S[0] - S[2]], id[w - S[2]], id[w - S[0]], id[w], a); if (i && j && a !== g[o + N * N] < 0) quadAt(id[w - S[1] - S[2]], id[w - S[1]], id[w - S[2]], id[w], a); }
  // Settle each point on the true surface and note which way it faces, how sheltered it is, and how thin the form is there.
  const nv = P.length / 3, pos = new Float32Array(P), nor = new Float32Array(nv * 3), ex = new Float32Array(nv * 4), h = step * .45;
  for (let i = 0; i < nv; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], a = 0, b = 0, c = 0; const slope = e => { a = f(x + e, y, z) - f(x - e, y, z); b = f(x, y + e, z) - f(x, y - e, z); c = f(x, y, z + e) - f(x, y, z - e); const l = hyp(a, b, c) || 1; a /= l; b /= l; c /= l; return l / (2 * e); };
    const s = slope(h), d = clamp(f(x, y, z) / max(s, .35), -step * .6, step * .6); x -= a * d; y -= b * d; z -= c * d; slope(h * .7);
    pos.set([x, y, z], i * 3); nor.set([a, b, c], i * 3); let ao = 0, w = 1, th = 0; for (const e of [.035, .1, .24]) { ao += w * clamp((e - f(x + a * e, y + b * e, z + c * e)) / e); w *= .75; } for (const e of [.08, .2]) th += clamp((e + f(x - a * e, y - b * e, z - c * e)) / e) * .5;
    ex.set([clamp(1 - ao / 2.31 * 1.25), clamp(th), clamp((y + 1) / 2), clamp(hyp(x, y, z))], i * 4);
  }
  return { pos, nor, ex, idx: new Uint32Array(I) };
}
/** A tube swept along a curve: knots, and the paths of strange attractors. */
export function thread(h, r, skip = 1, m = 7, n = 1400) {
  const kind = r.pick({ knot: 1, thomas: .8, aizawa: .8, rose: 1 }), pts = []; let w = r.in(.012, .05);
  if (kind === 'knot') { const p = r.int(2, 7), q = r.int(3, 11), a = r.in(.2, .45), b = r.in(.3, .8); for (let i = 0; i <= n; i++) { const t = i / n * TAU, R = .62 + a * Math.cos(q * t); pts.push([R * Math.cos(p * t), b * Math.sin(q * t), R * Math.sin(p * t)]); } w = r.in(.02, .06); }
  else if (kind === 'rose') { const a = r.int(2, 6), b = r.int(3, 9), c = r.int(1, 7), d1 = r() * 6, d2 = r() * 6; for (let i = 0; i <= n; i++) { const t = i / n * TAU; pts.push([Math.sin(a * t + d1), Math.sin(b * t + d2), Math.sin(c * t)].map(x => x * .85)); } }
  else { let p = [r.in(.1, .6), r.in(.1, .5), .1]; const b = r.in(.17, .21), A = r.in(.7, .98), step = kind === 'thomas' ? .055 : .012; for (let i = 0; i < 400 + n; i++) { for (let k = 0; k < 2; k++) { const [x, y, z] = p; p = kind === 'thomas' ? add(p, [Math.sin(y) - b * x, Math.sin(z) - b * y, Math.sin(x) - b * z], step) : add(p, [(z - .7) * x - 3.5 * y, 3.5 * x + (z - .7) * y, .6 + A * z - z ** 3 / 3 - (x * x + y * y) * (1 + .25 * z) + .1 * z * x ** 3], step); } if (i >= 400) pts.push(p.slice()); } let c = [0, 0, 0]; for (const q of pts) c = add(c, q, 1 / pts.length); let R = 0; pts.forEach((q, i) => { pts[i] = sub(q, c); R = max(R, len(pts[i])); }); pts.forEach((q, i) => { pts[i] = q.map(x => x / R * .97); }); w = r.in(.007, .022); }
  if (skip > 1) { const few = pts.filter((_, i) => i % skip === 0); few.push(pts[pts.length - 1]); pts.length = 0; pts.push(...few); }
  const N = pts.length, pos = new Float32Array(N * m * 3), nor = new Float32Array(N * m * 3), ex = new Float32Array(N * m * 4), idx = []; let u = [0, 1, 0];
  for (let i = 0; i < N; i++) { const d = unit(sub(pts[min(N - 1, i + 1)], pts[max(0, i - 1)])); u = unit(sub(u, d.map(x => x * (u[0] * d[0] + u[1] * d[1] + u[2] * d[2])))); const v = cross(d, u), W = w * (kind === 'knot' ? 1 : .55 + .45 * Math.sin(i / N * 40)); for (let k = 0; k < m; k++) { const a = k / m * TAU, c = Math.cos(a), s = Math.sin(a), q = add([u[0] * c, u[1] * c, u[2] * c], v, s), o = i * m + k; nor.set(q, o * 3); pos.set(add(pts[i], q, W), o * 3); ex.set([.9, .5, i / N, clamp(len(pts[i]))], o * 4); if (i < N - 1) { const e = i * m + (k + 1) % m; idx.push(o, e, o + m, e, e + m, o + m); } } }
  return { pos, nor, ex, idx: new Uint32Array(idx) };
}
/** A hanging or flying sheet of cloth. */
export function veil(h, r, nx = 90, ny = 60) {
  const pl = r.in(3, 9), dp = r.in(.05, .16), gather = r.in(0, .7), curl = r.in(0, 2.6), a1 = r() * 6, f = (u, v) => { const x = (u - .5) * 2, y = 1 - v * 2, g = mix(1, 1 - gather, Math.sin(v * Math.PI)), w = dp * (.35 + v) * (Math.sin(u * TAU * pl + a1 + v * 1.7) + .4 * Math.sin(u * TAU * pl * 2.3 + v * 3)), t = x * curl; return curl > .4 ? [Math.sin(t) / curl * (1 + w) * g, y, (1 - Math.cos(t)) / curl * (1 + w) + w - .4] : [x * g, y, w]; };
  const pos = [], nor = [], ex = [], idx = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, p = f(u, v), e = 1e-3, n = unit(cross(sub(f(u + e, v), p), sub(f(u, v + e), p))); pos.push(...p); nor.push(...n); ex.push(.65 + .35 * clamp(n[2] ** 2), 1, v, u); if (i < nx && j < ny) { const o = j * (nx + 1) + i; idx.push(o, o + 1, o + nx + 1, o + 1, o + nx + 2, o + nx + 1); } }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), ex: new Float32Array(ex), idx: new Uint32Array(idx), sheet: true };
}
/** Small numbers instead of big ones: a sixth of the memory, and nothing the eye can see. */
export function pack(m) {
  const n = m.pos.length / 3, b = new ArrayBuffer(n * 16), i16 = new Int16Array(b), i8 = new Int8Array(b), u8 = new Uint8Array(b); let R = 0;
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { i16[i * 8 + k] = clamp(m.pos[i * 3 + k] / 1.2, -1, 1) * 32767; i8[i * 16 + 8 + k] = clamp(m.nor[i * 3 + k], -1, 1) * 127; } R = max(R, hyp(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2])); for (let k = 0; k < 4; k++) u8[i * 16 + 12 + k] = m.ex[i * 4 + k] * 255; }
  return { v: new Uint8Array(b), i: n < 65536 ? Uint16Array.from(m.idx) : m.idx, n, R, sheet: !!m.sheet };
}
/** Is a form worth looking at? It is felt out on a coarse grid: how much surface can be seen for its bulk, how broken its outline is
 *  from three sides, and how deep its relief goes. A lump scores near 0, something with limbs, hollows and edges around 1. */
export function judge(f, N = 20) {
  const M = N + 2, w = 2.12 / N, at = i => -1.06 + (i - .5) * w, g = new Uint8Array(M ** 3), side = [new Uint8Array(M * M), new Uint8Array(M * M), new Uint8Array(M * M)], D = [1, -1, M, -M, M * M, -M * M]; let V = 0, A = 0, open = 0, deep = 0;
  for (let k = 1; k <= N; k++) for (let j = 1; j <= N; j++) for (let i = 1; i <= N; i++) if (f(at(i), at(j), at(k)) < 0) { g[(k * M + j) * M + i] = 1; V++; side[0][j * M + i] = side[1][j * M + k] = side[2][k * M + i] = 1; }
  if (V < 30) return .3;
  // Only what can be seen from outside counts: pour air around it and see where it stops.
  const pour = [0]; g[0] = 2; while (pour.length) { const o = pour.pop(); for (const d of D) { const q = o + d; if (q < 0 || q >= g.length) continue; if (g[q] === 1) A++; else if (!g[q]) { g[q] = 2; pour.push(q); } } }
  let body = V; for (const x of g) if (!x) body++;
  for (const s of side) { let fill = 0, span = 0; for (let q = 0; q < 2; q++) for (let j = 0; j < M; j++) { let a = -1, b = -2; for (let i = 0; i < M; i++) if (s[q ? i * M + j : j * M + i]) { if (a < 0) a = i; b = i; fill += .5; } span += (b - a + 1) * .5; } open += (1 - fill / max(1, span)) / 3; }
  // Relief: how much the front jumps from one place to the next, seen from two sides.
  for (const [u, v, d] of [[1, M, M * M], [M * M, M, 1]]) { let n = 0, jump = 0; for (let j = 1; j <= N; j++) { let last = -1; for (let i = 1; i <= N; i++) { let k = 1; while (k <= N && g[i * u + j * v + k * d] !== 1) k++; if (k > N) { last = -1; continue; } if (last > 0) { n++; if (abs(k - last) > 1) jump++; } last = k; } } deep += .5 * jump / max(1, n); }
  return clamp((A * .667 / body ** .667 - 5.6) / 12) * .7 + clamp(open * 3) * .5 + clamp(deep * 2.5) * .5;
}
/** Grow several, keep the first one that is worth looking at. Dull ones are opened up, stepped or turned before the next try. */
function best(kind, h, seed) {
  const make = GROWTH[kind]; if (!make || kind === 'pebble' || kind === 'post') return (THINGS[kind] || make)(h, dice(seed)); let top = -1, keep = null;
  for (let q = 0; q < 7; q++) {
    const r = dice(seed + q * 409), b = dice(seed + q * 31 + 7), H = q < 2 ? h : { ...h, hollow: h.hollow === 'none' && b.yes(.6) ? b.pick({ gyroid: 1, cells: 1, slots: .7, bands: .5 }) : h.hollow, wall: h.wall * b.in(.6, 1), melt: h.melt * .5, rich: max(h.rich, b.in(.5, 1)), steps: h.steps || (b.yes(.25) ? b.int(5, 12) : 0), twist: abs(h.twist) > .3 ? h.twist : b.yes(.4) ? b.side() * b.in(.6, 2.4) : h.twist };
    const f = make(H, r), s = judge(f); if (s > top) { top = s; keep = f; } if (s > .66) break;
  }
  return keep;
}
/** Grow one form in up to four sizes, each with half the detail of the one before: near, middle, far, and hardly there. */
export function grow(kind, h, seed, size = 64, levels = 4) {
  if (kind === 'thread') return [[1, 7], [3, 5], [7, 3], [14, 3]].slice(size > 60 ? 0 : 1).map(([k, m]) => pack(thread(h, dice(seed), k, m))); if (kind === 'veil') return [[90, 60], [44, 28], [22, 14], [11, 7]].slice(size > 60 ? 0 : 1).map(([a, b]) => pack(veil(h, dice(seed), a, b)));
  const f = best(kind, h, seed), out = []; for (let l = 0; l < levels; l++) { let m = skin(f, Math.max(9, Math.round(size / (1 << l)))); if (!l && m.pos.length > 9e4) { size *= Math.sqrt(9e4 / m.pos.length) * .97; m = skin(f, Math.round(size)); } // thirty thousand points are enough for anything
    if (m.idx.length < 90) break; out.push(pack(m)); if (size / (1 << l) <= 9) break; } if (!out.length) return grow('pebble', h, seed + 1, size, levels); return out;
}
/** A plainer version of the same habits, for things that appear by the hundred: detail nobody can see only turns into noise. */
export const plain = (h, r) => r.yes(.7) ? { ...h, hollow: 'none', rough: 0, steps: h.steps ? Math.min(6, h.steps) : 0, rich: h.rich * .6 } : { ...h, rough: 0, hole: h.hole * .6 };
