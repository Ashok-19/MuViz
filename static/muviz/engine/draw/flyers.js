// Dresses the soft heroes for the camera: what each of their sheets is made of, and how its moving corners reach the graphics card.
// The places of the corners come from grow/flyers.js; here they are only coloured, lit, and told how fast they are going.
//
//   const flyer = dress(cloth(dice(7), laws), { film });   scene.add(flyer.group);
//   flyer.update(t, cue);                                 // every picture
//   film.light([...otherLamps, ...flyer.lamps]);
import { TSL, BufferGeometry, BufferAttribute, DynamicDrawUsage, Mesh, Group, MeshStandardNodeMaterial, Vector3, DoubleSide } from '../../vendor/three.js';
import { noiseAt } from './noise.js';

const { attribute, uniform, vec2, vec3, vec4, float, mix, smoothstep, step, clamp, max, min, abs, fract, sin, cos, floor, length, exp, dot, normalize, positionWorld, positionGeometry, cameraPosition, modelWorldMatrix, mrt, varying } = TSL;

const colour = (r, g, b) => vec3(r, g, b);
/** A thin line of width w where x is a whole number. */
const lines = (x, w) => smoothstep(w, w * 0.4, abs(fract(x).sub(0.5)));
const hash = (x) => fract(sin(x.mul(127.1).add(311.7)).mul(43758.5453));

// ---------------------------------------------------------------------------------------------- what each sheet is made of
/** How much of the light behind a thin thing comes through it towards the eye. */
const through = (u, power = 3) => clamp(dot(normalize(positionWorld.sub(cameraPosition)), u.sun), 0, 1).pow(power);

