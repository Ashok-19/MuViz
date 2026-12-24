// Builds everything a treatment asks for, before the first picture: the way, the land, the pieces, where they stand, and the hero.
// Pure numbers: it can run in a worker while the song is still being read.
import { clamp, dice, mix, smooth } from '../voyage/maths.js';
import { airOf, airBetween, airDuring, later } from './air.js';
import { frontsOf, sow } from './growth.js';
import { Way } from './stage/way.js';
import { layout } from './stage/layout.js';
import { Operator } from './stage/operator.js';
import { heroOf } from './heroes.js';
import { Score } from './score.js';
import { Verse } from './verse.js';
import { giantOf } from './acts.js';
import * as structures from './grow/structures.js';
import * as creatures from './grow/creatures.js';
import * as ground from './grow/ground.js';
import * as nature from './grow/nature.js';
import { PLACES } from './places.js';
import { track } from './grow/machines.js';

/** What grows from where it stands; everything else comes up out of the ground as it is. */
const LIVING = new Set([nature.tree, nature.grass, ground.weed, ground.coral]);

/** One place of the journey, with everything that stands in it. Its laws are those of its own part of the song. */
function realmOf(c, k, { seed, map, way, middle, wild, high, hero, score, came, goes, spots }) {
  const place = PLACES[c.ground] ?? PLACES.deep, laws = c.laws, own = seed + k * 101, r = dice(own * 19 + 1), pair = (make, n, more) => ({ near: make(dice(own * 7 + n), laws, { ...more, detail: 1 }), far: make(dice(own * 7 + n), laws, { ...more, detail: 0 }) });
  const land = hero.lift ? wild : fieldOf(c, seed, middle, (z) => high(z) - hero.stand), grown = mix(0.8, 1.35, laws.scale);
  const towers = place.tall.map(([make, h, wide], n) => pair(make, 100 + n, { height: h * grown, width: wide ? wide * grown : mix(13, 20, r()) })), small = place.small.map(([make, size], n) => pair(make, 200 + n, { size, height: size, width: size * 0.5 })), bridges = place.bridges ? [0, 1, 2].map((n) => pair(structures.bridge, 300 + n, { length: 50 })) : [];
  // The true width and height of everything that stands. One may stand under a tree, so there only the trunk counts.
  const sizes = towers.map((t, n) => extent(t.near, place.tall[n][0] === nature.tree ? 0.4 : 1)), from = k ? way.when(Math.max(0, way.at(c.from).far - 150)) : -6, to = way.when(Math.min(way.length, way.at(c.to).far + 480));
  const places = layout({ way, laws, seed: own, kit: { towers: towers.length, wide: sizes.map((q) => q.wide), small: small.length, bridges: bridges.length }, fill: place.fill * c.full, heaps: place.heaps * c.full, ground: land.height, corridor: hero.aisle, clear: hero.lift ? 0 : 4, high: hero.rise + hero.size * 0.6, from, to });
  // Where the giant will stand the place is open: no roofs in front of it, and no bridges over the way towards it.
  if (spots) { const free = (x, z, R) => spots.every(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 > (q + R) ** 2); places.towers = places.towers.filter((o) => free(o.x, o.z, o.radius * 0.8)); places.bridges = places.bridges.filter((b) => [0, 0.25, 0.5, 0.75, 1].every((q) => free(b.x + Math.sin(b.turn) * 50 * b.long * q, b.z + Math.cos(b.turn) * 50 * b.long * q, 4))); }
  // Heavy drums raise the large things, light ones the small.
  const span = { chapter: c, came, goes, way, pulses: score.pulses }; sow(places.towers, { ...span, hits: score.kicks, view: 190, late: k ? 0.72 : 0.94, seed: own + 1 }); sow(places.small, { ...span, hits: score.snares, view: 75, late: k ? 0.6 : 0.9, seed: own + 2 });
  const bar = 240 / map.bpm; for (const b of places.bridges) { b.born = Math.max(...b.ends.map((o) => o.born)) + bar / 2; b.gone = Math.min(...b.ends.map((o) => o.gone)); } places.bridges = places.bridges.filter((b) => b.born < b.gone - 1);
  const grows = (list, n) => LIVING.has(list[n][0]); places.towers.forEach((o) => { o.grows = grows(place.tall, o.kit); o.high = sizes[o.kit].high; }); places.small.forEach((o) => { o.grows = grows(place.small, o.kit); o.high = place.small[o.kit][1]; }); places.bridges.forEach((o) => { o.high = 60; });
  // What the camera must not run into: the true width and height of every tower, and the bridges, which one may pass beneath.
  const solids = places.towers.map((o) => ({ x: o.x, z: o.z, radius: sizes[o.kit].wide * o.size, low: -1e4, top: o.y + sizes[o.kit].high * (o.tall || o.size), since: o.born, until: o.gone + 0.7 }));
  const wide = small.map((q) => extent(q.near)); for (const o of places.small) { o.radius = wide[o.kit].wide * o.size; o.top = o.y + wide[o.kit].high * o.size; }
  for (const b of places.bridges) for (let q = 0; q <= 6; q++) solids.push({ x: b.x + Math.sin(b.turn) * 50 * b.long * q / 6, z: b.z + Math.cos(b.turn) * 50 * b.long * q / 6, radius: 7, low: b.y - 17, top: b.y + 9, since: b.born, until: b.gone + 0.7 });
  const lamps = place.lamps ? lampsOf(places, r, c.ground === 'city' ? 0.75 : 0.4) : [], fish = c.ground === 'deep' ? creatures.fish(dice(own * 5 + 3), laws, { length: 0.9, detail: 1 }) : null;
  return { ...c, place, laws, land, air: airOf({ cast: { ground: c.ground, hour: c.hour } }, laws), evening: airOf({ cast: { ground: c.ground, hour: later(c.hour) } }, laws), towers: places.towers, small: places.small, bridges: places.bridges, kits: { towers, small, bridges }, solids, lamps, fish };
}

