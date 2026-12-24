// Living things: the whale of the story, small fish for schools, and jellies. Same rules as shape.js: plain numbers, no drawing library.
//
// The whale is measured from the tip of the snout (s = 0) to the notch of the flukes (s = 1) and built 24 long, then scaled.
// Its body is one sheet drawn over cross-sections, so there is no seam anywhere between head, belly and tail.
import { Shape, KIND, PLACE } from './shape.js';
import { clamp, mix, smooth, TAU } from '../../voyage/maths.js';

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
const lawsOf = (laws = {}) => Object.fromEntries(LAWS.map((k) => [k, clamp(Number.isFinite(laws[k]) ? laws[k] : 0.5)]));

// ---------------------------------------------------------------------------------------------- small vector maths
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const gauss = (d, w) => Math.exp(-(d * d) / (w * w));

/** A curve through [x, value] knots that never overshoots them. */
function curve(knots) {
  const n = knots.length,
    slope = knots.map((k, i) => (i + 1 < n ? (knots[i + 1][1] - k[1]) / (knots[i + 1][0] - k[0]) : 0));
  const lean = knots.map((k, i) =>
    i === 0 ? slope[0] : i === n - 1 ? slope[n - 2] : slope[i - 1] * slope[i] <= 0 ? 0 : 2 / (1 / slope[i - 1] + 1 / slope[i]),
  );
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > knots[i + 1][0]) i++;
    const [x0, y0] = knots[i],
      [x1, y1] = knots[i + 1],
      h = x1 - x0,
      t = clamp((x - x0) / h),
      t2 = t * t,
      t3 = t2 * t;
    return y0 * (2 * t3 - 3 * t2 + 1) + lean[i] * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + lean[i + 1] * h * (t3 - t2);
  };
}

/** Smooth lumps over a surface, -1 to 1: a few crossing waves, their directions taken from the dice. */
function lumps(r) {
  const waves = Array.from({ length: 4 }, () => ({ v: unit([r.in(-1, 1), r.in(-1, 1), r.in(-1, 1)]), at: r.in(0, TAU) }));
  return (p, size) =>
    waves.reduce((sum, w) => sum + Math.sin(((p[0] * w.v[0] + p[1] * w.v[1] + p[2] * w.v[2]) * TAU) / size + w.at), 0) / 2.6;
}

// ---------------------------------------------------------------------------------------------- sheets
/**
 * A sheet through rows of points; each row is a closed ring (the sheet closes on itself, with no seam). Normals come from the
 * neighbours, so they are smooth. A row may shrink to a point (a tip). Faces are turned outward by the volume they enclose.
 */
function skin(s, rows, tones) {
  const J = rows.length,
    I = rows[0].length,
    base = s.p.length / 3,
    tris = [];
  const flat = (a, b, c) => {
    const n = cross(sub(b, a), sub(c, a));
    return n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-12;
  };
  let volume = 0;
  for (let j = 0; j + 1 < J; j++)
    for (let i = 0; i < I; i++) {
      const k = (i + 1) % I,
        q = [
          [j, i],
          [j, k],
          [j + 1, k],
          [j + 1, i],
        ];
      for (const t of [
        [q[0], q[1], q[2]],
        [q[0], q[2], q[3]],
      ]) {
        const [a, b, c] = t.map(([y, x]) => rows[y][x]);
        if (flat(a, b, c)) continue;
        const bc = cross(b, c);
        volume += a[0] * bc[0] + a[1] * bc[1] + a[2] * bc[2];
        tris.push(t.map(([y, x]) => y * I + x));
      }
    }
  const turn = volume < 0 ? -1 : 1,
    centre = (row) => mul(row.reduce(add, [0, 0, 0]), 1 / I);
  for (let j = 0; j < J; j++) {
    const collapsed = rows[j].every((p) => Math.hypot(...sub(p, rows[j][0])) < 1e-4),
      tip = collapsed && unit(sub(rows[j][0], centre(rows[j ? j - 1 : 1])));
    for (let i = 0; i < I; i++) {
      const along = sub(rows[Math.min(J - 1, j + 1)][i], rows[Math.max(0, j - 1)][i]),
        around = sub(rows[j][(i + 1) % I], rows[j][(i + I - 1) % I]);
      s.point(rows[j][i], tip || mul(unit(cross(around, along)), turn), tones(j, i, rows[j][i]));
    }
  }
  for (const [a, b, c] of tris) {
    if (turn > 0) s.i.push(base + a, base + b, base + c);
    else s.i.push(base + a, base + c, base + b);
  }
}

