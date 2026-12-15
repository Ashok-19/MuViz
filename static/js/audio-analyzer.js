/* ═══════════════════════════════════════════════
   AUDIO ANALYZER — MuViz
   Turns raw FFT data into musical features that
   drive the visuals: log-spaced spectrum with
   automatic gain, band envelopes, beat detection,
   a stable waveform and a "musical clock".

   Signal hierarchy (after Synesthesia / MilkDrop):
   · levels     bass, mid, treble, energy   (smoothed loudness)
   · hits       kick, beat, hat             (decaying transients)
   · presence   intensity                   (slow section trend, 1 = normal)
   · time       flow, phase                 (energy-driven + tempo clocks)
   · events     isBeat, isDrop              (for discrete changes)
   Everything is delayed by the audio output latency so visuals land
   when the sound is heard, not when it is analysed.
   ═══════════════════════════════════════════════ */

(function () {
    'use strict';

    const BAND_COUNT = 96;
    const WAVE_SIZE = 512;
    const HISTORY_ROWS = 128;
    const MIN_FREQ = 32;
    const MAX_FREQ = 16000;
    const DELAY_FRAMES = 48;

    function clamp(value, min, max) {
        return value < min ? min : (value > max ? max : value);
    }

    // Frame-rate independent exponential smoothing factor.
    function ease(rate, dt) {
        return 1 - Math.exp(-rate * dt);
    }

    class AudioAnalyzer {
        constructor() {
            this.analyser = null;
            this.ctx = null;
            this.sensitivity = 1;

            this.raw = new Float32Array(BAND_COUNT);
            this.prevRaw = new Float32Array(BAND_COUNT);
            this.spectrum = new Float32Array(BAND_COUNT);
            this.wave = new Float32Array(WAVE_SIZE);
            this.history = new Float32Array(BAND_COUNT * HISTORY_ROWS);
            this.historyHead = 0;

            this.bandLo = new Float32Array(BAND_COUNT);
            this.bandHi = new Float32Array(BAND_COUNT);
            this.bandCenter = new Float32Array(BAND_COUNT);
            this.bandTilt = new Float32Array(BAND_COUNT);

            this.fluxHistory = new Float32Array(72);
            this.fluxCursor = 0;
            this.beatIntervals = [];

            this.hatHistory = new Float32Array(48);
            this.hatCursor = 0;
            this.lastHatTime = -10;

            this.agcPeak = 0.5;
            this.wavePeak = 0.2;
            this.lastBeatTime = -10;
            this.clock = 0;

            this.features = {
                bass: 0,
                mid: 0,
                treble: 0,
                energy: 0,
                kick: 0,
                beat: 0,
                beatAge: 10,
                beatCount: 0,
                isBeat: false,
                centroid: 0.35,
                flow: 0,
                bpm: 0,
                phase: 0,
                hat: 0,
                intensity: 1,
                drop: 0,
                dropCount: 0,
                isDrop: false,
                active: false,
            };

            this._bassSlow = 0;
            this._energySlow = 0;
            this._eShort = 0;
            this._eLong = 0.2;
            this._intensityLow = 1;
            this.lastDropTime = -100;

            // Latency compensation: live analysis is written into `_live*`
            // and copied to the public fields from `latency` seconds ago.
            this.latency = 0;
            this._latencyTimer = 0;
            this._liveF = Object.assign({}, this.features);
            this._liveSpectrum = new Float32Array(BAND_COUNT);
            this._ring = [];
            for (let i = 0; i < DELAY_FRAMES; i += 1) {
                this._ring.push({ t: -1, f: Object.assign({}, this.features), spec: new Float32Array(BAND_COUNT) });
            }
            this._ringHead = 0;
            this._emittedBeats = 0;
            this._emittedDrops = 0;
        }

        get bandCount() { return BAND_COUNT; }
        get waveSize() { return WAVE_SIZE; }
        get historyRows() { return HISTORY_ROWS; }

        attach(audioCtx, sourceNode) {
            if (this.analyser || !audioCtx || !sourceNode) return;
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 4096;
            // No built-in smoothing: it is applied per read, so it would change
            // with frame rate. Envelopes below use time constants instead.
            analyser.smoothingTimeConstant = 0;
            analyser.minDecibels = -100;
            analyser.maxDecibels = -10;
            sourceNode.connect(analyser);

            this.ctx = audioCtx;
            this.analyser = analyser;
            this.freqDb = new Float32Array(analyser.frequencyBinCount);
            this.timeData = new Float32Array(analyser.fftSize);
            this._buildBands(audioCtx.sampleRate, analyser.frequencyBinCount);
        }

        _buildBands(sampleRate, binCount) {
            const binHz = (sampleRate / 2) / binCount;
            const ratio = MAX_FREQ / MIN_FREQ;
            for (let i = 0; i < BAND_COUNT; i += 1) {
                const f0 = MIN_FREQ * Math.pow(ratio, i / BAND_COUNT);
                const f1 = MIN_FREQ * Math.pow(ratio, (i + 1) / BAND_COUNT);
                const fc = Math.sqrt(f0 * f1);
                this.bandLo[i] = f0 / binHz;
                this.bandHi[i] = f1 / binHz;
                this.bandCenter[i] = fc / binHz;
                // Music energy falls ~3-4.5 dB/octave; compensate so highs are visible.
                this.bandTilt[i] = 4.2 * Math.log2(fc / 1000);
            }
        }

        _sampleBand(i) {
            const db = this.freqDb;
            const last = db.length - 1;
            const lo = this.bandLo[i];
            const hi = this.bandHi[i];
            if (hi - lo < 1.5) {
                // Narrow band: interpolate between neighbouring bins for smooth lows.
                const c = clamp(this.bandCenter[i], 0, last);
                const i0 = Math.floor(c);
                const i1 = Math.min(last, i0 + 1);
                const t = c - i0;
                return db[i0] * (1 - t) + db[i1] * t;
            }
            let peak = -200;
            const start = clamp(Math.floor(lo), 0, last);
            const end = clamp(Math.ceil(hi), 0, last);
            for (let b = start; b <= end; b += 1) {
                if (db[b] > peak) peak = db[b];
            }
            return peak;
        }

        // While paused the visuals "breathe" on a slow synthetic signal.
        _decay(dt) {
            const k = ease(3, dt);
            const t = this.clock;
            for (let i = 0; i < BAND_COUNT; i += 1) {
                const x = i / BAND_COUNT;
                const target = (0.16 + 0.1 * Math.sin(x * 9 + t * 1.1) + 0.06 * Math.sin(x * 23 - t * 0.7)) * (1 - x * 0.6);
                this.raw[i] = 0;
                this._liveSpectrum[i] += (Math.max(0, target) - this._liveSpectrum[i]) * k;
            }
            for (let i = 0; i < WAVE_SIZE; i += 1) {
                const x = i / WAVE_SIZE;
                const target = 0.18 * Math.sin(x * Math.PI * 4 + t * 1.6) * Math.sin(x * Math.PI);
                this.wave[i] += (target - this.wave[i]) * k;
            }
        }

        update(dt, isPlaying) {
            const f = this._liveF;
            dt = clamp(dt || 0.016, 0.001, 0.1);
            this.clock += dt;

            const live = !!(this.analyser && isPlaying);
            f.active = live;
            f.isBeat = false;
            f.isDrop = false;

            if (live) {
                this.analyser.getFloatFrequencyData(this.freqDb);
                this.analyser.getFloatTimeDomainData(this.timeData);
                this._analyzeSpectrum(dt);
                this._analyzeWave(dt);
            } else {
                this._decay(dt);
            }

            this._deriveFeatures(dt, live);
            this._updateLatency(dt);
            this._emitDelayed(live);
            this._pushHistory();
            return this.features;
        }

        _updateLatency(dt) {
            this._latencyTimer -= dt;
            if (this._latencyTimer > 0 || !this.ctx) return;
            this._latencyTimer = 2;
            const out = Number(this.ctx.outputLatency) || 0;
            const base = Number(this.ctx.baseLatency) || 0;
            this.latency = clamp(out + base, 0, 0.4);
        }

        _emitDelayed(live) {
            const slot = this._ring[this._ringHead];
            slot.t = this.clock;
            Object.assign(slot.f, this._liveF);
            slot.spec.set(this._liveSpectrum);
            this._ringHead = (this._ringHead + 1) % DELAY_FRAMES;

            // Newest snapshot at least `latency` old (falls back to newest).
            const target = this.clock - (live ? this.latency : 0);
            let pick = slot;
            if (live && this.latency > 0.008) {
                for (let i = 1; i <= DELAY_FRAMES; i += 1) {
                    const s = this._ring[(this._ringHead - i + DELAY_FRAMES * 2) % DELAY_FRAMES];
                    if (s.t < 0) break;
                    pick = s;
                    if (s.t <= target) break;
                }
            }

            const out = this.features;
            Object.assign(out, pick.f);
            this.spectrum.set(pick.spec);
            // Events are counted, so none are lost when frames are skipped.
            out.isBeat = out.beatCount > this._emittedBeats;
            out.isDrop = out.dropCount > this._emittedDrops;
            this._emittedBeats = Math.max(this._emittedBeats, out.beatCount);
            this._emittedDrops = Math.max(this._emittedDrops, out.dropCount);
            out.beatAge = Math.max(0, pick.f.beatAge + (this.clock - pick.t) - (this.clock - target));
        }

        _analyzeSpectrum(dt) {
            const floorDb = -76;
            const rangeDb = 50;
            let framePeak = 0;

            for (let i = 0; i < BAND_COUNT; i += 1) {
                let db = this._sampleBand(i);
                if (!Number.isFinite(db)) db = -200;
                const v = clamp((db + this.bandTilt[i] - floorDb) / rangeDb, 0, 1.4);
                this.raw[i] = v;
                if (v > framePeak) framePeak = v;
            }

            // Automatic gain: loud masters and quiet recordings both fill the range.
            if (framePeak > this.agcPeak) {
                this.agcPeak += (framePeak - this.agcPeak) * ease(6, dt);
            } else {
                this.agcPeak += (framePeak - this.agcPeak) * ease(0.25, dt);
            }
            const gain = clamp(0.95 / Math.max(this.agcPeak, 0.32), 0.7, 2.6) * this.sensitivity;

            // Fast attack (~35 ms), slower release (~170 ms): bars rise with
            // the hit and fall like a meter instead of flickering.
            const attack = ease(28, dt);
            const release = ease(6, dt);
            const spec = this._liveSpectrum;
            for (let i = 0; i < BAND_COUNT; i += 1) {
                // Expand contrast so quiet bands stay low and peaks pop.
                let v = clamp(this.raw[i] * gain, 0, 1);
                v = Math.pow(v, 1.75);
                this.raw[i] = v;
                const s = spec[i];
                spec[i] = s + (v - s) * (v > s ? attack : release);
            }
        }

        _analyzeWave(dt) {
            const data = this.timeData;
            const step = 4;
            const span = WAVE_SIZE * step;
            const searchEnd = data.length - span - 1;

            // Lock onto a rising zero crossing so the scope does not jitter.
            let start = 0;
            for (let i = 1; i < searchEnd; i += 1) {
                if (data[i - 1] < 0 && data[i] >= 0) {
                    start = i;
                    break;
                }
            }

            let peak = 0;
            for (let i = 0; i < span; i += 1) {
                const a = Math.abs(data[start + i]);
                if (a > peak) peak = a;
            }
            if (peak > this.wavePeak) {
                this.wavePeak += (peak - this.wavePeak) * ease(10, dt);
            } else {
                this.wavePeak += (peak - this.wavePeak) * ease(0.5, dt);
            }

            const gain = 0.9 / Math.max(this.wavePeak, 0.04);
            const k = ease(30, dt);
            for (let i = 0; i < WAVE_SIZE; i += 1) {
                const v = clamp(data[start + i * step] * gain, -1, 1);
                this.wave[i] += (v - this.wave[i]) * k;
            }
        }

        _bandRangeAverage(arr, fromHz, toHz) {
            if (!this.ctx) return 0;
            const binHz = (this.ctx.sampleRate / 2) / this.freqDb.length;
            let sum = 0;
            let count = 0;
            for (let i = 0; i < BAND_COUNT; i += 1) {
                const hz = this.bandCenter[i] * binHz;
                if (hz >= fromHz && hz < toHz) {
                    sum += arr[i];
                    count += 1;
                }
            }
            return count ? sum / count : 0;
        }

        _deriveFeatures(dt, live) {
            const f = this._liveF;
            const spec = this._liveSpectrum;

            let bass = 0;
            let mid = 0;
            let treble = 0;
            let energy = 0;
            let centroidNum = 0;
            let centroidDen = 0;

            if (live) {
                bass = this._bandRangeAverage(spec, 0, 160);
                mid = this._bandRangeAverage(spec, 250, 2500);
                treble = this._bandRangeAverage(spec, 4000, 14000);
                for (let i = 0; i < BAND_COUNT; i += 1) {
                    energy += spec[i];
                    centroidNum += spec[i] * i;
                    centroidDen += spec[i];
                }
                energy /= BAND_COUNT;
            } else {
                const breath = 0.5 + 0.5 * Math.sin(this.clock * 0.9);
                bass = 0.12 + 0.1 * breath;
                mid = 0.1 + 0.05 * breath;
                treble = 0.08;
                energy = 0.12 + 0.06 * breath;
            }

            const up = ease(18, dt);
            const down = ease(5, dt);
            const follow = (current, target) => current + (target - current) * (target > current ? up : down);

            f.bass = follow(f.bass, bass);
            f.mid = follow(f.mid, mid);
            f.treble = follow(f.treble, treble);
            f.energy = follow(f.energy, clamp(energy * 1.45, 0, 1));

            if (centroidDen > 0.001) {
                const c = centroidNum / centroidDen / BAND_COUNT;
                f.centroid += (c - f.centroid) * ease(2, dt);
            }

            // Kick = bass relative to its recent average; pulses even on sustained bass.
            this._bassSlow += (f.bass - this._bassSlow) * ease(1.2, dt);
            this._energySlow += (f.energy - this._energySlow) * ease(0.4, dt);
            const kickTarget = clamp((f.bass - this._bassSlow) * 4.5, 0, 1);
            f.kick += (kickTarget - f.kick) * (kickTarget > f.kick ? ease(40, dt) : ease(8, dt));

            if (live) {
                this._detectBeat();
                this._detectHat(dt);
            } else {
                f.hat += (0 - f.hat) * ease(6, dt);
            }

            f.beatAge = this.clock - this.lastBeatTime;
            f.beat = Math.exp(-f.beatAge * 5.5);
            if (f.bpm > 0) {
                const period = 60 / f.bpm;
                f.phase = (f.beatAge % period) / period;
            } else {
                f.phase = 0;
            }

            this._updateSections(dt, live);

            // Musical clock: integrate energy into motion (never map loudness
            // straight to position, that jitters). Louder sections move faster.
            const speed = 0.16 + f.energy * 0.85 + f.kick * 0.55 + f.beat * 0.2
                + (f.intensity - 1) * 0.25;
            f.flow += dt * Math.max(0.08, speed);
        }

        // Presence / section trend: short (1.5 s) vs long (12 s) energy.
        // A drop = the energy jumps back after a quieter stretch, with bass.
        _updateSections(dt, live) {
            const f = this._liveF;
            if (live) this._liveTime = (this._liveTime || 0) + dt;
            const warm = live && this._liveTime < 3;
            this._eShort += (f.energy - this._eShort) * ease(1 / 1.5, dt);
            // Warm start: the long average begins at the song's own level, so
            // loud masters don't read as a "chorus" for their first 20 s.
            if (warm) this._eLong = this._eShort;
            else this._eLong += (f.energy - this._eLong) * ease(1 / 12, dt);
            // Small floor only guards true silence; quiet songs stay near 1.
            const target = live ? clamp(this._eShort / Math.max(this._eLong, 0.008), 0.5, 2) : 1;
            f.intensity += (target - f.intensity) * ease(2, dt);

            // Remember the quietest recent moment (slowly forgets).
            this._intensityLow = Math.min(f.intensity, this._intensityLow + dt * 0.04);

            // How long the bass has been missing (builds and breakdowns drop it).
            if (f.bass < 0.16) {
                this._bassGone = (this._bassGone || 0) + dt;
                this._bassBack = 0;
            } else {
                this._bassBack = (this._bassBack || 0) + dt;
            }
            this._bassGoneMax = Math.max(this._bassGoneMax || 0, this._bassGone || 0);
            if (this._bassBack > 0.25) this._bassGone = 0;

            const sinceDrop = this.clock - this.lastDropTime;
            // Two ways a drop shows up: the energy returns after a breakdown,
            // or the bassline slams back after a build (bass gone for 4 s+).
            const afterBreakdown = this._intensityLow < 0.78 && f.intensity > 1.08 && f.bass > 0.3;
            const bassReturns = this._bassGoneMax > 4 && f.bass > 0.32;
            // Needs ~8 s of listening first, or the track's start reads as a drop.
            if (live && this._liveTime > 8 && sinceDrop > 10 && (afterBreakdown || bassReturns)) {
                this.lastDropTime = this.clock;
                f.dropCount += 1;
                f.isDrop = true;
                this._intensityLow = f.intensity;
                this._bassGoneMax = 0;
            }
            // Bass that has been steadily back for 2 s is no longer "returning".
            if (this._bassBack > 2) this._bassGoneMax = 0;
            f.drop = Math.exp(-(this.clock - this.lastDropTime) * 0.9);
        }

        // Hi-hat / cymbal transients: positive flux above 6 kHz.
        _detectHat(dt) {
            const f = this._liveF;
            const binHz = (this.ctx.sampleRate / 2) / this.freqDb.length;
            let flux = 0;
            let count = 0;
            for (let i = BAND_COUNT - 1; i >= 0; i -= 1) {
                const hz = this.bandCenter[i] * binHz;
                if (hz < 6000) break;
                const d = this.raw[i] - this.prevRawHi(i);
                if (d > 0) flux += d;
                count += 1;
            }
            flux = count ? flux / count : 0;

            const hist = this.hatHistory;
            let mean = 0;
            for (let i = 0; i < hist.length; i += 1) mean += hist[i];
            mean /= hist.length;
            hist[this.hatCursor] = flux;
            this.hatCursor = (this.hatCursor + 1) % hist.length;

            if (flux > mean * 1.8 + 0.02 && this.clock - this.lastHatTime > 0.09) {
                this.lastHatTime = this.clock;
                f.hat = Math.min(1, f.hat + 0.6);
            }
            f.hat += (0 - f.hat) * ease(9, dt);
        }

        prevRawHi(i) {
            return this._prevHi ? this._prevHi[i] : 0;
        }

        _detectBeat() {
            const f = this._liveF;
            const binHz = (this.ctx.sampleRate / 2) / this.freqDb.length;

            let flux = 0;
            let count = 0;
            for (let i = 0; i < BAND_COUNT; i += 1) {
                const hz = this.bandCenter[i] * binHz;
                if (hz > 200) break;
                const d = this.raw[i] - this.prevRaw[i];
                if (d > 0) flux += d;
                count += 1;
            }
            if (!this._prevHi) this._prevHi = new Float32Array(BAND_COUNT);
            this._prevHi.set(this.prevRaw);
            for (let i = 0; i < BAND_COUNT; i += 1) this.prevRaw[i] = this.raw[i];
            flux = count ? flux / count : 0;

            const hist = this.fluxHistory;
            let mean = 0;
            for (let i = 0; i < hist.length; i += 1) mean += hist[i];
            mean /= hist.length;
            let variance = 0;
            for (let i = 0; i < hist.length; i += 1) {
                const d = hist[i] - mean;
                variance += d * d;
            }
            const std = Math.sqrt(variance / hist.length);

            hist[this.fluxCursor] = flux;
            this.fluxCursor = (this.fluxCursor + 1) % hist.length;

            const since = this.clock - this.lastBeatTime;
            const threshold = mean + std * 1.45 + 0.012;
            if (flux > threshold && flux > 0.03 && since > 0.23 && f.bass > 0.22) {
                if (since < 2) {
                    this.beatIntervals.push(since);
                    if (this.beatIntervals.length > 16) this.beatIntervals.shift();
                    const sorted = this.beatIntervals.slice().sort((a, b) => a - b);
                    const median = sorted[Math.floor(sorted.length / 2)];
                    let bpm = 60 / median;
                    while (bpm < 70) bpm *= 2;
                    while (bpm > 180) bpm /= 2;
                    f.bpm = Math.round(bpm);
                }
                this.lastBeatTime = this.clock;
                f.isBeat = true;
                f.beatCount += 1;
            }
        }

        _pushHistory() {
            this.historyHead = (this.historyHead + 1) % HISTORY_ROWS;
            this.history.set(this.spectrum, this.historyHead * BAND_COUNT);
        }

        latestHistoryRow() {
            return this.history.subarray(this.historyHead * BAND_COUNT, (this.historyHead + 1) * BAND_COUNT);
        }
    }

    window.AudioAnalyzer = AudioAnalyzer;
})();