/** Silk, dyed one deep red, with woven bands near its ends and edges that have begun to come apart. */
function silk(m, u) {
  const b = attribute('bind', 'vec4'), s = b.x, v = b.y, W = b.z, L = b.w, across = v.mul(W.mul(0.5)), end = min(s, L.sub(s));
  const slub = noiseAt(vec3(s.mul(0.55), across.mul(9), 3.1)).g, weft = noiseAt(vec3(s.mul(11), across.mul(0.7), 7.7)).g, broad = noiseAt(vec3(s.mul(0.24), across.mul(0.6), 1.3)).r;
  const red = mix(colour(0.24, 0.010, 0.018), colour(0.47, 0.030, 0.020), broad.sub(0.2).mul(1.5).clamp(0, 1)).mul(slub.mul(0.7).add(0.65)).mul(weft.mul(0.45).add(0.78));
  // The woven ends: stripes, a row of stepped diamonds, teeth. Measured from the nearer end, so both ends agree.
  const band = (from, to) => step(from, end).mul(step(end, to)), av = abs(v);
  const q = end.sub(1.45), diamonds = step(abs(q.div(0.4)).add(abs(fract(v.mul(W).mul(0.95)).sub(0.5).mul(2.1))), 0.92), heart = step(abs(q.div(0.14)).add(abs(fract(v.mul(W).mul(0.95)).sub(0.5).mul(6))), 0.9);
  const teeth = (at, down) => band(at, at + 0.2).mul(step(end.sub(at).mul(5).mul(down).add(down < 0 ? 1 : 0), abs(fract(v.mul(W).mul(2.6)).sub(0.5).mul(2))));
  const cream = band(0.55, 0.62).add(band(2.3, 2.37)).add(band(0.92, 0.95)).add(band(1.95, 1.98)).add(diamonds).add(teeth(0.66, 1)).add(teeth(2.05, -1)).add(band(3.0, 3.05)).clamp(0, 1);
  const dark = heart.add(band(0.4, 0.5)).add(band(2.44, 2.54)).add(band(1.02, 1.08).mul(step(0.5, fract(v.mul(W).mul(7))))).clamp(0, 1);
  // Along both long sides, two fine stripes and a row of running stitches.
  const hem = smoothstep(0.035, 0.0, abs(av.sub(0.82))).add(smoothstep(0.018, 0.0, abs(av.sub(0.74)))).add(smoothstep(0.02, 0, abs(av.sub(0.9))).mul(step(0.45, fract(s.mul(7))))).clamp(0, 1);
  const faded = smoothstep(0.55, 0.85, noiseAt(vec3(s.mul(0.4), across.mul(1.1), 9.2)).b).mul(u.age);
  const woven = noiseAt(vec3(s.mul(7), across.mul(7), 5)).a.mul(0.9).add(0.45);
  const dyed = mix(mix(mix(red, colour(0.55, 0.38, 0.2).mul(woven), cream.mul(0.92)), colour(0.035, 0.006, 0.012), dark), colour(0.62, 0.30, 0.10), hem.mul(0.75));
  const body = mix(dyed, dyed.mul(0.55).add(colour(0.12, 0.05, 0.035)), faded);
  m.colorNode = body;
  // The edges: threads have gone here and there, more with age; the very ends are combed out.
  const ragged = noiseAt(vec3(s.mul(5.3), across.mul(1.2), 0.5)).g, fine = noiseAt(vec3(s.mul(23), across.mul(2), 2.5)).r;
  const side = step(av, float(1.0).sub(ragged.sub(0.36).mul(0.2).mul(u.age.add(0.35))).sub(fine.sub(0.5).mul(0.07)));
  const tip = step(noiseAt(vec3(across.mul(17), s.mul(0.8), 4)).r.sub(0.34).mul(0.55).mul(u.age.add(0.3)), end);
  const hole = step(noiseAt(vec3(s.mul(1.9), across.mul(2.4), 8)).a, float(1.02).sub(u.age.mul(0.24).mul(smoothstep(0.3, 1, av).add(smoothstep(3, 0, end)).clamp(0, 1))));
  m.opacityNode = side.mul(tip).mul(hole); m.alphaTest = 0.5;
  // Seen up close it is a woven thing: ribs of thread across and along, and the creases it keeps from being folded away.
  const ribs = noiseAt(vec3(s.mul(9), across.mul(2.2), 6.6)).rgb.sub(0.5).mul(0.38).add(noiseAt(vec3(s.mul(1.3), across.mul(7), 2.2)).rgb.sub(0.5).mul(0.55));
  const bent = normalize(TSL.normalWorld.add(ribs));
  m.normalNode = TSL.transformNormalToView(bent);
  // Thin: the sun on the far side glows through, and the shade is never black.
  const n = TSL.normalWorld, behind = clamp(dot(n, u.sun).negate(), 0, 1), rim = dot(normalize(cameraPosition.sub(positionWorld)), n).abs().oneMinus().pow(3);
  const glowing = through(u, 2).mul(1.3).add(behind.mul(0.34)).add(0.07);
  m.emissiveNode = body.mul(vec3(1.1, 0.62, 0.55)).mul(glowing).mul(u.sunLight).add(body.mul(rim).mul(0.3)).add(body.mul(u.voice).mul(0.1));
  m.roughnessNode = float(0.58).sub(cream.mul(0.1)).add(weft.mul(0.14)); m.metalness = 0;
}

/** Single threads and tassels: the same dye, a touch paler where the sun gets into them. */
function thread(m, u) {
  const b = attribute('bind', 'vec4'), a = b.x, luck = b.w;
  const body = mix(colour(0.42, 0.012, 0.012), colour(0.62, 0.12, 0.05), a.mul(luck));
  m.colorNode = body; m.emissiveNode = body.mul(through(u, 2).mul(1.2).add(0.08)).mul(u.sunLight); m.roughnessNode = float(0.7); m.metalness = 0;
}

/** Loose ribbons in one burning colour: deep at the root, gold where they thin out, a stripe down the crease. */
function ribbon(m, u) {
  const b = attribute('bind', 'vec4'), a = b.x, v = b.y, glow = b.z, luck = b.w;
  const deep = colour(0.30, 0.012, 0.014), flame = colour(0.85, 0.115, 0.006), gold = colour(1.0, 0.47, 0.045);
  const heat = clamp(a.mul(0.72).add(luck.sub(0.5).mul(1.1)).add(glow.mul(0.2)), 0, 1);
  const dye = mix(mix(deep, flame, smoothstep(0.0, 0.55, heat)), gold, smoothstep(0.55, 1.0, heat));
  const weave = noiseAt(vec3(a.mul(9).add(luck.mul(31)), v.mul(3), luck.mul(7))).g.mul(0.7).add(0.65), edge = smoothstep(0.72, 1.0, abs(v)), seam = smoothstep(0.09, 0.0, abs(v));
  const body = dye.mul(weave).mul(float(1).sub(seam.mul(0.45))).add(gold.mul(edge).mul(0.1));
  m.colorNode = body;
  const n = TSL.normalWorld, behind = clamp(dot(n, u.sun).negate(), 0, 1), rim = dot(normalize(cameraPosition.sub(positionWorld)), n).abs().oneMinus().pow(2.5);
  const breathing = sin(a.mul(9).sub(u.clock.mul(4)).add(luck.mul(20))).mul(0.3).add(0.7);
  m.emissiveNode = dye.mul(float(0.17).add(behind.mul(0.2)).add(through(u, 2).mul(0.8)).add(rim.mul(0.2)).add(glow.mul(a.pow(3)).mul(breathing).mul(u.voice.mul(0.9).add(0.25))));
  m.roughnessNode = float(0.45).add(seam.mul(0.3)); m.metalness = 0;
}