/** A round thing turned about `axis`, standing at `at`: rings of [radius, height, shade] from the outside in. Smooth normals. */
function turned(s, at, axis, rings, sides, kind, luck, squash = 1) {
  const up = unit(axis),
    side = unit(cross(Math.abs(up[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], up)),
    other = cross(up, side),
    base = s.p.length / 3;
  const lift = (q, rad, y) => add(add(at, mul(up, y)), add(mul(side, Math.cos(q) * rad), mul(other, -Math.sin(q) * rad * squash)));
  rings.forEach(([rad, y, shade], j) => {
    const [r0, y0] = rings[Math.max(0, j - 1)],
      [r1, y1] = rings[Math.min(rings.length - 1, j + 1)],
      nr = y1 - y0,
      ny = r0 - r1;
    for (let i = 0; i < sides; i++) {
      const q = (i / sides) * TAU,
        out = add(mul(side, Math.cos(q)), mul(other, -Math.sin(q)));
      s.point(lift(q, rad, y), unit(add(mul(out, rad < 1e-6 ? 0 : nr), mul(up, rad < 1e-6 ? 1 : ny))), [kind, shade, luck]);
    }
  });
  for (let j = 0; j + 1 < rings.length; j++)
    for (let i = 0; i < sides; i++) {
      const a = base + j * sides + i,
        b = base + j * sides + ((i + 1) % sides),
        c = a + sides,
        d = b + sides;
      // Seen from outside the sides run clockwise about the axis, so inwards comes before onwards.
      if (rings[j + 1][0] > 1e-6) s.i.push(a, c, d);
      s.i.push(a, d, b);
    }
}

// ---------------------------------------------------------------------------------------------- the whale: form
const NOSE = 12,
  SPAN = 23.3; // the snout is at z = +12; the flukes' tips reach back to -12
const zOf = (s) => NOSE - s * SPAN;

// Cross-sections along the body: back line, belly line, half width, and the height at which the body is widest.
const TOP = curve([
  [0, 0.3],
  [0.02, 0.52],
  [0.06, 0.78],
  [0.12, 1.02],
  [0.18, 1.3],
  [0.24, 1.6],
  [0.32, 1.92],
  [0.42, 2.02],
  [0.52, 1.9],
  [0.62, 1.62],
  [0.68, 1.44],
  [0.76, 1.14],
  [0.84, 0.92],
  [0.9, 0.74],
  [0.95, 0.46],
  [1, 0.22],
]);
const BOTTOM = curve([
  [0, -0.55],
  [0.02, -1.0],
  [0.06, -1.55],
  [0.12, -2.12],
  [0.2, -2.68],
  [0.3, -3.02],
  [0.37, -3.0],
  [0.46, -2.55],
  [0.56, -1.82],
  [0.66, -1.18],
  [0.74, -0.8],
  [0.82, -0.62],
  [0.9, -0.44],
  [0.95, -0.2],
  [1, 0],
]);
const WIDTH = curve([
  [0, 0.5],
  [0.02, 0.86],
  [0.06, 1.3],
  [0.12, 1.75],
  [0.2, 2.12],
  [0.3, 2.38],
  [0.37, 2.4],
  [0.46, 2.14],
  [0.56, 1.6],
  [0.66, 0.99],
  [0.74, 0.62],
  [0.82, 0.37],
  [0.9, 0.24],
  [0.95, 0.24],
  [1, 0.14],
]);
const WAIST = curve([
  [0, -0.18],
  [0.06, -0.35],
  [0.14, -0.55],
  [0.24, -0.8],
  [0.33, -0.75],
  [0.5, -0.3],
  [0.65, 0.12],
  [0.8, 0.16],
  [1, 0.14],
]);
// The mouth: forward almost level, then over and down to the corner, which lies just below and ahead of the eye.
const MOUTH = curve([
  [0, -0.12],
  [0.03, 0.06],
  [0.08, 0.2],
  [0.14, 0.2],
  [0.19, 0.04],
  [0.23, -0.3],
  [0.262, -0.82],
  [0.28, -1.14],
]);
const CORNER = 0.272,
  EYE_S = 0.3,
  EYE_Y = -0.78,
  GROOVES = 12;

/** How the laws bend the one whale: build, age and sharpness. */
function buildOf(r, L) {
  return {
    L,
    girth: 1 + (L.gravity - 0.5) * 0.14 - (L.warmth - 0.5) * 0.1 - (L.restlessness - 0.5) * 0.07,
    sag: 0.12 + L.gravity * 0.38 + L.age * 0.2,
    worn: L.age,
    sharp: L.hardness,
    groove: 0.07 + L.age * 0.035 + L.hardness * 0.025,
    pleats: Array.from({ length: GROOVES + 1 }, () => ({
      deep: r.in(0.4, 1.15),
      sway: r.in(0.08, 0.26),
      at: r.in(0, TAU),
      rate: r.in(14, 34),
    })),
    squared: (L.hardness - 0.5) * 0.7,
    lump: lumps(r),
    mottle: lumps(r),
    mottle2: lumps(r),
    // flippers, flukes and fin
    reach: 6.3 * (1 + (L.openness - 0.5) * 0.2 + (L.restlessness - 0.5) * 0.14),
    fluke: 3.9 * (1 + (L.openness - 0.5) * 0.18),
    fin: r.in(0.46, 0.66) * (1 - L.age * 0.18),
    folds: Array.from({ length: 3 + Math.round(L.age * 4) }, (_, k) => ({ at: 0.55 + k * 0.34 + r.in(-0.08, 0.08), deep: r.in(0.55, 1) })),
    ends: Array.from({ length: GROOVES + 1 }, () => r.in(0.38, 0.58)),
  };
}

/** The section at s: heights, half width and how square each half is. */
function section(B, s) {
  // Snout and tail end are rounded off, so the sheet closes smoothly.
  const nose = s < 0.035 ? Math.pow(1 - (1 - s / 0.035) ** 2, 0.5) : 1,
    tail = s > 0.965 ? Math.sqrt(Math.max(0, 1 - ((s - 0.965) / 0.035) ** 2)) : 1;
  const end = nose * tail,
    waist = WAIST(s),
    body = smooth(0.1, 0.3, s) * (1 - smooth(0.6, 0.8, s)),
    head = 1 - smooth(0.18, 0.34, s),
    stock = smooth(0.68, 0.86, s);
  const girth = mix(1, B.girth, body),
    belly = BOTTOM(s) - B.sag * gauss(s - 0.3, 0.17);
  const top = waist + (TOP(s) * mix(1, girth, 0.5) - waist) * end,
    bottom = waist + (belly * girth - waist) * end;
  return {
    s,
    z: zOf(s),
    top,
    bottom,
    waist,
    head,
    w: WIDTH(s) * girth * end,
    up: mix(mix(2.15, 2.9, head), 1.45, stock) + B.squared,
    down: mix(mix(2.25, 2.05, head), 1.45, stock) + B.squared * 0.5,
  };
}

/** The angle round the section (0 under the belly, PI on the back) at which the side stands at height y. */
function angleAt(S, y) {
  if (y <= S.waist) return Math.acos(Math.pow(clamp((S.waist - y) / Math.max(1e-6, S.waist - S.bottom)), S.down / 2));
  return Math.PI - Math.acos(Math.pow(clamp((y - S.waist) / Math.max(1e-6, S.top - S.waist)), S.up / 2));
}
/** The angle of the seam between the lower and upper part of the ring: the mouth line in front, the edge of the pleats behind. */
function seamAt(B, S) {
  const flank = 1.3;
  if (S.s >= 0.5) return flank;
  const S2 = S.s <= CORNER ? S : section(B, CORNER),
    mouth = angleAt(S2, MOUTH(Math.min(S.s, CORNER)));
  return S.s <= CORNER ? mouth : mix(mouth, flank, smooth(CORNER, 0.5, S.s));
}

/** The throat pleats at c (0 belly midline, 1 seam): -1 at the bottom of the deepest groove, 0 on a ridge. No two run alike. */
function pleat(B, s, c) {
  if (c >= 0.9) return 0;
  const raw = (c / 0.88) * GROOVES,
    P = B.pleats[Math.min(GROOVES, Math.max(0, Math.round(raw)))];
  const q = raw + Math.sin(s * P.rate + P.at) * P.sway * smooth(0, 1, raw);
  const nearest = Math.min(GROOVES, Math.max(0, Math.round(q))),
    end = B.ends[nearest];
  const on = smooth(0.012, 0.05, s) * (1 - smooth(end - 0.12, end, s));
  return -Math.pow(1 - clamp(Math.abs(q - nearest) * 2), 1.5) * on * B.pleats[nearest].deep;
}

/** Creases of skin behind the flipper and over the neck of the tail: 0 none, 1 the bottom of a fold. */
function crease(B, z, y) {
  let deep = 0;
  const cz = zOf(0.33),
    cy = -1.75,
    dz = z - cz,
    dy = y - cy,
    dist = Math.hypot(dz, dy);
  if (dz < -0.3 && dist < 3.2)
    for (const f of B.folds)
      deep = Math.max(
        deep,
        f.deep * gauss(dist - f.at - 0.35 - 0.06 * Math.sin(dy * 4 + f.at * 9), 0.1) * smooth(-0.75, -1.5, dz / Math.max(0.3, f.at)),
      );
  // Long soft folds that run back from the corner of the mouth, under the eye.
  const corner = zOf(CORNER),
    back = corner - z;
  if (back > -0.3 && back < 2.6 && y < -0.9 && y > -2.1) {
    for (let k = 0; k < 3; k++) {
      const line = -1.14 - k * 0.24 - 0.2 * back + 0.07 * back * back + 0.04 * Math.sin(back * 3 + k * 2);
      deep = Math.max(
        deep,
        (0.8 - k * 0.15) * gauss(y - line, 0.07) * smooth(-0.3, 0.2, back) * (1 - smooth(1.2 + k * 0.4, 2.2 + k * 0.2, back)),
      );
    }
  }
  return deep;
}

/**
 * The seam without its sharp turns: the pleats low on the throat follow this, so they sweep instead of kinking with the mouth.
 * Worked out once along the whole body, because every point set on the skin asks for it.
 */
function easySeam(B, s) {
  if (!B.easy) {
    const seam = Array.from({ length: 101 }, (_, i) => seamAt(B, section(B, clamp(i / 100, 0.004, 0.99))));
    B.easy = seam.map((_, i) => {
      let sum = 0;
      for (let k = -10; k <= 10; k += 4) sum += seam[clamp(i + k, 0, 100)];
      return sum / 6;
    });
  }
  const at = clamp(s) * 100,
    i = Math.min(99, Math.floor(at));
  return mix(B.easy[i], B.easy[i + 1], at - i);
}

/** A point of the whale's skin: c runs 0 (under the belly) to 1 (seam) to 2 (top of the back); side is -1 or 1. */
function hide(B, S, seam, c, side, easy = seam) {
  const lower = c <= 1,
    angle = lower ? mix(easy, seam, smooth(0.55, 1, c)) * c : seam + (Math.PI - seam) * (c - 1),
    s = S.s,
    z = S.z;
  const under = angle <= Math.PI / 2,
    n = under ? S.down : S.up,
    h = under ? S.waist - S.bottom : S.top - S.waist;
  const sn = Math.pow(Math.sin(angle), 2 / n),
    cs = Math.pow(Math.abs(Math.cos(angle)), 2 / n);
  let x = S.w * sn,
    y = S.waist + (under ? -cs : cs) * h,
    dark = 0;
  // The upper jaw is narrower than the great bowl of the lower one.
  const jaw = 1 - smooth(0.22, 0.3, s),
    lip = smooth(0.004, 0.03, s) * jaw;
  if (!lower) x *= 1 - 0.13 * jaw * (1 - smooth(0.25, 1, c - 1));
  // Which way is out, for pushing the skin in and outwards.
  const nx = Math.pow(Math.sin(angle), 2 - 2 / n) / Math.max(0.05, S.w),
    ny = ((under ? -1 : 1) * Math.pow(Math.abs(Math.cos(angle)), 2 - 2 / n)) / Math.max(0.05, h),
    nl = Math.hypot(nx, ny) || 1;
  let out = 0;
  // Mouth: a swollen lower lip, a deep line, a thin upper lip.
  out += 0.13 * lip * gauss(c - 0.93, 0.06) - 0.17 * lip * gauss(c - 1, 0.028) + 0.04 * lip * gauss(c - 1.07, 0.04);
  dark += 0.95 * smooth(0.004, 0.02, s) * (1 - smooth(CORNER - 0.004, CORNER + 0.02, s)) * gauss(c - 1, 0.03);
  if (lower) {
    const d = pleat(B, s, c);
    out += d * B.groove;
    dark += -d * 0.42;
  }
  // A median ridge on the flat snout, then the mound and two slits of the blowhole.
  out += 0.09 * gauss(c - 2, 0.1) * smooth(0.02, 0.07, s) * (1 - smooth(0.15, 0.19, s));
  const blow = gauss(s - 0.2, 0.026);
  out += 0.26 * blow * gauss(c - 2, 0.2);
  const slit = gauss(c - 1.955 + (s - 0.197) * 0.5, 0.022) * gauss(s - 0.197, 0.014);
  out -= 0.1 * slit;
  dark += 0.8 * slit;
  // The shallow dip of the neck behind the blowhole, plain to see in an old thin whale.
  out -= (0.04 + 0.08 * B.worn) * gauss(s - 0.255, 0.028) * smooth(1.4, 2, c);
  // The eye sits in a swelling of its own, with a hollow and wrinkles round it.
  const eye = Math.hypot(z - zOf(EYE_S), y - EYE_Y);
  if (eye < 1.2) {
    const spoke = Math.atan2(y - EYE_Y, z - zOf(EYE_S)),
      broken = 0.55 + 0.45 * Math.sin(spoke * 3 + eye * 5 + side);
    out +=
      0.17 * gauss(eye, 0.55) -
      0.13 * gauss(eye, 0.2) -
      0.045 * gauss(eye - 0.46, 0.08) -
      (0.035 + 0.045 * B.worn) * broken * (gauss(eye - 0.68, 0.08) + gauss(eye - 0.94, 0.09));
    dark +=
      0.5 * gauss(eye, 0.27) + 0.3 * gauss(eye - 0.46, 0.08) + 0.22 * broken * (gauss(eye - 0.68, 0.08) + 0.8 * gauss(eye - 0.94, 0.09));
  }
  const fold = crease(B, z, y);
  out -= fold * (0.05 + 0.07 * B.worn);
  dark += fold * 0.45;
  // Keels above and below the tail stock.
  const stock = smooth(0.7, 0.8, s) * (1 - smooth(0.91, 0.97, s));
  if (stock > 0) {
    const keel = stock * (gauss(c - 2, 0.1) + gauss(c, 0.07));
    y += (c > 1 ? 1 : -1) * keel * 0.11;
  }
  // Old skin is never quite even.
  const p0 = [x * side, y, z];
  out += B.lump(p0, 2.3) * (0.012 + 0.03 * B.worn) * smooth(0.02, 0.1, s) * (1 - smooth(0.9, 0.96, s));
  const thin = smooth(0, 0.03, s) * (1 - smooth(0.97, 1, s));
  return { p: [(x + (nx / nl) * out * thin) * side, y + (ny / nl) * out * thin, z], dark };
}

/** Where stations lie along the body: closer at the snout, round the head and at the tail. */
function stations(count) {
  const weight = curve([
      [0, 3.6],
      [0.04, 1.7],
      [0.18, 1.35],
      [0.27, 1.9],
      [0.33, 1.8],
      [0.4, 1],
      [0.7, 0.75],
      [0.9, 0.9],
      [1, 2.2],
    ]),
    fine = 600,
    sum = [0];
  for (let i = 1; i <= fine; i++) sum.push(sum[i - 1] + weight((i - 0.5) / fine));
  let at = 0;
  return Array.from({ length: count + 1 }, (_, j) => {
    const want = (sum[fine] * j) / count;
    while (at < fine - 1 && sum[at + 1] < want) at++;
    return j === count ? 1 : (at + (want - sum[at]) / (sum[at + 1] - sum[at])) / fine;
  });
}

/** Shade of bare skin: a dark back, a paler throat and belly, great blotches between, darker in folds. */
function skinShade(B, p, dark) {
  const broad = B.mottle(p, 4.6),
    small = B.mottle2(p, 1.5),
    back = smooth(-0.6, 1.5, p[1] + broad * 0.8),
    belly = smooth(-1.5, -2.6, p[1] + small * 0.5);
  const pale = smooth(0.2, 0.75, B.mottle2(p, 6.5) * 0.55 + B.mottle(p, 2.2) * 0.5) * smooth(-0.9, -2.2, p[1]);
  return clamp((0.85 - back * 0.55 + belly * 0.12 + broad * 0.13 + small * 0.08 + pale * 0.35) * (1 - dark * 0.75), 0.1, 1.28);
}

function body(s, B, r, near) {
  const along = near ? 114 : 30,
    lowN = near ? GROOVES * 4 + 6 : 8,
    upN = near ? 26 : 6;
  // Ring places: four to each pleat, then closer ones across the lip.
  const low = near
    ? [...Array.from({ length: GROOVES * 4 + 1 }, (_, i) => (i / (GROOVES * 4)) * 0.88), 0.91, 0.935, 0.955, 0.972, 0.987, 1]
    : Array.from({ length: lowN + 1 }, (_, i) => i / lowN);
  // Above the seam: the upper lip, then close rows up to the eye, then wider ones over the back.
  const up = near
    ? [
        1.014,
        1.03,
        1.05,
        1.072,
        1.1,
        1.13,
        1.165,
        1.2,
        1.235,
        1.27,
        1.31,
        1.35,
        ...Array.from({ length: upN - 12 }, (_, i) => 1.35 + 0.65 * ((i + 1) / (upN - 12))),
      ]
    : Array.from({ length: upN }, (_, i) => 1 + (i + 1) / upN);
  const half = [...low, ...up],
    ring = [
      ...half.map((c) => [c, 1]),
      ...half
        .slice(1, -1)
        .reverse()
        .map((c) => [c, -1]),
    ];
  const luck = r(),
    darks = [];
  const rows = stations(along).map((at) => {
    const S = section(B, at),
      seam = seamAt(B, S),
      easy = easySeam(B, at),
      row = ring.map(([c, side]) => hide(B, S, seam, c, side, easy));
    darks.push(row.map((q) => q.dark));
    return row.map((q) => q.p);
  });
  skin(s, rows, (j, i, p) => [KIND.skin, skinShade(B, p, darks[j][i]), luck]);
}

/** The skin at (s, c, side), with its outward direction. Used to set things onto the body. */
function onHide(B, at, c, side) {
  const get = (a, k) => {
    const S = section(B, a);
    return hide(B, S, seamAt(B, S), clamp(k, 0.001, 1.999), side, easySeam(B, a)).p;
  };
  const p = get(at, c),
    e = 0.004,
    along = sub(get(at + e, c), get(at - e, c)),
    around = sub(get(at, c + 0.02), get(at, c - 0.02));
  return { p, n: unit(mul(cross(along, around), side)) };
}
/** The c at which the side of the body stands at height y. */
function cAt(B, at, y) {
  const S = section(B, at),
    seam = seamAt(B, S),
    a = angleAt(S, y);
  return a <= seam ? a / seam : 1 + (a - seam) / (Math.PI - seam);
}

// ---------------------------------------------------------------------------------------------- the whale: fins
/**
 * A wing of flesh: at(u) gives the leading and trailing points, the thickness and which way is up. u runs over `span`;
 * the outline round the section is closed, so there is no open edge.
 */
function wing(s, us, around, at, tone) {
  const rows = us.map((u) => {
    const w = at(u);
    return Array.from({ length: around }, (_, i) => {
      const q = (i / around) * TAU,
        c = (1 - Math.cos(q)) / 2,
        fat = Math.sin(q) * (0.68 + 0.64 * c);
      return add(lerp(w.trail, w.lead, c), mul(w.up, w.thick * 0.5 * fat));
    });
  });
  skin(s, rows, (j, i, p) => tone(us[j], (1 - Math.cos((i / around) * TAU)) / 2, i < around / 2, p));
}

const CHORD = curve([
  [-0.1, 2.0],
  [0, 1.72],
  [0.12, 1.3],
  [0.35, 1.45],
  [0.6, 1.14],
  [0.82, 0.78],
  [0.94, 0.48],
  [1, 0],
]);

/** Where the front flipper of one side runs: out, down and back from low behind the head. */
function flipperFrame(B, side) {
  const at = 0.335,
    root = onHide(B, at, cAt(B, at, -1.9), side),
    start = sub(root.p, mul(root.n, 0.45));
  const dir = unit([side * 0.66, -0.4, -0.64]),
    fore = unit(sub([0, 0, 1], mul(dir, dir[2]))),
    up0 = unit(cross(fore, dir)),
    up = up0[1] < 0 ? mul(up0, -1) : up0;
  const knobs = [0.16, 0.29, 0.41, 0.52, 0.62, 0.71, 0.79, 0.86, 0.92];
  const line = (u) => {
    const v = Math.max(0, u),
      mid = add(start, add(mul(dir, B.reach * u), add(mul(fore, -1.5 * v * v + 0.25 * v), mul(up, -0.35 * v * v))));
    const knob = knobs.reduce((sum, k, n) => sum + gauss(u - k, 0.022) * (n % 3 === 1 ? 0.75 : 1), 0) * (1 - smooth(0.93, 1, u));
    const chord = CHORD(Math.min(1, u));
    return {
      lead: add(mid, mul(fore, chord * 0.42 + knob * (0.1 + 0.05 * B.L.growth))),
      trail: add(mid, mul(fore, -chord * 0.58)),
      thick: mix(0.62, 0.1, smooth(-0.05, 0.7, u)) * (1 - smooth(0.95, 1, u)) + knob * 0.05,
      up,
      chord,
      knob,
    };
  };
  return { line, dir, fore, up, knobs };
}

function flippers(s, B, r, near) {
  const frames = [-1, 1].map((side) => flipperFrame(B, side));
  const us = near ? Array.from({ length: 47 }, (_, i) => -0.1 + (1.1 * i) / 46) : [-0.1, 0.05, 0.16, 0.29, 0.45, 0.62, 0.79, 0.92, 1];
  for (const f of frames) {
    const luck = r();
    wing(s, us, near ? 20 : 8, f.line, (u, c, top, p) => {
      // Pale underneath and along the knuckles, as old flippers are.
      const patch = B.mottle(p, 1.7) * 0.5 + B.mottle2(p, 0.9) * 0.5,
        pale = top ? 0.1 + smooth(0.72, 1, c) * 0.2 + smooth(0.0, 0.5, patch) * smooth(0.35, 0.85, u) * 0.25 : 0.3 + patch * 0.1;
      return [KIND.skin, clamp(0.82 + (pale + 0.1) * smooth(0.0, 0.3, u) + patch * 0.08, 0.4, 1.28), luck];
    });
  }
  return frames;
}

/** The flukes: one sheet from tip to tip, swept back, thin, ragged at the trailing edge, with a notch in the middle. */
function flukes(s, B, r, near) {
  const W = B.fluke,
    luck = r(),
    teeth = lumps(r),
    rag = 0.3 + 1.4 * B.worn,
    bite = r.side() * r.in(0.45, 0.75);
  const front = curve([
    [0, zOf(0.885)],
    [0.1, zOf(0.915)],
    [0.28, zOf(0.937)],
    [0.55, zOf(0.962)],
    [0.8, zOf(0.992)],
    [0.94, -11.55],
    [1, -12],
  ]);
  const back = curve([
    [0, zOf(1)],
    [0.07, zOf(1) - 0.36],
    [0.2, -11.86],
    [0.45, -11.82],
    [0.7, -11.86],
    [0.88, -11.95],
    [1, -12],
  ]);
  const line = (u) => {
    const a = Math.min(1, Math.abs(u)),
      x = u * W,
      lift = 0.14 + 0.42 * a * a - 0.1 * a,
      lead = front(a);
    let trail = back(a) + teeth([x, 0, 0], 0.42) * 0.055 * rag * smooth(0.08, 0.2, a) * (1 - smooth(0.85, 1, a));
    trail += B.worn * 0.42 * gauss(u - bite, 0.035); // an old bite out of one side
    const gap = a < 1 ? 0.004 : 0; // the very tips close to a point
    return {
      lead: [x, lift, Math.max(lead, trail + gap)],
      trail: [x, lift, Math.min(trail, lead - gap)],
      thick: (0.46 * Math.pow(1 - a, 1.5) + 0.075) * (1 - smooth(0.93, 1, a)),
      up: [0, 1, 0],
    };
  };
  const us = near
    ? Array.from({ length: 57 }, (_, i) => {
        const t = -1 + i / 28;
        return Math.sign(t) * Math.pow(Math.abs(t), 1.08);
      })
    : [-1, -0.82, -0.55, -0.28, -0.1, 0, 0.1, 0.28, 0.55, 0.82, 1];
  wing(s, us, near ? 20 : 8, line, (u, c, top, p) => {
    const patch = B.mottle(p, 1.2) * 0.5 + B.mottle2(p, 0.6) * 0.5,
      pale = top ? 0 : 0.34 * smooth(-0.1, 0.5, patch) * (1 - smooth(0.7, 0.95, Math.abs(u)));
    return [KIND.skin, clamp(0.88 + pale + patch * 0.07 + smooth(0.2, 0, c) * 0.2 * smooth(0.05, 0.2, Math.abs(u)), 0.4, 1.28), luck];
  });
  return line;
}

/** The small back fin, two thirds of the way back, on its low hump. */
function backFin(s, B, r, near) {
  const at = 0.675,
    H = B.fin,
    luck = r(),
    foot = TOP(at) - 0.22;
  const line = (u) => {
    const z = zOf(at),
      lead = z + 1.05 - 1.55 * Math.pow(u, 0.75),
      trail = z - 0.75 - 0.2 * Math.sin(u * Math.PI * 0.8) - 0.05 * u;
    const y = foot + (H + 0.22) * u,
      slope = (a) => TOP(at + (z - a) / SPAN) - TOP(at);
    return {
      lead: [0, y + slope(lead) * (1 - u), Math.max(lead, trail + 0.01)],
      trail: [0, y + slope(trail) * (1 - u), trail],
      thick: mix(0.42, 0.05, Math.sqrt(u)),
      up: [1, 0, 0],
    };
  };
  wing(s, near ? [0, 0.12, 0.26, 0.4, 0.54, 0.68, 0.8, 0.9, 0.96, 1] : [0, 0.4, 0.75, 1], near ? 18 : 6, line, () => [
    KIND.skin,
    0.9,
    luck,
  ]);
}

// ---------------------------------------------------------------------------------------------- the whale: things set into the skin
/** A raised knob with a hair pit: the lumps a humpback wears on its snout and chin. */
function knob(s, p, n, size, luck, shade) {
  turned(
    s,
    sub(p, mul(n, size * 0.18)),
    n,
    [
      [size * 1.25, 0, shade * 0.62],
      [size, size * 0.34, shade * 0.92],
      [size * 0.55, size * 0.62, shade],
      [0, size * 0.72, shade * 0.9],
    ],
    9,
    KIND.skin,
    luck,
  );
}
/** An acorn barnacle: a ribbed cone with a dark mouth. */
function barnacle(s, p, n, size, r, point) {
  const h = size * (0.75 + 0.6 * point),
    luck = r(),
    tilt = unit(add(n, [r.in(-0.25, 0.25), r.in(-0.25, 0.25), r.in(-0.25, 0.25)]));
  turned(
    s,
    sub(p, mul(n, size * 0.25)),
    tilt,
    [
      [size, 0, 0.3],
      [size * 0.68, h * 0.72, r.in(0.65, 1.05)],
      [size * 0.44, h, 1.28],
      [size * 0.3, h * 0.86, 0.5],
      [0, h * 0.5, 0.08],
    ],
    6,
    KIND.stone,
    luck,
    r.in(0.8, 1),
  );
}
/** Barnacles crowd in groups: one big, the others smaller around it. `find(du, dv)` gives a spot near the group's middle. */
function colony(s, r, B, count, size, find) {
  for (let k = 0; k < count; k++) {
    const far = k ? Math.sqrt(k / count) * size * 2.3 : 0,
      turn = k * 2.4 + r.in(-0.5, 0.5),
      q = find(Math.cos(turn) * far, Math.sin(turn) * far);
    barnacle(s, q.p, q.n, size * (k ? r.in(0.35, 0.75) : 1), r, B.sharp);
  }
}

function headGrowth(s, B, r) {
  const L = B.L,
    knobSize = 0.1 + 0.055 * L.growth;
  // Three rows on the snout: the middle one, and one along each side above the mouth.
  for (let at = 0.035; at < 0.17; at += r.in(0.016, 0.026)) {
    const q = onHide(B, at + r.in(-0.004, 0.004), 1.99, r.side());
    knob(s, q.p, q.n, knobSize * r.in(0.6, 1.1), r(), 0.95);
  }
  for (const side of [-1, 1]) {
    for (let at = 0.022; at < 0.2; at += r.in(0.022, 0.034)) {
      const q = onHide(B, at, 1.3 + r.in(-0.07, 0.09), side);
      knob(s, q.p, q.n, knobSize * r.in(0.55, 1), r(), 0.95);
    }
    // Along the lower lip and round the chin.
    for (let at = 0.014; at < 0.21; at += r.in(0.017, 0.03)) {
      const q = onHide(B, at, 0.925 + r.in(-0.015, 0.02), side);
      knob(s, q.p, q.n, knobSize * r.in(0.4, 0.85), r(), 0.9);
    }
  }
}

function barnacles(s, B, r, flips, flukeLine) {
  const L = B.L,
    crowd = 0.3 + 0.35 * L.growth + 0.3 * L.age + 0.15 * L.density,
    size = 0.13 * (1.15 - 0.3 * L.scale);
  const onBody = (at, c, side) => (du, dv) => onHide(B, clamp(at + du / SPAN, 0.005, 0.99), clamp(c + dv * 0.3, 0.002, 1.998), side);
  // The chin, where the weed and shell gather thickest.
  colony(s, r, B, Math.round(14 * crowd), size * 1.25, onBody(0.02, 0.62, 1));
  colony(s, r, B, Math.round(10 * crowd), size, onBody(0.03, 0.4, -1));
  colony(s, r, B, Math.round(8 * crowd), size, onBody(0.008, 0.8, -1));
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++)
      colony(
        s,
        r,
        B,
        Math.round(r.int(6, 10) * crowd),
        size * r.in(0.55, 0.9),
        onBody(r.in(0.05, 0.17), r.pick({ 0.9: 2, 1.25: 2, 1.75: 1 }) * 1, side),
      );
    colony(s, r, B, Math.round(5 * crowd), size * 0.6, onBody(r.in(0.56, 0.86), r.in(0.3, 0.9), side));
  }
  // On the knuckles of the flippers.
  flips.forEach((f) => {
    for (const u of f.knobs) {
      if (!r.yes(0.25 + 0.4 * crowd)) continue;
      colony(s, r, B, r.int(2, 2 + Math.round(5 * crowd)), size * r.in(0.55, 0.85), (du, dv) => {
        const w = f.line(clamp(u + du / B.reach, 0, 0.98)),
          c = 0.93 + clamp(dv * 0.5, -0.1, 0.05);
        return { p: add(lerp(w.trail, w.lead, c), mul(w.up, w.thick * 0.22)), n: unit(add(mul(f.fore, 0.75), mul(w.up, 0.66))) };
      });
    }
  });
  // A few under the flukes' tips.
  for (const side of [-1, 1])
    colony(s, r, B, Math.round(6 * crowd), size * 0.55, (du, dv) => {
      const w = flukeLine(side * clamp(0.74 + du / B.fluke, 0, 0.92)),
        c = clamp(0.3 + dv, 0.1, 0.8);
      return { p: add(lerp(w.trail, w.lead, c), [0, -w.thick * 0.45, 0]), n: [0, -1, 0] };
    });
}

