// The songs live on this device, in the browser's own database, and nowhere else. If that is blocked, they last until the page closes.
const mem = { songs: new Map(), files: new Map(), maps: new Map() }; let db = null;
const open = () => new Promise(res => { try { const r = indexedDB.open('muviz', 1); r.onupgradeneeded = () => { for (const s of ['songs', 'files', 'maps']) r.result.createObjectStore(s); }; r.onsuccess = () => res(r.result); r.onerror = r.onblocked = () => res(null); setTimeout(() => res(null), 3000); } catch { res(null); } });
const run = (store, mode, fn) => new Promise((res, rej) => { try { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q?.result); t.onerror = t.onabort = () => rej(t.error); } catch (e) { rej(e); } });
export async function ready() { db ??= await open(); return !!db; }
export async function put(store, key, v) { mem[store].set(key, v); if (db) try { await run(store, 'readwrite', s => s.put(v, key)); if (store !== 'songs') mem[store].delete(key); return true; } catch { return false; } return false; }
export async function get(store, key) { if (mem[store].has(key)) return mem[store].get(key); if (db) try { return await run(store, 'readonly', s => s.get(key)); } catch { return undefined; } }
export async function all() { if (db) try { for (const s of await run('songs', 'readonly', s => s.getAll())) if (!mem.songs.has(s.id)) mem.songs.set(s.id, s); } catch { /* memory only */ } return [...mem.songs.values()].sort((a, b) => b.added - a.added); }
export async function del(id) { for (const s of ['songs', 'files', 'maps']) { mem[s].delete(id); if (db) try { await run(s, 'readwrite', o => o.delete(id)); } catch { /* already gone */ } } }
/** A small note kept between visits: which place each song was given. */
export function memo(name, most = 400) {
  let m; try { m = new Map(JSON.parse(localStorage.getItem(name) || '[]')); } catch { m = new Map(); } const save = () => { while (m.size > most) m.delete(m.keys().next().value); try { localStorage.setItem(name, JSON.stringify([...m])); } catch { /* fine */ } };
  return { get: k => m.get(k), all: () => [...m], set: (k, v) => { m.delete(k); m.set(k, v); save(); }, del: k => { if (m.delete(k)) save(); } };
}
