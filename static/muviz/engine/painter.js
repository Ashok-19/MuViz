// The film of one song, drawn in a thread of its own on a canvas of its own (film.js starts it). It speaks the player's language: it is
// told what is playing and how large the window is, and it tells how far it has come. When the song ends, the thread ends, and with it
// everything that was built for the song.
import { WebGPURenderer, PerspectiveCamera } from '../vendor/three.js';
import { SongEar } from '../listen.js';
import { fingerprint } from '../voyage/journey.js';
import { readWords } from './words.js';
import { understand } from './understand.js';
import { direct } from './director.js';
import { lawsOf } from './laws.js';
import { READY } from './heroes.js';
import { buildWorld, makeRoom } from './world.js';
import { Film } from './draw/film.js';
import { Stage } from './draw/stage.js';
import { Pace } from './draw/pace.js';
import { review } from './draw/rushes.js';

/** Raised whenever the same recipe would no longer give the same world. Older ones are then made again. */
export const RECIPE = 4;
/** Slower than this, in milliseconds for one picture at the smallest size, is no film. */
const TOO_SLOW = 90, SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

const wait = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));

/** Whether a real graphics card is at work. Without one every picture would take seconds. */
async function real(renderer) {
  const b = renderer.backend; if (b.isWebGPUBackend) { const i = b.device?.adapterInfo ?? {}; return !i.isFallbackAdapter && !SOFTWARE.test(`${i.vendor} ${i.architecture} ${i.description}`); }
  const gl = b.gl, e = gl?.getExtension('WEBGL_debug_renderer_info'); return !!gl && !SOFTWARE.test(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '');
}

export class FilmPainter {
  /** tell(message): { step, share } while it gets ready, { film: { recipe } } when the first picture is there, { slow } when it can't keep up. */
  constructor(canvas, tell) { Object.assign(this, { canvas, tell, now: { clock: 0, live: false, paused: false, near: 1 }, size: [canvas.width, canvas.height], fade: 0, on_: true, pace: new Pace(), late: 0 }); }