/** A thin raised line lying on the skin along points [{p, n}], pointed at both ends. */
function welt(s, spots, radius, shade, luck) {
  const last = spots.length - 1;
  s.tube(
    spots.map((q) => q.p),
    spots.map((q, k) => radius * (0.12 + Math.sin((Math.PI * k) / last))),
    4,
    [KIND.skin, shade, luck],
  );
}

/** Old wounds: rakes of teeth (parallel lines), ragged nicks, and the white rings that hangers-on leave behind. */
function scars(s, B, r) {
  const L = B.L,
    rakes = Math.round(2 + 8 * B.worn);
  for (let k = 0; k < rakes; k++) {
    const side = r.side(),
      at = r.in(0.22, 0.86),
      c = r.in(1.05, 1.8),
      slope = r.in(-0.4, 0.4),
      len = r.in(0.03, 0.085),
      bow = r.in(-0.12, 0.12),
      lines = r.int(1, 3 + Math.round(L.order)),
      luck = r();
    for (let n = 0; n < lines; n++) {
      const from = r.in(0, 0.012);
      welt(
        s,
        Array.from({ length: 13 }, (_, i) => {
          const t = i / 12,
            q = onHide(B, at + from + len * t, clamp(c + n * 0.045 + slope * t + bow * Math.sin(t * Math.PI), 0.05, 1.96), side);
          return { p: add(q.p, mul(q.n, -0.008)), n: q.n };
        }),
        0.014,
        r.in(1.14, 1.3),
        luck,
      );
    }
  }
  for (let k = Math.round(4 + 18 * B.worn); k > 0; k--) {
    const q = onHide(B, r.in(0.05, 0.9), r.in(0.9, 1.9), r.side()),
      size = r.in(0.045, 0.1);
    turned(
      s,
      sub(q.p, mul(q.n, 0.012)),
      q.n,
      [
        [size, 0.008, 1.0],
        [size * 0.78, 0.024, 1.27],
        [size * 0.55, 0.012, 0.9],
        [0, 0.012, 0.78],
      ],
      9,
      KIND.skin,
      r(),
      r.in(0.7, 1),
    );
  }
}

