// The journey. A song is not one place seen from many sides: where the music becomes something else, the world does too. This plans which
// places a song passes through, when, at what hour and why. Every part of the song is asked for itself what it sounds like and what is
// sung in it, and the whole row is chosen together: each place has to suit its own part, differ from the one before as much as the music
// does, and not come twice without a reason.
import { clamp, mix } from '../voyage/maths.js';
import { GROUNDS, HOURS, GOES } from './story.js';
import { lawsOf } from './laws.js';

/** How a place looks to somebody who only glances at it: how open, bright, alive, hard and wet. Two that are close here look alike. */
const FEEL = { deep: [0.25, 0.15, 0.55, 0.6, 1], water: [1, 0.5, 0.1, 0, 1], sand: [0.85, 0.85, 0, 0.45, 0], ice: [0.8, 0.9, 0, 0.9, 0.6], stone: [0.1, 0.35, 0.05, 1, 0.1], city: [0.15, 0.3, 0.3, 0.95, 0.4], forest: [0, 0.25, 1, 0.15, 0.4], field: [0.95, 0.75, 0.9, 0, 0.1], cloud: [1, 1, 0, 0, 0.3] };
/** The same for the hours: how light, how warm. */
const SKY = { 'before dawn': [0.25, 0.30], 'at first light': [0.65, 0.80], 'under a white noon sun': [1, 0.55], 'in the last light of day': [0.5, 1], 'in the middle of the night': [0.05, 0.10], 'under a storm sky': [0.35, 0.15] };
const DAY = ['before dawn', 'at first light', 'under a white noon sun', 'in the last light of day', 'in the middle of the night'];
const apart = (a, b) => Math.sqrt(a.reduce((n, v, i) => n + (v - b[i]) ** 2, 0) / a.length);
/** How different two places look, 0 to about 1. */
export const unlike = (a, b) => 0.6 * apart(FEEL[a.ground], FEEL[b.ground]) + 0.4 * apart(SKY[a.hour], SKY[b.hour]);

/** What the parts of a song are like on average. One part is always less varied than the whole song, so parts are held against parts. */
function usual(profile) { const out = {}; let all = 0; for (const p of profile.parts || []) { const w = p.end - p.start; all += w; for (const [k, v] of Object.entries(p.traits || {})) out[k] = (out[k] || 0) + v * w; } for (const k of Object.keys(out)) out[k] /= all || 1; return out; }
/** The character of some parts of the song together. What sets them apart from the other parts counts double: that is what one hears. */
function character(parts, profile, from, to, mean) {
  const traits = {}, images = {}; let all = 0; const heard = parts.map((i) => [profile.parts?.[i], 1]).filter(([p]) => p).map(([p]) => [p, Math.max(0.5, Math.min(to, p.end) - Math.max(from, p.start))]); for (const [, w] of heard) all += w;
  for (const [name, song] of Object.entries(profile.traits)) { const here = all ? heard.reduce((n, [p, w]) => n + (p.traits?.[name] ?? song) * w, 0) / all : song; traits[name] = clamp(song + 1.8 * (here - (mean[name] ?? here))); }
  const names = new Set([...Object.keys(profile.images || {}), ...heard.flatMap(([p]) => Object.keys(p.images || {}))]); for (const n of names) images[n] = 0.35 * (profile.images?.[n] || 0) + (all ? heard.reduce((s, [p, w]) => s + (p.images?.[n] || 0) * w, 0) / all : 0);
  return { traits, images, words: profile.words };
}

/** How much the music changes from each part to the next, 0 to 1, measured by the greatest change in this very song. */
export function turns(arc, profile) {
  const raw = arc.map((b, i) => { if (!i) return 0; const a = arc[i - 1], p = profile.parts?.[a.part]?.traits, q = profile.parts?.[b.part]?.traits; let d = 0, n = 0; if (p && q) for (const k of Object.keys(q)) { d += Math.abs(q[k] - p[k]); n++; } return (n ? d / n : 0) * 2 + Math.abs(b.force - a.force) + (b.role === 'peak' ? 0.8 : b.role === 'blow' ? 0.5 : 0) + (b.role === a.role ? 0 : 0.12); }), most = Math.max(1e-6, ...raw); return raw.map((v) => v / most);
}

/** Where the world changes: on the strongest turns of the music, never so often that one can't arrive, never so seldom that one has seen it all. */
function chaptersOf(arc, turn, bars, restless) {
  // Eight places at most: more would be a slide show.
  const end = arc[arc.length - 1].end, wish = Math.max(end / 8, mix(38, 24, restless)), least = Math.min(14, end / 3), marks = arc.map((b, i) => ({ t: b.start, worth: turn[i], must: b.role === 'peak' })).slice(1), chosen = [];
  const fits = (t) => t > least && t < end - Math.min(10, least) && chosen.length < 7 && chosen.every((c) => Math.abs(c - t) >= least);
  // One after the other: a strong turn counts, and so does a stretch that has gone on for too long.
  while (chosen.length < 7) {
    let top = 0.75, best = null; for (const m of marks) { if (!fits(m.t)) continue; const l = Math.max(0, ...chosen.filter((c) => c < m.t)), n = Math.min(end, ...chosen.filter((c) => c > m.t)), s = m.must ? 9 : m.worth + 0.8 * clamp((n - l) / wish - 1, 0, 2) * clamp(2.2 * Math.min(m.t - l, n - m.t) / wish); if (s > top) { top = s; best = m.t; } }
    if (best === null) break; chosen.push(best);
  }
  // A long part gets a turn of its own, on a bar in its middle.
  for (let again = true; again;) { again = false; const all = [0, ...chosen, end].sort((a, b) => a - b); for (let i = 1; i < all.length; i++) if (all[i] - all[i - 1] > wish * 1.75 && bars.length > 4) { const mid = (all[i] + all[i - 1]) / 2, t = bars.reduce((b, x) => (Math.abs(x - mid) < Math.abs(b - mid) ? x : b), bars[0]); if (fits(t)) { chosen.push(t); again = true; break; } } }
  const at = [0, ...chosen].sort((a, b) => a - b); return at.map((from, i) => { const to = at[i + 1] ?? end; return { from, to, parts: arc.filter((b) => b.start < to - 0.5 && b.end > from + 0.5).map((b) => b.part) }; });
}

