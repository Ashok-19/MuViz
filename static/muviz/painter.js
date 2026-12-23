// Draws the pictures. It normally lives in a worker of its own (paint.js), so that preparing the visuals, which can keep a
// graphics driver busy for many seconds, never holds up the page: buttons, sound and lyrics carry on whatever happens here.
import { Stage } from './film/stage.js';
import { Film } from './film/film.js';
import { SETTINGS, choose } from './film/settings.js';
import { dream } from './film/dream.js';
import { dice } from './film/tools.js';
import { pack, browserRaster, face } from './film/letters.js';
import { SongEar, HeardEar, IdleEar } from './listen.js';

const FONTS = new URL('./fonts/', import.meta.url), wait = ms => new Promise(r => setTimeout(r, ms));

export class Painter {
  /** tell(message) reports back: { up }, { film } when a song's film is made, { lost } or { broken }. */
  constructor(canvas, opt, tell, apart = false) {
    this.canvas = canvas; this.opt = opt; this.apart = apart; this.tell = tell; this.ear = new IdleEar(); this.film = null; this.song = null; this.home = null; this.words = {}; this.now = { clock: 0, live: false, paused: false, near: 1 }; this.fade = 0; this.last = 0; this.falls = 0; this.job = 0;
    this.pace = { avg: 16, good: 0, hold: 2, aim: 16.7, tries: 0 }; if (!this.start()) throw new Error('nogl');
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.stage = null; if (++this.falls === 3) tell({ lost: true }); });
    canvas.addEventListener('webglcontextrestored', () => { if (this.falls < 3) this.start(); });
  }
  start() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!gl) return false;
    // Where shaders can only be prepared by making the page wait, the page stays free until there is a song to show.
    if (!this.apart && !this.song && !gl.getExtension('KHR_parallel_shader_compile') && this.opt.polite !== false) { this.tell({ up: true }); return true; }
    this.stage = new Stage(gl, this.opt); this.stage.show(this.film || this.welcome()); this.fade = 0; this.tell({ up: true }); return true;
  }
  /** Before there is a song: a quiet sea of lanterns. */
  welcome() { if (!this.home) { this.home = new Film(dream({ calm: true }), { place: 'water', colour: 'moonlit', emblem: 'moon', seed: 11 }); this.home.live = true; this.home.titleRect = null; } return this.home; }
  /** Make the film for a song: choose its place first, fetch the lettering that belongs there, then build it. */
  async begin(m) {
    const me = ++this.job; this.song = m; if (!this.stage && !this.falls) this.start(); this.ear = m.map ? new SongEar(m.map) : new HeardEar(); if (!this.stage) return;
    const map = m.map || dream(), raster = this.raster ||= browserRaster(), info = { ...m.info, typeset: (words, o) => pack(words, raster, o) }, pick = choose(map, info, dice(info.seed || 1)); Object.assign(info, { place: pick.id, colour: pick.colour, emblem: pick.emblem });
    await Promise.race([face(SETTINGS[pick.id].type?.font || 'sans', FONTS), wait(1500)]); if (me !== this.job) return; const film = new Film(map, info); film.live = !m.map;
    this.film = film; this.sing(); if (this.stage) { this.stage.show(film); this.fade = 0; } this.tell({ film: { place: pick.id, colour: pick.colour, emblem: pick.emblem } });
  }
  sing() { if (this.film) { this.film.lines = this.words.lines || null; this.film.singing = !!this.words.on; } }
  on(m) {
    if (m.now) { this.now = m.now; this.at = performance.now(); if (m.heard) this.ear.take?.(m.heard); }
    if (m.size) { this.canvas.width = m.size[0]; this.canvas.height = m.size[1]; this.stage?.resize(); }
    if (m.words) { this.words = { ...this.words, ...m.words }; this.sing(); }
    if (m.song) { this.words = m.song.words || {}; this.begin(m.song).catch(e => { console.error('MuViz:', e); this.tell({ broken: String(e?.stack || e) }); }); }
    if (m.idle) { this.job++; this.song = null; this.words = {}; if (!(this.ear instanceof IdleEar)) this.ear = new IdleEar(); if (this.film) { this.film = null; this.stage?.show(this.welcome()); this.fade = 0; } }
  }
  // Keep it smooth: if frames run late, draw fewer pixels; when there is room again, draw more.
  adapt(ms) {
    const pace = this.pace, stage = this.stage; if (ms > 250) return; pace.avg += (ms - pace.avg) * .06; if ((pace.hold -= ms / 1000) > 0) return;
    if (pace.avg > pace.aim * 1.29 && stage.scale > .2) {
      // Some screens simply run slower, like a phone saving power. If fewer pixels bring nothing, take them back and accept the pace.
      if (!pace.was) { pace.was = pace.avg; pace.from = stage.scale; }
      else if (stage.scale < pace.from * .45 && pace.avg > pace.was * .94 && pace.avg < 42) { stage.scale = pace.from; stage.resize(); pace.aim = pace.avg; pace.was = 0; pace.hold = 3; return; }
      stage.scale = Math.max(.2, stage.scale * (pace.avg > pace.aim * 2 ? .6 : .8)); stage.resize(); pace.hold = 1.6; pace.good = 0; pace.ceil = stage.scale * 1.12;
    } else if (pace.avg < pace.aim * 1.06) {
      pace.was = 0; if (pace.avg < pace.aim * .75) pace.aim = Math.max(16.7, pace.avg);
      if (stage.scale < 1) { pace.good += ms / 1000; if (pace.good > 9) { stage.scale = Math.min(1, stage.scale * 1.12, pace.ceil && pace.tries > 2 ? pace.ceil : 1); pace.tries++; stage.resize(); pace.good = 0; pace.hold = 1.5; } }
    } else { pace.good = 0; pace.was = 0; }
  }
  /** One picture. In a worker the page's clock arrives now and then, and time runs on by itself in between. */
  paint(ts) {
    const ms = ts - this.last; if (ms < 10) return; this.last = ts; const n = this.now, stage = this.stage; if (!stage || n.hidden) return;
    const dt = Math.min(.1, Math.max(.001, ms / 1000)), clock = n.clock + (n.live && !n.paused && this.apart ? Math.min(.25, Math.max(0, performance.now() - this.at) / 1000) : 0), f = this.ear.update(n.live ? clock : 0, n.paused ? .001 : dt); f.dt = n.paused ? .0001 : dt;
    this.fade += ((n.paused ? .55 : 1) * n.near - this.fade) * (1 - Math.exp(-dt * (this.film ? 4 : 2))); if (stage.frame(this.ear, f, f.dt, this.fade)) this.adapt(ms);
    if (!this.told && stage.broken) { this.told = true; this.tell({ broken: stage.g.errors[0] || 'shader' }); }
  }
}
