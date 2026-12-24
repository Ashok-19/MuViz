// The score: joins the music to the world. It reads the whole song beforehand and says, for any moment, what the drums, the voice and the
// loudness do to what is seen. Everything that moves with the music asks here, so that all of it moves together and the great moment keeps
// something for itself.
import { clamp, mix, smooth } from '../voyage/maths.js';

/** How strongly each step of the story answers the music. It holds back first, then gives. */
const MUCH = { alone: 0.5, leave: 0.75, travel: 0.9, return: 0.95, quiet: 0.5, gather: 0.7, blow: 1.1, peak: 1.25, after: 1, last: 0.45 };
export const RINGS = 6;

/** The hits that carry the song: of drums that follow each other quickly only the strongest is kept, and those on the beat weigh more. */
export function accents(times, strength, beats, apart) {
  const on = (t) => { let a = 0, b = beats.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (beats[m] <= t) a = m; else b = m; } return Math.min(Math.abs(t - (beats[a] ?? -9)), Math.abs(t - (beats[b] ?? -9))) < 0.09; };
  const all = Array.from(times, (t) => ({ t, force: strength(t) * (on(t) ? 1 : 0.6) })), kept = []; const most = Math.max(1e-6, ...all.map((h) => h.force));
  for (const h of [...all].sort((a, b) => b.force - a.force)) if (h.force > most * 0.18 && !kept.some((k) => Math.abs(k.t - h.t) < apart)) kept.push({ t: h.t, force: Math.min(1, h.force / most * 1.15) });
  return kept.sort((a, b) => a.t - b.t);
}

export class Score {
  /** map: the song. arc: the steps of the story. way: where the hero is at any time. */
  constructor(map, arc, way) {
    // Loudness counts within the song: modern recordings are loud from end to end, and still have their quiet and their great parts.
    const sorted = Float32Array.from(map.curves.slow).sort(); this.rank = (v) => { let a = 0, b = sorted.length; while (a < b) { const m = (a + b) >> 1; if (sorted[m] < v) a = m + 1; else b = m; } return a / sorted.length; };
    Object.assign(this, { map, arc, way }); const beat = 60 / map.bpm, apart = clamp(beat * 0.42, 0.28, 0.45), top = (name) => (t) => { const c = map.curves[name], i = Math.round(t * map.rate); let v = 0; for (let k = -2; k <= 6; k++) v = Math.max(v, c[clamp(i + k, 0, c.length - 1)] || 0); return v; };
    this.kicks = accents(map.kickTimes, top('kick'), map.beats, apart); this.snares = accents(map.snareTimes, top('snare'), map.beats, apart); this.fade = clamp(beat * 0.34, 0.13, 0.3);
    // The beat itself, where no drum says it: felt more than seen, and only as strong as the song is there.
    const said = [...this.kicks, ...this.snares]; this.pulses = Array.from(map.beats, (t) => ({ t, force: 0.42 * this.rank(map.curves.slow[clamp(Math.round(t * map.rate), 0, map.frames - 1)]) })).filter((b) => !said.some((h) => Math.abs(h.t - b.t) < 0.12));
    const peak = arc.find((a) => a.role === 'peak'); this.peak = peak ? peak.start : Infinity; this.events = [...map.drops.map((d) => ({ t: d.t, force: 0.6 + 0.4 * d.s })), ...(peak ? [{ t: peak.start, force: 1 }] : [])].sort((a, b) => a.t - b.t).filter((e, i, l) => !i || e.t - l[i - 1].t > 2);
  }
  /** The last thing in a list that has begun, as its place in the list; -1 before the first. */
  last(list, t) { let a = -1, b = list.length; while (b - a > 1) { const m = (a + b) >> 1; if (list[m].t <= t) a = m; else b = m; } return a; }
  /** A push at every hit: there within two pictures, gone within a beat. */
  push(list, t, fade) { let v = 0; for (let i = this.last(list, t), n = 0; i >= 0 && n < 4; i--, n++) { const age = t - list[i].t; v = Math.max(v, list[i].force * Math.exp(-age / fade) * (1 - Math.exp(-(age + 0.012) / 0.014))); } return v; }

  /** music: what SongEar hears now. Everything returned is 0 to about 1, already weighed by the step of the story. */
  at(t, music) {
    let i = 0; while (i + 1 < this.arc.length && this.arc[i + 1].start <= t) i++; const much = mix(MUCH[this.arc[Math.max(0, i - 1)].role] ?? 0.9, MUCH[this.arc[i].role] ?? 0.9, smooth(0, 1.2, t - this.arc[i].start));
    const c = this.map.curves.slow, swell = this.rank(c[clamp(Math.round(t * this.map.rate), 0, c.length - 1)]), burst = this.push(this.events, t, 1.1);
    const rings = []; const add = (h, force, speed, wide) => { const age = t - h.t; if (age < 0 || age > 3) return; const from = (h.from ??= this.way.at(h.t)); rings.push({ x: from.x, z: from.z, r: 3 + age * speed, wide: wide + age * speed * 0.16, force: force * Math.exp(-age * 1.15) }); };
    const e = this.last(this.events, t); if (e >= 0) add(this.events[e], 2.4 * this.events[e].force, 62, 12); for (let k = this.last(this.kicks, t), n = 0; k >= 0 && n < RINGS - 1; k--, n++) add(this.kicks[k], this.kicks[k].force * much * 0.9, 34, 5); // slow enough to be followed with the eye
    const s = this.last(this.snares, t);
    return { much, swell, burst, rings, hit: Math.max(this.push(this.kicks, t, this.fade), this.push(this.pulses, t, this.fade)) * much, answer: this.push(this.snares, t, this.fade * 1.2) * much, which: Math.max(0, s), voice: clamp(music.voice), hat: music.hat * much, low: music.low, woken: t < this.peak ? 0 : (t - this.peak) * 90 };
  }
}
