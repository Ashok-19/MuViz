// Letters that stand in the world. Every line is drawn once by the browser, which knows how to set any script, and then stood up as solid
// signs: a face with rounded edges that takes the light of the place, and a body behind it. Before a word is sung it is there, but dark;
// when it is sung it lights up, and its light falls on what is near.
import { TSL, BufferGeometry, BufferAttribute, DynamicDrawUsage, Mesh, MeshStandardNodeMaterial, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Vector3, DoubleSide } from '../../vendor/three.js';
import { rowsOf, spotFor } from '../verse.js';
import { face } from '../../world/letters.js';
import { noiseAt } from './noise.js';

const { attribute, uniform, texture, vec2, vec3, vec4, float, mix, clamp, smoothstep, step, normalize, max, mrt, varying, transformNormalToView, positionGeometry } = TSL;

const WORDS = 14, SLICES = 7, SLOTS = 3, WIDE = 2048, HIGH = 1024, EM = 118, CELL = Math.round(EM * 1.72), BASE = Math.round(EM * 1.2), PAD = 26;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

/** One line's worth of paper and of corners. There are a few of them, used in turn. */
class Slot {
  constructor(film, look) {
    const canvas = () => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(WIDE, HIGH) : Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH })), paper = (c) => { const t = new CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 8; return t; };
    this.sharp = canvas(); this.soft = canvas(); this.sharpMap = paper(this.sharp); this.softMap = paper(this.soft); this.line = null;
    const n = WORDS * SLICES * 4, g = new BufferGeometry(), put = (name, size, moving = true) => { const a = new BufferAttribute(new Float32Array(n * size), size); if (moving) a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a.array; };
    this.at = put('position', 3); this.was = put('before', 3); this.to = put('normal', 3); this.along = put('along', 4); this.uv = put('spot', 2); this.state = put('state', 4); const idx = []; for (let q = 0; q < WORDS * SLICES; q++) idx.push(q * 4, q * 4 + 1, q * 4 + 3, q * 4, q * 4 + 3, q * 4 + 2); g.setIndex(idx);
    const m = new MeshStandardNodeMaterial({ side: DoubleSide }), at = varying(attribute('spot', 'vec2')), s = varying(attribute('state', 'vec4')), lit = s.x, gone = s.y, depth = s.z, luck = s.w, N = varying(attribute('normal', 'vec3')), XB = varying(attribute('along', 'vec4')), X = XB.xyz, dark = XB.w, front = step(depth, 0.01);
    const ink = texture(this.sharpMap, at).a, e = 3.5, soft = (x, y) => texture(this.softMap, at.add(vec2(x / WIDE, y / HIGH))).a, Y = N.cross(X);
    // A line leaves by being worn away, grain by grain.
    const grain = noiseAt(vec3(at.x.mul(38), at.y.mul(19), luck.mul(9))).r.mul(0.6).add(noiseAt(vec3(at.x.mul(120), at.y.mul(60), luck)).g.mul(0.4));
    m.opacityNode = step(0.5, ink).mul(step(gone.mul(1.15).sub(0.12), grain)); m.alphaTest = 0.5;
    // Rounded edges: the blurred letter is a hill, and its slope tips the light.
    const slope = vec2(soft(e, 0).sub(soft(-e, 0)), soft(0, e).sub(soft(0, -e))).mul(2.4).mul(front), tipped = normalize(N.sub(X.mul(slope.x)).add(Y.mul(slope.y))); m.normalNode = transformNormalToView(tipped);
    const edge = smoothstep(0.98, 0.62, soft(0, 0)), worn = noiseAt(vec3(at.x.mul(21), at.y.mul(11), 3)).b.mul(0.5).add(0.72);
    // Two ways to be read: shining before what is dark, or dark before what is bright, with a pale body.
    const body = mix(mix(vec3(0.10, 0.105, 0.12), vec3(0.50, 0.46, 0.44), dark), mix(vec3(0.62, 0.58, 0.52), vec3(0.012, 0.010, 0.014), dark), lit), side = mix(vec3(0.010, 0.010, 0.014), vec3(0.62, 0.58, 0.55), dark); m.colorNode = mix(side, body.mul(worn), front); m.roughnessNode = mix(0.42, 0.95, dark); m.metalness = 0;
    m.emissiveNode = look.glow.mul(lit).mul(look.power).mul(dark.oneMinus()).mul(mix(0.10, 1, front)).mul(edge.mul(0.55).add(0.75)).mul(worn).add(body.mul(front).mul(lit.oneMinus()).mul(0.3));
    const a = varying(film.now.mul(vec4(positionGeometry, 1))), b = varying(film.before.mul(vec4(attribute('before', 'vec3'), 1))); m.mrtNode = mrt({ velocity: vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), 0, 1) }); void max; void clamp;
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
  }
  /** Write a line on the paper. */
  draw(line, font) {
    this.line = line; this.spots = new Map(); this.fresh = true; const x = this.sharp.getContext('2d'), y = this.soft.getContext('2d'), type = `${font === 'light' ? 500 : 700} ${EM}px "Film-${font}", "Noto Sans Tamil", "Nirmala UI", "Noto Sans Devanagari", system-ui, sans-serif`;
    x.clearRect(0, 0, WIDE, HIGH); y.clearRect(0, 0, WIDE, HIGH); x.font = type; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff'; let px = 0, py = 0; this.cells = [];
    for (const w of line.words) { const text = font === 'narrow' ? w.w.toUpperCase() : w.w, wide = Math.min(WIDE, Math.ceil(x.measureText(text).width) + PAD * 2), k = Math.min(1, (WIDE - PAD * 2) / Math.max(1, wide - PAD * 2)); if (px + wide > WIDE) { px = 0; py += CELL; } if (py + CELL > HIGH) break; x.save(); x.translate(px + PAD, py + BASE); x.scale(k, 1); x.fillText(text, 0, 0); x.restore(); this.cells.push({ x: px, y: py, w: wide }); px += wide; }
    // The soft copy. Where the browser can't blur, many faint copies around it do nearly the same.
    if ('filter' in y) { y.filter = 'blur(5px)'; y.drawImage(this.sharp, 0, 0); y.filter = 'none'; } else { y.globalAlpha = 0.09; for (let q = 0; q < 24; q++) { const a = q * 2.4, d = 1.6 * Math.sqrt(q); y.drawImage(this.sharp, Math.cos(a) * d, Math.sin(a) * d); } y.globalAlpha = 1; } this.sharpMap.needsUpdate = this.softMap.needsUpdate = true;
    this.rows = rowsOf(this.cells.map((c) => (c.w - PAD * 2) / EM), { most: font === 'narrow' ? 9 : 12, lead: font === 'narrow' ? 1.12 : 1.32 });
  }
}

