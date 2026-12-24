// The thread in which a film is made and shown. One for each song.
import { FilmPainter } from './engine/painter.js';
let painter = null; const next = globalThis.requestAnimationFrame ? (f) => requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
onmessage = ({ data: m }) => {
  if (!m.canvas) { painter?.on(m); return; }
  painter = new FilmPainter(m.canvas, (x) => postMessage(x)); painter.on(m); const loop = (ts) => { next(loop); try { painter.paint(ts); } catch (e) { if (!painter.bad) { painter.bad = true; painter.ready = false; postMessage({ broken: String(e?.stack || e) }); } } }; next(loop);
};
