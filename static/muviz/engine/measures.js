// Physical numbers about a song that mastering cannot easily flatten: timing, note lengths, drum share,
// pitch behaviour, ratios between bands at the same moment. Raw units; comparing songs happens later.
// Pure functions, no DOM: runs in a browser, in a worker and in Node.
//
// One STFT pass collects per-frame features; summarise() then reads them for the whole song or for one part.
// Weak under mastering: `range` and `contrast` are loudness differences, which limiting removes by design;
// `pulse`, `echo`, `attack` and `bass` also shift noticeably on full mixes. `sung` and `glide` cannot tell a
// voice from a lead instrument that bends its pitch the same way.

const BANDS = 96, GROUP = 3, PEAKS = 32, MEDIAN = 17;
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const dB = x => 10 * Math.log10(x + 1e-20);
const finite = x => Number.isFinite(x) ? x : 0;

function quantile(values, p) {
  if (!values.length) return 0;
  const s = Float64Array.from(values).sort();
  const i = p * (s.length - 1), a = Math.floor(i), b = Math.ceil(i);
  return s[a] + (s[b] - s[a]) * (i - a);
}

function weightedMedian(values, weights) {
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  let total = 0, acc = 0;
  for (const w of weights) total += w;
  for (const i of order) { acc += weights[i]; if (acc >= total / 2) return values[i]; }
  return 0;
}

function makeFFT(n) {
  const bits = Math.log2(n), rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const h = len >> 1, step = n / len;
      for (let s = 0; s < n; s += len) {
        for (let k = 0, w = 0; k < h; k++, w += step) {
          const a = s + k, b = a + h, x = re[b] * cos[w] - im[b] * sin[w], y = re[b] * sin[w] + im[b] * cos[w];
          re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
        }
      }
    }
  };
}

/** Mel-spaced band edges in FFT bins, every band at least one bin wide. */
function bandEdges(hz, top) {
  const mel = f => 2595 * Math.log10(1 + f / 700), inv = m => 700 * (10 ** (m / 2595) - 1);
  const lo = mel(30), hi = mel(top), edges = new Int32Array(BANDS + 1);
  for (let b = 0; b <= BANDS; b++) edges[b] = Math.max(Math.round(inv(lo + (hi - lo) * b / BANDS) / hz), b ? edges[b - 1] + 1 : 1);
  return edges;
}

/** Local maxima that stand well above their surroundings: the tones sounding in one frame. */
function findPeaks(pow, sidePow, hz, floor, out, base) {
  const lo = Math.max(3, Math.floor(60 / hz)), hi = Math.min(pow.length - 14, Math.ceil(5000 / hz));
  let count = 0;
  for (let k = lo; k < hi && count < PEAKS; k++) {
    const v = pow[k];
    if (v <= floor || v < pow[k - 1] || v <= pow[k + 1] || v < pow[k - 2] || v < pow[k + 2]) continue;
    // The typical (geometric mean) surroundings, so that a loud neighbouring note does not hide this one.
    let around = 0, n = 0;
    for (let j = Math.max(1, k - 12); j <= k + 12; j++) if (Math.abs(j - k) > 2) { around += Math.log(pow[j] + 1e-20); n++; }
    if (v < 10 * Math.exp(around / n)) continue;
    const a = Math.log(pow[k - 1] + 1e-20), b = Math.log(v), c = Math.log(pow[k + 1] + 1e-20);
    const shift = clamp(0.5 * (a - c) / (a - 2 * b + c - 1e-12), -0.5, 0.5);
    out.freq[base + count] = (k + shift) * hz;
    out.amp[base + count] = Math.sqrt(v);
    out.centre[base + count] = clamp(1 - sidePow[k] / v, 0, 1);
    count++;
  }
  out.count[base / PEAKS] = count;
}