/** The eye: a small wet ball under a heavy upper lid, a thinner lower one, and creases that show its age. */
function eyes(s, B, r) {
  for (const side of [-1, 1]) {
    const at = EYE_S,
      q = onHide(B, at, cAt(B, at, EYE_Y), side),
      n = unit([q.n[0], q.n[1] * 0.6, q.n[2] * 0.6 + 0.08]);
    const fore = unit(sub([0, 0, 1], mul(n, n[2]))),
      up0 = unit(cross(n, fore)),
      up = up0[1] < 0 ? mul(up0, -1) : up0,
      luck = r();
    const on = (a, b, lift) => {
      const S = q.p;
      return add(add(S, add(mul(fore, a), mul(up, b))), mul(n, lift));
    };
    turned(
      s,
      on(0, 0, -0.04),
      n,
      [
        [0.2, 0, 0.3],
        [0.182, 0.085, 1],
        [0.135, 0.158, 1],
        [0.072, 0.202, 1],
        [0, 0.218, 1],
      ],
      16,
      KIND.glass,
      luck,
      0.82,
    );
    const arc = (rx, ry, cy, a0, a1, thick, lift, shade, tilt = 0) => {
      const N = 14,
        pts = Array.from({ length: N + 1 }, (_, i) => {
          const a = mix(a0, a1, i / N),
            x = Math.cos(a) * rx;
          return on(x, cy + Math.sin(a) * ry + x * tilt, lift - 0.06 * Math.abs(x / rx) ** 2);
        });
      s.tube(
        pts,
        pts.map((_, i) => thick * (0.25 + Math.sin((Math.PI * i) / N) * 0.75)),
        6,
        [KIND.skin, shade, luck],
      );
    };
    arc(0.25, 0.14, 0.012, 0.02, Math.PI - 0.02, 0.092, 0.13, 0.68, -0.1); // upper lid, heavy
    arc(0.23, 0.13, 0.0, Math.PI + 0.1, TAU - 0.1, 0.06, 0.11, 0.66, -0.1);
    arc(0.37, 0.23, 0.02, 0.35, 2.6, 0.042, 0.05, 0.74, -0.12);
    arc(0.36, 0.24, -0.01, 3.6, 5.6, 0.032, 0.04, 0.72, -0.1);
    if (B.worn > 0.3) arc(0.5, 0.3, 0.0, 3.9, 5.9, 0.024, 0.02, 0.75, -0.14);
  }
}

