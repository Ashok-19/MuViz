// A song, written down as a journey across a sea. One route from the first second to the last, with no cuts: where you are, how fast
// you travel, what the weather does and which rocks you pass. Everything is known before the first picture is drawn, so rocks can
// stand where a bar begins and a stone gate can open on the very moment of a drop.
//
// No drawing here: plain numbers that can be tested. Distances are metres, times are seconds. The sea lies in x and z, y is up.
import { read } from '../world/read.js';
import { chooseLooks, lean, between } from './looks.js';
import { TAU, clamp, mix, smooth, dice, wander, even } from './maths.js';

export const RATE = 20; // steps of the route per second of song

/** A number from the sound itself, so the same recording always leads to the same sea, whatever its file is called. */
export function fingerprint(map) {
  let h = 2166136261;
  const eat = (x) => { h = Math.imul(h ^ (x | 0), 16777619) >>> 0; };
  eat(map.duration * 4); eat(map.bpm * 8); eat((map.key?.tonic ?? 0) * 7 + (map.key?.major ? 1 : 0));
  for (const s of map.sections) { eat(s.start * 2); eat(s.energy * 40); }
  return h % 999983 + 1;
}

/** How much each part of the song asks for, 0 to 1. Half of it is measured against the song's own other parts: many recordings are
    loud from end to end, and would otherwise look the same from end to end. */
export function intensities(sections) {
  const total = sections.reduce((sum, s) => sum + (s.end - s.start), 0) || 1;
  return sections.map((s) => {
    const below = sections.reduce((sum, o) => sum + (o.end - o.start) * (o.energy < s.energy - 0.004 ? 1 : Math.abs(o.energy - s.energy) <= 0.004 ? 0.5 : 0), 0) / total;
    return clamp(s.energy * (0.45 + 0.55 * below) + 0.04);
  });
}

const ROCKS = (t) => ({ stack: 1, spire: 0.5 + 0.7 * t.power, basalt: 0.4 + 0.8 * t.machine, ice: 0.25 + 1.1 * t.sad + 0.4 * t.tender, ruin: 0.3 + 0.7 * t.wild });

export class Journey {
  /** map: the song as read by analyse.js. info: title, words, genre, hues of the cover, seed, theme (which play this is). */
  constructor(map, info = {}) {
    this.map = map;
    this.duration = map.duration;
    this.temper = read(map, info);
    this.seed = info.seed || fingerprint(map);
    this.theme = info.theme || 0;
    const r = dice(this.seed * 31 + 7);
    this.rockKind = r.pick(ROCKS(this.temper));
    this.rockKind2 = r.pick({ ...ROCKS(this.temper), [this.rockKind]: 0 });
    this.swell = r.in(0, TAU); // where the waves come from
    this.side = r.side();
    this.looks = this.light(info, dice(this.seed * 17 + this.theme * 101));
    this.chapters = this.write(r);
    this.travel();
    this.rocks = this.place(dice(this.seed * 53 + 11));
  }

  light(info, r) {
    const names = chooseLooks(this.temper, r), hue = info.hues?.length ? info.hues[0] * TAU : null;
    // A cover pulls the light a little towards its own colour; without one, the song's own number does.
    const turn = hue === null ? r.in(-0.3, 0.3) : 0.32 * Math.sin(hue - 0.9);
    return Object.fromEntries(Object.entries(names).map(([stage, name]) => [stage, lean(name, turn)]));
  }

  /** The parts of the song, each with its own weather and way of travelling. */
  write(r) {
    const S = this.map.sections, force = intensities(S), t = this.temper, end = this.duration;
    const most = Math.max(...force), firstHigh = Math.max(0, force.findIndex((f) => f > 0.35));
    // The height of the story: the first of the very strongest parts once the song is well under way.
    let climax = S.findIndex((s, i) => s.start > end * 0.42 && force[i] > most * 0.9); if (climax < 0) climax = force.indexOf(most);
    // A long way there gets another light half-way.
    const from = S[firstHigh].start, to = S[climax].start, half = to - from > 70 ? (from + to) / 2 : Infinity;
    let wasHigh = false;
    return S.map((s, i) => {
      const f = force[i], last = i === S.length - 1;
      // The light tells a story: it opens at the start, warms up, comes to its height at the climax and then lets go.
      const stage = i < firstHigh ? 'start' : last && f < 0.45 ? 'end' : i >= climax ? 'peak' : f < 0.3 || s.build ? 'start' : s.start >= half - 4 ? 'turn' : 'heart';
      const height = !wasHigh && r.yes(0.42) ? r.in(12, 22) : r.in(3.4, 8);
      wasHigh = height > 10;
      return {
        a: s.start, b: s.end, force: f, stage, drop: !!s.drop, build: s.build || 0, label: s.label,
        waves: mix(0.22, 1, f ** 1.2) * mix(0.75, 1.15, t.power),
        speed: mix(7, 25, f) * mix(0.85, 1.15, t.pace),
        cover: clamp(r.in(0.28, 0.55) + 0.22 * f + (stage === 'peak' ? 0.08 : 0) + 0.15 * t.sad, 0.15, 0.85),
        storm: f > 0.62 ? clamp((f - 0.5) * 1.6 * (0.45 + 0.7 * t.power)) : 0,
        rain: this.looks[stage].name === 'storm' && f > 0.55 ? r.in(0.5, 1) : 0,
        mist: mix(1, 0.35, f) * r.in(0.7, 1.3),
        height, yaw: r.side() * r.in(0.06, 0.2), pitch: wasHigh ? r.in(-0.16, -0.06) : r.in(0.0, 0.09),
        rocks: mix(0.25, 1, f) * r.in(0.7, 1.2),
      };
    });
  }

