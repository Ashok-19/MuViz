import { analyse } from './analyse.js';
import { measure } from './engine/measures.js';
onmessage = ({ data: { left, right, rate } }) => {
  try { const map = analyse(left, right, rate, p => postMessage({ p: p * .85 })); map.measures = measure(left, right, rate, map); postMessage({ p: 1 }); postMessage({ map }, [map.spec.buffer, ...Object.values(map.curves).map(c => c.buffer)]); } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
