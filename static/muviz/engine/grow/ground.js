// The land, and the things that lie on it. Pure code: the same dice and laws give the same world, in a worker, a page or a test.
//
// The land is made as land is made: broad shapes (a valley, masses, outcrops), then weathering (terraces where layers are hard,
// gullies that run downhill, sediment collected in hollows), then small ripples. The laws only change how strong each of these is.
import { Shape, KIND, PLACE } from './shape.js';
import { dice, clamp, mix, smooth, TAU } from '../../voyage/maths.js';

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
const read = (laws = {}) => Object.fromEntries(LAWS.map((name) => [name, clamp(Number.isFinite(laws[name]) ? laws[name] : 0.5)]));

// ---------------------------------------------------------------------------------------------------------------- chance in space

const rand2 = (i, j, seed) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth chance over a plane, -1 to 1. */
function noise2(x, y, seed) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  const a = rand2(i, j, seed),
    b = rand2(i + 1, j, seed),
    c = rand2(i, j + 1, seed),
    d = rand2(i + 1, j + 1, seed);
  return (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) * 2 - 1;
}
/** Smooth chance through space, -1 to 1. */
function noise3(x, y, z, seed) {
  const k = Math.floor(y),
    f = y - k,
    v = f * f * (3 - 2 * f);
  return mix(noise2(x + k * 17.31, z + k * 5.77, seed), noise2(x + (k + 1) * 17.31, z + (k + 1) * 5.77, seed), v);
}
/** Like the smaller of two, but with a rounded meeting. */
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

// ---------------------------------------------------------------------------------------------------------------------- the land

/** Everything the laws and the dice decide about one land, worked out once. */
function climate(r, L, path) {
  const S = mix(0.65, 1.5, L.scale),
    dry = 1 - L.wetness,
    wild = 1 - L.order,
    seeds = Array.from({ length: 12 }, () => r.int(1, 2 ** 30));
  const turn = r.in(-0.5, 0.5) + wild * r.in(-0.5, 0.5),
    soft = 1 - L.hardness;
  return {
    S,
    seeds,
    path,
    // the passage, and the sides that close it in
    half: 17,
    shoulder: mix(30, 150, L.openness) * S * mix(0.8, 1.9, soft),
    wall: mix(46, 7, L.openness) * S * mix(1.2, 0.8, L.gravity) * mix(1.05, 0.65, soft),
    warp: mix(8, 34, wild) * mix(0.8, 1.3, L.restlessness) * S,
    massLength: mix(230, 105, L.density) * S * mix(1, 0.55, soft),
    massHeight: mix(12, 30, mix(Math.max(L.hardness, soft * 0.8), 1 - L.openness, 0.5)) * S,
    sharp: clamp(L.hardness * 1.15 - 0.1),
    // lone masses that give an outline against the haze
    cropLength: mix(95, 48, L.density) * S,
    cropHeight: mix(34, 8, L.gravity) * S * mix(0.45, 1.15, L.hardness),
    cropEdge: mix(0.85, 0.24, L.hardness),
    cropFrom: mix(0.02, 0.42, L.hardness),
    // layers
    shelf: clamp(0.1 + L.hardness * 1.1 + L.order * 0.3 - L.growth * 0.55),
    step: mix(3.2, 8.5, L.gravity) * S,
    riser: mix(0.7, 0.14, L.hardness),
    dip: wild * r.in(-0.07, 0.07),
    bend: mix(2.5, 0.2, L.order),
    // water and time
    gully: mix(0.5, 4.6, clamp(L.age * 0.6 + L.wetness * 0.6 - 0.1)) * S * mix(1, 0.22, soft) * mix(1, 0.55, L.growth),
    gullyWidth: mix(15, 30, L.gravity) * S,
    fill: mix(6, 1.2, L.age) * S,
    crag: L.hardness * mix(0.5, 1, L.age) * mix(1.2, 2.8, wild) * S,
    // wind
    dune: clamp(dry * 1.5 - 0.35) * clamp(1.35 - L.hardness * 1.3),
    duneLength: mix(78, 42, L.density) * S,
    duneHeight: mix(17, 7, L.gravity) * S,
    windX: Math.sin(turn),
    windZ: Math.cos(turn),
    ripple: mix(0.02, 0.14, clamp(dry * 0.8 + L.restlessness * 0.4)),
  };
}

/** The broad shape: smooth, cheap, and what water and layers then work on. */
function broad(C, x, z, off, warpX, warpZ) {
  const s = C.seeds,
    wx = x + warpX,
    wz = z + warpZ,
    away = Math.max(0, Math.abs(off) - C.half);
  if (away === 0) return 0;
  // Spurs and bays: the wall stands nearer in one place than another, but never inside the passage.
  const reach = away * (1 + 0.65 * noise2(wx / 75, wz / 75, s[4])),
    k = smooth(0, C.shoulder, reach),
    side = k * (2 - k);
  const m = noise2(wx / C.massLength, wz / C.massLength, s[5]) + 0.45 * noise2((wx / C.massLength) * 2.3, (wz / C.massLength) * 2.3, s[6]);
  const ridge = 1 - Math.min(1, Math.abs(m)),
    mass = mix(m * 0.5 + 0.5, ridge * ridge, C.sharp);
  // their edges are bitten into at two sizes, so that no outline is a smooth curve
  const lone =
    noise2(wx / C.cropLength, wz / C.cropLength, s[7]) +
    0.3 * noise2((wx / C.cropLength) * 3.1, (wz / C.cropLength) * 3.1, s[8]) +
    0.09 * (1 - 2 * Math.abs(noise2(wx / 13, wz / 13, s[11]))) * C.sharp;
  const crop = smooth(C.cropFrom, C.cropFrom + C.cropEdge, lone) * smooth(4, 24, reach) * C.cropHeight * (0.7 + 0.3 * ridge);
  return side * (C.wall + (mass - 0.35) * C.massHeight + noise2(wx / 60, wz / 60, s[3]) * 2) + crop;
}

/** Layers of stone: flat treads and steep risers, no two the same height, and the layers not quite level. */
function terrace(C, x, z, h) {
  const lift = x * C.dip + noise2(x / 90, z / 90, C.seeds[9]) * C.bend + noise2(x / 21, z / 21, C.seeds[8]) * 0.45 * (C.bend + 0.4),
    u = (h + lift) / C.step,
    level = (k) => k + rand2(k, 7, C.seeds[9]) * 0.7;
  let k = Math.floor(u);
  if (u < level(k)) k--;
  const a = level(k),
    b = level(k + 1),
    f = (u - a) / (b - a),
    shaped = smooth(1 - C.riser, 1, f) * 0.87 + f * 0.13;
  return (a + (b - a) * shaped) * C.step - lift;
}

/** Channels that run down the slope (gx, gz): waves laid across it in small neighbourhoods, blended into one another. -1 to 1. */
function runs(x, z, gx, gz, width, seed) {
  const inv = 1 / (Math.hypot(gx, gz) || 1),
    ax = -gz * inv * TAU,
    az = gx * inv * TAU,
    px = x / width,
    pz = z / width;
  const i = Math.floor(px),
    j = Math.floor(pz);
  let sum = 0,
    all = 1e-6;
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      const cx = i + di,
        cz = j + dj,
        ox = px - cx - 0.25 - 0.5 * rand2(cx, cz, seed),
        oz = pz - cz - 0.25 - 0.5 * rand2(cz, cx, seed + 1);
      let w = 1 - (ox * ox + oz * oz) / 1.5625;
      if (w <= 0) continue;
      w *= w * w;
      sum += w * Math.cos(ox * ax + oz * az);
      all += w;
    }
  return clamp((sum / all) * 1.7, -1, 1);
}

/** Wind-blown crests: a long back, a short steep face. */
function dunes(C, x, z) {
  const bend = noise2(x / 75, z / 75, C.seeds[10]),
    along = (x * C.windX + z * C.windZ) / C.duneLength + bend * 0.75,
    f = along - Math.floor(along);
  const face = f < 0.74 ? (f / 0.74) ** 1.7 : ((1 - f) / 0.26) ** 1.3;
  return face * C.duneHeight * (0.65 + 0.5 * noise2(x / 130, z / 130, C.seeds[11]));
}

function heightAt(C, x, z) {
  // The passage follows the route. It is wider here and narrower there, and its banks wander: nothing in it is ruled with a straight edge.
  const off = x - C.path(z),
    bay = noise2(z / 31, off > 0 ? 3.5 : 9.5, C.seeds[0]) * 5 + noise2(x / 11, z / 11, C.seeds[8]) * 2.5;
  const away = Math.max(0, Math.abs(off) - C.half - Math.max(0, bay + 1.5)),
    side = smooth(0, 22, away);
  const floor = noise2(x / 34, z / 34, C.seeds[7]) * 0.7 + noise2(x / 12, z / 12, C.seeds[6]) * 0.22;
  let h = floor,
    steep = 0;
  if (away > 0) {
    const warpX = noise2(x / 120, z / 120, C.seeds[1]) * C.warp,
      warpZ = noise2(x / 120, z / 120, C.seeds[2]) * C.warp;
    const e = 9,
      h0 = broad(C, x, z, off, warpX, warpZ),
      gx = (broad(C, x + e, z, off + e, warpX, warpZ) - h0) / e;
    const gz = (broad(C, x, z + e, off, warpX, warpZ) - h0) / e;
    steep = Math.hypot(gx, gz);
    h = h0;
    // broken rock: ridges bent by the broad shape, strongest where the ground is already steep
    const bent = noise2(x / 23, z / 23, C.seeds[1]),
      n = noise2(x / 13 + bent * 0.9, z / 13 - bent * 0.9, C.seeds[2]);
    h += C.crag * (0.6 - Math.abs(n) * 1.5) * side * (0.45 + smooth(0.1, 0.8, steep));
    // joints split the steep faces into columns and buttresses
    if (steep > 0.45)
      h -= C.crag * Math.max(0, 0.34 - Math.abs(noise2(x / 5.5 + bent, z / 5.5, C.seeds[11]))) * 4 * smooth(0.45, 1.2, steep);
    h = mix(h, terrace(C, x, z, h), C.shelf * side);
    // some slopes are cut to the bone and others hardly touched, so that the eye can rest
    const slopes = smooth(0.04, 0.3, steep) * side * smooth(-0.35, 0.45, noise2(x / 58, z / 58, C.seeds[5])) * 1.3;
    if (slopes > 0.001) {
      // water falls towards the passage even where the ground is uneven, so the channels keep one general way
      const fall = gx + Math.sign(off) * 0.18,
        wet = x + noise2(x / 41, z / 41, C.seeds[3]) * 17,
        damp = z + noise2(x / 37, z / 37, C.seeds[4]) * 17;
      const big = runs(wet, damp, fall, gz, C.gullyWidth, C.seeds[4]);
      // the smaller channels lean into the larger ones
      const small = runs(wet, damp, fall - gz * big * 0.45, gz + fall * big * 0.45, C.gullyWidth * 0.4, C.seeds[5]);
      const cut = 0.25 - 0.75 * big,
        fine = 0.2 - 0.6 * small;
      h -= C.gully * slopes * (Math.max(0, cut) ** 2 * 2.2 + Math.max(0, fine) ** 2 * 0.7 * C.sharp - 0.12);
    }
    // sediment: what has been cut deeper than the drifts is filled flat again
    h = smax(h, h0 - C.fill * (0.6 + 0.8 * noise2(x / 40, z / 40, C.seeds[6]) ** 2), 1.6);
    // fallen stone at the foot of the slopes
    const knob = noise2(x / 6.5, z / 6.5, C.seeds[9]) - 0.42;
    if (knob > 0) h += knob * knob * 9 * mix(0.3, 1, C.sharp) * smooth(0, 8, away) * (1 - smooth(18, 45, away));
    h = floor + smin(h, away * (0.9 + 0.5 * bent), 7) * smooth(0, 7, away);
  }
  if (C.dune > 0) h += dunes(C, x, z) * C.dune * mix(0.12, 1, side);
  // ripples lie in fields, not everywhere
  const calm = 1 - smooth(0.25, 0.9, steep),
    wander = noise2(x / 13, z / 13, C.seeds[8]);
  const phase = (x * C.windX + z * C.windZ) * 1.7 + wander * 7;
  return h + Math.sin(phase) * C.ripple * calm * smooth(-0.1, 0.6, wander + floor);
}

