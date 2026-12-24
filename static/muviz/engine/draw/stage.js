// The stage: puts the pieces of a world in front of the camera. It holds everything the song will ever need, but draws only what can be
// seen now: near things in full, far things as an outline with lights, and nothing behind the camera or lost in the haze.
import { TSL, BufferGeometry, BufferAttribute, InstancedMesh, InstancedBufferAttribute, Mesh, Matrix4, Quaternion, Euler, Vector3, Scene, DirectionalLight, HemisphereLight, Color, PlaneGeometry, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector4, AdditiveBlending, DynamicDrawUsage } from '../../vendor/three.js';
import { dice, mix, wander } from '../../voyage/maths.js';
import { Matter } from './matter.js';
import { lightAt } from '../air.js';

const { mix: mix3, uniformArray, int, floor, cross, normalize, positionGeometry, normalGeometry, transformNormalToView, uniform, vec2, vec3, vec4, float, attribute, positionLocal, normalLocal, modelWorldMatrix, uv, mrt, sin, cos, fract, smoothstep, length, instancedBufferAttribute, cameraViewMatrix, cameraProjectionMatrix, varying, mod, exp } = TSL;

export function geometryOf(shape) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(shape.position, 3)); g.setAttribute('normal', new BufferAttribute(shape.normal, 3)); g.setAttribute('tone', new BufferAttribute(shape.tone, 4)); g.setIndex(new BufferAttribute(shape.index, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}

/** Many copies of a few shapes, each in a near and a far version. */
class Crowd {
  constructor(shapes, material, items, { near = 14, far = 260, reach = 420, big = 0.34 }) {
    this.items = items; this.reach = reach; this.big = big; this.M = new Matrix4(); this.Q = new Quaternion(); this.E = new Euler(); this.P = new Vector3(); this.S = new Vector3();
    this.kinds = shapes.map((s) => [[s.near, near], [s.far, far]].map(([shape, most]) => { const m = new InstancedMesh(geometryOf(shape), material, most); m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; return m; }));
    this.meshes = this.kinds.flat(); this.high = shapes.map((s, i) => this.kinds[i][0].geometry.boundingBox.max.y); this.wide = shapes.map((s, i) => this.kinds[i][0].geometry.boundingSphere.radius);
  }
  /** Which ones, and how finely. eye: { p, f, fov }. */
  update(eye) {
    const tan = Math.tan(eye.fov * Math.PI / 360), full = this.kinds.map(() => [0, 0]), seen = [];
    for (const o of this.items) { const x = o.x - eye.p[0], y = o.y - eye.p[1], z = o.z - eye.p[2], d = Math.hypot(x, z), R = this.wide[o.kit] * o.size; if (d > this.reach + R) continue; const ahead = x * eye.f[0] + y * eye.f[1] + z * eye.f[2]; if (ahead < -R - 30) continue; seen.push([d - R, o, R]); }
    seen.sort((a, b) => a[0] - b[0]);
    for (const [d, o, R] of seen) {
      const kind = this.kinds[o.kit], size = R / (Math.max(3, d) * tan), k = size > this.big && full[o.kit][0] < kind[0].instanceMatrix.count ? 0 : 1, mesh = kind[k]; if (full[o.kit][k] >= mesh.instanceMatrix.count) continue;
      this.E.set(o.lean || 0, o.turn, (o.lean || 0) * 0.6); this.M.compose(this.P.set(o.x, o.y, o.z), this.Q.setFromEuler(this.E), this.S.set(o.size, o.tall || o.size, o.long || o.size)); mesh.setMatrixAt(full[o.kit][k]++, this.M);
    }
    this.kinds.forEach((kind, i) => kind.forEach((m, k) => { m.count = full[i][k]; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; }));
    return full.reduce((n, f, i) => n + f[0] * this.kinds[i][0].geometry.index.count / 3 + f[1] * this.kinds[i][1].geometry.index.count / 3, 0);
  }
}

export class Stage {
  /** world: { laws, way, towers, small, land, kits: { towers, small }, hero }, all made before. */
  constructor(world, film) {
    this.world = world; this.film = film; this.scene = new Scene(); const m = this.matter = new Matter(), L = world.laws; Object.assign(m, {}); m.age.value = L.age; m.wet.value = L.wetness; m.green.value = 0.25 + 0.75 * L.growth; m.awake.value = mix(0.62, 0.3, L.age);
    this.towers = new Crowd(world.kits.towers, m.solid, world.towers, { near: 5, far: 90, reach: 460 }); this.small = new Crowd(world.kits.small, m.solid, world.small, { near: 22, far: 240, reach: 130, big: 0.07 }); this.bridges = new Crowd(world.kits.bridges, m.solid, world.bridges, { near: 5, far: 40, reach: 330, big: 0.4 }); this.scene.add(...this.towers.meshes, ...this.small.meshes, ...this.bridges.meshes); this.soil = m.make({ floor: true });
    this.sun = new DirectionalLight(new Color(0.55, 0.92, 1), 1.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); Object.assign(this.sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 620 }); this.sun.shadow.normalBias = 0.12; this.sky = new HemisphereLight(0x4a9ab8, 0x081420, 0.6); this.scene.add(this.sun, this.sun.target, this.sky);
    this.patches = new Map(); this.makeHero(world.hero); this.makeDust(dice(world.seed + 5)); if (world.thread) this.makeThread(); if (world.fish) this.makeFish(world.fish, dice(world.seed + 9));
  }

  /** The hero swims, or beats its wings, or rolls: its body is bent in the graphics card, and the same bend is known here for its lamps. */
  makeHero(hero) {
    const g = geometryOf(hero.shape), H = hero.length / 2; this.beat = uniform(0); this.much = uniform(1); this.model = uniform(new Matrix4()); this.modelWas = uniform(new Matrix4()); this.beatWas = uniform(0); const material = this.matter.make({ living: true });
    // The tail does most of it, the head answers a little; a wave runs from nose to tail.
    const bend = (z, beat) => { const back = z.div(H).oneMinus().mul(0.5).clamp(0, 1.2); return sin(beat.sub(back.mul(2.6))).mul(back.pow(2).mul(0.115).add(0.012)).mul(hero.length).mul(this.much); };
    const slope = (z, beat) => bend(z.add(0.05), beat).sub(bend(z.sub(0.05), beat)).div(0.1), p = positionLocal, moved = (beat) => p.add(vec3(0, bend(p.z, beat), 0).add(vec3(0, 0, p.y.mul(slope(p.z, beat)).negate())));
    material.positionNode = moved(this.beat); const film = this.film; const a = film.now.mul(this.model.mul(vec4(moved(this.beat), 1))), b = film.before.mul(this.modelWas.mul(vec4(moved(this.beatWas), 1))), va = varying(a), vb = varying(b);
    material.mrtNode = mrt({ velocity: vec4(va.xy.div(va.w).sub(vb.xy.div(vb.w)), 0, 1) }); this.hero = new Mesh(g, material); this.hero.castShadow = this.hero.receiveShadow = true; this.hero.frustumCulled = false; this.hero.matrixAutoUpdate = false; this.scene.add(this.hero); this.heroData = hero; void normalLocal; void attribute; void modelWorldMatrix; void cos;
  }
  bendAt(z, beat) { const H = this.heroData.length / 2, back = Math.min(1.2, Math.max(0, (1 - z / H) * 0.5)); return Math.sin(beat - back * 2.6) * (back * back * 0.115 + 0.012) * this.heroData.length * this.much.value; }

  /** What floats in the medium, near the camera: it shows that there is something between things, and which way it moves. */
  makeDust(r) {
    const n = 2600, seed = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) seed[i] = r(); const g = new PlaneGeometry(1, 1); const at = instancedBufferAttribute(new InstancedBufferAttribute(seed, 4)), box = 46, eye = this.film.eye, t = this.film.time, m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    const drift = vec3(sin(t.mul(0.21).add(at.w.mul(40))).mul(0.9), t.mul(at.w.mul(0.12).add(0.05)).negate(), sin(t.mul(0.17).add(at.x.mul(40))).mul(0.9)), rel = mod(at.xyz.mul(box).add(drift).sub(eye), box).sub(box / 2), size = at.w.pow(5).mul(0.055).add(0.012);
    const v = cameraViewMatrix.mul(vec4(eye.add(rel), 1)); m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(positionLocal.xy.mul(size), 0, 0))); const near = varying(smoothstep(0.6, 2.4, length(rel)).mul(smoothstep(box / 2, box / 4, length(rel)))), q = uv().sub(0.5);
    this.dustGlow = uniform(0.5); m.colorNode = vec4(vec3(0.55, 0.8, 0.85).mul(this.dustGlow), smoothstep(0.5, 0.1, length(q)).mul(near).mul(fract(at.w.mul(7)).mul(0.6).add(0.25))); const mesh = new Mesh(g, m); mesh.count = n; mesh.frustumCulled = false; mesh.renderOrder = 5; this.scene.add(mesh); this.dust = mesh; void float; void vec2; void exp;
  }

  /** The thread of light that the hero follows: always a little ahead, its height is the melody that is still to come. */
  makeThread() {
    const way = this.world.way, n = 3000, pos = new Float32Array((n + 1) * 2 * 3), side = new Float32Array((n + 1) * 2), when = new Float32Array((n + 1) * 2), idx = []; const T = way.map.duration + 10;
    this.threadAt = (t) => { const h = way.at(t), m = way.map.curves.melody; let s = 0; for (let k = -12; k <= 12; k++) s += m[Math.max(0, Math.min(m.length - 1, Math.round((t + k * 0.11) * way.map.rate)))] * (13 - Math.abs(k)) / 169; return [h.x + 3.2 * wander(t * 0.33, 77) * 2, h.y + 3 + (s - 0.45) * 13, h.z + 3 * wander(t * 0.29, 78)]; };
    for (let i = 0; i <= n; i++) { const p = this.threadAt(i / n * T); for (let k = 0; k < 2; k++) { pos.set(p, (i * 2 + k) * 3); side[i * 2 + k] = k * 2 - 1; when[i * 2 + k] = i / n * T; } if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('side', new BufferAttribute(side, 1)); g.setAttribute('when', new BufferAttribute(when, 1)); g.setIndex(idx); const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2 }); this.clock = uniform(0); this.voice = uniform(0.5);
    const s = attribute('side', 'float'), w = attribute('when', 'float'), v = cameraViewMatrix.mul(vec4(positionLocal, 1)), wide = float(0.10); m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(0, s.mul(wide), 0, 0))); const ahead = varying(w.sub(this.clock)), across = varying(s); this.spark = uniform(new Vector3(1, 0.86, 0.6));
    const shine = smoothstep(0.6, 2.2, ahead).mul(smoothstep(15, 6, ahead)), beads = sin(ahead.mul(9).sub(this.clock.mul(3))).mul(0.3).add(0.7); m.colorNode = vec4(this.spark.mul(9).mul(this.voice.mul(0.8).add(0.35)).mul(beads), shine.mul(smoothstep(1, 0, across.abs()).pow(1.5))); const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; this.scene.add(mesh); this.thread = mesh;
  }

  /** Shoals: each fish circles its own way round a centre that wanders beside the hero. All of it is worked out on the graphics card. */
  makeFish(shape, r) {
    const n = 420, seed = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) seed[i] = r(); const s = instancedBufferAttribute(new InstancedBufferAttribute(seed, 4)), t = this.film.time, m = new MeshStandardNodeMaterial({ side: 2, metalness: 0.55, roughness: 0.32 }), group = floor(s.w.mul(3)); this.shoals = uniformArray([0, 1, 2].map(() => new Vector4()), 'vec4');
    const c = this.shoals.element(int(group)), turn = s.x.mul(6.283).add(t.mul(s.y.mul(0.12).add(0.32)).mul(group.mod(2).mul(2).sub(1))), wide = s.z.mul(0.65).add(0.45).mul(c.w), wave = (a) => vec3(cos(a).mul(wide), s.y.sub(0.5).mul(c.w).mul(0.75).add(sin(a.mul(2).add(s.z.mul(9))).mul(1.6)), sin(a).mul(wide).mul(0.62)), way = group.mod(2).mul(2).sub(1);
    const f = normalize(wave(turn.add(way.mul(0.02))).sub(wave(turn))), side = normalize(cross(vec3(0, 1, 0), f)), up = cross(f, side), size = s.x.mul(0.7).add(0.6), p = positionGeometry, bent = p.x.add(sin(p.z.mul(5).sub(t.mul(9).add(s.y.mul(40)))).mul(0.07).mul(p.z.sub(0.45).abs())), put = (v) => side.mul(v.x).add(up.mul(v.y)).add(f.mul(v.z));
    m.positionNode = c.xyz.add(wave(turn)).add(put(vec3(bent, p.y, p.z).mul(size))); m.normalNode = transformNormalToView(normalize(put(normalGeometry))); m.colorNode = mix3(vec3(0.02, 0.035, 0.045), vec3(0.30, 0.40, 0.43), smoothstep(0.10, -0.08, p.y)); const mesh = new Mesh(geometryOf(shape), m); mesh.count = n; mesh.frustumCulled = false; this.scene.add(mesh); this.fish = mesh;
  }
  swim(t) { for (let k = 0; k < 3; k++) { const h = this.world.way.at(Math.max(0, t + [5, -3, 12][k])), a = h.heading + [1.2, -1.6, 0.4][k] + 0.7 * wander(t * 0.05, 300 + k), d = [24, 30, 38][k] + 6 * wander(t * 0.07, 310 + k); this.shoals.array[k].set(h.x + Math.sin(a) * d, h.y + [4, -3, 12][k] + 4 * wander(t * 0.09, 320 + k), h.z + Math.cos(a) * d, [8, 11, 14][k]); } }

  ground(eye) {
    const land = this.world.land, W = 64, i0 = Math.floor(eye.p[0] / W), j0 = Math.floor(eye.p[2] / W), want = new Set();
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const d = Math.hypot(i, j); if (d > 4.3) continue; const x = (i0 + i + 0.5) * W - eye.p[0], z = (j0 + j + 0.5) * W - eye.p[2]; if (x * eye.f[0] + z * eye.f[2] < -W * 1.1) continue; const cells = d < 1.6 ? 64 : d < 2.9 ? 28 : 12, key = (i0 + i) + ':' + (j0 + j) + ':' + cells; want.add(key); if (!this.patches.has(key)) { const mesh = new Mesh(geometryOf(land.patch((i0 + i) * W, (j0 + j) * W, W, cells)), this.soil); mesh.receiveShadow = true; this.patches.set(key, mesh); this.scene.add(mesh); } }
    for (const [key, mesh] of this.patches) if (!want.has(key)) { this.scene.remove(mesh); mesh.geometry.dispose(); this.patches.delete(key); }
  }

  /** The light of this moment, as the story wants it. */
  lit(t, music, eye) {
    const a = this.world.air, L = lightAt(this.world.arc, t, 60 / this.world.way.map.bpm), F = this.film, set = (u, v, k = 1) => u.value.set(v[0] * k, v[1] * k, v[2] * k); this.breath = L;
    F.thick.value = a.thick * L.thick; set(F.lets, a.lets); set(F.top, a.top, L.open); set(F.level, a.level, L.open); set(F.deep, a.deep, L.open); set(F.sun, a.sun, L.open); F.fall.value = a.fall; F.surface.value = a.surface; F.shafts.value = a.shafts * (0.75 + 0.5 * music.slow); F.patches.value = a.patches; F.back.value = a.back ?? 0.34; F.halos.value = a.halos ?? 0.7; const way = eye.shot.light, up = a.tall ?? 0.6; F.sunDir.value.set(way[0], up, way[1]).normalize(); if (a.stone) set(this.matter.stone, a.stone);
    this.sun.color.setRGB(...a.sun); this.sun.intensity = a.strength * L.open; this.sky.color.setRGB(...a.top); this.sky.groundColor.setRGB(...a.level); this.sky.intensity = a.sky * 2.2 * L.open; this.matter.glow.value = 7.5 * L.lamps * (0.9 + 0.2 * music.level); this.dustGlow.value = 0.45 * L.open; if (this.spark) set(this.spark, a.spark);
  }

  /** eye: from the operator. music: what the song is doing now. */
  update(t, eye, music) {
    this.lit(t, music, eye); const lampy = this.breath.lamps, warm = this.world.air.warmLamps;
    const h = this.world.way.at(t), ahead = this.world.way.at(t + 0.9), climb = Math.atan2(ahead.y - h.y, Math.hypot(ahead.x - h.x, ahead.z - h.z) || 1), bank = Math.max(-0.5, Math.min(0.5, (ahead.heading - h.heading) * -1.6)), film = this.film;
    this.modelWas.value.copy(this.heroSeen ? this.model.value : new Matrix4()); this.beatWas.value = this.beat.value; this.stroke = (this.stroke ?? 0) + (this.lastT === undefined ? 0 : Math.max(0, t - this.lastT) * (0.9 + 0.11 * h.speed)); this.lastT = t; this.beat.value = this.world.beatAt ? this.world.beatAt(t) : this.stroke;
    const M = this.hero.matrix.compose(new Vector3(h.x, h.y, h.z), new Quaternion().setFromEuler(new Euler(-climb * 0.8, h.heading, bank, 'YXZ')), new Vector3(1, 1, 1)); this.hero.matrixWorld.copy(M); this.model.value.copy(M); if (!this.heroSeen) { this.modelWas.value.copy(M); this.heroSeen = true; }
    const lamps = []; const breath = 0.55 + 0.6 * music.voice + 0.35 * music.level, v = new Vector3(); for (const [i, l] of this.heroData.lights.entries()) { v.set(l[0], l[1] + this.bendAt(l[2], this.beat.value) + 0.25, l[2]).applyMatrix4(M); lamps.push({ x: v.x, y: v.y, z: v.z, reach: 30, r: warm[0], g: warm[1] * 1.08, b: warm[2] * 1.2, strength: 17 * lampy * breath * (0.7 + 0.3 * Math.sin(t * 0.8 + i * 1.7)) }); }
    if (this.threadAt) for (const k of [2.2, 4.4, 7.5]) { const p = this.threadAt(t + k); lamps.push({ x: p[0], y: p[1], z: p[2], reach: 40, r: 1, g: 0.82, b: 0.48, strength: 30 * lampy * (0.4 + music.voice) }); }
    for (const l of this.world.lamps || []) { const d = Math.hypot(l.x - eye.p[0], l.z - eye.p[2]); if (d < 190) lamps.push({ ...l, r: warm[0], g: warm[1], b: warm[2], strength: l.strength * lampy * 1.6 }); }
    if (this.clock) { this.clock.value = t; this.voice.value = music.voice; } this.matter.time.value = t; film.time.value = t;
    this.sun.target.position.set(eye.p[0] + eye.f[0] * 60, eye.p[1], eye.p[2] + eye.f[2] * 60); this.sun.position.copy(film.sunDir.value).multiplyScalar(260).add(this.sun.target.position); this.sun.target.updateMatrixWorld();
    if (this.fish) this.swim(t); this.ground(eye); this.triangles = this.towers.update(eye) + this.small.update(eye) + this.bridges.update(eye) + this.hero.geometry.index.count / 3; const c = film.camera; c.position.set(...eye.p); c.up.set(...eye.u); c.fov = eye.fov; c.lookAt(eye.p[0] + eye.f[0], eye.p[1] + eye.f[1], eye.p[2] + eye.f[2]); c.updateProjectionMatrix(); c.updateMatrixWorld(); film.light(lamps); film.sharp.value = eye.focus; film.depthOfField.value = Math.max(3, eye.focus * 0.8); film.bokeh.value = eye.open * 1.5;
  }
}