export class Letters {
  constructor(world, film) {
    this.world = world; this.film = film; this.verse = world.verse; const c = (r, g, b) => uniform(new Vector3(r, g, b)), spark = world.air.spark;
    // In a dark place the words shine. Against a bright sky nothing that shines can be read, so there they stand dark. The judge has seen
    // how bright each shot is; without the judge the air of the place has to do.
    this.look = { glow: c(...spark), power: uniform(3) };
    this.slots = Array.from({ length: SLOTS }, () => new Slot(film, this.look)); this.objects = this.slots.map((s) => s.mesh); this.lamps = []; this.quiet = false;
  }
  /** Fetches the lettering. Without it the system's own letters are used. */
  async ready() { await face(this.verse.font, new URL('../../fonts/', import.meta.url)); }
  restart() { for (const s of this.slots) s.fresh = true; }

  update(t, eye, score) {
    this.lamps = []; for (const s of this.slots) s.mesh.visible = false; if (this.quiet) return;
    const near = this.verse.near(t, 2.5); let drawn = false;
    for (const line of near.slice(0, SLOTS)) {
      let s = this.slots.find((q) => q.line === line);
      // One new line at most for each picture, so that no picture has to wait long.
      if (!s) { if (drawn && line.from > t) continue; s = this.slots.find((q) => !near.slice(0, SLOTS).includes(q.line)); if (!s) continue; s.draw(line, this.verse.font); drawn = true; }
      if (t >= line.from && t < line.gone) this.stand(s, t, eye, score);
    }
    this.look.power.value = 1.7 * (1 + 0.35 * score.hit);
  }
  /** Whether words must be dark in this shot. */
  against(shot) { return shot.bright !== undefined ? shot.bright > 0.40 : (shot.pale ??= (({ level: [r, g, b], span }) => r * 0.3 + g * 0.59 + b * 0.11 > 0.2 && span < 0.5)(this.world.airAt((shot.from + shot.to) / 2))); }
  /** The place of a line in the shot that is running now; found once for each shot. */
  spot(s, shot, take) {
    // A line keeps its place for as long as the take goes on, whatever the camera does.
    if (s.spots.has(take)) return s.spots.get(take); const { operator, way, land, hero } = this.world, l = s.line, a = Math.max(l.from, shot.from), b = Math.max(a + 0.1, l.end);
    const p = spotFor({ rows: s.rows, force: l.force, times: [a, (a + b) / 2, b], look: (t) => operator.at(t), hero: (t) => operator.middle(way.at(t)), size: hero.size, free: (x, y) => !operator.blocked(x, y, (a + b) / 2), ground: (x, z) => land.height(x, z, (a + b) / 2), seed: this.verse.seed * 13 + l.i * 101 + Math.round(shot.from), scale: this.verse.font === 'narrow' ? 1.35 : 1, reach: this.against(shot) ? 6 : 26, taken: this.slots.filter((o) => o !== s && o.line && o.line.gone > l.from && o.line.from < l.gone).map((o) => o.spots.get(take)).filter(Boolean) }); s.spots.set(take, p); return p;
  }
  stand(s, t, eye, score) {
    const { film } = this, l = s.line, p = this.spot(s, eye.shot, eye.take), T = Math.tan(film.camera.fov * Math.PI / 360), asp = film.camera.aspect, dark = this.against(eye.shot) ? 1 : 0, f = unit(eye.f), u = unit(eye.u), q = unit(cross(f, u)), k = Math.min(1, asp / 1.5);
    // It keeps its place in the picture, but turned a little towards the middle and never quite still, as a thing that stands there.
    const h = p.h * 2 * T * p.z * k, turn = -p.x * 0.38 + 0.03 * Math.sin(t * 0.5 + l.i), c = Math.cos(turn), n = Math.sin(turn), ax = add([q[0] * c, q[1] * c, q[2] * c], f, -n), N = unit(cross(ax, u)), drift = (t - l.t) * 0.012;
    const mid = add(add(add(eye.p, f, p.z), q, p.x * T * asp * p.z), u, (p.y + drift) * T * p.z), leave = Math.max(0, (t - l.end) / (l.gone - l.end)), come = Math.min(1, (t - l.from) / 0.35); let v = 0, shine = 0;
    const put = (P, uvx, uvy, lit, gone, depth, luck) => { const o = v * 3; if (s.fresh) s.was.set(P, o); else for (let i = 0; i < 3; i++) s.was[o + i] = s.at[o + i]; s.at.set(P, o); s.to.set(N, o); s.along.set([...ax, dark], v * 4); s.uv[v * 2] = uvx / WIDE; s.uv[v * 2 + 1] = uvy / HIGH; s.state.set([lit, gone, depth, luck], v * 4); v++; };
    s.cells.forEach((cell, i) => {
      const w = l.words[i], age = t - w.t, sung = age < 0 ? 0 : Math.min(1, age / 0.09), lit = sung * (0.62 + 0.38 * Math.exp(-Math.max(0, age) * 1.6)) * (1 - leave * 0.6), pop = age < 0 ? 0 : Math.exp(-age * 7) * Math.min(1, age / 0.03), at = s.rows.at[i], size = h * (1 + 0.10 * pop), forward = h * 0.30 * pop, gone = Math.max(leave, 1 - come); shine += lit / s.cells.length;
      const O = add(add(add(mid, ax, at.x * h), u, at.y * h), N, forward), W = cell.w / EM * size / 2, up = (BASE - EM * 0.34) / EM * size, down = (CELL - BASE + EM * 0.34) / EM * size;
      for (let z = SLICES - 1; z >= 0; z--) { const Q = add(O, N, -z / (SLICES - 1) * h * 0.17); for (const [x, y] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) put(add(add(Q, ax, x * W), u, y ? -down : up), cell.x + (x > 0 ? cell.w : 0), cell.y + (y ? CELL : 0), lit, gone, z / (SLICES - 1), (i * 0.37) % 1); }
    });
    const g = s.mesh.geometry; g.setDrawRange(0, s.cells.length * SLICES * 6); for (const name of ['position', 'before', 'normal', 'along', 'spot', 'state']) g.attributes[name].needsUpdate = true; s.mesh.visible = true; s.fresh = false;
    if (!dark && shine > 0.02) { const [r, gg, b] = this.world.airAt(t).spark, front = add(mid, N, h * 1.5); for (const x of [-0.3, 0.3]) { const P = add(front, ax, x * s.rows.wide * h); this.lamps.push({ x: P[0], y: P[1], z: P[2], reach: 6 + p.z * 0.6, r, g: gg, b, strength: shine * (0.5 + p.z * 0.22) * (1 + 0.5 * score.hit) }); } }
  }
}
