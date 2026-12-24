// Runs the engine in the test browser and develops single pictures from any moment of a song.
import { WebGPURenderer, PerspectiveCamera } from '/static/muviz/vendor/three.js'; import { SongEar } from '/static/muviz/listen.js'; import { Film } from '/static/muviz/engine/draw/film.js'; import { Stage } from '/static/muviz/engine/draw/stage.js'; import { buildWorld } from '/static/muviz/engine/world.js'; import { review } from '/static/muviz/engine/draw/rushes.js'; import { develop } from './studio.js';
const TYPES = { Float32Array, Float64Array, Uint8Array, Int8Array, Uint16Array, Uint32Array, Int16Array, Int32Array }, unpack = (o) => (o && o.$ ? (() => { const s = atob(o.d), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return new TYPES[o.$](b.buffer); })() : Array.isArray(o) ? o.map(unpack) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, unpack(v)])) : o);
export class Reel {
  static async make(o) {
    const me = new Reel(); globalThis.keep = [navigator.gpu, me]; Object.assign(me, o); // the browser drops a graphics device that nobody holds
    me.map = unpack(o.map); const canvas = document.createElement('canvas'); me.renderer = new WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); me.renderer.setPixelRatio(1); me.renderer.setSize(o.width, o.height, false); await me.renderer.init(); me.renderer.shadowMap.enabled = true;
    const t0 = performance.now(); me.world = buildWorld({ map: me.map, treatment: o.treatment, laws: o.laws, seed: o.seed }); me.facts = { hero: o.treatment.cast.hero, worldMs: Math.round(performance.now() - t0), towers: me.world.towers.length, small: me.world.small.length, km: +(me.world.way.length / 1000).toFixed(2) };
    me.camera = new PerspectiveCamera(40, o.width / o.height, 0.25, 1400); me.film = new Film(me.renderer, null, me.camera, {}); me.stage = new Stage(me.world, me.film); for (const n of o.without || []) { const q = { hero: me.stage.hero.objects, towers: me.stage.towers.meshes, small: me.stage.small.meshes, dust: [me.stage.dust], thread: [me.stage.thread], sun: [me.stage.sun] }[n]; q.forEach((x) => { me.stage.scene.remove(x); }); } me.film.open(me.stage.scene, me.stage.sun); me.ear = new SongEar(me.map); return me;
  }
  /** Pictures one after the other, as they would be seen. */
  async start(t) { this.stage.heroSeen = false; this.film.known = false; for (let i = 6; i > 0; i--) await this.next(t - i / 24, 1 / 24); }
  async next(t, dt) {
    const f = this.ear.update(t, dt), eye = this.world.operator.at(t); if (this.shotFrom !== eye.shot.from) { this.film.known = this.stage.heroSeen = false; this.shotFrom = eye.shot.from; } this.stage.update(t, eye, f); const pic = await develop(this.renderer, () => this.film.render(), this.width, this.height, 1);
    const o = new OffscreenCanvas(this.width, this.height); o.getContext('2d').putImageData(pic, 0, 0); const b = new Uint8Array(await (await o.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s);
  }
  /** The judge looks at every shot, as before a real film. */
  judge() { return review(this); }
  /** How long pictures take around a moment: each one is waited for, so this is the whole cost, first in the processor and then in the graphics card. */
  async speed(t, frames) {
    const { device } = this.renderer.backend, all = [], own = []; this.stage.heroSeen = false; this.film.known = false;
    for (let i = -12; i < frames; i++) {
      const q = t + i / 30, a = performance.now(), f = this.ear.update(q, 1 / 30), eye = this.world.operator.at(q); if (this.shotFrom !== eye.shot.from) { this.film.known = this.stage.heroSeen = false; this.shotFrom = eye.shot.from; }
      this.stage.update(q, eye, f); this.film.render(); const b = performance.now(); await device.queue.onSubmittedWorkDone(); if (i >= 0) { all.push(performance.now() - a); own.push(b - a); }
    }
    const mid = (list, k) => +[...list].sort((x, y) => x - y)[Math.floor(k * (list.length - 1))].toFixed(1); return { ms: mid(all, 0.5), slow: mid(all, 0.95), processor: mid(own, 0.5), triangles: Math.round(this.stage.triangles), lamps: this.film.lamps.value };
  }
  async at(t, frames) {
    let pic, eye; this.stage.heroSeen = false; this.film.known = false; const dt = 1 / 30;
    for (let i = 0; i < frames; i++) { const q = t - (frames - 1 - i) * dt, f = this.ear.update(q, dt); eye = this.world.operator.at(q); this.stage.update(q, eye, f); this.film.follow?.(q, f, this.world, eye); const draw = () => this.film.render(); if (i === frames - 1) pic = await develop(this.renderer, draw, this.width, this.height, 1); else await develop(this.renderer, draw, this.width, this.height, 1); }
    const o = document.createElement('canvas'); o.width = this.width; o.height = this.height; o.getContext('2d').putImageData(pic, 0, 0); return { png: o.toDataURL('image/png'), shot: { size: eye.shot.size, move: eye.shot.move }, triangles: Math.round(this.stage.triangles) };
  }
}
