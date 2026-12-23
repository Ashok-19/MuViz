// The things a place is built from, as small meshes: position, normal and (part, u, v) for every corner.
// Part tells the shader what a surface is made of: 0 body, 1 light, 2 glass, 3 dark trim.
class Mesh {
  constructor() { this.v = []; this.i = []; }
  at(p, n, u) { this.v.push(...p, ...n, ...u); return this.v.length / 9 - 1; }
  // Every triangle is turned so that it faces the way its corners say it does.
  tri(a, b, c) {
    const V = this.v, P = k => [V[k * 9], V[k * 9 + 1], V[k * 9 + 2]], N = k => [V[k * 9 + 3], V[k * 9 + 4], V[k * 9 + 5]], [A, B, C] = [P(a), P(b), P(c)], e = B.map((x, j) => x - A[j]), f = C.map((x, j) => x - A[j]);
    const x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], n = N(a).map((q, j) => q + N(b)[j] + N(c)[j]); if (x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0) this.i.push(a, c, b); else this.i.push(a, b, c);
  }
  quad(p, n, part = 0, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) { const k = p.map((q, j) => this.at(q, Array.isArray(n[0]) ? n[j] : n, [part, ...uv[j]])); this.tri(k[0], k[1], k[2]); this.tri(k[0], k[2], k[3]); }
  box(x0, x1, y0, y1, z0, z1, part = 0, floor = true) {
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], part); this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], part);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], part); this.quad([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], part);
    this.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], part); if (floor) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], part); return this;
  }
  // A tube along a list of [x, y, z, radius].
  tube(pts, sides = 8, part = 0) {
    const rings = pts.map((p, k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), s = norm(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), t = cross(s, d), r = []; for (let j = 0; j <= sides; j++) { const g = j / sides * Math.PI * 2, n = s.map((x, m) => x * Math.cos(g) + t[m] * Math.sin(g)); r.push(this.at([0, 1, 2].map(m => p[m] + n[m] * p[3]), n, [part, j / sides, k / (pts.length - 1)])); } return r; });
    for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < sides; j++) { this.tri(rings[k][j], rings[k][j + 1], rings[k + 1][j + 1]); this.tri(rings[k][j], rings[k + 1][j + 1], rings[k + 1][j]); } return this;
  }
  ball(cx, cy, cz, rx, ry, rz, part = 0, a = 14, b = 9) {
    const g = []; for (let i = 0; i <= b; i++) for (let j = 0; j <= a; j++) { const p = i / b * Math.PI, q = j / a * Math.PI * 2, n = [Math.sin(p) * Math.cos(q), Math.cos(p), Math.sin(p) * Math.sin(q)]; g.push(this.at([cx + n[0] * rx, cy + n[1] * ry, cz + n[2] * rz], norm([n[0] / rx, n[1] / ry, n[2] / rz]), [part, j / a, i / b])); }
    for (let i = 0; i < b; i++) for (let j = 0; j < a; j++) { const k = i * (a + 1) + j; if (i) this.tri(g[k], g[k + 1], g[k + a + 2]); if (i < b - 1) this.tri(g[k], g[k + a + 2], g[k + a + 1]); } return this;
  }
}
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function car() {
  // Cut like bread: [z, half width, sill, shoulder, roof, roof half width], nose at +z.
  const S = [[-2.22, .80, .42, .80, .80, .62], [-2.16, .90, .30, .93, .93, .66], [-1.9, .95, .22, .97, .985, .66], [-1.45, .97, .2, .95, 1.10, .60], [-.95, .955, .2, .90, 1.235, .555], [-.35, .94, .2, .87, 1.275, .55], [.15, .93, .2, .85, 1.235, .55], [.7, .925, .2, .83, 1.03, .58], [1.05, .925, .2, .80, .85, .62], [1.6, .92, .2, .70, .74, .62], [2.0, .86, .24, .60, .62, .56], [2.24, .66, .32, .48, .48, .44]];
  const m = new Mesh(), n = 7, R = S.map(([z, w, lo, sh, ro, rw]) => { const half = [[w * .92, lo], [w, lo + (sh - lo) * .35], [w * .985, sh - .07], [w * .9, sh], [rw + (w * .9 - rw) * .32, sh + (ro - sh) * .62], [rw, ro - (ro - sh) * .1], [rw * .5, ro + .012]]; return [...half, [0, ro + .02], ...half.slice().reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]); });
  const N = (k, j) => { const a = R[k][Math.max(0, j - 1)], b = R[k][Math.min(2 * n, j + 1)], c = R[Math.max(0, k - 1)][j], d = R[Math.min(R.length - 1, k + 1)][j]; const q = norm(cross(b.map((x, i) => x - a[i]), d.map((x, i) => x - c[i]))), o = [R[k][j][0], R[k][j][1] - .6, 0]; return q[0] * o[0] + q[1] * o[1] + q[2] * o[2] < 0 ? q.map(x => -x) : q; };
  for (let k = 0; k + 1 < R.length; k++) for (let j = 0; j < 2 * n; j++) { const jj = Math.min(j, 2 * n - 1 - j), glass = jj >= 3 && jj <= 4 && k >= 3 && k <= 7 || jj >= 5 && (k === 3 || k === 4 && false || k === 6 || k === 7) ? 2 : 0; m.quad([R[k][j], R[k][j + 1], R[k + 1][j + 1], R[k + 1][j]], [N(k, j), N(k, j + 1), N(k + 1, j + 1), N(k + 1, j)], glass, [[j / 14, k / 11], [(j + 1) / 14, k / 11], [(j + 1) / 14, (k + 1) / 11], [j / 14, (k + 1) / 11]]); }
  for (const k of [0, R.length - 1]) { const r = R[k], nz = [0, 0, k ? 1 : -1]; for (let j = 1; j < 2 * n; j++) m.quad([r[0], r[j], r[j + 1], r[0]], nz, 3); }
  m.box(-.6, .6, .765, .79, -2.262, -2.2, 1); for (const x of [-1, 1]) for (let i = 0; i < 3; i++) m.box(x * (.70 - i * .0) + (i - 1) * .085 - .034, x * .70 + (i - 1) * .085 + .034, .70, .80, -2.26, -2.14, 1); m.box(-.84, .84, .66, .84, -2.235, -2.1, 3); // tail light: one bar with heavier ends
  m.box(-.9, .9, .24, .44, -2.2, -2.0, 3); m.box(-.84, .84, 1.02, 1.05, -2.2, -1.95, 3); // bumper and a small wing
  for (const x of [-1, 1]) m.box(x * .8 - .12, x * .8 + .12, .56, .63, 2.02, 2.2, 1);
  for (const x of [-1, 1]) for (const z of [-1.36, 1.4]) { const r = []; for (const w of [-.13, .13]) r.push([x * .84 + w, .33, z, .33]); m.tube([[r[0][0], .33, z, .02], ...r, [r[1][0], .33, z, .02]], 14, 3); }
  return m;
}