  /** song: { map, info: { title, artist, recipe, again }, words: { lines, on } } */
  async begin({ map, info, words = {} }) {
    const tell = async (step, share) => { this.tell({ step, share }); await wait(); };
    await tell('Finding its story', 0.08); this.map = map; this.on_ = words.on !== false; const lines = (words.lines || []).filter((l) => l.w || l.w === ''), renderer = this.renderer = new WebGPURenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1); await renderer.init(); renderer.shadowMap.enabled = true; if (!(await real(renderer))) throw new Error('no graphics card');
    const kept = info.recipe?.v === RECIPE && !info.again ? info.recipe : null, recipe = kept ?? this.write({ map, info, lines });
    await tell('Building its world', 0.22); const world = this.world = buildWorld({ map, treatment: recipe.treatment, laws: recipe.laws, seed: recipe.seed, lines, traits: recipe.traits }); if (kept) { world.operator.shots = kept.shots; makeRoom(world); }
    this.camera = new PerspectiveCamera(40, this.size[0] / this.size[1], 0.25, 1400); this.film = new Film(renderer, null, this.camera); this.stage = new Stage(world, this.film); await Promise.race([this.stage.ready(), wait(2500)]); this.film.open(this.stage.scene, this.stage.sun); this.ear = new SongEar(map);
    if (!kept) { await tell('Choosing where the camera stands', 0.4); await review({ renderer, film: this.film, stage: this.stage, ear: this.ear, budget: 9000, step: (k) => this.tell({ step: 'Choosing where the camera stands', share: 0.4 + 0.55 * k }) }); recipe.shots = world.operator.shots; }
    await tell('Ready', 0.97); this.fit(); this.sing(); await this.trial(); this.ready = true; this.tell({ film: { recipe } });
  }
  /** What this song's film is: plain data, small enough to keep. again: another film for the same song. */
  write({ map, info, lines }) {
    const profile = understand({ map, measures: map.measures, words: readWords({ title: info.title || '', lines, duration: map.duration }) }), seed = fingerprint(map) + (info.again || 0) * 7919, treatment = direct({ profile, map, seed, can: READY, others: info.others || [] });
    return { v: RECIPE, seed, treatment, traits: profile.traits, laws: lawsOf(profile, treatment.cast.ground) };
  }
  /** The first pictures prepare the graphics card. Then a few are timed, down to the smallest size, before anybody sees them. */
  async trial() {
    for (let i = 0; i < 2; i++) { this.stage.warm(); this.film.render(); await this.done(); this.draw(0, 1 / 30); await this.done(); }
    for (;;) { const from = performance.now(); for (let i = 0; i < 3; i++) this.draw(i / 30, 1 / 30); await this.done(); const ms = (performance.now() - from) / 3; if (ms < 34 || this.pace.level === 2) { if (ms > TOO_SLOW) throw new Error(`too slow: ${ms.toFixed(0)} ms for a picture`); break; } this.pace.level++; this.fit(); }
    this.film.known = false; this.fade = 0;
  }
  /** When the graphics card has finished everything it was given. */
  async done() { const b = this.renderer.backend; if (b.isWebGPUBackend) return b.device.queue.onSubmittedWorkDone(); const gl = b.gl; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }

  fit() { if (!this.renderer) return; const k = this.pace.share; this.renderer.setSize(Math.max(2, Math.round(this.size[0] * k)), Math.max(2, Math.round(this.size[1] * k)), false); if (this.camera) this.camera.aspect = this.size[0] / this.size[1]; if (this.film) this.film.known = false; if (this.stage) { this.stage.show.thrift = this.pace.level; this.film.spare(this.pace.level); } this.pace.again(); }
  sing() { if (this.stage?.letters) this.stage.letters.quiet = !this.on_; }

  on(m) {
    if (m.song) this.begin(m.song).catch((e) => { console.error('MuViz:', e); this.tell({ broken: String(e?.stack || e) }); });
    if (m.now) { this.now = m.now; this.at = performance.now(); }
    if (m.size) { this.size = m.size; if (this.ready) this.fit(); }
    if (m.words) { if (m.words.on !== undefined) this.on_ = m.words.on; if (m.words.lines && this.stage && !this.stage.letters) this.stage.write(m.words.lines).then(() => this.sing()).catch((e) => console.warn('MuViz: no letters.', e)); this.sing(); }
  }
  draw(t, dt) {
    const f = this.ear.update(t, dt), eye = this.world.operator.at(t);
    if (eye.take !== this.take || Math.abs(t - (this.stage.lastT ?? t)) > 0.5) { this.film.known = this.stage.heroSeen = false; this.take = eye.take; }
    // The rhythm is looked at when one shot passes into the next; a cut may be minutes away.
    if (eye.shot !== this.shot) { this.shot = eye.shot; if (this.ready && this.pace.settle()) this.fit(); }
    this.stage.update(t, eye, f); this.film.fade.value = this.fade; this.film.render();
  }
  /** One picture. The page's clock arrives now and then, and time runs on by itself in between. */
  paint(ts) {
    if (!this.ready) return; const n = this.now, ms = this.pace.due(ts); if (!ms || n.hidden || !n.live) return;
    const dt = Math.min(0.1, ms / 1000), clock = n.clock + (n.paused ? 0 : Math.min(0.25, Math.max(0, performance.now() - this.at) / 1000)); this.fade += ((n.paused ? 0.55 : 1) * n.near - this.fade) * (1 - Math.exp(-dt * 4)); this.draw(clock, dt);
    // How it is going, for whoever wants to know.
    if (ts - (this.said ?? 0) > 3000 && this.pace.times.length > 20) { this.said = ts; const l = this.pace.times, c = this.renderer.domElement; this.tell({ pace: { rate: Math.round(1000 * l.length / l.reduce((x, y) => x + y, 0)), width: c.width, height: c.height, by: this.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2' } }); }
    // Far too slow for a long time, at the smallest size: somebody else should do it.
    this.late = ms > 160 && ms < 2000 && this.pace.level === 2 ? this.late + ms : Math.max(0, this.late - ms); if (this.late > 8000) { this.ready = false; this.tell({ slow: true }); }
  }
}
