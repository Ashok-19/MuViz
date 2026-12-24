// The film: turns a scene into a picture. Light from many small lamps, the shade in corners, the air or water between things, focus,
// movement, and the finish of a print. The scene itself only has to say what is where and what it is made of.
//
// The medium is what makes a place. Haze in a desert, cloud, deep water: all of it is one thing here, with a thickness, a colour that
// it lets through, light falling in from above, and a glow around every lamp that is worked out exactly instead of being marched.
import { TSL, RenderPipeline, Vector3, Vector4, Matrix4, UnsignedByteType, BlendMode, MaterialBlending, traa, ao, dof, motionBlur, bloom } from '../../vendor/three.js';
import { noiseAt } from './noise.js';
import { RINGS } from '../score.js';

const {
  pass, mrt, output, normalView, diffuseColor, roughness, metalness, uniform, uniformArray, Fn, vec2, vec3, vec4, float, uv, screenCoordinate, interleavedGradientNoise, positionWorld,
  Loop, normalize, length, dot, cross, max, min, clamp, mix, smoothstep, exp, pow, abs, atan, texture, sqrt, sin, fract, acesFilmicToneMapping, sRGBTransferOETF, luminance, convertToTexture, rtt, step, sample, floor, If, unpackRGBToNormal,
} = TSL;

export const LAMPS = 32;
const BEAM_STEPS = 20;

export class Film {
  constructor(renderer, scene, camera, { focus = true, blur = true } = {}) {
    this.renderer = renderer; this.camera = camera; this.wish = { focus, blur }; const c3 = (r, g, b) => uniform(new Vector3(r, g, b));
    // The medium.
    this.thick = uniform(0.011); this.lets = c3(0.55, 0.92, 1.0); // how thick per metre, and how far each colour gets in it
    this.top = c3(0.10, 0.34, 0.46); this.level = c3(0.022, 0.085, 0.125); this.deep = c3(0.002, 0.008, 0.016);
    this.fall = uniform(0.012); this.surface = uniform(180); // light fades by depth below the surface
    this.sunDir = uniform(new Vector3(0.25, 0.9, 0.35).normalize()); this.sun = c3(0.55, 0.95, 1.0); this.shafts = uniform(0.9); this.back = uniform(0.34); this.halos = uniform(1); this.patches = uniform(0.6);
    // The sky over open places: whether the sun is seen, how much of it is cloud, how many stars.
    this.disc = uniform(0); this.cover = uniform(0); this.stars = uniform(0);
    // The lamps: place and reach, colour and strength.
    this.lampAt = uniformArray(Array.from({ length: LAMPS }, () => new Vector4()), 'vec4'); this.lampColour = uniformArray(Array.from({ length: LAMPS }, () => new Vector4()), 'vec4'); this.lamps = uniform(0, 'int');
    // Light that runs out over the world from where the hero was at each hit: middle (x, z), radius and width, strength.
    this.rings = uniformArray(Array.from({ length: RINGS }, () => new Vector4()), 'vec4'); this.ringForce = uniformArray(Array.from({ length: RINGS }, () => 0), 'float'); this.ringCount = uniform(0, 'int'); this.ringColour = c3(1, 0.8, 0.5);
    // How much is spared on slow cards: 0 nothing, 2 the most. Fewer steps through the beams, fewer lamps at once.
    this.steps = uniform(BEAM_STEPS, 'int'); this.most = LAMPS;
    // The print.
    this.time = uniform(0); this.exposure = uniform(1); this.contrast = uniform(1.07); this.fade = uniform(1); this.grain = uniform(0.022); this.sharp = uniform(40); this.depthOfField = uniform(60); this.bokeh = uniform(2.2);
    this.shadowTint = c3(0.86, 0.98, 1.1); this.lightTint = c3(1.05, 1.0, 0.94);
    this.eye = uniform(new Vector3()); this.world = uniform(new Matrix4()); this.unproject = uniform(new Matrix4()); this.now = uniform(new Matrix4()); this.before = uniform(new Matrix4()); this.sunMatrix = uniform(new Matrix4()); if (scene) this.open(scene);
  }
  /** Point the camera at a scene. Done once, when a world is ready. */
  open(scene, sun = null) { this.sunLamp = sun; this.build(scene, this.wish); }

