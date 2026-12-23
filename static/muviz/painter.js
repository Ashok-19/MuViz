// Draws the pictures. It normally lives in a worker of its own (paint.js), so that preparing the visuals, which can keep a
// graphics driver busy for many seconds, never holds up the page: buttons, sound and lyrics carry on whatever happens here.
import { Engine } from './engine.js';
import { SongEar, HeardEar, IdleEar } from './listen.js';
import { Show } from './director.js';
import { PALETTES } from './palettes.js';

const any = a => a[Math.floor(Math.random() * a.length)];

export class Painter {
  /** tell(message) reports back: { up }, { lost } or { broken }. */
  constructor(canvas, opt, tell, apart = false) {
    this.canvas = canvas; this.opt = opt; this.apart = apart; this.tell = tell; this.ear = new IdleEar(); this.show = null; this.song = null; this.now = { clock: 0, live: false, paused: false, near: 1 }; this.fade = 0; this.last = 0; this.falls = 0;
    this.pace = { avg: 16, good: 0, hold: 2, aim: 16.7, tries: 0 }; if (!this.start()) throw new Error('nogl');
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.engine = null; if (++this.falls === 3) tell({ lost: true }); });
    canvas.addEventListener('webglcontextrestored', () => { if (this.falls < 3 && this.start() && this.song) this.begin(this.song); });
  }
  start() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!gl) return false;
    // Where shaders can only be prepared by making the page wait, the page stays free until there is a song to show.
    if (!this.apart && !this.song && !gl.getExtension('KHR_parallel_shader_compile') && this.opt.polite !== false) { this.tell({ up: true }); return true; }
    this.engine = new Engine(gl, this.opt); this.engine.show({ world: 'silk', shot: 0, seed: .37, how: 'cut', pal: PALETTES[0].c }); this.tell({ up: true }); return true;
  }
  begin(m) { this.song = m; if (!this.engine && !this.falls) this.start(); this.ear = m.map ? new SongEar(m.map) : new HeardEar(); if (this.engine) { this.show = new Show(this.engine, this.ear, m); this.show.prepare(); } }
  on(m) {
    if (m.now) { this.now = m.now; this.at = performance.now(); if (m.heard) this.ear.take?.(m.heard); }
    if (m.size) { this.canvas.width = m.size[0]; this.canvas.height = m.size[1]; this.engine?.resize(); }
    if (m.song) this.begin(m.song);
    if (m.idle) { this.song = this.show = null; if (!(this.ear instanceof IdleEar)) this.ear = new IdleEar(); if (m.idle === 'home') this.engine?.show({ world: 'silk', shot: 0, seed: Math.random(), how: 'melt', secs: 1.5, pal: any(PALETTES).c }); }
    if (m.skip) this.show?.skip();
  }
  // Keep it smooth: if frames run late, draw fewer pixels; when there is room again, draw more.
  adapt(ms) {
    const pace = this.pace, engine = this.engine; if (ms > 250) return; pace.avg += (ms - pace.avg) * .06; if ((pace.hold -= ms / 1000) > 0) return;
    if (pace.avg > pace.aim * 1.29 && engine.scale > .28) {
      // Some screens simply run slower, like a phone saving power. If fewer pixels bring nothing, take them back and accept the pace.
      if (!pace.was) { pace.was = pace.avg; pace.from = engine.scale; }
      else if (engine.scale < pace.from * .45 && pace.avg > pace.was * .94 && pace.avg < 42) { engine.scale = pace.from; engine.resize(); pace.aim = pace.avg; pace.was = 0; pace.hold = 3; return; }
      engine.scale = Math.max(.28, engine.scale * (pace.avg > pace.aim * 2 ? .6 : .8)); engine.resize(); pace.hold = 1.6; pace.good = 0; pace.ceil = engine.scale * 1.12;
    } else if (pace.avg < pace.aim * 1.06) {
      pace.was = 0; if (pace.avg < pace.aim * .75) pace.aim = Math.max(16.7, pace.avg);
      if (engine.scale < 1) { pace.good += ms / 1000; if (pace.good > 9) { engine.scale = Math.min(1, engine.scale * 1.12, pace.ceil && pace.tries > 2 ? pace.ceil : 1); pace.tries++; engine.resize(); pace.good = 0; pace.hold = 1.5; } }
    } else { pace.good = 0; pace.was = 0; }
  }
  /** One picture. In a worker the page's clock arrives now and then, and time runs on by itself in between. */
  paint(ts) {
    const ms = ts - this.last; if (ms < 10) return; this.last = ts; const n = this.now, engine = this.engine; if (!engine || n.hidden) return;
    const dt = Math.min(.1, Math.max(.001, ms / 1000)), clock = n.clock + (n.live && !n.paused && this.apart ? Math.min(.25, Math.max(0, performance.now() - this.at) / 1000) : 0), f = this.ear.update(clock, n.paused ? .001 : dt); f.dt = n.paused ? .0001 : dt;
    if (n.live && this.show) { this.show.update(f, dt); if ((this.count = (this.count || 0) + 1) % 12 === 0) this.show.prepare(); }
    this.fade += ((n.paused ? .55 : 1) * n.near - this.fade) * (1 - Math.exp(-dt * 4)); engine.frame(this.ear, f, f.dt, this.fade); this.adapt(ms);
    if (!this.told && Object.values(engine.post).some(p => p.state < 0)) { this.told = true; this.tell({ broken: engine.g.errors[0] || 'shader' }); }
  }
}
