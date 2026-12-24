// The stage: puts the pieces of a world in front of the camera. It holds everything the song will ever need, but draws only what can be
// seen now: near things in full, far things as an outline with lights, and nothing behind the camera or lost in the haze.
import { TSL, BufferGeometry, BufferAttribute, InstancedMesh, InstancedBufferAttribute, Mesh, Matrix4, Quaternion, Euler, Vector3, Scene, DirectionalLight, HemisphereLight, Color, PlaneGeometry, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector4, AdditiveBlending, DynamicDrawUsage } from '../../vendor/three.js';
import { dice, mix, wander } from '../../voyage/maths.js';
import { Matter } from './matter.js';
import { lightAt } from '../air.js';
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
    this.kinds = shapes.map((s) => [[s.near, near], [s.far, far]].map(([shape, most]) => { const m = new InstancedMesh(geometryOf(shape), material, most); m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; return m; }));
    this.meshes = this.kinds.flat(); this.high = shapes.map((s, i) => this.kinds[i][0].geometry.boundingBox.max.y); this.wide = shapes.map((s, i) => this.kinds[i][0].geometry.boundingSphere.radius);
  }
  /** Which ones, and how finely. eye: { p, f, fov }. */
  update(eye, leap = null) {
    const tan = Math.tan(eye.fov * Math.PI / 360), full = this.kinds.map(() => [0, 0]), seen = [];
    for (const o of this.items) { const x = o.x - eye.p[0], y = o.y - eye.p[1], z = o.z - eye.p[2], d = Math.hypot(x, z), R = this.wide[o.kit] * o.size; if (d > this.reach + R) continue; const ahead = x * eye.f[0] + y * eye.f[1] + z * eye.f[2]; if (ahead < -R - 30) continue; seen.push([d - R, o, R]); }
    seen.sort((a, b) => a[0] - b[0]);
    for (const [d, o, R] of seen) {
      const kind = this.kinds[o.kit], size = R / (Math.max(3, d) * tan), k = size > this.big && full[o.kit][0] < kind[0].instanceMatrix.count ? 0 : 1, mesh = kind[k]; if (full[o.kit][k] >= mesh.instanceMatrix.count) continue;
      this.E.set(o.lean || 0, o.turn, (o.lean || 0) * 0.6); this.M.compose(this.P.set(o.x, o.y, o.z), this.Q.setFromEuler(this.E), this.S.set(o.size, (o.tall || o.size) * (leap ? 1 + leap[(o.kit + (o.x > 0 ? 1 : 0)) % 3] * (0.7 + 0.6 * Math.abs(Math.sin(o.z))) : 1), o.long || o.size)); mesh.setMatrixAt(full[o.kit][k]++, this.M);
    }
    this.kinds.forEach((kind, i) => kind.forEach((m, k) => { m.count = full[i][k]; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; }));
    return full.reduce((n, f, i) => n + f[0] * this.kinds[i][0].geometry.index.count / 3 + f[1] * this.kinds[i][1].geometry.index.count / 3, 0);
  }
}

export class Stage {
  /** world: { laws, way, towers, small, land, kits: { towers, small }, hero }, all made before. */
  constructor(world, film) {
    this.world = world; this.film = film; this.scene = new Scene(); const m = this.matter = new Matter(), L = world.laws; Object.assign(m, {}); m.age.value = L.age; m.wet.value = L.wetness; m.green.value = 0.25 + 0.75 * L.growth; this.awake = m.awake.value = mix(0.62, 0.3, L.age);
    this.towers = new Crowd(world.kits.towers, m.solid, world.towers, { near: 5, far: 90, reach: 460 }); this.small = new Crowd(world.kits.small, m.solid, world.small, { near: world.ground === 'field' ? 46 : 22, far: world.ground === 'field' ? 420 : 240, reach: 130, big: 0.07 }); this.bridges = new Crowd(world.kits.bridges, m.solid, world.bridges, { near: 5, far: 40, reach: 330, big: 0.4 }); this.scene.add(...this.towers.meshes, ...this.small.meshes, ...this.bridges.meshes); this.soil = m.make({ floor: true, water: world.ground === 'water' });
    const place = world.place; for (const [name, rgb] of Object.entries(place.colours)) m[name].value.set(...rgb); m.wet.value = Math.max(L.wetness, place.slick ?? 0); m.mirror.value = { water: 1, ice: 0.6, city: 0.75 }[world.ground] ?? 0; m.puddles.value = world.ground === 'city' ? 1 : 0;
    this.sun = new DirectionalLight(new Color(0.55, 0.92, 1), 1.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); Object.assign(this.sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 620 }); this.sun.shadow.normalBias = 0.12; this.sky = new HemisphereLight(0x4a9ab8, 0x081420, 0.6); this.scene.add(this.sun, this.sun.target, this.sky);
    if (world.verse) { this.letters = new Letters(world, film); this.scene.add(...this.letters.objects); }
    this.patches = new Map(); this.hero = actor(world.hero, world, film, m); this.scene.add(...this.hero.objects); this.show = new Spectacle(world, film, m); this.scene.add(...this.show.objects); world.operator.sights = this.show; if (world.rails) { this.rails = new Crowd(world.rails.kits, m.solid, world.rails.items, { near: 14, far: 40, reach: 200, big: 0.12 }); this.scene.add(...this.rails.meshes); } this.makeDust(dice(world.seed + 5)); if (world.thread) this.makeThread(); if (world.fish) this.makeFish(world.fish, dice(world.seed + 9));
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

