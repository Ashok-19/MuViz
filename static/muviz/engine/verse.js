// The words of the song: when each of them is sung, how much each line weighs, and where in the picture it may stand.
// Plain numbers; draw/letters.js makes them solid. The rules are in docs/design-system.md, "Words in the world".
import { clamp, mix, dice } from '../voyage/maths.js';

const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ''), letters = (w) => [...w].filter((c) => !/\p{M}/u.test(c)).length;

/** Which lettering fits the character of a song. Each has a companion for Tamil and for Devanagari (world/letters.js). */
export function handOf(traits = {}) {
  const t = (name) => (traits[name] ?? 0.5) - 0.5;
  const fits = { sans: 0.05, narrow: 0.9 * t('power') + 0.8 * t('raw') + 0.3 * t('wild'), serif: 0.9 * t('sorrow') + 0.7 * t('drama') + 0.6 * t('sung'), light: 1.0 * t('tender') + 0.6 * t('room'), round: 1.0 * t('joy') + 0.5 * t('dance'), mono: 0.7 * t('machine') + 0.7 * t('wordy') - 0.4 * t('sung') };
  return Object.entries(fits).sort((a, b) => b[1] - a[1])[0][0];
}

/** Lines that are too long to be read at a glance become two or more, each with its share of the time. */
function split(words, most = 38) {
  const all = words.reduce((n, w) => n + letters(w) + 1, 0), parts = Math.max(1, Math.ceil(all / most)), out = [[]]; let n = 0;
  for (const w of words) { const l = letters(w) + 1; if (n + l / 2 > all / parts && out.length < parts && out[out.length - 1].length) { out.push([]); n = 0; } out[out.length - 1].push(w); n += l; }
  return out;
}

export class Verse {
  /** lines: [{ t, w }] as parseLrc gives them; an empty one ends the one before. */
  constructor(map, lines, { traits = {}, seed = 1 } = {}) {
    const voice = (t) => map.curves.voice[clamp(Math.round(t * map.rate), 0, map.frames - 1)] || 0, bar = 240 / map.bpm, beat = 60 / map.bpm, count = new Map(); this.beat = beat; this.seed = seed; this.font = handOf(traits); this.lines = [];
    for (const l of lines) if (l.w) count.set(bare(l.w), (count.get(bare(l.w)) || 0) + 1);
    lines.forEach((l, j) => {
      if (!l.w || l.t > map.duration - 0.3) return;
      const next = lines[j + 1]?.t ?? map.duration, room = Math.max(0.35, next - l.t), words = l.w.split(/\s+/).filter(Boolean), size = words.map((w) => letters(w) + 1.5), all = size.reduce((a, b) => a + b, 0), sung = Math.min(room * 0.94, 0.12 * words.length + 0.085 * all + 0.1); let c = 0;
      const at = size.map((n) => { const t = l.t + sung * c / all; c += n; return t; });
      // Each word is pulled to where a voice really comes in, if that is close by.
      for (let k = 1; k < at.length; k++) { let best = at[k], top = 0.05; for (let d = -0.14; d <= 0.14; d += 0.035) { const rise = voice(at[k] + d + 0.05) - voice(at[k] + d - 0.03) - Math.abs(d) * 0.5; if (rise > top) { top = rise; best = at[k] + d; } } at[k] = Math.max(best, at[k - 1] + 0.045); }
      let loud = 0; for (let k = 0; k < 6; k++) loud += voice(l.t + 0.2 + k * 0.25) / 6; const times = count.get(bare(l.w)), parts = split(words); let k = 0;
      parts.forEach((part, i) => {
        const from = i ? at[k] : l.t, first = k; k += part.length; const last = i === parts.length - 1, end = last ? Math.min(next, l.t + sung + Math.max(1.2, bar * 0.75)) : at[k];
        this.lines.push({ i: this.lines.length, t: from, end, words: part.map((w, q) => ({ w, t: at[first + q] })), key: bare(l.w) + i, force: clamp(0.2 + (times > 2 ? 0.4 : times > 1 ? 0.2 : 0) + 0.35 * (loud - 0.4) + (room > 4 ? 0.1 : 0) - part.length * 0.02), more: !last });
      });
    });
    // A line is there, but dark, a little before it is sung, as soon as the one before has begun to leave.
    this.lines.forEach((l, i) => { const before = this.lines[i - 1]; l.from = Math.max(l.t - Math.min(1.1, beat * 2), before ? before.end - 0.05 : 0); l.gone = l.end + Math.min(0.45, beat * 0.6); });
  }
  /** Every line that can be seen at t, or will be within `soon` seconds. */
  near(t, soon = 0) { const out = []; for (const l of this.lines) { if (l.from > t + soon) break; if (l.gone > t) out.push(l); } return out; }
}