/** One pass over the signal: everything later measures need, per frame. */
function spectra(left, right, sr) {
  const size = 2 ** Math.round(Math.log2(sr * 0.093)), hop = size / 4, half = size / 2, hz = sr / size;
  const n = Math.max(1, Math.ceil(left.length / hop)), fft = makeFFT(size), edges = bandEdges(hz, Math.min(10000, sr * 0.47));
  const re = new Float64Array(size), im = new Float64Array(size), win = new Float64Array(size);
  for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size);
  const pow = new Float64Array(half), sidePow = new Float64Array(half), F = () => new Float32Array(n);
  const f = {
    n, rate: sr / hop, bands: new Float32Array(n * BANDS), edges, hz,
    mid: F(), side: F(), low: F(), body: F(), centroid: F(), flat: F(), voiceBand: F(),
    peaks: { freq: new Float32Array(n * PEAKS), amp: new Float32Array(n * PEAKS), centre: new Float32Array(n * PEAKS),
      count: new Uint8Array(n) }
  };
  const bin = x => clamp(Math.round(x / hz), 1, half - 1);
  const b40 = bin(40), b160 = bin(160), b300 = bin(300), b4000 = bin(4000), b150 = bin(150);
  // Peaks are judged against the loudest sample, so the same song at any level finds the same ones.
  let top = 0;
  for (let i = 0; i < left.length; i++) top = Math.max(top, Math.abs(left[i]), Math.abs(right[i] || 0));
  const floor = (top * size * 0.25) ** 2 * 1e-6;

  for (let i = 0; i < n; i++) {
    const start = i * hop - half;
    // Mid in the real part, side in the imaginary part: two spectra from one transform.
    for (let j = 0; j < size; j++) {
      const l = left[start + j] || 0, r = right[start + j] || 0;
      re[j] = (l + r) * 0.5 * win[j]; im[j] = (l - r) * 0.5 * win[j];
    }
    fft(re, im);
    let mid = 0, side = 0, num = 0, den = 0;
    for (let k = 1; k < half; k++) {
      const q = size - k, a = (re[k] + re[q]) / 2, b = (im[k] - im[q]) / 2, x = (im[k] + im[q]) / 2, y = (re[q] - re[k]) / 2;
      const m = a * a + b * b, s = x * x + y * y;
      pow[k] = m; sidePow[k] = s; mid += m; side += s;
      num += (m + s) * k * hz; den += m + s;
    }
    f.mid[i] = mid; f.side[i] = side; f.centroid[i] = den > 0 ? num / den : 0;
    for (let k = b40; k < b160; k++) f.low[i] += pow[k] + sidePow[k];
    for (let k = b160; k < b4000; k++) f.body[i] += pow[k] + sidePow[k];
    for (let k = b150; k < b4000; k++) f.voiceBand[i] += Math.max(0, pow[k] - sidePow[k]);
    let logs = 0, sum = 0;
    for (let k = b300; k < b4000; k++) sum += pow[k];
    // A floor well under the average keeps the faint products of clipping from counting as noise.
    const tiny = sum / (b4000 - b300) * 0.008 + 1e-20;
    for (let k = b300; k < b4000; k++) logs += Math.log(pow[k] + tiny);
    f.flat[i] = dB(Math.exp(logs / (b4000 - b300))) - dB(sum / (b4000 - b300) + tiny);
    for (let b = 0; b < BANDS; b++) {
      let v = 0;
      for (let k = edges[b]; k < edges[b + 1] && k < half; k++) v += pow[k] + sidePow[k];
      f.bands[i * BANDS + b] = Math.sqrt(v);
    }
    findPeaks(pow, sidePow, hz, floor, f.peaks, i * PEAKS);
  }
  return f;
}

/** Running median along one line of a matrix (offset, stride), edges held. */
function medianLine(src, dst, offset, stride, length, window) {
  const r = MEDIAN >> 1;
  for (let i = 0; i < length; i++) {
    for (let j = 0; j < MEDIAN; j++) {
      const v = src[offset + clamp(i + j - r, 0, length - 1) * stride];
      let k = j - 1;
      while (k >= 0 && window[k] > v) { window[k + 1] = window[k]; k--; }
      window[k + 1] = v;
    }
    dst[offset + i * stride] = window[r];
  }
}

/** Drum-like energy per frame: what survives a median across pitch rather than across time. */
function separate(f) {
  const { bands, n } = f, window = new Float32Array(MEDIAN);
  const along = new Float32Array(n * BANDS), across = new Float32Array(n * BANDS);
  for (let b = 0; b < BANDS; b++) medianLine(bands, along, b, BANDS, n, window);
  for (let i = 0; i < n; i++) medianLine(bands, across, i * BANDS, 1, BANDS, window);
  const perc = new Float32Array(n), all = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = i * BANDS; j < (i + 1) * BANDS; j++) {
      const h = along[j] ** 2, p = across[j] ** 2, e = bands[j] ** 2;
      perc[i] += e * p / (p + h + 1e-20); all[i] += e;
    }
  }
  return { perc, all };
}

/**
 * Spectral flux on log bands, three added together so noise flickers less, and ignoring small pitch wobble
 * (each is compared with its neighbours' maximum two frames back). Silent below about -26 dB of `ref`.
 */
