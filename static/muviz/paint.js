// The painter's own thread.
import { Painter } from './painter.js';
let painter = null; const next = globalThis.requestAnimationFrame ? f => requestAnimationFrame(f) : f => setTimeout(() => f(performance.now()), 16);
onmessage = ({ data: m }) => {
  if (!m.canvas) { painter?.on(m); return; }
  try { painter = new Painter(m.canvas, m.opt, x => postMessage(x), true); } catch (e) { postMessage({ none: true, why: String(e) }); return; }
  const loop = ts => { next(loop); try { painter.paint(ts); } catch (e) { if (!painter.bad) { painter.bad = true; postMessage({ broken: String(e?.stack || e) }); } } }; next(loop);
};
