import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { direct, arcOf } from '../static/muviz/engine/director.js';
import { HEROES, GROUNDS, WANTS, GOAL_ON, CANNOT } from '../static/muviz/engine/story.js';
import { EDM, BALLAD, RAP, SR } from './synth.mjs';

const maps = Object.fromEntries(Object.entries({ edm: EDM, ballad: BALLAD, rap: RAP }).map(([name, make]) => { const s = make(); return [name, analyse(s.L, s.R, SR)]; }));
const TRAITS = ['power', 'tender', 'dance', 'machine', 'raw', 'wordy', 'sung', 'bright', 'weight', 'room', 'drama', 'restless', 'joy', 'sorrow', 'wild', 'dark'];
const song = (traits = {}, images = {}) => ({ traits: { ...Object.fromEntries(TRAITS.map((t) => [t, 0.5])), ...traits }, images });
const soft = song({ tender: 0.95, sung: 0.9, power: 0.1, dance: 0.1, raw: 0.1, machine: 0.1, sorrow: 0.6 }, { light: 0.8, home: 0.6 }), party = song({ dance: 0.95, joy: 0.9, power: 0.7, tender: 0.1, sung: 0.3 }, { dance: 0.9 }), parted = song({ sorrow: 0.9, tender: 0.6, joy: 0.1, dance: 0.2 }, { apart: 0.95, night: 0.5 });
const make = (profile, seed = 7, map = maps.edm, others = []) => direct({ profile, map, seed, others });
const many = (profile, n = 40) => [...Array(n)].map((_, i) => make(profile, 100 + i * 37)), share = (list, fits) => list.filter(fits).length / list.length;

test('the same song always gets the same treatment', () => assert.deepEqual(make(soft), make(soft)));

test('every treatment makes sense: its hero can be in its place, do what it wants, and its goal can stand there', () => {
  for (const profile of [soft, party, parted, song()]) for (const { cast: c, ...t } of many(profile)) {
    assert.ok(HEROES[c.hero].on.includes(c.ground), `${c.hero} on ${c.ground}`); assert.ok(GROUNDS[c.ground].forces.includes(c.force)); assert.ok(WANTS[c.want].ends.includes(c.end)); assert.ok(!CANNOT[c.want]?.includes(c.hero), `${c.hero} can't ${c.want}`);
    assert.ok(!GOAL_ON[c.goal] || GOAL_ON[c.goal].includes(c.ground), `${c.goal} on ${c.ground}`);
    const all = [t.premise, t.payoff.event, t.payoff.cost, ...t.arc.map((b) => b.what)].join(' '); assert.ok(!/[{}]|undefined|\.\./.test(all), all); assert.ok(t.premise.split(' ').length <= 40, t.premise);
  }
});

test('the story fits the song: a soft one is not told with war machines, a party calls everyone, a parting does not', () => {
  assert.ok(share(many(soft), (t) => ['machine', 'wolf', 'drum', 'car'].includes(t.cast.hero)) < 0.05); assert.ok(share(many(party), (t) => ['drum', 'masks'].includes(t.cast.hero)) > 0.6);
  assert.ok(share(many(party), (t) => t.cast.want === 'gather') > 0.4); assert.ok(share(many(parted), (t) => t.cast.want === 'gather' || t.cast.end === 'multiplies') < 0.05); assert.ok(share(many(parted), (t) => ['loses', 'changes'].includes(t.cast.end)) > 0.6);
});

test('ten songs of the same kind still get ten heroes', () => {
  const others = []; for (let i = 0; i < 10; i++) others.push(make(party, 500 + i, maps.edm, others.slice()).cast); assert.equal(new Set(others.map((c) => c.hero)).size, 10);
});

test('the greatest moment of the story lies on the greatest moment of the music', () => {
  for (const [name, map] of Object.entries(maps)) {
    const arc = arcOf(map.sections), peaks = arc.filter((b) => b.role === 'peak'), most = Math.max(...arc.map((b) => b.force)); assert.equal(peaks.length, 1, name); assert.ok(peaks[0].force > most * 0.89, name); assert.equal(make(soft, 3, map).payoff.at, peaks[0].start);
  }
});

test('the end is not the beginning', () => { for (const t of many(soft, 10)) { assert.notEqual(t.arc[0].what, t.arc.at(-1).what); assert.ok(new Set(t.arc.map((b) => b.what)).size >= 4); } });

test('a long song is not told by repeating one sentence', () => {
  const long = [...Array(16)].map((_, i) => ({ start: i * 15, end: i * 15 + 15, energy: [0.1, 0.7, 0.8, 0.75, 0.85, 0.8, 0.9, 0.85, 1, 0.95, 0.9, 0.95, 0.9, 0.92, 0.9, 0.05][i], label: i })), t = make(soft, 3, { ...maps.edm, sections: long });
  assert.ok(new Set(t.arc.map((b) => b.what)).size >= 13, t.arc.map((b) => b.what).join('\n'));
});

test('shots cover the whole song, cut on bars, and never stay equally close twice', () => {
  for (const [name, map] of Object.entries(maps)) for (const profile of [soft, party]) {
    const t = make(profile, 9, map), S = t.shots, marks = [...map.bars, ...map.sections.flatMap((s) => [s.start, s.end])];
    assert.ok(Math.abs(S[0].from - map.sections[0].start) < 0.01 && Math.abs(S.at(-1).to - map.sections.at(-1).end) < 0.01, name);
    S.forEach((s, i) => { assert.ok(s.to > s.from + 1, `${name}: ${s.from} to ${s.to}`); assert.ok(marks.some((m) => Math.abs(m - s.from) < 0.02), `${name}: a cut off the bar at ${s.from}`); assert.ok(s.why); if (i) { assert.ok(Math.abs(S[i - 1].to - s.from) < 0.01); assert.notEqual(S[i - 1].size, s.size, `${name}: ${s.size} twice at ${s.from}`); } });
  }
});