function flux(f, from, to, ref) {
  const { bands, n } = f, first = Math.floor(from / GROUP), count = Math.ceil(to / GROUP) - first;
  const logs = new Float32Array(n * count), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let g = 0; g < count; g++) {
      let e = 0;
      for (let b = (first + g) * GROUP; b < (first + g + 1) * GROUP; b++) e += bands[i * BANDS + b] ** 2;
      logs[i * count + g] = Math.log1p(20 * Math.sqrt(e) / ref);
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let g = 0; g < count; g++) {
      let before = 0;
      if (i >= 2) {
        const at = (i - 2) * count;
        before = Math.max(logs[at + g], logs[at + Math.max(0, g - 1)], logs[at + Math.min(count - 1, g + 1)]);
      }
      s += Math.max(0, logs[i * count + g] - before);
    }
    out[i] = s / count;
  }
  return out;
}

function localMean(x, radius) {
  const out = new Float32Array(x.length);
  let s = 0;
  for (let i = -radius, j = 0; j < x.length; i++, j++) {
    if (i + 2 * radius < x.length) s += x[i + 2 * radius] || 0;
    if (i - 1 >= 0) s -= x[i - 1];
    out[j] = s / (Math.min(x.length, j + radius + 1) - Math.max(0, j - radius));
  }
  return out;
}

/** Frames where the flux stands out from its surroundings. */
function pickOnsets(curve) {
  const mean = localMean(curve, 12), top = quantile(curve, 0.98), list = [];
  let last = -9;
  for (let i = 0; i < curve.length; i++) {
    const v = curve[i];
    // The fixed floor is above what beating tones and steady noise flicker by.
    if (v < 0.09 || v < mean[i] * 1.3 + 0.1 * top) continue;
    let peak = true;
    for (let j = Math.max(0, i - 2); j <= Math.min(curve.length - 1, i + 2); j++) if (curve[j] > v) peak = false;
    if (peak && i - last >= 3) { list.push(i); last = i; }
  }
  return list;
}

/** Short-time loudness in three bands, every 3 ms: the spectrum is too blurred in time for attacks and timing. */
function envelopes(left, right, sr) {
  const block = Math.max(1, Math.round(sr * 0.003)), n = Math.ceil(left.length / block);
  const raw = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  const a1 = 1 - Math.exp(-2 * Math.PI * 150 / sr), a2 = 1 - Math.exp(-2 * Math.PI * 2500 / sr);
  let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
  for (let i = 0; i < left.length; i++) {
    const x = (left[i] + (right[i] || 0)) * 0.5, b = (i / block) | 0;
    l1 += (x - l1) * a1; l2 += (l1 - l2) * a1; h1 += (x - h1) * a2; h2 += (h1 - h2) * a2;
    raw[0][b] += l2 * l2; raw[1][b] += (h2 - l2) ** 2; raw[2][b] += (x - h2) ** 2;
  }
  // The low band needs a longer window or single cycles look like attacks.
  const bands = raw.map((e, k) => {
    const width = k === 0 ? 10 : 4, out = new Float32Array(n);
    let s = 0;
    for (let i = 0; i < n; i++) { s += e[i]; if (i >= width) s -= e[i - width]; out[i] = Math.max(0, s) / (width * block); }
    return out;
  });
  const full = new Float32Array(n);
  for (let i = 0; i < n; i++) full[i] = bands[0][i] + bands[1][i] + bands[2][i];
  return { step: block / sr, n, bands, full };
}

/** For each onset: its exact time and how steeply it rises (dB per second). */
function sharpen(env, frames, rate) {
  const times = new Float64Array(frames.length), slopes = new Float32Array(frames.length), lag = 3;
  frames.forEach((frame, o) => {
    const at = Math.round(frame / rate / env.step), from = Math.max(lag, at - 14), to = Math.min(env.n - 1, at + 22);
    let steepest = 0, when = at, loudest = 0;
    for (let i = from; i <= to; i++) loudest = Math.max(loudest, env.full[i]);
    for (const band of env.bands) {
      let peak = 0;
      for (let i = from; i <= to; i++) peak = Math.max(peak, band[i]);
      if (peak <= loudest * 0.03) continue;
      const floor = peak * 0.003;
      for (let i = from; i <= to; i++) {
        const rise = dB(Math.max(band[i], floor)) - dB(Math.max(band[i - lag], floor));
        if (rise > steepest) { steepest = rise; when = i - lag / 2; }
      }
    }
    times[o] = when * env.step;
    slopes[o] = steepest / (lag * env.step);
  });
  return { times, slopes };
}

