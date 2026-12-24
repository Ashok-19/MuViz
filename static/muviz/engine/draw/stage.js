// The stage: puts the pieces of a world in front of the camera. It holds everything the song will ever need, but draws only what can be
// seen now: near things in full, far things as an outline with lights, and nothing behind the camera or lost in the haze.
import { TSL, BufferGeometry, BufferAttribute, InstancedMesh, InstancedBufferAttribute, Mesh, Matrix4, Quaternion, Euler, Vector3, Scene, DirectionalLight, HemisphereLight, Color, PlaneGeometry, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector4, AdditiveBlending, DynamicDrawUsage } from '../../vendor/three.js';
import { dice, mix, smooth, wander } from '../../voyage/maths.js';
import { Matter } from './matter.js';
import { lightAt } from '../air.js';
import { risen, fresh } from '../growth.js';
import { makeRoom } from '../world.js';
import { geometryOf } from './shape.js';
import { actor } from './actor.js';
import { Letters } from './letters.js';
import { Spectacle } from './spectacle.js';
import { Verse } from '../verse.js';

const { mix: mix3, uniformArray, int, floor, cross, normalize, positionGeometry, normalGeometry, transformNormalToView, uniform, vec2, vec3, vec4, float, attribute, positionLocal, normalLocal, modelWorldMatrix, uv, mrt, sin, cos, fract, smoothstep, length, instancedBufferAttribute, cameraViewMatrix, cameraProjectionMatrix, varying, mod, exp } = TSL;

/** For light that lies over things without being one: it adds nothing to what the film knows of the surfaces behind it. */
const onlyLight = () => mrt({ normal: vec4(0), albedo: vec4(0), velocity: vec4(0) });

/** Many copies of a few shapes, each in a near and a far version. */
class Crowd {
  constructor(shapes, material, items, { near = 14, far = 260, reach = 420, big = 0.34 }) {
    this.items = items; this.reach = reach; this.big = big; this.M = new Matrix4(); this.Q = new Quaternion(); this.E = new Euler(); this.P = new Vector3(); this.S = new Vector3();
    this.kinds = shapes.map((s) => [[s.near, near], [s.far, far]].map(([shape, most]) => { const m = new InstancedMesh(geometryOf(shape), material, most); m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; m.geometry.setAttribute('fresh', new InstancedBufferAttribute(new Float32Array(most), 1).setUsage(DynamicDrawUsage)); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; return m; }));
    this.meshes = this.kinds.flat(); this.high = shapes.map((s, i) => this.kinds[i][0].geometry.boundingBox.max.y); this.wide = shapes.map((s, i) => this.kinds[i][0].geometry.boundingSphere.radius);
  }
  hide() { for (const m of this.meshes) m.visible = false; return 0; }
  /** One of each, somewhere: so that the graphics card has them before they are needed. */
  warm() { for (const m of this.meshes) { m.count = 1; m.visible = true; m.setMatrixAt(0, this.M.identity()); m.instanceMatrix.needsUpdate = true; } }
  /** Which ones, how finely, and how far each has come up by now. eye: { p, f, fov }. */
  update(eye, t) {
    const tan = Math.tan(eye.fov * Math.PI / 360), full = this.kinds.map(() => [0, 0]), seen = [];
    for (const o of this.items) { if (o.born > t || o.gone + 0.9 < t) continue; const x = o.x - eye.p[0], y = o.y - eye.p[1], z = o.z - eye.p[2], d = Math.hypot(x, z), R = this.wide[o.kit] * o.size; if (d > this.reach + R) continue; const ahead = x * eye.f[0] + y * eye.f[1] + z * eye.f[2]; if (ahead < -R - 30) continue; seen.push([d - R, o, R]); }
    seen.sort((a, b) => a[0] - b[0]);
    for (const [d, o, R] of seen) {
      const kind = this.kinds[o.kit], size = R / (Math.max(3, d) * tan), k = size > this.big && full[o.kit][0] < kind[0].instanceMatrix.count ? 0 : 1, mesh = kind[k]; if (full[o.kit][k] >= mesh.instanceMatrix.count) continue;
      const up = risen(o, t), tall = o.tall || o.size, own = o.grows ? Math.max(0.01, up) : 1, at = full[o.kit][k]++; this.E.set(o.lean || 0, o.turn, (o.lean || 0) * 0.6);
      // What lives grows from where it stands; what was built or broken comes up out of the ground, and goes back into it.
      this.M.compose(this.P.set(o.x, o.grows ? o.y : o.y - (1 - up) * (o.high || 0) * tall * 1.03, o.z), this.Q.setFromEuler(this.E), this.S.set(o.size * own, tall * own, (o.long || o.size) * own)); mesh.setMatrixAt(at, this.M); mesh.geometry.attributes.fresh.array[at] = fresh(o, t);
    }
    this.kinds.forEach((kind, i) => kind.forEach((m, k) => { m.count = full[i][k]; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = m.geometry.attributes.fresh.needsUpdate = true; }));
    return full.reduce((n, f, i) => n + f[0] * this.kinds[i][0].geometry.index.count / 3 + f[1] * this.kinds[i][1].geometry.index.count / 3, 0);
  }
}

