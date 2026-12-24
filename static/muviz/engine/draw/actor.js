// The actor: puts the hero in front of the camera and moves it with the music. Three kinds of body, one way to speak to them:
//   objects             what belongs in the scene
//   update(now)         one moment. now: { t, h: where the way is, music, score, light, air, warm }, see Stage.update
//   restart()           before a cut or a jump: nothing has moved since the last picture
//   lamps               its own lights in the world, as Film.light wants them; strength 1 is an ordinary lamp
// Every body is a pure function of the moment, so a song looks the same whether it was played up to there or jumped to.
import * as THREE from '../../vendor/three.js';
import { geometryOf } from './shape.js';
import { noiseAt } from './noise.js';
import { pose, lightsAt, dress as dressBones } from '../grow/machines.js';
import { dress as dressSheets } from './flyers.js';

const { TSL, Mesh, Matrix4, Vector3, Quaternion, Euler } = THREE, { uniform, vec3, vec4, sin, mrt, positionLocal, varying } = TSL;

/** Speed in the picture, for motion blur, from where a corner is and where it was. The third number says: this is the hero (for the judge). */
const velocity = (film, model, modelWas, p, was) => { const a = varying(film.now.mul(model.mul(vec4(p, 1)))), b = varying(film.before.mul(modelWas.mul(vec4(was, 1)))); return mrt({ velocity: vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), 1, 1) }); };

/** What every single body with one place and one direction shares. */
class Body {
  constructor(hero, world, film, { scale = 1, alone = false } = {}) { Object.assign(this, { scale, alone, hero, world, film, lamps: [], fresh: true, model: uniform(new Matrix4()), modelWas: uniform(new Matrix4()) }); }
  restart() { this.fresh = true; }
  stage(geometry, material) { const m = this.mesh = new Mesh(geometry, material); m.castShadow = m.receiveShadow = true; m.frustumCulled = m.matrixAutoUpdate = false; this.objects = [m]; this.triangles = geometry.index.count / 3; }
  place(x, y, z, pitch, heading, bank) {
    const M = this.mesh.matrix.compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(pitch, heading, bank, 'YXZ')), new Vector3(this.scale, this.scale, this.scale)); this.mesh.matrixWorld.copy(M);
    this.modelWas.value.copy(this.fresh ? M : this.model.value); this.model.value.copy(M); return M;
  }
}

/** One soft body that swims: the tail does most of it, the head answers a little, and a wave runs from nose to tail. */
class Swimmer extends Body {
  constructor(hero, world, film, matter, more) {
    super(hero, world, film, more); const H = hero.shape.length / 2 || hero.size / 2, long = H * 2; this.half = H; this.wide = uniform(1); this.stroke = world.way.map.bpm < 90 ? 2 : 4; this.beat = uniform(0); this.beatWas = uniform(0); const material = matter.make({ living: true }), p = positionLocal;
    const bend = (z, beat) => { const back = z.div(H).oneMinus().mul(0.5).clamp(0, 1.2); return sin(beat.sub(back.mul(2.6))).mul(back.pow(2).mul(0.115).add(0.012)).mul(long).mul(this.wide); }, slope = (z, beat) => bend(z.add(0.05), beat).sub(bend(z.sub(0.05), beat)).div(0.1);
    const moved = (beat) => p.add(vec3(0, bend(p.z, beat), 0).add(vec3(0, 0, p.y.mul(slope(p.z, beat)).negate())));
    material.positionNode = moved(this.beat); material.mrtNode = velocity(film, this.model, this.modelWas, moved(this.beat), moved(this.beatWas)); this.stage(geometryOf(hero.shape), material);
  }
  bendAt(z, beat) { const back = Math.min(1.2, Math.max(0, (1 - z / this.half) * 0.5)); return Math.sin(beat - back * 2.6) * (back * back * 0.115 + 0.012) * this.half * 2 * this.wide.value; }
  update({ t, h, music, score, light, warm }) {
    // Its tail comes down on the beat, every second or fourth one, and each stroke carries it forward a little.
    const turn = music.beat / this.stroke * Math.PI * 2, beat = turn + 0.35 * Math.sin(turn) + Math.PI + 2.6; this.wide.value = 0.6 + 0.65 * score.swell;
    const next = this.world.way.at(t + 0.9), climb = Math.atan2(next.y - h.y, Math.hypot(next.x - h.x, next.z - h.z) || 1), bank = Math.max(-0.5, Math.min(0.5, (next.heading - h.heading) * -1.6)), surge = this.half * 0.09 * Math.sin(turn - 0.9) * this.wide.value;
    const M = this.place(h.x + Math.sin(h.heading) * surge, h.y - this.half * 0.04 * Math.sin(turn) * this.wide.value, h.z + Math.cos(h.heading) * surge, -climb * 0.8, h.heading, bank); this.beatWas.value = this.fresh ? beat : this.beat.value; this.beat.value = beat; this.fresh = false;
    const breath = (0.4 + 1.25 * score.voice) * (1 + 0.9 * score.hit + 0.5 * score.answer), v = new Vector3(); // it shines when somebody sings
    this.lamps = this.hero.shape.lights.map((l, i) => { v.set(l[0], l[1] + this.bendAt(l[2], beat) + 0.25, l[2]).applyMatrix4(M); return { x: v.x, y: v.y, z: v.z, reach: 30, r: warm[0], g: warm[1] * 1.08, b: warm[2] * 1.2, strength: 17 * light.lamps * breath * (0.7 + 0.3 * Math.sin(t * 0.8 + i * 1.7)) }; });
  }
}

