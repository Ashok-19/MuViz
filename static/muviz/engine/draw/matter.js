// What things are made of. One material for everything solid: the "tone" of each corner says which matter it is, and the laws of the
// world say how old, wet, overgrown and warm that matter has become. One material also means one shader to prepare, once.
import { TSL, MeshStandardNodeMaterial, Vector3, Vector4, DoubleSide } from '../../vendor/three.js';
import { noiseAt } from './noise.js';

const { attribute, uniform, vec3, vec4, positionLocal, sqrt, mix, smoothstep, step, clamp, max, abs, fract, sin, floor, positionWorld, positionGeometry, normalWorld, normalGeometry, normalize, length, exp, cameraPosition, transformNormalToView, varying, reflect, pow, dot } = TSL;

const colour = (r, g, b) => uniform(new Vector3(r, g, b)), COLOURS = { stone: [0.23, 0.22, 0.21], metal: [0.16, 0.13, 0.11], growth: [0.030, 0.055, 0.026], silt: [0.040, 0.044, 0.040], sand: [0.150, 0.140, 0.112] };

/** What one place is made of. water: whether its floor has waves. mirror, puddles: what the ground mirrors; 0 dry, 1 open water, and whether only here and there. */
class Skin {
  constructor() { for (const [k, v] of Object.entries(COLOURS)) this[k] = colour(...v); for (const [k, v] of Object.entries({ age: 0.6, wet: 0.4, green: 0.5, mirror: 0, puddles: 0, water: 0 })) this[k] = uniform(v); }
  /** realm: from world.js. */
  set(realm) {
    const { laws: L, place, ground, air } = realm; for (const k of Object.keys(COLOURS)) this[k].value.set(...(place.colours[k] ?? COLOURS[k])); if (ground === 'deep' && air.stone) this.stone.value.set(...air.stone);
    this.age.value = L.age; this.wet.value = Math.max(L.wetness, place.slick ?? 0); this.green.value = 0.25 + 0.75 * L.growth; this.mirror.value = { water: 1, ice: 0.6, city: 0.75 }[ground] ?? 0; this.puddles.value = ground === 'city' ? 1 : 0; this.water.value = ground === 'water' ? 1 : 0;
  }
}

export class Matter {
  constructor() {
    // Never more than two places are there at once, the one that goes and the one that comes. They take turns with these two skins; the third is
    // the hero's own, which it keeps wherever it goes.
    this.skins = [new Skin(), new Skin()]; this.own = new Skin(); this.rust = colour(0.24, 0.085, 0.03);
    // Where the new place has come to, for the ground: x, z, radius, width of its edge. One for each turn. spark: the light things have while they are new.
    this.fronts = [0, 1].map(() => uniform(new Vector4(0, 0, -1e3, 1))); this.spark = colour(1, 0.8, 0.5); this.birth = uniform(1);
    this.lit = colour(1.0, 0.56, 0.22); this.skin = colour(0.030, 0.038, 0.048); this.pale = colour(0.34, 0.36, 0.36);
    this.awake = uniform(0.55); this.glow = uniform(6); this.time = uniform(0);
    // The city answers the drums: at every snare other windows flare; and once the great wave has passed over them, they stay awake.
    this.answer = uniform(0); this.which = uniform(0); this.woken = uniform(new Vector3());
    // The sky that wet ground mirrors.
    this.skyTop = colour(0, 0, 0); this.skyLevel = colour(0, 0, 0); this.sunAt = colour(0, 1, 0); this.sunColour = colour(0, 0, 0);
    this.solids = [0, 1].map((k) => this.make({ skin: this.skins[k] })); this.solid = this.make({ skin: this.own }); this.soils = [0, 1].map((k) => this.make({ floor: true, turn: k }));
  }

