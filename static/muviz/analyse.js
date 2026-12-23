// Listens to the whole song once and writes down what happens in it:
// loudness, drums, voice, melody, harmony, beats, bars, sections, build-ups and drops.
// Pure functions, no DOM: runs in a worker, and in Node for the tests.

export const BANDS = 48;
const FFT = 2048, RATE = 60;

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const mix = (a, b, t) => a + (b - a) * t;

function makeFFT(n) {
  const bits = Math.log2(n), rev = new Uint32Array(n), cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const h = len >> 1, step = n / len;
      for (let s = 0; s < n; s += len) for (let k = 0, w = 0; k < h; k++, w += step) {
        const a = s + k, b = a + h, c = cos[w], d = sin[w];
        const x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  };
}

function percentile(arr, p) {
  const step = Math.max(1, Math.floor(arr.length / 6000)), s = [];
  for (let i = 0; i < arr.length; i += step) s.push(arr[i]);
  s.sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))] || 0;
}

/** Scale so that the song's own quiet parts sit near 0 and its loud parts near 1. */
function normalise(arr, lo = 0.05, hi = 0.96, power = 1) {
  const a = percentile(arr, lo), b = Math.max(percentile(arr, hi), a + 1e-6);
  for (let i = 0; i < arr.length; i++) arr[i] = Math.pow(clamp((arr[i] - a) / (b - a), 0, 1.25), power);
  return arr;
}

/** One-sided smoothing with separate rise and fall times (seconds). */
function follow(src, rise, fall, rate = RATE) {
  const out = new Float32Array(src.length), up = 1 - Math.exp(-1 / (rise * rate)), dn = 1 - Math.exp(-1 / (fall * rate));
  let v = src[0] || 0;
  for (let i = 0; i < src.length; i++) { v += (src[i] - v) * (src[i] > v ? up : dn); out[i] = v; }
  return out;
}

/** Centred moving average, so slow curves neither lag nor lead the music. */
function smooth(src, seconds, rate = RATE) {
  const r = Math.max(1, Math.round(seconds * rate / 2)), n = src.length, out = new Float32Array(n);
  let s = 0, c = 0;
  for (let i = 0; i < Math.min(r, n); i++) { s += src[i]; c++; }
  for (let i = 0; i < n; i++) {
    if (i + r < n) { s += src[i + r]; c++; }
    if (i - r - 1 >= 0) { s -= src[i - r - 1]; c--; }
    out[i] = s / c;
  }
  return out;
}

/** Turn a band's rises into clean hits: peaks above the local average, with their strength. */
function hits(flux, gap, k = 1.6, floor = 0.06) {
  const mean = smooth(flux, 1.2), top = percentile(flux, 0.985) || 1, list = [], g = Math.round(gap * RATE);
  let last = -g;
  for (let i = 2; i < flux.length - 2; i++) {
    const v = flux[i];
    if (v < flux[i - 1] || v < flux[i + 1] || v < flux[i - 2] || v < flux[i + 2]) continue;
    if (v < mean[i] * k + top * floor) continue;
    const s = clamp((v - mean[i]) / top, 0.15, 1);
    if (i - last < g) { if (list.length && s > list[list.length - 1].s) { list[list.length - 1] = { i, s }; last = i; } continue; }
    list.push({ i, s }); last = i;
  }
  return list;
}

/** Hits become a curve with a fast attack and a musical decay. */
function pulse(list, n, decay) {
  const out = new Float32Array(n);
  for (const { i, s } of list) for (let j = Math.max(0, i - 1); j < Math.min(n, i + decay * 7 * RATE); j++) {
    const v = j < i ? s * 0.5 : s * Math.exp(-(j - i) / (decay * RATE));
    if (v > out[j]) out[j] = v;
  }
  return out;
}