/** A written page: cream paper gone brown at the edges, lines of running hand, here and there a drawing. The ink glows where it is read. */
function ink(m, u) {
  const b = attribute('bind', 'vec4'), x = b.x, y = b.y, luck = b.z, kind = fract(luck.mul(17.3)), id = floor(luck.mul(4096));
  const seen = (edge0, edge1, v) => smoothstep(edge0, edge1, v);
  // Running hand: each line is one wandering stroke, broken into words of uneven length, with tall letters now and then.
  const rows = float(11).add(floor(fract(luck.mul(5.7)).mul(6))), row = floor(y.oneMinus().mul(rows)), fy = fract(y.oneMinus().mul(rows)), rh = hash(row.add(id.mul(3.7)));
  const word = x.mul(float(7).add(rh.mul(3))).add(rh.mul(9)), wh = hash(floor(word).add(row.mul(31)).add(id)), inWord = step(wh, 0.86).mul(seen(0.0, 0.07, fract(word))).mul(seen(1.0, float(0.72).add(wh.mul(0.22)), fract(word)));
  const xx = x.mul(120).add(noiseAt(vec3(x.mul(21), row.mul(3.3), id.mul(0.13))).r.mul(14));
  const tall = step(0.72, hash(floor(x.mul(31)).add(row.mul(7)).add(id)));
  const stroke = sin(xx).mul(0.17).add(sin(xx.mul(0.47).add(rh.mul(20))).mul(0.1)).add(sin(xx.mul(0.5)).abs().pow(7).mul(tall).mul(0.34)).add(0.45);
  const margin = step(0.1, x).mul(step(x, float(0.9).sub(step(0.82, rh).mul(0.35)))).mul(step(0.07, y)).mul(step(y, 0.91));
  const pen = smoothstep(0.24, 0.12, abs(fy.sub(stroke))).mul(inWord).mul(margin);
  // Some pages carry a drawing: rings and spokes, like something measured; a few, a heading brushed large.
  const has = step(0.72, kind), c = vec2(x.sub(0.5).mul(b.w), y.sub(float(0.36).add(fract(luck.mul(3.1)).mul(0.28)))), rad = length(c), turn = TSL.atan(c.y, c.x);
  const rings = lines(rad.mul(19), 0.1).mul(step(rad, 0.23)).add(smoothstep(0.008, 0.002, abs(rad.sub(0.25)))).add(lines(turn.mul(float(3).add(floor(fract(luck.mul(9.1)).mul(5))).div(3.14159)), 0.04).mul(step(rad, 0.29)).mul(step(0.06, rad)));
  const inside = step(rad, 0.3).mul(has), head = step(0.55, kind).mul(step(kind, 0.72)), big = smoothstep(0.2, 0.08, abs(y.sub(0.86).sub(sin(x.mul(38).add(id)).mul(0.022)).sub(sin(x.mul(17)).mul(0.012))).mul(9)).mul(step(0.14, x)).mul(step(x, float(0.5).add(rh.mul(0.3))));
  const written = clamp(mix(pen, rings, inside).add(big.mul(head)), 0, 1);
  const stain = noiseAt(vec3(x.mul(2.3).add(id.mul(0.71)), y.mul(3.1), id.mul(0.29))).r, fibre = noiseAt(vec3(x.mul(46), y.mul(58), id)).g;
  const border = smoothstep(0.28, 0.5, max(abs(x.sub(0.5)), abs(y.sub(0.5))).add(stain.sub(0.5).mul(0.22)));
  const paper = mix(colour(0.55, 0.47, 0.32), colour(0.68, 0.64, 0.54), fract(luck.mul(7.7))).mul(fibre.mul(0.2).add(0.9)).mul(mix(vec3(1), colour(0.55, 0.36, 0.18), clamp(border.add(seen(0.56, 0.75, stain).mul(0.8)).mul(u.age), 0, 1)));
  const dark = mix(colour(0.020, 0.012, 0.016), colour(0.10, 0.035, 0.012), fract(luck.mul(13.1)));
  m.colorNode = mix(paper, dark, written);
  const torn = noiseAt(vec3(x.mul(9).add(id), y.mul(12), 0.5)).r.sub(0.5).mul(0.09).mul(u.age);
  m.opacityNode = step(max(abs(x.sub(0.5)), abs(y.sub(0.5))), float(0.497).add(torn)); m.alphaTest = 0.5;
  // Reading runs down the page line by line; what has just been read still burns.
  const reading = fract(u.clock.mul(0.11).add(luck.mul(7.3))).mul(rows.add(14)), here = row.add(x), since = reading.sub(here), lit = step(0, since).mul(exp(since.mul(-0.28))).add(step(0.88, fract(luck.mul(29))).mul(0.22));
  const n = TSL.normalWorld, behind = clamp(dot(n, u.sun).negate(), 0, 1), glowing = written.mul(lit);
  m.emissiveNode = paper.mul(float(0.025).add(behind.mul(0.16)).add(through(u, 2).mul(0.4))).mul(written.oneMinus().mul(0.85).add(0.15)).mul(u.sunLight).add(colour(1.0, 0.50, 0.09).mul(glowing).mul(u.voice.mul(2.4).add(1.2)));
  m.roughnessNode = float(0.85).sub(written.mul(0.35)); m.metalness = 0;
}

