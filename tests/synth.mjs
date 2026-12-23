// Small made-up songs with known beats and drops, so the listening can be checked against the truth.
export const SR = 22050;
export function song(parts, bpm, { beatsPerBar = 4 } = {}) {
  const spb = 60 / bpm, bars = parts.reduce((a, p) => a + p.bars, 0), n = Math.floor(bars * beatsPerBar * spb * SR), L = new Float32Array(n), R = new Float32Array(n); let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1, marks = []; let bar = 0;
  const put = (t, len, fn, pan = 0) => { const s = Math.floor(t * SR), e = Math.min(n, s + Math.floor(len * SR)); for (let i = Math.max(0, s); i < e; i++) { const v = fn((i - s) / SR); L[i] += v * (1 - pan); R[i] += v * (1 + pan); } };
  const roots = [55, 43.65, 65.41, 49];
  for (const p of parts) {
    marks.push({ ...p, t: bar * beatsPerBar * spb });
    for (let b = 0; b < p.bars; b++, bar++) {
      const t0 = bar * beatsPerBar * spb, f = roots[bar % 4], x = b / p.bars;
      for (let k = 0; k < beatsPerBar; k++) {
        const t = t0 + k * spb;
        if (p.kick) put(t, .3, u => Math.sin(2 * Math.PI * (45 * u + 7 * (1 - Math.exp(-u * 30)))) * Math.exp(-u * 9) * .8 * p.kick);
        if (p.snare && k % 2 === 1) put(t, .2, u => rnd() * Math.exp(-u * 18) * .35 * p.snare);
        if (p.hat) for (let h = 0; h < 2; h++) put(t + h * spb / 2, .05, u => rnd() * Math.exp(-u * 70) * .16 * p.hat, .2);
        if (p.bass) put(t + spb / 2, spb / 2, u => Math.tanh(3 * Math.sin(2 * Math.PI * f * u)) * .28 * p.bass);
      }
      if (p.pad) for (const m of [4, 5, 6, 8]) put(t0, beatsPerBar * spb, u => Math.sin(2 * Math.PI * f * m * u + m) * .05 * p.pad * Math.min(1, u * 4), m % 2 ? .4 : -.4);
      if (p.rise) put(t0, beatsPerBar * spb, () => rnd() * .16 * p.rise * (x + .1));
      if (p.sing) for (let k = 0; k < beatsPerBar; k++) { const g = f * 8 * [1, 1.125, 1.25, 1.5][(k * 3 + b) % 4]; put(t0 + k * spb, spb * .9, u => { let v = 0; for (let h = 1; h < 7; h++) v += Math.sin(2 * Math.PI * g * h * u * (1 + .004 * Math.sin(u * 34))) / h; return v * .1 * p.sing * Math.min(1, u * 20) * Math.min(1, (spb * .9 - u) * 14); }); }
    }
  }
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i])); for (let i = 0; i < n; i++) { L[i] /= m * 1.05; R[i] /= m * 1.05; } return { L, R, marks, bpm, spb, dur: n / SR };
}
export const EDM = () => song([{ bars: 8, pad: 1, hat: .5 }, { bars: 8, pad: 1, sing: 1 }, { bars: 8, pad: 1, rise: 1, snare: .6 }, { bars: 16, kick: 1, snare: 1, hat: 1, bass: 1, pad: .6, drop: 1 }, { bars: 8, pad: 1, sing: 1 }, { bars: 4, pad: .8, rise: 1 }, { bars: 16, kick: 1, snare: 1, hat: 1, bass: 1, pad: .6, sing: .7, drop: 1 }, { bars: 4, pad: .6 }], 128);
export const BALLAD = () => song([{ bars: 8, pad: 1 }, { bars: 12, pad: 1, sing: 1 }, { bars: 12, pad: 1, sing: 1, kick: .35, bass: .4 }, { bars: 8, pad: 1 }], 72);
export const WALTZ = () => song([{ bars: 16, kick: .8, hat: .6, pad: 1 }, { bars: 16, kick: .8, hat: .6, pad: 1, sing: 1 }], 100, { beatsPerBar: 3 });
export const RAP = () => song([{ bars: 4, pad: .7 }, { bars: 16, kick: 1, snare: 1, hat: 1, bass: .9, sing: .6 }, { bars: 8, kick: 1, snare: 1, hat: 1, bass: 1, pad: 1 }, { bars: 16, kick: 1, snare: 1, hat: 1, bass: .9, sing: .6 }], 92);