/** The ground of one place. path(z): where the way runs. road(z): how high the strip lies on which a hero walks, null for one that flies. */
const fieldOf = (c, seed, path, road = null) => { const f = PLACES[c.ground]?.floor; return ground.land(dice(seed * 3 + 2), c.laws, { size: 4000, path, road, form: f ? nature.FLOORS[f](seed % 997) : null }); };

/** The ground of the whole journey: where a front has passed, it is already that of the next place. */
class Land {
  constructor(realms, fronts) { this.realms = realms; this.fronts = fronts; }
  /** Which two places there are at a moment: this one and the one after. */
  pair(t) { let k = 0; while (k < this.fronts.length && t >= this.fronts[k].done) k++; return k; }
  height(x, z, t = 0) { const k = this.pair(t), f = this.fronts[k], a = this.realms[k].land.height(x, z); if (!f || t <= f.at) return a; const s = f.share(x, z, t); return s <= 0 ? a : mix(a, this.realms[k + 1].land.height(x, z), s); }
}

/** lines: the timed words of the song, if there are any. traits: its character, which chooses the lettering. */
export function buildWorld({ map, treatment, laws, seed, lines = [], traits = {} }) {
  // The way first: everything else stands beside it. How high the hero goes above the ground changes from part to part.
  const r = dice(seed * 19 + 1), journey = treatment.journey ?? [{ from: 0, to: map.duration, parts: treatment.arc.map((b) => b.part), ground: treatment.cast.ground, hour: treatment.cast.hour, laws, full: 1 }];
  const hero = heroOf(treatment.cast.hero, dice(seed * 5 + 9), laws), [slow, fast] = hero.pace, arc = treatment.arc;
  const path = new Way(map, seed, { slow, fast, step: hero.step }), middle = across(path, path.x), wilds = journey.map((c) => fieldOf(c, seed, middle));
  const lift = (t) => { const b = arc.find((a) => t < a.end) || arc[arc.length - 1]; return ({ alone: 9, leave: 13, travel: 17, return: 15, quiet: 11, gather: 20, blow: 14, peak: 30, after: 26, last: 12 }[b.role] ?? 15) * hero.lift; };
  const wild = (t, x, z) => { let k = 0; while (k + 1 < journey.length && t >= journey[k + 1].from - 2.5) k++; const c = journey[k], s = k ? smooth(c.from - 2.5, c.from + 3, t) : 1; return s >= 1 ? wilds[k].height(x, z) : mix(wilds[k - 1].height(x, z), wilds[k].height(x, z), s); };
  const way = new Way(map, seed, { slow, fast, step: hero.step, height: (t, x, z) => wild(t, x, z) + lift(t) + hero.stand }), high = across(way, way.y), score = new Score(map, arc, way), fronts = frontsOf(journey, way, Array.from(map.beats));
  const acts = treatment.acts ?? arc.map(() => ({})), giant = giantOf({ way, hero, arc, acts, seed, bar: 240 / map.bpm });
  const spots = giant ? giant.spans.flatMap(([a, b]) => { const out = []; for (let t = a; t <= b; t += 1.5) { const g = giant.at(t), h = way.at(t); out.push([g.x, g.z, hero.size * giant.size * 0.42 + 6], [h.x, h.z, 20], [(g.x + h.x) / 2, (g.z + h.z) / 2, 22]); } return out; }) : null;
  const realms = journey.map((c, k) => realmOf(c, k, { seed, map, way, middle, wild: wilds[k], high, hero, score, came: fronts[k - 1] ?? null, goes: fronts[k] ?? null, spots: giant?.spans.some(([a, b]) => b > c.from && a < c.to) ? spots : null })), land = new Land(realms, fronts);
  // One sun for the whole film. It stands ahead of the way and to one side: that gives things an edge of light and long shadows towards us.
  const sunAngle = r.side() * r.in(0.45, 0.95), sunWay = [Math.sin(sunAngle), Math.cos(sunAngle)], at = (t) => { let k = 0; while (k + 1 < realms.length && realms[k + 1].from <= t) k++; return k; };
  const airIn = (q, t) => airDuring(q.air, q.evening, clamp((t - q.from) / (q.to - q.from)), q.to - q.from), airAt = (t) => { const k = at(t); return k ? airBetween(airIn(realms[k - 1], t), airIn(realms[k], t), smooth(0, 1, (t - fronts[k - 1].at) / ((fronts[k - 1].done - fronts[k - 1].at) * 0.8))) : airIn(realms[0], t); };
  const operator = new Operator({ way, shots: treatment.shots, hero, solids: realms.flatMap((q) => q.solids), ground: (x, z, t) => land.height(x, z, t), seed, sight: (t) => Math.min(0.8 / realms[at(t)].air.thick, 45 + 2 * hero.size) });
  const rails = hero.name === 'train' ? railsOf(way, (detail) => track(dice(seed * 7 + 400), laws, { length: RAIL, detail })) : null;
  makeRoom({ realms, operator, way, at }); return { laws, traits, seed, way, land, realms, fronts, at, airAt, air: realms[0].air, hero, rails, operator, arc, sunWay, score, acts, giant, verse: lines.some((l) => l.w) ? new Verse(map, lines, { traits, seed }) : null, thread: hero.lift > 0 };
}

