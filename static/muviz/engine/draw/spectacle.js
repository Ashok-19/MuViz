// The spectacle: the large things that happen around the hero, as the acts say (acts.js). Everything here is worked out from the moment
// alone, so a film can be played from anywhere. Most of it lives on the graphics card; the processor only says what is on, and where.
import { TSL, BufferGeometry, BufferAttribute, InstancedBufferAttribute, Mesh, Matrix4, Vector3, Vector4, PlaneGeometry, MeshBasicNodeMaterial, MeshStandardNodeMaterial, AdditiveBlending, DynamicDrawUsage, DoubleSide } from '../../vendor/three.js';
import { dice, mix, clamp, smooth, wander, TAU } from '../../voyage/maths.js';
import { onAt } from '../acts.js';
import { figure, steps } from '../grow/people.js';
import { heroOf } from '../heroes.js';
import { actor } from './actor.js';
import { geometryOf } from './shape.js';

const { attribute, uniform, uniformArray, instancedBufferAttribute, positionGeometry, normalGeometry, cameraViewMatrix, cameraProjectionMatrix, cameraPosition, transformNormalToView, varying, vec2, vec3, vec4, float, int, mix: mix3, smoothstep, step, sin, cos, exp, fract, floor, mod, max, abs, dot, length, normalize, uv, mrt } = TSL;
const onlyLight = () => mrt({ normal: vec4(0), albedo: vec4(0), velocity: vec4(0) });
const hue = (h, s = 1) => [0, 2 / 3, 1 / 3].map((o) => { const v = Math.abs(((h + o) % 1) * 6 - 3) - 1; return mix(1, clamp(v), s) ** 1.6; });

const PEOPLE = 640, GROUPS = 4, BURSTS = 24, SPARKS = 230, BEAMS = 18, LIGHTS = 900;

export class Spectacle {
  constructor(world, film, matter) {
    Object.assign(this, { world, film, matter, lamps: [], objects: [] }); const { way, arc, acts, score, seed } = world, r = this.r = dice(seed * 61 + 7), any = (k) => acts.some((a) => a[k]); this.bar = 240 / way.map.bpm;
    // Three strong colours that belong together, for the whole song. A soft song keeps to the one warm light of its place.
    const t = world.traits || {}, soft = (t.dance ?? 0.5) + (t.joy ?? 0.5) + (t.power ?? 0.5) - (t.tender ?? 0.5) < 0.95, first = r(); this.colours = soft ? [0, 1, 2].map((i) => world.air.spark.map((v, c) => v * [1, 1 - 0.12 * i, 1 - 0.2 * i][c])) : [first, first + r.in(0.28, 0.40), first + r.in(0.55, 0.70)].map((h) => hue(h % 1, 0.92));
    if (any('parade')) this.makePeople(); if (any('fireworks') || any('jets')) this.makeSparks(); if (any('beams')) this.makeBeams(); if (any('lights')) this.makeLights(); if (any('giant')) this.makeGiant(); void arc; void score;
  }
  add(mesh) { mesh.frustumCulled = false; mesh.visible = false; this.objects.push(mesh); return mesh; }

