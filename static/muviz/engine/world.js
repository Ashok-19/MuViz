// Builds everything a treatment asks for, before the first picture: the way, the land, the pieces, where they stand, and the hero.
// Pure numbers: it can run in a worker while the song is still being read.
import { dice, mix } from '../voyage/maths.js';
import { airOf } from './air.js';
import { Way } from './stage/way.js';
import { layout } from './stage/layout.js';
import { Operator } from './stage/operator.js';
import { heroOf } from './heroes.js';
import { Score } from './score.js';
import * as structures from './grow/structures.js';
import * as creatures from './grow/creatures.js';
import * as ground from './grow/ground.js';
import { track } from './grow/machines.js';

export function buildWorld({ map, treatment, laws, seed }) {
  const r = dice(seed * 19 + 1), pair = (make, k, ...more) => ({ near: make(dice(seed * 7 + k), laws, ...more, 1), far: make(dice(seed * 7 + k), laws, ...more, 0) });
  // The way first: everything else stands beside it. How high the hero goes above the ground changes from part to part.
  const hero = heroOf(treatment.cast.hero, dice(seed * 5 + 9), laws), [slow, fast] = hero.pace, arc = treatment.arc, field = (road) => ground.land(dice(seed * 3 + 2), laws, { size: 4000, path: middle, road });
  const path = new Way(map, seed, { slow, fast, step: hero.step }), middle = across(path, path.x), wild = field(null);
  const lift = (t) => { const b = arc.find((a) => t < a.end) || arc[arc.length - 1]; return ({ alone: 9, leave: 13, travel: 17, return: 15, quiet: 11, gather: 20, blow: 14, peak: 30, after: 26, last: 12 }[b.role] ?? 15) * hero.lift; };
  const way = new Way(map, seed, { slow, fast, step: hero.step, height: (t, x, z) => wild.height(x, z) + lift(t) + hero.stand }), high = across(way, way.y), land = hero.lift ? wild : field((z) => high(z) - hero.stand);
  const heights = [44, 58, 72, 52, 96], towers = heights.map((h, k) => pair((q, l, o, detail) => structures.tower(q, l, { ...o, detail }), 100 + k, { height: h * mix(0.8, 1.35, laws.scale), width: mix(13, 20, r()) }));
  const things = [['rock', 5], ['rubble', 8], ['weed', 7], ['coral', 4], ['rock', 2.5], ['weed', 4], ['lampPost', 6], ['wreck', 9]].filter(([n]) => ground[n]), small = things.map(([name, size], k) => pair((q, l, o, detail) => ground[name](q, l, { ...o, detail }), 200 + k, { size }));
  const bridges = [0, 1, 2].map((k) => pair((q, l, o, detail) => structures.bridge(q, l, { ...o, detail }), 300 + k, { length: 50 })), fish = creatures.fish(dice(seed * 5 + 3), laws, { length: 0.9, detail: 1 });
  const places = layout({ way, laws, seed, kit: { towers: towers.length, small: small.length, bridges: 3 }, ground: land.height, corridor: hero.aisle, clear: hero.lift ? 0 : 4, high: hero.rise + hero.size * 0.6 });
  // What the camera must not run into: the true width and height of every tower, and the bridges, which one may pass beneath.
  const sizes = towers.map((k) => extent(k.near)), solids = places.towers.map((o) => ({ x: o.x, z: o.z, radius: sizes[o.kit].wide * o.size, low: -1e4, top: o.y + sizes[o.kit].high * (o.tall || o.size) }));
  for (const b of places.bridges) for (let k = 0; k <= 6; k++) solids.push({ x: b.x + Math.sin(b.turn) * 50 * b.long * k / 6, z: b.z + Math.cos(b.turn) * 50 * b.long * k / 6, radius: 7, low: b.y - 17, top: b.y + 9 });
  const air = airOf(treatment, laws), operator = new Operator({ way, shots: treatment.shots, hero, solids, ground: land.height, seed, sight: Math.min(0.8 / air.thick, 45 + 2 * hero.size) });
  const rails = hero.name === 'train' ? railsOf(way, (detail) => track(dice(seed * 7 + 400), laws, { length: RAIL, detail })) : null;
  const lamps = lampsOf(places, r); return { laws, seed, way, land, towers: places.towers, small: places.small, bridges: places.bridges, fish: ['deep', 'water'].includes(treatment.cast.ground) ? fish : null, kits: { towers, small, bridges }, hero, rails, operator, lamps, arc, air, score: new Score(map, arc, way), thread: hero.lift > 0 };
}

/** How wide and how high a shape really is. The few parts that stick out furthest don't count. */
function extent({ position }) { const d = []; let high = 0; for (let i = 0; i < position.length; i += 9) { d.push(Math.hypot(position[i], position[i + 2])); high = Math.max(high, position[i + 1]); } d.sort((a, b) => a - b); return { wide: d[Math.floor(d.length * 0.985)], high }; }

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
function lampsOf({ towers }, r) { return towers.filter((o) => !o.far && r.yes(0.4)).map((o) => { const a = r() * 6.283; return { x: o.x + Math.sin(a) * (o.radius + 2), y: o.y + r.in(5, 26), z: o.z + Math.cos(a) * (o.radius + 2), reach: 44, r: 1, g: r.in(0.48, 0.66), b: r.in(0.18, 0.32), strength: r.in(30, 110) }; }); }
