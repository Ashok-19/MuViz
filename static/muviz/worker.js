import { analyse } from './analyse.js';
onmessage = ({ data: { left, right, rate } }) => {
  try { const map = analyse(left, right, rate, p => postMessage({ p })); postMessage({ map }, [map.spec.buffer, ...Object.values(map.curves).map(c => c.buffer)]); } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