  // ------------------------------------------------------------------------------------------------ people
  makePeople() {
    const { way, land, operator, hero, arc, acts } = this.world, r = this.r, map = way.map; this.crowd = [];
    // They stand along the whole way wherever the acts call for them, thickest close to it, and never inside a wall.
    const inner = Math.max(4.5, hero.size * (hero.lift ? 0.25 : 0.55)); for (let i = 0; i < arc.length; i++) {
      const much = acts[i].parade; if (!much) continue; const from = way.at(Math.max(0, arc[i].start - 3)).far - 25, to = way.at(Math.min(map.duration, arc[i].end + 2)).far + 70, n = Math.round((to - from) * mix(2.2, 5.5, much));
      for (let k = 0; k < n; k++) { const far = mix(from, to, r()), q = way.at(way.when(Math.max(0, far))), side = r.side(), off = side * (inner + 24 * r() ** 1.7), x = q.x - Math.cos(q.heading) * off, z = q.z + Math.sin(q.heading) * off, y = land.height(x, z); if (operator.inside([x, y + 1, z], 0.4)) continue; this.crowd.push({ far, x, y, z, turn: q.heading + side * Math.PI / 2 + r.in(-0.35, 0.35), size: r.in(1.25, 1.6), luck: r(), group: r.int(0, GROUPS - 1) }); }
    }
    this.crowd.sort((a, b) => a.far - b.far); const g = geometryOf(figure({ detail: 1 })), put = (name) => { const a = new InstancedBufferAttribute(new Float32Array(PEOPLE * 4), 4); a.setUsage(DynamicDrawUsage); this[name] = a; return instancedBufferAttribute(a); }, at = put('peopleAt'), how = put('peopleHow');
    const bones = this.bones = uniformArray(Array.from({ length: GROUPS * 10 }, () => new Matrix4()), 'mat4'); this.boneNumbers = new Float32Array(GROUPS * 160); this.shining = uniform(0); const tints = uniformArray(this.colours.map((c) => new Vector3(...c)), 'vec3');
    const tone = attribute('tone', 'vec4'), M = bones.element(int(how.x.mul(10).add(tone.w).add(0.5))), c = cos(at.w), s = sin(at.w), spin = (v) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))), m = new MeshStandardNodeMaterial({ side: DoubleSide });
    m.positionNode = at.xyz.add(spin(M.mul(vec4(positionGeometry, 1)).xyz).mul(how.y)); m.normalNode = transformNormalToView(normalize(varying(spin(M.mul(vec4(normalGeometry, 0)).xyz))));
    const kind = varying(tone.x), luck = varying(how.z), dye = tints.element(int(floor(luck.mul(2.999)))), glows = step(abs(kind.sub(2)), 0.25), cloth = step(abs(kind.sub(6)), 0.25); const fold = varying(positionGeometry.y), other = fract(luck.mul(17.3)), dress = mix3(dye.mul(other.mul(0.40).add(0.12)), vec3(0.42, 0.36, 0.28), step(0.86, other)).mul(smoothstep(0.55, 1.35, fold).mul(0.55).add(0.45)); m.colorNode = mix3(vec3(0.20, 0.105, 0.065).mul(other.mul(0.7).add(0.5)), dress, cloth); m.roughnessNode = float(0.7); m.metalness = 0;
    m.emissiveNode = mix3(dye, vec3(1, 0.62, 0.22), 0.6).mul(glows).mul(this.shining).add(dye.mul(cloth).mul(this.shining.mul(0.012))); const mesh = this.add(new Mesh(g, m)); mesh.castShadow = mesh.receiveShadow = true; mesh.count = 0; this.people = mesh;
  }
  movePeople(t, h, much, score, music) {
    if (much < 0.02) return; const list = this.crowd, a = this.peopleAt.array, w = this.peopleHow.array; let i = 0, b = list.length; while (i < b) { const m = (i + b) >> 1; if (list[m].far < h.far - 45) i = m + 1; else b = m; }
    // Near the hero they are there first; the rest follow outwards.
    const most = Math.round(PEOPLE * clamp(much * 1.5) * [1, 0.75, 0.5][this.thrift ?? 0]); let n = 0; for (; i < list.length && n < most && list[i].far < h.far + 95; i++) { const p = list[i], d = Math.hypot(p.x - h.x, p.z - h.z), show = smooth(0, 0.35, much * 1.5 - d / 130 - p.luck * 0.15); if (show < 0.02) continue; a.set([p.x, p.y - (1 - show) * 0.4, p.z, p.turn], n * 4); w.set([p.group, p.size * show, p.luck, 0], n * 4); n++; }
    // Four groups, each a little later than the one before: a wave runs through the street.
    for (let g = 0; g < GROUPS; g++) steps(music.beat * (this.world.way.map.bpm > 118 ? 1 : 2) - g * 0.14 + (g % 2) * 8, this.boneNumbers, g * 160); this.bones.array.forEach((M, k) => M.fromArray(this.boneNumbers, k * 16));
    this.peopleAt.needsUpdate = this.peopleHow.needsUpdate = true; this.people.count = n; this.people.visible = n > 0; this.shining.value = 1.3 + 3.2 * score.hit;
  }

  // ------------------------------------------------------------------------------------------------ fireworks and fire
  makeSparks() {
    const { way, arc, acts, score, land } = this.world, r = this.r, stepAt = (t) => { let i = 0; while (i + 1 < arc.length && arc[i + 1].start <= t) i++; return i; }; this.bursts = []; let last = -9, flip = 0;
    const hits = [...score.kicks.map((k) => ({ ...k, kick: true })), ...score.snares].sort((a, b) => a.t - b.t);
    for (const k of hits) {
      const a = acts[stepAt(k.t)], h = way.at(k.t), s = Math.sin(h.heading), c = Math.cos(h.heading), at = (ahead, side) => [h.x + s * ahead - c * side, h.z + c * ahead + s * side];
      if (a.jets && k.kick && k.force > 0.35) for (const side of [-1, 1]) { const [x, z] = at(r.in(10, 52), side * r.in(7, 13)); this.bursts.push({ t: k.t, kind: 1, x, y: land.height(x, z), z, size: mix(9, 17, k.force * a.jets), c: [1, 0.36, 0.07], force: k.force * a.jets, seed: r() * 90 }); }
      if (a.fireworks && k.t - last > 0.42 && k.force > 0.4) { last = k.t; flip = 1 - flip; const [x, z] = at(r.in(55, 150), (flip ? 1 : -1) * r.in(5, 75)); this.bursts.push({ t: k.t, kind: 0, x, y: land.height(x, z) + r.in(48, 96), z, size: mix(20, 42, r()) * mix(0.8, 1.2, a.fireworks), c: this.colours[r.int(0, 2)], force: a.fireworks, seed: r() * 90 }); }
    }
    const n = BURSTS * SPARKS, seed = new Float32Array(n * 4); for (let i = 0; i < n; i++) { seed[i * 4] = Math.floor(i / SPARKS); seed[i * 4 + 1] = r(); seed[i * 4 + 2] = r(); seed[i * 4 + 3] = r(); }
    this.burstAt = uniformArray(Array.from({ length: BURSTS }, () => new Vector4()), 'vec4'); this.burstHow = uniformArray(Array.from({ length: BURSTS }, () => new Vector4()), 'vec4'); this.burstColour = uniformArray(Array.from({ length: BURSTS }, () => new Vector4()), 'vec4');
    const q = instancedBufferAttribute(new InstancedBufferAttribute(seed, 4)), k = int(q.x.add(0.5)), A = this.burstAt.element(k), H = this.burstHow.element(k), C = this.burstColour.element(k), age = A.w, size = H.x, fire = H.y, luck = fract(q.w.mul(7.31).add(H.z)), turn = q.y.add(H.z).mul(TAU), y = q.z.mul(2).sub(1), flat = TSL.sqrt(max(float(1).sub(y.mul(y)), 0));
    const ball = vec3(cos(turn).mul(flat), y, sin(turn).mul(flat)).mul(luck.mul(0.28).add(0.80)), jet = vec3(cos(turn).mul(q.z.mul(0.16)), luck.mul(0.65).add(0.45), sin(turn).mul(q.z.mul(0.16)));
    // Thrown out hard, held by the air, then falling. Fire rises, and each tongue starts a little later than the one before.
    const place = (at) => { const e = float(1).sub(exp(at.mul(-2.3))), own = max(at.sub(q.w.mul(0.22)), 0), rise = float(1).sub(exp(own.mul(-3.0))); return mix3(ball.mul(size).mul(e).add(vec3(0, at.mul(at).mul(-1.9), 0)), jet.mul(size).mul(rise).add(vec3(sin(own.mul(9).add(q.y.mul(30))).mul(own.mul(0.7)), own.mul(own).mul(-3.0), 0)), fire); };
    const now = place(age), before = place(max(age.sub(mix3(float(0.085), float(0.11), fire)), 0)), P = A.xyz.add(now), Q = A.xyz.add(before), v1 = cameraViewMatrix.mul(vec4(P, 1)), v0 = cameraViewMatrix.mul(vec4(Q, 1)), along = v1.xy.sub(v0.xy), across = normalize(vec2(along.y.negate(), along.x).add(vec2(1e-4, 0))), wide = mix3(float(0.10), age.mul(1.5).add(0.42), fire).mul(luck.mul(0.7).add(0.6)).mul(max(v1.z.negate().mul(0.010), 1)), u = uv();
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }); m.mrtNode = onlyLight(); m.vertexNode = cameraProjectionMatrix.mul(mix3(v0, v1, u.y).add(vec4(across.mul(u.x.sub(0.5)).mul(wide).mul(2), 0, 0)));
    const life = varying(mix3(exp(age.mul(-1.15)).mul(smoothstep(3.1, 2.1, age)).mul(sin(age.mul(38).add(q.w.mul(90))).mul(smoothstep(0.9, 1.8, age).mul(0.75)).add(1)), smoothstep(1.15, 0.25, age.add(q.w.mul(0.3))), fire)), hot = varying(mix3(exp(age.mul(-5)), exp(age.mul(-6).sub(q.w.mul(3))).mul(0.45), fire)), tint = varying(C), soft = smoothstep(0.5, 0.0, abs(u.x.sub(0.5))).mul(smoothstep(0, 0.35, u.y)).mul(mix3(float(1), smoothstep(0.5, 0.05, length(u.sub(0.5))), varying(fire)));
    m.colorNode = vec4(mix3(tint.xyz, vec3(1, 0.93, 0.78), hot).mul(life).mul(tint.w).mul(mix3(float(11), float(0.50), varying(fire))), soft); const mesh = this.add(new Mesh(new PlaneGeometry(1, 1), m)); mesh.count = n; mesh.renderOrder = 7; this.sparks = mesh;
  }
  moveSparks(t, on) {
    const list = this.bursts; let i = 0, b = list.length; while (i < b) { const m = (i + b) >> 1; if (list[m].t <= t) i = m + 1; else b = m; } let n = 0;
    for (let k = i - 1; k >= 0 && n < BURSTS && t - list[k].t < 3.2; k--) {
      const q = list[k], age = t - q.t; if (q.kind && age > 1.3) continue; this.burstAt.array[n].set(q.x, q.y, q.z, age); this.burstHow.array[n].set(q.size, q.kind, q.seed, 0); this.burstColour.array[n].set(...q.c, mix(0.6, 1.2, q.force)); n++;
      const power = Math.exp(-age * (q.kind ? 3 : 2.4)); if (power > 0.05) this.lamps.push(q.kind ? { x: q.x, y: q.y + q.size * 0.25, z: q.z, reach: 42, r: 1, g: 0.42, b: 0.12, strength: 210 * power * q.force } : { x: q.x, y: q.y, z: q.z, reach: 190, r: q.c[0], g: q.c[1], b: q.c[2], strength: 5200 * power * q.force });
    }
    for (let k = n; k < BURSTS; k++) this.burstAt.array[k].set(0, -9999, 0, 9); this.sparks.count = n * SPARKS; this.sparks.visible = n > 0; void on;
  }

  // ------------------------------------------------------------------------------------------------ beams
  makeBeams() {
    const g = new BufferGeometry(), pos = [], idx = [], N = 14; for (let j = 0; j <= 1; j++) for (let i = 0; i <= N; i++) pos.push(Math.cos(i / N * TAU), j, Math.sin(i / N * TAU)); for (let i = 0; i < N; i++) idx.push(i, i + 1, N + 1 + i + 1, i, N + 1 + i + 1, N + 1 + i); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
    const put = (name) => { const a = new InstancedBufferAttribute(new Float32Array(BEAMS * 4), 4); a.setUsage(DynamicDrawUsage); this[name] = a; return instancedBufferAttribute(a); }, at = put('beamAt'), dir = put('beamTo'), tint = put('beamColour'), D = dir.xyz, side = normalize(vec3(D.z, 0, D.x.negate()).add(vec3(1e-4, 0, 0))), up = side.cross(D), p = positionGeometry, R = mix3(float(0.35), dir.w.mul(0.055), p.y), out = side.mul(p.x).add(up.mul(p.z)), P = at.xyz.add(D.mul(p.y.mul(dir.w))).add(out.mul(R));
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }); m.mrtNode = onlyLight(); m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(P, 1)); const N1 = varying(out), V = varying(normalize(cameraPosition.sub(P))), far = varying(p.y), col = varying(tint), near = varying(length(cameraPosition.sub(P)));
    m.colorNode = vec4(col.xyz.mul(col.w).mul(abs(dot(normalize(N1), V)).pow(2.2)).mul(float(1).sub(far).pow(1.4)).mul(smoothstep(0, 0.02, far)).mul(smoothstep(2, 12, near)), 1); const mesh = this.add(new Mesh(g, m)); mesh.count = BEAMS; mesh.renderOrder = 6; this.rays = mesh;
  }
  moveBeams(t, h, much, score, music) {
    if (much < 0.02) return; const { way, land } = this.world, STEP = 22, first = Math.floor(h.far / STEP) - 1, a = this.beamAt.array, d = this.beamTo.array, c = this.beamColour.array;
    // They stand along the way in pairs, cross and part with the bars, and jump to another colour on every fourth beat.
    for (let i = 0; i < BEAMS; i++) { const pair = first + (i >> 1), side = i % 2 ? 1 : -1, q = way.at(way.when(Math.max(0, pair * STEP))), off = side * (15 + 9 * Math.abs(wander(pair * 1.7, 5))), x = q.x - Math.cos(q.heading) * off, z = q.z + Math.sin(q.heading) * off, swing = Math.sin(music.bar * Math.PI + pair * 0.9) * 0.55 * side + side * 0.12, lean = 0.35 * Math.sin(music.bar * Math.PI * 0.5 + pair * 0.6), l = Math.hypot(swing, 1, lean), S = Math.sin(q.heading), C = Math.cos(q.heading), tint = this.colours[(pair + Math.floor(music.beat / 4) + 3000) % 3], on = much * (0.30 + 0.9 * (pair % 2 ? score.hit : score.answer) + 0.25 * score.swell);
      a.set([x, land.height(x, z) + 0.5, z, 0], i * 4); d.set([(-C * swing + S * lean) / l, 1 / l, (S * swing + C * lean) / l, 150], i * 4); c.set([...tint, on * 1.1], i * 4); }
    this.beamAt.needsUpdate = this.beamTo.needsUpdate = this.beamColour.needsUpdate = true; this.rays.visible = true;
  }

  // ------------------------------------------------------------------------------------------------ small lights that rise
  makeLights() {
    const r = this.r, seed = new Float32Array(LIGHTS * 4); for (let i = 0; i < seed.length; i++) seed[i] = r(); const q = instancedBufferAttribute(new InstancedBufferAttribute(seed, 4)), t = this.film.time, eye = this.film.eye, box = vec3(170, 84, 170); this.lightsOn = uniform(0);
    const drift = vec3(sin(t.mul(0.19).add(q.w.mul(40))).mul(2.2), t.mul(q.w.mul(0.9).add(0.7)), cos(t.mul(0.16).add(q.x.mul(40))).mul(2.2)), rel = mod(q.xyz.mul(box).add(drift).sub(eye), box).sub(box.mul(0.5)), v = cameraViewMatrix.mul(vec4(eye.add(rel), 1)), size = q.w.mul(0.32).add(0.26), d = length(rel), m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }); m.mrtNode = onlyLight();
    m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(positionGeometry.xy.mul(vec2(1, 1.3)).mul(size), 0, 0))); const there = varying(smoothstep(0, 0.25, this.lightsOn.mul(1.2).sub(q.y.mul(0.95))).mul(smoothstep(3, 9, d)).mul(smoothstep(85, 50, d))), flick = varying(sin(t.mul(q.w.mul(5).add(4)).add(q.x.mul(90))).mul(0.18).add(0.82)), e = uv().sub(0.5), body = smoothstep(0.42, 0.30, max(abs(e.x).mul(1.15), abs(e.y))), core = exp(dot(e.sub(vec2(0, -0.12)), e.sub(vec2(0, -0.12))).mul(-26));
    const warm = this.world.air.spark; m.colorNode = vec4(vec3(warm[0], warm[1] * 0.75, warm[2] * 0.5).mul(body.mul(1.6).add(core.mul(5))).mul(flick).mul(there), 1); const mesh = this.add(new Mesh(new PlaneGeometry(1, 1), m)); mesh.count = LIGHTS; mesh.renderOrder = 6; this.floating = mesh;
  }

  // ------------------------------------------------------------------------------------------------ the giant
  /** The same being as the hero, as tall as the towers. It stays ahead of the way, beside it, and comes up out of the ground. */
  makeGiant() {
    const { way, hero, laws, land, seed, giant: G } = this.world, k = this.giantSize = G.size;
    this.giantAt = (t) => { const g = G.at(t), low = land.height(g.x, g.z); return { ...g, y: low + G.high - (1 - g.up) * hero.size * k * 1.1 }; };
    const near = { ...this.world, way: { map: way.map, at: (t) => this.giantAt(t), when: (far) => far, distanceTo: () => 99 } }; if (hero.moves === 'bones') near.way.when = () => null;
    this.giant = actor(heroOf(hero.name, dice(seed * 5 + 9), laws, 0), near, this.film, this.matter, { scale: k, alone: true }); for (const o of this.giant.objects) this.objects.push(o);
  }
  moveGiant(t, now, much) {
    const on = much > 0.02; for (const o of this.giant.objects) o.visible = on; if (!on) { this.giant.restart(); return; } const h = this.giantAt(t), light = { ...now.light, lamps: now.light.lamps }; this.giant.update({ ...now, h, light });
    // Its lamps are as much larger as it is.
    const k = this.giantSize; for (const l of this.giant.lamps.slice(0, 6)) this.lamps.push({ ...l, reach: Math.min(150, l.reach * k * 0.5), strength: l.strength * k * 0.55 });
  }

  /** The place that a shot looks at, if it is not the hero. */
  middle(on, t) { const h = this.world.way.at(t); if (on === 'giant' && this.giant) { const g = this.giantAt(t); return [g.x, g.y + (this.world.hero.lift ? 0 : this.world.hero.size * this.giantSize * 0.45), g.z]; } return [h.x, h.y, h.z]; }
  restart() { this.giant?.restart(); }

  /** now: what the actor gets. Returns how much of what is on. */
  update(t, now) {
    const { arc, acts } = this.world, on = onAt(acts, arc, t, this.bar), { h, score, music } = now; this.lamps = []; for (const o of this.objects) o.visible = false;
    if (this.people) this.movePeople(t, h, on.parade || 0, score, music); if (this.sparks) this.moveSparks(t, on); if (this.rays) this.moveBeams(t, h, on.beams || 0, score, music); if (this.floating) { this.lightsOn.value = on.lights || 0; this.floating.visible = (on.lights || 0) > 0.01; } if (this.giant) this.moveGiant(t, now, on.giant || 0);
    return on;
  }
}