/** The lantern's skin: thin paper over hoops, lit from inside, so that every fibre, patch and brush mark shows against the fire. */
function lantern(m, u) {
  const b = attribute('bind', 'vec4'), x = b.x, y = b.y, seed = b.z, ribs = b.w, angle = x.mul(6.2832);
  const round = vec2(cos(angle), sin(angle)), fibre = noiseAt(vec3(round.mul(21), y.mul(17))).g, cloud = noiseAt(vec3(round.mul(3.2), y.mul(2.4).add(seed.mul(9)))).r, grain = noiseAt(vec3(round.mul(48), y.mul(60))).b;
  const rib = smoothstep(0.075, 0.015, abs(fract(y.mul(ribs).add(0.5)).sub(0.5))), stave = smoothstep(0.035, 0.008, abs(fract(x.mul(10).add(0.5)).sub(0.5)));
  // Brushed on: a range of hills low down, a ring of marks under the crown, and patches where it has been mended.
  const hills = float(0.28).add(sin(angle.mul(3)).mul(0.055)).add(sin(angle.mul(7).add(2)).mul(0.032)).add(noiseAt(vec3(round.mul(5), 2)).a.sub(0.5).mul(0.08));
  const land = smoothstep(0.006, -0.006, y.sub(hills)).mul(smoothstep(0.08, 0.13, y)).mul(smoothstep(hills.sub(0.1), hills, y).pow(2).mul(0.9).add(0.12)).add(smoothstep(0.012, 0.003, abs(y.sub(hills))).mul(0.7));
  const far = smoothstep(0.006, -0.006, y.sub(hills.add(0.075).add(sin(angle.mul(5).add(1)).mul(0.05)))).mul(smoothstep(0.1, 0.3, y)).mul(0.35);
  const marks = step(0.8, y).mul(step(y, 0.875)).mul(step(0.5, hash(floor(x.mul(46)).add(floor(y.mul(80)).mul(13))))).mul(step(0.2, fract(x.mul(46)))).mul(step(fract(x.mul(9)), 0.7));
  const sun = smoothstep(0.075, 0.068, length(vec2(fract(x.add(seed)).sub(0.5).mul(3.2), y.sub(0.56))));
  const patch = step(0.74, noiseAt(vec3(floor(x.mul(23)).mul(1.7), floor(y.mul(9)).mul(2.3), seed.mul(7))).a);
  const paint = clamp(land.add(far).add(marks.mul(0.8)), 0, 1), paper = mix(colour(0.86, 0.62, 0.32), colour(0.90, 0.76, 0.50), cloud);
  const skin = mix(mix(paper, colour(0.10, 0.045, 0.028), paint.mul(0.88)), colour(0.55, 0.17, 0.02), sun.mul(0.75));
  m.colorNode = skin.mul(0.22);
  // The fire inside: brightest where the paper is nearest it, stopped by wood, dimmed by mends and paint.
  const d = length(positionWorld.sub(u.heart)).mul(0.62), near = float(2.7).div(d.mul(d).mul(1.15).add(0.55)), facing = dot(normalize(cameraPosition.sub(positionWorld)), TSL.normalWorld).abs().mul(0.5).add(0.5);
  const lets = float(1).sub(rib.mul(0.6)).sub(stave.mul(0.45)).sub(patch.mul(0.28)).mul(fibre.mul(0.75).add(0.62)).mul(grain.mul(0.35).add(0.83)).mul(cloud.mul(0.35).add(0.82));
  const hot = mix(colour(1.0, 0.27, 0.025), colour(1.0, 0.62, 0.22), clamp(near.sub(0.7).mul(0.6), 0, 1));
  m.emissiveNode = skin.mul(hot).mul(lets).mul(near).mul(facing).mul(u.flare.mul(0.55).add(0.5));
  m.roughnessNode = float(0.9); m.metalness = 0;
}