/** Seconds to fall 20 dB after each onset; -1 where the next sound arrives before that can be judged. */
function decays(env, times) {
  const smooth = localMean(env.full, 8), out = new Float32Array(times.length).fill(-1);
  times.forEach((t, o) => {
    const from = Math.round(t / env.step), end = Math.min(env.n, Math.round((times[o + 1] ?? t + 4) / env.step) - 6, from + 1300);
    let peak = 0, at = from;
    for (let i = from; i < Math.min(end, from + 35); i++) if (smooth[i] > peak) { peak = smooth[i]; at = i; }
    if (peak <= 0) return;
    // Start 10 dB down: a limiter squashes the top of every hit, the tail below it keeps its slope.
    let start = -1, lowest = Infinity, lowAt = at;
    for (let i = at; i < end; i++) {
      const v = smooth[i] / peak;
      if (start < 0 && v < 0.1) start = i;
      if (start >= 0 && v < lowest) { lowest = v; lowAt = i; }
      if (start >= 0 && v < smooth[start] / peak * 0.025) break;
    }
    if (start < 0) return;
    const fell = dB(smooth[start] / peak) - dB(lowest), took = (lowAt - start) * env.step;
    if (fell >= 6 && took > 0) out[o] = Math.min(4, took * 20 / fell);
  });
  return out;
}

/** Tracks of spectral peaks staying on the same pitch: how long tones are held. */
function toneTracks(f) {
  const { peaks, n, hz, rate } = f, bins = Math.ceil(5200 / hz) + 3, tracks = [];
  let live = [];
  const owner = new Int32Array(bins);
  for (let i = 0; i <= n; i++) {
    owner.fill(0);
    live.forEach((t, k) => { owner[t.bin] = k + 1; });
    const next = [], used = new Set();
    for (let p = 0; i < n && p < peaks.count[i]; p++) {
      const bin = Math.round(peaks.freq[i * PEAKS + p] / hz);
      const k = owner[bin] || owner[bin - 1] || owner[bin + 1];
      const amp = peaks.amp[i * PEAKS + p];
      if (k && !used.has(k)) { used.add(k); const t = live[k - 1]; t.bin = bin; t.last = i; t.sum += amp; t.count++; next.push(t); }
      else next.push({ bin, first: i, last: i, sum: amp, count: 1 });
    }
    // One missing frame is forgiven.
    live.forEach((t, k) => {
      if (used.has(k + 1)) return;
      if (i - t.last <= 1 && i < n) next.push(t);
      else if (t.last - t.first >= 2) tracks.push({ t: t.first / rate, len: (t.last - t.first + 1) / rate, amp: t.sum / t.count });
    });
    live = next;
  }
  return tracks;
}

/** The strongest pitch in the voice range per frame: harmonics vote for their fundamentals. */
function leadPitch(f) {
  const { peaks, n } = f, pitch = new Float32Array(n), clarity = new Float32Array(n);
  const LOW = 110, STEPS = 24, size = Math.ceil(Math.log2(1000 / LOW) * STEPS) + 1;
  const votes = new Float64Array(size + 2);
  for (let i = 0; i < n; i++) {
    votes.fill(0);
    const base = i * PEAKS, count = peaks.count[i];
    for (let p = 0; p < count; p++) {
      const freq = peaks.freq[base + p], w = peaks.amp[base + p] * peaks.centre[base + p];
      if (freq < 150 || freq > 4000) continue;
      for (let h = 1; h <= 8; h++) {
        const f0 = freq / h;
        if (f0 < LOW) break;
        if (f0 < 1000) votes[Math.round(Math.log2(f0 / LOW) * STEPS) + 1] += w * 0.84 ** (h - 1);
      }
    }
    let best = 0, at = 0;
    for (let j = 1; j <= size; j++) {
      const v = votes[j] + 0.7 * (votes[j - 1] + votes[j + 1]);
      if (v > best) { best = v; at = j; }
    }
    if (!best) continue;
    const guess = LOW * 2 ** ((at - 1) / STEPS);
    let explained = 0, sum = 0, weight = 0, found = 0;
    for (let p = 0; p < count; p++) {
      const freq = peaks.freq[base + p], amp = peaks.amp[base + p] * peaks.centre[base + p], h = Math.round(freq / guess);
      if (h < 1 || h > 12 || Math.abs(freq / h - guess) > guess * 0.03) continue;
      // A Hann-windowed line holds about 1.5 times its peak bin's power.
      explained += amp * amp * 1.5; sum += amp * freq / h; weight += amp; found++;
    }
    if (found < 2 || !weight) continue;
    pitch[i] = 12 * Math.log2(sum / weight / LOW);
    clarity[i] = clamp(explained / (f.voiceBand[i] + 1e-20), 0, 1);
  }
  return { pitch, clarity };
}