  /** How far a still point has moved in the picture since the last one. */
  motion() { const a = this.now.mul(vec4(positionWorld, 1)), b = this.before.mul(vec4(positionWorld, 1)); return vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), 0, 1); }

  /** Light that hangs in the medium in a direction, seen from the eye: brighter above, dark below, and gathered around the sun. */
  far(d, y) {
    const up = d.y, sunny = pow(max(dot(d, this.sunDir), 0), 5), lost = exp(max(this.surface.sub(y), 0).mul(this.fall).negate());
    const c = mix(this.level, this.top, pow(smoothstep(-0.02, 0.9, up), 1.35)), low = mix(c, this.deep, smoothstep(0.06, -0.5, up));
    // Looking up through water: the surface, a moving net of light, brightest around the sun.
    const high = max(this.surface.sub(y), 1), at = this.eye.xz.add(d.xz.mul(high.div(max(up, 0.05)))), ripple = noiseAt(vec3(at.x.mul(0.055), this.time.mul(0.22), at.y.mul(0.055))).r.sub(0.5).abs().mul(-5.5).add(1).clamp(0, 1), finer = noiseAt(vec3(at.x.mul(0.17), this.time.mul(0.4).add(7), at.y.mul(0.17))).g.sub(0.5).abs().mul(-5).add(1).clamp(0, 1);
    const over = smoothstep(0.16, 0.7, up).mul(smoothstep(0, 9, this.surface.sub(this.eye.y))).mul(pow(max(dot(d, this.sunDir), 0), 3).mul(1.5).add(0.18));
    return low.mul(lost.mul(0.85).add(0.15)).add(this.sun.mul(sunny).mul(lost).mul(this.back)).add(this.sun.mul(ripple.pow(2).add(finer.pow(3).mul(0.5))).mul(over).mul(0.55));
  }

  /** What is in the sky itself, over the colour that hangs in it: clouds lit from the side of the sun, the sun or moon, stars. */
  heaven(d, c) {
    const up = d.y, m = max(dot(d, this.sunDir), 0), q = d.xz.div(max(up, 0).add(0.14)), t = this.time.mul(0.006), open = smoothstep(0.0, 0.16, up);
    const n = noiseAt(vec3(q.x.mul(0.16).add(t), 0.3, q.y.mul(0.16))).r.mul(0.62).add(noiseAt(vec3(q.x.mul(0.47).add(t.mul(2)), 0.7, q.y.mul(0.47))).g.mul(0.28)).add(noiseAt(vec3(q.x.mul(1.5), 0.1, q.y.mul(1.5))).b.mul(0.14)), edge = this.cover.mul(-0.34).add(0.70), cloud = smoothstep(edge, edge.add(0.20), n).mul(open);
    const body = mix(this.level.mul(1.15), this.top.mul(0.8), smoothstep(edge, edge.add(0.42), n)).add(this.sun.mul(pow(m, 4).mul(0.55).add(pow(m, 24).mul(0.8))).mul(smoothstep(edge.add(0.38), edge, n).mul(0.8).add(0.2)).mul(this.disc.mul(0.9).add(0.1)));
    const grid = d.mul(170), cell = floor(grid), luck = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))).mul(43758.5453)), star = step(0.9965, luck).mul(smoothstep(0.42, 0.05, length(fract(grid).sub(0.5)))).mul(sin(this.time.mul(luck.mul(400).mod(3).add(1)).add(luck.mul(900))).mul(0.3).add(0.7));
    const shining = this.sun.mul(pow(m, 2600).mul(26).add(pow(m, 130).mul(0.7)).add(pow(m, 14).mul(0.22))).mul(this.disc);
    return mix(c.add(shining).add(vec3(0.75, 0.85, 1).mul(star).mul(this.stars).mul(1.5).mul(open)), body.add(shining.mul(0.25)), cloud.mul(0.9));
  }

  /** Columns of light from above. They lie along the sun, and drift as the surface moves. */
  columns(p) {
    const s = this.sunDir, a = normalize(cross(s, vec3(0, 0, 1))), b = cross(s, a), q = vec2(dot(p, a), dot(p, b)).mul(0.021), t = this.time.mul(0.05);
    const n = noiseAt(vec3(q.x.add(t), q.y, t.mul(1.7))).r.sub(0.5).mul(2);
    return pow(clamp(n.mul(0.9).add(0.5), 0, 1), 3.2).mul(2.6).mul(exp(max(this.surface.sub(p.y), 0).mul(this.fall).negate()));
  }

  /** 1 where the main light reaches a point in the medium, 0 where something stands in between: this is what makes beams. */
  shadowed(p) {
    const s = this.sunLamp.shadow, q = this.sunMatrix.mul(vec4(p, 1)).xyz.toVar(), inside = step(abs(q.x.sub(0.5)), 0.495).mul(step(abs(q.y.sub(0.5)), 0.495)).mul(step(q.z, 0.999));
    return mix(1, texture(s.map.depthTexture, vec2(q.x, q.y.oneMinus())).compare(q.z.sub(0.0015)).r, inside);
  }

  build(scene, { focus, blur }) {
    const camera = this.camera, shot = pass(scene, camera); this.shot = shot;
    const told = mrt({ output, normal: vec4(normalView.mul(0.5).add(0.5), roughness), albedo: vec4(diffuseColor.rgb, metalness), velocity: this.motion() });
    // What only adds light must add nothing here either, instead of wiping out the surface behind it.
    for (const name of ['normal', 'albedo', 'velocity']) told.setBlendMode(name, new BlendMode(MaterialBlending)); shot.setMRT(told);
    for (const name of ['normal', 'albedo']) shot.getTexture(name).type = UnsignedByteType;
    const seen = shot.getTextureNode('output'), depth = shot.getTextureNode('depth'), bent = shot.getTextureNode('normal'), body = shot.getTextureNode('albedo'), velocity = shot.getTextureNode('velocity');
    const corners = ao(depth, sample((at) => unpackRGBToNormal(bent.sample(at))), camera); corners.resolutionScale = 0.5; corners.radius.value = 3.2; corners.thickness.value = 2; corners.scale.value = 1.25; corners.samples.value = 12; corners.useTemporalFiltering = true; this.corners = corners;
    const shade = corners.getTextureNode();

    const placeAt = (at, z) => { const v = this.unproject.mul(vec4(at.x.mul(2).sub(1), at.y.oneMinus().mul(2).sub(1), z, 1)); return this.world.mul(vec4(v.xyz.div(v.w), 1)).xyz; };
    // What hangs in the medium is soft, so it is worked out for a quarter of the points. Its last number is how far it looked.
    this.haze = rtt(Fn(() => {
      const at = uv(), z = depth.sample(at).r.toVar(), none = step(0.999999, z), ray = placeAt(at, z).sub(this.eye).toVar(), reach = mix(length(ray), 900, none).toVar(), d = normalize(ray).toVar(), glow = vec3(0).toVar();
      const noise = interleavedGradientNoise(screenCoordinate.xy.add(fract(this.time.mul(61)).mul(127)));
      // The exact sum of the light a ray passes on its way past every lamp.
      Loop(this.lamps, ({ i }) => {
        const L = this.lampAt.element(i), K = this.lampColour.element(i), o = this.eye.sub(L.xyz), along = dot(o, d).negate().toVar(), miss = sqrt(max(dot(o, o).sub(along.mul(along)), 0.02)).toVar();
        const sum = atan(reach.sub(along).div(miss)).add(atan(along.div(miss))).div(miss);
        glow.addAssign(K.rgb.mul(K.w).mul(sum).mul(this.thick).mul(0.095).mul(L.w.div(44).pow(2.4).min(1.4)).mul(this.halos).mul(exp(length(o).mul(this.thick).negate().div(this.lets.max(0.05)))));
      });
      // Columns of light from above, wherever nothing stands in their way.
      const light = float(0).toVar(), span = min(reach, 230).toVar(), hidden = this.sunLamp ? (p) => this.shadowed(p) : () => float(1);
      const many = float(this.steps); Loop(this.steps, ({ i }) => { const k = float(i).add(noise).div(many), t = k.mul(k).mul(span), q = this.eye.add(d.mul(t)).toVar(); light.addAssign(this.columns(q).add(0.16).mul(hidden(q)).mul(k.mul(2)).mul(exp(t.mul(this.thick).mul(-0.8)))); });
      const beam = this.sun.mul(light.div(many)).mul(span.mul(this.thick)).mul(this.shafts).mul(pow(max(dot(d, this.sunDir), 0), 2).mul(1.5).add(0.30)).mul(0.17);
      return vec4(beam.add(glow), reach);
    })(), null, null, { resolutionScale: 0.5, depthBuffer: false });
    /** The haze for one full-size point: of the four nearest answers, those that looked as far as this point does. */
    const hazeAt = (at, reach) => {
      const size = vec2(this.haze.size()), q = at.mul(size).sub(0.5), corner = floor(q).toVar(), f = q.sub(corner).toVar(), sum = vec3(0).toVar(), all = float(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const s = this.haze.sample(corner.add(vec2(x + 0.5, y + 0.5)).div(size)).toVar(), w = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(0.001).div(abs(s.w.sub(reach)).div(reach).add(0.02)).toVar(); sum.addAssign(s.rgb.mul(w)); all.addAssign(w); }
      return sum.div(all);
    };

    this.picture = Fn(() => {
      const at = uv(), z = depth.sample(at).r.toVar(), P = placeAt(at, z).toVar(), ray = P.sub(this.eye).toVar(), dist = length(ray).toVar(), d = normalize(ray).toVar(), none = step(0.999999, z);
      const n4 = bent.sample(at).toVar(), N = normalize(this.world.mul(vec4(n4.xyz.mul(2).sub(1), 0)).xyz).toVar(), rough = max(n4.w, 0.08).toVar(), b4 = body.sample(at).toVar(), base = b4.rgb, closed = shade.sample(at).r.toVar();
      const c = seen.sample(at).rgb.mul(mix(0.25, 1, closed)).toVar(), reach = mix(dist, 900, none).toVar();
      // Every lamp lights what is near it.
      If(z.lessThan(0.999999), () => { Loop(this.lamps, ({ i }) => {
        const L = this.lampAt.element(i), to = L.xyz.sub(P).toVar(), l = max(length(to), 0.05).toVar();
        If(l.lessThan(L.w), () => {
          const K = this.lampColour.element(i), dir = to.div(l).toVar(), fall = clamp(l.div(L.w).pow(4).oneMinus(), 0, 1).pow(2).div(l.mul(l).add(0.6));
          const h = normalize(dir.sub(d)), nl = max(dot(N, dir), 0), a2 = rough.pow(4).toVar(), dn = max(dot(N, h), 0).pow(2).mul(a2.sub(1)).add(1).toVar(), shine = a2.div(dn.mul(dn).mul(3.1416)).mul(0.09).min(6);
          const away = exp(l.mul(this.thick).negate().div(this.lets.max(0.05)));
          c.addAssign(K.rgb.mul(K.w).mul(fall).mul(nl.mul(0.88).add(0.03)).mul(base.mul(b4.w.oneMinus()).add(mix(vec3(0.04), base, b4.w).mul(shine).mul(4))).mul(away).mul(closed.mul(0.6).add(0.4)));
        });
      }); });
      // The hits of the music pass over everything as rings of light: what already shines flares up, what is dark is lit for a moment.
      const band = float(0).toVar(); Loop(this.ringCount, ({ i }) => { const R = this.rings.element(i), q = length(P.xz.sub(R.xy)).sub(R.z).div(R.w); band.addAssign(exp(q.mul(q).negate()).mul(this.ringForce.element(i))); });
      c.assign(c.mul(band.mul(1.1).add(1)).add(base.add(0.02).mul(this.ringColour).mul(band).mul(max(N.y, 0).mul(0.9).add(0.35)).mul(closed).mul(none.oneMinus()).mul(1.5)));
      // Everything far away sinks into the medium.
      const patch = noiseAt(this.eye.add(d.mul(min(reach, 90))).mul(0.018).add(vec3(this.time.mul(0.02), 0, 0))).g.sub(0.5).mul(2).mul(this.patches).add(1);
      const through = exp(reach.mul(this.thick).mul(patch).negate().div(this.lets)).mul(none.oneMinus());
      const air = this.far(d, this.eye.y).toVar(), over = mix(air, this.heaven(d, air), none);
      // Before the open sky there is nothing behind what shines, only the sky itself: its light arrives as it is.
      return vec4(c.mul(through).add(over.mul(through.oneMinus())).add(seen.sample(at).rgb.mul(none)).add(hazeAt(at, reach)), 1);
    })();

    const steady = traa(convertToTexture(this.picture), depth, velocity, camera), viewZ = shot.getViewZNode(); this.steady = steady;
    let film = steady; if (focus) film = dof(steady, viewZ, this.sharp, this.depthOfField, this.bokeh);
    if (blur) film = motionBlur(convertToTexture(film), velocity.xy.mul(vec2(0.5, -0.5)).mul(0.5), 8);
    const kept = convertToTexture(film), halo = bloom(kept, 0.20, 0.7, 1.0); this.halo = halo;
    this.pipeline = new RenderPipeline(this.renderer); this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = Fn(() => {
      const at = uv(), q = at.sub(0.5), edge = dot(q, q), split = q.mul(edge).mul(0.006);
      const c = vec3(kept.sample(at.add(split)).r, kept.sample(at).g, kept.sample(at.sub(split)).b).add(halo.rgb.mul(vec3(1.06, 1, 0.94))).toVar();
      c.mulAssign(this.exposure.mul(edge.mul(-0.75).add(1)));
      const graded = acesFilmicToneMapping(c, float(1)).toVar(), l = luminance(graded).toVar();
      graded.mulAssign(mix(this.shadowTint, this.lightTint, smoothstep(0.03, 0.55, l))); graded.assign(graded.sub(0.18).mul(this.contrast).add(0.18).max(0));
      const g = fract(sin(dot(screenCoordinate.xy.add(fract(this.time.mul(7.13)).mul(311)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
      return vec4(sRGBTransferOETF(clamp(graded.add(g.mul(this.grain).mul(sqrt(l).mul(0.9).add(0.12))), 0, 1)).mul(this.fade), 1);
    })();
  }

  /** level: 0 to 2, from Pace. */
  spare(level) { this.steps.value = [BEAM_STEPS, 15, 11][level]; this.most = [LAMPS, 24, 17][level]; }

  /** lamps: [{ x, y, z, reach, r, g, b, strength }]. The ones that matter most to this picture are chosen here. */
  light(lamps) {
    const e = this.camera.position, f = new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion), worth = (l) => { const x = l.x - e.x, y = l.y - e.y, z = l.z - e.z, d2 = x * x + y * y + z * z, ahead = (x * f.x + y * f.y + z * f.z) / Math.sqrt(d2 + 1e-6); return l.strength / (d2 + 60) * (ahead > -0.2 ? 1 : 0.15); };
    const best = lamps.length > this.most ? lamps.map((l) => [worth(l), l]).sort((a, b) => b[0] - a[0]).slice(0, this.most).map((x) => x[1]) : lamps;
    best.forEach((l, i) => { this.lampAt.array[i].set(l.x, l.y, l.z, l.reach); this.lampColour.array[i].set(l.r, l.g, l.b, l.strength); }); this.lamps.value = best.length;
  }

  /** rings: from Score.at. */
  ring(rings) { rings.forEach((r, i) => { this.rings.array[i].set(r.x, r.z, r.r, r.wide); this.ringForce.array[i] = r.force; }); this.ringCount.value = rings.length; }

  /** One picture. */
  render() {
    // The library draws a scene once per tick of the browser. Whoever asks for a picture here wants a new one, however soon.
    this.renderer._nodes.nodeFrame.update(); const c = this.camera; c.updateMatrixWorld(); this.eye.value.copy(c.position); this.world.value.copy(c.matrixWorld); this.unproject.value.copy(c.projectionMatrixInverse);
    this.before.value.copy(this.known ? this.now.value : this.now.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); this.now.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.known = true;
    if (this.sunLamp) { const s = this.sunLamp.shadow; this.sunLamp.updateMatrixWorld(); s.updateMatrices(this.sunLamp); this.sunMatrix.value.copy(s.matrix); }
    this.pipeline.render();
  }
}