/** Bamboo and wire round the paper: dark, with the fire catching the inner side. */
function wood(m, u) {
  const tone = attribute('tone', 'vec4'), metal = step(tone.x, 1.5), grain = noiseAt(positionGeometry.mul(9)).g;
  m.colorNode = mix(colour(0.085, 0.040, 0.016), colour(0.04, 0.035, 0.03), metal).mul(grain.mul(0.8).add(0.6));
  m.roughnessNode = float(0.6); m.metalnessNode = metal.mul(0.7);
  m.emissiveNode = colour(1.0, 0.35, 0.05).mul(float(0.05).div(length(positionWorld.sub(u.heart)).mul(0.5).add(0.4))).mul(u.flare);
}

/** Paper tails and the silk tassel under the lantern, in old gold. */
function tassel(m, u) {
  const b = attribute('bind', 'vec4'), a = b.x, v = b.y, silky = b.z, luck = b.w;
  const body = mix(colour(0.55, 0.30, 0.07), colour(0.80, 0.55, 0.20), luck).mul(noiseAt(vec3(a.mul(11), v.mul(2), luck.mul(9))).g.mul(0.8).add(0.6));
  const slits = smoothstep(0.02, 0.05, abs(fract(a.mul(9)).sub(0.5)).add(abs(v).oneMinus().mul(0.4))).max(silky);
  m.colorNode = body; m.opacityNode = slits.mul(step(abs(v), float(1).sub(noiseAt(vec3(a.mul(8), v, luck)).r.sub(0.4).mul(0.5).mul(u.age).mul(silky.oneMinus())))); m.alphaTest = 0.5;
  m.emissiveNode = body.mul(float(0.06).add(through(u, 2).mul(0.7)).add(exp(a.mul(-2.5)).mul(0.5).mul(u.flare))).mul(colour(1.0, 0.7, 0.4));
  m.roughnessNode = float(0.6); m.metalness = 0;
}

/** The flame: white at the root, gold, then a red tip that comes and goes. */
function flame(m, u) {
  const b = attribute('bind', 'vec4'), v = b.y, lick = noiseAt(vec3(b.x.mul(6), v.mul(3).sub(u.clock.mul(4)), 0.3)).r;
  m.colorNode = colour(0, 0, 0);
  m.emissiveNode = mix(mix(colour(1.0, 0.85, 0.55), colour(1.0, 0.45, 0.06), smoothstep(0.1, 0.55, v)), colour(0.75, 0.08, 0.01), smoothstep(0.55, 0.95, v)).mul(float(9).mul(v.mul(0.75).oneMinus())).mul(u.flare.mul(0.5).add(0.6));
  m.opacityNode = step(v.sub(0.62).mul(1.8), lick); m.alphaTest = 0.5; m.roughness = 1; m.metalness = 0;
}