/** Marks frames inside runs where a clear pitch holds or slides, never jumping. */
function smoothRuns(pitch, clarity, need, length) {
  const n = pitch.length, out = new Uint8Array(n);
  let start = 0;
  const step = i => { const d = Math.abs(pitch[i] - pitch[i - 1]); return Math.min(d, Math.abs(d - 12)); };
  for (let i = 0; i <= n; i++) {
    if (i < n && clarity[i] >= need && i > start && step(i) < 0.7) continue;
    if (i - start >= length) out.fill(1, start, i);
    start = i < n && clarity[i] >= need ? i : i + 1;
  }
  return out;
}

/** A lead voice or instrument, not a static chord: the smooth pitch also moves a little. */
function movingLead(pitch, runs) {
  const n = pitch.length, out = new Uint8Array(n), reach = 32;
  for (let i = 0; i < n; i++) {
    if (!runs[i]) continue;
    let s = 0, ss = 0, c = 0;
    for (let j = Math.max(0, i - reach); j <= Math.min(n - 1, i + reach); j++) {
      if (!runs[j]) continue;
      let p = pitch[j] - pitch[i];
      p -= 12 * Math.round(p / 12);
      s += p; ss += p * p; c++;
    }
    out[i] = ss / c - (s / c) ** 2 > 0.02 ? 1 : 0;
  }
  return out;
}

/** Pitch-class energy per frame from the peaks, corrected for songs not tuned to 440 Hz. */
function chromagram(f) {
  const { peaks, n } = f, chroma = new Float32Array(n * 12);
  let x = 0, y = 0;
  const semis = k => 12 * Math.log2(peaks.freq[k] / 440) + 69;
  for (let i = 0; i < n; i++) for (let p = 0; p < peaks.count[i]; p++) {
    const k = i * PEAKS + p, a = 2 * Math.PI * semis(k);
    x += peaks.amp[k] * Math.cos(a); y += peaks.amp[k] * Math.sin(a);
  }
  const tune = Math.atan2(y, x) / (2 * Math.PI);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let p = 0; p < peaks.count[i]; p++) {
      const k = i * PEAKS + p;
      if (peaks.freq[k] > 2000) continue;
      chroma[i * 12 + ((Math.round(semis(k) - tune) % 12) + 12) % 12] += peaks.amp[k];
      sum += peaks.amp[k];
    }
    // Every sounding moment votes about equally, however loud it was mastered.
    const w = sum > 0 ? Math.sqrt(Math.sqrt(f.mid[i])) / sum : 0;
    for (let c = 0; c < 12; c++) chroma[i * 12 + c] *= w;
  }
  return chroma;
}

function correlate(a, b, shift) {
  let ma = 0, mb = 0, ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < 12; i++) { ma += a[i] / 12; mb += b[i] / 12; }
  for (let i = 0; i < 12; i++) {
    const x = a[(i + shift) % 12] - ma, y = b[i] - mb;
    ab += x * y; aa += x * x; bb += y * y;
  }
  return aa > 1e-12 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

function keyOf(chroma, from, to) {
  const total = new Float64Array(12);
  for (let i = from; i < to; i++) for (let c = 0; c < 12; c++) total[c] += chroma[i * 12 + c];
  let major = -1, minor = -1, sum = 0;
  for (let k = 0; k < 12; k++) {
    const a = correlate(total, MAJOR, k), b = correlate(total, MINOR, k);
    major = Math.max(major, a); minor = Math.max(minor, b); sum += a + b;
  }
  const mean = total.reduce((a, v) => a + v / 12, 0);
  if (!(mean > 0)) return { tonal: 0, major: 0 };
  // Correlation ignores scale: all twelve notes nearly equal would still "fit" some key, so discount flat profiles.
  const spread = Math.sqrt(total.reduce((a, v) => a + (v - mean) ** 2 / 12, 0)) / mean;
  const sure = clamp(spread / 0.6, 0, 1);
  return { tonal: (Math.max(major, minor) - sum / 24) * sure, major: clamp((major - minor) * 4, -1, 1) * sure };
}

