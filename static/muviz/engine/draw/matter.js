// What things are made of. One material for everything solid: the "tone" of each corner says which matter it is, and the laws of the
// world say how old, wet, overgrown and warm that matter has become. One material also means one shader to prepare, once.
import { TSL, MeshStandardNodeMaterial, Vector3, DoubleSide } from '../../vendor/three.js';
import { noiseAt } from './noise.js';

const { attribute, uniform, vec3, mix, smoothstep, step, clamp, max, abs, fract, sin, floor, positionWorld, positionGeometry, normalWorld, normalGeometry, normalize, length, exp, cameraPosition, transformNormalToView, varying, reflect, pow, dot } = TSL;

export class Matter {
  constructor() {
    const colour = (r, g, b) => uniform(new Vector3(r, g, b));
    this.stone = colour(0.23, 0.22, 0.21); this.metal = colour(0.16, 0.13, 0.11); this.growth = colour(0.030, 0.055, 0.026); this.silt = colour(0.040, 0.044, 0.040); this.sand = colour(0.150, 0.140, 0.112); this.rust = colour(0.24, 0.085, 0.03);
    this.lit = colour(1.0, 0.56, 0.22); this.skin = colour(0.030, 0.038, 0.048); this.pale = colour(0.34, 0.36, 0.36);
    this.age = uniform(0.6); this.wet = uniform(0.4); this.green = uniform(0.5); this.awake = uniform(0.55); this.glow = uniform(6); this.time = uniform(0);
    // The city answers the drums: at every snare other windows flare; and once the great wave has passed over them, they stay awake.
    this.answer = uniform(0); this.which = uniform(0); this.woken = uniform(new Vector3());
    // What the ground mirrors: the sky above it, more the wetter it is. mirror: 0 dry, 1 open water; puddles: only here and there.
    this.mirror = uniform(0); this.puddles = uniform(1); this.skyTop = colour(0, 0, 0); this.skyLevel = colour(0, 0, 0); this.sunAt = colour(0, 1, 0); this.sunColour = colour(0, 0, 0);
    this.solid = this.make();
  }

