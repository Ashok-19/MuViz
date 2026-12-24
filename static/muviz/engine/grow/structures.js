// Buildings, grown by one set of rules: masses -> floors -> bays -> fittings.
//
// A thing is first *designed* (every choice that shows from far away: masses, setbacks, crown, which windows are lived in)
// and then *built* at the wanted detail. Both details read the same design, so the far one has the same outline and the same lights.
// Everything that touches a wall is placed through the wall's own surface function, so nothing can float beside it.
import { Shape, KIND, PLACE } from './shape.js';
import { dice, clamp, mix, smooth, wander, TAU } from '../../voyage/maths.js';

// ---------------------------------------------------------------- small vector work
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const along = (a, v, k) => [a[0] + v[0] * k, a[1] + v[1] * k, a[2] + v[2] * k];
const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const UP = [0, 1, 0];

/** Chance that depends only on where it is asked, so the near and the far build agree whatever order they work in. */
function chance(...keys) {
  let h = 2166136261;
  for (const k of keys) h = Math.imul(h ^ (k | 0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const LAWS = [
  'order',
  'hardness',
  'growth',
  'age',
  'gravity',
  'density',
  'openness',
  'scale',
  'wetness',
  'warmth',
  'darkness',
  'restlessness',
];
const read = (laws = {}) => Object.fromEntries(LAWS.map((k) => [k, clamp(Number.isFinite(laws[k]) ? laws[k] : 0.5)]));

const stone = (shade, luck) => [KIND.stone, shade, luck];
const metal = (shade, luck) => [KIND.metal, shade, luck];

// ---------------------------------------------------------------- pieces
/** A flat polygon, anticlockwise from outside. Slivers and repeated points are dropped instead of being drawn. */
function poly(s, pts, tone, normals) {
  let nx = 0,
    ny = 0,
    nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(nx, ny, nz);
  if (l < 2e-3) return;
  const n = [nx / l, ny / l, nz / l],
    each = Array.isArray(tone[0]),
    at = pts.map((p, k) => s.point(p, normals ? normals[k] : n, each ? tone[k] : tone));
  for (let k = 2; k < pts.length; k++)
    if (len(cross(sub(pts[k - 1], pts[0]), sub(pts[k], pts[0]))) > 1e-3) s.i.push(at[0], at[k - 1], at[k]);
}

/** A block on a frame: o is the middle of its back-bottom, r right, u up, n out. w, h, d its sizes. skip: faces nobody can see. */
function block(s, o, r, u, n, w, h, d, tone, skip = 'k') {
  const P = (x, y, z) => [
      o[0] + r[0] * x + u[0] * y + n[0] * z,
      o[1] + r[1] * x + u[1] * y + n[1] * z,
      o[2] + r[2] * x + u[2] * y + n[2] * z,
    ],
    a = w / 2;
  const low = [tone[0], tone[1] * 0.5, tone[2]];
  if (!skip.includes('f')) poly(s, [P(-a, 0, d), P(a, 0, d), P(a, h, d), P(-a, h, d)], tone);
  if (!skip.includes('k')) poly(s, [P(a, 0, 0), P(-a, 0, 0), P(-a, h, 0), P(a, h, 0)], tone);
  if (!skip.includes('l')) poly(s, [P(-a, 0, 0), P(-a, 0, d), P(-a, h, d), P(-a, h, 0)], tone);
  if (!skip.includes('r')) poly(s, [P(a, 0, d), P(a, 0, 0), P(a, h, 0), P(a, h, d)], tone);
  if (!skip.includes('t')) poly(s, [P(-a, h, d), P(a, h, d), P(a, h, 0), P(-a, h, 0)], tone);
  if (!skip.includes('b')) poly(s, [P(-a, 0, 0), P(a, 0, 0), P(a, 0, d), P(-a, 0, d)], low);
}

/** A square bar from a to b, split so that no face becomes a needle. Used for rails, struts, frames. */
function bar(s, a, b, w, tone, h = w) {
  const L = len(sub(b, a));
  if (L < 0.02) return;
  const dir = norm(sub(b, a)),
    r = norm(cross(Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : UP, dir)),
    u = cross(dir, r),
    parts = Math.max(1, Math.ceil(L / (Math.max(w, h) * 24)));
  const corner = (p, x, y) => along(along(p, r, (x * w) / 2), u, (y * h) / 2),
    Q = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
  for (let k = 0; k < parts; k++) {
    const p = lerp(a, b, k / parts),
      q = lerp(a, b, (k + 1) / parts);
    for (let f = 0; f < 4; f++) {
      const [x0, y0] = Q[f],
        [x1, y1] = Q[(f + 1) % 4];
      poly(s, [corner(p, x0, y0), corner(p, x1, y1), corner(q, x1, y1), corner(q, x0, y0)], tone);
    }
  }
}

/** A hanging line: sag in metres at the middle. */
function cable(s, a, b, sag, radius, tone, sides = 4) {
  const n = clamp(Math.ceil(len(sub(b, a)) / 2.6), 4, 14),
    pts = [];
  // a line between two points above ground rests on the ground; it does not pass under it
  const floor = a[1] >= 0 && b[1] >= 0 ? radius : -Infinity;
  for (let k = 0; k <= n; k++) {
    const t = k / n,
      p = along(lerp(a, b, t), [0, -1, 0], 4 * sag * t * (1 - t));
    p[1] = Math.max(p[1], floor);
    pts.push(p);
  }
  s.tube(pts, radius, sides, tone);
}

/** A drum with a lid, optionally a pointed or domed roof. Stands on y. */
function drum(s, c, radius, h, sides, tone, roof = 0.35, smoothSides = true) {
  s.within(PLACE.at(...c), () =>
    s.lathe(
      [
        [radius, 0],
        [radius, h],
        [radius * 1.07, h],
        [radius * 1.07, h + 0.12],
        [radius * 0.55, h + radius * roof * 0.75],
        [0, h + radius * roof],
      ],
      sides,
      tone,
      { smooth: smoothSides },
    ),
  );
}

/** A ragged flat ribbon hanging down: roots and weed in the cracks. */
function strand(s, top, out, length, width, luck, seed) {
  const side = norm(cross(UP, out)),
    n = clamp(Math.ceil(length / 0.8), 2, 9);
  let prev = [along(top, side, -width / 2), along(top, side, width / 2)];
  for (let k = 1; k <= n; k++) {
    const t = k / n,
      c = along(along(top, [0, -1, 0], length * t), out, 0.25 * Math.sin(t * 2.6) + 0.18 * wander(t * 3, seed)),
      m = along(c, side, 0.4 * wander(t * 2.2, seed + 9));
    const w = width * (1 - t * 0.8) * (0.7 + 0.5 * chance(seed, k)),
      next = [along(m, side, -w / 2), along(m, side, w / 2)],
      tone = [KIND.growth, mix(0.55, 1, t), luck];
    poly(s, [next[0], next[1], prev[1], prev[0]], tone);
    prev = next;
  }
}

// ---------------------------------------------------------------- masses
/** The outline of a floor plan, going round so that "right along the wall" and "outward" make a right hand. */
function outline(a, b, radius, steps) {
  const R = Math.min(radius, a * 0.98, b * 0.98),
    pts = [];
  const corners = [
    [a - R, b - R, 0],
    [a - R, -b + R, 1],
    [-a + R, -b + R, 2],
    [-a + R, b - R, 3],
  ];
  for (const [cx, cz, q] of corners)
    for (let k = 0; k <= steps; k++) {
      const t = ((q + k / steps) * Math.PI) / 2;
      pts.push([cx + Math.sin(t) * R, cz + Math.cos(t) * R]);
    }
  return pts.filter((p, i) => Math.hypot(p[0] - pts[(i + 1) % pts.length][0], p[1] - pts[(i + 1) % pts.length][1]) > 0.25);
}

/**
 * One volume of a building. Its wall is a function of (edge, place along the edge, height, outward),
 * and taper, lean, twist and swelling are all inside that function, so every fitting follows them.
 */
function volume({
  x,
  z,
  y0,
  y1,
  a,
  b,
  radius,
  steps,
  taper = 0,
  lean = [0, 0],
  twist = 0,
  swell = 0,
  flutes = 0,
  lobes = 5,
  phase = 0,
  soft = false,
  turn = 0,
}) {
  const plan = outline(a, b, radius, steps),
    N = plan.length,
    H = Math.max(0.1, y1 - y0);
  const edgeN = plan.map((p, i) => {
    const q = plan[(i + 1) % N];
    return norm([p[1] - q[1], 0, q[0] - p[0]]);
  });
  const vertN = plan.map((p, i) => norm(add(edgeN[i], edgeN[(i + N - 1) % N])));
  const place = (px, pz, y) => {
    const t = (y - y0) / H,
      angle = Math.atan2(px, pz),
      belly = Math.sin(Math.PI * clamp(t)) * swell;
    const s =
      1 -
      taper * t +
      belly +
      flutes *
        (0.6 * Math.sin(angle * lobes + phase + y * 0.11) + 0.4 * wander(y * 0.23 + angle * 1.7, 31 + lobes) * Math.cos(angle * 2 + phase));
    const w = turn + twist * t,
      c = Math.cos(w),
      sn = Math.sin(w),
      qx = px * s,
      qz = pz * s;
    return [x + lean[0] * t * H + qx * c + qz * sn, y, z + lean[1] * t * H - qx * sn + qz * c];
  };
  const v = {
    x,
    z,
    y0,
    y1,
    H,
    a,
    b,
    N,
    plan,
    soft,
    place,
    turn,
    edgeLength: (e) => Math.hypot(plan[(e + 1) % N][0] - plan[e][0], plan[(e + 1) % N][1] - plan[e][1]),
    normal(e, t, y) {
      const n = soft ? norm(lerp(vertN[e], vertN[(e + 1) % N], t)) : edgeN[e],
        w = turn + (twist * (y - y0)) / H,
        c = Math.cos(w),
        sn = Math.sin(w);
      return [n[0] * c + n[2] * sn, 0, -n[0] * sn + n[2] * c];
    },
    at(e, t, y, out = 0) {
      const p = plan[e],
        q = plan[(e + 1) % N],
        base = place(mix(p[0], q[0], t), mix(p[1], q[1], t), y);
      return out ? along(base, v.normal(e, t, y), out) : base;
    },
    /** A corner, pushed out along the mitre so that bands meet without a gap. */
    corner(i, y, out) {
      const n = vertN[i],
        cosine = Math.max(0.5, n[0] * edgeN[i][0] + n[2] * edgeN[i][2]),
        p = place(plan[i][0], plan[i][1], y),
        k = out / cosine,
        w = turn + (twist * (y - y0)) / H,
        c = Math.cos(w),
        sn = Math.sin(w);
      return [p[0] + (n[0] * c + n[2] * sn) * k, y, p[2] + (-n[0] * sn + n[2] * c) * k];
    },
    centre(y) {
      return [x + lean[0] * (y - y0), y, z + lean[1] * (y - y0)];
    },
    /** The edge that looks most towards an angle (0 is +z). */
    facing(angle) {
      let best = 0,
        score = -Infinity;
      for (let e = 0; e < N; e++) {
        const n = v.normal(e, 0.5, y0),
          s = (n[0] * Math.sin(angle) + n[2] * Math.cos(angle)) * (0.3 + v.edgeLength(e));
        if (s > score) {
          score = s;
          best = e;
        }
      }
      return best;
    },
  };
  return v;
}

/** A moulding all the way round: top, lip and an underside in shadow. gaps: how likely a stretch has fallen. */
function band(s, v, y, out, h, luck, seed, gaps = 0, run = 4.5) {
  for (let e = 0; e < v.N; e++) {
    if (chance(seed, e, Math.round(y * 7)) < gaps) continue;
    const parts = Math.max(1, Math.ceil(v.edgeLength(e) / run));
    for (let k = 0; k < parts; k++) {
      const P = (end, yy, o) =>
        end === 0 && k === 0
          ? v.corner(e, yy, o)
          : end === 1 && k === parts - 1
            ? v.corner((e + 1) % v.N, yy, o)
            : v.at(e, (k + end) / parts, yy, o);
      const lip = chance(seed, e, k) < gaps * 0.8 ? out * 0.45 : out,
        deep = stone(0.35, luck),
        top = stone(1.1, luck),
        face = stone(1.3, luck);
      poly(s, [P(0, y - h * 0.45, 0), P(1, y - h * 0.45, 0), P(1, y, lip), P(0, y, lip)], deep);
      poly(s, [P(0, y, lip), P(1, y, lip), P(1, y + h * 0.45, lip), P(0, y + h * 0.45, lip)], face);
      poly(s, [P(0, y + h * 0.45, lip), P(1, y + h * 0.45, lip), P(1, y + h * 0.75, 0), P(0, y + h * 0.75, 0)], top);
    }
  }
}

/** A flat cap inside a volume at height y (a roof, or a floor seen through a break). ragged pulls in points near a wound. */
function cap(s, v, y, tone, inset = 0, wounded = null, up = true, step = 2.4) {
  const ring = [];
  for (let e = 0; e < v.N; e++) {
    const parts = Math.max(1, Math.ceil(v.edgeLength(e) / step));
    for (let k = 0; k < parts; k++) {
      let p = v.at(e, k / parts, y, -inset);
      if (wounded && wounded(p)) p = lerp(p, v.centre(y), 0.15 + 0.3 * chance(e, k, Math.round(y)));
      ring.push(p);
    }
  }
  const mid = v.centre(y);
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k],
      b = ring[(k + 1) % ring.length];
    poly(s, up ? [mid, a, b] : [mid, b, a], tone);
  }
}

// ---------------------------------------------------------------- walls
/**
 * One bay of one floor: wall around an opening, the depth of the wall, the pane at the back of it and what frames it.
 * C = the four corners (low left, low right, high right, high left); o = the opening in fractions of the bay.
 */
function opening(s, C, n, o, wallTone, paneTone, trim) {
  const at = (x, y) => lerp(lerp(C[0], C[1], x), lerp(C[3], C[2], x), y);
  const k = o.arch > 0.02 || o.oval > 0.02 ? 4 : 1,
    xs = [],
    top = [],
    bot = [];
  for (let i = 0; i <= k; i++) {
    const q = (i / k) * 2 - 1,
      round = 1 - Math.sqrt(Math.max(0, 1 - q * q * 0.96)),
      point = Math.pow(Math.abs(q), 1.25);
    xs.push(mix(o.x0, o.x1, i / k));
    top.push(o.y1 - o.arch * mix(round, point, o.sharp));
    bot.push(o.y0 + o.oval * round);
  }
  const back = (x, y) => along(at(x, y), n, -o.depth),
    worn = stone(1.3, wallTone[2]),
    dim = stone(0.32, wallTone[2]);
  if (o.x0 > 0.005) poly(s, [at(0, 0), at(o.x0, 0), at(o.x0, 1), at(0, 1)], wallTone);
  if (o.x1 < 0.995) poly(s, [at(o.x1, 0), at(1, 0), at(1, 1), at(o.x1, 1)], wallTone);
  for (let i = 0; i < k; i++) {
    const a = xs[i],
      b = xs[i + 1];
    poly(s, [at(a, 0), at(b, 0), at(b, bot[i + 1]), at(a, bot[i])], wallTone);
    poly(s, [at(a, top[i]), at(b, top[i + 1]), at(b, 1), at(a, 1)], wallTone);
    poly(s, [at(a, bot[i]), at(b, bot[i + 1]), back(b, bot[i + 1]), back(a, bot[i])], worn);
    poly(s, [back(a, top[i]), back(b, top[i + 1]), at(b, top[i + 1]), at(a, top[i])], dim);
    poly(s, [back(a, bot[i]), back(b, bot[i + 1]), back(b, top[i + 1]), back(a, top[i])], paneTone);
  }
  poly(s, [at(o.x0, bot[0]), back(o.x0, bot[0]), back(o.x0, top[0]), at(o.x0, top[0])], dim);
  poly(s, [back(o.x1, bot[k]), at(o.x1, bot[k]), at(o.x1, top[k]), back(o.x1, top[k])], dim);
  if (trim.mullion) {
    const f = (x, y) => along(at(x, y), n, 0.06 - o.depth),
      m = (o.x0 + o.x1) / 2,
      t = 0.07 / Math.max(1, trim.wide),
      tone = metal(0.8, wallTone[2]);
    poly(s, [f(m - t / 2, o.y0 + o.oval), f(m + t / 2, o.y0 + o.oval), f(m + t / 2, o.y1 - 0.02), f(m - t / 2, o.y1 - 0.02)], tone);
    const h = mix(o.y0, o.y1, 0.66);
    poly(s, [f(o.x0, h), f(o.x1, h), f(o.x1, h + 0.022), f(o.x0, h + 0.022)], tone);
  }
  const sill = sub(at(o.x1, o.y0), at(o.x0, o.y0)),
    wide = len(sill),
    right = norm(sill);
  if (trim.sill && o.oval < 0.1)
    block(s, at((o.x0 + o.x1) / 2, o.y0 - 0.05), right, UP, n, wide + 0.3, 0.16, 0.22, stone(1.2, wallTone[2]));
  if (trim.hood) block(s, at((o.x0 + o.x1) / 2, o.y1 + 0.015), right, UP, n, wide + 0.4, 0.2, 0.3, stone(1.15, wallTone[2]));
}

// ---------------------------------------------------------------- design
/** How a volume's face is divided: which floors are what, and how each edge is cut into bays. */
function facade(v, D, key, { floor = D.floor, blank = 0, lived = D.lived, tall = 0, kind = 'normal' } = {}) {
  const L = D.laws,
    floors = Math.max(1, Math.round(v.H / floor)),
    hs = v.H / floors;
  const rows = [];
  let y = v.y0;
  while (rows.length < floors) {
    const i = rows.length,
      c = chance(D.seed, key, i, 1);
    let type = 'windows';
    if (kind === 'normal' && i > 1 && i < floors - 1 && c < mix(0.14, 0.06, L.order)) type = 'band';
    if (kind === 'normal' && i === floors - 1 && floors > 3 && chance(D.seed, key, 12) < 0.6) type = 'arcade';
    const double = type === 'windows' && i + 2 <= floors && chance(D.seed, key, i, 2) < tall ? 2 : 1;
    rows.push({ y0: y, y1: y + hs * double, type, i });
    for (let k = 1; k < double; k++) rows.push(null);
    y += hs * double;
  }
  const edges = [];
  for (let e = 0; e < v.N; e++) {
    const L0 = v.edgeLength(e),
      want = D.bay * mix(1, 1.25, chance(D.seed, key, e, 3) - 0.5),
      count = L0 < 1.3 ? 0 : Math.max(1, Math.round(L0 / want));
    // Some whole faces are left nearly blank, so the eye can rest between the busy ones.
    const quiet = !v.soft && chance(D.seed, key, e, 4) < blank,
      group = 2 + Math.floor(chance(D.seed, key, e, 5) * 3),
      shift = Math.floor(chance(D.seed, key, e, 6) * group);
    const bays = [];
    for (let k = 0; k < count; k++) {
      const gapped = L.order > 0.35 ? (k + shift) % (group + 1) === group && count > 2 : chance(D.seed, key, e, k, 7) < 0.25;
      bays.push({ solid: quiet ? k !== shift % count : gapped });
    }
    // Faces differ in temper: slits, small holes, or a whole face sunk back between its corners.
    const mood = chance(D.seed, key, e, 13),
      style =
        count === 0 || v.soft
          ? mood < 0.14
            ? 'slot'
            : mood < 0.26
              ? 'small'
              : 'plain'
          : mood < 0.2
            ? 'slot'
            : mood < 0.34
              ? 'small'
              : 'plain';
    const sunk = kind === 'normal' && !v.soft && L0 > 4 && chance(D.seed, key, e, 14) < 0.5 ? 0.55 + chance(D.seed, key, e, 15) * 0.6 : 0;
    edges.push({ count, bays, quiet, group, shift, style, sunk });
  }
  const windows = [];
  for (const row of rows) {
    if (!row || row.type !== 'windows') continue;
    for (let e = 0; e < v.N; e++)
      for (let k = 0; k < edges[e].count; k++) {
        if (edges[e].bays[k].solid || chance(D.seed, key, e, k, row.i, 8) < (1 - L.order) * 0.16) continue;
        // whole floors are dark or busy, and on a busy floor neighbours are awake together
        const floorLived = chance(D.seed, key, row.i, 9),
          run = chance(D.seed, key, row.i, e, Math.floor(k / 3), 16);
        const p = lived * (floorLived < 0.38 ? 0.12 : floorLived > 0.64 ? (run < 0.6 ? 3.4 : 1.2) : run < 0.25 ? 2.2 : 0.5);
        windows.push({ e, k, row, lit: chance(D.seed, key, e, k, row.i, 10) < p, luck: chance(D.seed, key, e, k, row.i, 11) });
      }
  }
  return { rows: rows.filter(Boolean), edges, windows, byKey: new Map(windows.map((w) => [`${w.e}.${w.k}.${w.row.i}`, w])) };
}

/** The shape of one opening, from the laws, with a little difference from its neighbour when order is weak. */
function cut(D, w, key, wide, high, style) {
  const L = D.laws,
    j = (n) => chance(D.seed, key, w.e, w.k, w.row.i, n) - 0.5,
    loose = 1 - L.order;
  const organic = smooth(0.35, 0.85, L.growth),
    soft = 1 - L.hardness;
  let ww = clamp(style.wide + j(21) * loose * 0.3, 0.25, 0.86),
    y0 = style.low + j(22) * loose * 0.16,
    y1 = style.high + j(23) * loose * 0.1;
  if (organic > 0.3) {
    ww *= 1 + j(24) * organic;
    y0 += j(25) * organic * 0.2;
  }
  const cx = 0.5 + j(26) * loose * 0.2,
    arch = clamp((style.arch * (ww * wide)) / high, 0, (y1 - y0) * 0.45),
    oval = organic * (0.4 + soft * 0.6) * (y1 - y0) * 0.35;
  return {
    x0: clamp(cx - ww / 2, 0.06, 0.8),
    x1: clamp(cx + ww / 2, 0.2, 0.94),
    y0: clamp(y0, 0.08, 0.5),
    y1: clamp(y1, 0.62, 0.94),
    arch,
    oval,
    sharp: style.sharp,
    depth: style.depth,
  };
}

/** Builds a volume's walls from its facade. wounded(point) says where the wall has fallen away. */
function walls(s, v, f, D, key, style, wounded) {
  const tone = (luck) => stone(0.92, luck),
    base = chance(D.seed, key, 40);
  let broke = false;
  for (const row of f.rows) {
    const high = row.y1 - row.y0;
    for (let e = 0; e < v.N; e++) {
      const edge = f.edges[e],
        count = Math.max(1, edge.count),
        wide = v.edgeLength(e) / count,
        normals = v.soft,
        sunk = row.type === 'arcade' ? Math.max(1, edge.sunk) : edge.sunk;
      if (sunk && !(wounded && wounded(v.at(e, 0.5, row.y0 + high / 2)))) {
        const dark = stone(0.45, base),
          q = (t, y, d) => v.at(e, t, y, -d);
        poly(s, [q(0, row.y0, 0), q(0, row.y0, sunk), q(0, row.y1, sunk), q(0, row.y1, 0)], dark);
        poly(s, [q(1, row.y0, sunk), q(1, row.y0, 0), q(1, row.y1, 0), q(1, row.y1, sunk)], dark);
        if (row === f.rows[0] || row.type === 'arcade')
          poly(s, [q(0, row.y0, 0), q(1, row.y0, 0), q(1, row.y0, sunk), q(0, row.y0, sunk)], stone(1.1, base));
        if (row === f.rows[f.rows.length - 1])
          poly(s, [q(0, row.y1, sunk), q(1, row.y1, sunk), q(1, row.y1, 0), q(0, row.y1, 0)], stone(0.3, base));
      }
      if (row.type === 'arcade' && v.edgeLength(e) > 1.6) arcade(s, v, e, row, count, chance(D.seed, key, e, 43), D);
      for (let k = 0; k < count; k++) {
        const t0 = k / count,
          t1 = (k + 1) / count,
          C = [v.at(e, t0, row.y0, -sunk), v.at(e, t1, row.y0, -sunk), v.at(e, t1, row.y1, -sunk), v.at(e, t0, row.y1, -sunk)];
        const mid = lerp(C[0], C[2], 0.5),
          n = v.normal(e, (t0 + t1) / 2, row.y0),
          luck = (base + 0.12 * chance(D.seed, key, e, row.i)) % 1;
        const smoothN = normals
          ? [v.normal(e, t0, row.y0), v.normal(e, t1, row.y0), v.normal(e, t1, row.y1), v.normal(e, t0, row.y1)]
          : null;
        if (wounded && wounded(mid)) {
          broke = true;
          // A torn edge: what is left of the bay clings to the side that still stands.
          const keep = chance(D.seed, key, e, k, row.i, 50),
            c = Math.floor(keep * 4),
            a = C[c],
            p = C[(c + 1) % 4],
            q = C[(c + 3) % 4];
          if ((keep * 7) % 1 < 0.65)
            poly(
              s,
              c % 2 ? [a, p, lerp(a, mid, 0.3 + keep * 0.6), q] : [a, lerp(a, p, 0.5 + keep / 2), lerp(a, mid, 0.5), q],
              stone(1.25, luck),
            );
          continue;
        }
        const w = f.byKey.get(`${e}.${k}.${row.i}`);
        if (w) {
          const own =
            edge.style === 'slot'
              ? { ...style, wide: 0.3, low: 0.06, high: 0.94, arch: style.arch * 0.5 }
              : edge.style === 'small'
                ? { ...style, wide: 0.3, low: 0.36, high: 0.7 }
                : style;
          const o = cut(D, w, key, wide, high, own),
            pane = [w.lit ? KIND.lit : KIND.glass, 1, w.luck];
          opening(s, C, n, o, tone(luck), pane, {
            wide: wide * (o.x1 - o.x0),
            mullion: wide * (o.x1 - o.x0) > 0.9 && D.laws.growth < 0.6,
            sill: style.sill && edge.style !== 'slot',
            hood: style.hood && edge.style === 'plain' && chance(D.seed, key, row.i, 41) < 0.6 && !v.soft,
          });
        } else {
          poly(s, C, tone(luck), smoothN);
          if (row.type === 'band' && wide > 1.6 && chance(D.seed, key, e, k, row.i, 42) < 0.55) louvre(s, C, n, high, wide, luck);
        }
      }
    }
  }
  return broke;
}

/** Columns and little arches in front of a sunk floor: a place a person could stand. */
function arcade(s, v, e, row, count, luck, D) {
  const high = row.y1 - row.y0;
  for (let k = 0; k <= count; k++) {
    if (chance(D.seed, e, k, 44) < D.laws.age * 0.25) continue;
    const t = k / count,
      n = v.normal(e, t, row.y0),
      right = norm(cross(UP, n)),
      o = v.at(e, t, row.y0, -0.34);
    block(s, o, right, UP, n, 0.34, high * 0.72, 0.3, stone(1.1, luck), 'tb');
    block(s, add(o, [0, high * 0.72, 0]), right, UP, n, 0.62, 0.22, 0.4, stone(1.25, luck), 'k');
    for (const side of [-1, 1])
      if ((side > 0 && k < count) || (side < 0 && k > 0)) {
        const a = v.at(e, t, row.y0 + high * 0.76, -0.02),
          b = v.at(e, t + (side * 0.5) / count, row.y1 - 0.06, -0.02),
          c = v.at(e, t, row.y1 - 0.02, -0.02);
        poly(s, side > 0 ? [a, b, c] : [a, c, b], stone(0.95, luck));
      }
  }
}

/** A bay window thrust out from the wall over several floors, on a stepped corbel, under its own little roof. */
function oriel(s, v, D, e, t, y, floors, seed, far = false) {
  const n = v.normal(e, t, y),
    right = norm(cross(UP, n)),
    w = Math.min(v.edgeLength(e) * 0.8, 2.4 + chance(seed, 1) * 2),
    d = 0.9 + chance(seed, 2) * 0.8,
    H = floors * D.floor,
    luck = chance(seed, 3),
    o = v.at(e, t, y, -0.15);
  const P = (x, yy, z) => along(along(add(o, [0, yy, 0]), right, x), n, z),
    cols = w > 3 ? 3 : 2;
  if (far) {
    for (let j = 0; j < floors; j++)
      for (let k = 0; k < cols; k++) {
        if (chance(seed, j, k, 4) >= D.lived * 1.6) continue;
        const x = -w / 2 + (w * (k + 0.5)) / cols,
          q = (w / cols) * 0.36;
        poly(
          s,
          [
            P(x - q, (j + 0.24) * D.floor, d + 0.05),
            P(x + q, (j + 0.24) * D.floor, d + 0.05),
            P(x + q, (j + 0.86) * D.floor, d + 0.05),
            P(x - q, (j + 0.86) * D.floor, d + 0.05),
          ],
          [KIND.lit, 1, chance(seed, j, k, 5)],
        );
      }
    return;
  }
  for (let j = 0; j < floors; j++) {
    for (let k = 0; k < cols; k++) {
      const x0 = -w / 2 + (w * k) / cols,
        x1 = -w / 2 + (w * (k + 1)) / cols,
        C = [P(x0, j * D.floor, d), P(x1, j * D.floor, d), P(x1, (j + 1) * D.floor, d), P(x0, (j + 1) * D.floor, d)];
      opening(
        s,
        C,
        n,
        { x0: 0.14, x1: 0.86, y0: 0.24, y1: 0.86, arch: 0, oval: 0, sharp: 1, depth: 0.22 },
        stone(1, luck),
        [chance(seed, j, k, 4) < D.lived * 1.6 ? KIND.lit : KIND.glass, 1, chance(seed, j, k, 5)],
        { wide: (w / cols) * 0.72, mullion: true, sill: false, hood: false },
      );
    }
    block(s, add(o, [0, j * D.floor - 0.1, 0]), right, UP, n, w + 0.25, 0.2, d + 0.14, stone(1.25, luck), 'k');
  }
  for (const x of [-w / 2, w / 2]) {
    const q = [P(x, 0, 0), P(x, 0, d), P(x, H, d), P(x, H, 0)];
    poly(s, x < 0 ? q : q.reverse(), stone(0.85, luck));
  }
  // corbelled underside and a lean-to roof
  for (let k = 0; k < 3; k++)
    block(
      s,
      add(o, [0, -0.45 * (k + 1), 0]),
      right,
      UP,
      n,
      w * (0.8 - k * 0.24),
      0.45,
      d * (0.8 - k * 0.24),
      stone(0.8 - k * 0.12, luck),
      'kt',
    );
  poly(
    s,
    [P(-w / 2 - 0.2, H, d + 0.25), P(w / 2 + 0.2, H, d + 0.25), P(w / 2 + 0.2, H + 1.1, 0.1), P(-w / 2 - 0.2, H + 1.1, 0.1)],
    metal(1.15, chance(seed, 6)),
  );
  for (const x of [-w / 2, w / 2]) {
    const q = [P(x, H, 0), P(x, H, d), P(x, H + 1.1, 0.1)];
    poly(s, x < 0 ? q : q.reverse(), metal(0.8, luck));
  }
}

/** Stone teeth under a great ledge: a row of small shadows that gives the middle size of detail. */
function corbels(s, v, y, out, seed, age) {
  for (let e = 0; e < v.N; e++) {
    const n = Math.floor(v.edgeLength(e) / 1.25);
    for (let k = 0; k < n; k++) {
      if (chance(seed, e, k, 45) < age * 0.3) continue;
      const t = (k + 0.5) / n,
        nn = v.normal(e, t, y),
        o = v.at(e, t, y - 0.65, -0.04);
      block(s, o, norm(cross(UP, nn)), UP, nn, 0.34, 0.66, out, stone(0.8, chance(seed, e, k, 46)), 'kt');
    }
  }
}

/** Slats over a dark hole: where the machines of a building breathe. */
function louvre(s, C, n, high, wide, luck) {
  const right = norm(sub(C[1], C[0])),
    mid = lerp(C[0], C[1], 0.5),
    w = wide * 0.66,
    h = high * 0.55,
    o = add(mid, [0, high * 0.2, 0]);
  block(s, o, right, UP, n, w, h, 0.05, metal(0.25, luck), 'kb');
  for (let k = 0; k < 4; k++)
    block(s, add(o, [0, h * (0.12 + k * 0.23), 0]), right, UP, n, w + 0.08, h * 0.09, 0.2, metal(0.95, luck), 'kl');
}

/** The inside of a broken volume: floors, columns and a dark core. */
function skeleton(s, v, f, D, key, wounded) {
  const touched = (y) => {
    for (let e = 0; e < v.N; e++) if (wounded(v.at(e, 0.5, y + 1.5))) return true;
    return false;
  };
  for (const row of f.rows) {
    if (!touched(row.y0) && !touched(row.y0 - 3)) continue;
    cap(s, v, row.y0, stone(0.7, chance(D.seed, key, row.i, 60)), 0.15, wounded);
    cap(s, v, row.y0 - 0.3, stone(0.25, chance(D.seed, key, row.i, 61)), 0.25, wounded, false);
    for (let e = 0; e < v.N; e++) {
      const p = v.at(e, 0, row.y0, -0.45),
        q = v.at(e, 0, row.y1 - 0.3, -0.45);
      if (v.soft && e % 2) continue;
      bar(s, p, q, 0.38, stone(0.6, chance(D.seed, key, e, 62)));
      // Bent iron reaching out into the hole.
      if (wounded(v.at(e, 0, row.y0)) && chance(D.seed, key, e, row.i, 63) < 0.7) {
        const a = v.at(e, 0.4, row.y0, -0.3),
          n = v.normal(e, 0.4, row.y0),
          b = along(along(a, n, 0.9), [0, -1, 0], 0.15),
          c = along(along(b, n, 0.5), [0, -1, 0], 0.4 + chance(e, row.i) * 0.9);
        s.tube([a, b, c], [0.055, 0.045, 0.02], 3, metal(0.8, chance(e, row.i, 4)));
      }
    }
  }
  const core = Math.min(v.a, v.b) * 0.5,
    c = v.centre(v.y0);
  block(s, [c[0], v.y0, c[2] - core], [1, 0, 0], UP, [0, 0, 1], core * 2, v.H * 0.97, core * 2, stone(0.22, chance(D.seed, key, 64)), 'b');
}

// ---------------------------------------------------------------- fittings
/** Posts and two rails along a run of points at deck height. */
function railing(s, pts, seed, age, tone) {
  for (let k = 0; k + 1 < pts.length; k++) {
    if (chance(seed, k, 70) < age * age * 0.45) continue;
    const a = pts[k],
      b = pts[k + 1],
      bent = chance(seed, k, 71) < age * 0.2 ? 0.45 : 0,
      up = (p, h) => add(p, [0, h, 0]);
    bar(s, a, up(a, 1.1 - bent), 0.09, tone);
    bar(s, up(a, 1.1 - bent), up(b, 1.1), 0.1, tone);
    bar(s, up(a, 0.6 - bent / 2), up(b, 0.6), 0.06, tone);
  }
  const last = pts[pts.length - 1];
  bar(s, last, add(last, [0, 1.1, 0]), 0.09, tone);
}

/** A walk hung round part of a volume: planks, brackets underneath, a rail at the rim, and somebody's lamp. */
function gallery(s, v, D, y, first, count, out, seed) {
  const L = D.laws,
    rim = [],
    tone = stone(0.95, chance(seed, 1));
  for (let n = 0; n < count; n++) {
    const e = (first + n) % v.N,
      L0 = v.edgeLength(e),
      parts = Math.max(1, Math.round(L0 / 1.5));
    for (let k = 0; k < parts; k++) {
      const P = (end, o, yy) =>
        end === 0 && k === 0 && n === 0
          ? v.at(e, 0, yy, o)
          : end === 0 && k === 0
            ? v.corner(e, yy, o)
            : end === 1 && k === parts - 1 && n < count - 1
              ? v.corner((e + 1) % v.N, yy, o)
              : v.at(e, (k + end) / parts, yy, o);
      if (chance(seed, n, k, 2) < L.age * 0.14) continue;
      poly(s, [P(0, out, y), P(1, out, y), P(1, 0, y), P(0, 0, y)], tone);
      poly(s, [P(0, 0, y - 0.22), P(1, 0, y - 0.22), P(1, out, y - 0.22), P(0, out, y - 0.22)], stone(0.3, tone[2]));
      poly(s, [P(0, out, y - 0.22), P(1, out, y - 0.22), P(1, out, y), P(0, out, y)], stone(1.3, tone[2]));
      if (k % 2 === 0) bar(s, P(0, out * 0.92, y - 0.2), P(0, 0, y - 0.2 - out * 1.1), 0.16, metal(0.6, chance(seed, n, k, 3)));
      if (k === 0) rim.push(P(0, out - 0.08, y));
      rim.push(P(1, out - 0.08, y));
    }
  }
  if (rim.length > 1) railing(s, rim, seed, L.age, metal(1.05, chance(seed, 4)));
}

/** An iron stair climbing one face in flights, with a landing at each turn. */
function stair(s, v, D, e, from, to, seed) {
  const L = D.laws,
    L0 = v.edgeLength(e),
    run = Math.min(L0 * 0.8, 4.6),
    t0 = ((L0 - run) / 2 / L0) * (0.3 + chance(seed, 1) * 1.4),
    t1 = t0 + run / L0,
    tone = metal(0.85, chance(seed, 2)),
    out = 1.25;
  let y = from,
    flip = false,
    i = 0;
  while (y + 2.4 < to && i < 14) {
    const rise = Math.min(D.floor, to - y),
      a = flip ? t1 : t0,
      b = flip ? t0 : t1,
      P = (t, h, o) => v.at(e, clamp(t), h, o);
    // landing at the top of the flight
    block(s, P(b, y + rise - 0.12, 0), norm(sub(v.at(e, 1, y), v.at(e, 0, y))), UP, v.normal(e, clamp(b), y), 1.3, 0.12, out + 0.1, tone);
    railing(s, [P(b - 0.6 / L0, y + rise, out), P(b + 0.6 / L0, y + rise, out)], seed + i, L.age * 0.6, tone);
    if (chance(seed, i, 3) >= L.age * 0.22) {
      const steps = Math.round(rise / 0.27);
      for (let k = 0; k < steps; k++) {
        const q = (k + 0.5) / steps,
          c = P(mix(a, b, q), y + (rise * (k + 1)) / steps, 0.2);
        block(
          s,
          c,
          norm(sub(v.at(e, 1, y), v.at(e, 0, y))),
          UP,
          v.normal(e, 0.5, y),
          (run / steps) * (flip ? 0.95 : 0.95),
          0.05,
          out - 0.25,
          tone,
          'klrb',
        );
      }
      for (const o of [0.2, out - 0.05]) bar(s, P(a, y, o), P(b, y + rise, o), 0.07, tone, 0.2);
      bar(s, P(a, y + 1.05, out - 0.05), P(b, y + rise + 1.05, out - 0.05), 0.06, tone);
      for (const q of [0, 0.5])
        bar(s, P(mix(a, b, q), y + rise * q, out - 0.05), P(mix(a, b, q), y + rise * q + 1.05, out - 0.05), 0.05, tone);
    }
    bar(s, P(b, y + rise - 0.1, out - 0.1), P(b, y + rise - 1.4, 0), 0.1, tone);
    y += rise;
    flip = !flip;
    i++;
  }
}

/** Pipes running up a face in a bunch, with collars, elbows and one that has burst. */
function risers(s, v, D, e, seed, from, to) {
  const L = D.laws,
    count = 2 + Math.floor(chance(seed, 1) * 4),
    start = 0.08 + chance(seed, 2) * 0.6,
    gap = 0.55 / Math.max(2, v.edgeLength(e));
  for (let p = 0; p < count; p++) {
    const t = clamp(start + p * gap, 0.04, 0.96),
      r = 0.09 + chance(seed, p, 3) ** 2 * 0.24,
      top = mix(from, to, 0.55 + chance(seed, p, 4) * 0.45),
      jog = mix(from, top, 0.3 + chance(seed, p, 5) * 0.4),
      side = chance(seed, p, 6) < 0.5 ? clamp(t + gap * 1.5, 0.04, 0.96) : t;
    const tone = metal(0.95, chance(seed, p, 7)),
      out = r + 0.1 + (p % 2) * 0.12,
      pts = [v.at(e, t, from, out)];
    for (let y = from + 3; y < jog - 1; y += 4) pts.push(v.at(e, t, y, out));
    pts.push(v.at(e, t, jog, out), v.at(e, side, jog + 0.7, out));
    for (let y = jog + 4; y < top; y += 4) pts.push(v.at(e, side, y, out));
    pts.push(v.at(e, side, top, out), v.at(e, side, top + 0.45, -0.1));
    const broken = chance(seed, p, 8) < L.age * 0.4;
    s.tube(broken ? pts.slice(0, Math.max(2, Math.floor(pts.length * 0.6))) : pts, r, r > 0.2 ? 7 : 5, tone);
    for (let y = from + 1.5; y < top - 1; y += 3.4)
      s.tube(
        [v.at(e, y < jog ? t : side, y, out), v.at(e, y < jog ? t : side, y + 0.18, out)],
        r * 1.4,
        r > 0.2 ? 7 : 5,
        metal(0.6, chance(seed, p, 9)),
      );
  }
}

/** A round or boxed tank standing on short legs. */
function tank(s, c, radius, h, seed, sides = 14) {
  const tone = metal(0.9, chance(seed, 1)),
    lift = 0.5 + radius * 0.3;
  for (let q = 0; q < 4; q++) {
    const a = ((q + 0.5) * TAU) / 4;
    bar(
      s,
      add(c, [Math.sin(a) * radius * 0.9, 0, Math.cos(a) * radius * 0.9]),
      add(c, [Math.sin(a) * radius * 0.7, lift + 0.1, Math.cos(a) * radius * 0.7]),
      0.17,
      metal(0.55, chance(seed, 2)),
    );
  }
  drum(s, add(c, [0, lift, 0]), radius, h, sides, tone, 0.45);
  s.within(PLACE.at(c[0], c[1] + lift, c[2]), () => {
    s.lathe(
      [
        [radius * 0.3, 0],
        [radius, 0],
      ],
      sides,
      metal(0.3, tone[2]),
    );
    for (const q of [0.2, 0.75])
      s.lathe(
        [
          [radius * 1.04, h * q],
          [radius * 1.04, h * q + 0.14],
        ],
        sides,
        metal(1.3, chance(seed, 3)),
      );
  });
  bar(s, add(c, [radius * 1.08, 0, 0]), add(c, [radius * 1.08, lift + h, 0]), 0.07, tone);
}

/** A shack somebody added later: it sticks out of the wall on struts, or stands against its foot. */
function shack(s, v, D, e, t, y, seed) {
  const n = v.normal(e, t, y),
    right = norm(cross(UP, n)),
    w = 2.4 + chance(seed, 1) * 3,
    h = 2.4 + chance(seed, 2) * 1.4,
    d = 1.3 + chance(seed, 3) * 1.8,
    o = v.at(e, t, y, -0.1),
    luck = chance(seed, 4),
    tone = chance(seed, 5) < 0.5 ? metal(0.9, luck) : stone(0.85, luck);
  const P = (x, yy, z) => along(along(add(o, [0, yy, 0]), right, x), n, z),
    tip = (chance(seed, 6) - 0.5) * 0.7;
  block(s, o, right, UP, n, w, h, d, tone, 'ktb');
  poly(s, [P(-w / 2, 0, d), P(-w / 2, 0, 0), P(w / 2, 0, 0), P(w / 2, 0, d)].reverse(), stone(0.3, luck));
  // a roof that pitches and overhangs
  poly(
    s,
    [
      P(-w / 2 - 0.25, h + tip, d + 0.35),
      P(w / 2 + 0.25, h - tip, d + 0.35),
      P(w / 2 + 0.25, h - tip + 0.5, -0.05),
      P(-w / 2 - 0.25, h + tip + 0.5, -0.05),
    ],
    metal(1.15, chance(seed, 7)),
  );
  poly(s, [P(-w / 2, h, 0), P(-w / 2, h, d), P(-w / 2, h + 0.5 + tip, 0)], tone);
  poly(s, [P(w / 2, h, d), P(w / 2, h, 0), P(w / 2, h + 0.5 - tip, 0)], tone);
  const win = 1 + Math.floor(chance(seed, 8) * 2);
  for (let k = 0; k < win; k++) {
    const x = ((k - (win - 1) / 2) * w) / (win + 0.3),
      c = P(x, h * 0.4, d + 0.01);
    block(s, c, right, UP, n, 0.75, 0.9, 0.04, [KIND.lit, 1, chance(seed, k, 9)], 'klrtb');
    for (const [dx, dy, bw, bh] of [
      [0, -0.12, 1, 0.12],
      [0, 0.9, 1, 0.12],
      [-0.43, 0, 0.11, 0.9],
      [0.43, 0, 0.11, 0.9],
    ])
      block(s, add(c, add(mul(right, dx), [0, dy, 0])), right, UP, n, bw, bh, 0.13, metal(1.1, luck));
  }
  if (y > d * 1.4 + 0.3)
    for (const x of [-w * 0.42, w * 0.42]) {
      bar(s, P(x, 0, d * 0.85), P(x, -d * 1.4, 0.05), 0.18, metal(0.6, luck));
      bar(s, P(x, 0.05, 0), P(x, 0.05, d * 0.95), 0.16, metal(0.6, luck));
    }
}

/** A balcony: slab, two brackets, a rail, and now and then washing or a pot. */
function balcony(s, v, D, e, t, y, seed) {
  y = Math.max(y, 1.3); // its brackets need something under them
  const n = v.normal(e, t, y),
    right = norm(cross(UP, n)),
    w = 1.6 + chance(seed, 1) * 1.6,
    d = 0.8 + chance(seed, 2) * 0.6,
    o = v.at(e, t, y),
    sag = chance(seed, 3) < D.laws.age * 0.35 ? 0.35 : 0;
  const P = (x, yy, z) => along(along(add(o, [0, yy - (sag * z) / d, 0]), right, x), n, z),
    luck = chance(seed, 4);
  block(s, add(o, [0, -0.2, 0]), right, norm(along(UP, n, sag * 0.3)), norm(along(n, UP, -sag / d)), w, 0.18, d, stone(1.05, luck));
  for (const x of [-w * 0.4, w * 0.4]) bar(s, P(x, -0.2, d * 0.8), P(x, -0.9, 0), 0.13, stone(0.6, luck));
  const steps = Math.ceil(w / 0.55);
  railing(
    s,
    [
      P(-w / 2, 0, 0.1),
      P(-w / 2, 0, d - 0.08),
      ...Array.from({ length: steps }, (_, k) => P(-w / 2 + (w * (k + 1)) / steps, 0, d - 0.08)),
      P(w / 2, 0, 0.1),
    ],
    seed,
    D.laws.age,
    metal(1, luck),
  );
  if (chance(seed, 5) < 0.4) drum(s, P(w * 0.25, 0, d * 0.5), 0.22, 0.45, 7, stone(0.8, chance(seed, 6)), 0.1);
}

/** A doorway at human size: the thing that says how large all the rest is. */
function door(s, v, e, t, y, seed, lamp = true) {
  const n = v.normal(e, t, y),
    right = norm(cross(UP, n)),
    o = v.at(e, t, y, 0.02),
    luck = chance(seed, 1);
  block(s, o, right, UP, n, 1.2, 2.2, 0.04, [KIND.glass, 0.4, luck], 'klrtb');
  for (const x of [-0.75, 0.75]) block(s, add(o, mul(right, x)), right, UP, n, 0.32, 2.4, 0.3, stone(1.2, luck), 'kb');
  block(s, add(o, [0, 2.4, 0]), right, UP, n, 2.1, 0.35, 0.45, stone(1.3, luck));
  for (let k = 0; k < 3; k++)
    if (y < 0.5) block(s, along(add(o, [0, k * 0.17, 0]), n, 0), right, UP, n, 2.2 - k * 0.2, 0.17, 1.4 - k * 0.4, stone(1, luck), 'kb');
  if (lamp) {
    const c = along(add(o, [0, 3.1, 0]), n, 0.5);
    bar(s, add(o, [0, 3.2, 0]), c, 0.08, metal(1, luck));
    block(s, add(c, [0, -0.25, 0]), right, UP, n, 0.24, 0.3, 0.2, [KIND.lamp, 1, luck], '');
  }
}

/** Upright blades that run past floors and past the top: they draw the outline. */
function rib(s, v, e, t, y0, y1, out, wide, luck, over = 0, broken = 0) {
  const n = Math.max(2, Math.ceil((y1 - y0) / 7)),
    top = y1 + over;
  const Q = (yy, side, o) => add(v.at(e, t, yy, o), mul(norm(cross(UP, v.normal(e, t, yy))), (side * wide) / 2));
  for (let k = 0; k < n; k++) {
    const a = mix(y0, top, k / n),
      b = mix(y0, top, (k + 1) / n),
      oa = out * (1 - 0.45 * (k / n)),
      ob = out * (1 - 0.45 * ((k + 1) / n)),
      tone = stone(1, luck),
      edge = stone(1.28, luck);
    const sink = v.soft ? -0.15 : -0.02;
    poly(s, [Q(a, -1, oa), Q(a, 1, oa), Q(b, 1, ob), Q(b, -1, ob)], edge);
    poly(s, [Q(a, -1, sink), Q(a, -1, oa), Q(b, -1, ob), Q(b, -1, sink)], tone);
    poly(s, [Q(a, 1, oa), Q(a, 1, sink), Q(b, 1, sink), Q(b, 1, ob)], tone);
    // a ledge where the rib steps in
    poly(s, [Q(b, -1, ob), Q(b, 1, ob), Q(b + 0.5, 1, ob * 0.4), Q(b + 0.5, -1, ob * 0.4)], edge);
  }
  const end = out * 0.55;
  if (over > 0) {
    const tip = v.at(e, t, top + Math.min(wide * (broken ? 0.6 : 2.2), over * 1.2), end * 0.4);
    poly(s, [Q(top, -1, end), Q(top, 1, end), tip], stone(1.3, luck));
    poly(s, [Q(top, 1, end), Q(top, 1, -0.3), tip], stone(1, luck));
    poly(s, [Q(top, 1, -0.3), Q(top, -1, -0.3), tip], stone(0.8, luck));
    poly(s, [Q(top, -1, -0.3), Q(top, -1, end), tip], stone(1, luck));
  }
}

/** A sloping prop against the foot of a building: one long batter, a weathered cap and two courses round it. */
function buttress(s, v, e, t, height, reach, wide, luck) {
  const n = v.normal(e, t, v.y0 + 1),
    right = norm(cross(UP, n)),
    base = v.at(e, t, v.y0, -0.3),
    head = v.at(e, t, v.y0 + height, -0.3);
  const at = (k, x, out) => along(along(lerp(base, head, k), right, x), n, out + 0.3);
  const profile = [
    [0, reach, wide],
    [0.55, reach * 0.42, wide * 0.78],
    [0.62, reach * 0.5, wide * 0.86],
    [0.66, reach * 0.34, wide * 0.7],
    [1, 0.05, wide * 0.45],
  ];
  for (let j = 0; j + 1 < profile.length; j++) {
    const [k0, d0, w0] = profile[j],
      [k1, d1, w1] = profile[j + 1],
      face = stone(j === 1 ? 0.55 : j === 2 ? 1.3 : 0.95, luck);
    poly(s, [at(k0, -w0 / 2, d0), at(k0, w0 / 2, d0), at(k1, w1 / 2, d1), at(k1, -w1 / 2, d1)], face);
    poly(s, [at(k0, -w0 / 2, -0.2), at(k0, -w0 / 2, d0), at(k1, -w1 / 2, d1), at(k1, -w1 / 2, -0.2)], stone(0.8, luck));
    poly(s, [at(k0, w0 / 2, d0), at(k0, w0 / 2, -0.2), at(k1, w1 / 2, -0.2), at(k1, w1 / 2, d1)], stone(0.8, luck));
  }
}

/** A working arm thrust out into the air, with its counter-stays and whatever it was lifting. */
function jib(s, c, dir, reach, seed, age, far = false) {
  if (far) {
    const tip = add(add(c, mul(dir, reach)), [0, reach * (0.22 - age * 0.3), 0]),
      head = add(c, [0, reach * 0.42, 0]);
    bar(s, c, tip, 0.5, metal(1, chance(seed, 1)));
    bar(s, c, head, 0.35, metal(1, chance(seed, 1)));
    bar(s, head, tip, 0.2, metal(0.7, 0.4));
    return;
  }
  const tone = metal(1, chance(seed, 1)),
    side = norm(cross(UP, dir)),
    tip = add(add(c, mul(dir, reach)), [0, reach * (0.22 - age * 0.3), 0]),
    head = add(c, [0, reach * 0.42, 0]),
    n = Math.ceil(reach / 1.4);
  for (const x of [-0.45, 0.45]) bar(s, add(c, mul(side, x)), add(tip, mul(side, x * 0.4)), 0.18, tone);
  bar(s, add(c, [0, 1, 0]), add(tip, [0, 0.35, 0]), 0.14, tone);
  for (let k = 0; k < n; k++) {
    const a = lerp(add(c, mul(side, k % 2 ? 0.45 : -0.45)), tip, k / n),
      b = lerp(add(c, mul(side, k % 2 ? -0.45 : 0.45)), tip, (k + 1) / n);
    bar(s, a, b, 0.08, tone);
    bar(s, b, lerp(add(c, [0, 1, 0]), add(tip, [0, 0.35, 0]), (k + 1) / n), 0.07, tone);
  }
  bar(s, c, head, 0.25, tone);
  cable(s, head, tip, 0.15, 0.06, metal(0.7, 0.4), 3);
  cable(s, head, add(c, mul(dir, -reach * 0.3)), 0.1, 0.06, metal(0.7, 0.4), 3);
  const drop = 3 + chance(seed, 2) * 9,
    hook = add(lerp(c, tip, 0.92), [0, -drop, 0]);
  cable(s, lerp(c, tip, 0.92), hook, 0, 0.045, metal(0.6, 0.2), 3);
  if (chance(seed, 3) < 0.6)
    block(s, add(hook, [0, -0.9, -0.55]), [1, 0, 0], UP, [0, 0, 1], 1.1 + chance(seed, 4), 0.9, 1.1, metal(0.9, chance(seed, 5)), '');
}

/** A deck thrown out past the wall on long struts, with a shed or a lamp on it: it breaks the outline sideways. */
function deck(s, v, D, e, y, out, seed, far = false) {
  const n = v.normal(e, 0.5, y),
    right = norm(cross(UP, n)),
    w = clamp(v.edgeLength(e) * 1.1, 3, 8),
    o = v.at(e, 0.5, y, -0.2),
    luck = chance(seed, 1);
  const P = (x, yy, z) => along(along(add(o, [0, yy, 0]), right, x), n, z);
  block(s, add(o, [0, -0.3, 0]), right, UP, n, w, 0.3, out, stone(1, luck), 'k');
  if (far) {
    const pick = chance(seed, 3);
    for (const x of [-w * 0.42, w * 0.42]) bar(s, P(x, -0.3, out * 0.9), P(x * 0.7, -out * 1.2, 0.1), 0.3, metal(0.7, luck));
    if (pick < 0.75) block(s, P(w * 0.1, 0, out * 0.2), right, UP, n, w * 0.45, 2.4, out * 0.55, metal(0.85, chance(seed, 5)), 'kb');
    if (pick >= 0.4 && pick < 0.75)
      block(s, P(w * 0.14, 0.9, out * 0.75 + 0.05), right, UP, n, 0.8, 0.9, 0.03, [KIND.lit, 1, chance(seed, 6)], 'klrtb');
    return;
  }
  for (const x of [-w * 0.42, w * 0.42]) {
    bar(s, P(x, -0.3, out * 0.9), P(x * 0.7, -out * 1.2, 0.1), 0.25, metal(0.7, luck));
    bar(s, P(x * 0.85, -out * 0.6, out * 0.45), P(x, -0.3, out * 0.45), 0.14, metal(0.7, luck));
  }
  const k = Math.ceil(w / 1.4),
    rim = [P(-w / 2 + 0.1, 0, 0.3)];
  for (let i = 0; i <= k; i++) rim.push(P(-w / 2 + 0.1 + ((w - 0.2) * i) / k, 0, out - 0.1));
  rim.push(P(w / 2 - 0.1, 0, 0.3));
  railing(s, rim, seed, D.laws.age, metal(1.05, chance(seed, 2)));
  const pick = chance(seed, 3);
  if (pick < 0.4) tank(s, P(-w * 0.18, 0, out * 0.5), Math.min(1.5, out * 0.34), 2.2, seed + 4, 10);
  else if (pick < 0.75) {
    block(s, P(w * 0.14, 0, out * 0.2), right, UP, n, w * 0.48, 2.5, out * 0.55, metal(0.85, chance(seed, 5)), 'kb');
    block(s, P(w * 0.14, 2.5, out * 0.15), right, UP, n, w * 0.56, 0.2, out * 0.68, metal(1.2, luck), '');
    block(s, P(w * 0.14, 0.9, out * 0.75 + 0.02), right, UP, n, 0.8, 0.9, 0.03, [KIND.lit, 1, chance(seed, 6)], 'klrtb');
  }
  bar(s, P(w / 2 - 0.3, 0, out - 0.3), P(w / 2 - 0.3, 3.2, out - 0.3), 0.12, metal(1, luck));
  block(s, P(w / 2 - 0.3, 3.2, out - 0.45), right, UP, n, 0.3, 0.38, 0.3, [KIND.lamp, 1, chance(seed, 7)], '');
}

/** What a building does when it grows: limbs that leave the trunk, turn upwards and swell into pods. */
function limbs(s, D, vols, far) {
  const seed = D.seed + 11,
    count = Math.round(smooth(0.55, 0.95, D.laws.growth) * (4 + D.laws.density * 5));
  for (let k = 0; k < count; k++) {
    const v = vols[Math.floor(chance(seed, k, 1) * vols.length)],
      e = v.facing(chance(seed, k, 2) * TAU),
      y = mix(v.y0, v.y1, 0.15 + chance(seed, k, 3) * 0.75),
      a = v.at(e, 0.5, y, -0.8),
      n = v.normal(e, 0.5, y);
    const reach = D.width * (0.14 + chance(seed, k, 4) * 0.22),
      rise = reach * (0.6 + chance(seed, k, 5) * 1.5),
      twist = norm(cross(UP, n)),
      bend = (chance(seed, k, 6) - 0.5) * reach,
      r0 = D.width * (0.055 + chance(seed, k, 7) * 0.05);
    const P = (t) => add(along(along(a, n, reach * Math.sin((t * Math.PI) / 2) + 0.8 * t), twist, bend * t * t), [0, rise * t * t, 0]);
    const steps = far ? 2 : 9,
      pts = Array.from({ length: steps + 1 }, (_, i) => P(i / steps)),
      radius = pts.map((_, i) => r0 * (1 - (0.6 * i) / steps) * (1 + 0.18 * Math.sin(i * 2.1 + k)));
    s.tube(pts, radius, far ? 3 : 9, stone(0.95, chance(seed, k, 8)));
    const tip = pts[steps],
      h = r0 * 2.6;
    s.within(PLACE.at(...tip), () =>
      s.lathe(
        [
          [r0 * 0.3, -0.2],
          [r0 * 1.05, h * 0.25],
          [r0 * 0.95, h * 0.62],
          [r0 * 0.35, h],
          [0, h * 1.55],
        ].filter((_, j) => !far || j % 2 === 0 || j === 1),
        far ? 3 : 10,
        stone(1.15, chance(seed, k, 9)),
      ),
    );
    for (let w = 0; w < 3; w++) {
      const ang = w * 2.1 + k,
        nn = [Math.sin(ang), 0, Math.cos(ang)];
      if (chance(seed, k, w, 10) < D.lived * 1.6)
        block(
          s,
          along(add(tip, [0, h * 0.22, 0]), nn, r0 * 1.02),
          norm(cross(UP, nn)),
          UP,
          nn,
          r0 * 0.5,
          h * 0.3,
          0.05,
          [KIND.lit, 1, chance(seed, k, w, 11)],
          'klrtb',
        );
    }
  }
}

/** A crust of life in a corner: many small leaves, thickest in the middle, and what hangs from them. */
function tuft(s, p, n, size, seed, hang) {
  const luck = chance(seed, 1),
    side = norm(cross(UP, n)),
    leaves = Math.round(10 + size * 9);
  for (let k = 0; k < leaves; k++) {
    const u = chance(seed, k, 2) - chance(seed, k, 3),
      w = chance(seed, k, 4) - chance(seed, k, 5),
      r = 0.14 + chance(seed, k, 6) * 0.22,
      turn = chance(seed, k, 7) * TAU;
    const c = add(add(p, mul(side, u * size * 1.4)), [0, Math.max(-0.1, w * size * 0.6), 0]),
      o = along(c, n, chance(seed, k, 8) * 0.3 * (1 - Math.abs(u)));
    const a = add(mul(side, Math.cos(turn) * r), [0, Math.sin(turn) * r, 0]),
      b = along(add(mul(side, -Math.sin(turn) * r * 0.5), [0, Math.cos(turn) * r * 0.5, 0]), n, r * 0.6);
    poly(s, [sub(o, a), add(o, b), add(o, a)], [KIND.growth, 0.65 + chance(seed, k, 9) * 0.6, chance(seed, k, 10)]);
  }
  for (let k = 0; k < 4; k++) {
    const top = along(add(p, mul(side, (chance(seed, k, 11) - 0.5) * size * 1.4)), n, 0.08),
      length = Math.min(size * (1 + chance(seed, k, 12) * 4), top[1] - 0.3);
    if (chance(seed, k, 13) < hang && length > 0.5) strand(s, top, n, length, size * 0.16, luck, seed + k);
  }
}

/** A mast with cross arms and guy wires. */
function mast(s, c, h, seed, age, lean = 0.02) {
  const tone = metal(1, chance(seed, 1)),
    tip = add(c, [(chance(seed, 2) - 0.5) * h * lean * 4, h, (chance(seed, 3) - 0.5) * h * lean * 4]);
  s.tube([c, lerp(c, tip, 0.5), tip], [0.22, 0.14, 0.06], 5, tone);
  for (let k = 0; k < 4; k++) {
    if (chance(seed, k, 4) < age * 0.4) continue;
    const p = lerp(c, tip, 0.35 + k * 0.17),
      a = chance(seed, k, 5) * TAU,
      w = (1 - k * 0.18) * (0.6 + h * 0.07),
      d = [Math.sin(a) * w, 0, Math.cos(a) * w];
    bar(s, sub(p, d), add(p, mul(d, 0.7)), 0.08, tone);
    bar(s, sub(p, d), add(sub(p, d), [0, 0.7, 0]), 0.06, tone);
  }
  for (let q = 0; q < 3; q++) {
    const a = (q * TAU) / 3 + chance(seed, 6) * 2;
    if (chance(seed, q, 7) >= age * 0.5)
      cable(s, lerp(c, tip, 0.7), add(c, [Math.sin(a) * h * 0.22, 0, Math.cos(a) * h * 0.22]), 0.2, 0.035, metal(0.7, tone[2]), 3);
  }
  block(s, add(tip, [0, -0.1, -0.11]), [1, 0, 0], UP, [0, 0, 1], 0.22, 0.25, 0.22, [KIND.lamp, 1, chance(seed, 8)], '');
}

/** A wheel round a building, held by spokes: a walk of lit cabins. Its windows are the same 44 places at both details. */
function ring(s, D, c, radius, tilt, thick, seed, far, gap = 0.12) {
  const L = D.laws,
    n = far ? 14 : 44,
    gapAt = chance(seed, 1),
    broken = L.age > 0.55 ? gap + (L.age - 0.55) * 0.35 : 0;
  const P = (q, r, y) => {
    const a = q * TAU + tilt[1],
      x = Math.sin(a) * r,
      z = Math.cos(a) * r;
    return [c[0] + x, c[1] + y + x * Math.sin(tilt[0]), c[2] + z * Math.cos(tilt[0] * 0.3)];
  };
  for (let k = 0; k < 44; k++) {
    if ((k / 44 - gapAt + 1) % 1 < broken || chance(seed, k, 4) >= 0.3 + D.lived) continue;
    const h = thick * (chance(seed, Math.floor(k / 6), 3) < 0.25 ? 1.5 : 1),
      mid = (k + 0.5) / 44,
      ro = radius + thick * 0.4 + (far ? 0.35 : 0.03);
    poly(
      s,
      [P(mid - 0.005, ro, h * 0.3), P(mid + 0.005, ro, h * 0.3), P(mid + 0.005, ro, h * 0.72), P(mid - 0.005, ro, h * 0.72)],
      [KIND.lit, 1, chance(seed, k, 5)],
    );
  }
  for (let k = 0; k < n; k++) {
    const q0 = k / n,
      q1 = (k + 1) / n;
    if ((q0 - gapAt + 1) % 1 < broken) continue;
    const luck = chance(seed, Math.floor(k / (far ? 1 : 4)), 2),
      ri = radius - thick * 0.6,
      ro = radius + thick * 0.4,
      h = thick * (chance(seed, Math.floor((far ? k * 3 : k) / 6), 3) < 0.25 ? 1.5 : 1);
    const A = [P(q0, ro, 0), P(q1, ro, 0), P(q1, ro, h), P(q0, ro, h)],
      B = [P(q1, ri, 0), P(q0, ri, 0), P(q0, ri, h), P(q1, ri, h)];
    poly(s, A, metal(1.05, luck));
    poly(s, B, metal(0.6, luck));
    poly(s, [A[3], A[2], B[3], B[2]], metal(1.25, luck));
    poly(s, [B[1], B[0], A[1], A[0]], metal(0.3, luck));
    if (!far) {
      bar(s, P(q0, ro + 0.12, -0.05), P(q0, ro + 0.12, h + 0.1), 0.2, metal(1.3, chance(seed, k, 6)));
      if (k % 2 === 0) {
        bar(s, P(q0, ro - 0.05, h), P(q0, ro - 0.05, h + 1.1), 0.08, metal(1, luck));
        bar(s, P(q0, ro - 0.05, h + 1.1), P(q0 + 2 / n, ro - 0.05, h + 1.1), 0.09, metal(1, luck));
      }
    }
  }
}

/** A cabin hung from an arm on cables. */
function hung(s, D, anchor, dir, reach, drop, size, seed, far) {
  const tip = add(add(anchor, mul(dir, reach)), [0, reach * 0.18, 0]),
    right = norm(cross(UP, dir)),
    tone = metal(0.95, chance(seed, 1));
  for (const x of [-0.35, 0.35]) bar(s, add(anchor, mul(right, x * size)), tip, far ? 0.8 : 0.38, tone);
  bar(s, add(anchor, [0, reach * 0.75, 0]), tip, far ? 0.4 : 0.2, tone);
  if (!far) for (let k = 1; k < 5; k++) bar(s, lerp(anchor, tip, k / 5), lerp(add(anchor, [0, reach * 0.75, 0]), tip, k / 5), 0.12, tone);
  const c = add(tip, [0, -drop, 0]),
    r = size / 2;
  if (!far)
    for (let q = 0; q < 3; q++) {
      const a = (q * TAU) / 3;
      s.tube([tip, add(c, [Math.sin(a) * r * 0.8, size * 0.95, Math.cos(a) * r * 0.8])], 0.06, 3, metal(0.8, tone[2]));
    }
  else bar(s, tip, add(c, [0, size, 0]), 0.3, tone);
  s.within(PLACE.at(...c), () => {
    const sides = 8;
    s.lathe(
      [
        [0, -r * 0.7],
        [r * 0.5, -r * 0.45],
        [r, 0.1],
        [r * 1.12, 0.2],
        [r, 0.35],
        [r, size * 0.68],
        [r * 1.18, size * 0.72],
        [r * 0.45, size * 0.98],
        [0, size * 1.08],
      ],
      sides,
      metal(0.95, chance(seed, 2)),
      { smooth: false },
    );
    for (let k = 0; k < sides; k++)
      s.within(PLACE.turn(((k + 0.5) * TAU) / sides), () => {
        const z = r * Math.cos(Math.PI / sides) + 0.04,
          w = r * Math.sin(Math.PI / sides);
        poly(
          s,
          [
            [-w * 0.62, size * 0.28, z],
            [w * 0.62, size * 0.28, z],
            [w * 0.62, size * 0.56, z],
            [-w * 0.62, size * 0.56, z],
          ],
          [chance(seed, k, 3) < 0.65 ? KIND.lit : KIND.glass, 1, chance(seed, k, 4)],
        );
        if (!far) for (const x of [-w, 0]) bar(s, [x, size * 0.2, z], [x, size * 0.65, z], 0.12, metal(1.2, chance(seed, k, 5)));
      });
  });
}

// ---------------------------------------------------------------- the tower: design
/** Every choice that shows from far away. It eats the dice in the same order whatever the detail. */
function design(r, laws, height, width, { plain = false } = {}) {
  const L = read(laws),
    seed = r.int(1, 1e9),
    D = { laws: L, seed, height, width };
  const organic = smooth(0.3, 0.9, L.growth),
    soft = 1 - L.hardness,
    loose = 1 - L.order;
  D.organic = organic;
  D.floor = mix(3.1, 4.4, L.scale) * r.in(0.95, 1.08);
  D.bay = mix(3.3, 2.5, L.density) * r.in(0.92, 1.1) * mix(0.95, 1.15, L.scale);
  D.lived = clamp(0.4 - L.age * 0.18 + L.darkness * 0.14 + (L.density - 0.5) * 0.14 + r.in(-0.04, 0.04), 0.12, 0.62);
  D.style = {
    wide: mix(0.42, 0.62, r()) + (L.openness - 0.5) * 0.16,
    low: mix(0.22, 0.34, r()),
    high: mix(0.74, 0.86, r()),
    arch: clamp((soft * 1.1 + r.in(-0.3, 0.2)) * 0.7 + (L.gravity - 0.5) * 0.3, 0, 0.6),
    sharp: smooth(0.3, 0.75, L.hardness),
    depth: mix(0.3, 0.75, L.gravity),
    sill: r.yes(0.85),
    hood: r.yes(0.35 + L.gravity * 0.4),
  };
  // Footprint: never square. Its corners are cut crisp when hard, rolled round when soft.
  const aspect = r.in(0.7, 1),
    turned = r.yes(0.5),
    a = width * 0.45 * (turned ? 1 : aspect),
    b = width * 0.45 * (turned ? aspect : 1);
  const corner = mix(Math.min(a, b) * 0.95, width * r.in(0.05, 0.12), smooth(0.05, 0.75, L.hardness)),
    steps = L.hardness > 0.55 ? 1 : L.hardness > 0.3 ? 3 : 4;
  D.corner = corner / (width / 2);
  D.steps = steps;
  D.softPlan = soft > 0.55 || organic > 0.5;

  // The masses. Heights are uneven on purpose: one long shaft, short heavy foot, small pieces near the top.
  const feature = plain
    ? 'none'
    : r.pick({
        ring: (0.2 + (1 - L.gravity) * 0.9) * (1 - organic * 0.8),
        split: 0.4 + L.hardness * 0.8 + L.growth * 0.3,
        hanging: 0.35 + loose * 0.8 + (1 - L.gravity) * 0.3,
        opening: 0.3 + L.gravity * 0.7 + L.openness * 0.4,
      });
  D.feature = feature;
  const count = r.int(3, 4),
    shares = [r.in(0.17, 0.24), r.in(0.38, 0.5), r.in(0.16, 0.24), r.in(0.1, 0.15)].slice(0, count),
    total = shares.reduce((x, y) => x + y, 0);
  const shaftTop = height * r.in(0.76, 0.82),
    lean = [(r() - 0.5) * loose * (0.02 + L.age * 0.05), (r() - 0.5) * loose * (0.02 + L.age * 0.05)];
  D.vols = [];
  let y = 0,
    x = 0,
    z = 0,
    s = 1;
  const drift = [r.side(), r.side()];
  shares.forEach((share, i) => {
    const H = (shaftTop * share) / total,
      rounder = i === count - 1 && r.yes(0.35);
    const spec = {
      x,
      z,
      y0: y,
      y1: y + H,
      a: a * s,
      b: b * s,
      radius: rounder ? Math.min(a, b) * s * 0.96 : corner * s,
      steps: rounder ? Math.max(3, steps) : steps,
      taper: (i === 0 ? mix(0.05, 0.2, L.gravity) : r.in(0, 0.09)) * (1 + organic),
      lean: i === 0 ? [0, 0] : lean,
      soft: D.softPlan || rounder,
      twist: organic * loose * r.in(-0.8, 0.8),
      swell: organic * r.in(0.02, 0.22),
      flutes: organic * mix(0.1, 0.24, soft),
      lobes: r.int(3, 6),
      phase: r() * TAU,
      turn: loose > 0.6 && i > 0 ? (loose - 0.6) * r.in(-1, 1) : 0,
    };
    D.vols.push(spec);
    // Step in, and slide towards one side: the whole is never mirrored.
    const next = s * (i === 0 ? 1 - r.in(0.14, 0.26) : r.yes(0.2) ? r.in(1.04, 1.16) : 1 - r.in(0.14, 0.32));
    x += lean[0] * H + drift[0] * a * (s - next) * r.in(0.35, 0.95);
    z += lean[1] * H + drift[1] * b * (s - next) * r.in(0.35, 0.95);
    y += H;
    s = next;
  });
  D.top = { x, z, y, s, a: a * s, b: b * s };
  D.voidAt = feature === 'opening' ? 1 : -1;
  if (feature === 'opening') {
    const v = D.vols[1],
      h = Math.min(v.y1 - v.y0 - 6, height * r.in(0.16, 0.22));
    const low = v.y0 + (v.y1 - v.y0 - h) * r.in(0.25, 0.75);
    D.void = { y0: low, y1: low + h, dir: r() * TAU };
    D.vols.splice(
      1,
      1,
      { ...v, y1: low },
      { ...v, y0: low + h, x: v.x + v.lean[0] * (low + h - v.y0), z: v.z + v.lean[1] * (low + h - v.y0) },
    );
  }
  // The crown: an overhanging room, then a roof, then iron. How much of each differs from tower to tower.
  const room = plain ? false : r.yes(0.75);
  D.crown = {
    room,
    over: r.in(1.2, 1.55) - L.gravity * 0.05,
    roomH: D.floor * r.int(1, 2),
    dx: r.in(-0.2, 0.2),
    dz: r.in(-0.2, 0.2),
    roof: r.pick({
      spire: (0.15 + L.hardness * 0.6) * (1 - organic),
      dome: (0.15 + soft * 0.7) * (1 - organic * 0.8),
      gable: (0.2 + L.order * 0.3) * (1 - organic),
      flat: (0.15 + L.age * 0.2) * (1 - organic),
      chimneys: (0.2 + loose * 0.4) * (1 - organic),
      lattice: (0.2 + (1 - L.gravity) * 0.4 + L.age * 0.2) * (1 - organic),
      belfry: (0.2 + L.gravity * 0.4) * (1 - organic * 0.6),
      dish: (0.2 + L.openness * 0.4) * (1 - organic),
      horns: organic * 4 + 0.05,
    }),
    tall: r.in(0.7, 1),
    side: r.pick({ none: 0.45, turret: 0.3, stack: 0.15, pennant: 0.15 }),
    masts: r.int(1, 3),
    fins: r.int(0, 3),
  };
  D.featureSeed = r.int(1, 1e9);
  D.dir = r() * TAU;
  // A second, thinner mass leaning on the first: it is what stops a tower from being a post.
  const wing = { on: r.yes(0.88), turn: r.in(1.6, 4.7), h: r.in(0.32, 0.72), w: r.in(0.4, 0.58), off: r.in(0.8, 1.05) };
  D.wing = null;
  if (wing.on && !plain) {
    const q = D.dir + wing.turn,
      v = D.vols[0],
      wa = a * wing.w,
      wb = b * wing.w,
      x0 = Math.sin(q) * a * wing.off,
      z0 = Math.cos(q) * b * wing.off;
    D.wing = {
      x: x0,
      z: z0,
      y0: 0,
      y1: height * wing.h,
      a: wa,
      b: wb,
      radius: Math.min(wa, wb) * mix(0.95, 0.2, smooth(0.05, 0.75, L.hardness)),
      steps,
      taper: 0.1,
      lean: [Math.sin(q) * loose * 0.02, Math.cos(q) * loose * 0.02],
      soft: D.softPlan,
      twist: v.twist,
      swell: v.swell,
      flutes: v.flutes,
      lobes: v.lobes,
      phase: v.phase + 1,
      turn: loose * 0.3,
    };
  }
  return D;
}

// ---------------------------------------------------------------- the tower: wounds
/** Bites out of the masses, near corners and high up, where things fall first. */
function wounds(D, vols) {
  const L = D.laws,
    count = Math.round(smooth(0.4, 1, L.age) * 6),
    list = [];
  for (let k = 0; k < count; k++) {
    const i = k === 0 ? vols.length - 1 : Math.floor(chance(D.seed, k, 80) * vols.length),
      v = vols[i],
      e = Math.floor(chance(D.seed, k, 81) * v.N);
    const y = mix(v.y0 + 3, v.y1, k === 0 ? 0.9 : 0.25 + chance(D.seed, k, 82) * 0.75),
      p = v.at(e, 0, y),
      rad = D.width * mix(0.17, 0.4, chance(D.seed, k, 83)) * mix(0.6, 1.15, L.age);
    list.push({ p, rad });
  }
  if (!list.length) return null;
  return (q) =>
    list.some((w) => {
      const d = Math.hypot(q[0] - w.p[0], (q[1] - w.p[1]) * 0.85, q[2] - w.p[2]);
      return d < w.rad * (1 + 0.45 * wander(q[1] * 0.6 + q[0] * 0.8 + q[2] * 0.5, 17));
    });
}

// ---------------------------------------------------------------- crown and features
function crown(s, D, far) {
  const L = D.laws,
    C = D.crown,
    T = D.top,
    seed = D.featureSeed,
    organic = D.organic;
  let y = T.y,
    x = T.x,
    z = T.z,
    a = T.a,
    b = T.b;
  // a short tower has no space for a tall room, or for any
  const space = D.height - y,
    roomH = Math.min(C.roomH, space * 0.45);
  if (C.room && D.feature !== 'split' && roomH > 2.4) {
    // corbels carry a room that is wider than the shaft below it
    const wa = a * C.over,
      wb = b * C.over,
      H = roomH;
    x += C.dx * a;
    z += C.dz * b;
    const under = volume({
      x,
      z,
      y0: y - 1.6,
      y1: y,
      a: a * 0.9,
      b: b * 0.9,
      radius: D.corner * a,
      steps: D.steps,
      taper: -(C.over / 0.9 - 1),
      soft: D.softPlan,
    });
    const roomV = volume({
      x,
      z,
      y0: y,
      y1: y + H,
      a: wa,
      b: wb,
      radius: D.corner * wa * 1.15,
      steps: D.steps,
      soft: D.softPlan,
      flutes: organic * 0.12,
      phase: 2,
    });
    for (let e = 0; e < under.N; e++)
      poly(s, [under.at(e, 0, under.y0), under.at(e, 1, under.y0), under.at(e, 1, y), under.at(e, 0, y)], stone(0.45, chance(seed, e, 1)));
    cap(s, under, under.y0, stone(0.3, 0.4), 0, null, false);
    const f = facade(roomV, D, 900, { floor: D.floor, lived: Math.min(0.8, D.lived * 2.4), kind: 'crown' });
    if (far) farWalls(s, roomV, f, D, 900, { ...D.style, wide: 0.72 });
    else {
      walls(s, roomV, f, D, 900, { ...D.style, wide: 0.72, low: 0.28, high: 0.84, hood: false }, null);
      for (let e = 0; e < roomV.N; e++) {
        if (roomV.edgeLength(e) > 0.8)
          bar(s, roomV.corner(e, y - 1.5, -a * (C.over - 0.95)), roomV.corner(e, y, 0.05), 0.3, metal(0.7, chance(seed, e, 2)));
        bar(s, roomV.corner(e, y, 0.08), roomV.corner(e, y + H, 0.08), 0.28, metal(1.2, chance(seed, e, 3)));
      }
      band(s, roomV, y, 0.55, 0.5, chance(seed, 4), seed, L.age * 0.25);
      band(s, roomV, y + H, 0.7, 0.55, chance(seed, 5), seed + 1, L.age * 0.3);
      gallery(s, roomV, D, y - 0.05, roomV.facing(D.dir + 2.4), Math.ceil(roomV.N * 0.4), 1.5, seed + 3);
    }
    y += H;
    a = wa * 0.96;
    b = wb * 0.96;
    cap(s, roomV, y, stone(0.85, chance(seed, 6)), 0.05);
  }
  if (D.feature === 'split') {
    split(s, D, far);
    return;
  }
  const rest = D.height - y,
    m = Math.min(a, b),
    luck = chance(seed, 7),
    sides = far ? 8 : 20;
  const roofH = Math.min(
    rest * 0.8,
    C.roof === 'spire' ? rest * 0.72 * C.tall : C.roof === 'dome' ? m * 1.25 : C.roof === 'gable' ? m * 1.2 : m * 0.55,
  );
  if (C.roof === 'spire' || C.roof === 'dome') {
    const profile =
      C.roof === 'dome'
        ? [
            [m * 1.02, 0],
            [m * 1.02, 0.5],
            [m * 0.9, 0.55],
            [m * 0.86, roofH * 0.4],
            [m * 0.7, roofH * 0.72],
            [m * 0.4, roofH * 0.94],
            [m * 0.16, roofH],
            [m * 0.18, roofH * 1.14],
            [0, roofH * 1.2],
          ]
        : [
            [m * 1.04, 0],
            [m * 0.82, roofH * 0.12],
            [m * 0.5, roofH * 0.2],
            [m * 0.56, roofH * 0.24],
            [m * 0.24, roofH * 0.55],
            [m * 0.3, roofH * 0.58],
            [m * 0.07, roofH * 0.93],
            [0, roofH],
          ];
    const faces = far ? 8 : L.hardness > 0.55 ? 8 : 20;
    s.within(PLACE.turn(0.4, x, y, z), () => {
      s.lathe(profile, faces, (j) => metal(j % 3 === 1 ? 1.2 : 0.9, luck), { smooth: L.hardness < 0.55 });
      // the dormers' lamps show from far away too
      for (let q = 0; far && q < 5; q++)
        if (chance(seed, q, 11) < 0.5)
          s.within(PLACE.turn((q * TAU) / 5 + 0.3), () =>
            poly(
              s,
              [
                [-0.35, 0.7, m * 1.05],
                [0.35, 0.7, m * 1.05],
                [0.35, 1.7, m * 1.05],
                [-0.35, 1.7, m * 1.05],
              ],
              [KIND.lit, 1, chance(seed, q, 12)],
            ),
          );
      if (!far) {
        // ribs up the roof, and little dormers round its foot
        for (let q = 0; q < 8; q++) {
          const t = (q * TAU) / 8;
          if (chance(seed, q, 8) < L.age * 0.3) continue;
          for (let j = 1; j + 1 < profile.length - 1; j++)
            bar(
              s,
              [Math.sin(t) * profile[j][0] * 1.02, profile[j][1], Math.cos(t) * profile[j][0] * 1.02],
              [Math.sin(t) * profile[j + 1][0] * 1.02, profile[j + 1][1], Math.cos(t) * profile[j + 1][0] * 1.02],
              0.16,
              metal(1.3, chance(seed, q, 9)),
            );
        }
        for (let q = 0; q < 5; q++)
          s.within(PLACE.turn((q * TAU) / 5 + 0.3), () => {
            const zz = m * 0.8;
            block(s, [0, 0.4, zz - 0.3], [1, 0, 0], UP, [0, 0, 1], 1.3, 1.7, 0.8, stone(0.95, chance(seed, q, 10)));
            block(
              s,
              [0, 0.7, zz + 0.51],
              [1, 0, 0],
              UP,
              [0, 0, 1],
              0.7,
              1,
              0.02,
              [chance(seed, q, 11) < 0.5 ? KIND.lit : KIND.glass, 1, chance(seed, q, 12)],
              'klrtb',
            );
            poly(
              s,
              [
                [-0.85, 2.1, zz + 0.65],
                [0.85, 2.1, zz + 0.65],
                [0, 2.9, zz + 0.4],
              ],
              metal(1.2, luck),
            );
            poly(
              s,
              [
                [0.85, 2.1, zz + 0.65],
                [0.85, 2.1, zz - 0.3],
                [0, 2.9, zz + 0.4],
              ],
              metal(0.9, luck),
            );
            poly(
              s,
              [
                [-0.85, 2.1, zz - 0.3],
                [-0.85, 2.1, zz + 0.65],
                [0, 2.9, zz + 0.4],
              ],
              metal(0.9, luck),
            );
          });
      }
    });
  } else if (C.roof === 'gable') {
    // a steep roof whose ridge runs off centre, with one gable higher than the other
    const h1 = roofH,
      h2 = roofH * 0.7,
      ridge = a * C.dx * 1.5,
      P = (px, py, pz) => [x + px, y + py, z + pz],
      t = metal(0.95, luck);
    const F = [P(-a, 0, b), P(a, 0, b), P(ridge, h1, b * 0.9)],
      B = [P(a, 0, -b), P(-a, 0, -b), P(ridge, h2, -b * 0.9)];
    poly(s, F, stone(0.85, luck));
    poly(s, B, stone(0.85, luck));
    poly(s, [F[1], B[0], B[2], F[2]], t);
    poly(s, [B[1], F[0], F[2], B[2]], t);
    bar(s, F[2], B[2], far ? 0.6 : 0.35, metal(1.3, luck));
    if (!far)
      for (let k = 0; k <= 7; k++) {
        const q = k / 7;
        bar(s, along(lerp(F[1], B[0], q), UP, 0.08), along(lerp(F[2], B[2], q), UP, 0.08), 0.18, metal(1.15, chance(seed, k, 13)));
        bar(s, along(lerp(F[0], B[1], q), UP, 0.08), along(lerp(F[2], B[2], q), UP, 0.08), 0.18, metal(1.15, chance(seed, k, 14)));
      }
  } else if (C.roof === 'horns') {
    const n = 3 + Math.floor(chance(seed, 15) * 3);
    for (let k = 0; k < n; k++) {
      const q = (k / n) * TAU + chance(seed, k, 16),
        h = rest * (k === 0 ? 0.85 : 0.3 + chance(seed, k, 17) * 0.45),
        out = [Math.sin(q), 0, Math.cos(q)],
        r0 = m * (0.28 + 0.16 * chance(seed, k, 18));
      const base = [x + out[0] * m * 0.5, y - 1.5, z + out[2] * m * 0.5],
        mid = along(add(base, [0, h * 0.55, 0]), out, m * 0.55 * chance(seed, k, 19)),
        tip = along(add(base, [0, h, 0]), out, -m * 0.25 + m * 0.5 * chance(seed, k, 20));
      s.tube(
        [base, lerp(base, mid, 0.5), mid, lerp(mid, tip, 0.55), tip],
        [r0, r0 * 0.75, r0 * 0.55, r0 * 0.33, 0.1],
        far ? 4 : 11,
        stone(0.95, chance(seed, k, 21)),
      );
      if (!far)
        for (let j = 0; j < 3; j++) {
          const p = lerp(base, mid, 0.3 + j * 0.28);
          block(s, along(p, out, r0 * 0.72 * (1 - j * 0.18)), norm(cross(UP, out)), UP, out, 0.5, 0.75, 0.12, [
            chance(seed, k, j + 22) < 0.5 ? KIND.lit : KIND.glass,
            1,
            chance(seed, k, j + 30),
          ]);
        }
    }
  } else if (C.roof === 'chimneys') {
    // a crowd of flues, no two the same height, each with its cap
    cap(s, volume({ x, z, y0: y, y1: y + 1, a, b, radius: D.corner * a, steps: D.steps, soft: D.softPlan }), y + 0.02, stone(0.7, luck));
    for (let k = 0; k < 5; k++) {
      const q = k * 2.4 + chance(seed, k, 50),
        d = k ? 0.3 + chance(seed, k, 51) * 0.45 : 0.1,
        h = rest * (k === 0 ? 0.8 : 0.18 + chance(seed, k, 52) * 0.45),
        rr = m * (k === 0 ? 0.24 : 0.09 + chance(seed, k, 53) * 0.11);
      s.within(PLACE.at(x + Math.sin(q) * a * d, y, z + Math.cos(q) * b * d), () =>
        s.lathe(
          [
            [rr * 1.25, 0],
            [rr, h * 0.1],
            [rr * 0.82, h * 0.88],
            [rr * 1.15, h * 0.9],
            [rr * 1.15, h * 0.97],
            [rr * 0.7, h],
          ],
          far ? 4 : 9,
          (j) => (j > 2 ? metal(1.1, chance(seed, k, 54)) : stone(0.9, chance(seed, k, 55))),
          { smooth: false },
        ),
      );
    }
  } else if (C.roof === 'lattice') {
    // an open iron steeple with a drum caught half-way up it
    const h = rest * 0.82 * C.tall,
      P = (q, t) => [
        x + Math.sin((q * TAU) / 4 + 0.7) * a * (0.95 - t * 0.85),
        y + h * t,
        z + Math.cos((q * TAU) / 4 + 0.7) * b * (0.95 - t * 0.85),
      ],
      levels = far ? 2 : 5;
    for (let q = 0; q < 4; q++)
      for (let k = 0; k < levels; k++) {
        const t0 = k / levels,
          t1 = (k + 1) / levels;
        bar(s, P(q, t0), P(q, t1), far ? 0.45 : 0.3, metal(1, chance(seed, q, 56)));
        if (far || chance(seed, q, k, 57) < L.age * 0.3) continue;
        bar(s, P(q, t1), P(q + 1, t1), 0.16, metal(1.2, chance(seed, q, k, 58)));
        bar(s, P(q, t0), P(q + 1, t1), 0.09, metal(0.8, 0.4));
        bar(s, P(q + 1, t0), P(q, t1), 0.09, metal(0.8, 0.5));
      }
    drum(s, [x, y + h * 0.4, z], m * 0.42, h * 0.16, far ? 6 : 14, metal(0.9, chance(seed, 59)), 0.5);
  } else if (C.roof === 'belfry') {
    // open piers, a bell in the dark between them, and a steep hat
    const H = Math.min(rest * 0.4, D.floor * 2.2);
    cap(s, volume({ x, z, y0: y, y1: y + 1, a, b, radius: D.corner * a, steps: D.steps, soft: D.softPlan }), y + 0.02, stone(0.7, luck));
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      block(
        s,
        [x + sx * a * 0.62, y, z + sz * b * 0.62 - 0.55],
        [1, 0, 0],
        UP,
        [0, 0, 1],
        1.1,
        H,
        1.1,
        stone(0.95, chance(seed, sx, sz, 60)),
        'b',
      );
    block(s, [x, y + H, z - b * 0.85], [1, 0, 0], UP, [0, 0, 1], a * 1.7, 0.7, b * 1.7, stone(1.2, chance(seed, 61)), '');
    s.within(PLACE.at(x, y + H * 0.3, z), () =>
      s.lathe(
        [
          [m * 0.42, 0],
          [m * 0.3, H * 0.12],
          [m * 0.24, H * 0.4],
          [0.1, H * 0.52],
        ],
        far ? 5 : 12,
        metal(1.1, chance(seed, 62)),
      ),
    );
    bar(s, [x, y + H * 0.8, z], [x, y + H, z], 0.2, metal(0.8, 0.5));
    const hat = Math.max(1, Math.min(rest - H - 1, m * 2.2 * C.tall));
    s.within(PLACE.turn(Math.PI / 4, x, y + H + 0.7, z), () =>
      s.lathe(
        [
          [m * 1.2, 0],
          [m * 0.7, hat * 0.25],
          [m * 0.3, hat * 0.55],
          [0, hat],
        ],
        4,
        metal(0.95, chance(seed, 63)),
        { smooth: false },
      ),
    );
  } else if (C.roof === 'dish') {
    // a squat dome and a great dish that listens to one side
    s.within(PLACE.at(x, y, z), () =>
      s.lathe(
        [
          [m, 0],
          [m, 1],
          [m * 0.85, m * 0.5 + 1],
          [m * 0.45, m * 0.8 + 1],
          [0, m * 0.9 + 1],
        ],
        far ? 6 : 16,
        metal(0.9, luck),
        { smooth: false },
      ),
    );
    const dir = [Math.sin(D.dir), 0, Math.cos(D.dir)],
      hub = [x + dir[0] * a * 0.55, y + Math.min(rest * 0.5, m * 2), z + dir[2] * a * 0.55],
      R = m * (0.7 + 0.35 * C.tall),
      axis = norm([dir[0], 0.8, dir[2]]);
    bar(s, [x, y + 1, z], hub, far ? 0.8 : 0.5, metal(0.8, 0.5));
    s.within(PLACE.along(axis, ...hub), () => {
      s.lathe(
        [
          [0.2, 0],
          [R * 0.55, R * 0.12],
          [R, R * 0.38],
          [R * 1.04, R * 0.42],
        ],
        far ? 7 : 22,
        metal(1.05, chance(seed, 64)),
      );
      for (let q = 0; !far && q < 11; q++) {
        const t = (q * TAU) / 11,
          P = (k, h) => [Math.sin(t) * R * k, R * h, Math.cos(t) * R * k];
        bar(s, P(0.1, -0.02), P(0.56, 0.09), 0.13, metal(1.25, chance(seed, q, 66)));
        bar(s, P(0.56, 0.09), P(1.02, 0.37), 0.11, metal(1.25, chance(seed, q, 66)));
      }
      for (let q = 0; q < 3; q++)
        bar(s, [Math.sin(q * 2.1) * R * 0.9, R * 0.33, Math.cos(q * 2.1) * R * 0.9], [0, R * 0.95, 0], far ? 0.3 : 0.14, metal(0.9, 0.3));
      block(s, [0, R * 0.9, -0.2], [1, 0, 0], UP, [0, 0, 1], 0.4, 0.4, 0.4, [KIND.lamp, 1, chance(seed, 65)], 'b');
    });
  } else if (!far) {
    // a flat roof is never bare: parapet, tanks, a hut, vents
    const v = volume({ x, z, y0: y, y1: y + 1, a, b, radius: D.corner * a, steps: D.steps, soft: D.softPlan });
    band(s, v, y + 0.5, 0.25, 0.8, chance(seed, 23), seed, L.age * 0.4, 2);
    tank(s, [x - a * 0.4, y, z - b * 0.2], m * 0.34, m * 0.7, seed + 5);
    block(s, [x + a * 0.35, y, z - b * 0.3], [1, 0, 0], UP, [0, 0, 1], a * 0.6, 2.8, b * 0.55, stone(0.9, chance(seed, 24)), 'b');
    for (let k = 0; k < 6; k++)
      drum(
        s,
        [x + (chance(seed, k, 25) - 0.3) * a, y, z + (0.2 + chance(seed, k, 26) * 0.55) * b],
        0.25 + chance(seed, k, 27) * 0.3,
        0.6 + chance(seed, k, 28),
        7,
        metal(0.9, chance(seed, k, 29)),
        0.6,
        false,
      );
  } else drum(s, [x - a * 0.4, y, z - b * 0.2], m * 0.34, m * 1.1, 6, metal(0.9, luck), 0.4);
  // iron at the very top, reaching the asked height
  const open = C.roof === 'horns' || C.roof === 'flat' || C.roof === 'chimneys' || C.roof === 'lattice' || C.roof === 'dish';
  const roofTop =
    C.roof === 'belfry'
      ? y + Math.min(rest * 0.34, D.floor * 2.2) + 0.7 + Math.min(m * 1.8, rest * 0.5) * C.tall
      : y + (C.roof === 'spire' ? roofH : roofH * 0.9);
  for (let k = 0; k < C.masts; k++) {
    const off = k === 0 && !open,
      px = off ? x + (C.roof === 'gable' ? a * C.dx * 1.5 : 0) : x + (chance(seed, k, 30) - 0.5) * a * 1.4,
      pz = off ? z : z + (chance(seed, k, 31) - 0.5) * b * 1.4;
    const base = off ? roofTop - 0.6 : y,
      h = k === 0 ? D.height - base : (D.height - base) * (0.3 + chance(seed, k, 32) * 0.4);
    if (far) bar(s, [px, base, pz], [px, base + h, pz], 0.3, metal(1, luck));
    else mast(s, [px, base, pz], h, seed + 40 + k, L.age);
  }
  // something leaning out beside the roof, different again
  {
    const q = D.dir + 2.2,
      out = [Math.sin(q), 0, Math.cos(q)],
      base = [x + out[0] * a * 0.95, y - 2.5, z + out[2] * b * 0.95];
    if (C.side === 'turret' || C.side === 'stack') {
      for (let k = 0; k < (C.side === 'stack' ? 2 : 1); k++) {
        const rr = m * (0.3 - k * 0.08),
          h = Math.min(rest * 0.45, 4 + chance(seed, k, 70) * 5),
          c = add(add(base, mul(out, rr * 0.7)), [0, k * h * 0.9, 0]);
        s.within(PLACE.at(...c), () => {
          s.lathe(
            [
              [0, -rr * 2.2],
              [rr * 0.4, -rr * 1.4],
              [rr, 0],
              [rr, h],
            ],
            far ? 5 : 10,
            stone(0.9, chance(seed, k, 71)),
            { smooth: false },
          );
          s.lathe(
            [
              [rr * 1.25, h],
              [rr * 0.45, h + rr * 1.3],
              [0, h + rr * 3],
            ],
            far ? 5 : 10,
            metal(1, chance(seed, k, 72)),
            { smooth: false },
          );
          poly(
            s,
            [
              [-rr * 0.2, h * 0.5, rr * 1.01],
              [rr * 0.2, h * 0.5, rr * 1.01],
              [rr * 0.2, h * 0.75, rr * 1.01],
              [-rr * 0.2, h * 0.75, rr * 1.01],
            ],
            [KIND.lit, 1, chance(seed, k, 73)],
          );
        });
      }
    } else if (C.side === 'pennant') {
      const tip = add(along(base, out, 2.5), [0, Math.min(rest * 0.9, 12), 0]),
        side = norm(cross(UP, out));
      bar(s, base, tip, far ? 0.4 : 0.22, metal(1, 0.5));
      for (let k = 0; k < 3; k++) {
        const p = lerp(base, tip, 0.95 - k * 0.17),
          end = add(along(p, side, 4 - k), [0, -1.2 - k * 0.3, 0]);
        poly(s, [p, add(p, [0, -1.6, 0]), end], [KIND.growth, 0.6, chance(seed, k, 74)]);
      }
    }
  }
  // blades standing off the roof line, all on one side
  for (let k = 0; k < C.fins; k++) {
    const q = D.dir + (k - 1) * 0.55,
      out = [Math.sin(q), 0, Math.cos(q)],
      base = [x + out[0] * a * 0.95, y - 3, z + out[2] * b * 0.95],
      h = Math.min(rest * 0.8, 6 + chance(seed, k, 33) * 7),
      side = norm(cross(UP, out));
    const tip = along(add(base, [0, h + 3, 0]), out, 1.6);
    for (const w of [-0.18, 0.18]) {
      const f = [along(base, side, w), along(along(base, out, 1.8), side, w), along(tip, side, w), along(along(base, out, -0.3), side, w)];
      if (w < 0) f.reverse();
      poly(s, f.reverse(), stone(1, chance(seed, k, 34)));
    }
    poly(
      s,
      [
        along(along(base, out, 1.8), side, 0.18),
        along(along(base, out, 1.8), side, -0.18),
        along(tip, side, -0.18),
        along(tip, side, 0.18),
      ],
      stone(1.3, chance(seed, k, 35)),
    );
  }
}

/** The top goes on as two unequal prongs with walks between them. */
function split(s, D, far) {
  const L = D.laws,
    T = D.top,
    seed = D.featureSeed,
    q = D.dir,
    dir = [Math.sin(q), 0, Math.cos(q)],
    rest = D.height - T.y;
  const prongs = [
    [1, 0.86, 0.5],
    [-1, 0.5, 0.4],
  ].map(([side, h, w], i) => {
    const off = T.a * 0.55 * side,
      v = volume({
        x: T.x + dir[0] * off,
        z: T.z + dir[2] * off,
        y0: T.y,
        y1: T.y + rest * h,
        a: T.a * w,
        b: T.b * (w + 0.12),
        radius: D.corner * T.a * w,
        steps: D.steps,
        soft: D.softPlan,
        taper: 0.28,
        flutes: D.organic * 0.15,
        lean: [dir[0] * side * 0.03, dir[2] * side * 0.03],
        phase: i * 3,
      });
    const f = facade(v, D, 700 + i, { kind: 'crown' });
    if (far) farWalls(s, v, f, D, 700 + i, D.style);
    else {
      walls(s, v, f, D, 700 + i, D.style, null);
      band(s, v, v.y1, 0.45, 0.5, chance(seed, i, 1), seed + i, L.age * 0.3);
      for (const e of [v.facing(q + side), v.facing(q + side + 2.5)])
        rib(s, v, e, 0.5, v.y0, v.y1, 0.45, 0.5, chance(seed, e, 2), Math.min(1.5, Math.max(0, D.height - v.y1 - 2.5)));
    }
    cap(s, v, v.y1, stone(0.8, chance(seed, i, 3)));
    const top = v.centre(v.y1),
      h2 = D.height - v.y1,
      pr = Math.min(v.a, v.b);
    s.within(PLACE.at(...top), () =>
      s.lathe(
        [
          [pr * 0.95, 0],
          [pr * 0.5, h2 * 0.18],
          [pr * 0.55, h2 * 0.22],
          [0.12, h2 * (i ? 0.45 : 0.62)],
          [0, h2 * (i ? 0.47 : 0.66)],
        ],
        far ? 6 : 12,
        metal(0.95, chance(seed, i, 4)),
        { smooth: false },
      ),
    );
    if (i === 0) {
      if (far) bar(s, add(top, [0, h2 * 0.6, 0]), add(top, [0, h2, 0]), 0.3, metal(1, 0.5));
      else mast(s, add(top, [0, h2 * 0.6, 0]), h2 * 0.4, seed + 9, L.age);
    }
    return v;
  });
  for (let k = 0; k < 3; k++) {
    const y = T.y + rest * (0.1 + k * 0.15) + chance(seed, k, 5) * 2,
      a = prongs[0].centre(y),
      b = prongs[1].centre(y + (chance(seed, k, 6) - 0.5) * 3);
    if (k === 1 && L.age > 0.7) {
      if (!far) cable(s, a, b, 2.5, 0.08, metal(0.8, 0.3));
      continue;
    }
    bar(s, a, b, far ? 1 : 1.1, metal(0.9, chance(seed, k, 7)), 0.35);
    if (!far)
      for (const x of [-0.6, 0.6]) {
        const side = mul(norm(cross(UP, sub(b, a))), x),
          n = 5;
        railing(
          s,
          Array.from({ length: n + 1 }, (_, j) => add(lerp(a, b, j / n), add(side, [0, 0.15, 0]))),
          seed + k,
          L.age,
          metal(1.1, 0.6),
        );
      }
  }
}

/** The one unusual thing this tower has. */
function feature(s, D, vols, far) {
  const L = D.laws,
    seed = D.featureSeed;
  if (D.feature === 'ring') {
    const v = vols[chance(seed, 8) < 0.35 ? Math.max(0, vols.length - 2) : vols.length - 1],
      y = mix(v.y0, v.y1, 0.15 + chance(seed, 1) * 0.65),
      c = v.centre(y),
      radius = D.width * (0.58 + chance(seed, 2) * 0.2);
    const tilt = [(chance(seed, 3) < 0.5 ? -1 : 1) * (0.1 + chance(seed, 9) * 0.35) * (1.25 - L.order), D.dir];
    ring(s, D, c, radius, tilt, clamp(D.width * 0.1, 1.2, 3), seed, far);
    const spokes = 5;
    for (let q = 0; q < spokes; q++) {
      const a = (q / spokes) * TAU + D.dir,
        x = Math.sin(a),
        z = Math.cos(a),
        end = [
          c[0] + x * radius * 0.92,
          c[1] + 0.6 + x * radius * 0.92 * Math.sin(tilt[0]),
          c[2] + z * radius * 0.92 * Math.cos(tilt[0] * 0.3),
        ];
      if (chance(seed, q, 4) < L.age * 0.3) continue;
      bar(s, [c[0], y, c[2]], end, far ? 0.7 : 0.45, metal(0.8, chance(seed, q, 5)));
      if (!far) {
        cable(s, [c[0], y + radius * 0.65, c[2]], end, 0.3, 0.07, metal(0.9, 0.4));
        bar(s, [c[0], y - radius * 0.45, c[2]], lerp([c[0], y, c[2]], end, 0.75), 0.22, metal(0.6, chance(seed, q, 6)));
      }
    }
  } else if (D.feature === 'hanging') {
    const v = vols[vols.length - 1],
      y = v.y1 - Math.min(3, v.H * 0.2),
      e = v.facing(D.dir),
      n = v.normal(e, 0.5, y);
    hung(
      s,
      D,
      v.at(e, 0.5, y, -0.3),
      n,
      D.width * (0.45 + chance(seed, 1) * 0.2),
      D.height * (0.14 + chance(seed, 2) * 0.1),
      D.width * (0.26 + chance(seed, 3) * 0.08),
      seed,
      far,
    );
  } else if (D.feature === 'opening') {
    // the masses above stand on a few unequal pillars and a great arch, with a lamp hanging in the hole
    const below = vols[D.voidAt],
      above = vols[D.voidAt + 1],
      { y0, y1 } = D.void,
      side = Math.min(below.a, below.b) * 0.32;
    cap(s, below, y0, stone(0.75, chance(seed, 1)));
    cap(s, above, y1, stone(0.28, chance(seed, 2)), 0, null, false);
    const corners = [
      [-1, -1, 1.25],
      [1, -0.85, 0.8],
      [-0.9, 1, 0.65],
    ];
    corners.forEach(([sx, sz, k], i) => {
      const p = above.place(sx * above.a * 0.68, sz * above.b * 0.68, y1),
        q = below.place(sx * below.a * 0.66, sz * below.b * 0.66, y0),
        w = side * k,
        H = y1 - y0;
      const profile = [
        [w * 1.35, 0],
        [w * 0.75, H * 0.14],
        [w * 0.62, H * 0.5],
        [w * 0.75, H * 0.8],
        [w * 1.6, H],
      ];
      const n = far ? 6 : 9;
      for (let j = 0; j + 1 < profile.length; j++)
        for (let m = 0; m < n; m++) {
          const P = (jj, mm) => {
            const t = profile[jj][1] / H,
              c = lerp(q, p, t),
              an = (mm / n) * TAU + i;
            return [c[0] + Math.sin(an) * profile[jj][0], c[1], c[2] + Math.cos(an) * profile[jj][0]];
          };
          poly(s, [P(j, m), P(j, m + 1), P(j + 1, m + 1), P(j + 1, m)], stone(j === 3 ? 0.55 : 0.95, chance(seed, i, m, 3)));
        }
      if (!far)
        for (const t of [0.14, 0.5, 0.8]) {
          const c = lerp(q, p, t);
          s.within(PLACE.at(...c), () =>
            s.lathe(
              [
                [w * 0.6, -0.3],
                [w * (t === 0.5 ? 0.85 : 0.98), -0.15],
                [w * (t === 0.5 ? 0.85 : 0.98), 0.15],
                [w * 0.6, 0.3],
              ],
              n,
              stone(1.25, chance(seed, i, 4)),
              { smooth: false },
            ),
          );
        }
    });
    const c = above.centre(y1),
      r = Math.min(above.a, above.b) * 0.3,
      H = y1 - y0;
    bar(s, c, add(c, [0, -H * 0.4, 0]), far ? 0.4 : 0.22, metal(0.8, 0.5));
    s.within(PLACE.at(c[0], y1 - H * 0.4 - r * 2, c[2]), () => {
      s.lathe(
        [
          [0, 0],
          [r * 0.45, r * 0.15],
          [r * 0.95, r * 0.8],
          [r, r * 1.3],
          [r * 0.6, r * 1.75],
          [0.2, r * 2.05],
        ],
        far ? 6 : 10,
        metal(0.95, chance(seed, 5)),
        { smooth: false },
      );
      for (let k = 0; k < 5; k++)
        s.within(PLACE.turn(((k + 0.5) * TAU) / 5), () => {
          const zz = r * 0.99;
          poly(
            s,
            [
              [-r * 0.2, r * 0.82, zz],
              [r * 0.2, r * 0.82, zz],
              [r * 0.2, r * 1.25, zz + 0.03],
              [-r * 0.2, r * 1.25, zz + 0.03],
            ],
            [KIND.lit, 1, chance(seed, k, 6)],
          );
        });
    });
    // braces that keep the pillars apart
    if (!far)
      for (let k = 0; k < 4; k++) {
        const [ax, az] = corners[k % 3],
          [bx, bz] = corners[(k + 1) % 3],
          t = 0.2 + chance(seed, k, 7) * 0.6,
          u = t + 0.2;
        if (chance(seed, k, 8) < L.age * 0.4) continue;
        bar(
          s,
          lerp(below.place(ax * below.a * 0.66, az * below.b * 0.66, y0), above.place(ax * above.a * 0.68, az * above.b * 0.68, y1), t),
          lerp(
            below.place(bx * below.a * 0.66, bz * below.b * 0.66, y0),
            above.place(bx * above.a * 0.68, bz * above.b * 0.68, y1),
            Math.min(0.95, u),
          ),
          0.3,
          metal(0.75, chance(seed, k, 9)),
        );
      }
  }
}

// ---------------------------------------------------------------- the tower: fittings
/** Bay windows are the biggest clusters of light on a wall, so the far build shows them too. */
function bayWindows(s, D, vols, facades, wounded, far) {
  if (D.organic > 0.6) return;
  const seed = D.seed,
    busy = D.dir + 0.3,
    count = 1 + Math.floor(chance(seed, 10, 100) * 2.6 * mix(0.55, 1.3, D.laws.density));
  for (let k = 0; k < count; k++) {
    const i = k === 0 ? Math.min(1, vols.length - 1) : Math.floor(chance(seed, k, 163) * vols.length),
      v = vols[i],
      rows = facades[i].rows,
      e = v.facing(busy + 0.9 - k * 1.9 + (chance(seed, k, 164) - 0.5));
    const floors = Math.min(rows.length - 2, 2 + Math.floor(chance(seed, k, 165) * 3)),
      at = 1 + Math.floor(chance(seed, k, 166) * (rows.length - 1 - floors));
    if (floors > 0 && v.edgeLength(e) > 2.6 && i !== D.voidAt && !(wounded && wounded(v.at(e, 0.5, rows[at].y0))))
      oriel(s, v, D, e, 0.5, rows[at].y0, floors, seed + 800 + k, far);
  }
}

/** What breaks the outline: decks thrown far out and arms for lifting, on different sides and heights. Far away too. */
function outriggers(s, D, vols, facades, far) {
  if (D.organic >= 0.6) return;
  const seed = D.seed,
    c = (k) => chance(seed, k, 100),
    busy = D.dir + 0.3,
    decks = Math.floor(c(11) * 2 + mix(0.3, 1.2, D.laws.density));
  for (let k = 0; k < decks; k++) {
    const i = Math.min(vols.length - 1, k === 0 ? 1 : Math.floor(chance(seed, k, 167) * vols.length)),
      v = vols[i],
      rows = facades[i].rows,
      row = rows[Math.floor((0.25 + 0.65 * chance(seed, k, 168)) * rows.length)];
    if (row && row.y0 > 8 && i !== D.voidAt)
      deck(
        s,
        v,
        D,
        v.facing(busy + (k % 2 ? 2.3 : -1.4)),
        row.y0 + 0.1,
        D.width * (0.16 + chance(seed, k, 169) * 0.16),
        seed + 900 + k,
        far,
      );
  }
  if (c(12) < 0.65) {
    const v = vols[vols.length - 1],
      y = v.y1 - 0.2,
      e = v.facing(D.dir + 3.6);
    jib(s, v.at(e, 0.5, y), v.normal(e, 0.5, y), D.width * (0.45 + c(13) * 0.45), seed + 950, D.laws.age, far);
  }
}

/** Everything small, gathered on one or two sides and one or two heights; the rest of the tower is left to rest. */
function fittings(s, D, vols, facades, wounded) {
  const L = D.laws,
    seed = D.seed,
    c = (k) => chance(seed, k, 100),
    built = 1 - D.organic * 0.8,
    dense = mix(0.55, 1.3, L.density),
    busy = D.dir + 0.3;
  const foot = vols[0];
  // ledges: a heavy one at every step of the mass, thin ones every few floors
  vols.forEach((v, i) => {
    if (i !== D.voidAt || D.voidAt < 0) cap(s, v, v.y1, stone(0.8, chance(seed, i, 101)), 0.02);
    band(
      s,
      v,
      v.y1 - 0.35,
      mix(0.45, 1, L.gravity) * (v.soft ? 0.7 : 1) * (1 - D.organic * 0.55),
      0.7,
      chance(seed, i, 102),
      seed + i,
      L.age * 0.4,
    );
    if (D.organic < 0.5 && (i === 0 || chance(seed, i, 162) < 0.6)) corbels(s, v, v.y1 - 0.7, mix(0.4, 0.8, L.gravity), seed + i, L.age);
    const rows = facades[i].rows,
      every = 3 + Math.floor(chance(seed, i, 103) * 3);
    for (let k = 1 + Math.floor(chance(seed, i, 104) * 2); k < rows.length - 1; k += every)
      band(s, v, rows[k].y0, 0.28, 0.32, chance(seed, i, 105), seed + i * 7 + k, L.age * 0.5);
  });
  band(s, foot, 0.4, 0.8, 1.6, c(1), seed, 0);
  // parapets of the roofs that the set-backs leave: rails a person could lean on
  for (let i = 0; i + 1 < vols.length; i++) {
    if (i === D.voidAt || chance(seed, i, 106) > built * 0.9) continue;
    const v = vols[i],
      first = v.facing(busy + i * 2.2),
      pts = [];
    for (let n = 0; n < Math.ceil(v.N * 0.55); n++) {
      const e = (first + n) % v.N,
        parts = Math.max(1, Math.round(v.edgeLength(e) / 1.6));
      for (let k = 0; k < parts; k++) pts.push(v.at(e, k / parts, v.y1 + 0.1, 0.3));
    }
    if (pts.length > 1) railing(s, pts, seed + i, L.age, metal(1.05, chance(seed, i, 107)));
  }
  // ribs: on corners when hard and strict, wandering when not; some run past the top
  const ribbed = Math.min(vols.length - 1, 1);
  vols.forEach((v, i) => {
    if (i === D.voidAt && D.voidAt >= 0) return;
    const all = i === ribbed,
      n = all ? 3 + Math.floor(chance(seed, i, 108) * 3) : Math.floor(chance(seed, i, 109) * 3);
    for (let k = 0; k < n; k++) {
      const angle = D.dir + 0.8 + (k * TAU) / Math.max(3, n) + (chance(seed, i, k, 110) - 0.5) * (1 - L.order),
        e = v.facing(angle),
        t = v.soft ? 0.5 : chance(seed, i, k, 111) < 0.5 ? 0.02 : 0.98;
      const short = chance(seed, i, k, 112) < L.age * 0.5;
      rib(
        s,
        v,
        e,
        t,
        v.y0,
        short ? mix(v.y0, v.y1, 0.4 + chance(seed, i, k, 113) * 0.4) : v.y1,
        mix(0.35, 0.95, L.gravity) * (all ? 1 : 0.6),
        mix(0.5, 1.15, L.gravity) * (all ? 1 : 0.7),
        chance(seed, i, k, 114),
        short ? 0 : Math.min(all ? 1 + chance(seed, i, k, 115) * 3 : 0.6, Math.max(0, D.height - v.y1 - 3)),
        short,
      );
    }
  });
  // props at the foot, unequal
  for (let k = 0; k < 2 + Math.floor(L.gravity * 3); k++)
    buttress(
      s,
      foot,
      foot.facing(D.dir + 1.3 + k * 1.9),
      0.15 + 0.7 * chance(seed, k, 116),
      foot.H * mix(0.45, 1, chance(seed, k, 117)),
      D.width * mix(0.06, 0.17, L.gravity) * (0.6 + chance(seed, k, 118) * 0.6),
      D.width * 0.11,
      chance(seed, k, 119),
    );
  // galleries
  const walks = 1 + Math.floor(c(2) * 2.4 * built + L.density * 0.8);
  for (let k = 0; k < walks; k++) {
    const i = k === 0 ? 1 : Math.floor(chance(seed, k, 120) * vols.length),
      v = vols[Math.min(i, vols.length - 1)],
      rows = facades[Math.min(i, vols.length - 1)].rows;
    const row = rows[Math.floor((0.2 + 0.7 * chance(seed, k, 121)) * rows.length)];
    if (row && row.y0 > 3.5)
      gallery(
        s,
        v,
        D,
        row.y0 + 0.1,
        v.facing(busy + (chance(seed, k, 122) - 0.5) * 2),
        Math.max(1, Math.round(v.N * (0.2 + chance(seed, k, 123) * 0.3))),
        1.1 + chance(seed, k, 124) * 0.9,
        seed + 200 + k,
      );
  }
  // stair and pipes crowd the busy side
  if (c(3) < built) {
    const v = vols[0];
    stair(s, v, D, v.facing(busy), v.y0 + 0.2, v.y1, seed + 7);
    if (vols[1] && D.voidAt !== 1 && c(4) < 0.75)
      stair(s, vols[1], D, vols[1].facing(busy + 0.2), vols[1].y0, vols[1].y0 + vols[1].H * (0.4 + c(5) * 0.5), seed + 8);
  }
  const bunches = Math.round((1.2 + c(6) * 2) * dense * built);
  for (let k = 0; k < bunches; k++) {
    const i = Math.floor(chance(seed, k, 125) * Math.min(3, vols.length)),
      v = vols[i],
      angle = busy + (k % 2 ? -1.6 : 0.5) + (chance(seed, k, 126) - 0.5);
    risers(s, v, D, v.facing(angle), seed + 300 + k, v.y0, v.y1 - 0.6);
  }
  // later additions: shacks on struts, tanks on the steps of the mass, balconies in a cluster
  const shacks = Math.round((1 + c(7) * 3.5) * dense * built);
  for (let k = 0; k < shacks; k++) {
    const i = k === 0 ? 0 : Math.floor(chance(seed, k, 127) * vols.length),
      v = vols[i],
      rows = facades[i].rows,
      row = k === 0 ? rows[0] : rows[Math.floor(chance(seed, k, 128) * rows.length)];
    if (row && i !== D.voidAt + (D.voidAt < 0 ? 0 : 100))
      shack(s, v, D, v.facing(busy + (chance(seed, k, 129) - 0.5) * 4), 0.2 + chance(seed, k, 130) * 0.6, row.y0 + 0.05, seed + 400 + k);
  }
  for (let i = 0; i + 1 < vols.length; i++) {
    const v = vols[i],
      w = vols[i + 1],
      step = Math.min(v.a - w.a, v.b - w.b);
    if (i === D.voidAt || chance(seed, i, 131) > 0.75 * built + 0.1) continue;
    const e = v.facing(Math.atan2(v.x - w.x, v.z - w.z) + (chance(seed, i, 132) - 0.5)),
      radius = clamp(step * 0.9 + 0.5, 0.8, 2.2),
      p = v.at(e, 0.3 + chance(seed, i, 133) * 0.4, v.y1 + 0.15, -radius * 0.8);
    tank(s, p, radius, radius * (1 + chance(seed, i, 134) * 1.3), seed + 500 + i);
  }
  const nest = vols[Math.min(1, vols.length - 1)],
    nestFace = facades[Math.min(1, vols.length - 1)],
    lofts = Math.round((3 + c(8) * 8) * dense * built),
    side = nest.facing(busy - 0.9);
  for (let k = 0; k < lofts; k++) {
    const row = nestFace.rows[Math.floor((0.05 + chance(seed, k, 135) ** 1.6 * 0.8) * nestFace.rows.length)],
      e = chance(seed, k, 136) < 0.75 ? side : Math.floor(chance(seed, k, 137) * nest.N),
      edge = nestFace.edges[e];
    if (!row || !edge.count || D.voidAt === 1) continue;
    const bay = Math.floor(chance(seed, k, 138) * edge.count),
      t = (bay + 0.5) / edge.count;
    if (!wounded || !wounded(nest.at(e, t, row.y0 + 1))) balcony(s, nest, D, e, t, row.y0 + 0.15, seed + 600 + k);
  }
  bayWindows(s, D, vols, facades, wounded, false);
  outriggers(s, D, vols, facades, false);
  // doors on the ground and on the roofs: the measure of a person
  door(s, foot, foot.facing(busy + 0.9), 0.5, 0, seed + 1);
  door(s, foot, foot.facing(busy - 2.2), 0.35, 0, seed + 2, false);
  for (let i = 1; i < vols.length; i++)
    if (i !== D.voidAt + 1 || D.voidAt < 0)
      if (chance(seed, i, 139) < 0.8 * built)
        door(
          s,
          vols[i],
          vols[i].facing(busy + i),
          0.3 + chance(seed, i, 140) * 0.4,
          vols[i].y0 + 0.1,
          seed + 3 + i,
          chance(seed, i, 141) < 0.5,
        );
  // cables: from the steps of the mass down and across, sagging
  const lines = Math.round((2 + c(9) * 6) * dense * mix(0.6, 1.3, L.restlessness));
  for (let k = 0; k < lines; k++) {
    const i = 1 + Math.floor(chance(seed, k, 142) * (vols.length - 1)),
      v = vols[Math.min(i, vols.length - 1)],
      a = v.at(
        v.facing(busy + (chance(seed, k, 143) - 0.5) * 3),
        chance(seed, k, 144),
        mix(v.y0, v.y1, 0.3 + chance(seed, k, 145) * 0.7),
        0.2,
      );
    const down = chance(seed, k, 146),
      low = vols[down < 0.5 ? 0 : Math.max(0, i - 1)],
      b =
        down < 0.3
          ? add(a, [(chance(seed, k, 147) - 0.5) * D.width * 1.3, -a[1], (chance(seed, k, 148) - 0.5) * D.width * 1.3])
          : low.at(low.facing(busy + (chance(seed, k, 149) - 0.5) * 4), chance(seed, k, 150), low.y1 - 0.4, 0.5);
    if (chance(seed, k, 151) < L.age * 0.35)
      cable(s, a, add(a, [0.4, -Math.min(a[1] - 0.2, 3 + chance(seed, k, 152) * 9), 0.3]), 0.2, 0.06, metal(0.55, 0.3), 3);
    else cable(s, a, b, 1 + chance(seed, k, 153) * 3, 0.06 + chance(seed, k, 154) * 0.07, metal(0.55, chance(seed, k, 155)), 3);
  }
  // life in the cracks: by growth, and where it is wet and old
  const life = Math.round(clamp(L.growth * 0.5 + L.wetness * L.age * 1.2 - 0.15) * 34);
  for (let k = 0; k < life; k++) {
    const i = Math.floor(chance(seed, k, 156) ** 1.4 * vols.length),
      v = vols[i],
      e = v.facing(D.dir - 1 + (chance(seed, k, 157) - 0.5) * 3.5),
      t = chance(seed, k, 158),
      y = k % 3 ? v.y1 - 0.1 : mix(v.y0, v.y1, chance(seed, k, 159));
    tuft(s, v.at(e, t, y, k % 3 ? 0.55 : 0.05), v.normal(e, t, y), 0.7 + chance(seed, k, 160) * 1.3, seed + 700 + k, 0.75);
  }
}

/**
 * The far wall: a shell with few faces, and every lived-in window of the true wall as one quad. The windows are placed by the
 * true volume (v), never by the shell, which has fewer edges; on swollen walls they stand a little proud so that none is swallowed.
 */
function farWalls(s, v, f, D, key, style, spec = null) {
  const bumpy = spec && (spec.flutes > 0.01 || spec.swell > 0.01),
    shell = spec && (v.N > 8 || bumpy) ? volume({ ...spec, steps: 1, soft: false }) : v,
    rings = bumpy ? 2 : 1;
  for (let j = 0; j < rings; j++)
    for (let e = 0; e < shell.N; e++) {
      const y0 = mix(shell.y0, shell.y1, j / rings),
        y1 = mix(shell.y0, shell.y1, (j + 1) / rings);
      poly(s, [shell.at(e, 0, y0), shell.at(e, 1, y0), shell.at(e, 1, y1), shell.at(e, 0, y1)], stone(0.85, chance(D.seed, key, e, 3)));
    }
  for (const w of f.windows) {
    if (!w.lit) continue;
    const count = f.edges[w.e].count,
      t0 = w.k / count,
      t1 = (w.k + 1) / count,
      o = cut(D, w, key, v.edgeLength(w.e) / count, w.row.y1 - w.row.y0, style);
    const P = (x, y) => v.at(w.e, mix(t0, t1, x), mix(w.row.y0, w.row.y1, y), bumpy ? 0.55 : 0.12);
    poly(s, [P(o.x0, o.y0), P(o.x1, o.y0), P(o.x1, o.y1), P(o.x0, o.y1)], [KIND.lit, 1, w.luck]);
  }
  return shell;
}

/** Only so many windows can burn: the same ones near and far. */
function ration(list, most) {
  const lit = list.flatMap((f) => f.windows.filter((w) => w.lit));
  if (lit.length <= most) return;
  lit.sort((a, b) => a.luck - b.luck);
  const keep = most / lit.length;
  lit.forEach((w, i) => {
    w.lit = (i * keep) % 1 < keep;
  });
}

/** The lesser mass at the side: its own floors, its own roof, and walks across to the great one. */
function wing(s, D, far, wounded) {
  if (!D.wing) return;
  const L = D.laws,
    seed = D.seed + 5,
    v = volume(D.wing),
    f = facade(v, D, 500, { blank: 0.2, floor: D.floor * 0.86, tall: 0.3 }),
    m = Math.min(v.a, v.b);
  ration([f], 45);
  if (far) farWalls(s, v, f, D, 500, D.style, D.wing);
  else {
    if (walls(s, v, f, D, 500, D.style, wounded)) skeleton(s, v, f, D, 500, wounded);
    band(s, v, v.y1 - 0.3, 0.55, 0.65, chance(seed, 1), seed, L.age * 0.35);
    if (D.organic < 0.5) corbels(s, v, v.y1 - 0.6, 0.45, seed, L.age);
    for (let k = 1; k < f.rows.length - 1; k += 4) band(s, v, f.rows[k].y0, 0.22, 0.3, chance(seed, 2), seed + k, L.age * 0.5);
    risers(s, v, D, v.facing(D.dir + D.wing.turn + 6), seed + 3, 0, v.y1);
    const face = v.facing(D.dir + D.wing.turn - 0.6);
    for (let k = 0; k < 4; k++) {
      const row = f.rows[Math.floor(chance(seed, k, 10) * f.rows.length)];
      balcony(s, v, D, face, 0.5, row.y0 + 0.15, seed + 20 + k);
    }
    if (D.organic < 0.5 && chance(seed, 11) < 0.6) stair(s, v, D, v.facing(D.dir + D.wing.turn + 0.9), 0.2, v.y1, seed + 30);
    if (D.organic < 0.6 && f.rows.length > 4 && v.edgeLength(face) > 2.6)
      oriel(s, v, D, v.facing(D.dir + D.wing.turn + 0.3), 0.5, f.rows[f.rows.length - 4].y0, 3, seed + 31);
    for (const k of [0.45, 1]) {
      const y = v.y1 * k - 0.2,
        c = v.centre(y),
        to = [D.vols[0].x, y + 0.6, D.vols[0].z],
        a = lerp(c, to, 0.35),
        b = lerp(c, to, 0.75);
      bar(s, a, b, 1.1, metal(0.8, chance(seed, 4)), 0.3);
      bar(s, add(a, [0, -2.4, 0]), b, 0.3, metal(0.6, 0.4));
    }
  }
  cap(s, v, v.y1, stone(0.75, chance(seed, 5)), 0, null, true, far ? 99 : 2.4);
  const top = v.centre(v.y1),
    pick = chance(seed, 6);
  if (pick < 0.4) tank(s, top, m * 0.7, m * 1.2, seed + 7, far ? 6 : 14);
  else {
    const h = m * (D.organic > 0.5 ? 2.4 : pick < 0.7 ? 1.7 : 0.9);
    s.within(PLACE.turn(Math.PI / 4, ...top), () =>
      s.lathe(
        pick < 0.7
          ? [
              [m * 1.3, 0],
              [m * 0.55, h * 0.45],
              [0, h],
            ]
          : [
              [m * 1.25, 0],
              [m * 1.05, h * 0.7],
              [0, h],
            ],
        far ? 5 : 8,
        metal(0.95, chance(seed, 8)),
        { smooth: false },
      ),
    );
    if (!far) mast(s, add(top, [m * 0.4, h * 0.4, 0]), h * 1.3, seed + 9, L.age);
  }
}

/** The masses of a design and their faces. Both details ask here, so the same windows burn in both. */
function masses(D) {
  const L = D.laws,
    vols = D.vols.map((spec) => volume(spec));
  const facades = vols.map((v, i) =>
    facade(v, D, i + 1, { blank: mix(0.34, 0.14, L.density), tall: i === 0 ? 0.6 : i === 1 ? 0.12 : 0.2 }),
  );
  ration(facades, D.lamps ?? 148);
  return { vols, facades };
}

/** Builds a designed tower into s. */
function raise(s, D, far) {
  const L = D.laws,
    { vols, facades } = masses(D);
  if (far) {
    vols.forEach((v, i) =>
      cap(s, farWalls(s, v, facades[i], D, i + 1, D.style, D.vols[i]), v.y1, stone(0.8, chance(D.seed, i, 101)), 0, null, true, 99),
    );
    bayWindows(s, D, vols, facades, null, true);
    outriggers(s, D, vols, facades, true);
    // the few things that change the outline
    const rv = vols[Math.min(1, vols.length - 1)];
    for (let k = 0; k < 3; k++)
      bar(
        s,
        rv.at(rv.facing(D.dir + 0.8 + k * 2.1), rv.soft ? 0.5 : 0.02, rv.y0, 0.4),
        rv.at(rv.facing(D.dir + 0.8 + k * 2.1), rv.soft ? 0.5 : 0.02, rv.y1 + 1.5, 0.3),
        0.8,
        stone(1.1, chance(D.seed, k, 114)),
      );
    feature(s, D, vols, true);
    crown(s, D, true);
    wing(s, D, true, null);
    limbs(s, D, vols, true);
    return;
  }
  const wounded = wounds(D, vols);
  vols.forEach((v, i) => {
    const broke = walls(s, v, facades[i], D, i + 1, D.style, wounded);
    if (broke) skeleton(s, v, facades[i], D, i + 1, wounded);
  });
  fittings(s, D, vols, facades, wounded);
  feature(s, D, vols, false);
  crown(s, D, false);
  wing(s, D, false, wounded);
  limbs(s, D, vols, false);
}

/**
 * One tower standing at the origin. detail 1 is for near, detail 0 for far (same outline, same lights).
 * height includes the masts; width is the footprint of the lowest mass (props, rings and walks reach a little past it).
 */
export function tower(r, laws, { height = 60, width = 18, detail = 1 } = {}) {
  const s = new Shape(),
    D = design(r, laws, height, width);
  raise(s, D, detail < 0.5);
  return s.finish();
}

// ---------------------------------------------------------------- houses that stand on decks
/** A narrow house: walls, a pitched roof with one eave longer, windows on both long sides, a chimney. Ridge along z. */
function cottage(s, x, y, z, w, h, d, seed, far) {
  const c = (k) => chance(seed, k),
    wall = c(1) < 0.5 ? stone(0.9, c(2)) : metal(0.85, c(2)),
    roof = metal(1.15, c(3)),
    rise = w * (0.35 + c(4) * 0.5),
    ridge = (c(5) - 0.5) * w * 0.5;
  const P = (px, py, pz) => [x + px, y + py, z + pz],
    a = w / 2,
    b = d / 2;
  poly(s, [P(a, 0, b), P(a, 0, -b), P(a, h, -b), P(a, h, b)], wall);
  poly(s, [P(-a, 0, -b), P(-a, 0, b), P(-a, h, b), P(-a, h, -b)], wall);
  poly(s, [P(-a, 0, b), P(a, 0, b), P(a, h, b), P(ridge, h + rise, b), P(-a, h, b)], wall);
  poly(s, [P(a, 0, -b), P(-a, 0, -b), P(-a, h, -b), P(ridge, h + rise, -b), P(a, h, -b)], wall);
  poly(s, [P(a + 0.3, h - 0.15, b + 0.3), P(a + 0.3, h - 0.15, -b - 0.3), P(ridge, h + rise, -b - 0.3), P(ridge, h + rise, b + 0.3)], roof);
  poly(
    s,
    [P(-a - 0.3, h - 0.15, -b - 0.3), P(-a - 0.3, h - 0.15, b + 0.3), P(ridge, h + rise, b + 0.3), P(ridge, h + rise, -b - 0.3)],
    roof,
  );
  const count = Math.max(1, Math.floor(d / 1.5)),
    floors = Math.max(1, Math.floor(h / 2.3));
  for (let j = 0; j < floors; j++)
    for (let k = 0; k < count; k++)
      for (const side of [-1, 1]) {
        const zz = -b + (d * (k + 0.5)) / count,
          yy = 0.8 + j * 2.3,
          xx = side * (a + 0.03),
          lit = c(10 + j * 20 + k * 2 + side) < 0.55;
        if (far && !lit) continue;
        const q = [
          P(xx, yy, zz + 0.35 * side),
          P(xx, yy, zz - 0.35 * side),
          P(xx, yy + 0.95, zz - 0.35 * side),
          P(xx, yy + 0.95, zz + 0.35 * side),
        ];
        poly(s, q, [lit ? KIND.lit : KIND.glass, 1, c(30 + j * 20 + k * 2 + side)]);
        if (!far) {
          bar(s, P(xx + side * 0.04, yy - 0.06, zz - 0.45), P(xx + side * 0.04, yy - 0.06, zz + 0.45), 0.1, stone(1.2, c(2)));
          bar(s, P(xx + side * 0.04, yy, zz), P(xx + side * 0.04, yy + 0.95, zz), 0.06, metal(0.8, c(2)));
        }
      }
  if (!far) bar(s, P(ridge - w * 0.18, h + rise * 0.3, b * 0.4), P(ridge - w * 0.18, h + rise + 0.9, b * 0.4), 0.35, stone(0.8, c(6)));
}

// ---------------------------------------------------------------- bridge
/**
 * A crossing along z from the origin to z = length. The deck's walking surface is at y = 0; piers and arches hang below it,
 * masts and cables rise above. Heavy laws give deep stone arches, light ones thin spans hung from masts.
 */
export function bridge(r, laws, { length = 50, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    seed = r.int(1, 1e9),
    far = detail < 0.5,
    c = (...k) => chance(seed, ...k);
  const wide = mix(3.6, 6.5, L.scale * 0.6 + L.density * 0.4) * r.in(0.9, 1.1),
    organic = smooth(0.35, 0.85, L.growth),
    heavy = L.gravity,
    half = wide / 2;
  // unequal spans, from the lengths of a few piers
  const spans = clamp(Math.round(length / mix(24, 14, heavy)), 1, 8),
    weights = Array.from({ length: spans }, () => 1 + r.in(-0.45, 0.6) * (1.2 - L.order));
  const total = weights.reduce((a, b) => a + b, 0),
    at = [0];
  for (const w of weights) at.push(at[at.length - 1] + (w / total) * length);
  const depth = mix(2.2, 9, heavy) * r.in(0.85, 1.2),
    pier = mix(0.9, 2.6, heavy),
    sag = organic * r.in(0.3, 1);
  const deckY = (z) => -sag * Math.sin((z / length) * Math.PI) * 1.6 + organic * 0.4 * wander(z * 0.2, seed % 97);
  const under = (z) => {
    let i = 0;
    while (i < spans - 1 && z > at[i + 1]) i++;
    const q = clamp((z - at[i]) / (at[i + 1] - at[i]), 0, 1) * 2 - 1,
      round = Math.sqrt(Math.max(0, 1 - q * q)),
      pointed = 1 - Math.pow(Math.abs(q), 1.6);
    return deckY(z) - 0.9 - depth * (1 - mix(round, pointed, L.hardness)) - organic * 0.8 * Math.max(0, wander(z * 0.35, 5));
  };
  const gap = L.age > 0.6 ? at[Math.floor(c(1) * spans)] + (at[1] - at[0]) * 0.5 : -100,
    holed = (z) => Math.abs(z - gap) < (L.age - 0.6) * 5;
  const slab = far ? length / 8 : 1.6,
    pieces = Math.max(2, Math.round(length / slab));
  for (let k = 0; k < pieces; k++) {
    const z0 = (length * k) / pieces,
      z1 = (length * (k + 1)) / pieces,
      y0 = deckY(z0),
      y1 = deckY(z1),
      luck = c(k, 2),
      broken = holed((z0 + z1) / 2),
      x0 = broken ? -half * (0.1 + c(k, 3) * 0.6) : half;
    for (const [xa, xb] of broken ? [[-half, x0]] : [[-half, half]]) {
      poly(
        s,
        [
          [xa, y0, z1 - 0.04],
          [xb, y0, z1 - 0.04],
          [xb, y0, z0],
          [xa, y0, z0],
        ].map((p, i) => (i < 2 ? [p[0], y1, p[2]] : p)),
        stone(1, luck),
      );
      poly(
        s,
        [
          [xa, y0 - 0.5, z0],
          [xb, y0 - 0.5, z0],
          [xb, y1 - 0.5, z1],
          [xa, y1 - 0.5, z1],
        ],
        stone(0.3, luck),
      );
    }
    for (const side of broken ? [-1] : [-1, 1]) {
      // the thick edge of the deck, with a lip that catches light
      const x = side * half,
        face = [
          [x, y0 - 0.85, z0],
          [x, y1 - 0.85, z1],
          [x, y1, z1],
          [x, y0, z0],
        ];
      poly(s, side > 0 ? [face[1], face[0], face[3], face[2]] : face, stone(0.9, c(k, 4)));
      if (far) continue;
      bar(s, [x + side * 0.12, y0 - 0.06, z0], [x + side * 0.12, y1 - 0.06, z1], 0.3, stone(1.3, c(k, 5)), 0.2);
      bar(s, [x - side * 0.1, y0 - 1.1, z0 + 0.3], [x - side * 0.1, y0 - 0.5, z0 + 0.3], 0.35, stone(0.55, c(k, 6)));
      railing(
        s,
        [
          [x - side * 0.15, y0, z0],
          [x - side * 0.15, y1, z1],
        ],
        seed + k * 3 + side,
        L.age,
        metal(1.05, c(k, 7)),
      );
    }
  }
  // below: arches following the springing line, with posts up to the deck where they are deep
  const ribs = far ? Math.max(12, spans * 5) : Math.max(24, Math.round(length / 1.3));
  for (const x of [-half * 0.82, half * 0.82]) {
    const t = x < 0 ? 0.65 : 1;
    for (let k = 0; k < ribs; k++) {
      const z0 = (length * k) / ribs,
        z1 = (length * (k + 1)) / ribs,
        u0 = under(z0 + 1e-3),
        u1 = under(z1 - 1e-3),
        zm = (z0 + z1) / 2;
      if (holed(zm) && x > 0) continue;
      const thick = mix(0.45, 1.5, heavy) * t,
        a = [x, u0, z0],
        b = [x, u1, z1];
      if (far) {
        bar(s, a, b, 0.7, stone(0.8, c(k, 8)), thick);
        continue;
      }
      // grown, the arch is a bone: round, knotted, never the same thickness twice
      if (organic > 0.35)
        s.tube(
          [a, lerp(a, b, 0.5), b],
          [thick * 0.5, thick * (0.5 + organic * 0.3 * Math.sin(k * 1.9)), thick * 0.5],
          7,
          stone(k % 2 ? 0.95 : 0.85, c(k, 8)),
        );
      else bar(s, a, b, mix(0.6, 1.2, heavy), stone(k % 2 ? 0.95 : 0.85, c(k, x > 0 ? 8 : 9)), thick);
      // spandrel: solid masonry when heavy, slender struts when light
      if (heavy > 0.55 && u0 > deckY(z0) - depth * 0.55)
        poly(
          s,
          x > 0 ? [b, a, [x, deckY(z0) - 0.8, z0], [x, deckY(z1) - 0.8, z1]] : [a, b, [x, deckY(z1) - 0.8, z1], [x, deckY(z0) - 0.8, z0]],
          stone(0.6, c(k, 10)),
        );
      else if (k % 2 === 0 && c(k, x > 0 ? 11 : 12) > L.age * 0.25) {
        bar(s, a, [x, deckY(z0) - 0.8, z0], 0.22, metal(0.8, c(k, 13)));
        if (L.hardness > 0.45) bar(s, a, [x, deckY(z1) - 0.8, (length * Math.min(ribs, k + 2)) / ribs], 0.15, metal(0.7, c(k, 14)));
      }
    }
  }
  // piers, each different, standing far below
  const lamps = [];
  for (let i = 0; i <= spans; i++) {
    const z = at[i],
      y = deckY(z),
      foot = y - 0.9 - depth - mix(1.5, 5, c(i, 15)),
      w = pier * (0.7 + c(i, 16) * 0.7),
      lum = c(i, 17);
    const v = volume({
      x: 0,
      z,
      y0: foot,
      y1: y - 0.55,
      a: half * (0.85 + c(i, 18) * 0.25),
      b: w / 2,
      radius: w * mix(0.48, 0.08, L.hardness),
      steps: far ? 1 : 2,
      taper: -0.0,
      soft: L.hardness < 0.4,
      flutes: organic * 0.2,
      phase: i,
    });
    for (let e = 0; e < v.N; e++)
      poly(s, [v.at(e, 0, v.y0, 0.4), v.at(e, 1, v.y0, 0.4), v.at(e, 1, v.y1), v.at(e, 0, v.y1)], stone(0.9, lum));
    cap(s, v, v.y0 + 0.01, stone(0.3, lum), -0.4, null, false);
    if (!far) {
      band(s, v, y - depth - 0.9, 0.35, 0.6, c(i, 19), seed + i, L.age * 0.3);
      band(s, v, y - 1.2, 0.25, 0.4, c(i, 20), seed + i + 1, L.age * 0.3);
    }
    // lamp posts stand over some piers, on alternating sides, never a mirrored pair
    if (i === spans || c(i, 21) < 0.75) lamps.push([z, i % 2 ? 1 : -1, c(i, 22)]);
    if (!far && L.growth + L.wetness * L.age > 0.8 && c(i, 23) < 0.7)
      tuft(s, [c(i, 24) < 0.5 ? -half : half, y - 0.6, z + w / 2], [c(i, 24) < 0.5 ? -1 : 1, 0, 0], 1.1, seed + 40 + i, 0.9);
  }
  for (const [z0, side, luck] of lamps) {
    const z = clamp(z0, 0.3, length - 0.3),
      lean = (c(Math.round(z), 25) - 0.5) * L.age * 1.2,
      y = deckY(z),
      x = side * (half - 0.35),
      top = [x + lean, y + 3.6, z];
    bar(s, [x, y, z], top, 0.16, metal(0.9, luck));
    bar(s, top, [x + lean - side * 0.7, y + 3.75, z], 0.1, metal(0.9, luck));
    block(s, [x + lean - side * 0.7, y + 3.3, z - 0.18], [1, 0, 0], UP, [0, 0, 1], 0.36, 0.45, 0.36, [KIND.lamp, 1, luck], far ? 'b' : '');
    if (!far) block(s, [x + lean - side * 0.7, y + 3.75, z - 0.28], [1, 0, 0], UP, [0, 0, 1], 0.56, 0.12, 0.56, metal(1.2, luck), '');
  }
  // houses crowd one end and thin out, standing half over the edge on struts: somebody lives on this crossing
  const homes = 1 + Math.floor(c(26) * 2 + L.density * 2.5),
    end = c(27) < 0.5 ? 0.22 : 0.72;
  for (let k = 0; k < homes; k++) {
    const z = clamp(length * (end + (c(k, 28) - 0.5) * 0.3), 3, length - 3),
      side = k % 2 ? -1 : 1,
      w = 2 + c(k, 29) * 1.2,
      h = 2.4 + c(k, 30) ** 2 * 4,
      d = 2.2 + c(k, 31) * 2.4;
    if (holed(z)) continue;
    const x = side * (half + w * 0.28),
      y = deckY(z);
    cottage(s, x, y, z, w, h, d, seed + 500 + k, far);
    if (!far) {
      block(s, [x, y - 0.25, z - d / 2 - 0.2], [1, 0, 0], UP, [0, 0, 1], w + 0.3, 0.25, d + 0.4, metal(0.7, c(k, 32)), '');
      for (const dz of [-d * 0.4, d * 0.4])
        bar(s, [x + side * w * 0.4, y - 0.2, z + dz], [side * half * 0.7, y - 2.4, z + dz], 0.22, metal(0.7, 0.4));
    }
  }
  // and one or two cabins slung underneath
  for (let k = 0; k < (c(33) < 0.6 ? 1 : 2); k++) {
    const z = length * (0.2 + 0.6 * c(k, 34)),
      side = c(k, 35) < 0.5 ? -1 : 1;
    hung(
      s,
      { lived: 0.5 },
      [side * half * 0.8, deckY(z) - 0.7, z],
      [side, 0, 0],
      1.6,
      2.5 + c(k, 36) * 5,
      2 + c(k, 37),
      seed + 600 + k,
      far,
    );
  }
  // light bridges hang from masts: one tall, one short, never a matching pair
  const hang = 1 - smooth(0.3, 0.75, heavy);
  if (hang > 0.05) {
    const tall = mix(5, Math.min(24, length * 0.34), hang) * r.in(0.85, 1.15),
      masts = [
        [length * r.in(0.26, 0.38), tall, -1],
        [length * r.in(0.7, 0.85), tall * r.in(0.45, 0.65), 1],
      ];
    for (const [i, [z, h, side]] of masts.entries()) {
      const y = deckY(z),
        x = side * (half + 0.45),
        top = [x + side * h * 0.05 * (1 - L.order), y + h, z];
      for (const dz of [-1, 1]) bar(s, [x, y - 2.5, z + dz * h * 0.09], top, far ? 0.55 : 0.42, metal(0.95, c(i, 32)));
      bar(s, [x, y - 1.4, z], [-side * half * 0.5, y - 1.4, z], 0.4, metal(0.6, c(i, 33)));
      if (!far)
        for (let k = 1; k < 4; k++)
          bar(
            s,
            [x, y - 2.5 + ((h + 2.5) * k) / 4, z - h * 0.09 * (1 - k / 4)],
            [x, y - 2.5 + ((h + 2.5) * k) / 4, z + h * 0.09 * (1 - k / 4)],
            0.18,
            metal(0.8, c(i, 34)),
          );
      block(s, add(top, [0, 0, -0.2]), [1, 0, 0], UP, [0, 0, 1], 0.4, 0.5, 0.4, [KIND.lamp, 1, c(i, 35)], 'b');
      const stays = far ? 3 : 6;
      for (let k = 1; k <= stays; k++)
        for (const dz of [-1, 1]) {
          const zz = z + ((dz * k) / stays) * h * 1.25;
          if (zz < 0 || zz > length || (!far && c(i, k, dz + 2) < L.age * 0.3)) continue;
          cable(
            s,
            along(top, [0, -1, 0], (stays - k) * 0.25),
            [side * (half + 0.2), deckY(zz) - 0.2, zz],
            far ? 0 : 0.25,
            far ? 0.12 : 0.055,
            metal(0.7, c(i, 36)),
            3,
          );
        }
    }
  }
  if (!far) {
    // things slung under the deck: pipes that sag between brackets, and loose wires
    for (let p = 0; p < 2; p++) {
      const x = half * (p ? 0.45 : 0.22),
        pts = [];
      for (let k = 0; k <= pieces; k += 2) pts.push([x, deckY((length * k) / pieces) - 0.85 - (k % 4 ? 0.12 : 0), (length * k) / pieces]);
      s.tube(pts, p ? 0.16 : 0.28, 6, metal(0.9, c(p, 37)));
    }
    for (let k = 0; k < 5 * (0.5 + L.density); k++) {
      const z = c(k, 38) * (length - 9),
        side = c(k, 39) < 0.5 ? -1 : 1,
        y = deckY(z);
      cable(
        s,
        [side * half, y - 0.6, z],
        [side * half, y - 0.6, z + 3 + c(k, 40) * 6],
        0.8 + c(k, 41) * 2.5,
        0.05,
        metal(0.5, c(k, 42)),
        3,
      );
    }
  }
  return s.finish();
}

// ---------------------------------------------------------------- gate
/**
 * A way through, standing on y = 0 and crossed along z. Two legs that are not alike carry a lopsided span.
 * width and height are the outer size; the clear way is about 0.5 of the width and 0.55 of the height, a little off centre.
 */
export function gate(r, laws, { width = 40, height = 45, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    far = detail < 0.5,
    organic = smooth(0.3, 0.9, L.growth),
    side = r.side(),
    seed = r.int(1, 1e9),
    c = (...k) => chance(seed, ...k);
  const big = width * r.in(0.23, 0.27),
    small = width * r.in(0.13, 0.17);
  const legs = [
    { x: -side * (width / 2 - big / 2), w: big, h: height * r.in(0.88, 0.98), z: 0 },
    { x: side * (width / 2 - small / 2), w: small, h: height * r.in(0.66, 0.76), z: r.in(-1.5, 1.5) },
  ];
  // legs are towers of their own, with their own dice, standing where we put them
  const made = legs.map((leg) => ({
    ...leg,
    D: design(dice(r.int(1, 1e9)), { ...L, age: clamp(L.age * 0.85) }, leg.h, leg.w, { plain: true }),
  }));
  for (const leg of made) {
    leg.D.crown.masts = 1;
    leg.D.crown.fins = Math.min(leg.D.crown.fins, 1);
    leg.D.lived *= 0.8;
    s.within(PLACE.at(leg.x, 0, leg.z), () => raise(s, leg.D, far));
  }
  // the span: from high on the big leg down to lower on the small one
  const y0 = height * r.in(0.7, 0.76),
    y1 = height * r.in(0.6, 0.66),
    x0 = made[0].x,
    x1 = made[1].x,
    sag = -height * r.in(0.02, 0.1) * (1 - 2 * L.gravity * 0.3),
    rise = height * mix(0.1, 0.03, organic);
  // three tempers of crossing: an arch, a flat heavy beam on knee braces, or two arms that no longer meet
  const temper = r.pick({
      arch: 0.6 + (1 - L.hardness) * 0.4,
      beam: 0.15 + L.order * L.hardness,
      parted: 0.1 + L.age * 0.6 + (1 - L.order) * 0.2,
    }),
    parted = temper === 'parted';
  const at = r.in(0.4, 0.62),
    half = parted ? 0.07 + L.age * 0.08 : 0,
    droop = parted ? (t) => -height * 0.07 * Math.max(0, 1 - Math.abs(t - at) * 3) ** 2 * (t > at ? 1.5 : 0.6) : () => 0;
  const upper = (t) => [
    mix(x0, x1, t),
    mix(y0, y1, t) + (temper === 'beam' ? 0 : Math.sin(Math.PI * t) * rise * (1 - L.hardness * 0.7)) + droop(t),
    mix(made[0].z, made[1].z, t),
  ];
  const lower = (t) => {
    const p = upper(t),
      q = 2 * t - 1,
      arch = mix(Math.sqrt(Math.max(0, 1 - q * q * 0.98)), 1 - Math.abs(q) ** 1.4, L.hardness);
    const sink = temper === 'beam' ? Math.max(0, Math.abs(q) - 0.55) * height * 0.3 : (1 - arch) * height * 0.13;
    return [p[0], p[1] - mix(3, 4.5, L.gravity) - sink - organic * wander(t * 7, 3), p[2]];
  };
  const deep = Math.min(small * 0.6, 6),
    n = far ? 12 : 30;
  for (let k = 0; k < n; k++) {
    const t0 = k / n,
      t1 = (k + 1) / n,
      mid = (t0 + t1) / 2,
      luck = c(Math.floor(k / 3), 2);
    if (Math.abs(mid - at) < half) continue;
    const torn = parted && Math.abs(mid - at) < half + 1.5 / n;
    for (const f of [-1, 1]) {
      const z = (f * deep) / 2,
        P = (p) => add(p, [0, 0, z]);
      if (organic > 0.4) {
        // grown: two swollen limbs and the sinews between them
        const knot = (q) => (far ? 0.8 : 0.55) + organic * 0.45 * Math.abs(Math.sin(q * 17 + f));
        s.tube([P(upper(t0)), P(upper(t1))], [knot(t0), knot(t1)], far ? 4 : 9, stone(1.05, luck));
        s.tube([P(lower(t0)), P(lower(t1))], [knot(t0) * 1.3, knot(t1) * 1.3], far ? 4 : 9, stone(0.9, luck));
        if (k % (far ? 3 : 2) === 0)
          s.tube(
            [P(upper(t0)), add(lerp(P(upper(t0)), P(lower(t1)), 0.5), [0, 0, f * 0.5]), P(lower(t1))],
            [0.45, 0.18, 0.55],
            far ? 3 : 7,
            stone(0.85, c(k, 3)),
          );
      } else {
        bar(s, P(upper(t0)), P(upper(t1)), far ? 1.3 : 1.1, stone(1.1, luck), far ? 1.3 : 0.9);
        bar(s, P(lower(t0)), P(lower(t1)), far ? 1.2 : 1, stone(0.9, luck), mix(0.8, 1.8, L.gravity));
        if (k % (far ? 2 : 3) === 0 || torn) bar(s, P(upper(t0)), P(lower(t0)), far ? 0.6 : 0.5, metal(0.85, c(k, 3)));
        if (!far && c(k, f + 5) > L.age * 0.3)
          bar(s, P(k % 6 < 3 ? upper(t0) : lower(t0)), P(k % 6 < 3 ? lower(t1) : upper(t1)), 0.24, metal(0.7, c(k, 6)));
      }
      if (!far)
        railing(s, [P(add(upper(t0), [0, 0.45, 0])), P(add(upper(t1), [0, 0.45, 0]))], seed + k * 5 + f, L.age, metal(1.05, c(k, 7)));
      // iron left sticking out of the torn ends
      if (torn && !far) {
        const end = mid < at ? 1 : -1;
        for (let j = 0; j < 3; j++) {
          const from = P(j % 2 ? upper(mid) : lower(mid)),
            to = add(from, [(x1 - x0) * 0.03 * end * (1 + j * 0.3), -0.5 - c(k, j, 24) * 2.5, (c(k, j, 25) - 0.5) * 2]);
          s.tube([from, lerp(from, to, 0.6), add(to, [0, -0.7, 0])], [0.1, 0.07, 0.03], 3, metal(0.8, c(k, j, 26)));
        }
      }
    }
    if (!far) {
      const a = upper(t0),
        b = upper(t1),
        h = deep / 2;
      poly(s, [add(a, [0, 0.35, h]), add(b, [0, 0.35, h]), add(b, [0, 0.35, -h]), add(a, [0, 0.35, -h])], stone(0.95, c(k, 8)));
      if (k % 3 === 0) bar(s, add(lower(t0), [0, 0, -h]), add(lower(t0), [0, 0, h]), 0.3, metal(0.6, c(k, 9)));
    }
  }
  // the parted arms are still tied by what is left of their cables
  if (parted)
    for (let k = 0; k < 3; k++)
      cable(
        s,
        add(upper(at - half), [0, 0.3, (k - 1) * deep * 0.4]),
        add(upper(at + half), [0, -1 - k, (1 - k) * deep * 0.4]),
        2 + k * 2 + c(k, 27) * 3,
        far ? 0.25 : 0.09,
        metal(0.6, c(k, 28)),
        3,
      );
  // smaller houses along the walk
  for (let k = 0; k < 1 + Math.floor(c(29) * 3); k++) {
    const t = 0.08 + c(k, 30) * 0.84,
      p = upper(t),
      w = deep * (0.3 + c(k, 31) * 0.2);
    if (Math.abs(t - at) > half + 0.08)
      cottage(
        s,
        p[0],
        p[1] + 0.25,
        p[2] + (k % 2 ? -1 : 1) * deep * 0.22,
        w,
        2.2 + c(k, 32) * 3,
        w * (1 + c(k, 33) * 0.8),
        seed + 300 + k,
        far,
      );
  }
  // a house built on the span, off centre, with people in it
  const th = c(34) < 0.65 ? at - half - r.in(0.14, 0.26) : at + half + r.in(0.14, 0.24),
    base = add(upper(th), [0, 0.3, 0]);
  const house = volume({
    x: base[0],
    z: base[2],
    y0: base[1],
    y1: base[1] + height * r.in(0.1, 0.14),
    a: width * r.in(0.08, 0.11),
    b: deep * 0.62,
    radius: deep * mix(0.6, 0.1, L.hardness),
    steps: L.hardness > 0.55 ? 1 : 3,
    soft: L.hardness < 0.4,
    taper: 0.06,
    flutes: organic * 0.15,
  });
  const hd = made[0].D,
    f = facade(house, hd, 800, { lived: 0.55, kind: 'crown' });
  if (far) farWalls(s, house, f, hd, 800, hd.style);
  else {
    walls(s, house, f, hd, 800, hd.style, null);
    band(s, house, house.y0 + 0.3, 0.4, 0.5, c(10), seed, L.age * 0.3);
    band(s, house, house.y1, 0.55, 0.5, c(11), seed + 1, L.age * 0.3);
    gallery(s, house, hd, house.y0 + 0.35, house.facing(0), Math.ceil(house.N / 3), 1.2, seed + 2);
    door(s, house, house.facing(Math.PI), 0.4, house.y0 + 0.3, seed + 3);
  }
  const hc = house.centre(house.y1),
    roofH = (house.y1 - house.y0) * 0.6;
  s.within(PLACE.turn(Math.PI / 4, hc[0], hc[1], hc[2]), () =>
    s.lathe(
      [
        [house.a * 1.1, 0],
        [house.a * 0.35, roofH * 0.6],
        [0, roofH],
      ],
      4,
      metal(1, c(12)),
      { smooth: false },
    ),
  );
  // hung under the span: a cabin and chains, towards the small leg, above the clear way
  const th2 = at + half + r.in(0.08, 0.2);
  hung(s, hd, add(lower(th2), [0, 0.3, 0]), norm([side, -0.05, 0]), 0.1, height * r.in(0.06, 0.1), width * r.in(0.07, 0.09), seed + 4, far);
  if (!far) {
    for (let k = 0; k < 9; k++) {
      const t = c(k, 13) * 0.8,
        a = add(lower(t), [0, 0, (c(k, 14) - 0.5) * deep]),
        b = add(lower(Math.min(1, t + 0.1 + c(k, 15) * 0.3)), [0, 0, (c(k, 16) - 0.5) * deep]);
      cable(s, a, b, Math.min(5, 1 + c(k, 17) * 4), 0.07, metal(0.55, c(k, 18)), 3);
    }
    // and great stays from the tall leg's head
    for (let k = 1; k <= 4; k++)
      cable(
        s,
        [x0, legs[0].h * 0.86, ((k % 2) - 0.5) * deep],
        add(upper(0.14 + k * 0.17), [0, 0.3, ((k % 2) - 0.5) * deep]),
        0.6,
        0.11,
        metal(0.7, c(k, 19)),
      );
    const life = Math.round(clamp(L.growth * 0.6 + L.wetness * L.age - 0.2) * 14);
    for (let k = 0; k < life; k++) {
      const t = 0.15 + c(k, 20) * 0.7;
      tuft(s, add(lower(t), [0, 0.2, (deep / 2) * (k % 2 ? 1 : -1)]), [0, 0, k % 2 ? 1 : -1], 0.8 + c(k, 21), seed + 60 + k, 0.8);
    }
  }
  return s.finish();
}

// ---------------------------------------------------------------- landmark
/**
 * The one thing a city is built around: a cluster of unequal shafts leaning on each other, a heart of light
 * held high between two horns, and a great tilted wheel. Its footprint is about 0.45 of its height.
 */
export function landmark(r, laws, { height = 160, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    far = detail < 0.5,
    seed = r.int(1, 1e9),
    c = (...k) => chance(seed, ...k),
    organic = smooth(0.3, 0.9, L.growth),
    loose = 1 - L.order;
  const wide = height * r.in(0.17, 0.19),
    q = r() * TAU,
    dir = [Math.sin(q), 0, Math.cos(q)],
    right = norm(cross(UP, dir));
  // the trunk: one great shaft, built by the same rules as any tower, but taller floors and no crown of its own
  const D = design(dice(r.int(1, 1e9)), laws, height * 0.72, wide, { plain: true });
  D.floor *= 1.35;
  D.bay *= 1.3;
  D.lived = Math.max(0.14, D.lived);
  const trunk = D.vols.map((spec) => volume(spec)),
    faces = trunk.map((v, i) => facade(v, D, i + 1, { blank: 0.25, tall: 0.45 }));
  ration(faces, 230);
  const wounded = far ? null : wounds(D, trunk);
  trunk.forEach((v, i) => {
    if (far) {
      cap(s, farWalls(s, v, faces[i], D, i + 1, D.style, D.vols[i]), v.y1, stone(0.8, c(i, 1)));
    } else if (walls(s, v, faces[i], D, i + 1, D.style, wounded)) skeleton(s, v, faces[i], D, i + 1, wounded);
  });
  const top = D.top,
    T = [top.x, top.y, top.z];
  if (!far) {
    trunk.forEach((v, i) => {
      cap(s, v, v.y1, stone(0.8, c(i, 2)), 0.02);
      band(s, v, v.y1 - 0.5, 1.3, 1.3, c(i, 3), seed + i, L.age * 0.3);
      for (let k = 2; k < faces[i].rows.length - 1; k += 4) band(s, v, faces[i].rows[k].y0, 0.45, 0.5, c(i, 4), seed + k, L.age * 0.45);
      const first = v.facing(q + i * 2);
      gallery(s, v, D, v.y1 + 0.05, first, Math.ceil(v.N * 0.45), 2, seed + 10 + i);
      for (let k = 0; k < 3; k++) {
        const e = v.facing(q + 0.7 + k * 2.1);
        rib(s, v, e, v.soft ? 0.5 : 0.04, v.y0, v.y1, mix(0.8, 1.8, L.gravity), mix(1, 2.2, L.gravity), c(i, k, 5), 2 + c(i, k, 6) * 5);
      }
      risers(s, v, D, v.facing(q + 2.4 + i), seed + 20 + i, v.y0, v.y1 - 1);
      door(s, v, v.facing(q + i + 0.5), 0.4, v.y0 + 0.1, seed + i);
    });
    for (let k = 0; k < 8; k++) {
      const i = Math.floor(c(k, 7) * trunk.length),
        v = trunk[i],
        row = faces[i].rows[Math.floor(c(k, 8) * faces[i].rows.length)];
      shack(s, v, D, v.facing(q + (c(k, 9) - 0.5) * 5), 0.2 + c(k, 10) * 0.6, row.y0 + 0.05, seed + 30 + k);
    }
    stair(s, trunk[0], D, trunk[0].facing(q), 0.2, trunk[0].y1, seed + 40);
  }
  // lesser shafts round its foot, joined to it high up
  const sisters = [
    [q + 1.9, 0.5, 0.52],
    [q - 2.3, 0.36, 0.4],
    [q + 3.6, 0.23, 0.46],
  ];
  sisters.forEach(([angle, hk, wk], i) => {
    const off = wide * (0.95 + c(i, 11) * 0.25),
      x = Math.sin(angle) * off,
      z = Math.cos(angle) * off;
    const sister = design(dice((seed + 977 * (i + 1)) >>> 0), { ...L, age: clamp(L.age * 0.9) }, height * hk, wide * wk, { plain: true });
    sister.crown.masts = 1;
    sister.lamps = 40;
    s.within(PLACE.at(x, 0, z), () => {
      if (!far) {
        raise(s, sister, false);
        return;
      }
      const { vols, facades } = masses(sister);
      vols.forEach((v, j) => farWalls(s, v, facades[j], sister, j + 1, sister.style, sister.vols[j]));
      const t = sister.top;
      s.within(PLACE.at(t.x, t.y, t.z), () =>
        s.lathe(
          [
            [Math.min(t.a, t.b), 0],
            [0, height * hk - t.y],
          ],
          5,
          metal(0.95, c(i, 13)),
          { smooth: false },
        ),
      );
    });
    // a flying arch from the sister to the trunk
    const from = [x * 0.8, height * hk * 0.55, z * 0.8],
      to = [T[0] * 0.5, height * (hk * 0.55 + 0.12), T[2] * 0.5],
      mid = add(lerp(from, to, 0.5), [0, height * 0.07, 0]);
    const curve = (t) => lerp(lerp(from, mid, t), lerp(mid, to, t), t),
      n = far ? 5 : 16;
    for (let k = 0; k < n; k++) {
      bar(s, curve(k / n), curve((k + 1) / n), far ? 1.6 : 1.8, stone(1, c(i, 15)), far ? 1.6 : 1.1);
      if (!far) {
        if (k % 2 === 0) bar(s, curve(k / n), add(curve(k / n), [0, -3 - 5 * Math.sin((Math.PI * k) / n), 0]), 0.35, metal(0.7, c(i, 16)));
        railing(s, [add(curve(k / n), [0, 0.6, 0]), add(curve((k + 1) / n), [0, 0.6, 0])], seed + 50 + k, L.age, metal(1.1, 0.5));
      }
    }
  });
  // two horns, unequal, that carry the heart
  const rest = height - T[1],
    reach = Math.min(top.a, top.b),
    bowed = wide * r.in(0.22, 0.46),
    curl = r.in(0.82, 1.08),
    shut = r.in(0.02, 0.16),
    lower = r.in(0.62, 0.9);
  const horns = [
      [1, 1, 1],
      [-1, lower, 0.75],
    ],
    third = r.yes(0.45) ? r.in(0.35, 0.6) : 0;
  const spread = (t) => reach * 0.5 + bowed * Math.sin(t * Math.PI * (curl - organic * 0.1)) - wide * shut * t * t;
  if (third) {
    const P = (t) => along([T[0], T[1] - 3 + rest * third * t, T[2]], dir, -(reach * 0.6 + bowed * t * 1.5));
    s.tube(
      Array.from({ length: far ? 4 : 10 }, (_, k, q = k / (far ? 3 : 9)) => P(q)),
      Array.from({ length: far ? 4 : 10 }, (_, k) => Math.max(0.2, reach * 0.3 * (1 - k / (far ? 3.1 : 9.3)))),
      far ? 4 : 9,
      stone(1, c(27)),
    );
  }
  horns.forEach(([side, hk, wk], i) => {
    const P = (t) => {
      const out = spread(t);
      return [
        T[0] + right[0] * side * out + organic * wander(t * 4, i) * 3,
        T[1] - 3 + (rest * hk + 3) * t,
        T[2] + right[2] * side * out + organic * wander(t * 4, i + 5) * 3,
      ];
    };
    const n = far ? 6 : 22,
      pts = Array.from({ length: n + 1 }, (_, k) => P(k / n)),
      radius = pts.map((_, k) => Math.max(0.15, reach * 0.44 * wk * (1 - (k / n) ** 1.5) * (1 + organic * 0.3 * Math.sin(k * 1.7))));
    s.tube(pts, radius, far ? 4 : L.hardness > 0.55 ? 8 : 14, (k) => stone(far ? 0.95 : k % 4 === 0 ? 1.2 : 0.9, c(i, k >> 2, 17)));
    if (far) return;
    for (let k = 2; k < n - 1; k += 2) {
      const p = pts[k],
        d = norm(sub(pts[k + 1], pts[k - 1])),
        rr = radius[k];
      s.within(PLACE.along(d, ...p), () =>
        s.lathe(
          [
            [rr * 0.9, -0.5],
            [rr * 1.28, -0.2],
            [rr * 1.28, 0.25],
            [rr * 0.9, 0.55],
          ],
          12,
          metal(1.15, c(i, k, 18)),
        ),
      );
      // windows in the thick of the horn, and spurs on its back
      if (k < n * 0.65)
        for (let w = 0; w < 4; w++) {
          const nrm = norm(add(mul(dir, w < 2 ? 1 : -1), mul(right, side * (w % 2 ? 0.55 : -0.55)))),
            rrr = radius[k + 1];
          block(s, along(lerp(pts[k], pts[k + 1], 0.4), nrm, rrr * 0.96), norm(cross(UP, nrm)), UP, nrm, 0.7, 1.4, 0.2, [
            c(i, k, w) < 0.45 ? KIND.lit : KIND.glass,
            1,
            c(i, k, w + 4),
          ]);
        }
      if (k > 6 && c(i, k, 19) > L.age * 0.35) {
        const out = norm(add(mul(right, side), [0, 0.7, 0]));
        s.tube(
          [p, along(p, out, rr + 2.5), along(add(p, [0, 4 + c(i, k, 20) * 4, 0]), out, rr + 3)],
          [rr * 0.35, rr * 0.2, 0.06],
          6,
          stone(1.2, c(i, k, 21)),
        );
      }
    }
    mast(s, along(P(0.97), UP, 0), rest * 0.1, seed + 60 + i, L.age);
  });
  // the heart: a great lantern hung between the horns, the one light seen from everywhere
  const hy = T[1] + rest * Math.min(lower * 0.66, r.in(0.42, 0.62)),
    heart = [T[0], hy, T[2]],
    hr = wide * r.in(0.17, 0.23),
    tall = r.in(0.75, 1.3),
    facets = L.hardness > 0.55 ? r.int(5, 8) : 20;
  s.within(PLACE.at(...heart), () => {
    s.lathe(
      [
        [0, -hr * 1.25 * tall],
        [hr * 0.62, -hr * 0.8 * tall],
        [hr * 0.9, 0],
        [hr * 0.62, hr * 0.8 * tall],
        [0, hr * 1.25 * tall],
      ],
      far ? 8 : facets,
      [KIND.lamp, 1, 0.5],
      { smooth: L.hardness < 0.55 },
    );
    const meridians = far ? 4 : 10,
      profile = [
        [0.15, -1.5],
        [0.78, -0.98],
        [1.08, 0],
        [0.78, 0.98],
        [0.15, 1.5],
      ].map(([x, y]) => [x, y * tall]);
    for (let m = 0; m < meridians; m++) {
      if (!far && c(m, 22) < L.age * 0.25) continue;
      const a = (m / meridians) * TAU;
      for (let j = 0; j < 4; j++)
        bar(
          s,
          [Math.sin(a) * profile[j][0] * hr, profile[j][1] * hr, Math.cos(a) * profile[j][0] * hr],
          [Math.sin(a) * profile[j + 1][0] * hr, profile[j + 1][1] * hr, Math.cos(a) * profile[j + 1][0] * hr],
          far ? 0.7 : 0.55,
          metal(1.1, c(m, 23)),
        );
    }
    for (const [y, k] of [
      [-1.5 * tall, 0.5],
      [1.5 * tall, 0.45],
      [0, 1.16],
    ])
      s.lathe(
        [
          [hr * k * 0.85, y * hr - 0.6],
          [hr * k, y * hr],
          [hr * k * 0.85, y * hr + 0.6],
        ],
        far ? 8 : 20,
        metal(0.95, c(24)),
        { smooth: false },
      );
  });
  for (const [side, hk] of horns)
    for (const dy of [1.5 * tall, -1.5 * tall]) {
      const t = clamp((hy + dy * hr - T[1] + 3) / (rest * hk + 3)),
        out = spread(t);
      cable(
        s,
        [heart[0], hy + dy * hr, heart[2]],
        [T[0] + right[0] * side * out, hy + dy * hr * 1.5, T[2] + right[2] * side * out],
        0.4,
        far ? 0.5 : 0.22,
        metal(0.7, 0.4),
        far ? 3 : 6,
      );
    }
  bar(s, T, [heart[0], hy - hr * 1.5 * tall, heart[2]], far ? 1.6 : 1.3, metal(0.85, c(25)));
  if (!far)
    for (let k = 0; k < 4; k++) {
      const a = (k * TAU) / 4 + q;
      bar(
        s,
        [T[0] + Math.sin(a) * reach * 0.8, T[1], T[2] + Math.cos(a) * reach * 0.8],
        [heart[0], hy - hr * 2.2, heart[2]],
        0.5,
        metal(0.8, c(k, 26)),
      );
    }
  // the wheel: off centre and tilted, the outline nothing else has
  const v = trunk[trunk.length - 1],
    wy = mix(v.y0, v.y1, 0.35),
    axis = v.centre(wy),
    wheel = add(axis, mul(dir, wide * 0.14)),
    radius = wide * r.in(0.98, 1.1),
    tilt = [(0.12 + loose * 0.3) * r.side(), q];
  ring(s, { ...D, lived: 0.35 }, wheel, radius, tilt, wide * 0.085, seed + 70, far, 0.1);
  if (r.yes(0.4)) {
    const low = trunk[Math.min(1, trunk.length - 1)],
      at = add(low.centre(mix(low.y0, low.y1, r.in(0.2, 0.8))), mul(right, wide * 0.1)),
      small = wide * r.in(0.68, 0.82);
    ring(s, { ...D, lived: 0.3 }, at, small, [-tilt[0] * 0.8, q + 2], wide * 0.05, seed + 75, far, 0.22);
    for (let k = 0; k < 4; k++) {
      const a = (k * TAU) / 4 + q + 2;
      bar(
        s,
        at,
        add(at, [Math.sin(a) * small * 0.92, -Math.sin(a) * small * 0.92 * Math.sin(tilt[0] * 0.8), Math.cos(a) * small * 0.92]),
        far ? 0.9 : 0.55,
        metal(0.8, c(k, 42)),
      );
    }
  }
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + q,
      x = Math.sin(a) * radius * 0.93,
      z = Math.cos(a) * radius * 0.93,
      end = [wheel[0] + x, wheel[1] + 1 + x * Math.sin(tilt[0]), wheel[2] + z * Math.cos(tilt[0] * 0.3)];
    bar(s, axis, end, far ? 1.3 : 0.9, metal(0.8, c(k, 27)));
    if (!far) {
      cable(s, add(axis, [0, radius * 0.75, 0]), end, 0.6, 0.14, metal(0.9, c(k, 28)));
      if (k % 2) hung(s, D, end, [Math.sin(a), 0, Math.cos(a)], 0.2, 5 + c(k, 29) * 9, wide * 0.09, seed + 80 + k, false);
    }
  }
  if (!far)
    for (let k = 0; k < 14; k++) {
      const sv = trunk[Math.floor(c(k, 30) * trunk.length)],
        a = sv.at(sv.facing(c(k, 31) * TAU), c(k, 32), mix(sv.y0, sv.y1, c(k, 33)), 0.5),
        ang = c(k, 34) * TAU;
      cable(
        s,
        a,
        [Math.sin(ang) * wide * 1.3, c(k, 35) * a[1] * 0.3, Math.cos(ang) * wide * 1.3],
        3 + c(k, 36) * 9,
        0.13,
        metal(0.55, c(k, 37)),
        3,
      );
    }
  if (!far && L.growth + L.wetness * L.age > 0.7)
    for (let k = 0; k < 26; k++) {
      const sv = trunk[Math.floor(c(k, 38) * trunk.length)],
        e = sv.facing(c(k, 39) * TAU),
        t = c(k, 40);
      tuft(s, sv.at(e, t, sv.y1 - 0.4, 0.8), sv.normal(e, t, sv.y1), 1.5 + c(k, 41) * 2, seed + 90 + k, 0.85);
    }
  return s.finish();
}
