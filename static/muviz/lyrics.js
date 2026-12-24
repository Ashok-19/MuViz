// Timed lyrics: reading them, and making sure they fit the recording that is really playing.
/** Tamil text from the web often has the sign for aa with a dot where the letter r with a dot belongs. The two look alike and never stand
    together in a real word, so it can be put right everywhere. */
const tidy = t => t.replace(/\u0BBE\u0BCD/g, '\u0BB0\u0BCD');
export function parseLrc(t) { const o = []; for (const l of tidy(t).split('\n')) { const w = l.replace(/\[[^\]]*\]|<[^>]*>/g, '').trim(); for (const m of l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) o.push({ t: +m[1] * 60 + +m[2], w }); } return o.sort((a, b) => a.t - b.t); }

/** The length of the recording the words were written for, where they say it. */
export const lengthOf = t => { const m = t.match(/^\[length:\s*(\d+):(\d+(?:\.\d+)?)\]/m); return m ? +m[1] * 60 + +m[2] : 0; };

/** How far the words are off, in seconds. The same song exists in many recordings, with a longer start or a spoken intro; so the
    starts of the lines are held against the moments where a voice really comes in. 0 unless another place fits clearly better; lost when the
    recording is a quite different one and no place fits. */
export function drift(lines, map, length = 0) {
  // Where the recording is as long as the words expect, their own times are better than any guess.
  const gap = length ? Math.abs(map.duration - length) : 0, most = Math.min(48, gap + 2.5); if (gap < 1.6) return { by: 0, lost: false }; const lost = gap > 12;
  const v = map.curves.voice, R = map.rate, L = lines.filter(l => l.w), n = v?.length || 0; if (L.length < 8 || n < R * 40) return { by: 0, lost };
  const rise = new Float32Array(n), sum = new Float32Array(n + 1), w = Math.max(1, Math.round(.14 * R)); for (let i = 0; i < n; i++) { sum[i + 1] = sum[i] + v[i]; rise[i] = Math.max(0, (v[Math.min(n - 1, i + w)] + v[Math.min(n - 1, i + 2 * w)]) / 2 - (v[Math.max(0, i - w)] + v[Math.max(0, i - 2 * w)]) / 2); }
  const mean = (a, b) => { const i = Math.max(0, Math.min(n, Math.round(a * R))), j = Math.max(i + 1, Math.min(n, Math.round(b * R))); return (sum[Math.min(n, j)] - sum[Math.min(n - 1, i)]) / (j - i); }, near = t => { let m = 0; for (let d = -.1; d <= .1; d += .05) { const i = Math.round((t + d) * R); if (i >= 0 && i < n) m = Math.max(m, rise[i] * (1 - Math.abs(d) * 3)); } return m; };
  // Long silences between lines say as much as the lines do.
  const all = lines.map((l, i) => ({ ...l, z: lines[i + 1]?.t ?? l.t + 4 })), sung = all.filter(l => l.w), rests = all.map(l => l.w ? [Math.min(l.z, l.t + 6), l.z] : [l.t, l.z]).filter(([a, b]) => b - a > 3); if (L[0].t > 4) rests.push([0, L[0].t]); if (map.duration - L.at(-1).t > 12) rests.push([L.at(-1).t + 7, map.duration]);
  const score = o => { let a = 0, b = 0, out = 0; for (const l of sung) { const t = l.t + o; if (t < 0 || t > map.duration - .5) { out++; continue; } a += near(t); b += mean(t, Math.min(l.z, l.t + 2.2) + o); } let q = 0, k = 0; for (const [x, y] of rests) { q += mean(x + o + .3, y + o - .3) * Math.min(8, y - x); k += Math.min(8, y - x); } const m = Math.max(1, sung.length); return a / m * 1.6 + (b / m - (k ? q / k : 0) * Math.min(1, k / 12)) * .8 - out / m; };
  const S = []; for (let o = -most; o <= most + 1e-6; o += .05) S.push([o, score(o)]); const mid = S.reduce((a, x) => a + x[1], 0) / S.length, dev = Math.sqrt(S.reduce((a, x) => a + (x[1] - mid) ** 2, 0) / S.length) || 1, best = S.reduce((a, x) => x[1] - Math.abs(x[0]) * dev * .03 > a[1] - Math.abs(a[0]) * dev * .03 ? x : a), here = S.filter(x => Math.abs(x[0]) <= .3).reduce((a, x) => x[1] > a[1] ? x : a), sure = (best[1] - here[1]) / dev, peak = (best[1] - mid) / dev;
  const by = Math.abs(best[0]) > .3 && sure > 1.5 && peak > 3.2 ? +best[0].toFixed(2) : 0; return { by, lost: lost && !by && peak - sure < 1, sure, peak, best: best[0] };
}
export const shift = (lines, by) => by ? lines.map(l => ({ ...l, t: Math.max(0, l.t + by) })) : lines;