  ground(eye) {
    const land = this.world.land, W = 64, i0 = Math.floor(eye.p[0] / W), j0 = Math.floor(eye.p[2] / W), want = new Set();
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const d = Math.hypot(i, j); if (d > 4.3) continue; const x = (i0 + i + 0.5) * W - eye.p[0], z = (j0 + j + 0.5) * W - eye.p[2]; if (x * eye.f[0] + z * eye.f[2] < -W * 1.1) continue; const cells = d < 1.6 ? 64 : d < 2.9 ? 28 : 12, key = (i0 + i) + ':' + (j0 + j) + ':' + cells; want.add(key); if (!this.patches.has(key)) { const mesh = new Mesh(geometryOf(land.patch((i0 + i) * W, (j0 + j) * W, W, cells)), this.soil); mesh.receiveShadow = true; this.patches.set(key, mesh); this.scene.add(mesh); } }
    for (const [key, mesh] of this.patches) if (!want.has(key)) { this.scene.remove(mesh); mesh.geometry.dispose(); this.patches.delete(key); }
  }

  /** The light of this moment, as the story wants it. */
  lit(t, music, eye, score) {
    const a = this.world.air, L = lightAt(this.world.arc, t, 60 / this.world.way.map.bpm), F = this.film, W = this.world.score, set = (u, v, k = 1) => u.value.set(v[0] * k, v[1] * k, v[2] * k); this.breath = L;
    F.disc.value = a.disc; F.cover.value = a.cover; F.stars.value = a.stars;
    // Loud parts are bright and clear, soft ones dim and close; a hit opens the light for an instant, the great ones wide.
    L.open *= mix(0.6, 1.18, score.swell) * (1 + 0.28 * score.hit + 0.17 * score.answer + 0.8 * score.burst); L.open **= a.span; if (this.world.ground !== 'deep') L.open = Math.min(a.span < 0.3 ? 1.3 : 1.75, L.open); L.lamps *= mix(0.7, 1.15, score.swell); L.thick *= mix(1.25, 0.95, score.swell); F.exposure.value = 1 + 0.10 * score.hit + 0.08 * score.answer + 0.22 * score.burst;
    F.ring(score.rings); set(F.ringColour, a.spark); const m = this.matter; m.answer.value = score.answer; m.which.value = score.which; m.awake.value = this.awake * (t < W.peak ? 0.72 : 1); const p = t < W.peak ? null : (W.from ??= this.world.way.at(W.peak)); m.woken.value.set(p?.x ?? 0, p?.z ?? 0, score.woken);
    F.thick.value = a.thick * L.thick; set(F.lets, a.lets); set(F.top, a.top, L.open); set(F.level, a.level, L.open); set(F.deep, a.deep, L.open); set(F.sun, a.sun, L.open); F.fall.value = a.fall; F.surface.value = a.surface; F.shafts.value = a.shafts * (0.55 + 0.6 * score.swell + 0.5 * score.hit + 0.35 * score.answer); F.patches.value = a.patches; F.back.value = a.back ?? 0.34; F.halos.value = a.halos ?? 0.7; const way = eye.shot.light, up = a.tall ?? 0.6; F.sunDir.value.set(way[0], up, way[1]).normalize(); if (a.stone && this.world.ground === 'deep') set(this.matter.stone, a.stone);
    this.sun.color.setRGB(...a.sun); this.sun.intensity = a.strength * L.open; const under = this.world.ground === 'deep'; this.sky.color.setRGB(...a.top.map((v, i) => (under ? v : v + 0.9 * a.level[i]))); this.sky.groundColor.setRGB(...a.level); this.sky.intensity = a.sky * 2.2 * L.open; this.matter.glow.value = 7.5 * L.lamps * (1 + 0.35 * score.hit); this.dustGlow.value = 0.4 * L.open * (1 + 2.2 * score.hat); if (this.spark) set(this.spark, a.spark); set(this.matter.skyTop, a.top, L.open); set(this.matter.skyLevel, a.level, L.open); set(this.matter.sunColour, a.sun, L.open * (0.25 + a.disc)); this.matter.sunAt.value.copy(F.sunDir.value);
  }

  /** Words that were found only after the film had begun. */
  async write(lines) { const w = this.world; if (!lines.some((l) => l.w)) return; w.verse = new Verse(w.way.map, lines, { traits: w.traits, seed: w.seed }); const letters = new Letters(w, this.film); await letters.ready(); this.scene.add(...letters.objects); this.letters = letters; }
  /** Everything that has to be fetched before the first picture. */
  async ready() { await this.letters?.ready(); }
  /** eye: from the operator. music: what the song is doing now. */
  update(t, eye, music) {
    const score = this.world.score.at(t, music); this.lit(t, music, eye, score); const lampy = this.breath.lamps, warm = this.world.air.warmLamps;
    const h = this.world.way.at(t), film = this.film; if (!this.heroSeen || Math.abs(t - (this.lastT ?? t)) > 0.5) { this.hero.restart(); this.show.restart(); this.letters?.restart(); } this.heroSeen = true; this.lastT = t;
    const now = { t, h, music, score, light: this.breath, air: this.world.air, warm, sun: film.sunDir.value }; this.hero.update(now); const on = this.show.update(t, now), lamps = [...this.hero.lamps, ...this.show.lamps];
    // Where people dance there is enough to follow; the thread of light steps back.
    if (this.thread) this.thread.visible = !(on.parade > 0.05);
    // Everything that stands leaps with the drums: some with the kick, some with the snare, some with the loudness.
    const leap = on.jump ? [0.42 * score.hit, 0.34 * score.answer, 0.26 * score.swell * (0.5 + 0.5 * Math.sin(music.beat * Math.PI))].map((v) => v * on.jump) : null;
    if (this.threadAt && this.thread.visible) for (const k of [2.2, 4.4, 7.5]) { const p = this.threadAt(t + k + this.from.value - 0.6); lamps.push({ x: p[0], y: p[1], z: p[2], reach: 40, r: 1, g: 0.82, b: 0.48, strength: 34 * lampy * (0.2 + 1.2 * score.voice) }); }
    for (const l of this.world.lamps || []) { const d = Math.hypot(l.x - eye.p[0], l.z - eye.p[2]); if (d < 190) lamps.push({ ...l, r: warm[0], g: warm[1], b: warm[2], strength: l.strength * lampy * 1.6 }); }
    if (this.clock) { this.from.value = 0.4 + Math.max(10, this.world.hero.size * 0.6) / Math.max(1, h.speed); this.clock.value = t; this.voice.value = score.voice * 1.25; } this.matter.time.value = t; film.time.value = t;
    this.sun.target.position.set(eye.p[0] + eye.f[0] * 60, eye.p[1], eye.p[2] + eye.f[2] * 60); this.sun.position.copy(film.sunDir.value).multiplyScalar(260).add(this.sun.target.position); this.sun.target.updateMatrixWorld();
    // The lens leans in on the kick and back on the snare.
    if (this.fish) this.swim(t, score); this.ground(eye); this.triangles = this.towers.update(eye, leap) + this.small.update(eye) + this.bridges.update(eye) + (this.rails?.update(eye) || 0) + this.hero.triangles; const c = film.camera; c.position.set(...eye.p); c.up.set(...eye.u); c.fov = eye.fov * (1 - 0.035 * score.hit + 0.018 * score.answer - 0.10 * score.burst); c.lookAt(eye.p[0] + eye.f[0], eye.p[1] + eye.f[1], eye.p[2] + eye.f[2]); c.updateProjectionMatrix(); c.updateMatrixWorld(); if (this.letters) { this.letters.update(t, eye, score); lamps.push(...this.letters.lamps); } film.light(lamps); film.sharp.value = eye.focus; film.depthOfField.value = Math.max(3, eye.focus * 0.8); film.bokeh.value = eye.open * 1.5;
  }
}