/** Colour, strength and reach of the lamps that machines carry. */
const LAMP = { inside: [[1, 0.62, 0.3], 12, 6], window: [[1, 0.6, 0.26], 16, 14], tail: [[1, 0.05, 0.02], 9, 9], fire: [[1, 0.36, 0.08], 30, 18], beam: [[1, 0.84, 0.6], 12, 14], eye: [[1, 0.55, 0.2], 26, 18], struck: [[1, 0.62, 0.2], 26, 16] };

/** Rigid parts on the ground: wheels, legs and rods follow the metres that were really covered, so nothing slides. */
class Machine extends Body {
  constructor(hero, world, film, matter, more) {
    super(hero, world, film, more); this.look = dressBones(hero.shape, { THREE, noiseAt, matter }); const { geometry, material, position, positionWas } = this.look; material.mrtNode = velocity(film, this.model, this.modelWas, position, positionWas); this.stage(geometry, material);
    const { map } = world.way; this.hits = world.score.kicks.map(({ t }, i) => ({ t, face: i % 2 ? 1 : -1, u: Math.sin(i * 2.4) * 0.35, v: Math.cos(i * 3.9) * 0.35, force: 1 }));
  }
  /** The line the whole of it stands on, seen from its own place: a train bends with the track. */
  line(h) { const { way } = this.world, s = Math.sin(h.heading), c = Math.cos(h.heading); return (z) => { const p = way.at(way.when(Math.max(0, h.far + z))), over = Math.min(0, h.far + z), dx = p.x + Math.sin(p.heading) * over - h.x, dz = p.z + Math.cos(p.heading) * over - h.z; return [dx * c - dz * s, p.y - h.y, p.heading - h.heading]; }; }
  update({ t, h, music, score, light, air, sun }) {
    const { way } = this.world, { shape, size } = this.hero, a = way.at(Math.max(0, t - 0.15)), b = way.at(t + 0.35), long = shape.kind === 'train' && !this.alone, line = this.alone ? () => [0, 0, 0] : this.line(h), nose = long ? [0, 0] : [line(size * 0.35)[1], line(-size * 0.35)[1]];
    const M = this.place(h.x, h.y, h.z, long ? 0 : -Math.atan2(nose[0] - nose[1], size * 0.7) * (shape.kind === 'walker' ? 0.2 : 1), h.heading, 0), steer = Math.max(-0.5, Math.min(0.5, (b.heading - a.heading) / 0.5 / Math.max(2, h.speed) * 2.7));
    const bones = pose(shape, { travel: h.far, time: t, kick: score.hit, beat: music.beat, speed: h.speed, steer, path: long ? line : null, look: [0.35 * Math.sin(t * 0.31) + 0.2 * Math.sin(t * 0.83), 0.1 * Math.sin(t * 0.47)], open: 0.65 + 0.35 * music.level });
    this.look.set(bones); if (this.fresh) this.look.set(bones); this.fresh = false; const sky = this.look.sky, set = (u, v, k) => u.value.set(v[0] * k, v[1] * k, v[2] * k); set(sky.top, air.top, light.open); set(sky.level, air.level, light.open * 1.3); set(sky.low, air.deep, light.open); set(sky.shine, air.sun, light.open * 1.4); sky.key.value.copy(sun);
    const recent = this.hits.filter((s) => s.t <= t && s.t > t - 2.5).slice(-8).reverse(), flash = recent.reduce((n, s) => Math.max(n, Math.exp((s.t - t) * 3.2)), 0); if (shape.skin) this.look.strike(recent.map((s) => ({ ...s, age: t - s.t })));
    const v = new Vector3(), at = (p, kind, power = 1, far = 1) => { const [[r, g, b], strength, reach] = LAMP[kind] || LAMP.window; v.set(...p).applyMatrix4(M); this.lamps.push({ x: v.x, y: v.y, z: v.z, reach: reach * far, r, g, b, strength: strength * power * light.lamps * (kind === 'struck' ? flash : kind === 'beam' ? 0.85 + 0.6 * score.hit : 0.6 + 0.7 * score.voice + 0.6 * score.hit) }); };
    this.lamps = []; lightsAt(shape, bones).forEach((p, i) => at(p, shape.lightKind[i], shape.lightPower[i]));
    // A headlight is a cone; three soft pools of light in front of it, wider and weaker, fall on the ground and into the air like one.
    if (shape.beam) for (const [d, power, far] of [[3, 1, 0.8], [8, 3, 1.4], [17, 6, 2.2]]) at(shape.beam.from.map((x, i) => x + shape.beam.dir[i] * d), 'beam', power, far);
  }
}