function trackBeats(onset) {
  const n = onset.length, avg = smooth(onset, 1), o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = Math.max(0, onset[i] - avg[i]);
  const e = Math.sqrt(o.reduce((s, v) => s + v * v, 0) / n) || 1;
  for (let i = 0; i < n; i++) o[i] /= e;
  // Tempo: the lag at which the drums best repeat, with a gentle preference for walking pace.
  const lo = Math.floor(RATE * 60 / 200), hi = Math.ceil(RATE * 60 / 50), ac = new Float32Array(hi * 4 + 3);
  for (let l = lo; l < ac.length && l < n / 2; l++) { let s = 0; for (let i = l; i < n; i += 1) s += o[i] * o[i - l]; ac[l] = s / (n - l); }
  let best = 0, lag = RATE / 2;
  for (let l = lo; l <= hi; l++) {
    const bpm = 60 * RATE / l, w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 112) / 0.75, 2));
    const s = w * (ac[l] + 0.5 * Math.max(ac[2 * l], ac[2 * l - 1] || 0, ac[2 * l + 1] || 0) + 0.25 * Math.max(ac[4 * l] || 0, ac[4 * l - 1] || 0, ac[4 * l + 1] || 0));
    if (s > best) { best = s; lag = l; }
  }
  // Refine to a fraction of a frame using the fourth multiple.
  let m4 = 4 * lag, v4 = -1;
  for (let l = 4 * lag - 3; l <= 4 * lag + 3; l++) if ((ac[l] || 0) > v4) { v4 = ac[l]; m4 = l; }
  const period = Math.abs(m4 / 4 - lag) < 0.8 ? m4 / 4 : lag;
  // Dynamic programming (Ellis 2007): beats sit on onsets and keep even spacing.
  const score = new Float32Array(n), back = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let b = 0, bj = -1;
    const from = Math.max(0, Math.round(i - 2 * period)), to = Math.round(i - period / 2);
    for (let j = from; j <= to; j++) { const d = Math.log((i - j) / period), s = score[j] - 90 * d * d; if (s > b) { b = s; bj = j; } }
    const local = o[i] + 0.5 * ((o[i - 1] || 0) + (o[i + 1] || 0));
    score[i] = local + b; back[i] = bj;
  }
  let end = n - 1, bs = -1;
  for (let i = Math.max(0, n - Math.round(period * 1.5)); i < n; i++) if (score[i] > bs) { bs = score[i]; end = i; }
  const beats = [];
  for (let i = end; i >= 0; i = back[i]) beats.push(i);
  beats.reverse();
  while (beats.length && beats[0] > period * 1.2) beats.unshift(Math.round(beats[0] - period));
  while (beats.length && beats[beats.length - 1] < n - period * 1.2) beats.push(Math.round(beats[beats.length - 1] + period));
  if (beats.length < 8) { beats.length = 0; for (let i = 0; i < n; i += RATE / 2) beats.push(Math.round(i)); }
  // How sure the pulse is: energy on the beats against energy between them.
  let on = 0, off = 0;
  for (let b = 0; b + 1 < beats.length; b++) {
    const i = beats[b], h = Math.round((beats[b] + beats[b + 1]) / 2);
    on += Math.max(o[i - 1] || 0, o[i], o[i + 1] || 0); off += (o[h] || 0) + (o[Math.round((i + h) / 2)] || 0);
  }
  return { beats, bpm: 60 * RATE / period, steady: clamp((on - off * 0.5) / (on + 1e-6)) };
}

function meanOver(arr, a, b) { let s = 0; a = Math.max(0, a | 0); b = Math.min(arr.length, Math.max(a + 1, b | 0)); for (let i = a; i < b; i++) s += arr[i]; return s / Math.max(1, b - a); }

const cosine = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) + 1e-9); };

// Krumhansl key profiles, to tell bright (major) songs from dark (minor) ones.
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function findKey(ch) {
  const corr = (p, k) => { let mp = 0, mc = 0, n = 0, x = 0, y = 0; for (let i = 0; i < 12; i++) { mp += p[i] / 12; mc += ch[i] / 12; } for (let i = 0; i < 12; i++) { const a = p[i] - mp, b = ch[(i + k) % 12] - mc; n += a * b; x += a * a; y += b * b; } return n / Math.sqrt(x * y + 1e-9); };
  let M = [-2, 0], m = [-2, 0];
  for (let k = 0; k < 12; k++) { const a = corr(MAJ, k), b = corr(MIN, k); if (a > M[0]) M = [a, k]; if (b > m[0]) m = [b, k]; }
  return { tonic: M[0] > m[0] ? M[1] : m[1], major: M[0] > m[0], lean: clamp(0.5 + (M[0] - m[0]) * 2.5) };
}

