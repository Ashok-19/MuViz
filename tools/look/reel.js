// Runs the engine in the test browser and develops single pictures from any moment of a song.
import { WebGPURenderer, PerspectiveCamera } from '/static/muviz/vendor/three.js'; import { SongEar } from '/static/muviz/listen.js'; import { Film } from '/static/muviz/engine/draw/film.js'; import { Stage } from '/static/muviz/engine/draw/stage.js'; import { buildWorld } from '/static/muviz/engine/world.js'; import { review } from '/static/muviz/engine/draw/rushes.js'; import { develop } from './studio.js';
const TYPES = { Float32Array, Float64Array, Uint8Array, Int8Array, Uint16Array, Uint32Array, Int16Array, Int32Array }, unpack = (o) => (o && o.$ ? (() => { const s = atob(o.d), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return new TYPES[o.$](b.buffer); })() : Array.isArray(o) ? o.map(unpack) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, unpack(v)])) : o);
export class Reel {
  static async make(o) {
    const me = new Reel(); globalThis.keep = [navigator.gpu, me]; Object.assign(me, o); // the browser drops a graphics device that nobody holds
    me.map = unpack(o.map); const canvas = document.createElement('canvas'); me.renderer = new WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); me.renderer.setPixelRatio(1); me.renderer.setSize(o.width, o.height, false); await me.renderer.init(); me.renderer.shadowMap.enabled = true;
    const t0 = performance.now(); me.world = buildWorld({ map: me.map, treatment: o.treatment, laws: o.laws, seed: o.seed, lines: o.lines, traits: o.traits }); me.facts = { hero: o.treatment.cast.hero, worldMs: Math.round(performance.now() - t0), places: me.world.realms.map((q) => q.ground).join(' > '), km: +(me.world.way.length / 1000).toFixed(2) };
    me.camera = new PerspectiveCamera(40, o.width / o.height, 0.25, 1400); me.film = new Film(me.renderer, null, me.camera, {}); me.stage = new Stage(me.world, me.film); for (const n of o.without || []) { const q = { hero: me.stage.hero.objects, towers: me.stage.places.flatMap((q) => q.towers.meshes), small: me.stage.places.flatMap((q) => q.small.meshes), dust: [me.stage.dust], thread: [me.stage.thread], sun: [me.stage.sun] }[n]; q.forEach((x) => { me.stage.scene.remove(x); }); } await me.stage.ready(); me.film.open(me.stage.scene, me.stage.sun); me.ear = new SongEar(me.map); return me;
  }
  /** Pictures one after the other, as they would be seen. */
  async start(t) { this.stage.heroSeen = false; this.film.known = false; for (let i = 6; i > 0; i--) await this.next(t - i / 24, 1 / 24); }
  async next(t, dt) {
    const f = this.ear.update(t, dt), eye = this.world.operator.at(t); if (this.shotFrom !== eye.take) { this.film.known = this.stage.heroSeen = false; this.shotFrom = eye.take; } this.stage.update(t, eye, f); const pic = await develop(this.renderer, () => this.film.render(), this.width, this.height, 1);
    const o = new OffscreenCanvas(this.width, this.height); o.getContext('2d').putImageData(pic, 0, 0); const b = new Uint8Array(await (await o.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s);
  }
  /** The judge looks at every shot, as before a real film. */
  judge() { return review(this); }
  /**
   * How much the picture follows the music from one second to another: 1 is step for step, 0 is not at all. light and motion are what the eye
   * sees; kick, snare, voice and level are what the ear hears. The best answer within a sixth of a second counts. Cuts are left out.
   */
  async link(from, to) {
    const fps = 30, W = 192, H = 108, seen = { light: [], motion: [] }, heard = { drums: [], kick: [], snare: [], voice: [], level: [] }, cut = []; let was = null; this.renderer.setSize(W, H, false); await this.start(from);
    for (let i = 0; i < (to - from) * fps; i++) {
      const t = from + i / fps, f = this.ear.update(t, 1 / fps), eye = this.world.operator.at(t), jump = this.shotFrom !== eye.take; if (jump) { this.film.known = this.stage.heroSeen = false; this.shotFrom = eye.take; } this.stage.update(t, eye, f);
      const p = (await develop(this.renderer, () => this.film.render(), W, H, 1)).data; let light = 0, motion = 0; for (let k = 0; k < p.length; k += 4) { const v = 0.3 * p[k] + 0.59 * p[k + 1] + 0.11 * p[k + 2]; light += v; if (was) motion += Math.abs(v - (0.3 * was[k] + 0.59 * was[k + 1] + 0.11 * was[k + 2])); }
      seen.light.push(light / W / H); seen.motion.push(motion / W / H); cut.push(jump || !was); was = p; for (const c in heard) heard[c].push(c === 'drums' ? Math.max(f.kick, f.snare) : f[c]);
    }
    this.trace = { ...seen, ...heard, cut };
    this.renderer.setSize(this.width, this.height, false); const n = cut.length, near = cut.map((_, i) => cut.slice(Math.max(0, i - 1), i + 2).some(Boolean));
    // Quick changes against quick changes (drums), slow ones against slow ones (voice, level).
    const smooth = (a, r) => a.map((_, i) => { let s = 0, m = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) if (!near[k]) { s += a[k]; m++; } return m ? s / m : a[i]; }), quick = (a) => { const s = smooth(a, 15); return a.map((v, i) => v - s[i]); };
    const alike = (a, b) => { let best = 0; for (let lag = 0; lag <= 5; lag++) { let x = 0, y = 0, m = 0; for (let i = 0; i + lag < n; i++) if (!near[i + lag]) { x += a[i + lag]; y += b[i]; m++; } x /= m; y /= m; let xy = 0, xx = 0, yy = 0; for (let i = 0; i + lag < n; i++) if (!near[i + lag]) { const p = a[i + lag] - x, q = b[i] - y; xy += p * q; xx += p * p; yy += q * q; } best = Math.max(best, xy / Math.sqrt(xx * yy || 1)); } return +best.toFixed(2); };
    // The plain question: what happens right after a clear hit of the drums, compared with any other moment?
    const after = (a, i) => Math.max(...a.slice(i, i + 5)) / Math.max(0.5, a[i - 1]) - 1, mean = (l) => (l.length ? l.reduce((x, y) => x + y, 0) / l.length : 0), clear = [], other = [];
    for (let i = 2; i < n - 5; i++) { if (cut.slice(i - 2, i + 6).some(Boolean)) continue; const d = heard.drums; if (d[i] > 0.5 && d[i] - d[i - 1] > 0.2) clear.push(i); else if (Math.max(...d.slice(i, i + 5)) < 0.35) other.push(i); }
    const out = {}; for (const e of ['light', 'motion']) out[`${e} after a hit`] = `${Math.round(100 * mean(clear.map((i) => after(seen[e], i))))}% (else ${Math.round(100 * mean(other.map((i) => after(seen[e], i))))}%)`;
    for (const e of ['light', 'motion']) for (const c in heard) { const f = ['drums', 'kick', 'snare'].includes(c) ? quick : (a) => smooth(a, 6); out[`${e} ~ ${c}`] = alike(f(seen[e]), f(heard[c])); } return out;
  }
  /** How long pictures take around a moment: each one is waited for, so this is the whole cost, first in the processor and then in the graphics card. */
  async speed(t, frames) {
    const { device } = this.renderer.backend, all = [], own = []; this.stage.heroSeen = false; this.film.known = false;
    for (let i = -12; i < frames; i++) {
      const q = t + i / 30, a = performance.now(), f = this.ear.update(q, 1 / 30), eye = this.world.operator.at(q); if (this.shotFrom !== eye.take) { this.film.known = this.stage.heroSeen = false; this.shotFrom = eye.take; }
      this.stage.update(q, eye, f); this.film.render(); const b = performance.now(); await device.queue.onSubmittedWorkDone(); if (i >= 0) { all.push(performance.now() - a); own.push(b - a); }
    }
    const mid = (list, k) => +[...list].sort((x, y) => x - y)[Math.floor(k * (list.length - 1))].toFixed(1); return { ms: mid(all, 0.5), slow: mid(all, 0.95), processor: mid(own, 0.5), triangles: Math.round(this.stage.triangles), lamps: this.film.lamps.value };
  }
  async at(t, frames) {
    let pic, eye; this.stage.heroSeen = false; this.film.known = false; const dt = 1 / 30;
    for (let i = 0; i < frames; i++) { const q = t - (frames - 1 - i) * dt, f = this.ear.update(q, dt); eye = this.world.operator.at(q); if (i && this.shotFrom !== eye.take) this.film.known = this.stage.heroSeen = false; this.shotFrom = eye.take; this.stage.update(q, eye, f); const draw = () => this.film.render(); if (i === frames - 1) pic = await develop(this.renderer, draw, this.width, this.height, 1); else await develop(this.renderer, draw, this.width, this.height, 1); }
    const o = document.createElement('canvas'); o.width = this.width; o.height = this.height; o.getContext('2d').putImageData(pic, 0, 0); return { png: o.toDataURL('image/png'), shot: { size: eye.shot.size, move: eye.shot.move }, triangles: Math.round(this.stage.triangles) };
  }
}