/** Small things make room for the camera: what would stand in front of the lens, or between it and the hero close by, never comes up.
    To be asked again whenever a shot has been changed. */
export function makeRoom({ realms, operator, way, at }) {
  const cell = 12, grids = realms.map((q) => { q.small = (q.allSmall ??= q.small); const g = new Map(); for (const o of q.small) { const k = Math.floor(o.x / cell) + ':' + Math.floor(o.z / cell); if (!g.has(k)) g.set(k, []); g.get(k).push(o); } return g; }), away = new Set();
  for (let t = 0; t < way.map.duration; t += 0.25) {
    const { p } = operator.at(t), H = operator.middle(way.at(t)), d = Math.hypot(H[0] - p[0], H[2] - p[2]), k = at(t);
    for (const g of [grids[k - 1], grids[k]]) for (let far = 0; g && far <= Math.min(26, d * 0.7); far += 3) { const q = far / Math.max(1, d), x = p[0] + (H[0] - p[0]) * q, y = p[1] + (H[1] - p[1]) * q, z = p[2] + (H[2] - p[2]) * q, i = Math.floor(x / cell), j = Math.floor(z / cell); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of g.get((i + a) + ':' + (j + b)) || []) if (o.born <= t && o.gone > t && !o.grows && o.top > y - 1 && Math.hypot(o.x - x, o.z - z) < o.radius + 1.6 - far * 0.04) away.add(o); }
  }
  for (const q of realms) q.small = q.allSmall.filter((o) => !away.has(o)); return away.size;
}

/** How wide and how high a shape really is. The few parts that stick out furthest don't count; below: only up to this share of its height,
    because one may stand under a tree. */
function extent({ position }, below = 1) { const d = []; let high = 0; for (let i = 1; i < position.length; i += 3) high = Math.max(high, position[i]);
  for (let i = 0; i < position.length; i += 9) if (position[i + 1] <= high * below) d.push(Math.hypot(position[i], position[i + 2])); d.sort((a, b) => a - b); return { wide: d[Math.floor(d.length * 0.985)], high }; }

/** What a way has (its x, its height) for every z. It never turns back, so there is one answer for each. */
function across(way, list) {
  const n = 2048, z0 = -300, z1 = way.z[way.count - 1] + 600, xs = new Float32Array(n + 1); let i = 0;
  for (let k = 0; k <= n; k++) { const z = z0 + (z1 - z0) * k / n; while (i + 1 < way.count - 1 && way.z[i + 1] < z) i++; xs[k] = list[i]; }
  return (z) => { const q = Math.min(n - 1e-3, Math.max(0, (z - z0) / (z1 - z0) * n)), k = q | 0; return xs[k] + (xs[k + 1] - xs[k]) * (q - k); };
}
/** Rails under the whole way, in short straight pieces that follow its bends. */
const RAIL = 8;
function railsOf(way, make) {
  const items = []; for (let far = 0; far < way.length - RAIL; far += RAIL) { const a = way.at(way.when(far)), b = way.at(way.when(far + RAIL)); items.push({ kit: 0, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, turn: Math.atan2(b.x - a.x, b.z - a.z), size: 1 }); }
  return { items, kits: [{ near: make(1), far: make(0) }] };
}
/** A few warm lights in the streets: where people still are, or where something remembers them. */
function lampsOf({ towers }, r, share) { return towers.filter((o) => !o.far && r.yes(share)).map((o) => { const a = r() * 6.283; return { since: o.born + 0.6, until: o.gone, x: o.x + Math.sin(a) * (o.radius + 2), y: o.y + r.in(5, 26), z: o.z + Math.cos(a) * (o.radius + 2), reach: 44, r: 1, g: r.in(0.48, 0.66), b: r.in(0.18, 0.32), strength: r.in(30, 110) }; }); }