/** Which of the 24 triads each beat carries; a new chord has to clearly beat the old one. */
function chordChanges(chroma, beats, rate) {
  const n = chroma.length / 12, changes = [], c = new Float64Array(12);
  let current = -1;
  for (let b = 0; b + 1 < beats.length; b++) {
    c.fill(0);
    for (let i = Math.round(beats[b] * rate); i < Math.min(n, Math.round(beats[b + 1] * rate)); i++) {
      for (let k = 0; k < 12; k++) c[k] += chroma[i * 12 + k];
    }
    const norm = Math.hypot(...c);
    if (norm <= 0) continue;
    const score = t => { const root = t % 12; return (c[root] + c[(root + (t < 12 ? 4 : 3)) % 12] + c[(root + 7) % 12]) / norm; };
    let best = 0;
    for (let t = 1; t < 24; t++) if (score(t) > score(best)) best = t;
    if (current < 0) current = best;
    else if (best !== current && score(best) > score(current) + 0.12) { current = best; changes.push(beats[b]); }
  }
  return changes;
}

/** Half-wave rectified, slightly widened onset curve for autocorrelation. */
function rhythmCurve(curve) {
  const mean = localMean(curve, 12);
  let a = curve.map((v, i) => Math.max(0, v - mean[i]));
  for (let pass = 0; pass < 2; pass++) a = a.map((v, i) => 0.25 * (a[i - 1] || 0) + 0.5 * v + 0.25 * (a[i + 1] || 0));
  return a;
}

/** Normalised autocorrelation at a fractional lag over [from, to). */
function selfLike(x, from, to, lag) {
  const whole = Math.floor(lag), t = lag - whole, n = to - from - whole - 1;
  if (n < 8) return 0;
  let mean = 0;
  for (let i = from; i < to; i++) mean += x[i] / (to - from);
  let ab = 0, aa = 0, bb = 0;
  for (let i = from; i < from + n; i++) {
    const a = x[i] - mean, b = x[i + whole] * (1 - t) + x[i + whole + 1] * t - mean;
    ab += a * b; aa += a * a; bb += b * b;
  }
  return aa > 1e-12 && bb > 1e-12 ? ab / Math.sqrt(aa * bb) : 0;
}

function pulseStrength(curve, from, to, rate, period) {
  if (!(period > 0)) return 0;
  const width = Math.round(8 * rate), step = width >> 1;
  let sum = 0, weight = 0;
  for (let a = from; a === from || a + width <= to; a += step) {
    const b = Math.min(to, a + width);
    let best = 0, w = 0;
    for (let s = 0.96; s <= 1.041; s += 0.01) best = Math.max(best, selfLike(curve, a, b, period * s * rate));
    for (let i = a; i < b; i++) w += curve[i];
    sum += best * w; weight += w;
  }
  return weight ? clamp(sum / weight, 0, 1) : 0;
}

/** map.bpm is often half or double: keep the octave the onsets and drums repeat at, nearest a walking-to-running pace. */
function feltTempo(curve, low, rate, bpm) {
  if (!(bpm > 0)) return 0;
  let best = bpm, top = 0;
  for (const k of [0.5, 1, 2]) {
    const t = bpm * k;
    if (t < 45 || t > 210) continue;
    let evidence = 0;
    for (const x of [curve, low]) {
      let r = 0;
      for (let s = 0.98; s <= 1.021; s += 0.01) r = Math.max(r, selfLike(x, 0, x.length, 60 / t * s * rate));
      evidence += r;
    }
    const score = evidence * Math.exp(-0.5 * (Math.log2(t / 100) / 0.6) ** 2);
    if (score > top) { top = score; best = t; }
  }
  return best;
}

/**
 * How tightly onsets sit on a 16th grid. The detected beats may wobble, so each stretch of 8 beats gets a straight
 * line fitted through them and its own grid phase. (n R^2 - 1) / (n - 1) is zero on average for random onsets.
 */
function gridWindows(times, beats) {
  const out = [];
  for (let b = 0; b + 2 < beats.length; b += 8) {
    const m = Math.min(9, beats.length - b);
    let sy = 0, sxy = 0, sxx = 0;
    for (let i = 0; i < m; i++) sy += beats[b + i] / m;
    for (let i = 0; i < m; i++) { const x = i - (m - 1) / 2; sxy += x * (beats[b + i] - sy); sxx += x * x; }
    const sixteenth = sxy / sxx / 4;
    if (!(sixteenth > 0)) continue;
    let c = 0, s = 0, n = 0;
    for (const t of times) {
      if (t < beats[b] || t >= beats[b + m - 1]) continue;
      const a = 2 * Math.PI * (t - sy) / sixteenth;
      c += Math.cos(a); s += Math.sin(a); n++;
    }
    if (n >= 6) out.push({ t: (beats[b] + beats[b + m - 1]) / 2, n, r2: (c * c + s * s - n) / (n * (n - 1)) });
  }
  return out;
}