/** Faces the camera: every corner of a point starts on the point and is pushed out sideways by its size. */
function billboard(m) {
  const b = attribute('bind', 'vec4'), right = TSL.cameraWorldMatrix.element(0).xyz, up = TSL.cameraWorldMatrix.element(1).xyz;
  m.positionNode = positionGeometry.add(right.mul(b.x).add(up.mul(b.y)).mul(b.w));
  return b;
}
/** A spark: a hot round point that cools as it goes. */
function spark(m, u) {
  const b = billboard(m), q = varying(vec2(b.x, b.y)), luck = varying(b.z);
  m.colorNode = colour(0, 0, 0); m.opacityNode = step(length(q), 1); m.alphaTest = 0.5;
  m.emissiveNode = mix(colour(1.0, 0.20, 0.01), colour(1.0, 0.62, 0.18), luck).mul(length(q).oneMinus().clamp(0, 1).mul(14).add(1.5)); m.roughness = 1; m.metalness = 0;
}
/** Noise that changes from picture to picture: thin things are drawn as a scatter, which the film's steadying pass melts into softness. */
const scatter = (u) => fract(TSL.interleavedGradientNoise(TSL.screenCoordinate.xy.add(floor(u.clock.mul(30)).mul(5.588))));

/** Smoke: a puff is a soft ball eaten by moving noise, lit on the side of the sun, rimmed against it, and glowing near the embers. */
function smoke(m, u) {
  const b = billboard(m), q = varying(vec2(b.x, b.y)), data = varying(vec2(b.z, b.w)), place = varying(positionGeometry), kind = floor(data.x), luck = fract(data.x);
  const r = length(q), world = positionWorld;
  const wisp = noiseAt(vec3(q.mul(0.95), luck.mul(13)).add(vec3(0, u.clock.mul(-0.35), u.clock.mul(0.22)))).r, curl = noiseAt(world.mul(1.15).sub(vec3(0, u.clock.mul(0.9), 0))).g;
  const body = smoothstep(1.0, 0.15, r.add(wisp.sub(0.5).mul(1.7)).add(curl.sub(0.5).mul(1.2)));
  const alpha = body.mul(mix(float(0.8), float(0.45), clamp(kind.mul(0.5), 0, 1)));
  m.opacityNode = step(scatter(u), alpha); m.alphaTest = 0.5;
  // A round normal, so that each puff takes the sun like a ball and the whole takes it like a cloud.
  const z = TSL.sqrt(clamp(float(1).sub(r.mul(r)), 0, 1)), round = normalize(vec3(q.x.add(wisp.sub(0.5)), q.y.add(curl.sub(0.5)), z.add(0.25)));
  m.normalNode = round;
  const soot = mix(colour(0.014, 0.016, 0.026), colour(0.085, 0.092, 0.125), clamp(curl.sub(0.35).mul(1.8).add(kind.mul(0.18)), 0, 1));
  m.colorNode = soot;
  const d = length(world.sub(u.heart)), glow = exp(d.mul(d).mul(-0.62)).mul(u.flare), veins = smoothstep(0.56, 0.74, noiseAt(world.mul(1.7).add(vec3(0, u.clock.mul(-1.3), 0))).b);
  const rim = through(u, 4).mul(smoothstep(0.2, 0.9, r)).mul(1.3).add(smoothstep(0.55, 1.0, r).mul(clamp(q.y, 0, 1)).mul(0.25));
  m.emissiveNode = colour(1.0, 0.20, 0.012).mul(glow.mul(veins.mul(3.2).add(0.25))).add(vec3(0.34, 0.44, 0.66).mul(rim).mul(u.sunLight).mul(0.45)).add(soot.mul(0.06));
  m.roughnessNode = float(1); m.metalness = 0;
}
/** The dark inside the smoke: nearly solid to look at, breaking up at its edges, split by glowing seams over the heart. */
function soot(m, u) {
  const b = attribute('bind', 'vec4'), sharp = b.z, place = positionGeometry;
  const facing = dot(normalize(cameraPosition.sub(positionWorld)), TSL.normalWorldGeometry).abs(), eat = noiseAt(positionWorld.mul(1.4).sub(vec3(0, u.clock.mul(0.8), 0))).g;
  const alpha = smoothstep(mix(float(0.05), float(0.0), sharp), mix(float(0.75), float(0.3), sharp), facing.add(eat.sub(0.5).mul(mix(float(1.4), float(0.5), sharp))));
  m.opacityNode = step(scatter(u).mul(0.96).add(0.02), alpha); m.alphaTest = 0.5;
  m.colorNode = colour(0.008, 0.009, 0.015).add(colour(0.028, 0.03, 0.045).mul(eat));
  const d = length(positionWorld.sub(u.heart)), near = exp(d.mul(d).mul(-0.75)).mul(u.flare);
  const seams = smoothstep(0.055, 0.0, abs(noiseAt(positionWorld.mul(1.05).add(vec3(0, u.clock.mul(-0.45), u.clock.mul(0.2)))).r.sub(0.5)));
  const rim = facing.oneMinus().pow(3).mul(through(u, 2).mul(1.4).add(0.12));
  m.emissiveNode = colour(1.0, 0.22, 0.015).mul(near.mul(seams.mul(4.5).add(0.18))).add(vec3(0.24, 0.34, 0.62).mul(rim).mul(u.sunLight).mul(0.5));
  m.roughnessNode = float(0.95); m.metalness = 0;
}
/** Eyes of live ember. */
function ember(m, u) { m.colorNode = colour(0, 0, 0); m.emissiveNode = colour(1.0, 0.36, 0.03).mul(u.flare.mul(5).add(7)); m.roughness = 1; m.metalness = 0; }