/** Sets words of these widths (in letter heights) in rows: returns the middle of each, and how wide and high it all is. Rows are kept alike. */
export function rowsOf(widths, { most = 13, gap = 0.36, lead = 1.32, side = 0 } = {}) {
  const all = widths.reduce((a, w) => a + w + gap, -gap), rows = clamp(Math.ceil(all / most), 1, 4), sets = [[]]; let n = 0;
  widths.forEach((w, i) => { if (n + w / 2 > all / rows && sets.length < rows && sets[sets.length - 1].length) { sets.push([]); n = 0; } sets[sets.length - 1].push(i); n += w + gap; });
  const long = sets.map((s) => s.reduce((a, i) => a + widths[i] + gap, -gap)), wide = Math.max(...long), at = [];
  sets.forEach((s, j) => { let x = -long[j] / 2 + side * (wide - long[j]) / 2; for (const i of s) { at[i] = { x: x + widths[i] / 2, y: ((sets.length - 1) / 2 - j) * lead }; x += widths[i] + gap; } });
  return { at, wide, high: sets.length * lead };
}

/**
 * Where a line stands in one shot: beside the hero, never on it, with nothing solid in front of it and not in the ground.
 * look(t): the camera. hero(t): the middle of the hero. size: of the hero, in metres. free(a, b): whether nothing stands between two points.
 * taken: places of lines that are still there. reach: how far away it may stand at most, less where the air is bright. scale: for lettering that is small for its height. Returns { x, y, z, h }: place in the picture (-1 to 1), metres from the lens, and height of a letter in shares of the picture's height.
 */
export function spotFor({ rows, force, times, look, hero, size, free, ground, seed, scale = 1, reach = 26, taken = [] }) {
  const r = dice(seed), views = times.map((t) => ({ v: look(t), H: hero(t) })), aspect = 16 / 9; let h = mix(0.066, 0.108, force) * scale; h = Math.min(h, 0.98 / rows.wide, 0.46 / rows.high);
  // Half of what the line takes up, in shares of half the picture.
  const w2 = rows.wide * h / aspect, h2 = rows.high * h, D = Math.hypot(...views[0].H.map((q, i) => q - views[0].v.p[i])); let best = null, top = -Infinity;
  for (const z of [clamp(D * 0.8, 4, reach), clamp(D * 0.45, 3, Math.min(12, reach)), 3]) {
    for (let k = 0; k < 40; k++) {
      const x = (r() * 2 - 1) * Math.max(0, 0.90 - w2), y = (r() * 2 - 1) * Math.max(0, 0.84 - h2) , side = Math.sign(x) || 1; let s = 0.25 * r() - 0.25 * Math.abs(y) + (z > 3.5 ? 0.3 : 0);
      // Where another line still stands there is no room for this one.
      for (const o of taken) if (Math.abs(x - o.x) < w2 + o.w2 + 0.03 && Math.abs(y - o.y) < h2 + o.h2 + 0.03) s -= 6;
      for (const { v, H } of views) {
        const T = Math.tan(v.fov * Math.PI / 360), f = v.f, u = v.u, q = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]], d = H.map((c, i) => c - v.p[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], far = Math.max(0.5, dot(d, f)), hx = dot(d, q) / far / T / aspect, hy = dot(d, u) / far / T, R = size * 0.52 / far / T;
        // How much of the line would lie on the hero.
        const ox = Math.max(0, Math.min(x + w2, hx + R / aspect) - Math.max(x - w2, hx - R / aspect)) / (2 * w2), oy = Math.max(0, Math.min(y + h2, hy + R * 0.7) - Math.max(y - h2, hy - R * 0.7)) / (2 * h2); s -= 4.5 * Math.sqrt(ox * oy); if (Math.sign(hx) === side) s -= 0.25;
        for (const [cx, cy] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) { const X = (x + cx * w2) * T * aspect * z, Y = (y + cy * h2) * T * z, P = v.p.map((c, i) => c + f[i] * z + q[i] * X + u[i] * Y); if (!free(v.p, P)) s -= 0.8; if (P[1] < ground(P[0], P[2]) + 0.15) s -= 0.7; }
      }
      if (s > top) { top = s; best = { x, y, z, h, w2, h2, worth: s }; }
    }
    if (top > -0.4) break;
  }
  return best;
}