/** One square piece of the land, in the form Shape.finish() gives. Its edges are those of its neighbours, corner for corner. */
function patchOf(C, height, x0, z0, width, cells) {
  const n = cells + 1,
    wide = n + 2,
    step = width / cells,
    H = new Float64Array(wide * wide);
  const at = (from, i) => (i === cells ? from + width : from + i * step);
  for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) H[(j + 1) * wide + i + 1] = height(at(x0, i), at(z0, j));
  const position = new Float32Array(n * n * 3),
    normal = new Float32Array(n * n * 3),
    tone = new Float32Array(n * n * 4),
    index = new Uint32Array(cells * cells * 6);
  const low = -12,
    high = C.wall + C.cropHeight + C.massHeight;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        q = (j + 1) * wide + i + 1,
        x = at(x0, i),
        z = at(z0, j),
        y = H[q];
      const west = H[q - 1],
        east = H[q + 1],
        north = H[q - wide],
        south = H[q + wide];
      const nx = west - east,
        ny = 2 * step,
        nz = north - south,
        len = Math.hypot(nx, ny, nz);
      position.set([x, y, z], k * 3);
      normal.set([nx / len, ny / len, nz / len], k * 3);
      // Crests are worn pale, hollows and the feet of walls hold shadow, and each bed of stone has its own colour.
      const curve = (y - (west + east + north + south) / 4) / step,
        flat = ny / len;
      const up = (y + x * C.dip) / (C.step * 0.3) + noise2(x / 30, z / 30, C.seeds[9]),
        bed = Math.floor(up);
      // one bed passes into the next over part of its height, so that the line between them does not crawl along the grid
      const dice1 = mix(rand2(bed, 3, C.seeds[10]), rand2(bed + 1, 3, C.seeds[10]), smooth(0.55, 1, up - bed));
      const rocky = smooth(0.08, 0.35, 1 - flat),
        patchy = noise2(x / 17, z / 17, C.seeds[11]);
      // beds of soft stone weather back into their own shadow
      const shade = clamp(
        0.84 + curve * (curve > 0 ? 0.9 : 1.3) - rocky * (0.1 + (1 - smooth(0.3, 0.55, dice1)) * 0.32) + patchy * 0.08,
        0.3,
        1.25,
      );
      const luck = mix(0.55 + 0.3 * patchy, dice1, rocky);
      tone.set([KIND.stone, shade, clamp(luck), clamp((y - low) / (high - low))], k * 4);
    }
  let t = 0;
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const a = j * n + i,
        b = a + 1,
        c = a + n,
        d = c + 1,
        q = (p) => position[p * 3 + 1];
      // cut each square along its more level diagonal, so that ledges stay unbroken
      index.set(Math.abs(q(a) - q(d)) < Math.abs(q(b) - q(c)) ? [a, c, d, a, d, b] : [a, c, b, b, c, d], t);
      t += 6;
    }
  return { position, normal, tone, index };
}

/**
 * The land has no edges: it goes on for any x and z. `path` gives the middle of the way through it for every z, and the ground to
 * both sides of that way is higher. The way is at least 34 wide, measured along x. `size` is the stretch a caller means to show.
 */
export function land(r, laws, { size = 600, path = () => 0, road = null, form = null } = {}) {
  const C = climate(r, read(laws), path);
  // A road is a level strip along the path, for those who roll or walk. road(z) says how high it lies.
  const height = (x, z) => {
    const free = form ? form(x, z, x - path(z)) : heightAt(C, x, z), off = road ? Math.abs(x - path(z)) : 99;
    if (off > 16) return free;
    const k = Math.max(0, (off - 4) / 12);
    return road(z) + (free - road(z)) * k * k * (3 - 2 * k);
  };
  const slope = (x, z) => Math.hypot(height(x + 0.5, z) - height(x - 0.5, z), height(x, z + 0.5) - height(x, z - 0.5));
  return { size, height, slope, patch: (x0, z0, width, cells) => patchOf(C, height, x0, z0, width, cells) };
}

/** For the photo tool: the whole of a land, a stretch of its passage, and one side of it close up. */
export const showLand = (r, laws) => land(r, laws).patch(-300, 0, 600, 300);
export const showReach = (r, laws) => land(r, laws).patch(-90, 100, 180, 200);
export const showClose = (r, laws) => land(r, laws).patch(8, 200, 56, 120);

// ------------------------------------------------------------------------------------------------------------ blocks of stone

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => times(a, 1 / (length(a) || 1));
const centreOf = (points) => times(points.reduce(add, [0, 0, 0]), 1 / points.length);

/** A box as a list of faces, each a flat polygon anticlockwise from outside. */
function boxSolid(w, h, d) {
  const x = w / 2,
    y = h / 2,
    z = d / 2,
    P = (i, j, k) => [i * x, j * y, k * z];
  return [
    [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)],
    [P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)],
    [P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)],
    [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)],
    [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)],
    [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)],
  ].map((points) => ({ points, worn: false }));
}

/** Cuts a solid with a plane, keeping what lies behind it, and closes the wound with a new face. */
function cut(faces, n, d, worn = false) {
  const kept = [],
    wound = [];
  for (const face of faces) {
    const out = [],
      p = face.points;
    for (let k = 0; k < p.length; k++) {
      const a = p[k],
        b = p[(k + 1) % p.length],
        da = dot(a, n) - d,
        db = dot(b, n) - d;
      if (da <= 0) out.push(a);
      if (da <= 0 !== db <= 0) {
        const q = add(a, times(sub(b, a), da / (da - db)));
        out.push(q);
        wound.push(q);
      }
    }
    if (out.length > 2) kept.push({ points: out, worn: face.worn });
  }
  const corners = wound.filter((q, i) => wound.findIndex((o) => length(sub(o, q)) < 1e-4) === i);
  if (corners.length > 2) {
    const mid = centreOf(corners),
      u = unit(sub(corners[0], mid)),
      v = cross(n, u),
      angle = (q) => Math.atan2(dot(sub(q, mid), v), dot(sub(q, mid), u));
    kept.push({ points: corners.sort((a, b) => angle(a) - angle(b)), worn });
  }
  return kept;
}

const normalOf = (points) => {
  let n = [0, 0, 0];
  for (let k = 2; k < points.length; k++) n = add(n, cross(sub(points[k - 1], points[0]), sub(points[k], points[0])));
  return unit(n);
};

/** Takes the sharpness off every edge: a narrow face where two met, which catches the light. */
function chamfer(faces, width) {
  const edges = new Map(),
    key = (p) => p.map((v) => Math.round(v * 1000)).join();
  for (const face of faces) {
    const n = normalOf(face.points);
    face.points.forEach((a, k) => {
      const b = face.points[(k + 1) % face.points.length],
        id = [key(a), key(b)].sort().join('|'),
        edge = edges.get(id);
      if (edge) edge.other = n;
      else edges.set(id, { a, b, n });
    });
  }
  let out = faces;
  for (const { a, b, n, other } of edges.values()) {
    if (!other || dot(n, other) > 0.85 || length(sub(a, b)) < width * 2) continue;
    const mid = unit(add(n, other));
    out = cut(out, mid, dot(a, mid) - width * Math.sqrt(Math.max(0, 1 - dot(n, mid) ** 2)), true);
  }
  return out;
}

/** Triangles from faces, with long edges halved until none is longer than `reach`. Neighbours split alike, so no crack opens. */
function mesh(faces, reach, most) {
  const points = [],
    ids = new Map(),
    triangles = [];
  const id = (p) => {
    const key = p.map((v) => Math.round(v * 1000)).join();
    let i = ids.get(key);
    if (i === undefined) {
      i = points.push(p) - 1;
      ids.set(key, i);
    }
    return i;
  };
  for (const face of faces) {
    const at = face.points.map(id),
      tag = face.worn;
    // zigzag across the face, which wastes no corner and makes fewer slivers than a fan
    let low = 0,
      high = at.length - 1;
    for (let turn = 0; high - low > 1; turn++) {
      if (turn % 2) {
        triangles.push([at[low], at[high - 1], at[high], tag]);
        high--;
      } else {
        triangles.push([at[low], at[low + 1], at[high], tag]);
        low++;
      }
    }
  }
  let list = triangles.filter(([a, b, c]) => a !== b && b !== c && c !== a);
  // the longest edges go first, until all are short enough or the budget of triangles is spent
  for (let pass = 0; pass < 9; pass++) {
    let longest = 0;
    for (const [a, b, c] of list)
      longest = Math.max(longest, length(sub(points[a], points[b])), length(sub(points[b], points[c])), length(sub(points[c], points[a])));
    if (longest <= reach) break;
    const halves = new Map(),
      limit = Math.max(reach, longest * 0.62),
      long = (a, b) => length(sub(points[a], points[b])) > limit;
    const half = (a, b) => {
      const key = a < b ? a * 1e6 + b : b * 1e6 + a;
      let m = halves.get(key);
      if (m === undefined) {
        m = points.push(times(add(points[a], points[b]), 0.5)) - 1;
        halves.set(key, m);
      }
      return m;
    };
    const next = [];
    for (const [a, b, c, tag] of list) {
      const v = [a, b, c],
        split = [long(a, b), long(b, c), long(c, a)],
        count = split.filter(Boolean).length;
      if (!count) {
        next.push([a, b, c, tag]);
        continue;
      }
      if (count === 3) {
        const ab = half(a, b),
          bc = half(b, c),
          ca = half(c, a);
        next.push([a, ab, ca, tag], [ab, b, bc, tag], [ca, bc, c, tag], [ab, bc, ca, tag]);
        continue;
      }
      // turn the triangle so that the first split edge is p-q, and the second, if any, q-s
      const k = count === 1 ? split.indexOf(true) : (split.indexOf(false) + 1) % 3,
        [p, q, s] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]],
        pq = half(p, q);
      if (count === 1) next.push([p, pq, s, tag], [pq, q, s, tag]);
      else {
        const qs = half(q, s);
        next.push([pq, q, qs, tag], [p, pq, qs, tag], [p, qs, s, tag]);
      }
    }
    if (next.length > most) break;
    list = next;
  }
  return { points, triangles: list };
}

/**
 * A weathered block: a solid of flat faces, worn at its edges, roughened, and put into a shape.
 * crease: faces meeting more gently than this share their light; rough: how far the surface wanders; grain: the size of the wandering.
 */