/** Loudness of each second in dB, with silence at both ends removed. */
function loudSeconds(power, rate, from, to) {
  const out = [], step = Math.round(rate);
  for (let a = from; a < to; a += step) {
    const b = Math.min(to, a + step);
    if (b - a < step / 2 && out.length) break;
    let s = 0;
    for (let i = a; i < b; i++) s += power[i] / (b - a);
    out.push(dB(s));
  }
  const top = Math.max(...out), quiet = v => v < top - 50 || v < -120;
  while (out.length && quiet(out[0])) out.shift();
  while (out.length && quiet(out[out.length - 1])) out.pop();
  return out.map(v => Math.max(v, top - 60));
}

function meanDB(power, from, to) {
  let s = 0;
  for (let i = from; i < to; i++) s += power[i] / (to - from);
  return dB(s);
}

/** Onsets per second in the voice band while a lead is sounding (within a quarter second). */
function voiceRate(d, from, to, t0, t1) {
  const reach = Math.round(0.25 * d.f.rate), near = new Uint8Array(to - from);
  for (let i = from; i < to; i++) {
    if (d.voiced[i]) near.fill(1, Math.max(0, i - from - reach), Math.min(to - from, i - from + reach + 1));
  }
  let seconds = 0, count = 0;
  for (const v of near) seconds += v / d.f.rate;
  for (const i of d.voiceOnsets) if (i >= from && i < to && near[i - from]) count++;
  return seconds > Math.max(1, 0.03 * (t1 - t0)) ? count / seconds : 0;
}

/** All measures for one stretch of the song. */
function summarise(d, t0, t1) {
  const { f } = d, from = clamp(Math.floor(t0 * f.rate), 0, f.n - 1), to = clamp(Math.ceil(t1 * f.rate), from + 1, f.n);
  const seconds = Math.max(0.1, t1 - t0), inside = t => t >= t0 && t < t1;
  let perc = 0, all = 0, mid = 0, side = 0, low = 0, body = 0, active = 0, audible = 0, smooth = 0, sung = 0;
  const bright = [], brightWeight = [], flat = [];
  for (let i = from; i < to; i++) {
    perc += d.split.perc[i]; all += d.split.all[i];
    mid += f.mid[i]; side += f.side[i]; low += f.low[i]; body += f.body[i];
    if (d.power[i] <= d.silent) continue;
    audible++;
    bright.push(f.centroid[i]); brightWeight.push(d.power[i] ** 0.3); flat.push(f.flat[i]);
    if (f.voiceBand[i] > d.voiceFloor) { active++; smooth += d.glides[i]; }
    sung += d.lead[i];
  }
  const slopes = [], echoes = [], held = [], heldWeight = [];
  let onsets = 0, grid = 0, gridN = 0;
  d.onsets.times.forEach((t, k) => {
    if (!inside(t)) return;
    onsets++;
    slopes.push(d.onsets.slopes[k]);
    if (d.echoes[k] >= 0) echoes.push(d.echoes[k]);
  });
  for (const t of d.tracks) if (inside(t.t + t.len / 2)) { held.push(t.len); heldWeight.push(t.len * t.amp); }
  for (const w of d.grid) if (inside(w.t)) { grid += w.r2 * w.n; gridN += w.n; }
  const key = keyOf(d.chroma, from, to), loud = loudSeconds(d.power, f.rate, from, to);
  const beats = d.beats.filter(inside), gaps = beats.slice(1).map((t, i) => t - beats[i]);
  const period = gaps.length ? quantile(gaps, 0.5) : d.period;
  const bars = Math.max(1, beats.length / d.metre);
  const sounding = audible > 0;
  return {
    onsets: onsets / seconds,
    percussive: sounding && all > 0 ? perc / all : 0,
    pulse: pulseStrength(d.rhythm, from, to, f.rate, period),
    strict: gridN ? Math.sqrt(clamp(grid / gridN, 0, 1)) : 0,
    tempo: d.tempo * (period > 0 && d.period > 0 ? clamp(d.period / period, 0.8, 1.25) : 1),
    held: weightedMedian(held, heldWeight),
    attack: quantile(slopes, 0.5),
    bright: weightedMedian(bright, brightWeight),
    bass: sounding ? clamp(dB(low) - dB(body), -40, 40) : 0,
    rough: flat.length ? quantile(flat, 0.5) : 0,
    width: sounding ? clamp(dB(side) - dB(mid), -40, 20) : -40,
    echo: quantile(echoes, 0.5),
    range: loud.length ? quantile(loud, 0.9) - quantile(loud, 0.1) : 0,
    contrast: 0,
    sung: audible ? sung / audible : 0,
    glide: active ? smooth / active : 0,
    syllables: voiceRate(d, from, to, t0, t1),
    tonal: sounding ? key.tonal : 0,
    major: sounding ? key.major : 0,
    changes: d.changes.filter(inside).length / bars
  };
}