  /** living: for things that move. Their marks belong to their skin and travel with it, and nothing grows on them.
      floor: for the ground, which turns from one skin into the other where the front has passed. turn: which of the two is the old one. */
  make({ living = false, floor: lying = false, skin = this.own, turn = 0 } = {}) {
    const m = new MeshStandardNodeMaterial({ side: DoubleSide }); let S = skin, edge = null, turned = null;
    if (lying) {
      // The shape of the next place is known at every corner; the ground moves there as the front goes by. next: its normal's x and z, its height, its shade.
      const next = attribute('next', 'vec4'), F = this.fronts[turn], A = this.skins[turn], B = this.skins[1 - turn], far = length(positionGeometry.xz.sub(F.xy)), come = smoothstep(F.z, F.z.sub(F.w), far); m.positionNode = positionLocal.add(vec3(0, next.z.sub(positionGeometry.y).mul(come), 0));
      turned = varying(mix(normalGeometry, vec3(next.x, sqrt(max(next.x.mul(next.x).add(next.y.mul(next.y)).oneMinus(), 0)), next.y), come));
      const off = length(positionWorld.xz.sub(F.xy)).add(noiseAt(positionWorld.mul(0.11)).r.sub(0.5).mul(F.w.mul(1.2))), k = smoothstep(F.z.sub(F.w.mul(0.35)), F.z.sub(F.w.mul(0.65)), off); S = Object.fromEntries(Object.keys(A).filter((n) => A[n].isNode).map((n) => [n, mix(A[n], B[n], k)])); edge = exp(off.sub(F.z.sub(F.w.mul(0.5))).abs().div(F.w.mul(0.10).add(0.5)).negate());
    }
    const tone = varying(attribute('tone', 'vec4')), kind = floor(tone.x.add(0.5)), shade = tone.y, luck = tone.z, is = (k) => step(abs(kind.sub(k)), 0.25);
    const p = living ? positionGeometry : positionWorld, n = lying ? normalize(turned) : normalWorld;
    // Dirt gathers in corners and runs down walls; what is high and open is washed clean.
    const wide = noiseAt(p.mul(0.09)), near = noiseAt(p.mul(1.7)), broad = wide.r, fine = near.r;
    const runs = noiseAt(vec3(p.x.mul(1.4), p.y.mul(0.07), p.z.mul(1.4))).g, wall = abs(n.y).oneMinus();
    const open = clamp(shade, 0, 1), dirt = living ? open.oneMinus().mul(0.5) : clamp(open.oneMinus().mul(0.9).add(runs.mul(wall).mul(0.55)).add(broad.sub(0.45).mul(0.7)), 0, 1).mul(S.age);
    const green = clamp(smoothstep(0.35, 0.75, n.y.mul(0.55).add(broad.mul(0.6)).add(open.oneMinus().mul(0.25))).mul(smoothstep(0.25, 0.7, fine)), 0, 1).mul(living ? 0 : S.green);
    const worn = clamp(shade.sub(1).mul(3.2), 0, 1).mul(smoothstep(0.3, 0.65, fine)).mul(S.age), rusty = smoothstep(0.42, 0.72, broad.mul(0.6).add(fine.mul(0.5))).mul(S.age);

    const stone = S.stone.mul(luck.mul(0.35).add(0.8)).mul(fine.mul(0.35).add(0.82)), metal = mix(S.metal.mul(luck.mul(0.5).add(0.75)), this.rust.mul(fine.mul(0.8).add(0.5)), rusty);
    // The floor: dark silt with lighter sand blown over it, pebbles where the current has swept it clean.
    const pebbles = smoothstep(0.60, 0.72, noiseAt(p.mul(3.3)).a).mul(smoothstep(0.62, 0.4, broad)), soil = mix(S.silt, S.sand, smoothstep(0.36, 0.66, broad.mul(0.75).add(fine.mul(0.3)))).mul(fine.mul(0.7).add(0.6)).mul(pebbles.mul(-0.55).add(1));
    const base = mix(lying ? mix(soil, stone, smoothstep(0.80, 0.58, n.y)) : mix(stone, metal, is(1)), vec3(0.012, 0.016, 0.02), max(is(3), is(2))), belly = smoothstep(0.18, -0.5, normalGeometry.y.add(broad.sub(0.5).mul(1.5)).add(fine.sub(0.5).mul(0.7))), streaks = noiseAt(p.mul(vec3(2.6, 2.6, 0.34))).b.sub(0.5).mul(0.9);
    const hide = mix(this.skin, this.pale, belly.mul(0.82)).mul(fine.mul(0.5).add(0.72).add(streaks)), flesh = mix(base, hide, is(6));
    const old = mix(flesh, flesh.mul(vec3(0.34, 0.31, 0.27)), dirt.mul(0.85)), edged = mix(old, old.mul(1.9).add(0.035), worn);
    const growing = max(green, is(5)), hard = max(max(is(2), is(3)), is(4)).oneMinus();
    m.colorNode = mix(edged, S.growth.mul(fine.mul(1.3).add(0.35)), growing.mul(hard)).mul(open.mul(0.55).add(0.45));

    // Windows: each has its own life. Some are dark, some burn low, and one in a while flickers.
    const life = fract(luck.mul(97.31)), past = smoothstep(this.woken.z, this.woken.z.sub(14), length(positionWorld.xz.sub(this.woken.xy))).mul(step(0.001, this.woken.z)), on = step(life, mix(this.awake, 0.94, past)), called = step(fract(luck.mul(43.7).add(this.which.mul(0.618))), 0.3).mul(this.answer), warm = mix(this.lit, vec3(1, 0.83, 0.6), fract(luck.mul(31.7)).mul(0.6)), power = fract(luck.mul(57.9)).mul(0.85).add(0.25);
    const flicker = mix(1, sin(this.time.mul(23).add(luck.mul(400))).mul(sin(this.time.mul(7.3).add(luck.mul(90)))).mul(0.35).add(0.75), step(0.93, fract(luck.mul(13.7))));
    // Behind the glass: curtains, furniture, someone's back. Never an even sheet of light.
    const inside = noiseAt(p.mul(vec3(0.75, 0.42, 0.75))).a.sub(0.5).mul(2.4).add(0.66).clamp(0.14, 1.1);
    m.emissiveNode = warm.mul(is(2)).mul(max(on, called)).mul(called.mul(7).add(1)).mul(inside.mul(inside)).mul(power).mul(flicker).mul(this.glow.mul(0.32)).add(warm.mul(is(4)).mul(this.glow));

    // What has just come glows from its veins and edges, as if it were still being made.
    if (!living && !lying) m.emissiveNode = m.emissiveNode.add(this.spark.mul(this.spark).mul(vec3(1, 0.62, 0.38)).mul(varying(attribute('fresh', 'float'))).mul(smoothstep(0.022, 0.0, abs(noiseAt(p.mul(0.30)).b.sub(0.5))).mul(2.2).add(smoothstep(0.018, 0.0, abs(noiseAt(p.mul(0.85)).g.sub(0.5))).mul(0.8)).add(worn.mul(0.5)).add(0.012).add(is(5).mul(0.10))));

    const slick = S.wet.mul(broad.mul(0.6).add(0.4));
    m.roughnessNode = clamp(mix(mix(mix(mix(0.92, 0.42, is(1)), 0.6, is(6)), 0.85, rusty.mul(is(1))), 0.12, max(is(2), is(3))).sub(slick.mul(0.38)).add(dirt.mul(0.15)).add(growing.mul(0.25)), 0.08, 1);
    m.metalnessNode = is(1).mul(rusty.oneMinus()).mul(growing.oneMinus()).mul(0.85);
    const close = exp(length(p.sub(cameraPosition)).mul(-0.022)), grit = noiseAt(p.mul(9)).rgb.sub(0.5).mul(close), bumps = near.rgb.sub(0.5).mul(0.34).mul(close.mul(0.8).add(0.2)).add(grit.mul(0.24)).mul(S.age.mul(0.7).add(0.3)).add(grit.mul(growing).mul(0.9));
    let up = normalize(n.add(bumps.mul(hard)));
    if (lying) {
      // Waves: two swells and a ripple that cross each other, finer near the eye.
      const wave = (k, x, z) => noiseAt(vec3(p.x.mul(k).add(this.time.mul(x)), this.time.mul(0.05).add(k), p.z.mul(k).add(this.time.mul(z)))).rgb.sub(0.5);
      up = normalize(mix(up, normalize(vec3(0, 1, 0).add(wave(0.030, 0.05, 0.02).mul(0.16).add(wave(0.15, -0.10, 0.14).mul(close.mul(0.6).add(0.4)).mul(0.62)).add(wave(0.70, 0.35, -0.28).mul(close.mul(0.75))).mul(vec3(1, 0.1, 1)))), S.water));
      const look = normalize(p.sub(cameraPosition)), back = reflect(look, up), glance = pow(clamp(dot(look.negate(), up), 0, 1).oneMinus(), 5).mul(0.95).add(0.05), wetHere = mix(1, smoothstep(0.50, 0.40, broad), S.puddles);
      const sky = mix(this.skyLevel, this.skyTop, pow(clamp(back.y, 0, 1), 0.6)).add(this.sunColour.mul(pow(max(dot(back, this.sunAt), 0), mix(90, 260, S.water)).mul(mix(1.6, 5, S.water))));
      m.emissiveNode = sky.mul(glance).mul(S.mirror).mul(wetHere).add(this.spark.mul(this.spark).mul(edge).mul(this.birth).mul(smoothstep(0.35, 0.75, fine).mul(0.9).add(0.06))); m.roughnessNode = mix(m.roughnessNode, 0.12, S.mirror.mul(wetHere));
    }
    m.normalNode = transformNormalToView(up);
    return m;
  }
}
