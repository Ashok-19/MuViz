// A made-up song, for when there is none to read: the welcome screen, and streams that can only be heard as they play.
export function dream({ dur = 900, bpm = 96, calm = false } = {}) {
  const rate = 10, n = dur * rate + 2, flat = v => new Float32Array(n).fill(v), beats = [], bars = [], sections = [], step = 60 / bpm; for (let t = 0, i = 0; t < dur; t += step, i++) { beats.push(t); if (i % 4 === 0) bars.push(t); }
  const E = calm ? [.3, .5, .34, .55] : [.5, .9, .6, 1, .35, .95], L = 40; for (let t = 0, i = 0; t < dur; t += L, i++) sections.push({ start: t, end: Math.min(dur, t + L), energy: E[i % E.length], drums: .6, low: .5, voice: .4, drop: false, build: 0, label: i % E.length, kind: 'verse', jump: 0 });
  return { duration: dur, rate, frames: n, bpm, metre: 4, beats, bars, sections, drops: [], kickTimes: beats, snareTimes: beats.filter((_, i) => i % 2), key: { tonic: 0, major: false, lean: .5 }, mood: { drums: .5 }, curves: { kick: flat(0), level: flat(.5), voice: flat(.4) } };
}