export class Stage {
  /** world: { laws, way, towers, small, land, kits: { towers, small }, hero }, all made before. */
  constructor(world, film) {
    this.world = world; this.film = film; this.scene = new Scene(); const m = this.matter = new Matter(), L = world.laws; m.own.set(world.realms[0]);
    // Every place of the journey has its own crowds; only those of the place that is and of the one that comes are ever looked through.
    this.places = world.realms.map((q, k) => { const own = m.solids[k % 2], field = q.ground === 'field'; return { towers: new Crowd(q.kits.towers, own, q.towers, { near: 5, far: 90, reach: 460 }), small: new Crowd(q.kits.small, own, q.small, { near: field ? 46 : 22, far: field ? 420 : 240, reach: 130, big: 0.07 }), bridges: new Crowd(q.kits.bridges, own, q.bridges, { near: 5, far: 40, reach: 330, big: 0.4 }) }; });
    for (const q of this.places) for (const c of Object.values(q)) for (const mesh of c.meshes) this.scene.add(mesh);
    this.sun = new DirectionalLight(new Color(0.55, 0.92, 1), 1.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); Object.assign(this.sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 620 }); this.sun.shadow.normalBias = 0.12; this.sky = new HemisphereLight(0x4a9ab8, 0x081420, 0.6); this.scene.add(this.sun, this.sun.target, this.sky);
    if (world.verse) { this.letters = new Letters(world, film); this.scene.add(...this.letters.objects); }
    this.patches = new Map(); this.hero = actor(world.hero, world, film, m); this.scene.add(...this.hero.objects); this.show = new Spectacle(world, film, m); this.scene.add(...this.show.objects); world.operator.sights = this.show; if (world.rails) { this.rails = new Crowd(world.rails.kits, m.solid, world.rails.items, { near: 14, far: 40, reach: 200, big: 0.12 }); this.scene.add(...this.rails.meshes); } this.makeDust(dice(world.seed + 5)); if (world.thread) this.makeThread(); const sea = world.realms.find((q) => q.fish); if (sea) this.makeFish(sea.fish, dice(world.seed + 9));
  }

  /** What floats in the medium, near the camera: it shows that there is something between things, and which way it moves. */
  makeDust(r) {
    const n = 2600, seed = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) seed[i] = r(); const g = new PlaneGeometry(1, 1); const at = instancedBufferAttribute(new InstancedBufferAttribute(seed, 4)), box = 46, eye = this.film.eye, t = this.film.time, m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }); m.mrtNode = onlyLight();
    const drift = vec3(sin(t.mul(0.21).add(at.w.mul(40))).mul(0.9), t.mul(at.w.mul(0.12).add(0.05)).negate(), sin(t.mul(0.17).add(at.x.mul(40))).mul(0.9)), rel = mod(at.xyz.mul(box).add(drift).sub(eye), box).sub(box / 2), size = at.w.pow(5).mul(0.055).add(0.012);
    const v = cameraViewMatrix.mul(vec4(eye.add(rel), 1)); m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(positionLocal.xy.mul(size), 0, 0))); const near = varying(smoothstep(0.6, 2.4, length(rel)).mul(smoothstep(box / 2, box / 4, length(rel)))), q = uv().sub(0.5);
    this.dustGlow = uniform(0.5); m.colorNode = vec4(vec3(0.55, 0.8, 0.85).mul(this.dustGlow), smoothstep(0.5, 0.1, length(q)).mul(near).mul(fract(at.w.mul(7)).mul(0.6).add(0.25))); const mesh = new Mesh(g, m); mesh.count = n; mesh.frustumCulled = false; mesh.renderOrder = 5; this.scene.add(mesh); this.dust = mesh; void float; void vec2; void exp;
  }

  /** The thread of light that the hero follows: always a little ahead, its height is the melody that is still to come. */
  makeThread() {
    const way = this.world.way, n = 3000, pos = new Float32Array((n + 1) * 2 * 3), side = new Float32Array((n + 1) * 2), when = new Float32Array((n + 1) * 2), idx = []; const T = way.map.duration + 10;
    this.threadAt = (t) => { const h = way.at(t), m = way.map.curves.melody; let s = 0; for (let k = -12; k <= 12; k++) s += m[Math.max(0, Math.min(m.length - 1, Math.round((t + k * 0.11) * way.map.rate)))] * (13 - Math.abs(k)) / 169; return [h.x + 3.2 * wander(t * 0.33, 77) * 2, h.y + 3 + (s - 0.45) * 13, h.z + 3 * wander(t * 0.29, 78)]; };
    for (let i = 0; i <= n; i++) { const p = this.threadAt(i / n * T); for (let k = 0; k < 2; k++) { pos.set(p, (i * 2 + k) * 3); side[i * 2 + k] = k * 2 - 1; when[i * 2 + k] = i / n * T; } if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('side', new BufferAttribute(side, 1)); g.setAttribute('when', new BufferAttribute(when, 1)); g.setIndex(idx); const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2 }); m.mrtNode = onlyLight(); this.clock = uniform(0); this.voice = uniform(0.5);
    const s = attribute('side', 'float'), w = attribute('when', 'float'), v = cameraViewMatrix.mul(vec4(positionLocal, 1)), wide = float(0.10); m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(0, s.mul(wide), 0, 0))); const ahead = varying(w.sub(this.clock)), across = varying(s); this.spark = uniform(new Vector3(1, 0.86, 0.6));
    this.from = uniform(0.6); const shine = smoothstep(this.from, this.from.add(1.6), ahead).mul(smoothstep(15, 6, ahead)), beads = sin(ahead.mul(9).sub(this.clock.mul(3))).mul(0.3).add(0.7); m.colorNode = vec4(this.spark.mul(9).mul(this.voice.mul(0.8).add(0.35)).mul(beads), shine.mul(smoothstep(1, 0, across.abs()).pow(1.5))); const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; this.scene.add(mesh); this.thread = mesh;
  }

  /** Shoals: each fish circles its own way round a centre that wanders beside the hero. All of it is worked out on the graphics card. */
  makeFish(shape, r) {
    const n = 420, seed = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) seed[i] = r(); const s = instancedBufferAttribute(new InstancedBufferAttribute(seed, 4)), t = this.film.time, m = new MeshStandardNodeMaterial({ side: 2, metalness: 0.55, roughness: 0.32 }), group = floor(s.w.mul(3)); this.shoals = uniformArray([0, 1, 2].map(() => new Vector4()), 'vec4');
    const c = this.shoals.element(int(group)), turn = s.x.mul(6.283).add(t.mul(s.y.mul(0.12).add(0.32)).mul(group.mod(2).mul(2).sub(1))), wide = s.z.mul(0.65).add(0.45).mul(c.w), wave = (a) => vec3(cos(a).mul(wide), s.y.sub(0.5).mul(c.w).mul(0.75).add(sin(a.mul(2).add(s.z.mul(9))).mul(1.6)), sin(a).mul(wide).mul(0.62)), way = group.mod(2).mul(2).sub(1);
    const f = normalize(wave(turn.add(way.mul(0.02))).sub(wave(turn))), side = normalize(cross(vec3(0, 1, 0), f)), up = cross(f, side), size = s.x.mul(0.7).add(0.6), p = positionGeometry, bent = p.x.add(sin(p.z.mul(5).sub(t.mul(9).add(s.y.mul(40)))).mul(0.07).mul(p.z.sub(0.45).abs())), put = (v) => side.mul(v.x).add(up.mul(v.y)).add(f.mul(v.z));
    m.positionNode = c.xyz.add(wave(turn)).add(put(vec3(bent, p.y, p.z).mul(size))); m.normalNode = transformNormalToView(normalize(put(normalGeometry))); m.colorNode = mix3(vec3(0.02, 0.035, 0.045), vec3(0.30, 0.40, 0.43), smoothstep(0.10, -0.08, p.y)); const mesh = new Mesh(geometryOf(shape), m); mesh.count = n; mesh.frustumCulled = false; this.scene.add(mesh); this.fish = mesh;
  }
  swim(t, score) { for (let k = 0; k < 3; k++) { const h = this.world.way.at(Math.max(0, t + [5, -3, 12][k])), a = h.heading + [1.2, -1.6, 0.4][k] + 0.7 * wander(t * 0.05, 300 + k), d = [24, 30, 38][k] + 6 * wander(t * 0.07, 310 + k); this.shoals.array[k].set(h.x + Math.sin(a) * d, h.y + [4, -3, 12][k] + 4 * wander(t * 0.09, 320 + k), h.z + Math.cos(a) * d, [8, 11, 14][k] * (1 - 0.22 * score.hit + 1.1 * score.burst)); } }

  /** The ground around the camera. Each piece knows its shape in this place and in the next one, so it can turn from one into the other.
      When the next change comes into sight, old pieces are replaced a few at a time; what they look like is the same. */
  ground(eye, t, jump) {
    const { land, realms } = this.world, k = land.pair(t), W = 64, i0 = Math.floor(eye.p[0] / W), j0 = Math.floor(eye.p[2] / W), want = new Set(); let left = jump ? 1e3 : 2;
    const make = (key, x, z, cells) => { const own = realms[k].land.patch(x, z, W, cells), other = realms[k + 1]?.land.patch(x, z, W, cells) ?? own, g = geometryOf(own), n = own.position.length / 3, next = new Float32Array(n * 4); for (let i = 0; i < n; i++) { next[i * 4] = other.normal[i * 3]; next[i * 4 + 1] = other.normal[i * 3 + 2]; next[i * 4 + 2] = other.position[i * 3 + 1]; next[i * 4 + 3] = other.tone[i * 4 + 1]; } g.setAttribute('next', new BufferAttribute(next, 4)); const mesh = new Mesh(g, this.matter.soils[k % 2]); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.pair = k; this.patches.set(key, mesh); this.scene.add(mesh); };
    const drop = (key, mesh) => { this.scene.remove(mesh); mesh.geometry.dispose(); this.patches.delete(key); };
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const d = Math.hypot(i, j); if (d > 4.3) continue; const x = (i0 + i + 0.5) * W - eye.p[0], z = (j0 + j + 0.5) * W - eye.p[2]; if (x * eye.f[0] + z * eye.f[2] < -W * 1.1) continue; const cells = d < 1.6 ? 64 : d < 2.9 ? 28 : 12, key = (i0 + i) + ':' + (j0 + j) + ':' + cells, was = this.patches.get(key); want.add(key); if (was && (was.pair === k || (was.pair === k - 1 && --left < 0))) continue; if (was) drop(key, was); make(key, (i0 + i) * W, (j0 + j) * W, cells); }
    for (const [key, mesh] of this.patches) if (!want.has(key)) drop(key, mesh);
  }
  /** What the two places that are there now are made of, and how far the new one has come. */
  turn(t, score) {
    const { realms, fronts, land } = this.world, m = this.matter, k = land.pair(t), f = fronts[k]?.now(t), put = (v, q) => v.value.set(q.x, q.z, q.R, q.edge);
    if (this.pair !== k) { this.pair = k; m.skins[k % 2].set(realms[k]); m.skins[1 - (k % 2)].set(realms[k + 1] ?? realms[k]); }
    put(m.fronts[k % 2], f ?? { x: 0, z: 0, R: -1e3, edge: 1 }); put(m.fronts[1 - (k % 2)], { x: 0, z: 0, R: 1e6, edge: 90 }); m.birth.value = 0.5 + 1.6 * score.hit; this.there = fronts[k] && t >= fronts[k].at ? [k, k + 1] : [k];
  }
  /** After a shot was changed: other things have to make room. */
  again() { makeRoom(this.world); this.places.forEach((q, k) => { q.small.items = this.world.realms[k].small; }); }
  /** Draws everything once that will come later in the song, so that nothing has to wait for the graphics card then. */
  warm() { for (const q of this.places) for (const c of Object.values(q)) c.warm(); }

  /** The light of this moment, as the story wants it. */
  lit(t, music, eye, score) {
    const a = this.world.airAt(t), L = lightAt(this.world.arc, t, 60 / this.world.way.map.bpm), F = this.film, W = this.world.score, set = (u, v, k = 1) => u.value.set(v[0] * k, v[1] * k, v[2] * k); this.breath = L;
    F.disc.value = a.disc; F.cover.value = a.cover; F.stars.value = a.stars;
    // Loud parts are bright and clear, soft ones dim and close; a hit is only felt in it: the sun of a real place does
    // not blink. What the drums move are the things in the place.
    L.open *= mix(0.78, 1.08, score.swell) * (1 + 0.06 * score.hit + 0.03 * score.answer + 0.35 * score.burst); L.open **= a.span; L.open = mix(Math.min(mix(1.3, 1.75, smooth(0.25, 0.4, a.span)), L.open), L.open, a.under); L.lamps *= mix(0.7, 1.15, score.swell); L.thick *= mix(1.25, 0.95, score.swell); F.exposure.value = 1 + 0.02 * score.hit + 0.08 * score.burst;
    F.ring(score.rings); set(F.ringColour, a.spark); const m = this.matter; set(m.spark, a.spark); m.answer.value = score.answer; m.which.value = score.which; m.awake.value = mix(0.62, 0.3, this.world.realms[this.world.at(t)].laws.age) * (t < W.peak ? 0.72 : 1); const p = t < W.peak ? null : (W.from ??= this.world.way.at(W.peak)); m.woken.value.set(p?.x ?? 0, p?.z ?? 0, score.woken);
    F.thick.value = a.thick * L.thick; set(F.lets, a.lets); set(F.top, a.top, L.open); set(F.level, a.level, L.open); set(F.deep, a.deep, L.open); set(F.sun, a.sun, L.open); F.fall.value = a.fall; F.surface.value = a.surface; F.shafts.value = a.shafts * (0.55 + 0.6 * score.swell + 0.12 * score.hit); F.patches.value = a.patches; F.back.value = a.back ?? 0.34; F.halos.value = (a.halos ?? 0.7) * 0.6; const way = this.world.sunWay, up = a.tall ?? 0.6; void eye; F.sunDir.value.set(way[0], up, way[1]).normalize();
    this.sun.color.setRGB(...a.sun); this.sun.intensity = a.strength * L.open; this.sky.color.setRGB(...a.top.map((v, i) => v + 0.9 * (1 - a.under) * a.level[i])); this.sky.groundColor.setRGB(...a.level); this.sky.intensity = a.sky * 2.2 * L.open; this.matter.glow.value = 5.2 * L.lamps * (1 + 0.15 * score.hit); this.dustGlow.value = 0.4 * L.open * (1 + 2.2 * score.hat); if (this.spark) set(this.spark, a.spark); set(this.matter.skyTop, a.top, L.open); set(this.matter.skyLevel, a.level, L.open); set(this.matter.sunColour, a.sun, L.open * (0.25 + a.disc)); this.matter.sunAt.value.copy(F.sunDir.value);
  }

  /** Words that were found only after the film had begun. */
  async write(lines) { const w = this.world; if (!lines.some((l) => l.w)) return; w.verse = new Verse(w.way.map, lines, { traits: w.traits, seed: w.seed }); const letters = new Letters(w, this.film); await letters.ready(); this.scene.add(...letters.objects); this.letters = letters; }
  /** Everything that has to be fetched before the first picture. */
  async ready() { await this.letters?.ready(); }
  /** eye: from the operator. music: what the song is doing now. */
  update(t, eye, music) {
    const score = this.world.score.at(t, music); this.lit(t, music, eye, score); this.turn(t, score); const air = this.air = this.world.airAt(t), lampy = this.breath.lamps, warm = air.warmLamps, jump = !this.heroSeen || Math.abs(t - (this.lastT ?? t)) > 0.5;
    const h = this.world.way.at(t), film = this.film; if (jump) { this.hero.restart(); this.show.restart(); this.letters?.restart(); } this.heroSeen = true; this.lastT = t;
    const now = { t, h, music, score, light: this.breath, air, warm, sun: film.sunDir.value }; this.hero.update(now); const on = this.show.update(t, now), lamps = [...this.hero.lamps, ...this.show.lamps];
    // Where people dance there is enough to follow; the thread of light steps back.
    if (this.thread) this.thread.visible = !(on.parade > 0.05);
    if (this.threadAt && this.thread.visible) for (const k of [2.2, 4.4, 7.5]) { const p = this.threadAt(t + k + this.from.value - 0.6); lamps.push({ x: p[0], y: p[1], z: p[2], reach: 40, r: 1, g: 0.82, b: 0.48, strength: 34 * lampy * (0.2 + 1.2 * score.voice) }); }
    for (const k of this.there) for (const l of this.world.realms[k].lamps) { if (t < l.since || t > l.until) continue; const d = Math.hypot(l.x - eye.p[0], l.z - eye.p[2]); if (d < 190) lamps.push({ ...l, r: warm[0], g: warm[1], b: warm[2], strength: l.strength * lampy * 1.6 }); }
    if (this.clock) { this.from.value = 0.4 + Math.max(10, this.world.hero.size * 0.6) / Math.max(1, h.speed); this.clock.value = t; this.voice.value = score.voice * 1.25; } this.matter.time.value = t; film.time.value = t;
    this.sun.target.position.set(eye.p[0] + eye.f[0] * 60, eye.p[1], eye.p[2] + eye.f[2] * 60); this.sun.position.copy(film.sunDir.value).multiplyScalar(260).add(this.sun.target.position); this.sun.target.updateMatrixWorld();
    if (this.fish) { this.fish.visible = this.there.some((k) => this.world.realms[k].fish) && film.surface.value > eye.p[1] - 4; if (this.fish.visible) this.swim(t, score); } this.ground(eye, t, jump); this.triangles = (this.rails?.update(eye, t) || 0) + this.hero.triangles; this.places.forEach((q, k) => { for (const c of Object.values(q)) this.triangles += this.there.includes(k) ? c.update(eye, t) : c.hide(); }); const c = film.camera; c.position.set(...eye.p); c.up.set(...eye.u); c.fov = eye.fov * (1 - 0.006 * score.hit - 0.03 * score.burst); c.lookAt(eye.p[0] + eye.f[0], eye.p[1] + eye.f[1], eye.p[2] + eye.f[2]); c.updateProjectionMatrix(); c.updateMatrixWorld(); if (this.letters) { this.letters.update(t, eye, score); lamps.push(...this.letters.lamps); } film.light(lamps); film.sharp.value = eye.focus; film.depthOfField.value = Math.max(3, eye.focus * 0.8); film.bokeh.value = eye.open * 1.5;
  }
}
