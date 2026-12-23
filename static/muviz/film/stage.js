// Shoots the film: the place, its reflection, the mist, the shutter, the film stock.
import { GL } from '../gl.js';
import { BANDS } from '../analyse.js';
import { ROWS, CURVES, PAST, PER_SEC } from '../listen.js';
import * as X from './glsl.js';
import { shapes } from './shapes.js';
import { clamp, mix, ss } from './tools.js';

const NL = 18, NEAR = .2, FAR = 1600, GRID = [60, 110], halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const mixc = (a, b, k) => a.map((x, i) => mix(x, b[i], k)), QUIET = { level: 0, kick: 0, sinceDrop: 99 };
function split(w, n) { const L = w.join(' ').length / n, o = ['']; for (const x of w) { if (o[o.length - 1].length + x.length / 2 > L && o.length < n && o[o.length - 1]) o.push(''); o[o.length - 1] += (o[o.length - 1] ? ' ' : '') + x; } return o; }
const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };

export class Stage {
  constructor(gl, { pixels = 900000, calm = false, lamps = NL } = {}) {
    this.most = Math.min(NL, lamps); this.sight = lamps < NL ? .7 : 1;
    const g = this.g = new GL(gl); this.gl = gl; this.pixels = pixels; this.scale = 1; this.calm = calm; this.film = null; this.n = 0; this.bloom = [];
    this.P = { solid: g.program(X.SOLID, X.SOLID_V), ground: g.program(X.GROUND, X.GROUND_V), sky: g.program(X.SKY, X.SKY_V), glow: g.program(X.GLOW, X.GLOW_V), beam: g.program(X.BEAM, X.BEAM_V), words: g.program(X.WORDS, X.WORDS_V), bits: g.program(X.BITS, X.BITS_V), burst: g.program(X.BURST, X.BURST_V), haze: g.program(X.HAZE), join: g.program(X.JOIN), steady: g.program(X.STEADY), shutter: g.program(X.SHUTTER), down: g.program(X.DOWN), up: g.program(X.UP), guard: g.program(X.GUARD), lens: g.program(X.LENS) };
    this.bandTex = g.texture(BANDS, ROWS, 'R8', 'RED', 'UNSIGNED_BYTE', null); this.nowTex = g.texture(BANDS, 1, 'R8', 'RED', 'UNSIGNED_BYTE', null); this.lineTex = g.texture(ROWS, CURVES.length, 'R32F', 'RED', 'FLOAT', null, { filter: 'NEAREST' }); this.blank = g.texture(1, 1, 'R8', 'RED', 'UNSIGNED_BYTE', new Uint8Array(1)); this.mapTex = null; this.typeTex = null;
    const m = shapes(); this.part = m.part; this.vbo = this.buffer(m.v); this.ibo = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
    this.live = gl.createBuffer(); this.vao = this.mesh(); this.gvao = this.sprites(); this.eye = [0, 1].map(() => g.target(32, 18)); this.L = new Float32Array(NL * 4); this.LC = new Float32Array(NL * 4); this.resize(true);
  }
  buffer(d) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; }
  mesh() { const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo); for (let i = 3; i < 6; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); return v; }
  sprites() { const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v); for (let i = 3; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); return v; }
  ready(wait) { return Object.values(this.P).map(p => this.g.ready(p, wait)).every(Boolean); }
  get broken() { return Object.values(this.P).some(p => p.state < 0); }
  target(w, h, depth) {
    const gl = this.gl, t = this.g.target(w, h); if (depth === 'read') { t.depth = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t.depth); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, t.w, t.h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); }
    if (depth === 'own') { t.rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, t.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, t.w, t.h); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.rb); }
    return t;
  }
  attach(t, depth) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); }
  resize(force) {
    const gl = this.gl, W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, k = Math.min(1, Math.sqrt(this.pixels * this.scale / (W * H))), w = Math.max(32, Math.round(W * k)), h = Math.max(32, Math.round(H * k)); if (!force && w === this.w && h === this.h) return; this.w = w; this.h = h;
    for (const t of [this.S, this.J, ...(this.H || []), this.M, this.Z, this.Q, ...this.bloom]) if (t) { this.g.free(t); if (t.rb) gl.deleteRenderbuffer(t.rb); if (t.depth) gl.deleteTexture(t.depth); }
    this.S = this.target(w, h, 'read'); this.attach(this.S, this.S.depth); this.J = this.target(w, h); this.H = [this.target(w, h), this.target(w, h)]; this.Q = this.target(w, h); this.Z = this.target(w >> 1, h >> 1); this.M = this.target(w >> 1, h >> 1, 'own'); gl.bindTexture(gl.TEXTURE_2D, this.M.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.bloom = []; let x = w, y = h; for (let i = 0; i < 7; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.bloom.push(this.target(x, y)); } this.fresh = true;
  }
  /** Load a film: its places go to the graphics card once, and then only the camera moves. */
  show(film) {
    const gl = this.gl, L = film.land; if (this.film) this.drop(); this.film = film; this.fresh = true; this.G = Object.entries(L.groups).map(([k, v]) => ({ mesh: k, ...v, b: this.buffer(v.d) })); this.glowB = this.buffer(L.glows.d); this.beamB = this.buffer(L.beams.d);
    this.mapTex = this.g.texture(2048, 1, 'RGBA8', 'RGBA', 'UNSIGNED_BYTE', L.map); this.typeTex = L.type ? this.g.texture(L.type.w, L.type.h, 'R8', 'RED', 'UNSIGNED_BYTE', L.type.data) : null;
  }
  drop() { const gl = this.gl; for (const x of this.G) gl.deleteBuffer(x.b); gl.deleteBuffer(this.glowB); gl.deleteBuffer(this.beamB); gl.deleteTexture(this.mapTex); if (this.typeTex) gl.deleteTexture(this.typeTex); }
  upload(ear) {
    const gl = this.gl; this.frac = ear.frac; this.ear = ear; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.activeTexture(gl.TEXTURE7); const sub = (t, w, h, f, ty, d) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, f, ty, d); };
    sub(this.bandTex, BANDS, ROWS, gl.RED, gl.UNSIGNED_BYTE, ear.bands); sub(this.lineTex, ROWS, CURVES.length, gl.RED, gl.FLOAT, ear.lines); sub(this.nowTex, BANDS, 1, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(ear.now, x => clamp(x) * 255));
  }
  // The same reading of the music as the shaders use, for the lamps that light the scene.
  line(k, s) { const x = clamp(s, -3.9, 8.6) * PER_SEC + PAST + this.frac, i = Math.floor(x), a = this.ear.lines, o = k * ROWS; return mix(a[o + i], a[o + i + 1], x - i); }
  play(c, seed, d) { d = Math.max(0, d); return c === 1 ? .5 + 2.1 * this.line(2, -d / 170) : c === 2 ? .4 + 2.4 * this.line(3, -d / 220) : c === 3 ? .3 + 1.7 * this.line(5, -d / 320) : c === 4 ? .25 + 2.2 * Math.pow(this.ear.now[Math.floor(seed * 47)] || 0, 1.4) : c === 5 ? .4 + 1.3 * this.line(0, -d / 240) : 1; }
  colour(h) { const p = this.film.pal; return h < .5 ? p.key : h < 1.5 ? p.accent : h < 2.5 ? p.second : h < 3.5 ? p.glow : h < 4.5 ? p.window : p.haze.map(x => x * 4); }
  lamps(v, cam, more) {
    const F = this.film, A = F.land.lights, lo = v.s - 16, hi = v.s + 150, c = []; let a = 0, b = A.length; while (a < b) { const m = (a + b) >> 1; if (A[m].s < lo) a = m + 1; else b = m; }
    const one = (l, col) => { const x = l.x + F.wx(l.s) - cam[0], y = l.y + F.wy(l.s) - cam[1], z = l.s - cam[2], d = Math.hypot(x, y, z) + (z < 0 ? 6 : 0); c.push({ x, y, z, d, l, col }); };
    for (let i = a; i < A.length && A[i].s < hi; i++) one(A[i]); for (const m of more) one(m, m.col); c.sort((p, q) => p.d - q.d); const n = Math.min(this.most, c.length), edge = c.length > n ? c[n].d : 150;
    for (let i = 0; i < n; i++) { const { x, y, z, d, l, col } = c[i], C = col || this.colour(l.hue), k = l.power * this.play(l.chan, l.seed, z) * ss(edge, edge * .72, d); this.L.set([x, y, z, l.reach], i * 4); this.LC.set([C[0] * k, C[1] * k, C[2] * k, l.down], i * 4); } this.nl = n;
  }
  common(o) { return o; }
  bind(p, vals) { const g = this.g; g.use(p, this.U); if (vals) g.set(vals); g.tex(0, 'uNoise', g.noise); g.tex(1, 'uBands', this.bandTex); g.tex(2, 'uLines', this.lineTex); g.tex(3, 'uNow', this.nowTex); g.tex(4, 'uMap', this.mapTex); g.tex(5, 'uType', this.typeTex || this.blank); g.tex(6, 'uMir', this.blank); }
  instances(b, off, stride) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < stride / 16; i++) gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, stride, off * stride + i * 16); }
  range(q, lo, hi) { const s = q.s; let a = 0, b = s.length; while (a < b) { const m = (a + b) >> 1; if (s[m] < lo) a = m + 1; else b = m; } let c = a, d = s.length; while (c < d) { const m = (c + d) >> 1; if (s[m] < hi) c = m + 1; else d = m; } return [a, c]; }
  solids(v, mirror) {
    const gl = this.gl, far = this.film.set.far || 620; this.bind(this.P.solid, { uMoonC: this.moonC, uMoonD: this.moonD }); gl.bindVertexArray(this.vao);
    for (const q of this.G) { const small = q.mesh === 'box' || q.mesh === 'lantern' || q.mesh === 'rock' || q.mesh === 'tree' || q.mesh === 'palm' || q.mesh === 'pine' ? far : q.mesh === 'lantern' ? 240 : q.mesh === 'slab' || q.mesh === 'sheet' ? 330 : 420, [a, b] = this.range(q, v.s - 14 - q.long / 2, v.s + (q.mesh === 'tree' || q.mesh === 'ball' ? Math.min(small, 230) : small) * this.sight * (mirror ? .7 : 1)); if (b <= a) continue; const m = this.part[q.mesh]; if (q.mesh === 'sheet' || q.mesh === 'shell' || q.mesh === 'leaf' || q.mesh === 'palm' || q.mesh === 'pine') gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE); this.instances(q.b, a, 48); gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, m.first * 4, b - a); }
    if (this.movers.length) { gl.disable(gl.CULL_FACE); gl.bindBuffer(gl.ARRAY_BUFFER, this.live); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(this.movers.flatMap(m => m.d)), gl.DYNAMIC_DRAW); this.movers.forEach((o, i) => { const m = this.part[o.mesh]; this.instances(this.live, i, 48); gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, m.first * 4, 1); }); } gl.disable(gl.CULL_FACE);
  }
  /** Everything that only adds light. */
  lights(v, mirror) {
    const gl = this.gl, F = this.film, g = this.g; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    if (F.land.beams.n) { const [a, b] = this.range(F.land.beams, v.s - 30, v.s + 420); if (b > a) { this.bind(this.P.beam); gl.bindVertexArray(this.vao); this.instances(this.beamB, a, 48); const m = this.part.cone; gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, m.first * 4, b - a); } }
    const [a, b] = this.range(F.land.glows, v.s - 4, v.s + (F.set.far || 620)); this.bind(this.P.glow); gl.bindVertexArray(this.gvao); if (b > a) { this.instances(this.glowB, a, 32); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, b - a); } if (this.flares.length) { gl.bindBuffer(gl.ARRAY_BUFFER, this.live); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(this.flares.flat()), gl.DYNAMIC_DRAW); this.instances(this.live, 0, 32); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.flares.length); }
    gl.bindVertexArray(g.vao); for (const r of this.bursts) { this.bind(this.P.burst, r.u); gl.drawArrays(gl.TRIANGLES, 0, 6 * (mirror ? 120 : 260)); }
    if (mirror) this.letters(); gl.disable(gl.BLEND); gl.depthMask(true);
  }
  letters() { const gl = this.gl, g = this.g; gl.bindVertexArray(g.vao);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); for (const w of this.type) { this.bind(this.P.words, w.u); g.tex(6, 'uText', w.tex || this.typeTex || this.blank); gl.drawArrays(gl.TRIANGLES, 0, 480); }
  }
  /** A line of words standing in the scene: far enough to read, near enough to pass. up and side are in heights of the picture. */
  say(rect, tex, { z, up = .1, wide = .7, tall = .27, show = 1, sung = 1, ink, rim, side = 0, style = 0, age = 9, out = 0 }) {
    if (show <= .003) return; const F = this.film, v = this.still, [lx, ly] = this.lens, s = v.s + z, w = Math.min(2 * lx * z * wide, 2 * ly * z * tall * rect.a), h = w / rect.a, x = v.x + F.wx(v.s) + Math.tan(v.yaw) * z - F.wx(s) + side * lx * z, y = Math.max(style === 1 ? -.04 * h : .15, v.y + F.wy(v.s) + Math.tan(v.pitch) * z * 1.02 - F.wy(s) + up * ly * z - h / 2); this.type.push({ tex, z: s, u: { uAt: [x, y, s, 0], uSize: [w, h, 0, 0], uRect: [rect.u0, rect.v0, rect.u1, rect.v1], uInk: ink, uRim: rim, uShow: show, uSung: sung, uStyle: { int: style }, uAge: age, uOut: out } });
  }
  words(t, f) {
    const F = this.film, L = F.lines, col = k => F.pal[k], T0 = F.set.type || {}, style = T0.style ?? 0; if (F.titleRect && t < 6.4) { const go = ss(4.1, 5.5, t), z = mix(mix(46, 30, clamp(t / 4.4)), 1.5, go * go); this.say(F.titleRect, this.typeTex, { z, up: .2, wide: .74, show: ss(.5, 1.8, t) * (1 - ss(.7, 1, go)), sung: -.1 + 1.25 * clamp((t - .7) / 1.8), age: t - .5, style: style === 7 ? 6 : style, ink: col('window').map(x => x * .9), rim: col('accent').map(x => x * 2.2) }); }
    if (!L || !F.singing) return; let i = -1; while (i + 1 < L.length && L[i + 1].t <= t + .1) i++; const peak = clamp(this.v.e * 1.5 - .5), ink = T0.ink || col('window'), rim = mixc(col('key'), col('accent'), T0.rim ?? peak).map(x => x * 2);
    for (let k = Math.max(0, i - (style === 9 ? 3 : 1)); k <= i; k++) {
      const l = L[k]; if (!l || !l.w) continue; const end = Math.min(l.t + 7.5, L[k + 1]?.t ?? l.t + 5), a = t - l.t, out = clamp((t - end + (style === 9 ? 0 : .5)) / .45); if (t < l.t - .1 || (out >= 1 && style !== 9)) continue; const T = this.lineTex2(l, T0); if (!T) continue; const life = Math.max(.6, end - l.t), took = Math.min(life * .82, .5 + [...l.w].length * .085), done = clamp((a + .1) / took), sung = -.1 + 1.25 * done;
      if (style === 4) { // one word at a time, as big as the wall
        const at = done * T.total, n = T.rects.findIndex((r, j) => at < T.from[j] + T.part[j]), j = n < 0 ? T.rects.length - 1 : n, w = (at - T.from[j]) / T.total * took, r = T.rects[j], z = 15 - 1.6 * Math.min(1, w) + 6 * Math.exp(-w * 12); this.say(r, T.tex, { z, up: T0.up, wide: .82, tall: .40, show: (1 - out) * ss(-.02, .05, w), sung: 1.1, age: w, out, style, ink, rim }); continue; }
      if (style === 9) { // a terminal: the last lines stay above, going dark
const age = Math.max(0, t - end), row = i - k; if (age > 7) continue; let slide = 0; for (let m = k + 1; m <= i; m++) slide += (this.lineTex2(L[m], T0)?.rects.length || 1) * (m === i ? ss(0, .16, t - L[m].t + .1) : 1);
        T.rects.forEach((r, j) => { const n = T.rects.length - 1 - j; this.say(r, T.tex, { z: 13, up: T0.up + .02 + (slide + n) * .235, side: 0, wide: .78 * Math.min(1, r.a / 13), tall: .115, show: ss(-.05, .08, a) * (row ? .55 * Math.pow(.62, slide) : 1), sung: clamp((sung * T.total - T.from[j]) / T.part[j], -.1, 1.1), age: a, style, ink, rim }); }); continue; }
      const z = style === 1 ? 17 - 3 * clamp(a / life) : style === 8 ? 24 : style === 5 ? 22 + 6 * out : style === 7 ? 17 : mix(21 - 5 * clamp(a / life), 3, out * out * out), drift = style === 5 || style === 3 ? .10 * out + .03 * a / life : 0, n = T.rects.length;
      T.rects.forEach((r, j) => this.say(r, T.tex, { z: z - (style === 1 ? j * 1.2 : 0), up: (T0.up ?? .3) + drift - (j - (n - 1) / 2) * (style === 1 ? .36 : style === 2 ? .33 : .29), side: style === 8 || style === 5 ? (j - (n - 1) / 2) * .10 : 0, wide: Math.min(.84, .18 + r.a * .052), show: ss(-.1, .2, a) * (1 - out) * 1.1, sung: clamp((sung * T.total - T.from[j]) / T.part[j], -.1, 1.1), age: a, out, style, ink, rim }));
    }
  }
  // Each line is drawn the moment before it is needed and forgotten after.
  lineTex2(l, T0 = {}) {
    const C = this.lineCache ||= new Map(); let T = C.get(l); if (T) return T; const make = this.film.info.typeset; if (!make) return null; const up = T0.caps ? l.w.toUpperCase() : l.w, w = up.split(/\s+/), n = [...up].length, rows = T0.style === 4 ? w : n < (T0.style === 9 ? 34 : 20) ? [up] : split(w, n > 64 ? 3 : 2), p = make(rows, { px: T0.style === 4 && w.length < 9 ? 110 : 80, font: T0.font }), part = rows.map(r => [...r].length + 1), total = part.reduce((a, b) => a + b, 0); let c = 0; const from = part.map(x => (c += x) - x);
    T = { tex: this.g.texture(p.w, p.h, 'R8', 'RED', 'UNSIGNED_BYTE', p.data), rects: p.rects, part, from, total }; C.set(l, T); if (C.size > 8) { const [k, o] = C.entries().next().value; this.gl.deleteTexture(o.tex); C.delete(k); } return T;
  }
  /** In the choruses the song's own sign gathers in the sky, one light at a time, and each light plays one note of the sound. */
  swarm(v, f, t, dt) {
    const F = this.film, K = F.set.swarm, D = F.dots; if (!K || !D?.length) return; const want = v.place.kind === 'peak' ? 1 : 0; this.near = F.live ? 0 : clamp((this.near ?? want) + (want ? dt / 3.2 : -dt / 1.6)); if (this.near <= .01) return; const hush = F.singing && F.lines?.length ? .55 : 1, s = v.s + K.at, cx = F.wx(v.s) + Math.tan(v.yaw) * K.at * .9 - F.wx(s) + (K.at > 90 ? (F.seed % 2 ? .34 : -.34) * K.at : 0), turn = .35 * Math.sin(t * .21), c = Math.cos(turn), z = Math.sin(turn), beat = 1 + .05 * f.kick, small = K.scale || 1;
    for (let i = 0; i < D.length; i++) { const r = (i * .6180339) % 1, r2 = (i * .7548777) % 1, k = ss(r * .55, r * .55 + .45, this.near), [x, y] = D[i], X = x * K.size * beat, Y = K.y + y * K.size * beat, sx = (r2 - .5) * K.size * 7, sy = K.y * (.05 + .3 * r), sw = Math.sin(k * Math.PI) * K.size * .5; this.flares.push([cx + mix(sx, X * c, k) + sw * Math.cos(r * 40), mix(sy, Y, k) + sw * .4 * Math.sin(r2 * 40), s + mix((r - .5) * K.size * 3, X * z, k), .36 * small, r2 < .7 ? 3 : 1, 4, r, (.35 + .9 * k) * hush * Math.min(1, this.near * 4)]); }
  }
  sky(m) { const gl = this.gl; this.bind(this.P.sky, { uMoonC: this.moonC, uMoonD: this.moonD, uMoonR: this.moonR || .02, uStars: this.air.stars, uCloud: this.air.cloud, uAurora: this.air.aurora }); gl.bindVertexArray(this.g.vao); gl.depthFunc(gl.LEQUAL); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS); }
  frame(ear, f, dt, fade = 1) {
    const g = this.g, gl = this.gl, F = this.film, P = this.P; if (!F || !this.ready()) return false; this.upload(ear); this.n++;
    const t = F.live ? F.clock(f, dt) : f.t, v = F.view(t, f, this.calm), A = this.air = F.air(t), S = { ...F.set, ...A }, asp = this.w / this.h, tall = asp < 1 ? Math.min(1.5, 1 / Math.sqrt(asp)) : 1, ly = Math.tan(v.fov * Math.PI / 360) / Math.sqrt(Math.max(1, asp / 1.78)) * tall * .62, lx = ly * asp; this.v = v;
    const cam = [v.x + F.wx(v.s), v.y + F.wy(v.s), v.s], cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), fw = [sy * cp, sp, cy * cp], r0 = [cy, 0, -sy], u0 = [-sy * sp, cp, -cy * sp], cr = Math.cos(v.roll), sr = Math.sin(v.roll), R = r0.map((x, i) => x * cr + u0[i] * sr), U = u0.map((x, i) => x * cr - r0[i] * sr);
    const jx = (halton(this.n % 16 + 1, 2) - .5) * 2 / this.w, jy = (halton(this.n % 16 + 1, 3) - .5) * 2 / this.h, za = (FAR + NEAR) / (FAR - NEAR), zb = -2 * FAR * NEAR / (FAR - NEAR), mat = (jx, jy) => { const m = new Float32Array(16); for (let i = 0; i < 3; i++) { m[i * 4] = R[i] / lx + fw[i] * jx; m[i * 4 + 1] = U[i] / ly + fw[i] * jy; m[i * 4 + 2] = fw[i] * za; m[i * 4 + 3] = fw[i]; } m[14] = zb; return m; };
    const VP = mat(jx, jy), clean = mat(0, 0), mv = A.moon, end = clamp((t - F.dur * .82) / (F.dur * .18)), dawn = (S.dawn ?? .5) * end * end; this.moonD = unit(mv.at || [-.35, .3, 1]); this.moonC = mv.c.map(x => x * mv.k); this.moonR = mv.r; F.pal = A.pal;
    const pk = clamp((v.e - .5) * 2.4), hero = v.hero; this.movers = []; this.flares = []; this.type = []; this.bursts = []; const more = []; this.lens = [lx, ly]; this.still = F.view(t, QUIET, true); S.act?.(this, F, v, f, t, more, dt); this.swarm(v, f, t, dt); this.words(t, f); this.type.sort((a, b) => b.z - a.z); this.lamps(v, cam, more);
    const pal = F.pal; this.U = { uVP: VP, uCam: cam, uR: R, uU: U, uF: fw, uWay: { v3: F.way.flat() }, uHero: [hero.x, S.hero.kind === 'car' ? 1 : 0, hero.s], uRes: [this.w, this.h], uLens: [lx, ly], uT: t % 1000, uDt: dt, uMirror: 0, uLand: F.land.length, uFog: S.fog, uFogH: S.fogH || 40, uWet: S.rain || 0, uEnergy: v.e, uPeak: pk, uDawn: dawn, uKick: f.kick, uSnare: f.snare, uVoice: f.voice, uLevel: f.level, uLow: f.low, uFrame: this.n % 64, uSince: Math.min(99, f.sinceDrop), uFrac: ear.frac, uSeed: F.seed % 97, uSky: S.sky, uBeatN: f.beat % 1024, uShadow: pal.shadow, uHaze: pal.haze, uKey: pal.key, uAccent: pal.accent, uSecond: pal.second, uGlow: pal.glow, uWindow: pal.window, uDawnC: pal.dawn, uL: { v4: this.L }, uLC: { v4: this.LC }, uNL: { int: this.nl }, uGround: { int: S.ground } };
    // The reflection: the same place upside down, at half size.
    gl.enable(gl.DEPTH_TEST); gl.frontFace(this.flip ? gl.CW : gl.CCW); g.to(this.M); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); this.U.uMirror = 1; this.U.uRes = [this.M.w, this.M.h]; gl.frontFace(gl.CCW); this.solids(v, true); this.sky(true); this.lights(v, true); this.U.uMirror = 0; this.U.uRes = [this.w, this.h]; gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.M.tex); gl.generateMipmap(gl.TEXTURE_2D);
    // The place itself.
    gl.frontFace(gl.CW); g.to(this.S); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); this.solids(v, false); this.bind(P.ground, { uGrid: GRID, uMoonC: this.moonC, uMoonD: this.moonD }); g.tex(6, 'uMir', this.M); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, GRID[0] * GRID[1] * 6); this.sky(false); gl.colorMask(true, true, true, false); this.lights(v, false); gl.colorMask(true, true, true, true); gl.disable(gl.DEPTH_TEST);
    const px = [1 / this.w, 1 / this.h], cams = { uLens: [lx, ly], uR: R, uU: U, uF: fw, uFrame: this.n % 64, uT: t % 97, uDt: dt }, depth = () => g.tex(4, 'uDepth', this.S.depth);
    g.use(P.haze, { ...cams, uL: { v4: this.L }, uLC: { v4: this.LC }, uNL: { int: this.nl }, uThick: (S.haze ?? .0011) * (1 + .5 * f.low) }); depth(); g.to(this.Z); g.fill();
    g.use(P.join, { ...cams, uPx: [1 / this.Z.w, 1 / this.Z.h] }); depth(); g.tex(0, 'uSrc', this.S); g.tex(1, 'uB', this.Z); g.to(this.J); g.fill();
    const old = this.old || { m: clean, cam }, move = { uPVP: old.m, uMove: cam.map((x, i) => x - old.cam[i]) }, jump = Math.hypot(...move.uMove) > 12 || this.fresh; g.use(P.steady, { ...cams, ...move, uPx: px, uKeep: jump ? 0 : .88 }); depth(); g.tex(0, 'uSrc', this.J); g.tex(1, 'uB', this.H[1]); g.to(this.H[0]); g.fill(); this.H.reverse(); // H[1] is now the newest
    g.use(P.shutter, { ...cams, ...move, uOpen: jump ? 0 : Math.min(1.6, .017 / Math.max(.004, dt)) * (this.calm ? .5 : 1) }); depth(); g.tex(0, 'uSrc', this.H[1]); this.attach(this.Q, null); g.to(this.Q); g.fill(); this.old = { m: clean, cam }; this.fresh = false;
    // Rain, sparks and petals are drawn after, so that they stay crisp.
    if (S.bits || this.type.length) { this.attach(this.Q, this.S.depth); g.to(this.Q); gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); if (this.type.length) { gl.disable(gl.DEPTH_TEST); this.letters(); gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE); } for (const [kind, n, how] of S.bits || []) { const a = how(v, f, F, t) * A.rise; if (a <= .01) continue; this.bind(P.bits, { uKind: { int: kind }, uAmount: a }); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, 6 * n); } gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); this.attach(this.Q, null); }
    let src = this.Q; g.use(P.down); this.bloom.forEach((b, i) => { g.to(b); g.set({ uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); g.tex(0, 'uSrc', src); g.fill(); src = b; });
    const expose = (S.exposure || 1) * F.stop(t, f, v, this.calm);
    g.use(P.guard, { uPx: [1 / 32, 1 / 18], uExpose: expose, uDt: dt, uLimit: 3 }); g.tex(0, 'uSrc', this.bloom[4]); g.tex(1, 'uB', this.eye[0]); g.to(this.eye[1]); g.fill(); this.eye.reverse();
    g.use(P.up); g.add(true); for (let i = this.bloom.length - 1; i > 0; i--) { const a = this.bloom[i], b = this.bloom[i - 1]; g.to(b); g.set({ uPx: [1 / a.w, 1 / a.h], uT: .9 }); g.tex(0, 'uSrc', a); g.fill(); } g.add(false);
    g.use(P.lens, { uPx: [1 / 32, 1 / 18], uT: t % 97, uAspect: asp, uExpose: expose, uBloom: .035 + .02 * pk, uFringe: .002 + .006 * v.q * v.q, uGrain: .022, uFade: fade, uSat: 1.12, uVig: .6, uShade: pal.shadow.map(x => x * 14), uTint: pal.key.map(x => x / Math.max(...pal.key)) }); g.tex(0, 'uSrc', this.Q); g.tex(1, 'uB', this.bloom[0]); g.tex(2, 'uC', this.eye[0]); g.to(null); g.fill(); return true;
  }
}
