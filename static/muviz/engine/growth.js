// Growth: when each thing comes into the world, and when it goes. Nothing is simply there. The first drum pushes a circle outwards from the
// hero, the next one pushes it further, and inside it the old world sinks away and the new one comes up. After that every strong drum
// raises something large ahead of the hero and every light one something small. So what one hears is what one sees being made.
// Pure numbers: draw/stage.js moves the things, draw/matter.js moves the ground.
import { clamp, mix, smooth, dice } from '../voyage/maths.js';

/** How far the circle goes; the air hides whatever lies further out. */
export const REACH = 620;
const EDGE = (R) => 7 + 0.14 * R;

/** One change from a world to the next. beats: of the song. at: when it begins. long: seconds until it has gone all the way. */
export class Front {
  constructor({ at, long, x, z, beats }) {
    const inner = beats.filter((b) => b > at + 0.12 && b < at + long - 0.12); Object.assign(this, { at, done: at + long, x, z }); this.steps = [at, ...inner, at + long]; this.n = this.steps.length - 1;
  }
  /** How far it has come. It leaps on every beat and nearly rests before the next. */
  radius(t) {
    if (t <= this.at) return 0; if (t >= this.done) return REACH; let i = 0; while (i + 1 < this.n && this.steps[i + 1] <= t) i++;
    const f = (t - this.steps[i]) / Math.max(1e-3, this.steps[i + 1] - this.steps[i]), far = (k) => REACH * (k / this.n) ** 1.9; return mix(far(i), far(i + 1), 1 - (1 - f) ** 2.4);
  }
  /** When it gets this far. */
  when(d) { if (d <= 0) return this.at; if (d >= REACH) return this.done; let a = this.at, b = this.done; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (this.radius(m) < d) a = m; else b = m; } return b; }
  /** How much of the new world there is at a point: 0 none, 1 all. */
  share(x, z, t) { if (t <= this.at) return 0; if (t >= this.done) return 1; const R = this.radius(t); return 1 - smooth(R - EDGE(R), R, Math.hypot(x - this.x, z - this.z)); }
  /** For the ground: { x, z, R, edge }. */
  now(t) { const R = t >= this.done ? 1e6 : this.radius(t); return { x: this.x, z: this.z, R: t <= this.at ? -1e3 : R, edge: EDGE(Math.min(R, REACH)) }; }
}

/** The change before every chapter but the first. */
export function frontsOf(journey, way, beats) {
  return journey.slice(1).map((c, i) => { const h = way.at(c.from), before = c.from - journey[i].from, own = c.to - c.from; return new Front({ at: c.from, long: Math.min(c.quick ? 4 : 8, 0.45 * Math.min(before, own)), x: h.x, z: h.z, beats }); });
}

const after = (list, t) => { let a = -1, b = list.length; while (b - a > 1) { const m = (a + b) >> 1; if (list[m].t < t) a = m; else b = m; } return b; };

/**
 * Gives every thing a moment to come (born) and one to go (gone).
 * hits: the drums that raise these things, [{ t, force }]. came, goes: the fronts at both ends of the chapter, null at the ends of the song.
 * view: metres ahead of the hero at which things may rise. late: the share that waits for a drum instead of coming with the front.
 */
export function sow(items, { chapter, came, goes, way, hits, pulses, view, late, seed }) {
  const r = dice(seed), long = chapter.to - chapter.from, own = (list) => list.filter((h) => h.t >= chapter.from - 0.02 && h.t < chapter.to), strong = own(hits), beat = own(pulses).concat(strong).sort((a, b) => a.t - b.t), drums = strong.length >= 6 ? strong : beat;
  // Half-way through a longer stay the place grows once more: on the strongest drum there a second circle runs out, and things come up all around.
  const middle = drums.filter((h) => h.t > chapter.from + 0.4 * long && h.t < chapter.from + 0.62 * long).sort((a, b) => b.force - a.force)[0], h = middle && way.at(middle.t), again = middle && long > 20 ? new Front({ at: middle.t, long: Math.min(6, 0.25 * long), x: h.x, z: h.z, beats: pulses.concat(hits).map((q) => q.t).sort((a, b) => a - b) }) : null;
  for (const o of items) {
    const near = came ? came.when(Math.hypot(o.x - came.x, o.z - came.z)) : -1; o.gone = goes ? goes.when(Math.hypot(o.x - goes.x, o.z - goes.z)) : Infinity; o.born = near;
    if (again && r.yes(0.42)) { o.born = Math.max(near, again.when(Math.hypot(o.x - again.x, o.z - again.z))); continue; }
    if (!drums.length || !r.yes(late)) continue;
    // From when it can be seen until the hero is beside it: somewhere in between a drum calls it. Of two drums the stronger one gets it.
    const far = way.far[Math.max(0, Math.min(way.count - 1, way.near(o.x, o.z)))], from = Math.max(near, chapter.from, way.when(Math.max(0, far - view))), to = Math.min(chapter.to - 1.5, Math.max(from + 1.2, way.when(Math.max(0, far - 6)))), a = after(drums, from), b = after(drums, to); if (b <= a) continue;
    const pick = () => drums[a + Math.min(b - a - 1, Math.floor((b - a) * r() ** 1.35))], p = pick(), q = pick(); o.born = Math.max(near, (p.force > q.force ? p : q).t);
  }
  return items;
}

/** How far something has come up at a moment: 0 not there, 1 there. It overshoots a little, as a thing with weight does. */
export function risen(o, t) {
  if (o.born === undefined) return 1; const age = t - o.born; if (age <= 0) return 0; const left = t - o.gone; if (left > 0.9) return 0;
  const up = age > 2.5 ? 1 : 1 - Math.exp(-4.6 * age) * Math.cos(5.6 * age); return left > 0 ? up * (1 - smooth(0, 0.9, left)) : up;
}
/** How fresh it is: 1 the moment it comes, gone after two seconds. It glows a little as long as it is, and once more when it leaves. */
export const fresh = (o, t) => (o.born === undefined ? 0 : Math.max(o.born < 0 ? 0 : clamp(Math.exp(-(t - o.born) * 1.7)), t > o.gone ? Math.exp(-(t - o.gone) * 2.5) * 0.8 : 0));