/** Beat period in seconds, from the beats if there are enough. */
function beatPeriod(beats, bpm) {
  if (beats.length > 2) return quantile(beats.slice(1).map((t, i) => t - beats[i]), 0.5);
  return bpm > 0 ? 60 / bpm : 0;
}

function prepare(left, right, sr, map) {
  const f = spectra(left, right, sr), power = f.mid.map((v, i) => v + f.side[i]);
  const loudest = quantile(power, 0.95), silent = loudest * 1e-5 + 1e-9;
  const ref = quantile(f.bands.filter((_, i) => i % 7 === 0), 0.99) + 1e-9;
  const curve = flux(f, 0, BANDS, ref), env = envelopes(left, right, sr);
  // Nothing audible means nothing to find, whatever the relative thresholds say.
  const audible = loudest > 1e-6;
  const found = audible ? pickOnsets(curve).filter(i => power[Math.min(f.n - 1, i + 2)] > silent) : [];
  const onsets = sharpen(env, found, f.rate);
  const bandAt = freq => { let b = 0; while (b < BANDS - 1 && f.edges[b] * f.hz < freq) b++; return b; };
  const voiceOnsets = audible ? pickOnsets(flux(f, bandAt(300), bandAt(3000), ref)) : [];
  const { pitch, clarity } = leadPitch(f), chroma = chromagram(f);
  const voiceFloor = quantile(f.voiceBand, 0.95) * 0.02 + 1e-9;
  const beats = Array.from(map?.beats || []), period = beatPeriod(beats, map?.bpm);
  const rhythm = rhythmCurve(curve), lowRhythm = rhythmCurve(flux(f, 0, bandAt(180), ref));
  const bpm = period > 0 ? 60 / period : 0;
  return {
    f, power, silent, onsets, voiceOnsets, chroma, beats, period, rhythm,
    split: separate(f),
    echoes: decays(env, onsets.times),
    tracks: audible ? toneTracks(f) : [],
    lead: movingLead(pitch, smoothRuns(pitch, clarity, 0.4, 6)),
    glides: smoothRuns(pitch, clarity, 0.25, 8),
    // Any pitched sound in the voice range, jumping or not: speech counts here though it is no melody.
    voiced: clarity.map((v, i) => v >= 0.2 && f.voiceBand[i] > voiceFloor ? 1 : 0),
    voiceFloor,
    grid: gridWindows(onsets.times, beats),
    tempo: audible ? feltTempo(rhythm, lowRhythm, f.rate, bpm) : bpm,
    changes: audible ? chordChanges(chroma, beats, f.rate) : [],
    metre: map?.metre || 4
  };
}

/**
 * measure(left, right, sampleRate, map) -> { v, song, parts }. `map` is what analyse() returns.
 * For a part, `contrast` is how many dB it stands above the song's quietest part.
 */
export function measure(left, right, sampleRate, map) {
  const duration = left.length / sampleRate;
  const d = prepare(left, right || left, sampleRate, map);
  const sections = map?.sections?.length ? map.sections : [{ start: 0, end: duration }];
  const levels = sections.map(s => {
    const from = clamp(Math.floor(s.start * d.f.rate), 0, d.f.n - 1), to = clamp(Math.ceil(s.end * d.f.rate), from + 1, d.f.n);
    return meanDB(d.power, from, to);
  });
  const top = Math.max(...levels);
  const counted = levels.filter((v, i) => sections[i].end - sections[i].start >= 4 && v > top - 60 && v > -120);
  const quietest = counted.length ? Math.min(...counted) : top;
  const clean = o => { for (const k of Object.keys(o)) o[k] = finite(o[k]); return o; };
  const song = summarise(d, 0, duration);
  song.contrast = counted.length ? Math.max(...counted) - quietest : 0;
  const parts = sections.map((s, i) => {
    const m = summarise(d, s.start, s.end);
    m.contrast = counted.length && levels[i] > -120 ? Math.max(0, levels[i] - quietest) : 0;
    return { start: s.start, end: s.end, ...clean(m) };
  });
  return { v: 1, song: clean(song), parts };
}