  /** living: for things that move. Their marks belong to their skin and travel with it, and nothing grows on them. */
  make({ living = false, floor: lying = false, water = false } = {}) {
    const m = new MeshStandardNodeMaterial({ side: DoubleSide });
    const tone = varying(attribute('tone', 'vec4')), kind = floor(tone.x.add(0.5)), shade = tone.y, luck = tone.z, is = (k) => step(abs(kind.sub(k)), 0.25);
    const p = living ? positionGeometry : positionWorld, n = normalWorld;
    // Dirt gathers in corners and runs down walls; what is high and open is washed clean.
    const wide = noiseAt(p.mul(0.09)), near = noiseAt(p.mul(1.7)), broad = wide.r, fine = near.r;
    const runs = noiseAt(vec3(p.x.mul(1.4), p.y.mul(0.07), p.z.mul(1.4))).g, wall = abs(n.y).oneMinus();
    const open = clamp(shade, 0, 1), dirt = living ? open.oneMinus().mul(0.5) : clamp(open.oneMinus().mul(0.9).add(runs.mul(wall).mul(0.55)).add(broad.sub(0.45).mul(0.7)), 0, 1).mul(this.age);
    const green = clamp(smoothstep(0.35, 0.75, n.y.mul(0.55).add(broad.mul(0.6)).add(open.oneMinus().mul(0.25))).mul(smoothstep(0.25, 0.7, fine)), 0, 1).mul(living ? 0 : this.green);
    const worn = clamp(shade.sub(1).mul(3.2), 0, 1).mul(smoothstep(0.3, 0.65, fine)).mul(this.age), rusty = smoothstep(0.42, 0.72, broad.mul(0.6).add(fine.mul(0.5))).mul(this.age);

    const stone = this.stone.mul(luck.mul(0.35).add(0.8)).mul(fine.mul(0.35).add(0.82)), metal = mix(this.metal.mul(luck.mul(0.5).add(0.75)), this.rust.mul(fine.mul(0.8).add(0.5)), rusty);
    // The floor: dark silt with lighter sand blown over it, pebbles where the current has swept it clean.
    const pebbles = smoothstep(0.60, 0.72, noiseAt(p.mul(3.3)).a).mul(smoothstep(0.62, 0.4, broad)), soil = mix(this.silt, this.sand, smoothstep(0.36, 0.66, broad.mul(0.75).add(fine.mul(0.3)))).mul(fine.mul(0.7).add(0.6)).mul(pebbles.mul(-0.55).add(1));
    const base = mix(lying ? mix(soil, stone, smoothstep(0.80, 0.58, n.y)) : mix(stone, metal, is(1)), vec3(0.012, 0.016, 0.02), max(is(3), is(2))), belly = smoothstep(0.18, -0.5, normalGeometry.y.add(broad.sub(0.5).mul(1.5)).add(fine.sub(0.5).mul(0.7))), streaks = noiseAt(p.mul(vec3(2.6, 2.6, 0.34))).b.sub(0.5).mul(0.9);
    const hide = mix(this.skin, this.pale, belly.mul(0.82)).mul(fine.mul(0.5).add(0.72).add(streaks)), flesh = mix(base, hide, is(6));
    const old = mix(flesh, flesh.mul(vec3(0.34, 0.31, 0.27)), dirt.mul(0.85)), edged = mix(old, old.mul(1.9).add(0.035), worn);
    const growing = max(green, is(5)), hard = max(max(is(2), is(3)), is(4)).oneMinus();
    m.colorNode = mix(edged, this.growth.mul(fine.mul(1.3).add(0.35)), growing.mul(hard)).mul(open.mul(0.55).add(0.45));

    // Windows: each has its own life. Some are dark, some burn low, and one in a while flickers.
    const life = fract(luck.mul(97.31)), past = smoothstep(this.woken.z, this.woken.z.sub(14), length(positionWorld.xz.sub(this.woken.xy))).mul(step(0.001, this.woken.z)), on = step(life, mix(this.awake, 0.94, past)), called = step(fract(luck.mul(43.7).add(this.which.mul(0.618))), 0.3).mul(this.answer), warm = mix(this.lit, vec3(1, 0.83, 0.6), fract(luck.mul(31.7)).mul(0.6)), power = fract(luck.mul(57.9)).mul(0.85).add(0.25);
    const flicker = mix(1, sin(this.time.mul(23).add(luck.mul(400))).mul(sin(this.time.mul(7.3).add(luck.mul(90)))).mul(0.35).add(0.75), step(0.93, fract(luck.mul(13.7))));
    // Behind the glass: curtains, furniture, someone's back. Never an even sheet of light.
    const inside = noiseAt(p.mul(vec3(0.75, 0.42, 0.75))).a.sub(0.5).mul(2.4).add(0.66).clamp(0.14, 1.1);
    m.emissiveNode = warm.mul(is(2)).mul(max(on, called)).mul(called.mul(7).add(1)).mul(inside.mul(inside)).mul(power).mul(flicker).mul(this.glow.mul(0.32)).add(warm.mul(is(4)).mul(this.glow));

    const slick = this.wet.mul(broad.mul(0.6).add(0.4));
    m.roughnessNode = clamp(mix(mix(mix(mix(0.92, 0.42, is(1)), 0.6, is(6)), 0.85, rusty.mul(is(1))), 0.12, max(is(2), is(3))).sub(slick.mul(0.38)).add(dirt.mul(0.15)).add(growing.mul(0.25)), 0.08, 1);
    m.metalnessNode = is(1).mul(rusty.oneMinus()).mul(growing.oneMinus()).mul(0.85);
    const close = exp(length(p.sub(cameraPosition)).mul(-0.022)), grit = noiseAt(p.mul(9)).rgb.sub(0.5).mul(close), bumps = near.rgb.sub(0.5).mul(0.34).mul(close.mul(0.8).add(0.2)).add(grit.mul(0.24)).mul(this.age.mul(0.7).add(0.3)).add(grit.mul(growing).mul(0.9));
    let up = normalize(n.add(bumps.mul(hard)));
    if (lying) {
      // Waves: two swells and a ripple that cross each other, finer near the eye.
      const wave = (k, x, z) => noiseAt(vec3(p.x.mul(k).add(this.time.mul(x)), this.time.mul(0.05).add(k), p.z.mul(k).add(this.time.mul(z)))).rgb.sub(0.5);
      if (water) up = normalize(vec3(0, 1, 0).add(wave(0.030, 0.05, 0.02).mul(0.16).add(wave(0.15, -0.10, 0.14).mul(close.mul(0.6).add(0.4)).mul(0.62)).add(wave(0.70, 0.35, -0.28).mul(close.mul(0.75))).mul(vec3(1, 0.1, 1))));
      const look = normalize(p.sub(cameraPosition)), back = reflect(look, up), glance = pow(clamp(dot(look.negate(), up), 0, 1).oneMinus(), 5).mul(0.95).add(0.05), wetHere = mix(1, smoothstep(0.50, 0.40, broad), this.puddles);
      const sky = mix(this.skyLevel, this.skyTop, pow(clamp(back.y, 0, 1), 0.6)).add(this.sunColour.mul(pow(max(dot(back, this.sunAt), 0), water ? 260 : 90).mul(water ? 5 : 1.6)));
      m.emissiveNode = sky.mul(glance).mul(this.mirror).mul(wetHere); m.roughnessNode = mix(m.roughnessNode, 0.12, this.mirror.mul(wetHere));
    }
    m.normalNode = transformNormalToView(up);
    return m;
  }
}