function stone(s, faces, { reach, rough = 0, grain = 1, crease = 0.8, seed = 1, tone, most = 4000, stain = 0.25, weathered }) {
  if (faces.length < 4) return;
  const { points, triangles } = mesh(faces, reach, most),
    mid = centreOf(points);
  const dents = points.map(
    (p) =>
      noise3(p[0] / grain, p[1] / grain, p[2] / grain, seed) * 0.7 +
      noise3((p[0] / grain) * 2.7, (p[1] / grain) * 2.7, (p[2] / grain) * 2.7, seed + 9) * 0.3,
  );
  const beds = weathered ? points.map(weathered) : null;
  const moved = points.map((p, i) => {
    const out = rough ? add(p, times(unit(sub(p, mid)), dents[i] * rough)) : p;
    return beds ? [mid[0] + (out[0] - mid[0]) * (1 - beds[i].inset), out[1], mid[2] + (out[2] - mid[2]) * (1 - beds[i].inset)] : out;
  });
  const normals = triangles.map(([a, b, c]) => cross(sub(moved[b], moved[a]), sub(moved[c], moved[a])));
  const around = points.map(() => []);
  triangles.forEach((t, k) => {
    for (let c = 0; c < 3; c++) around[t[c]].push(k);
  });
  const made = new Map(),
    [kind, shade, luck] = tone;
  triangles.forEach((t, k) => {
    const own = unit(normals[k]),
      corner = [0, 1, 2].map((c) => {
        const i = t[c];
        let n = [0, 0, 0];
        for (const other of around[i]) if (dot(unit(normals[other]), own) > crease) n = add(n, normals[other]);
        n = unit(n);
        // hollows and undersides hold shadow; edges that stand out are worn pale
        const light = clamp(
          shade * (beds ? beds[i].shade : 1) * (t[3] ? 1.14 : 0.92 + dents[i] * stain * 2) - Math.max(0, -n[1]) * 0.4,
          0.2,
          1.3,
        );
        const key = `${i},${Math.round(n[0] * 50)},${Math.round(n[1] * 50)},${Math.round(n[2] * 50)},${t[3] ? 1 : 0}`;
        let at = made.get(key);
        if (at === undefined) {
          at = s.point(moved[i], n, [kind, light, luck]);
          made.set(key, at);
        }
        return at;
      });
    s.i.push(...corner);
  });
}

// ------------------------------------------------------------------------------------------------------------- placing things

/** A turn about any axis, and a shift, in the form PLACE uses. */
function turned(axis, angle, at = [0, 0, 0]) {
  const [x, y, z] = unit(axis),
    c = Math.cos(angle),
    s = Math.sin(angle),
    k = 1 - c;
  return [
    c + x * x * k,
    y * x * k + z * s,
    z * x * k - y * s,
    x * y * k - z * s,
    c + y * y * k,
    z * y * k + x * s,
    x * z * k + y * s,
    y * z * k - x * s,
    c + z * z * k,
    at[0],
    at[1],
    at[2],
  ];
}
/** Points spread over a shape's skin, close enough together that nothing can slip between them. */
function skin(shape, gap) {
  const out = [],
    seen = new Set(),
    P = (i) => [shape.p[i * 3], shape.p[i * 3 + 1], shape.p[i * 3 + 2]];
  for (let k = 0; k < shape.i.length; k += 3) {
    const a = P(shape.i[k]),
      u = sub(P(shape.i[k + 1]), a),
      v = sub(P(shape.i[k + 2]), a);
    const n = Math.min(14, Math.max(1, Math.ceil(Math.max(length(u), length(v), length(sub(u, v))) / gap)));
    for (let i = 0; i <= n; i++)
      for (let j = 0; i + j <= n; j++) {
        const x = a[0] + (u[0] * i + v[0] * j) / n,
          y = a[1] + (u[1] * i + v[1] * j) / n,
          z = a[2] + (u[2] * i + v[2] * j) / n;
        // one point for each small cube of space is enough
        const key = (Math.round((x / gap) * 1.4) * 4096 + Math.round((y / gap) * 1.4)) * 4096 + Math.round((z / gap) * 1.4);
        if (!seen.has(key)) {
          seen.add(key);
          out.push(x, y, z);
        }
      }
  }
  return Float64Array.from(out);
}

/** The ground and whatever already lies on it, as a height for every small square. Things are let fall onto it. */
function floorOf(cell) {
  const top = new Map(),
    key = (x, z) => Math.floor(x / cell) * 8192 + Math.floor(z / cell),
    height = (x, z) => top.get(key(x, z)) ?? 0;
  const where = (points, m) => {
    const world = new Float64Array(points.length);
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i],
        y = points[i + 1],
        z = points[i + 2];
      world[i] = m[0] * x + m[3] * y + m[6] * z + m[9];
      world[i + 1] = m[1] * x + m[4] * y + m[7] * z + m[10];
      world[i + 2] = m[2] * x + m[5] * y + m[8] * z + m[11];
    }
    return world;
  };
  /** How high `points` must be lifted to lie on what is there, where their middle then is, and which way it would topple. */
  const rest = (points, m, tolerance = 0) => {
    const world = where(points, m),
      count = points.length / 3,
      below = new Float64Array(count);
    let lift = -Infinity,
      mx = 0,
      my = 0,
      mz = 0;
    for (let i = 0; i < count; i++) {
      const x = world[i * 3],
        y = world[i * 3 + 1],
        z = world[i * 3 + 2];
      below[i] = height(x, z) - y;
      lift = Math.max(lift, below[i]);
      mx += x;
      my += y;
      mz += z;
    }
    mx /= count;
    my = my / count + lift;
    mz /= count;
    if (!tolerance) return { lift, middle: my };
    // the points that touch: if the weight is not over them, the thing cannot stay
    let cx = 0,
      cz = 0,
      n = 0,
      reach = 0;
    for (let i = 0; i < count; i++)
      if (below[i] > lift - tolerance) {
        cx += world[i * 3];
        cz += world[i * 3 + 2];
        n++;
      }
    cx /= n;
    cz /= n;
    const over = Math.hypot(mx - cx, mz - cz),
      ax = (mx - cx) / (over || 1),
      az = (mz - cz) / (over || 1);
    // how far the touching points reach towards the side the weight hangs over
    for (let i = 0; i < count; i++)
      if (below[i] > lift - tolerance) reach = Math.max(reach, (world[i * 3] - cx) * ax + (world[i * 3 + 2] - cz) * az);
    return { lift, middle: my, topples: over > reach * 0.9 + tolerance, away: [ax, az] };
  };
  const take = (points, m) => {
    const world = where(points, m);
    for (let i = 0; i < world.length; i += 3) {
      const k = key(world[i], world[i + 2]);
      if (world[i + 1] > (top.get(k) ?? 0)) top.set(k, world[i + 1]);
    }
  };
  return { height, rest, take };
}

/**
 * Lets a piece (built about its own middle) fall at (x, z): it is turned over, a little at a time, for as long as that lowers it, and
 * slides off whatever cannot hold it. Returns where it came to rest, or nothing if that was higher than `ceiling` (it is left out).
 */
function drop(s, floor, piece, r, { x, z, axis = [1, 0, 0], angle = 0, gap, sink = 0.04, settle = 18, loose = 1, ceiling = Infinity }) {
  const points = skin(piece, gap);
  let m = turned(axis, angle, [x, 0, z]),
    now = null;
  for (let slide = 0; slide < 8; slide++) {
    // turned over while that lowers it; a few turns more after every slide
    now = floor.rest(points, m);
    for (let k = 0, step = 0.34 * loose; k < (slide ? 3 : settle); k++) {
      const tried = PLACE.join(turned([r.in(-1, 1), 0, r.in(-1, 1)], step * r.side()), [...m.slice(0, 9), 0, 0, 0]);
      tried[9] = m[9];
      tried[11] = m[11];
      const next = floor.rest(points, tried);
      if (next.middle < now.middle - 0.01) {
        m = tried;
        now = next;
      } else step *= 0.92;
    }
    now = floor.rest(points, m, gap * 0.6);
    if (!now.topples) break;
    m[9] += now.away[0] * gap * 2.2;
    m[11] += now.away[1] * gap * 2.2;
  }
  now = floor.rest(points, m, gap * 0.6);
  if (now.topples || now.middle > ceiling) return null;
  m[10] = now.lift - sink;
  floor.take(points, m);
  s.within(m, () => s.add(piece));
  return m;
}

// ----------------------------------------------------------------------------------------------------------------------- rock

/** A block with random faces cut from it: flatter and sharper when hard, many small cuts when soft and old. */
function cutBlock(r, L, w, h, d, cuts) {
  let faces = boxSolid(w, h, d);
  for (let k = 0; k < cuts; k++) {
    const tilt = L.order * 0.7,
      a = r.in(0, TAU),
      up = r.in(-0.5, 1);
    let n = unit([Math.cos(a), up, Math.sin(a)]);
    if (r.yes(tilt)) n = unit(n.map((v, i) => (Math.abs(v) === Math.max(...n.map(Math.abs)) ? v : v * 0.25 * (i + 1))));
    const far = (Math.abs(n[0]) * w) / 2 + (Math.abs(n[1]) * h) / 2 + (Math.abs(n[2]) * d) / 2;
    faces = cut(faces, n, far * r.in(0.64, 0.9));
  }
  return faces;
}

/** Divides every face that a plane crosses, keeping both halves: a line of corners to fold along, with nothing added inside. */
function score(faces, n, d) {
  return faces.flatMap((face) => {
    const low = [],
      high = [],
      p = face.points;
    for (let k = 0; k < p.length; k++) {
      const a = p[k],
        b = p[(k + 1) % p.length],
        da = dot(a, n) - d,
        db = dot(b, n) - d;
      if (da <= 0) low.push(a);
      if (da >= 0) high.push(a);
      if (da * db < 0) {
        const q = add(a, times(sub(b, a), da / (da - db)));
        low.push(q);
        high.push(q);
      }
    }
    return [low, high]
      .filter((points) => points.length > 2 && length(normalOf(points)) > 0.5)
      .map((points) => ({ points, worn: face.worn }));
  });
}

/** Beds of stone: lines scored round a mass, and how far each bed between them has weathered back. */
function beds(r, L, faces, height, dip) {
  const count = 2 + Math.round(mix(0, 2.4, L.hardness * 0.5 + L.age * 0.5) * r.in(0.7, 1.3)),
    n = unit([dip, 1, dip * 0.6]);
  const lip = height * mix(0.09, 0.035, L.hardness),
    depth = mix(0.035, 0.095, L.age * 0.6 + L.hardness * 0.4);
  const marks = Array.from({ length: count - 1 }, (_, k) => height * ((k + 1 + r.in(-0.3, 0.3)) / count - 0.5));
  const back = Array.from({ length: count }, (_, k) => (k % 2 ? depth * r.in(0.7, 1.3) : r.in(-0.02, 0.02)));
  const scored = marks.reduce((all, m) => score(score(all, n, m - lip / 2), n, m + lip / 2), faces);
  const weathered = (p) => {
    const h = dot(p, n);
    let inset = back[0],
      seam = 0;
    marks.forEach((m, k) => {
      inset = mix(inset, back[k + 1], clamp((h - m) / lip + 0.5));
      if (Math.abs(h - m) <= lip * 0.55) seam = 1;
    });
    return { inset, shade: 1 - inset * 2.2 - seam * 0.06 };
  };
  return { faces: scored, weathered };
}

/**
 * One rock, `size` metres across, standing on y = 0: a main mass with one or two smaller shoulders broken against it, so that the
 * outline has a large shape, a middle one and sharp small corners.
 */
