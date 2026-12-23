import test from 'node:test'; import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js'; import { SongEar, LiveEar, IdleEar } from '../static/muviz/listen.js'; import { plan } from '../static/muviz/director.js'; import { WORLDS } from '../static/muviz/worlds/index.js';
import { EDM, BALLAD, WALTZ, RAP, SR } from './synth.mjs';
const make = s => ({ ...s, map: analyse(s.L, s.R, SR) }), S = { edm: make(EDM()), ballad: make(BALLAD()), waltz: make(WALTZ()), rap: make(RAP()) };
const octave = (a, b) => Math.min(...[.5, 1, 2].map(k => Math.abs(a * k - b) / b));

test('finds the tempo', () => { for (const [k, s] of Object.entries(S)) assert.ok(octave(s.map.bpm, s.bpm) < .015, `${k}: ${s.map.bpm} for ${s.bpm}`); });
test('puts beats where the drums are', () => { const { map, spb } = S.edm, t0 = 24 * 4 * spb, b = [...map.beats].filter(t => t > t0 && t < t0 + 25); const off = b.map(t => Math.abs(t / spb - Math.round(t / spb)) * spb).sort((x, y) => x - y); assert.ok(off[Math.floor(off.length * .9)] < .045, `90% within ${off[Math.floor(off.length * .9)]} s`); });
test('finds both drops, on time, and nothing else', () => { const want = S.edm.marks.filter(m => m.drop).map(m => m.t), got = S.edm.map.drops.map(d => d.t); assert.equal(got.length, want.length, `${got} for ${want}`); want.forEach((t, i) => assert.ok(Math.abs(got[i] - t) < .1, `${got[i]} for ${t}`)); });
test('tension climbs before a drop and is gone after it', () => { const e = new SongEar(S.edm.map), d = S.edm.map.drops[0].t; assert.ok(e.curve('tension', d - .15) > .7); assert.ok(e.curve('tension', d + .1) < .05); assert.ok(e.curve('tension', d - 3) < e.curve('tension', d - .5)); });
test('tells calm from loud', () => { const at = t => S.edm.map.sections.findLast(s => s.start <= t).energy; assert.ok(at(50) > .7); assert.ok(at(5) < .45); });
test('hears a voice', () => { const e = new SongEar(S.edm.map), avg = (a, b) => { let s = 0, n = 0; for (let t = a; t < b; t += .05) { s += e.curve('voice', t); n++; } return s / n; }, m = S.edm.marks; assert.ok(avg(m[1].t + 1, m[2].t - 1) > avg(m[0].t + 1, m[1].t - 1) * 1.3); });
test('survives silence, noise, one second and a missing channel', () => {
  for (const a of [new Float32Array(SR * 20), new Float32Array(SR).fill(.1), Float32Array.from({ length: SR * 12 }, () => Math.random() - .5), new Float32Array(300)]) { const m = analyse(a, a, SR); for (const c of Object.values(m.curves)) assert.ok(c.every(Number.isFinite)); const p = plan(m); assert.ok(p.cues.length >= 1); const e = new SongEar(m); for (const t of [0, .5, 99, -1]) for (const v of Object.values(e.update(t, .016))) assert.ok(Number.isFinite(v)); }
});
test('every plan covers the song, in order, with changes on the bar', () => {
  for (const [k, s] of Object.entries(S)) for (let seed = 1; seed < 40; seed++) {
    const { cues } = plan(s.map, { seed }); assert.equal(cues[0].t, 0); cues.forEach((c, i) => { assert.ok(c.world in WORLDS); assert.ok(c.shot < WORLDS[c.world].shots); assert.equal(c.pal.length, 5); if (i) { assert.ok(c.t > cues[i - 1].t, `${k} seed ${seed}: cue ${i} at ${c.t} after ${cues[i - 1].t}`); if (c.how === 'cut' || c.how === 'burst') assert.ok(s.map.bars.some(b => Math.abs(b - c.t) < .02)); } assert.ok(c.end - c.t < 30, `${k}: a shot of ${(c.end - c.t).toFixed(1)} s`); });
  }
});
test('a drop always arrives as a new world, exactly on time', () => { for (let seed = 1; seed < 40; seed++) { const { cues } = plan(S.edm.map, { seed }); for (const d of S.edm.map.drops) { const i = cues.findIndex(c => Math.abs(c.t - d.t) < .02); assert.ok(i > 0); assert.equal(cues[i].how, 'burst'); assert.notEqual(cues[i].world, cues[i - 1].world); } } });
test('replays differ, the same seed does not', () => { const id = s => plan(S.rap.map, { seed: s }).cues.map(c => c.world + c.shot).join(); assert.equal(id(5), id(5)); assert.ok(new Set([1, 2, 3, 4, 5, 6].map(id)).size > 3); });
test('listens live when a song cannot be read ahead', () => {
  const s = S.rap, hz = SR / 2048; let t = 0; const a = { fftSize: 2048, frequencyBinCount: 1024, getFloatFrequencyData(o) { const e = Math.floor(t * SR); for (let k = 0; k < o.length; k += 1) { o[k] = -140; } for (let k = 2; k < 1000; k = Math.ceil(k * 1.12)) { let r = 0, i = 0; for (let j = 0; j < 2048; j += 4) { const v = s.L[e - 2048 + j] || 0, w = .5 - .5 * Math.cos(Math.PI * j / 1024); r += v * w * Math.cos(2 * Math.PI * k * j / 2048); i += v * w * Math.sin(2 * Math.PI * k * j / 2048); } const d = 20 * Math.log10(Math.hypot(r, i) / 512 + 1e-9); for (let q = k; q < Math.min(1024, k * 1.12); q++) o[q] = d; } } };
  const e = new LiveEar(a, SR); let kicks = 0, up = false, bpm = 0; for (; t < 22; t += 1 / 30) { const f = e.update(t, 1 / 30); for (const v of Object.values(f)) assert.ok(Number.isFinite(v)); if (t > 12) { if (f.kick > .3 && !up) kicks++; up = f.kick > .3; } bpm = f.bpm; } assert.ok(kicks > 6, `${kicks} kicks`); assert.ok(bpm > 60 && bpm < 190); void hz;
});
test('the welcome screen never stops moving', () => { const e = new IdleEar(); let a = e.update(0, .016).flow; for (let i = 0; i < 100; i++) e.update(0, .016); assert.ok(e.f.flow > a); });