/** Cloth, wings, smoke: every corner is worked out for the moment. */
class Sheets {
  constructor(hero, world, film, matter, { scale = 1 } = {}) {
    void matter; this.world = world; this.look = dressSheets(hero.shape, { film, age: world.laws.age }); this.objects = [this.look.group]; this.look.group.scale.setScalar(scale); this.triangles = hero.shape.triangles; this.lamps = []; const { way } = world, { map } = way, B = map.beats, end = map.duration;
    const beat = (t) => { let a = 0, b = B.length - 1; if (b < 1 || t <= B[0]) return (t - (B[0] || 0)) * map.bpm / 60; if (t >= B[b]) return b + (t - B[b]) * map.bpm / 60; while (b - a > 1) { const m = (a + b) >> 1; if (B[m] <= t) a = m; else b = m; } return a + (t - B[a]) / (B[b] - B[a]); };
    const slow = map.curves.slow, energy = (t) => slow[Math.max(0, Math.min(map.frames - 1, Math.round(t * map.rate)))];
    // Before the first moment it comes from where it is heading away from.
    this.cue = { beat, energy, wind: [0.5, 0, -2], path: (t) => { const h = way.at(Math.max(0, Math.min(end + 12, t))), back = Math.min(0, t) * h.speed; return [h.x + Math.sin(h.heading) * back, h.y, h.z + Math.cos(h.heading) * back]; } };
  }
  restart() { this.look.hero.t = undefined; }
  update({ t, score, light, sun }) {
    this.look.update(t, this.cue); const u = this.look.uniforms; u.sun.value.copy(sun); u.sunLight.value = Math.min(1.1, light.open); this.lamps = this.look.lamps.map((l) => ({ ...l, strength: l.strength * light.lamps * (0.55 + 0.9 * score.voice) * (1 + 0.8 * score.hit) }));
  }
}

const KINDS = { swim: Swimmer, bones: Machine, sheets: Sheets };
/** more: { scale: how many times its own size, alone: it stands apart from the way, so nothing below it bends it }. */
export const actor = (hero, world, film, matter, more) => new KINDS[hero.moves](hero, world, film, matter, more);