/** Down on the bird's body and arms: white, soft, laid in small overlapping tufts. */
function down(m, u) {
  const p = positionGeometry, b = attribute('bind', 'vec4'), tuft = noiseAt(vec3(b.x.mul(60), b.y.mul(30), b.z.mul(3))).g, broad = noiseAt(vec3(b.x.mul(7), b.y.mul(4), 2)).r;
  const white = mix(colour(0.50, 0.53, 0.60), colour(0.80, 0.79, 0.76), broad).mul(tuft.mul(0.45).add(0.77));
  m.colorNode = white; m.normalNode = TSL.transformNormalToView(normalize(TSL.normalWorld.add(noiseAt(vec3(b.x.mul(34), b.y.mul(19), 5)).rgb.sub(0.5).mul(0.55))));
  const rim = dot(normalize(cameraPosition.sub(positionWorld)), TSL.normalWorld).abs().oneMinus().pow(2.5);
  m.emissiveNode = white.mul(colour(0.55, 0.65, 0.85).mul(0.04).add(colour(1.0, 0.82, 0.62).mul(rim.mul(0.35).mul(u.sunLight)))); m.roughnessNode = float(0.75); m.metalness = 0;
}
/** One feather: a shaft, barbs running off it, a soft ragged edge, dark at the tip where the flight feathers are; light comes through. */
function feather(m, u) {
  const b = attribute('bind', 'vec4'), a = b.x, v = b.y, dark = b.z, luck = b.w;
  const barb = a.mul(34).sub(abs(v).mul(7)).add(noiseAt(vec3(a.mul(8), v.mul(3), luck.mul(11))).r.mul(2.5)), ridge = sin(barb.mul(6.2832)).mul(0.5).add(0.5), shaft = smoothstep(0.1, 0.03, abs(v)).mul(smoothstep(0.95, 0.6, a));
  const white = mix(colour(0.72, 0.73, 0.76), colour(0.90, 0.88, 0.84), luck).mul(ridge.mul(0.2).add(0.82)).mul(smoothstep(0.0, 0.6, a).mul(0.48).add(0.52)).mul(float(1).sub(smoothstep(0.55, 0.95, abs(v)).mul(0.26)));
  const tipped = smoothstep(0.50, 0.66, a.add(abs(v).mul(0.09)).add(noiseAt(vec3(v.mul(5), luck.mul(17), 1)).g.sub(0.5).mul(0.16))).mul(smoothstep(0.3, 0.7, dark));
  const band = smoothstep(0.05, 0.0, abs(a.sub(0.93))).mul(step(0.05, dark)).mul(0.7);
  const colourNow = mix(mix(white, colour(0.016, 0.017, 0.024).mul(ridge.mul(0.7).add(0.7)), clamp(tipped.add(band), 0, 1)), colour(0.5, 0.45, 0.38), shaft.mul(0.6));
  m.colorNode = colourNow;
  const notch = noiseAt(vec3(a.mul(9).add(luck.mul(20)), v.mul(0.6), 3)).b, split = step(float(0.74).sub(u.age.mul(0.1)), notch).mul(step(0.45, abs(v))).mul(step(0.35, a));
  m.opacityNode = step(abs(v), float(0.98).sub(ridge.mul(0.07))).mul(split.oneMinus()); m.alphaTest = 0.5;
  const n = TSL.normalWorld, behind = clamp(dot(n, u.sun).negate(), 0, 1);
  m.emissiveNode = colourNow.mul(colour(0.55, 0.65, 0.85).mul(0.035).add(colour(1.0, 0.80, 0.58).mul(behind.mul(0.2).add(through(u, 2).mul(0.55))).mul(u.sunLight)));
  m.roughnessNode = float(0.62).sub(shaft.mul(0.2)); m.metalness = 0;
}
/** Beak and eye. */
function horn(m, u) {
  const b = attribute('bind', 'vec4'), eye = b.z, tip = b.x;
  m.colorNode = mix(mix(colour(0.34, 0.20, 0.07), colour(0.02, 0.018, 0.02), smoothstep(0.55, 0.85, tip)), colour(0.004, 0.004, 0.006), eye);
  m.roughnessNode = mix(float(0.45), float(0.06), eye); m.metalness = 0; m.emissiveNode = colour(0.06, 0.05, 0.05).mul(u.sunLight).mul(eye.oneMinus()).mul(0.25);
}

