// Where things stand. A place is not filled evenly: there are quarters and gaps, streets and squares, and it grows taller away from the way
// the hero travels, so that the eye always has a near, a middle and a far.
import { clamp, mix, dice, wander } from '../../voyage/maths.js';

const patch = (x, z, seed) => 0.5 + 0.5 * wander(x / 70 + 0.37 * wander(z / 55, seed + 3), seed) * 0.6 + 0.5 * wander(z / 62, seed + 1) * 0.4;

/** way: the route. kit: how many towers, bridges and so on there are to choose from; wide: how far each tower really reaches from its middle. clear: metres on both sides of the way that
    nothing may lie on. high: how far the hero reaches
    above its way. fill, heaps: how much stands and lies about, see places.js. from, to: only beside this stretch of the way, in seconds. Returns lists of { kit, x, y, z, turn, size, far }. */
export function layout({ way, laws, seed, kit, ground, corridor = 24, clear = 0, high = 14, fill = 1, heaps = 1, from = -6, to = Infinity }) {
  const r = dice(seed * 71 + 3), bridges = [], dense = laws.density ?? 0.5, order = laws.order ?? 0.5, towers = [], small = [], step = mix(17, 10, dense), rows = [corridor + 9, corridor + 34, corridor + 72, corridor + 125, corridor + 200], end = Math.min(to, way.map.duration + 8);
  for (let t = from, far = 0, last = null, first = true; t < end; t += 0.5) {
    const h = way.at(Math.max(0, t)), back = Math.min(0, t) * 12, x0 = h.x + Math.sin(h.heading) * back, z0 = h.z + Math.cos(h.heading) * back; if (last) far += Math.hypot(x0 - last[0], z0 - last[1]); last = [x0, z0]; if (far < step && !first) continue; far = 0; first = false;
    const sx = -Math.cos(h.heading), sz = Math.sin(h.heading);
    for (const side of [-1, 1]) rows.forEach((row, k) => {
      const off = side * (row + (r() - 0.5) * mix(26, 6, order) * (1 + k * 0.4)), along = (r() - 0.5) * mix(14, 2, order), x = x0 + sx * off + Math.sin(h.heading) * along, z = z0 + sz * off + Math.cos(h.heading) * along, full = patch(x, z, seed);
      if (r() > clamp(full * mix(0.9, 1.7, dense)) * (k > 2 ? 0.75 : 0.9) * fill) return;
      const which = r.int(0, kit.towers - 1), size = mix(0.55, 1.15, r() ** 1.4) * mix(0.75, 1.5, k / 4) * mix(0.7, 1.35, full), radius = (kit.wide?.[which] ?? 11) * size; if (way.distanceTo(x, z) < corridor * 0.72 + radius) return;
      if (towers.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < ((o.radius + radius) * 0.86) ** 2)) return;
      towers.push({ kit: which, x, z, y: ground(x, z) - 2.5 * size, turn: order > 0.5 ? h.heading + r.int(0, 3) * Math.PI / 2 + (r() - 0.5) * 0.3 * (1 - order) : r() * 6.283, size, tall: size * r.in(0.8, 1.45), radius, lean: (laws.age ?? 0.5) * (r() ** 4) * 0.22 * r.side(), far: k > 1 });
    });
    // Small things keep company: where one has taken hold, others follow. Between the groups the floor stays bare.
    for (let q = 0; q < (kit.small ? Math.round(3 * Math.max(0.67, heaps)) : 0); q++) {
      const off = r.side() * mix(5, corridor + 26, r()), along = (r() - 0.5) * step * 2, cx = x0 + sx * off + Math.sin(h.heading) * along, cz = z0 + sz * off + Math.cos(h.heading) * along, first = r.int(0, kit.small - 1), n = Math.max(1, Math.round(r.int(3, 5 + Math.round(9 * dense + 5 * (laws.growth ?? 0.5))) * Math.min(1.2, heaps)));
      for (let k = 0; k < n; k++) { const a = r() * 6.283, d = 9 * Math.sqrt(r()), x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d; if (clear && way.distanceTo(x, z) < clear) continue; small.push({ kit: r.yes(0.55) ? first : r.int(0, kit.small - 1), x, z, y: ground(x, z) - 0.15, turn: r() * 6.283, size: mix(0.35, k ? 0.95 : 1.7, r()), luck: r() }); }
    }
  }
  // Bridges between neighbours, and now and then one high across the way: to pass under something is to have been somewhere.
  if (kit.bridges) for (let i = 0; i < towers.length; i++) for (let j = i + 1; j < Math.min(towers.length, i + 14); j++) {
    const a = towers[i], b = towers[j]; if (a.far && b.far) continue; const dx = b.x - a.x, dz = b.z - a.z, gap = Math.hypot(dx, dz), long = gap - (a.radius + b.radius) * 0.55; if (long < 16 || long > 95 || !r.yes(0.3)) continue;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, over = way.distanceTo(mx, mz) < corridor, low = Math.min(a.y + 40 * a.tall, b.y + 40 * b.tall), y = over ? Math.max(low, ground(mx, mz) + 46) : mix(a.y + 14, low, r()); if (over && y > Math.min(a.y + 52 * a.tall, b.y + 52 * b.tall)) continue;
    // Whatever hangs below a bridge must stay well above the hero wherever the two cross, not only in the middle.
    if ([0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].some((q) => { const n = way.nearest(a.x + dx * q, a.z + dz * q); return n.distance < corridor * 0.6 && y - 17 < n.y + high; })) continue;
    const k = a.radius * 0.55 / gap; bridges.push({ ends: [a, b], kit: r.int(0, kit.bridges - 1), x: a.x + dx * k, z: a.z + dz * k, y, turn: Math.atan2(dx, dz), size: 1, tall: 1, long: long / 50 });
  }
  return { towers, small, bridges };
}