/** Where the small lamps grow: along the back, down the flanks, on flippers and flukes. Returns [{p, n, size}]. */
function lampSites(B, r, flips, flukeLine) {
  const L = B.L,
    count = Math.round(clamp(12 + 18 * (0.55 * L.darkness + 0.45 * L.density), 12, 30)),
    wild = 1 - L.order,
    sites = [];
  const onFin = Math.min(8, Math.round(count * 0.27)),
    onTail = count > 17 ? 4 : 2,
    rest = count - onFin - onTail,
    back = Math.round(rest * 0.3),
    flank = rest - back;
  const jitter = (a) => r.in(-a, a) * wild;
  for (let k = 0; k < back; k++)
    sites.push({ ...onHide(B, 0.23 + (0.62 * (k + 0.5 + jitter(0.45))) / back, 1.76 + jitter(0.22), k % 2 ? 1 : -1), size: 0 });
  for (let k = 0; k < flank; k++) {
    const side = k % 2 ? -1 : 1,
      i = Math.floor(k / 2),
      n = Math.ceil(flank / 2),
      t = (i + 0.5 + jitter(0.5) + (side < 0 ? 0.25 * wild : 0)) / n;
    sites.push({ ...onHide(B, 0.31 + 0.53 * t, 1.18 + 0.2 * Math.sin(t * 7 + side) + jitter(0.26), side), size: 0 });
  }
  for (let k = 0; k < onFin; k++) {
    const f = flips[k % 2],
      i = Math.floor(k / 2),
      w = f.line(clamp(0.24 + (0.62 * (i + 0.5 + jitter(0.3))) / Math.ceil(onFin / 2), 0.1, 0.92));
    const c = 0.6 + jitter(0.1),
      q = Math.acos(1 - 2 * c);
    sites.push({ p: add(lerp(w.trail, w.lead, c), mul(w.up, w.thick * 0.5 * Math.sin(q) * (0.68 + 0.64 * c))), n: w.up, size: -0.02 });
  }
  for (let k = 0; k < onTail; k++) {
    const u = (k % 2 ? -1 : 1) * clamp((k < 2 ? 0.34 : 0.62) + jitter(0.08), 0.1, 0.8),
      w = flukeLine(u);
    sites.push({ p: add(lerp(w.trail, w.lead, 0.6), [0, w.thick * 0.5, 0]), n: [0, 1, 0], size: -0.025 });
  }
  for (const site of sites) site.size = Math.max(0.055, 0.11 + site.size + r.in(-0.065, 0.09) * (0.35 + wild));
  return sites;
}

