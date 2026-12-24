// Builds everything a treatment asks for, before the first picture: the way, the land, the pieces, where they stand, and the hero.
// Pure numbers: it can run in a worker while the song is still being read.
import { dice, mix } from '../voyage/maths.js';
import { airOf } from './air.js';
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
import { FLOORS } from './grow/nature.js';
import { PLACES } from './places.js';
import { track } from './grow/machines.js';

/** lines: the timed words of the song, if there are any. traits: its character, which chooses the lettering. */
export function buildWorld({ map, treatment, laws, seed, lines = [], traits = {} }) {
  const r = dice(seed * 19 + 1), pair = (make, k, ...more) => ({ near: make(dice(seed * 7 + k), laws, ...more, 1), far: make(dice(seed * 7 + k), laws, ...more, 0) });
  // The way first: everything else stands beside it. How high the hero goes above the ground changes from part to part.
  const place = PLACES[treatment.cast.ground] ?? PLACES.deep, form = place.floor ? FLOORS[place.floor](seed % 997) : null;
  const hero = heroOf(treatment.cast.hero, dice(seed * 5 + 9), laws), [slow, fast] = hero.pace, arc = treatment.arc, field = (road) => ground.land(dice(seed * 3 + 2), laws, { size: 4000, path: middle, road, form });
  const path = new Way(map, seed, { slow, fast, step: hero.step }), middle = across(path, path.x), wild = field(null);
  const lift = (t) => { const b = arc.find((a) => t < a.end) || arc[arc.length - 1]; return ({ alone: 9, leave: 13, travel: 17, return: 15, quiet: 11, gather: 20, blow: 14, peak: 30, after: 26, last: 12 }[b.role] ?? 15) * hero.lift; };
  const way = new Way(map, seed, { slow, fast, step: hero.step, height: (t, x, z) => wild.height(x, z) + lift(t) + hero.stand }), high = across(way, way.y), land = hero.lift ? wild : field((z) => high(z) - hero.stand);
  const grown = mix(0.8, 1.35, laws.scale), towers = place.tall.map(([make, high, wide], k) => pair((q, l, o, detail) => make(q, l, { ...o, detail }), 100 + k, { height: high * grown, width: wide ? wide * grown : mix(13, 20, r()) }));
  const small = place.small.map(([make, size], k) => pair((q, l, o, detail) => make(q, l, { ...o, detail }), 200 + k, { size, height: size, width: size * 0.5 }));
  const bridges = place.bridges ? [0, 1, 2].map((k) => pair((q, l, o, detail) => structures.bridge(q, l, { ...o, detail }), 300 + k, { length: 50 })) : [], fish = treatment.cast.ground === 'deep' ? creatures.fish(dice(seed * 5 + 3), laws, { length: 0.9, detail: 1 }) : null;
  // The true width and height of everything that stands. One may stand under a tree, so there only the trunk counts.
  const sizes = towers.map((k, i) => extent(k.near, place.tall[i][0].name === 'tree' ? 0.4 : 1));
  const places = layout({ way, laws, seed, kit: { towers: towers.length, wide: sizes.map((q) => q.wide), small: small.length, bridges: bridges.length }, fill: place.fill, heaps: place.heaps, ground: land.height, corridor: hero.aisle, clear: hero.lift ? 0 : 4, high: hero.rise + hero.size * 0.6 });
  // Where the giant will stand the place is open: no roofs in front of it, and no bridges over the way towards it.
  const acts = treatment.acts ?? arc.map(() => ({})), giant = giantOf({ way, hero, arc, acts, seed, bar: 240 / map.bpm });
  if (giant) {
    const spots = giant.spans.flatMap(([a, b]) => { const out = []; for (let t = a; t <= b; t += 1.5) { const g = giant.at(t), h = way.at(t); out.push([g.x, g.z, hero.size * giant.size * 0.42 + 6], [h.x, h.z, 20], [(g.x + h.x) / 2, (g.z + h.z) / 2, 22]); } return out; }), free = (x, z, r) => spots.every(([a, b, R]) => (a - x) ** 2 + (b - z) ** 2 > (R + r) ** 2);
    places.towers = places.towers.filter((o) => free(o.x, o.z, o.radius * 0.8)); places.bridges = places.bridges.filter((b) => [0, 0.25, 0.5, 0.75, 1].every((q) => free(b.x + Math.sin(b.turn) * 50 * b.long * q, b.z + Math.cos(b.turn) * 50 * b.long * q, 4)));
  }
  // What the camera must not run into: the true width and height of every tower, and the bridges, which one may pass beneath.
  const solids = places.towers.map((o) => ({ x: o.x, z: o.z, radius: sizes[o.kit].wide * o.size, low: -1e4, top: o.y + sizes[o.kit].high * (o.tall || o.size) }));
  for (const b of places.bridges) for (let k = 0; k <= 6; k++) solids.push({ x: b.x + Math.sin(b.turn) * 50 * b.long * k / 6, z: b.z + Math.cos(b.turn) * 50 * b.long * k / 6, radius: 7, low: b.y - 17, top: b.y + 9 });
  // One sun for the whole film. It stands ahead of the way and to one side: that gives things an edge of light and long shadows towards us.
  const sunAngle = r.side() * r.in(0.45, 0.95), sunWay = [Math.sin(sunAngle), Math.cos(sunAngle)];
  const air = airOf(treatment, laws), operator = new Operator({ way, shots: treatment.shots, hero, solids, ground: land.height, seed, sight: Math.min(0.8 / air.thick, 45 + 2 * hero.size) });
  const rails = hero.name === 'train' ? railsOf(way, (detail) => track(dice(seed * 7 + 400), laws, { length: RAIL, detail })) : null;
  const lamps = place.lamps ? lampsOf(places, r, treatment.cast.ground === 'city' ? 0.75 : 0.4) : []; return { laws, traits, seed, way, land, towers: places.towers, small: places.small, bridges: places.bridges, fish, place, ground: treatment.cast.ground, kits: { towers, small, bridges }, hero, rails, operator, lamps, arc, air, sunWay, score: new Score(map, arc, way), acts, giant, verse: lines.some((l) => l.w) ? new Verse(map, lines, { traits, seed }) : null, thread: hero.lift > 0 };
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
function lampsOf({ towers }, r, share) { return towers.filter((o) => !o.far && r.yes(share)).map((o) => { const a = r() * 6.283; return { x: o.x + Math.sin(a) * (o.radius + 2), y: o.y + r.in(5, 26), z: o.z + Math.cos(a) * (o.radius + 2), reach: 44, r: 1, g: r.in(0.48, 0.66), b: r.in(0.18, 0.32), strength: r.in(30, 110) }; }); }