export function rock(r, laws, { size = 4, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    seed = r.int(1, 1e9),
    far = detail < 0.5;
  const tall = size * mix(1.0, 0.48, L.gravity) * r.in(0.8, 1.2),
    dip = (1 - L.order) * r.in(-0.35, 0.35),
    side = r.in(0, TAU);
  const luck = r(),
    parts = [
      { w: 0.86, h: 1, d: 0.68, at: 0, share: 0.62 },
      { w: 0.52, h: r.in(0.4, 0.66), d: 0.52, at: 0.4, share: 0.25 },
      { w: 0.34, h: r.in(0.2, 0.34), d: 0.3, at: 0.54, share: 0.13 },
    ];
  // from far away the smallest shoulder cannot be told apart, so it is left out
  for (const [k, part] of parts.slice(0, far ? 2 : 3).entries()) {
    const w = size * part.w * r.in(0.88, 1.1),
      h = tall * part.h,
      d = size * part.d * r.in(0.88, 1.1);
    let faces = cutBlock(r, L, w, h, d, Math.round(mix(13, 7, L.hardness)) - k * 2);
    // the upright corners are broken off unevenly, or it reads as a crate
    for (const [x, z] of [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ]) {
      const n = unit([x * r.in(0.5, 1.5), r.in(-0.25, 0.6), z * r.in(0.5, 1.5)]);
      faces = cut(faces, n, ((Math.abs(n[0]) * w) / 2 + (Math.abs(n[1]) * h) / 2 + (Math.abs(n[2]) * d) / 2) * r.in(0.6, 0.86));
    }
    if (!far && k === 0) faces = chamfer(faces, size * mix(0.07, 0.016, L.hardness));
    const layered = far || k === 2 ? { faces } : beds(r, L, faces, h, dip);
    const turn = side + k * r.in(2, 3.6),
      lean = (1 - L.order) * r.in(-0.28, 0.28) * (k + 0.4),
      out = size * part.at * 0.8;
    const at = turned([Math.sin(turn), 0, Math.cos(turn)], lean, [Math.sin(turn) * out, h / 2 - size * 0.05, Math.cos(turn) * out]);
    s.within(at, () =>
      stone(s, layered.faces, {
        reach: size * (far ? 0.6 : 0.06),
        rough: size * mix(0.07, 0.055, L.hardness) * mix(0.6, 1.4, L.age) * (far ? 0.4 : 1),
        grain: size * mix(0.14, 0.24, L.hardness),
        seed: seed + k,
        crease: mix(0.3, 0.93, L.hardness),
        tone: [KIND.stone, 0.95, luck],
        most: (far ? 120 : 1490) * part.share,
        weathered: layered.weathered,
      }),
    );
  }
  return settleDown(s, size * 0.02);
}

/** Puts the lowest point just under y = 0, so that a thing is bedded in the ground and not balanced on it. */
function settleDown(s, sink) {
  let low = Infinity;
  for (let k = 1; k < s.p.length; k += 3) low = Math.min(low, s.p[k]);
  for (let k = 1; k < s.p.length; k += 3) s.p[k] -= low + sink;
  return s.finish();
}

// --------------------------------------------------------------------------------------------------------------------- rubble

/** A prism standing on its own middle: corners [x, z] anticlockwise seen from above, `h` high. Its ends are fanned from the centre. */
function prismSolid(ring, h) {
  const y = h / 2,
    faces = [];
  ring.forEach(([x, z], k) => {
    const [nx, nz] = ring[(k + 1) % ring.length];
    faces.push(
      [
        [x, -y, z],
        [nx, -y, nz],
        [nx, y, nz],
        [x, y, z],
      ],
      [
        [0, y, 0],
        [x, y, z],
        [nx, y, nz],
      ],
      [
        [0, -y, 0],
        [nx, -y, nz],
        [x, -y, z],
      ],
    );
  });
  return faces.map((points) => ({ points, worn: false }));
}
const roundRing = (sides, radius) =>
  Array.from({ length: sides }, (_, k) => {
    const a = (k / sides) * TAU,
      at = radius(k);
    return [Math.sin(a) * at, Math.cos(a) * at];
  });

/** A lone piece of stone, built about its own middle. */
function piece(faces, options) {
  const p = new Shape();
  stone(p, faces, options);
  return p;
}

/** A drum of a fallen column: fluted if the masons were careful, its ends broken. */
function drum(r, L, radius, h, far) {
  const flutes = far ? 4 : L.order > 0.45 ? 11 : 8,
    ragged = mix(0.01, 0.055, L.age);
  const ring = roundRing(flutes * 2, (k) => radius * (k % 2 ? mix(0.93, 0.86, L.hardness) : 1) * (r.yes(L.age * 0.15) ? 0.82 : 1));
  const faces = prismSolid(ring, h).map((f) => ({ worn: false, points: f.points }));
  // the same corner always moves the same way, so the broken ends stay closed
  const seed = r.int(1, 1e9),
    broken = (p) => [p[0], p[1] + noise3((p[0] * 3) / radius, p[1], (p[2] * 3) / radius, seed) * h * ragged * 2, p[2]];
  return piece(
    faces.map((f) => ({ worn: false, points: f.points.map(broken) })),
    { reach: h * 4, crease: mix(0.55, 0.9, L.hardness), seed, tone: [KIND.stone, 0.95, r()] },
  );
}

/** A flat slab broken out of a floor or wall, with the iron that held it bent out of its edge. */
function slab(r, L, w, d, far) {
  const corners = r.int(5, 7),
    ring = roundRing(corners, () => 0.5 * r.in(0.7, 1.25)).map(([x, z]) => [x * w, z * d]);
  const h = Math.min(w, d) * r.in(0.1, 0.15),
    seed = r.int(1, 1e9);
  const body = piece(prismSolid(ring, h), {
    reach: far ? w * 3 : w * 0.28,
    rough: far ? 0 : h * 0.28 * mix(0.5, 1.2, L.age),
    grain: h * 1.3,
    seed,
    crease: 0.82,
    tone: [KIND.stone, 0.92, r()],
    most: 220,
  });
  const iron = new Shape(),
    edge = r.int(0, corners - 1),
    bars = far ? 0 : r.int(2, 5),
    luck = r();
  const [a, b] = [ring[edge], ring[(edge + 1) % corners]],
    out = unit([a[0] + b[0], 0, a[1] + b[1]]);
  for (let k = 0; k < bars; k++) {
    const f = (k + 0.5 + r.in(-0.2, 0.2)) / bars,
      y = r.in(-0.25, 0.25) * h;
    let at = [mix(a[0], b[0], f) * 0.92, y, mix(a[1], b[1], f) * 0.92],
      way = out;
    const points = [at],
      droop = r.in(0.2, 0.75);
    for (let q = 0; q < 4; q++) {
      way = unit(add(way, [r.in(-0.35, 0.35), -droop * q * 0.3 + r.in(-0.2, 0.25), r.in(-0.35, 0.35)]));
      at = add(at, times(way, h * r.in(0.55, 1)));
      points.push(at);
    }
    iron.tube(points, h * 0.075, 4, [KIND.metal, 0.9, luck]);
  }
  return { body, iron };
}

/** What still stands of an arch: two piers of blocks, and as many wedge stones as stayed up on each side. */
function brokenArch(s, floor, r, L, size, far) {
  const span = size * r.in(0.24, 0.3),
    rise = size * mix(0.3, 0.17, L.gravity),
    thick = size * 0.085,
    deep = size * r.in(0.11, 0.14);
  const yaw = r.in(-0.6, 0.6) * (1.2 - L.order),
    away = [r.in(-0.08, 0.08) * size, 0, -size * r.in(0.08, 0.16)],
    luck = r();
  const home = PLACE.join(PLACE.at(...away), turned([0, 1, 0], yaw));
  const block = (faces, m, shade) => {
    const made = piece(far ? faces : chamfer(faces, thick * mix(0.14, 0.05, L.hardness)), {
      reach: far ? size : thick * 1.1,
      rough: far ? 0 : thick * 0.07 * (0.5 + L.age),
      grain: thick,
      seed: r.int(1, 1e9),
      crease: 0.75,
      tone: [KIND.stone, shade, luck + r.in(-0.15, 0.15)],
      most: 130,
    });
    const at = PLACE.join(home, m);
    floor.take(skin(made, size / 52), at);
    s.within(at, () => s.add(made));
  };
  const keep = [r.in(0.38, 0.5), r.in(0.12, 0.26)],
    flip = r.side();
  for (const [i, side] of [-flip, flip].entries()) {
    const courses = 3,
      each = rise / courses,
      tall = i ? courses - (r.yes(L.age) ? 1 : 0) : courses;
    for (let k = 0; k < tall; k++) {
      const wide = thick * (k === 0 ? 1.45 : 1.05) * r.in(0.95, 1.08);
      block(
        boxSolid(wide, each, deep * (k === 0 ? 1.2 : 1) * r.in(0.94, 1.05)),
        turned([0, 1, 0], r.in(-0.08, 0.08) * (1.2 - L.order), [side * span + r.in(-0.05, 0.05) * thick, each * (k + 0.5), 0]),
        k === 0 ? 0.82 : 0.95,
      );
    }
    if (tall < courses) continue;
    // the arch springs from the top of the pier: each wedge is cut to the curve
    const stones = 14,
      last = Math.round(stones * keep[i]);
    for (let k = 0; k < last; k++) {
      const a = (k / stones) * Math.PI + 0.008,
        b = ((k + 1) / stones) * Math.PI - 0.008,
        sag = k > 2 ? L.age * (k - 2) * 0.012 * size : 0;
      const at = (q, radius, z) => [side * Math.cos(q) * radius, rise + Math.sin(q) * radius - sag, z];
      const inner = span - thick / 2,
        outer = span + thick / 2,
        z = deep / 2;
      let faces = boxSolid(2, 2, 2);
      const corner = (p) => at(p[1] < 0 ? a : b, p[0] * side < 0 ? inner : outer, p[2] * z);
      faces = faces.map((f) => ({ worn: false, points: f.points.map(corner) }));
      // mirrored sides would turn the faces inside out
      const mid = centreOf(faces.flatMap((f) => f.points));
      faces = faces.map((f) =>
        dot(normalOf(f.points), sub(centreOf(f.points), mid)) < 0 ? { worn: false, points: f.points.slice().reverse() } : f,
      );
      const shifted = faces.map((f) => ({ worn: false, points: f.points.map((p) => sub(p, mid)) }));
      block(shifted, PLACE.at(mid[0], mid[1], mid[2]), k % 2 ? 0.88 : 1);
    }
  }
  return { home, span, deep };
}

/** Fallen building: `size` metres across. What is large lies low; what is small lies between and around it. */
export function rubble(r, laws, { size = 14, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    far = detail < 0.5,
    floor = floorOf(size / 48),
    small = dice(r.int(1, 1e9));
  const arch = brokenArch(s, floor, r, L, size, far),
    heap = [];
  const fall = (made, at, options = {}) => {
    const m = drop(s, floor, made, r, { x: at[0], z: at[1], gap: size / 58, sink: size * 0.004, loose: 1.4 - L.order, ...options });
    if (m) heap.push([m[9], m[11]]);
    return m;
  };
  const near = (spread) => {
    const a = r.in(0, TAU),
      d = size * spread * Math.sqrt(r());
    return [Math.cos(a) * d, Math.sin(a) * d + size * 0.05];
  };

  // one column, fallen in its length, its drums come apart where it struck
  const radius = size * r.in(0.047, 0.058),
    way = r.in(0, TAU) * (1 - L.order) + (Math.PI / 2) * L.order,
    drums = r.int(4, 5);
  let along = -drums * radius * 1.15;
  const start = near(0.08),
    from = [start[0], start[1] + size * 0.2];
  for (let k = 0; k < drums; k++) {
    const h = radius * r.in(1.8, 2.7),
      jolt = r.in(-1, 1) * radius * (1 - L.order) * 1.6;
    along += h / 2;
    const x = from[0] + Math.sin(way) * along - Math.cos(way) * jolt,
      z = from[1] + Math.cos(way) * along + Math.sin(way) * jolt;
    // lying: the drum's own axis turned flat, pointing the way the column fell
    fall(drum(r, L, radius, h, far), [x, z], { axis: [Math.cos(way), 0, -Math.sin(way)], angle: Math.PI / 2, settle: 5, loose: 0.4 });
    along += h / 2 + r.in(0.02, 0.5) * radius;
  }
  // slabs: broad things that came down on the rest and lean against it
  const slabs = Math.round(mix(2, 5, L.density));
  for (let k = 0; k < slabs; k++) {
    const { body, iron } = slab(r, L, size * r.in(0.2, 0.32) * (k ? 0.85 : 1.15), size * r.in(0.16, 0.25), far);
    const axis = [r.in(-1, 1), 0, r.in(-1, 1)],
      angle = r.in(0.15, 0.9);
    let m = null;
    // the slabs are too much of the picture to lose: if one cannot rest where it fell, it comes down elsewhere
    for (let again = 0; again < 3 && !m; again++)
      m = fall(body, near(0.3 + again * 0.08), { axis, angle, settle: 12, ceiling: size * 0.16 });
    if (m) s.within(m, () => s.add(iron));
  }
  // blocks, then stones, each thinner on the ground the farther out
  const block = (dice1, w, most) => {
    const faces = cutBlock(dice1, { ...L, order: 0.7 }, w, w * dice1.in(0.45, 0.7), w * dice1.in(0.6, 0.85), far ? 1 : dice1.int(3, 6));
    return piece(most > 60 ? chamfer(faces, w * mix(0.09, 0.035, L.hardness)) : faces, {
      reach: far || most <= 60 ? w * 4 : w * 0.45,
      rough: w * (most > 60 ? 0.045 : 0.09),
      grain: w * 0.4,
      seed: dice1.int(1, 1e9),
      crease: mix(0.45, 0.85, L.hardness),
      tone: [KIND.stone, dice1.in(0.85, 1.02), dice1()],
      most,
    });
  };
  const blocks = Math.round(mix(16, 30, L.density));
  for (let k = 0; k < blocks; k++) {
    const host = heap[r.int(0, heap.length - 1)],
      a = r.in(0, TAU),
      w = size * r.in(0.055, 0.12);
    fall(block(r, w, far ? 24 : 150), [host[0] + Math.cos(a) * size * 0.11, host[1] + Math.sin(a) * size * 0.11], {
      axis: [r.in(-1, 1), 0, r.in(-1, 1)],
      angle: r.in(0, 0.7),
      settle: 8,
      ceiling: size * 0.13,
    });
  }
  const stones = far ? 12 : Math.round(mix(75, 140, L.density * 0.5 + L.age * 0.5));
  // (the small ones stop when the budget of triangles is nearly spent)
  for (let k = 0; k < stones && s.i.length / 3 < 8850; k++) {
    const host = heap[small.int(0, heap.length - 1)],
      a = small.in(0, TAU),
      d = size * small.in(0.03, 0.2),
      w = size * (0.012 + 0.032 * small() ** 2);
    drop(s, floor, block(small, w, far ? 12 : 30), small, {
      x: host[0] + Math.cos(a) * d,
      z: host[1] + Math.sin(a) * d,
      gap: size / 60,
      sink: w * 0.12,
      settle: 4,
      ceiling: size * 0.12,
      angle: small.in(0, 0.6),
      axis: [small.in(-1, 1), 0, small.in(-1, 1)],
    });
  }
  return settleDown(s, size * 0.004);
}

// ----------------------------------------------------------------------------------------------------------------- growing things

/** A tapering limb along points, closed to a blunt tip so that no face in it is empty. */
function limb(s, points, radii, sides, tone) {
  let side = [1, 0, 0],
    before = null;
  const ringAt = (p, way, radius, t) => {
    side = unit(sub(side, times(way, dot(side, way))));
    if (length(side) < 0.5) side = unit(cross(way, [0, 0, 1]));
    const other = cross(way, side);
    return Array.from({ length: sides }, (_, q) => {
      const a = (q / sides) * TAU,
        n = add(times(side, Math.cos(a)), times(other, Math.sin(a)));
      return s.point(add(p, times(n, radius)), n, t);
    });
  };
  const toneAt = (k) => (typeof tone === 'function' ? tone(k / (points.length - 1)) : tone);
  let way = [0, 1, 0];
  points.forEach((p, k) => {
    way = unit(sub(points[Math.min(points.length - 1, k + 1)], points[Math.max(0, k - 1)]));
    const now = ringAt(p, way, radii[k], toneAt(k));
    if (before)
      for (let q = 0; q < sides; q++) {
        const n = (q + 1) % sides;
        s.i.push(before[q], before[n], now[n], before[q], now[n], now[q]);
      }
    before = now;
  });
  const end = points.length - 1,
    tip = s.point(add(points[end], times(way, radii[end] * 1.2)), way, toneAt(end));
  for (let q = 0; q < sides; q++) s.i.push(before[q], before[(q + 1) % sides], tip);
}

/** Long ribbons rooted together, `size` metres tall, with many steps up their length so that they can sway. */
export function weed(r, laws, { size = 4, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    far = detail < 0.5;
  const blades = far ? 6 : Math.round(mix(9, 13, L.density)),
    steps = far ? 7 : 24,
    across = far ? 1 : 3;
  const stream = r.in(0, TAU),
    pull = mix(0.1, 0.42, L.restlessness) * (1 - 0.6 * L.gravity) + 0.08;
  for (let k = 0; k < blades; k++) {
    // a few tall ones give the outline, the rest are young and fill the foot
    const tall = size * (k < 3 ? r.in(0.82, 1) : r.in(0.3, 0.72)),
      turn = k * 2.4 + r.in(-0.5, 0.5);
    const out = size * mix(0.34, 0.1, L.order) * r.in(0.4, 1.2),
      wide = tall * mix(0.022, 0.055, L.growth) * r.in(0.75, 1.3);
    const twist = r.in(-3.5, 3.5) * (1 - L.order * 0.6),
      wave = r.in(0, TAU),
      curl = r.in(1.6, 3.4),
      luck = r();
    const root = [Math.sin(turn) * size * 0.05 * r(), 0, Math.cos(turn) * size * 0.05 * r()],
      droop = k < 3 ? 0.1 : r.in(0.05, 0.5) * L.gravity;
    const spine = (v) => {
      const bend = out * v * v + Math.sin(v * curl * 2 + wave) * size * 0.04 * v,
        drift = pull * size * v * v * v;
      return [
        root[0] + Math.sin(turn) * bend + Math.sin(stream) * drift + Math.cos(turn) * Math.sin(v * 5 + wave) * size * 0.03 * v,
        tall * (v - droop * v * v * v),
        root[2] + Math.cos(turn) * bend + Math.cos(stream) * drift,
      ];
    };
    s.sheet(
      across,
      steps,
      (u, v) => {
        const a = turn + Math.PI / 2 + twist * v,
          edge = u * 2 - 1;
        const half = wide * (0.2 + 0.8 * Math.sin(Math.PI * clamp(v * 0.9 + 0.07)) ** 0.7);
        // the edges ruffle, the middle stays straight and stands a little proud, like a rib
        const ruffle = edge * edge * Math.sin(v * 38 + wave + edge) * half * 0.45 + (1 - Math.abs(edge)) * half * 0.3;
        const p = spine(v);
        return [p[0] + Math.sin(a) * edge * half + Math.cos(a) * ruffle, p[1], p[2] + Math.cos(a) * edge * half - Math.sin(a) * ruffle];
      },
      (u, v) => [KIND.growth, mix(0.3, 1.15, v) * (Math.abs(u - 0.5) < 0.2 ? 0.75 : 1), luck],
    );
    if (!far && k % 3 === 1) {
      for (let b = 0; b < 3; b++) {
        const at = spine(0.38 + b * 0.17),
          rad = wide * r.in(0.35, 0.6);
        s.within(PLACE.at(at[0] + rad, at[1], at[2]), () =>
          s.lathe(
            [
              [0, -rad],
              [rad * 0.85, -rad * 0.5],
              [rad, 0.1 * rad],
              [rad * 0.6, rad * 0.8],
              [0, rad],
            ],
            5,
            [KIND.growth, 1.1, r()],
          ),
        );
      }
    }
  }
  const stones = far ? 1 : 5;
  for (let k = 0; k < stones; k++) {
    const w = size * r.in(0.06, 0.16),
      a = r.in(0, TAU),
      d = k ? size * r.in(0.04, 0.12) : 0;
    s.within(PLACE.at(Math.cos(a) * d, w * 0.1, Math.sin(a) * d), () =>
      stone(s, cutBlock(r, L, w, w * 0.55, w * 0.8, 9), { reach: w * 4, rough: w * 0.12, grain: w, tone: [KIND.stone, 0.6, r()] }),
    );
  }
  return settleDown(s, size * 0.01);
}

/** A thick plate that fans out from a stalk, its rim ruffled: shelf coral, or a crystal plate when the laws are hard. */
function shelf(s, r, L, at, radius, turn, rings, around, luck) {
  const facets = L.hardness > 0.6,
    sweep = r.in(2.8, 5.2),
    wave = r.in(0, TAU),
    lobes = facets ? 3 : r.in(5, 9),
    thick = radius * 0.13,
    lift = r.in(0.1, 0.35);
  const spot = (u, v, under) => {
    const a = turn + (u - 0.5) * sweep,
      rim =
        radius *
        (1 + (facets ? 0 : 0.14) * Math.sin(u * lobes * sweep + wave)) *
        (0.55 + 0.45 * Math.sin(Math.PI * clamp(u * 0.86 + 0.07)));
    const d = mix(radius * 0.06, rim, v),
      y = lift * d + Math.sin(u * sweep * lobes * 0.7 + wave) * radius * 0.09 * v * v;
    return [at[0] + Math.sin(a) * d, at[1] + y - (under ? thick * (1 - v) + radius * 0.015 : 0), at[2] + Math.cos(a) * d];
  };
  s.sheet(
    around,
    rings,
    (u, v) => spot(u, v, false),
    (u, v) => [KIND.growth, 0.7 + 0.6 * v * v, luck],
  );
  s.sheet(
    around,
    rings,
    (u, v) => spot(1 - u, v, true),
    (u, v) => [KIND.growth, 0.55 + 0.4 * v, luck],
  );
}

/**
 * Coral, `size` metres across. One rule of branching: order flattens it into a fan, hardness makes its limbs angular and its
 * joints carry plates, growth makes it fork more and end in fat round tips.
 */
export function coral(r, laws, { size = 3, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    far = detail < 0.5,
    most = far ? 420 : 4450;
  const flat = smooth(0.35, 0.95, L.order),
    plates = clamp((1 - L.growth) * 0.75 + L.hardness * 0.45 - 0.35) * (1 - flat * 0.8),
    face = r.in(0, TAU);
  const flatten = (way) => {
    const nx = Math.sin(face),
      nz = Math.cos(face),
      off = (way[0] * nx + way[2] * nz) * flat * 0.93;
    return unit([way[0] - nx * off, way[1], way[2] - nz * off]);
  };
  const fleshy = L.growth * (1 - L.hardness),
    thickness = size * mix(0.06, 0.04, L.hardness) * mix(1, 1.5, fleshy) * mix(0.8, 1.3, L.gravity) * mix(1, 0.6, flat),
    queue = [];
  const trunks = Math.max(2, Math.round(mix(2, 5, L.density) * (1 - flat * 0.4)));
  for (let k = 0; k < trunks; k++) {
    const a = k * 2.4 + r.in(-0.4, 0.4),
      from = [Math.sin(a) * size * 0.1, 0, Math.cos(a) * size * 0.1];
    queue.push({
      from,
      way: flatten(unit([Math.sin(a), 0.85, Math.cos(a)])),
      long: size * r.in(0.2, 0.3) * (k ? 0.75 : 1) * mix(1, 0.78, fleshy),
      wide: thickness * (k ? 0.75 : 1),
      depth: 0,
    });
  }
  // grown a generation at a time, so that the budget runs out evenly all round
  for (let next = 0; next < queue.length && s.i.length / 3 < most; next++) {
    const { from, way, long, wide, depth } = queue[next],
      sides = far ? 3 : Math.max(5, 7 - depth);
    const bend = [r.in(-1, 1), r.in(-0.3, 1), r.in(-1, 1)].map((v) => v * mix(0.45, 0.12, L.hardness));
    // a fine net joins the ribs of a fan
    if (!far && flat > 0.3 && depth > 1 && next % 2 && length(sub(queue[next - 1].from, from)) < long * 1.2) {
      const other = queue[next - 1];
      limb(s, [add(from, times(way, long * 0.55)), add(other.from, times(other.way, other.long * 0.55))], [wide * 0.3, wide * 0.3], 3, [
        KIND.growth,
        0.8,
        r(),
      ]);
    }
    const mid = add(add(from, times(way, long * 0.5)), times(flatten(unit(bend)), long * mix(0.14, 0.05, L.hardness)));
    const onward = flatten(unit(add(way, [0, mix(0.45, 0.25, fleshy), 0]))),
      end = add(mid, times(onward, long * 0.5)),
      tip = depth >= (far ? 2 : flat > 0.5 ? 5 : 4);
    const luck = r(),
      fat = tip ? mix(0.8, 1.35, L.growth * (1 - L.hardness)) : 0.68;
    const paint = (t) => [KIND.growth, clamp(0.45 + depth * 0.16 + t * 0.2 + (tip && t === 1 ? 0.2 : 0), 0, 1.3), luck];
    // fleshy coral ends in a swollen knob; hard coral in a point
    if (tip && fleshy > 0.3 && !far)
      limb(s, [from, mid, end, add(end, times(onward, wide * 0.9))], [wide, wide * 0.8, wide * fat * 1.15, wide * fat * 0.9], sides, paint);
    else limb(s, [from, mid, end], [wide, wide * 0.82, wide * fat], sides, paint);
    if (depth > 0 && plates > 0.12 && r.yes(plates * (tip ? 0.3 : 0.65)))
      shelf(s, r, L, mid, long * r.in(0.7, 1.15), r.in(0, TAU), far ? 1 : 3, far ? 6 : 14, r());
    if (tip) continue;
    const forks = r.yes(mix(mix(0.12, 0.7, L.growth), 0.8, flat)) ? 3 : 2;
    for (let k = 0; k < forks; k++) {
      const spread = [r.in(-1, 1), r.in(-0.25, 0.7), r.in(-1, 1)];
      // in a fan the children part to left and right within its plane, like the fingers of a hand
      const apart = (k - (forks - 1) / 2) * 1.1 * flat,
        across = [Math.cos(face) * apart, 0, -Math.sin(face) * apart];
      queue.push({
        from: end,
        way: flatten(unit(add(add(onward, across), times(spread, mix(1.0, 0.7, L.hardness) * (1 - flat * 0.5))))),
        long: long * r.in(0.66, 0.9),
        wide: wide * fat * r.in(0.82, 0.98),
        depth: depth + 1,
      });
    }
  }
  const w = size * 0.36;
  s.within(PLACE.at(0, w * 0.05, 0), () =>
    stone(s, cutBlock(r, L, w, w * 0.34, w * 0.8, 11), {
      reach: w * (far ? 4 : 0.3),
      rough: w * 0.11,
      grain: w * 0.22,
      tone: [KIND.stone, 0.6, r()],
      most: far ? 30 : 320,
    }),
  );
  return settleDown(s, size * 0.02);
}

// ----------------------------------------------------------------------------------------------------------------------- the lamp

const curve = (count, at) => Array.from({ length: count + 1 }, (_, k) => at(k / count));

/** An old street lamp, `size` metres tall, leaning, with a lantern that still burns. */
export function lampPost(r, laws, { size = 6, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    far = detail < 0.5,
    sides = far ? 4 : 12,
    luck = r(),
    iron = [KIND.metal, 0.9, luck];
  const u = size / 6,
    lean = mix(0.03, 0.2, L.age) * r.in(0.6, 1.3) * (1.2 - L.order),
    about = r.in(0, TAU);
  // the plinth stays in the ground; what stands on it has been pushed over
  s.lathe(
    [
      [0.42 * u, 0],
      [0.42 * u, 0.14 * u],
      [0.3 * u, 0.2 * u],
      [0.27 * u, 0.55 * u],
      [0.31 * u, 0.6 * u],
      [0.17 * u, 0.68 * u],
    ],
    far ? 4 : 8,
    [KIND.stone, 0.85, r()],
    { smooth: false },
  );
  s.within(turned([Math.sin(about), 0, Math.cos(about)], lean, [0, 0.6 * u, 0]), () => {
    const top = 4.35 * u,
      bow = r.in(0.02, 0.12) * u * L.age;
    const shaft = [
      [0.17, 0],
      [0.19, 0.12],
      [0.13, 0.2],
      [0.14, 0.95],
      [0.17, 1.02],
      [0.105, 1.1],
    ].map(([w, y]) => [w * u, y * u]);
    s.lathe([...shaft, [0.072 * u, top], [0.12 * u, top + 0.06 * u], [0.06 * u, top + 0.14 * u]], sides, iron, {
      smooth: L.hardness < 0.6,
    });
    if (!far)
      for (const y of [1.6, 2.9, 3.85])
        s.lathe(
          [
            [0.08 * u, y * u - 0.06 * u],
            [0.125 * u, y * u],
            [0.08 * u, y * u + 0.06 * u],
          ],
          sides,
          [KIND.metal, 1.2, r()],
        );
    // the arm sweeps out and the lantern hangs from its end
    const reach = r.in(0.75, 1.05) * u,
      rise = r.in(0.55, 0.8) * u;
    const arm = curve(far ? 4 : 14, (t) => [
      (reach * (1 - Math.cos(t * Math.PI * 0.8))) / 1.81,
      top + Math.sin(t * Math.PI * 0.8) * rise,
      bow * Math.sin(t * 3),
    ]);
    limb(
      s,
      arm,
      arm.map((_, k) => mix(0.055, 0.032, k / (arm.length - 1)) * u),
      far ? 3 : 7,
      iron,
    );
    if (!far) {
      const scroll = curve(20, (t) => {
        const a = t * TAU * 1.35,
          d = mix(0.34, 0.07, t) * u;
        return [0.07 * u + d * 0.95 - Math.cos(a) * d, top + 0.12 * u + Math.sin(a) * d, 0];
      });
      limb(
        s,
        scroll,
        scroll.map(() => 0.018 * u),
        5,
        iron,
      );
      s.tube(
        curve(12, (t) => [-0.1 * u - t * r.in(0.5, 0.52) * u, top * (1 - t * t) - 0.6 * u * t + 0.03 * u, Math.sin(t * 4) * 0.12 * u]),
        0.012 * u,
        4,
        [KIND.metal, 0.6, r()],
      );
      s.within(PLACE.at(0, 3.2 * u, 0), () =>
        s.tube(
          [
            [-0.34 * u, 0, 0],
            [0.34 * u, 0, 0],
          ],
          0.022 * u,
          6,
          iron,
        ),
      );
    }
    const end = arm[arm.length - 1],
      hang = end[1] - 0.2 * u;
    limb(s, [end, [end[0], hang, end[2]]], [0.012 * u, 0.012 * u], far ? 3 : 4, iron);
    s.within(turned([0, 0, 1], r.in(-0.22, 0.22) * L.age, [end[0], hang, end[2]]), () => lantern(s, r, L, u, far, iron));
  });
  return settleDown(s, size * 0.01);
}

/** A six-sided lantern hanging below y = 0: roof, frame, a little broken glass, and the flame. */
function lantern(s, r, L, u, far, iron) {
  const sides = far ? 4 : 6,
    high = -0.14 * u,
    low = -0.66 * u,
    wide = 0.25 * u,
    narrow = 0.16 * u;
  s.lathe(
    [
      [wide * 1.35, high],
      [wide * 1.28, high + 0.04 * u],
      [wide * 0.55, high + 0.15 * u],
      [wide * 0.18, high + 0.18 * u],
      [0, high + 0.27 * u],
    ],
    sides,
    iron,
    { smooth: false },
  );
  s.lathe(
    [
      [0, high - 0.005 * u],
      [wide * 1.35, high],
    ],
    sides,
    [KIND.metal, 0.45, iron[2]],
    { smooth: false },
  );
  s.lathe(
    [
      [0, low - 0.14 * u],
      [narrow * 0.5, low - 0.07 * u],
      [narrow * 1.1, low - 0.03 * u],
      [narrow * 1.05, low],
      [0, low + 0.005 * u],
    ],
    sides,
    iron,
    { smooth: false },
  );
  const gone = r.int(0, sides - 1);
  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * TAU,
      b = ((k + 1) / sides) * TAU,
      P = (q, radius, y) => [Math.sin(q) * radius, y, Math.cos(q) * radius];
    s.tube([P(a, narrow, low), P(a, wide, high)], 0.016 * u, far ? 3 : 4, iron);
    if (far) continue;
    s.tube([P(a, wide, high - 0.02 * u), P(b, wide, high - 0.02 * u)], 0.014 * u, 4, iron);
    // a jagged shard of glass left in some of the frames
    if (k !== gone && r.yes(0.6 - L.age * 0.35))
      s.face(
        [P(a, narrow, low), P(b, narrow, low), P(mix(a, b, r.in(0.2, 0.8)), mix(narrow, wide, 0.55), mix(low, high, r.in(0.25, 0.7)))],
        [KIND.glass, 1, r()],
      );
  }
  const flame = 0.11 * u;
  s.within(PLACE.at(0, (high + low) / 2, 0), () =>
    s.lathe(
      [
        [0, -flame],
        [flame * 0.7, -flame * 0.55],
        [flame * 0.8, 0],
        [flame * 0.45, flame * 0.75],
        [0, flame * 1.35],
      ],
      far ? 4 : 10,
      [KIND.lamp, 1, r()],
    ),
  );
}

// ---------------------------------------------------------------------------------------------------------------------- the wreck

/** A beam of square section from a to b. */
function beam(s, a, b, wide, tone) {
  s.tube([a, b], wide * 0.75, 4, tone);
}

/** A spoked wheel with a tyre, its axle along x. */
function wheel(s, r, at, radius, far, bare) {
  s.within(PLACE.join(PLACE.at(...at), turned([0, 0, 1], Math.PI / 2)), () => {
    const w = radius * 0.36,
      sides = far ? 8 : 22;
    const tyre = [
      [0.72, -1],
      [0.95, -1],
      [1, -0.55],
      [1, 0.55],
      [0.95, 1],
      [0.72, 1],
      [0.72, -1],
    ].map(([q, y]) => [radius * q, w * y]);
    if (!bare || far) s.lathe(tyre, sides, [KIND.stone, 0.35, r()]);
    if (!far)
      s.lathe(
        [
          [radius * 0.6, -w * 0.8],
          [radius * 0.72, -w * 0.6],
          [radius * 0.72, w * 0.6],
          [radius * 0.6, w * 0.8],
        ],
        sides,
        [KIND.metal, 0.85, r()],
      );
    s.lathe(
      [
        [0, -w * 1.25],
        [radius * 0.2, -w * 1.1],
        [radius * 0.24, w * 0.9],
        [radius * 0.14, w * 1.3],
        [0, w * 1.35],
      ],
      far ? 5 : 10,
      [KIND.metal, 1.1, r()],
    );
    if (far) return;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU,
        out = (q) => [Math.sin(a) * radius * q, 0, Math.cos(a) * radius * q];
      beam(s, out(0.2), out(0.64), radius * 0.05, [KIND.metal, 0.75, r()]);
      s.within(PLACE.at(Math.sin(a + 0.4) * radius * 0.33, w * 1.15, Math.cos(a + 0.4) * radius * 0.33), () =>
        s.box(radius * 0.07, radius * 0.09, radius * 0.07, [KIND.metal, 1.25, r()]),
      );
    }
  });
}

/** A railing: posts and two bars along points, some posts bent and some gone. */
function railing(s, r, L, points, high, far) {
  const tone = [KIND.metal, 0.95, r()];
  const tops = points.map((p) =>
    r.yes(L.age * 0.18) ? null : add(p, [r.in(-1, 1) * L.age * high * 0.2, high, r.in(-1, 1) * L.age * high * 0.1]),
  );
  tops.forEach((top, k) => {
    if (!top) return;
    beam(s, points[k], top, high * 0.035, tone);
    if (k && tops[k - 1] && !far)
      for (const f of [1, 0.55])
        beam(
          s,
          add(points[k - 1], times(sub(tops[k - 1], points[k - 1]), f)),
          add(points[k], times(sub(top, points[k]), f)),
          high * 0.028,
          tone,
        );
  });
}

/** A cabin: framed walls with openings of a human size, a ribbed roof, a door. `torn` of its panels and panes are missing. */
function cabin(s, r, L, w, h, d, far, torn) {
  const luck = r(),
    sheet = () => [KIND.metal, r.in(0.82, 1.02), clamp(luck + r.in(-0.12, 0.12))],
    frame = [KIND.metal, 1.18, r()];
  const walls = [
    [w, d / 2, 0],
    [d, w / 2, Math.PI / 2],
    [w, d / 2, Math.PI],
    [d, w / 2, -Math.PI / 2],
  ];
  walls.forEach(([long, out, turn], side) =>
    s.within(PLACE.turn(turn), () => {
      const bays = Math.max(2, Math.round(long / (h * (far ? 1 : 0.42)))),
        each = long / bays,
        door = side === 1 ? r.int(0, bays - 1) : -1;
      for (let k = 0; k <= bays; k++) beam(s, [-long / 2 + k * each, 0, out], [-long / 2 + k * each, h, out], h * 0.028, frame);
      if (!far) for (const y of [0.45, 0.84]) beam(s, [-long / 2, h * y, out], [long / 2, h * y, out], h * 0.02, frame);
      for (let k = 0; k < bays; k++) {
        const x0 = -long / 2 + k * each + h * 0.02,
          x1 = x0 + each - h * 0.04;
        const panel = (y0, y1, tone, inset = 0.015) =>
          s.face(
            [
              [x0, y0, out - h * inset],
              [x1, y0, out - h * inset],
              [x1, y1, out - h * inset],
              [x0, y1, out - h * inset],
            ],
            tone,
          );
        if (k === door) {
          if (!far) {
            panel(0, h * 0.83, [KIND.metal, 0.55, luck], 0.06);
            panel(h * 0.5, h * 0.74, [KIND.glass, 0.8, r()], 0.05);
          }
          continue;
        }
        if (!r.yes(torn * 0.6)) panel(0, h * 0.44, sheet());
        panel(h * 0.85, h, sheet());
        if (far) {
          if (r.yes(0.3)) panel(h * 0.47, h * 0.82, [KIND.lit, 1, r()], 0.03);
          continue;
        }
        const kind = r.pick({ lit: 0.12 + (1 - L.age) * 0.1, glass: 0.5 - torn * 0.4, open: 0.2 + torn, broken: torn });
        if (kind === 'lit' || kind === 'glass') panel(h * 0.47, h * 0.82, [kind === 'lit' ? KIND.lit : KIND.glass, 1, r()], 0.045);
        if (kind === 'broken')
          s.face(
            [
              [x0, h * 0.47, out - h * 0.02],
              [x1, h * 0.47, out - h * 0.02],
              [mix(x0, x1, r()), h * r.in(0.55, 0.72), out - h * 0.02],
            ],
            [KIND.glass, 1, r()],
          );
        beam(s, [x0, h * 0.465, out + h * 0.02], [x1, h * 0.465, out + h * 0.02], h * 0.016, frame);
      }
    }),
  );
  // the roof: ribs across, and sheets over them where they have not been lost
  const ribs = Math.max(3, Math.round(d / (h * 0.45))),
    crown = h * mix(0.22, 0.05, L.hardness),
    across = far ? 2 : 6;
  const arch = (t, z) => [(t - 0.5) * w * 1.08, h + Math.sin(t * Math.PI) * crown, z];
  for (let k = 0; k < ribs; k++) {
    const z0 = -d / 2 + (k * d) / ribs,
      z1 = z0 + d / ribs;
    if (!far)
      s.tube(
        curve(6, (t) => arch(t, z0 + h * 0.02)),
        h * 0.02,
        4,
        frame,
      );
    if (r.yes(torn * 0.55)) continue;
    const tone = sheet();
    for (let q = 0; q < across; q++) {
      const a = arch(q / across, z0),
        b = arch((q + 1) / across, z0);
      s.face([a, [a[0], a[1], z1], [b[0], b[1], z1], b], tone);
    }
  }
}

/** A coach: a ladder of a frame on wheels, a long body, a driver's end. Length `size`, nose towards +z. */
function coach(s, r, L, size, far) {
  const wide = size * 0.19,
    radius = size * 0.072,
    floorAt = radius * 1.55,
    high = size * mix(0.21, 0.155, L.gravity),
    torn = clamp(L.age * 0.9 - 0.15);
  const frame = () => [KIND.metal, r.in(0.6, 0.85), r()];
  for (const x of [-wide * 0.34, wide * 0.34])
    s.within(PLACE.at(x, floorAt - size * 0.03, 0), () => s.box(size * 0.018, size * 0.03, size * 0.94, frame(), size * 0.003));
  for (let k = 0; k < (far ? 3 : 10); k++)
    beam(
      s,
      [-wide / 2, floorAt - size * 0.015, size * (k / 10 - 0.45)],
      [wide / 2, floorAt - size * 0.015, size * (k / 10 - 0.45)],
      size * 0.008,
      frame(),
    );
  const lost = r.yes(L.age) ? r.int(0, 5) : -1;
  [0.33, -0.22, -0.34].forEach((f, a) =>
    [-1, 1].forEach((side, q) => {
      if (a * 2 + q !== lost) wheel(s, r, [side * wide * 0.49, radius, size * f], radius, far, r.yes(torn * 0.3));
      // a wheel that has come off lies flat beside the place it left
      else
        s.within(turned([0, 0, 1], Math.PI / 2 + 0.06, [side * wide * 1.1, radius * 0.25, size * f - radius]), () =>
          wheel(s, r, [0, 0, 0], radius, far, false),
        );
      beam(s, [0, radius, size * f], [side * wide * 0.47, radius, size * f], size * 0.008, frame());
      if (!far)
        s.tube(
          curve(8, (t) => [
            side * wide * 0.52,
            radius + Math.sin(t * Math.PI) * radius * 1.3,
            size * f + Math.cos(t * Math.PI) * radius * 1.25,
          ]),
          size * 0.008,
          4,
          frame(),
        );
    }),
  );
  // the floor, plank by plank
  const planks = far ? 4 : 30;
  for (let k = 0; k < planks; k++) {
    const z = size * (-0.47 + (0.78 * (k + 0.5)) / planks);
    if (!r.yes(torn * 0.2))
      s.within(PLACE.at(0, floorAt, z), () =>
        s.box(wide, size * 0.008, ((size * 0.78) / planks) * 0.9, [KIND.stone, r.in(0.5, 0.75), r()]),
      );
  }
  s.within(PLACE.at(0, floorAt + size * 0.008, -size * 0.08), () => cabin(s, r, L, wide, high, size * 0.78, far, torn));
  // the driver's end: lower, with a grille, lamps and the lid of the engine standing open
  s.within(PLACE.at(0, floorAt - size * 0.02, size * 0.39), () => {
    s.box(wide * 0.86, high * 0.42, size * 0.15, [KIND.metal, 0.95, r()], size * 0.02);
    if (far) return;
    for (let k = 0; k < 7; k++)
      s.within(PLACE.at(wide * (k / 6 - 0.5) * 0.55, high * 0.06, size * 0.077), () =>
        s.box(wide * 0.035, high * 0.28, size * 0.008, [KIND.metal, 1.25, r()]),
      );
    for (const x of [-1, 1])
      s.within(turned([1, 0, 0], Math.PI / 2, [x * wide * 0.34, high * 0.3, size * 0.076]), () =>
        s.lathe(
          [
            [0.028 * size, 0],
            [0.026 * size, 0.018 * size],
            [0.015 * size, 0.022 * size],
            [0, 0.024 * size],
          ],
          10,
          [KIND.glass, 1, r()],
        ),
      );
    s.within(turned([0, 0, 1], 0.9 * L.age, [-wide * 0.43, high * 0.43, 0]), () =>
      s.within(PLACE.at(wide * 0.43, 0, 0), () => s.box(wide * 0.84, size * 0.008, size * 0.14, [KIND.metal, 1.05, r()], size * 0.002)),
    );
  });
  beam(s, [-wide * 0.56, floorAt - size * 0.025, size * 0.485], [wide * 0.56, floorAt - size * 0.035, size * 0.49], size * 0.014, frame());
  if (far) return;
  const top = floorAt + high * (1 + 0.45 * mix(0.22, 0.05, L.hardness));
  for (const x of [-0.4, 0.4])
    railing(
      s,
      r,
      L,
      curve(6, (t) => [wide * x, top, size * (-0.42 + t * 0.55)]),
      high * 0.18,
      far,
    );
  // a ladder up the back, seats within, a slack pipe and a tank below
  for (const x of [-0.12, 0.12])
    beam(s, [wide * x, floorAt - size * 0.05, -size * 0.485], [wide * x, top + high * 0.1, -size * 0.485], size * 0.004, frame());
  for (let k = 0; k < 9; k++)
    beam(
      s,
      [-wide * 0.12, floorAt + k * high * 0.14, -size * 0.485],
      [wide * 0.12, floorAt + k * high * 0.14, -size * 0.485],
      size * 0.003,
      frame(),
    );
  for (let k = 0; k < 7; k++)
    for (const x of [-0.27, 0.27]) {
      if (r.yes(torn * 0.35)) continue;
      s.within(turned([0, 1, 0], r.in(-0.3, 0.3) * L.age, [wide * x, floorAt + size * 0.008, size * (-0.39 + k * 0.1)]), () => {
        s.box(wide * 0.3, high * 0.22, size * 0.035, [KIND.stone, 0.55, r()], size * 0.005);
        s.within(PLACE.at(0, high * 0.22, -size * 0.014), () =>
          s.box(wide * 0.3, high * 0.25, size * 0.01, [KIND.stone, 0.65, r()], size * 0.003),
        );
      });
    }
  s.tube(
    curve(14, (t) => [-wide * 0.54, floorAt - size * 0.01 - Math.sin(t * Math.PI) * size * 0.035, size * (-0.4 + t * 0.7)]),
    size * 0.006,
    6,
    [KIND.metal, 0.7, r()],
  );
  s.within(turned([1, 0, 0], Math.PI / 2, [wide * 0.3, floorAt - size * 0.045, -size * 0.2]), () =>
    s.lathe(
      [
        [0, 0],
        [size * 0.03, 0.008 * size],
        [size * 0.03, size * 0.16],
        [0, size * 0.17],
      ],
      12,
      [KIND.metal, 0.8, r()],
    ),
  );
}

/** A working boat: planks on ribs, a deck, a wheelhouse, a fallen mast. Length `size`, bow towards +z. */
function boat(s, r, L, size, far) {
  const beamHalf = size * r.in(0.13, 0.16),
    deep = size * mix(0.15, 0.11, L.gravity),
    torn = clamp(L.age * 0.85 - 0.15),
    round = mix(1, 0.35, L.hardness);
  const half = (t) => beamHalf * Math.max(0.02, Math.min(1, (1 - t) * 2.6) ** 0.65) * (0.62 + 0.38 * smooth(0, 0.35, t));
  const keel = (t) => deep * (0.55 * smooth(0.72, 1, t) ** 2 + 0.2 * (1 - smooth(0, 0.2, t))),
    sheer = (t) => deep * (1 + 0.45 * t ** 3 + 0.12 * (1 - t) ** 2);
  // a point on the hull: t from stern to bow, v from keel to rail
  const hull = (t, v, side, proud = 1) => {
    const a = (v * Math.PI) / 2,
      x = mix(v, Math.sin(a) ** 0.75, round) * half(t) * proud,
      y = keel(t) + (sheer(t) - keel(t)) * mix(v ** 1.6, 1 - Math.cos(a), round);
    return [x * side, y, (t - 0.5) * size + 0.06 * size * smooth(0.8, 1, t) * v];
  };
  const strakes = far ? 3 : 9,
    along = far ? 6 : 24,
    luck = r();
  const holes = Array.from({ length: 7 }, () => [r.in(0.08, 0.92), r.in(0.2, 0.85), r.side(), r.in(0.06, 0.18) * torn * 2]);
  const holed = (t, v, side) => holes.some(([ht, hv, hs, hr]) => hs === side && Math.hypot(t - ht, (v - hv) * 0.4) < hr);
  for (const side of [-1, 1])
    for (let q = 0; q < strakes; q++) {
      const shade = r.in(0.4, 0.7),
        own = clamp(luck + r.in(-0.25, 0.25)),
        v0 = q / strakes,
        v1 = (q + 0.93) / strakes;
      for (let k = 0; k < along; k++) {
        const t0 = k / along,
          t1 = (k + 1) / along;
        if (holed((t0 + t1) / 2, (v0 + v1) / 2, side)) continue;
        // each plank stands a little proud of the one below, as laid planks do
        const points = [hull(t0, v0, side, 1.018), hull(t1, v0, side, 1.018), hull(t1, v1, side), hull(t0, v1, side)];
        s.face(side > 0 ? points : points.reverse(), [q === strakes - 2 ? KIND.metal : KIND.stone, shade, own]);
      }
    }
  const ribs = far ? 4 : 17;
  for (let k = 0; k < ribs; k++)
    for (const side of [-1, 1])
      s.tube(
        curve(far ? 2 : 7, (v) => hull((k + 0.6) / (ribs + 0.6), v, side, 0.95)),
        size * 0.006,
        4,
        [KIND.stone, 0.55, r()],
      );
  const fine = far ? 6 : 24,
    round6 = far ? 4 : 6;
  s.tube(
    curve(fine, (t) => add(hull(t, 0, 1), [0, -size * 0.006, 0])),
    size * 0.012,
    round6,
    [KIND.stone, 0.7, r()],
  );
  for (const side of [-1, 1])
    s.tube(
      curve(fine, (t) => hull(t, 1, side, 1.03)),
      size * 0.011,
      round6,
      [KIND.stone, 1.1, r()],
    );
  s.tube(
    curve(6, (v) => hull(1, v, 1)),
    size * 0.01,
    4,
    [KIND.stone, 1, r()],
  );
  s.face([hull(0, 0, 1), hull(0, 0.5, 1), hull(0, 1, 1), hull(0, 1, -1), hull(0, 0.5, -1)], [KIND.stone, 0.7, luck]);
  // the deck, in planks that run fore and aft
  const planks = far ? 2 : 9,
    lengths = far ? 5 : 14;
  for (let q = 0; q < planks; q++)
    for (let k = 0; k < lengths; k++) {
      const at = (t, f) => [half(t) * f * 0.97, sheer(t) * 0.86, (t - 0.5) * size],
        f0 = (q / planks) * 2 - 1,
        f1 = ((q + 0.92) / planks) * 2 - 1;
      const t0 = k / lengths,
        t1 = (k + 0.985) / lengths;
      if (!r.yes(torn * 0.25)) s.face([at(t0, f0), at(t0, f1), at(t1, f1), at(t1, f0)], [KIND.stone, r.in(0.7, 0.95), r()]);
    }
  const deck = sheer(0.3) * 0.86,
    houseHigh = size * 0.15;
  s.within(PLACE.at(0, deck, -size * 0.2), () => cabin(s, r, L, beamHalf * 1.15, houseHigh, size * 0.24, far, torn));
  // funnel, and the mast that snapped and fell across the rail
  s.within(turned([0, 0, 1], r.in(-0.3, 0.3) * L.age, [0, deck + houseHigh, -size * 0.27]), () => {
    s.lathe(
      [
        [size * 0.032, 0],
        [size * 0.028, size * 0.11],
        [size * 0.034, size * 0.115],
        [size * 0.034, size * 0.13],
        [size * 0.024, size * 0.13],
        [size * 0.022, size * 0.07],
      ],
      far ? 6 : 16,
      [KIND.metal, 0.85, r()],
    );
  });
  const foot = [0, sheer(0.62) * 0.86, size * 0.12],
    stump = add(foot, [0, size * 0.13, 0]),
    fallen = [r.side() * beamHalf * 1.6, sheer(0.5) * 0.9, size * r.in(0.24, 0.36)];
  limb(s, [foot, stump], [size * 0.016, size * 0.013], far ? 4 : 9, [KIND.stone, 0.85, r()]);
  limb(s, [add(stump, [0.01 * size, -0.01 * size, 0]), fallen], [size * 0.013, size * 0.007], far ? 4 : 9, [KIND.stone, 0.9, r()]);
  if (far) return;
  for (const end of [[0, sheer(1), size * 0.53], [-beamHalf, sheer(0.4), -size * 0.1], fallen]) {
    s.tube(
      curve(10, (t) => add(add(stump, times(sub(end, stump), t)), [0, -Math.sin(t * Math.PI) * size * 0.04, 0])),
      size * 0.0022,
      4,
      [KIND.metal, 0.6, r()],
    );
  }
  for (const side of [-1, 1])
    railing(
      s,
      r,
      L,
      curve(14, (t) => hull(t * 0.96, 1, side)),
      size * 0.06,
      far,
    );
  // rudder, screw and anchor
  s.face(
    [
      [0, keel(0), -size * 0.5],
      [0, deep * 0.85, -size * 0.5],
      [0, deep * 0.8, -size * 0.55],
      [0, keel(0) * 0.6, -size * 0.555],
    ],
    [KIND.metal, 0.75, r()],
  );
  for (let k = 0; k < 3; k++)
    s.within(turned([0, 0, 1], (k / 3) * TAU, [0, deep * 0.3, -size * 0.52]), () =>
      s.face(
        [
          [0, 0, 0],
          [size * 0.022, size * 0.045, size * 0.008],
          [-size * 0.012, size * 0.055, -size * 0.008],
        ],
        [KIND.metal, 1.2, r()],
      ),
    );
  const hook = hull(0.86, 0.75, 1, 1.1);
  beam(s, hook, add(hook, [0, -deep * 0.45, 0]), size * 0.006, [KIND.metal, 0.7, r()]);
  s.tube(
    curve(10, (t) => add(hook, [0.01 * size, -deep * 0.45 + (1 - Math.sin(t * Math.PI)) * size * 0.03, (t - 0.5) * size * 0.07])),
    size * 0.006,
    5,
    [KIND.metal, 0.8, r()],
  );
  for (let k = 0; k < 6; k++) {
    const x = r.in(-0.6, 0.6) * beamHalf,
      z = r.in(0, 0.3) * size,
      w = size * r.in(0.025, 0.045);
    s.within(PLACE.turn(r.in(0, TAU), x * 0.7, sheer(z / size + 0.5) * 0.86, z), () =>
      s.box(w, w * r.in(0.6, 1.1), w, [KIND.stone, 0.85, r()], w * 0.08),
    );
  }
}

/** One broken boat or vehicle, `size` metres long: a boat where the world is wet, a coach where it is dry. */
export function wreck(r, laws, { size = 14, detail = 1 } = {}) {
  const L = read(laws),
    s = new Shape(),
    far = detail < 0.5,
    afloat = L.wetness >= 0.5,
    heel = r.side() * mix(0.04, 0.3, L.age) * (1.2 - L.order * 0.7);
  const stuff = dice(r.int(1, 1e9)),
    lean = turned([0, 0, 1], afloat ? heel : heel * 0.45);
  s.within(PLACE.join(turned([1, 0, 0], r.in(-0.05, 0.05) * L.age), lean), () => (afloat ? boat : coach)(s, r, L, size, far));
  let low = Infinity;
  for (let k = 1; k < s.p.length; k += 3) low = Math.min(low, s.p[k]);
  for (let k = 1; k < s.p.length; k += 3) s.p[k] -= low + size * (afloat ? mix(0.02, 0.07, L.age) : 0.012);
  // drifts and fallen bits against it, so that it has lain here and was not set down
  const bits = far ? 8 : 46;
  for (let k = 0; k < bits; k++) {
    const side = stuff.side(),
      x = side * size * stuff.in(0.08, 0.3),
      z = size * stuff.in(-0.55, 0.55),
      w = size * (0.012 + 0.045 * stuff() ** 2);
    s.within(turned([stuff.in(-1, 1), 1, stuff.in(-1, 1)], stuff.in(0, 3), [x, w * 0.15, z]), () =>
      stone(s, cutBlock(stuff, L, w * 1.4, w * 0.6, w, far ? 2 : 4), {
        reach: w * 4,
        rough: w * 0.1,
        grain: w,
        tone: [KIND.stone, 0.7, stuff()],
      }),
    );
  }
  return s.finish();
}

/** For the photo tool. */
export const showRock = (r, laws) => rock(r, laws, { size: 4 });
export const showRubble = (r, laws) => rubble(r, laws, {});
export const showWeed = (r, laws) => weed(r, laws, {});
export const showCoral = (r, laws) => coral(r, laws, {});
export const showLamp = (r, laws) => lampPost(r, laws, {});
export const showWreck = (r, laws) => wreck(r, laws, {});