  /** Which two chapters meet at this moment, and how far one has given way to the other. */
  meet(t) {
    const C = this.chapters; let i = 0;
    const ease = (c, p) => (c.drop ? 0.6 : Math.min(5, (c.b - c.a) * 0.6, p ? (p.b - p.a) * 0.6 + 1 : 5)), early = (c) => (c.drop ? 0 : 0.35);
    while (i + 1 < C.length && C[i + 1].a - ease(C[i + 1], C[i]) * early(C[i + 1]) <= t) i++;
    if (!i) return { from: C[0], to: C[0], k: 1 };
    const d = ease(C[i], C[i - 1]), a = C[i].a - d * early(C[i]);
    return { from: C[i - 1], to: C[i], k: smooth(0, 1, (t - a) / d) };
  }
  blend(name, t) { const { from, to, k } = this.meet(t); return mix(from[name], to[name], k); }

  /** The route: how fast, how far, and where that leads. */
  travel() {
    const m = this.map, n = Math.ceil(this.duration * RATE) + 1 + RATE * 12, speed = new Float32Array(n);
    const curve = (name, t) => m.curves[name][Math.min(m.frames - 1, Math.max(0, Math.round(t * m.rate)))] || 0;
    for (let i = 0; i < n; i++) {
      const t = Math.min(i / RATE, this.duration);
      speed[i] = this.blend('speed', t) * (0.82 + 0.36 * curve('slow', t)) * (1 - 0.35 * curve('tension', t));
    }
    const even1 = even(speed, RATE * 0.45);
    // The breath before a drop, and the leap out of it.
    for (const d of m.drops) for (let i = Math.max(0, Math.floor((d.t - 0.7) * RATE)); i < Math.min(n, (d.t + 5) * RATE); i++) {
      const x = i / RATE - d.t;
      even1[i] *= x < 0 ? mix(1, 0.4, smooth(-0.7, -0.05, x)) : 1;
      if (x >= 0) even1[i] += 15 * d.s * Math.exp(-x * 1.1);
    }
    this.speed = even(even1, 2);
    this.dist = new Float64Array(n); this.x = new Float64Array(n); this.z = new Float64Array(n); this.turn = new Float32Array(n);
    for (let i = 1; i < n; i++) {
      const step = this.speed[i] / RATE; this.dist[i] = this.dist[i - 1] + step;
      const h = this.turn[i] = this.headingAt(this.dist[i]);
      this.x[i] = this.x[i - 1] + Math.sin(h) * step; this.z[i] = this.z[i - 1] + Math.cos(h) * step;
    }
    this.turn[0] = this.turn[1]; this.length = n;
  }
  // The heading wanders but never turns back, so the route can't cross itself.
  headingAt(d) { return 0.75 * wander(d / 620, this.seed) + 0.34 * wander(d / 210, this.seed + 5); }
  sample(list, t) { const q = clamp(t * RATE, 0, this.length - 1.001), i = q | 0; return mix(list[i], list[i + 1], q - i); }
  route(t) { return { x: this.sample(this.x, t), z: this.sample(this.z, t), heading: this.sample(this.turn, t), speed: this.sample(this.speed, t), dist: this.sample(this.dist, t) }; }