const LOOKS = { silk, thread, ribbon, ink, lantern, wood, tassel, flame, spark, smoke, soot, ember, down, feather, horn };

const SIZED = new Set(['spark', 'smoke']), SHADOWLESS = new Set(['smoke', 'spark', 'flame', 'ember', 'lantern']);

/**
 * A hero ready to be put in a scene. film: the Film it will be shown with (for honest motion blur); sun: the direction of the sun.
 * update(t, cue) moves it; group stands at hero.at; lamps are its own lights, in the world, in the form Film.light wants.
 */
export function dress(made, { film = null, sun = [0.4, 0.7, 0.45], sunLight = 1, age = 0.5 } = {}) {
  const u = { clock: uniform(0), sun: uniform(new Vector3(...sun).normalize()), sunLight: uniform(sunLight), age: uniform(age), voice: uniform(0), flare: uniform(0), heart: uniform(new Vector3()) };
  const group = new Group(), meshes = made.sheets.map((sheet) => {
    const g = new BufferGeometry(), put = (name, array, size, moving) => { const a = new BufferAttribute(array, size); if (moving) a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a; };
    put('position', sheet.position, 3, true); put('normal', sheet.normal, 3, true); put('before', sheet.before, 3, true); put('bind', sheet.uv, 4, SIZED.has(sheet.look)); put('tone', sheet.tone, 4); g.setIndex(new BufferAttribute(sheet.index, 1));
    const m = new MeshStandardNodeMaterial({ side: DoubleSide }); LOOKS[sheet.look](m, u);
    if (film) {
      const a = varying(film.now.mul(modelWorldMatrix.mul(vec4(positionGeometry, 1)))), b = varying(film.before.mul(modelWorldMatrix.mul(vec4(attribute('before', 'vec3'), 1))));
      m.mrtNode = mrt({ velocity: vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), 0, 1) });
    }
    const mesh = new Mesh(g, m), solid = !SHADOWLESS.has(sheet.look); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = solid; mesh.name = sheet.name; group.add(mesh); return mesh;
  });
  const me = { group, hero: made, uniforms: u, lamps: [] };
  me.update = (t, cue) => {
    made.move(t, cue); group.position.set(...made.at); u.clock.value = t;
    for (const mesh of meshes) { const g = mesh.geometry; g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.before.needsUpdate = true; if (g.attributes.bind.usage === DynamicDrawUsage) g.attributes.bind.needsUpdate = true; }
    u.voice.value = made.voice ?? 0; u.flare.value = made.flare ?? 0; if (made.heart) u.heart.value.set(made.heart[0] + made.at[0], made.heart[1] + made.at[1], made.heart[2] + made.at[2]);
    me.lamps = made.lamps.map((l) => ({ ...l, x: l.x + made.at[0], y: l.y + made.at[1], z: l.z + made.at[2] }));
    return me;
  };
  return me;
}