/** A small dome of light in a swollen ring of dark skin. */
function lamp(s, site, r) {
  const { p, n, size } = site,
    a = size,
    luck = r();
  turned(
    s,
    sub(p, mul(n, a * 0.22)),
    n,
    [
      [a * 2.3, 0.0, 0.6],
      [a * 1.7, a * 0.55, 0.3],
      [a * 1.25, a * 0.62, 0.18],
      [a * 0.95, a * 0.3, 0.1],
    ],
    11,
    KIND.skin,
    r(),
    r.in(0.7, 1),
  );
  turned(
    s,
    sub(p, mul(n, a * 0.05)),
    n,
    [
      [a, 0, 1],
      [a * 0.82, a * 0.36, 1],
      [a * 0.46, a * 0.6, 1],
      [0, a * 0.68, 1],
    ],
    9,
    KIND.lamp,
    luck,
  );
  return add(p, mul(n, a * 0.6));
}

/** From far away a lamp is one small square of light. */
function glint(s, site, r) {
  const { p, n, size } = site,
    side = unit(cross(Math.abs(n[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], n)),
    up = cross(n, side),
    o = add(p, mul(n, 0.06)),
    a = size * 1.2;
  s.face(
    [
      [-a, -a],
      [a, -a],
      [a, a],
      [-a, a],
    ].map(([x, y]) => add(o, add(mul(side, x), mul(up, y)))),
    [KIND.lamp, 1, r()],
  );
  return o;
}

/** The hero: a heavy old whale along z, nose towards +z, its middle at the origin. */
export function whale(r, laws, { length = 24, detail = 1 } = {}) {
  const L = lawsOf(laws),
    B = buildOf(r, L),
    near = detail >= 0.5,
    k = length / 24,
    s = new Shape();
  let lights = [];
  s.within(PLACE.scale(k), () => {
    body(s, B, r, near);
    const flips = flippers(s, B, r, near),
      flukeLine = flukes(s, B, r, near);
    backFin(s, B, r, near);
    const sites = lampSites(B, r, flips, flukeLine);
    if (near) {
      headGrowth(s, B, r);
      eyes(s, B, r);
      barnacles(s, B, r, flips, flukeLine);
      scars(s, B, r);
    }
    lights = sites.map((site) => mul(near ? lamp(s, site, r) : glint(s, site, r), k));
  });
  return { ...s.finish(), lights, length };
}

// ---------------------------------------------------------------------------------------------- fish
/** A small slender fish along z, nose towards +z, for schools of hundreds. */
export function fish(r, laws, { length = 1, detail = 1 } = {}) {
  const L = lawsOf(laws),
    s = new Shape(),
    near = detail >= 0.5,
    luck = r();
  const deep = 0.105 + 0.05 * L.gravity + 0.03 * (L.growth - 0.5) - 0.025 * L.restlessness + r.in(-0.008, 0.008),
    wide = deep * (0.42 + 0.18 * L.warmth);
  const fork = 0.1 + 0.12 * L.restlessness + 0.04 * L.openness,
    tail = 0.17 + 0.06 * L.age * r();
  const profile = curve([
    [0, 0],
    [0.07, 0.55],
    [0.18, 0.88],
    [0.34, 1],
    [0.55, 0.78],
    [0.72, 0.44],
    [0.86, 0.17],
    [1, 0.11],
  ]);
  const at = near ? [0, 0.06, 0.16, 0.3, 0.46, 0.62, 0.76, 0.88, 1] : [0, 0.2, 0.55, 1],
    sides = near ? 8 : 4;
  s.within(PLACE.scale(length), () => {
    const z = (t) => 0.5 - t * 0.8;
    const rows = at.map((t) =>
      Array.from({ length: sides }, (_, i) => {
        const q = (i / sides) * TAU,
          h = profile(t) * deep,
          keel = 1 - L.hardness * 0.3 * Math.abs(Math.sin(2 * q));
        return [
          Math.sin(q) * profile(t) * wide * keel,
          Math.cos(q) * h * keel * (Math.cos(q) < 0 ? 1.08 : 0.95) + 0.012 * Math.sin(t * 3),
          z(t),
        ];
      }),
    );
    skin(s, rows, (j, i) => [KIND.skin, [1.05, 0.95, 0.9, 1.0, 1.15, 1.0, 0.9, 0.95][i * (8 / sides)], luck]);
    const flat = [KIND.skin, 0.8, luck],
      tz = z(1);
    // A forked tail: two thin curved blades.
    for (const up of [1, -1]) {
      const root = [0, up * 0.012, tz + 0.02],
        mid = [0, up * fork * 0.62, tz - tail * 0.5],
        tip = [0, up * fork * (up > 0 ? 1.05 : 0.95), tz - tail],
        inner = [0, up * fork * 0.3, tz - tail * 0.55];
      s.face([root, inner, mid], flat).face([mid, inner, tip], flat);
      s.face([[0, 0, tz - 0.03], inner, root], flat);
    }
    s.face(
      [
        [0, profile(0.36) * deep * 0.9, z(0.36)],
        [0, profile(0.6) * deep * 0.8, z(0.6)],
        [0, deep * (1.45 + 0.5 * L.hardness), z(0.6)],
      ],
      flat,
    );
    if (!near) return;
    s.face(
      [
        [0, -profile(0.62) * deep * 0.9, z(0.62)],
        [0, -profile(0.8) * deep * 0.8, z(0.8)],
        [0, -deep * 1.05, z(0.78)],
      ],
      flat,
    );
    for (const side of [1, -1]) {
      const x = side * profile(0.28) * wide * 0.92;
      s.face(
        [
          [x, -deep * 0.25, z(0.25)],
          [x * 2.1, -deep * 0.95, z(0.47)],
          [x, -deep * 0.42, z(0.36)],
        ],
        flat,
      );
      const ex = side * profile(0.1) * wide * 1.04,
        ey = deep * 0.16,
        ez = z(0.1),
        e = 0.02;
      const eye = [
        [ex, ey - e, ez],
        [ex * 1.08, ey, ez - e],
        [ex, ey + e, ez],
        [ex * 1.08, ey, ez + e],
      ];
      s.face(side > 0 ? eye : eye.reverse(), [KIND.glass, 1, r()]);
    }
  });
  return s.finish();
}

// ---------------------------------------------------------------------------------------------- jelly
/** A ribbon along points, its width across `side`; the edges may ripple. */
function ribbon(s, n, at, width, side, tone, ripple) {
  const rows = [],
    facing = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      p = at(t),
      w = width(t),
      q = side(t),
      wave = ripple(t),
      across = unit(cross(sub(at(Math.min(1, t + 0.01)), at(Math.max(0, t - 0.01))), q));
    rows.push([add(p, add(mul(q, -w), mul(across, wave[0]))), p, add(p, add(mul(q, w), mul(across, wave[1])))]);
    facing.push(across);
  }
  const base = s.p.length / 3;
  rows.forEach((row, i) => row.forEach((p, k) => s.point(p, mul(facing[i], -1), tone(i / n, k))));
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 2; k++) {
      const a = base + i * 3 + k;
      s.i.push(a, a + 1, a + 4, a, a + 4, a + 3);
    }
}