/**
 * arc: the steps of the story. cast: from the director; the journey begins in its place and at its hour. calls: how strongly the whole song
 * calls for each ground, with what the listener's other songs have used already taken off. where: only these grounds.
 * Returns [{ from, to, parts, ground, hour, laws, full, change, why }].
 */
export function journeyOf({ arc, profile, cast, call, calls, bars, r, where = null, keep = 70 }) {
  const turn = turns(arc, profile), rows = chaptersOf(arc, turn, Array.from(bars), profile.traits.restless ?? 0.5), can = (where?.length ? where : GOES[cast.hero] ?? Object.keys(GROUNDS)).filter((g) => GROUNDS[g]);
  if (can.length < 2) rows.splice(0, rows.length, { from: 0, to: rows[rows.length - 1].to, parts: arc.map((b) => b.part) });
  const level = (table) => { const v = Object.values(table), m = v.reduce((a, b) => a + b, 0) / v.length, s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1; return Object.fromEntries(Object.entries(table).map(([k, x]) => [k, (x - m) / s])); };
  const mean = usual(profile);
  for (const c of rows) {
    c.self = character(c.parts, profile, c.from, c.to, mean); c.steps = c.parts.map((p) => arc.find((b) => b.part === p)); c.peak = c.steps.some((b) => b.role === 'peak' && b.start >= c.from - 0.5); c.change = Math.max(0, ...c.steps.filter((b) => Math.abs(b.start - c.from) < 0.6).map((b) => turn[arc.indexOf(b)]), c.from ? 0.35 : 0);
    c.force = c.steps.reduce((n, b) => n + b.force * (Math.min(c.to, b.end) - Math.max(c.from, b.start)), 0) / Math.max(1, c.to - c.from); c.label = profile.parts?.[c.steps[0].part]?.label;
    c.g = level(Object.fromEntries(can.map((g) => [g, call(GROUNDS[g], c.self) + 0.35 * (calls.grounds[g] ?? 0)]))); c.h = level(Object.fromEntries(Object.keys(HOURS).map((h) => [h, call(HOURS[h], c.self) + 0.2 * (calls.hours[h] ?? 0)])));
  }
  let best = [{ row: [], worth: 0 }];
  rows.forEach((c, i) => {
    const next = []; for (const b of best) for (const ground of can) for (const hour of Object.keys(HOURS)) {
      if (!i && (ground !== cast.ground || hour !== cast.hour) && can.includes(cast.ground)) continue; const here = { ground, hour }, was = b.row[i - 1]; let s = c.g[ground] + 0.8 * c.h[hour] + 0.35 * r();
      if (was) { const far = unlike(was, here); if (ground === was.ground) s -= 5; s += 3.4 * Math.min(0.5, far) * (0.4 + 0.8 * c.change); if (far < 0.2) s -= 1.6; if (hour === was.hour) s -= 1; if (c.peak) s += 1.2 * Math.abs(SKY[hour][0] - SKY[was.hour][0]);
        // The day runs forwards. A storm may come at any time.
        const step = (DAY.indexOf(hour) - DAY.indexOf(was.hour) + 5) % 5; if (DAY.includes(hour) && DAY.includes(was.hour)) s += [0, 0.9, 0.4, -0.5, -0.9][step]; }
      // A place may come again when its music does, or at the very end; then at another hour, so that one sees what time has done to it.
      b.row.forEach((o, k) => { if (k === i - 1) return; const known = rows[k].label === c.label && c.label !== undefined; if (o.ground === ground) s += (known ? 0.7 : -2.4) + (i === rows.length - 1 && !k ? 0.9 : 0) - (o.hour === hour ? 1.2 : 0) - (b.row.filter((q) => q.ground === ground).length > 1 ? 2.5 : 0); else if (o.hour === hour) s -= 0.45; });
      next.push({ row: [...b.row, here], worth: b.worth + s });
    }
    best = next.sort((a, b) => b.worth - a.worth).slice(0, keep);
  });
  return rows.map((c, i) => {
    const { ground, hour } = best[0].row[i], loud = Object.entries(c.self.traits).map(([k, v]) => [k, v - (profile.traits[k] ?? 0.5)]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0], sung = Object.entries(c.self.images).sort((a, b) => b[1] - a[1])[0];
    return { from: c.from, to: c.to, parts: c.parts, ground, hour, laws: lawsOf(c.self, ground), full: mix(0.72, 1.15, c.force) * (1 + 0.18 * best[0].row.slice(0, i).filter((q) => q.ground === ground).length), change: c.change, quick: c.steps.some((b) => Math.abs(b.start - c.from) < 0.6 && (b.role === 'peak' || b.role === 'blow')), why: [loud && Math.abs(loud[1]) > 0.04 ? `${loud[1] > 0 ? 'more' : 'less'} ${loud[0]}` : null, sung && sung[1] > 0.25 ? `they sing of ${sung[0]}` : null].filter(Boolean).join(', ') || 'the music goes on' };
  });
}