  /** Where the eye is and what it looks at. One take, from beginning to end. */
  camera(t, calm = false) {
    const m = this.map, here = this.route(t), ahead = this.route(t + 1.7), far = this.route(t + 3.4), { from, to, k } = this.meet(t), s = this.seed;
    let toDrop = 99, since = 99; for (const d of m.drops) { if (d.t <= t) since = t - d.t; else { toDrop = d.t - t; break; } }
    const tension = m.curves.tension[clamp(Math.round(t * m.rate), 0, m.frames - 1)] || 0, live = calm ? 0.35 : 1;
    const side = 3.6 * wander(t / 8.5, s + 21), waves = mix(from.waves, to.waves, k);
    // Down to the water for a drop: the lower the eye, the faster the sea. The dive begins in the held breath before it.
    const low = 3 + 1.8 * waves, dive = Math.max(smooth(1.6, 0, toDrop), smooth(9, 0.6, since));
    const height = Math.max(low, mix(mix(from.height, to.height, k) + 6 * tension, low, 0.85 * dive) + 0.8 * wander(t / 6, s + 33));
    const heading = mix(here.heading, (ahead.heading + far.heading) / 2, 0.8) + mix(from.yaw, to.yaw, k) + live * 0.05 * wander(t / 5, s + 41);
    const pitch = mix(from.pitch, to.pitch, k) * (1 - 0.5 * dive) + 0.05 * tension + live * 0.022 * wander(t / 3.7, s + 43);
    const bend = far.heading - here.heading, roll = clamp(-bend * 0.55, -0.16, 0.16) + live * 0.02 * wander(t / 4.3, s + 47);
    const force = mix(from.force, to.force, k), fov = 60 + 9 * force - 11 * tension + (calm ? 0 : 13 * Math.exp(-since * 2.2) * (since < 6 ? 1 : 0));
    const cp = Math.cos(pitch), f = [Math.sin(heading) * cp, Math.sin(pitch), Math.cos(heading) * cp];
    const r0 = [-Math.cos(heading), 0, Math.sin(heading)], u0 = [-Math.sin(heading) * Math.sin(pitch), cp, -Math.cos(heading) * Math.sin(pitch)], c = Math.cos(roll), q = Math.sin(roll);
    return {
      p: [here.x - Math.cos(here.heading) * side, height, here.z + Math.sin(here.heading) * side], f,
      r: r0.map((v, i) => v * c + u0[i] * q), u: u0.map((v, i) => v * c - r0[i] * q), fov, heading, speed: here.speed,
    };
  }

  /** Weather and light at a moment. */
  weather(t) {
    const { from, to, k } = this.meet(t), out = { look: from.stage === to.stage ? this.looks[to.stage] : between(this.looks[from.stage], this.looks[to.stage], k), force: mix(from.force, to.force, k) };
    for (const name of ['waves', 'cover', 'storm', 'rain', 'mist']) out[name] = mix(from[name], to[name], k);
    // The night of a look is never still: the sun climbs or sinks a little within every long part.
    out.along = clamp((t - to.a) / Math.max(1, to.b - to.a));
    return out;
  }

  /** Rocks. One is passed on nearly every bar, a gate stands at the start of the great parts, and far off lie larger ones. */
  place(r) {
    const m = this.map, rocks = [], bars = Array.from(m.bars).filter((b) => b > 2 && b < this.duration - 1), gates = new Set();
    const add = (t, side, gap, size, kind, more = {}) => {
      const p = this.route(t), c = Math.cos(p.heading), s = Math.sin(p.heading), off = side * (gap + size * 0.75);
      rocks.push({ t, x: p.x - c * off, z: p.z + s * off, y: 0, size, tall: r.in(0.85, 1.35), spin: r() * TAU, kind, form: r.int(0, 2), luck: r(), gate: false, ...more });
    };
    this.chapters.forEach((c, i) => { if (i && (c.drop || (c.force > 0.6 && c.force > this.chapters[i - 1].force + 0.06))) gates.add(c.a); });
    for (const t of gates) {
      const p = this.route(t);
      rocks.push({ t, x: p.x, z: p.z, y: 0, size: 34, tall: 1, spin: p.heading, kind: 'gate', form: r.int(0, 1), luck: r(), gate: true });
    }
    const nearGate = (t) => [...gates].some((g) => Math.abs(g - t) < 1.3);
    let side = this.side;
    bars.forEach((t, i) => {
      const c = this.meet(t).to; if (r.yes(0.62)) side = -side;
      if (!nearGate(t) && r.yes(clamp(0.35 + 0.6 * c.rocks))) {
        const size = mix(4, 15, r() ** 1.8);
        add(t, side, 13 + 26 * r() ** 2, size, r.yes(0.75) ? this.rockKind : this.rockKind2);
        // Company: smaller ones around it, so that they stand in families and not in a row.
        for (let j = r.int(0, 3); j > 0; j--) add(t + r.in(-0.5, 0.5), side, 15 + 38 * r(), size * r.in(0.18, 0.5), this.rockKind);
      }
      if (i % 3 === 0) add(t + r.in(-1, 1), r.side(), 110 + 330 * r(), mix(28, 80, r() ** 1.5), r.yes(0.7) ? this.rockKind : this.rockKind2, { far: true });
    });
    return rocks.sort((a, b) => a.t - b.t);
  }
}