/** A jelly: a bell (rim at y = 0) with a frilled edge, curled arms and long uneven ribbons hanging below. */
export function jelly(r, laws, { size = 2, detail = 1 } = {}) {
  const L = lawsOf(laws),
    s = new Shape(),
    near = detail >= 0.5,
    luck = r(),
    organs = r.pick({ 4: 5, 5: 1 + L.growth * 2, 6: L.order * 2 }) | 0;
  const tall = 0.3 + 0.24 * (1 - L.gravity) + r.in(-0.04, 0.04),
    lobes = organs * (L.density > 0.6 && organs < 6 ? 3 : 2),
    frill = 0.025 + 0.05 * (1 - L.hardness) + 0.03 * L.age;
  const lean = r.in(0, TAU),
    drift = 0.1 + 0.45 * L.restlessness + 0.1 * r();
  s.within(PLACE.scale(size), () => {
    // Six places to each scallop, so the hem is round and not a saw.
    const N = near ? lobes * 6 : organs * 4,
      M = near ? 7 : 4,
      edge = (i) => Math.pow(Math.abs(Math.sin(((i / N) * TAU * lobes) / 2)), 0.6);
    // One wall: up the outside to the crown, then down the inside, closed at the lip.
    const profile = [];
    const dome = (t, scale, lift) => {
      const a = (t * Math.PI) / 2,
        tuck = 1 - 0.07 * gauss(t, 0.09);
      return [Math.pow(Math.cos(a), 0.8 - 0.25 * L.hardness) * 0.5 * tuck * scale, Math.pow(Math.sin(a), 1.1) * tall * lift];
    };
    for (let j = 0; j <= M; j++) profile.push([...dome(j / M, 1, 1), 1 - j / M, 0]);
    for (let j = M; j >= 0; j--) profile.push([...dome(j / M, 0.9, 0.72), 1 - j / M, 1]);
    const rows = profile.map(([rad, y, low, inside]) =>
      Array.from({ length: N }, (_, i) => {
        const q = (i / N) * TAU,
          rim = low ** 4,
          ridge = 1 + (near ? 0.02 * Math.pow(Math.abs(Math.sin(q * organs)), 0.4) * (1 - inside) : 0);
        const out = rad * ridge * (1 + rim * frill * 1.6 * (edge(i) - 0.5));
        return [Math.sin(q) * out, y - rim * frill * 1.4 * edge(i), Math.cos(q) * out];
      }),
    );
    skin(s, rows, (j, i) => {
      const [, , low, inside] = profile[j];
      return [
        KIND.skin,
        inside ? 0.45 : clamp(0.85 + 0.4 * low ** 3 - 0.45 * Math.pow(Math.abs(Math.sin((i / N) * TAU * organs)), 8) * low, 0.3, 1.28),
        luck,
      ];
    });
    // The ruffle: a thin loose skirt under the hem.
    if (near) {
      const F = lobes * 9,
        waves = lobes,
        phase = r.in(0, TAU),
        skirt = r(),
        base = s.p.length / 3;
      for (let i = 0; i <= F; i++) {
        const q = (i / F) * TAU,
          fold = Math.sin(q * waves + phase),
          hang = 0.035 + frill * (0.8 + 0.6 * Math.sin(q * 3 + phase * 2));
        const at = (rad, y) => [Math.sin(q) * rad, y, Math.cos(q) * rad],
          n = [Math.sin(q), 0.2 + fold * 0.4, Math.cos(q)];
        s.point(at(0.462, 0.004), unit(n), [KIND.skin, 0.95, skirt]);
        s.point(at(0.47 + fold * frill * 0.9, -hang), unit(n), [KIND.skin, 1.26, skirt]);
        if (i) {
          const a = base + i * 2 - 2;
          s.i.push(a, a + 3, a + 2, a, a + 1, a + 3);
        }
      }
    }
    // Fine canals run from the crown to the hem.
    for (let k = 0; near && k < organs; k++) {
      const q = (k / organs) * TAU + lean,
        part = r(),
        bend = r.in(-0.08, 0.08);
      const pts = Array.from({ length: 7 }, (_, i) => {
        const t = 0.66 - (0.64 * i) / 6,
          [rad, y] = dome(t, 1.012, 1.006),
          a = q + bend * Math.sin((Math.PI * i) / 6);
        return [Math.sin(a) * rad, y, Math.cos(a) * rad];
      });
      s.tube(pts, 0.0045, 3, [KIND.skin, 0.4, part]);
    }
    // The glowing organs: a clover of small loops, half sunk in the crown.
    for (let k = 0; k < organs; k++) {
      const q0 = ((k + 0.5) / organs) * TAU + lean,
        part = r(),
        [mr, my] = dome(0.78, 1, 1),
        wide = (0.3 / organs) * r.in(0.85, 1.15),
        count = near ? 10 : 3;
      const pts = Array.from({ length: count + 1 }, (_, i) => {
        const a = (i / count) * TAU * 0.84 + 0.5,
          out = mr * 0.72 + Math.cos(a) * wide * 0.62,
          across = Math.sin(a) * wide * 0.6;
        const rad = Math.hypot(out, across),
          q = q0 + Math.atan2(across, out),
          t = Math.acos(Math.pow(clamp(rad / 0.5), 1 / (0.8 - 0.25 * L.hardness))) / (Math.PI / 2);
        return [Math.sin(q) * rad, Math.max(my * 0.8, dome(t, 1, 1)[1]) + 0.001, Math.cos(q) * rad];
      });
      s.tube(
        pts,
        pts.map((_, i) => 0.003 + 0.008 * Math.sin((Math.PI * (i + 0.5)) / pts.length)),
        near ? 5 : 3,
        [KIND.lamp, 1, part],
      );
    }
    // Lamps at the rim, where a few lobes meet.
    for (let k = 0; k < organs * 2; k++) {
      if (!near || !r.yes(0.35 + 0.5 * L.darkness)) continue;
      const q = ((k + 0.5) / (organs * 2)) * TAU + lean;
      turned(
        s,
        [Math.sin(q) * 0.49, 0.005, Math.cos(q) * 0.49],
        [Math.sin(q), -0.3, Math.cos(q)],
        [
          [0.014, 0, 1],
          [0.01, 0.012, 1],
          [0, 0.017, 1],
        ],
        6,
        KIND.lamp,
        r(),
      );
    }
    // Frilled arms from the middle of the underside.
    for (let k = 0; k < (near ? 4 : 3); k++) {
      const q = (k / 4) * TAU + lean + r.in(-0.3, 0.3),
        len = r.in(0.9, 1.6),
        phase = r.in(0, TAU),
        part = r(),
        waves = r.in(5, 8);
      const at = (t) => [
        Math.sin(q) * (0.05 + 0.14 * t) + Math.sin(t * 4 + phase) * 0.08 * t + drift * t * t * 0.5,
        tall * 0.55 - t * len,
        Math.cos(q) * (0.05 + 0.14 * t) + Math.cos(t * 3 + phase) * 0.08 * t,
      ];
      ribbon(
        s,
        near ? 34 : 6,
        at,
        (t) => 0.075 * Math.sin(Math.PI * (0.12 + 0.82 * t)) * (1 - t * 0.3),
        (t) => {
          const a = q + 1.57 + t * 5;
          return [Math.sin(a), 0, Math.cos(a)];
        },
        (t, e) => [KIND.skin, e === 1 ? 0.75 : 1.15, part],
        (t) => (near ? [Math.sin(t * waves * TAU + phase) * 0.045 * t, Math.sin(t * waves * TAU + phase + 2) * 0.045 * t] : [0, 0]),
      );
    }
    // Long fine ribbons from the rim: no two the same length.
    const many = near ? 12 + Math.round(6 * L.density) : 6;
    for (let k = 0; k < many; k++) {
      const q = ((k + r.in(-0.3, 0.3) * (1 - L.order * 0.8)) / many) * TAU + lean,
        len = r.in(0.7, 3.2) * (1 - L.age * 0.25 * r()),
        phase = r.in(0, TAU),
        part = r(),
        sway = r.in(0.04, 0.13) * (1.3 - L.order);
      const at = (t) => {
        const rad = 0.46 - 0.2 * smooth(0, 0.35, t) + Math.sin(t * len * 4 + phase) * sway * t;
        return [
          Math.sin(q) * rad + drift * t * t * len * 0.35,
          -t * len + 0.01,
          Math.cos(q) * rad + Math.cos(t * len * 3 + phase) * sway * t,
        ];
      };
      ribbon(
        s,
        near ? 24 : 4,
        at,
        (t) => (near ? 0.011 : 0.028) * (1 - t * 0.75),
        () => [Math.cos(q), 0, -Math.sin(q)],
        (t) => [KIND.skin, 1.2 - 0.3 * t, part],
        () => [0, 0],
      );
    }
  });
  return s.finish();
}