export function shapes() {
  const o = {}, make = (k, f) => { const m = new Mesh(); o[k] = f(m) || m; };
  make('box', m => { m.box(-.5, .5, 0, 1, -.5, .5, 0, false); }); make('slab', m => { m.box(-.5, .5, 0, 1, -.5, .5); }); make('ball', m => { m.ball(0, 0, 0, 1, 1, 1, 0); }); make('column', m => { m.tube([[0, 0, 0, .5], [0, 1, 0, .5]], 12); });
  make('lamp', m => { m.tube([[0, 0, 0, .13], [0, .6, 0, .11], [0, 7.4, 0, .06], [-.25, 8.1, 0, .05], [-.9, 8.5, 0, .045], [-2.3, 8.62, 0, .04]], 6); m.box(-3.1, -2.0, 8.52, 8.62, -.17, .17, 3); m.box(-3.0, -2.1, 8.47, 8.52, -.14, .14, 1); }); // reaches out over the road
  make('car', car); make('shell', m => { const n = 18, P = []; for (let j = 0; j <= n; j++) { const a = j / n * Math.PI, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.pow(Math.abs(c) ** 3 + s ** 3, 1 / 3); P.push([c * k, s * k, a]); } for (let j = 0; j < n; j++) for (let q = 0; q < 2; q++) { const [a, b] = [P[j], P[j + 1]]; m.quad([[a[0], a[1], q / 2], [b[0], b[1], q / 2], [b[0], b[1], (q + 1) / 2], [a[0], a[1], (q + 1) / 2]], [[-Math.cos(a[2]), -Math.sin(a[2]), 0], [-Math.cos(b[2]), -Math.sin(b[2]), 0], [-Math.cos(b[2]), -Math.sin(b[2]), 0], [-Math.cos(a[2]), -Math.sin(a[2]), 0]], 0, [[j / n, q / 2], [(j + 1) / n, q / 2], [(j + 1) / n, (q + 1) / 2], [j / n, (q + 1) / 2]]); } });
  make('sheet', m => { m.quad([[-.5, 0, 0], [.5, 0, 0], [.5, 1, 0], [-.5, 1, 0]], [0, 0, -1]); });
  make('cone', m => { const n = 20; for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2, b = (j + 1) / n * Math.PI * 2, c = [Math.cos(a), Math.sin(a)], d = [Math.cos(b), Math.sin(b)]; m.quad([[c[0] * .04, 0, c[1] * .04], [d[0] * .04, 0, d[1] * .04], [d[0], 1, d[1]], [c[0], 1, c[1]]], [[c[0], 0, c[1]], [d[0], 0, d[1]], [d[0], 0, d[1]], [c[0], 0, c[1]]]); } });
  // A paper lantern: a glowing body with a dark cap and base.
  make('lantern', m => { m.tube([[0, -.6, 0, .34], [0, -.32, 0, .48], [0, .32, 0, .48], [0, .6, 0, .34]], 9, 1); m.tube([[0, .56, 0, .35], [0, .7, 0, .3], [0, .72, 0, .02]], 9, 3); m.tube([[0, -.72, 0, .02], [0, -.7, 0, .28]], 9, 3); });
  make('boat', m => { const S = [[-2.6, .1, .62, .55], [-2.1, .5, .40, .12], [-1, .78, .34, -.05], [.2, .82, .34, -.08], [1.3, .6, .42, 0], [2.2, .28, .62, .22], [2.8, .04, .95, .7]]; for (let k = 0; k + 1 < S.length; k++) for (const x of [-1, 1]) { const [a, b] = [S[k], S[k + 1]]; m.quad([[x * a[1] * .4, a[3], a[0]], [x * a[1], a[2], a[0]], [x * b[1], b[2], b[0]], [x * b[1] * .4, b[3], b[0]]], [x * .8, -.5, 0]); m.quad([[x * a[1], a[2], a[0]], [0, a[3] + .15, a[0]], [0, b[3] + .15, b[0]], [x * b[1], b[2], b[0]]], [-x * .3, .9, 0], 3); } m.tube([[0, .1, -1.9, .035], [0, 1.9, -1.9, .03], [0, 2.05, -1.6, .025]], 5, 3); m.ball(0, 1.78, -1.55, .17, .24, .17, 1, 10, 7);
    m.tube([[0, .15, .5, .36], [0, .5, .5, .34], [0, .85, .47, .22], [0, 1.02, .46, .12]], 10, 3); m.ball(0, 1.16, .45, .135, .16, .14, 3, 10, 8); m.quad([[-.7, .3, -.9], [.7, .3, -.9], [.7, .3, -.6], [-.7, .3, -.6]], [0, 1, 0], 0); m.quad([[-.4, -.02, -2.2], [.4, -.02, -2.2], [.5, .42, -2.25], [-.5, .42, -2.25]], [0, .2, -1], 0); });
  make('tree', m => { let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; const go = (p, d, len, rad, k) => { const q = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len], mid = [(p[0] + q[0]) / 2 + (r() - .5) * len * .12, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2 + (r() - .5) * len * .12]; m.tube([[...p, rad], [...mid, rad * .82], [...q, rad * .64]], k > 2 ? 6 : 4); if (!k) return; const n = k > 2 ? 3 : 2 + (r() > .5 ? 1 : 0); for (let i = 0; i < n; i++) { const a = (i + r() * .7) / n * Math.PI * 2, sp = .42 + r() * .4; go(q, norm([d[0] + Math.cos(a) * sp, d[1] * .9 + .12, d[2] + Math.sin(a) * sp]), len * (.62 + r() * .2), rad * .6, k - 1); } }; go([0, 0, 0], [0, 1, 0], .34, .035, 4); });
  make('leaf', m => { m.quad([[-.5, -.5, 0], [.5, -.5, 0], [.5, .5, 0], [-.5, .5, 0]], [0, 0, -1]); });
  make('rock', m => { m.ball(0, .3, 0, .5, .7, .5, 0, 20, 14); });
  // A palm: a leaning trunk and a crown of drooping leaves.
  make('palm', m => { m.tube([[0, 0, 0, .028], [.03, .3, 0, .02], [.09, .65, 0, .016], [.19, .97, 0, .014]], 7); for (let k = 0; k < 11; k++) { const a = k / 11 * Math.PI * 2 + (k % 2) * .2, L = .36 + (k % 3) * .05, up = .16 - (k % 3) * .07; let p = [.19, .97, 0], w = .012; for (let i = 1; i <= 6; i++) { const u = i / 6, r = L * u, q = [.19 + Math.cos(a) * r, .97 + up * Math.sin(u * 2.2) - .34 * u * u * u - .05 * u, Math.sin(a) * r], v = .055 * Math.sin(Math.min(1, u * 1.05) * Math.PI) ** .6 + .002, s = [-Math.sin(a), 0, Math.cos(a)]; for (const e of [-1, 1]) m.quad([[p[0], p[1], p[2]], [q[0], q[1], q[2]], [q[0] + s[0] * v * e, q[1] - v * .8, q[2] + s[2] * v * e], [p[0] + s[0] * w * e, p[1] - w * .8, p[2] + s[2] * w * e]], [s[0] * e * .5, .8, s[2] * e * .5], 2, [[u, 0], [u, 0], [u, 1], [u, 1]]); p = q; w = v; } } });
  make('pine', m => { m.tube([[0, 0, 0, .025], [0, .3, 0, .02]], 6); for (let k = 0; k < 6; k++) { const y = .12 + k * .145, r = .25 * (1 - k / 6.6), n = 9; for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2, b = (j + 1) / n * Math.PI * 2, z = j % 2 ? 1 : .82, z2 = j % 2 ? .82 : 1; const t = [0, y + .24, 0], p = [Math.cos(a) * r * z, y - .03 * z, Math.sin(a) * r * z], q = [Math.cos(b) * r * z2, y - .03 * z2, Math.sin(b) * r * z2], c = (a + b) / 2, N = [Math.cos(c) * .8, .6, Math.sin(c) * .8]; m.quad([t, p, q, t], N, 2, [[0, 0], [0, 1], [1, 1], [0, 0]]); } } });
  make('bird', m => { for (const e of [-1, 1]) { m.quad([[0, 0, .10], [e * .5, 0, .06], [e * .5, 0, -.08], [0, 0, -.12]], [0, 1, 0]); m.quad([[e * .5, 0, .06], [e * 1.1, 0, -.10], [e * 1.1, 0, -.13], [e * .5, 0, -.08]], [0, 1, 0]); } m.tube([[0, 0, .3, .01], [0, .01, .18, .045], [0, 0, -.1, .05], [0, 0, -.42, .012]], 6); });
  const v = [], idx = [], out = {}; for (const k in o) { const m = o[k], base = v.length / 9; out[k] = { first: idx.length, count: m.i.length }; for (const x of m.v) v.push(x); for (const x of m.i) idx.push(x + base); }
  return { v: new Float32Array(v), i: new Uint32Array(idx), part: out };
}