export function analyse(left, right, sr, progress = () => {}) {
  const hop = sr / RATE, n = Math.max(1, Math.floor(left.length / hop)), fft = makeFFT(FFT);
  const re = new Float32Array(FFT), im = new Float32Array(FFT), win = new Float32Array(FFT);
  for (let i = 0; i < FFT; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / FFT);
  const half = FFT / 2, hz = sr / FFT, top = Math.min(10500, sr / 2 - 200);
  const edge = []; for (let b = 0; b <= BANDS; b++) edge.push(38 * Math.pow(top / 38, b / BANDS) / hz);
  const spec = new Float32Array(n * BANDS), F = () => new Float32Array(n);
  const level = F(), bass = F(), bright = F(), voiceRaw = F(), pitch = F(), clear = F(), fluxAll = F();
  const chroma = new Float32Array(n * 12), prev = new Float32Array(BANDS), mag = new Float32Array(half), side = new Float32Array(half);
  const pitchClass = new Int8Array(half).fill(-1);
  for (let k = 0; k < half; k++) { const f = k * hz; if (f > 110 && f < 2000) pitchClass[k] = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12 + 9) % 12; }
  // Melody candidates every half semitone, 165 Hz to 1050 Hz.
  const cand = []; for (let f = 165; f < 1050; f *= Math.pow(2, 1 / 24)) cand.push(f / hz);
  let track = -1, flatS = 0, flatN = 0, clearS = 0, crest = 0;

  for (let i = 0; i < n; i++) {
    const c = Math.round(i * hop) - half;
    // Mid goes in the real part and side in the imaginary part: two spectra from one transform.
    for (let j = 0; j < FFT; j++) { const l = left[c + j] || 0, r = right[c + j] || 0; re[j] = (l + r) * 0.5 * win[j]; im[j] = (l - r) * 0.5 * win[j]; }
    fft(re, im);
    let sum = 0, cen = 0;
    for (let k = 1; k < half; k++) {
      const q = FFT - k, a = (re[k] + re[q]) / 2, b = (im[k] - im[q]) / 2, x = (im[k] + im[q]) / 2, y = (re[q] - re[k]) / 2;
      mag[k] = Math.sqrt(a * a + b * b); side[k] = Math.sqrt(x * x + y * y);
      const e = mag[k] + side[k]; sum += e; cen += e * k;
    }
    bright[i] = sum > 1e-3 ? cen / sum / half : 0;
    // How noisy the sound is: a pure tone has a few tall lines, distortion and cymbals fill everything in.
    if (i % 4 === 0 && sum > half * .02) { let g = 0, a = 0; for (let k = 20; k < 560; k += 2) { const m = mag[k] + 1e-6; g += Math.log(m); a += m; } flatS += Math.exp(g / 270) / (a / 270); flatN++; }
    let fl = 0, loud = 0;
    for (let b = 0; b < BANDS; b++) {
      const a = edge[b], z = edge[b + 1]; let v = 0;
      if (z - a < 1.2) { const m = (a + z) / 2, k = Math.floor(m), t = m - k; v = mix(mag[k] + side[k], mag[k + 1] + side[k + 1], t); }
      else { const s = Math.max(1, Math.floor(a)), t = Math.min(half - 1, Math.ceil(z)); for (let k = s; k < t; k++) v = Math.max(v, mag[k] + side[k]); }
      const tilt = Math.pow((b + 4) / BANDS, 0.9) * 2.6 + 0.25, d = Math.log1p(v * tilt * 0.9);
      spec[i * BANDS + b] = d; loud += d;
      const rise = d - prev[b]; if (rise > 0) fl += rise * (b < 8 ? 1.6 : 1); prev[b] = d;
      if (b < 9) bass[i] += d;
    }
    level[i] = loud / BANDS; fluxAll[i] = fl;
    for (let k = 10; k < half; k++) { const p = pitchClass[k]; if (p >= 0) chroma[i * 12 + p] += mag[k]; }
    // Melody and voice: a clear pitch with overtones, sitting in the centre of the stereo image.
    let bs = 0, bj = 0, tot = 1e-6;
    for (let j = 0; j < cand.length; j++) {
      const f = cand[j]; let s = 0;
      for (let h = 1; h <= 6; h++) { const p = f * h, k = Math.floor(p); if (k + 1 >= half) break; s += Math.log1p(8 * Math.max(0, mix(mag[k] - side[k] * 0.7, mag[k + 1] - side[k + 1] * 0.7, p - k))) / Math.sqrt(h); }
      if (track >= 0) s *= 1 - 0.25 * Math.min(1, Math.abs(j - track) / 14);
      tot += s; if (s > bs) { bs = s; bj = j; }
    }
    const peaky = clamp(bs / (tot / cand.length) - 1.25, 0, 2);
    track = track < 0 || peaky > 0.25 ? bj : track; pitch[i] = track / cand.length; clear[i] = peaky; clearS += peaky; voiceRaw[i] = peaky * bs;
    if (i % 600 === 0) progress(i / n * 0.8);
  }

  let power = 0; for (let i = 0; i < left.length; i += 7) { const m = (left[i] + right[i]) * .5; power += m * m; crest = Math.max(crest, Math.abs(m)); } power = Math.sqrt(power / (left.length / 7));

  // Loudness in the ear's terms, keeping the song's own dynamics.
  const loud = normalise(level.slice(), 0.02, 0.97, 1.15);
  for (let b = 0; b < BANDS; b++) { /* each band relative to its own loudest moments, so highs are as alive as lows */
    let s = []; for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 1500))) s.push(spec[i * BANDS + b]);
    s.sort((x, y) => x - y); const hi = Math.max(s[Math.floor(s.length * 0.97)], 0.12), lo = s[Math.floor(s.length * 0.1)] * 0.6;
    for (let i = 0; i < n; i++) spec[i * BANDS + b] = Math.pow(clamp((spec[i * BANDS + b] - lo) / (hi - lo), 0, 1.2), 1.6);
  }

  // Drums from the waveform itself: filters are far sharper in time than a spectrum.
  const band = (f0, f1) => {
    const out = F(), a0 = 1 - Math.exp(-2 * Math.PI * f0 / sr), a1 = 1 - Math.exp(-2 * Math.PI * f1 / sr);
    let l1 = 0, l2 = 0, h1 = 0, h2 = 0, acc = 0, i = 0, cut = hop / 2;
    for (let s = 0; s < left.length && i < n; s++) { const x = (left[s] + right[s]) * 0.5; h1 += (x - h1) * a1; h2 += (h1 - h2) * a1; l1 += (h2 - l1) * a0; l2 += (l1 - l2) * a0; const y = h2 - l2; acc += y * y; if (s >= cut) { out[i++] = Math.sqrt(acc / hop); acc = 0; cut += hop; } }
    return out;
  };
  const rise = src => { const o = F(); const p = Math.max(percentile(src, 0.95), 1e-5); for (let i = 2; i < n; i++) o[i] = Math.max(0, Math.log1p(12 * src[i] / p) - Math.log1p(12 * Math.max(src[i - 1], src[i - 2]) / p)) * Math.min(1, src[i] / p + 0.05); return o; };
  const lowBand = band(30, 130), snareBand = band(1400, 4200), hatBand = band(6500, 10500);
  progress(0.86);
  const kicks = hits(rise(lowBand), 0.17, 1.8, 0.12), snares = hits(rise(snareBand), 0.17, 2.2, 0.2), hats = hits(rise(hatBand), 0.07, 1.5, 0.08);
  // A hit is as big as the sound it makes: ghost notes stay small.
  const weigh = (list, src) => { const p = Math.max(percentile(src, 0.985), 1e-6); for (const h of list) h.s = clamp(Math.max(src[h.i], src[h.i + 1] || 0, src[h.i + 2] || 0) / p, 0.1, 1) * (0.45 + 0.55 * h.s); return list; };
  weigh(kicks, lowBand); weigh(snares, snareBand); weigh(hats, hatBand);
  const kick = pulse(kicks, n, 0.16), snare = pulse(snares, n, 0.13), hat = pulse(hats, n, 0.06);

  const onset = F(); { const a = normalise(rise(lowBand), 0, 0.99), b = normalise(fluxAll.slice(), 0.2, 0.99), c = normalise(rise(snareBand), 0, 0.99); for (let i = 0; i < n; i++) onset[i] = a[i] * 1.1 + b[i] + c[i] * 0.6; }
  const { beats, bpm, steady } = trackBeats(onset);
  progress(0.92);

  const voice = follow(normalise(smooth(voiceRaw, 0.09), 0.3, 0.95, 1.2), 0.05, 0.25);
  const low = follow(normalise(lowBand.slice(), 0.03, 0.96, 0.9), 0.02, 0.2);
  const air = follow(normalise(smooth(bright, 0.1), 0.05, 0.95), 0.05, 0.3);
  const melody = follow(smooth(pitch, 0.08), 0.06, 0.06);

  // Bars: the grouping of beats where low drums and chord changes fall together.
  const bc = beats.map((b, i) => { const v = new Float32Array(12), e = beats[i + 1] || n; for (let k = b; k < e; k++) for (let p = 0; p < 12; p++) v[p] += chroma[k * 12 + p]; const m = Math.max(...v, 1e-6); return v.map(x => x / m); });
  const accent = beats.map((b, i) => { const lb = Math.max(lowBand[b - 1] || 0, lowBand[b], lowBand[b + 1] || 0, lowBand[b + 2] || 0) / Math.max(percentile(lowBand, 0.95), 1e-6); return clamp(lb, 0, 1.5) + (i ? (1 - cosine(bc[i], bc[i - 1])) * 3 : 0); });
  let metre = 4, phase = 0, bestScore = -1;
  for (const m of [4, 3]) for (let p = 0; p < m; p++) { let s = 0, c = 0, all = 0; accent.forEach((a, i) => { all += a; if (i % m === p) { s += a; c++; } }); const v = (s / Math.max(1, c)) / (all / accent.length + 1e-6) * (m === 4 ? 1.12 : 1); if (v > bestScore) { bestScore = v; metre = m; phase = p; } }
  const bars = beats.filter((_, i) => i % metre === phase); if (bars[0] > 6) bars.unshift(0);

  // One description per bar: colour of the sound, harmony, loudness.
  const nb = bars.length, barEnd = i => i + 1 < nb ? bars[i + 1] : n;
  const barLoud = bars.map((b, i) => meanOver(loud, b, barEnd(i))), barLow = bars.map((b, i) => meanOver(low, b, barEnd(i)));
  const barDrum = bars.map((b, i) => (meanOver(kick, b, barEnd(i)) + meanOver(snare, b, barEnd(i)) + meanOver(hat, b, barEnd(i)) * 0.6));
  const drumTop = Math.max(percentile(Float32Array.from(barDrum), 0.95), 1e-3); barDrum.forEach((v, i) => barDrum[i] = v / drumTop);
  const barForce = bars.map((_, i) => clamp(barLoud[i] * 0.6 + barLow[i] * 0.25 + Math.min(1, barDrum[i]) * 0.2));
  const feats = bars.map((b, i) => { const v = []; for (let k = 0; k < BANDS; k += 3) { let s = 0; const e = barEnd(i); for (let j = b; j < e; j += 2) s += spec[j * BANDS + k] + spec[j * BANDS + k + 1]; v.push(s / Math.max(1, (e - b) / 2)); } const ch = new Float32Array(12); for (let j = b; j < barEnd(i); j++) for (let p = 0; p < 12; p++) ch[p] += chroma[j * 12 + p]; const m = Math.max(...ch, 1e-6); for (let p = 0; p < 12; p++) v.push(ch[p] / m * 0.7); v.push(barLoud[i] * 2.4, barDrum[i] * 1.6, barLow[i] * 1.4); return v; });
  const dim = feats[0].length;
  for (let d = 0; d < dim; d++) { let m = 0; feats.forEach(f => m += f[d] / nb); feats.forEach(f => f[d] -= m); }

  // Section edges: where the bars before and after stop resembling each other.
  const novelty = new Float32Array(nb);
  for (const [K, w] of [[4, 0.6], [8, 1]]) for (let i = 1; i < nb; i++) {
    let same = 0, cross = 0, cs = 0, cc = 0;
    for (let a = -K; a < K; a++) for (let b = a + 1; b < K; b++) { const x = i + a, y = i + b; if (x < 0 || y >= nb) continue; const g = Math.exp(-(a * a + b * b) / (K * K)), s = cosine(feats[x], feats[y]) * g; if ((a < 0) === (b < 0)) { same += s; cs += g; } else { cross += s; cc += g; } }
    if (cs && cc) novelty[i] += w * Math.max(0, same / cs - cross / cc);
  }
  // Drops: the floor falls in. Loudness, bass and drums jump and stay up.
  const jump = new Float32Array(nb);
  for (let i = 2; i < nb - 1; i++) {
    const after = (barForce[i] + barForce[i + 1] + (barForce[i + 2] ?? barForce[i + 1])) / 3, b1 = barForce[i - 1], b2 = barForce[i - 2];
    const lows = (barLow[i] + barLow[i + 1]) / 2 - Math.min(barLow[i - 1], (barLow[i - 1] + barLow[i - 2]) / 2);
    jump[i] = clamp(after - Math.min(b1, (b1 + b2) / 2), 0, 1) + Math.max(0, lows) * 0.5;
  }
  const nTop = Math.max(percentile(novelty, 0.97), 1e-3), edgeScore = Array.from(novelty, (v, i) => v / nTop + jump[i] * 1.6);
  const cuts = [0], order = edgeScore.map((s, i) => [s, i]).filter(([s, i]) => i > 2 && i < nb - 2 && s > 0.5).sort((a, b) => b[0] - a[0]);
  const barSec = 60 / bpm * metre, minBars = Math.max(2, Math.round(8.5 / barSec));
  for (const [s, i] of order) {
    if (cuts.some(c => Math.abs(c - i) < minBars)) continue;
    const near = cuts.reduce((a, c) => Math.abs(c - i) < Math.abs(a - i) ? c : a, 1e9);
    if (s < 0.75 && near % 1 === 0 && Math.abs(near - i) % 4 !== 0) continue;
    cuts.push(i);
  }
  // A stretch longer than about 34 s always holds a smaller turn worth marking: split at the strongest one.
  for (let again = true; again;) {
    again = false; cuts.sort((a, b) => a - b);
    for (let k = 0; k < cuts.length; k++) {
      const a = cuts[k], b = cuts[k + 1] ?? nb; if ((b - a) * barSec < 34) continue;
      let w = -1, best = -1;
      for (let i = a + minBars; i <= b - minBars; i++) { const v = edgeScore[i] * ((i - a) % 8 === 0 ? 1.5 : (i - a) % 4 === 0 ? 1.25 : (i - a) % 2 === 0 ? 1 : 0.8) + 0.02; if (v > best) { best = v; w = i; } }
      if (w > 0) { cuts.push(w); again = true; break; }
    }
  }
  cuts.sort((a, b) => a - b);
  const sections = cuts.map((c, k) => { const e = cuts[k + 1] ?? nb; const m = new Array(dim).fill(0); for (let i = c; i < e; i++) feats[i].forEach((v, d) => m[d] += v / (e - c)); const avg = a => { let s = 0; for (let i = c; i < e; i++) s += a[i]; return s / (e - c); }; return { bar: c, bars: e - c, start: k ? bars[c] / RATE : 0, end: (cuts[k + 1] !== undefined ? bars[e] : n) / RATE, mean: m, force: avg(barForce), low: avg(barLow), drums: clamp(avg(barDrum)), voice: meanOver(voice, bars[c], barEnd(e - 1)), jump: jump[c] || 0 }; });
  // Sections that sound alike share a name, so a chorus can look like the chorus again.
  let label = 0;
  sections.forEach((s, k) => { let b = 0.8, w = -1; for (let j = 0; j < k; j++) { const c = cosine(s.mean, sections[j].mean) - Math.abs(s.force - sections[j].force) * 0.7; if (c > b) { b = c; w = j; } } s.label = w >= 0 ? sections[w].label : label++; });
  const run = smooth(Float32Array.from(barForce), 3 / RATE * RATE, 1), fMin = percentile(run, 0.08), fMax = Math.max(percentile(run, 0.88), fMin), span = Math.max(fMax - fMin, 0.12);
  sections.forEach((s, k) => {
    // Relative to this song, tempered by how big its dynamics really are.
    s.energy = clamp(mix(0.55, (s.force - fMin) / span, clamp(span / 0.3, 0.35, 1)));
    const p = sections[k - 1]; s.drop = false; s.lift = p ? s.jump * (0.5 + 0.5 * s.energy) * (0.5 + 0.5 * s.drums) + Math.max(0, s.energy - p.energy) * 0.5 : 0;
    s.could = k > 0 && s.jump > 0.28 && s.energy > 0.5 && s.start > 5 && s.energy - p.energy > 0.12;
    delete s.mean;
  });
  // A drop only means something if it is rare: the strongest first, with room between them.
  for (const s of sections.filter(s => s.could).sort((a, b) => b.lift - a.lift)) {
    const all = sections.filter(x => x.drop); if (all.length >= Math.max(2, Math.round(left.length / sr / 36))) break;
    if (s.lift > 0.3 && all.every(x => Math.abs(x.start - s.start) > 22)) s.drop = true;
  }
  sections.forEach(s => delete s.could);
  sections.forEach((s, k) => {
    const prevS = sections[k - 1], next = sections[k + 1];
    s.kind = s.energy > 0.84 ? 'peak' : s.energy > 0.55 ? 'high' : s.energy > 0.3 ? 'flow' : 'calm';
    if (s.drop && s.energy > 0.65) s.kind = 'peak';
    if (k === 0 && s.energy < 0.6) s.kind = 'intro'; if (!next && s.energy < 0.6 && k) s.kind = 'outro';
    s.build = 0;
    if (next && next.drop) { // the run-up: from where the bass left, or the last 8 bars
      let b = s.bar + s.bars - 1; const lim = Math.max(s.bar, b - 7), goal = barForce[next.bar] ?? 1;
      while (b > lim && barForce[b - 1] < goal - 0.08) b--;
      s.build = bars[b] / RATE; if (next.start - s.build < 1.5) s.build = Math.max(s.start, next.start - barSec * 2);
    }
    void prevS;
  });
  const drops = sections.filter(s => s.drop).map(s => ({ t: s.start, s: clamp(s.jump * 1.3, 0.5, 1) }));

  // Tension climbs through a build-up and lets go on the drop.
  const tension = F();
  sections.forEach(s => { if (s.build) for (let i = Math.floor(s.build * RATE); i < s.end * RATE && i < n; i++) { const x = (i / RATE - s.build) / (s.end - s.build); tension[i] = x * x * (0.55 + 0.45 * x); } });

  // Motion clock: how far the camera has travelled. Louder music moves faster; silence nearly stops.
  const slow = smooth(loud, 0.7), flow = F(); { let v = 0; for (let i = 0; i < n; i++) { v += (0.12 + 0.95 * slow[i] * slow[i] + 0.35 * low[i] * slow[i] + kick[i] * 0.45 + tension[i] * 1.3) / RATE; flow[i] = v; } }
  const total = new Float32Array(12); for (let i = 0; i < n; i++) for (let p = 0; p < 12; p++) total[p] += Math.sqrt(chroma[i * 12 + p]);
  progress(1);
  const mean = a => meanOver(a, 0, n), quietest = percentile(slow, 0.1), loudest = percentile(slow, 0.9);
  return {
    v: 2, rate: RATE, frames: n, duration: left.length / sr, bpm, metre, steady, key: findKey(total),
    beats: Float32Array.from(beats, b => b / RATE), bars: Float32Array.from(bars, b => b / RATE), sections, drops,
    mood: { drums: clamp(kicks.length / (left.length / sr) / 2.4), low: mean(low), voice: mean(voice), air: percentile(bright, 0.5) * 4, swing: loudest - quietest },
    // The sound itself, not measured against the song's own range: this is what tells a lullaby from a wall of guitars.
    raw: { rms: 20 * Math.log10(power + 1e-6), crest: 20 * Math.log10((crest + 1e-6) / (power + 1e-6)), flat: flatS / Math.max(1, flatN), clear: clearS / n, hits: (kicks.length + snares.length) / (left.length / sr), hats: hats.length / (left.length / sr) },
    spec: Uint8Array.from(spec, x => clamp(x / 1.2) * 255), kickTimes: Float32Array.from(kicks, k => k.i / RATE), snareTimes: Float32Array.from(snares, k => k.i / RATE),
    curves: { level: loud, slow, low, kick, snare, hat, voice, melody, air, tension, flow }
  };
}
