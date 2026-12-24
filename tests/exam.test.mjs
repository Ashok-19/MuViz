import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  checkExpectations, distance, expectationSummary, failed, judge, namedInSource, pairs, traitStats
} from '../tools/exam/rules.mjs';
import { escapeHtml, localImage, renderSheet } from '../tools/exam/sheet.mjs';
import { cacheKey, parseArgs, report, runExam, sourceHash } from '../tools/exam/run.mjs';

const song = (file, traits, use = 'tune') => ({ file, use, traits });
const status = (songs, id) => judge(songs).find(r => r.id === id).status;
const good = [
  song('a', { x: 0.1, y: 0.9 }), song('b', { x: 0.5, y: 0.5 }), song('c', { x: 0.9, y: 0.2 }, 'check')
];

test('distance is the root mean square difference', () => {
  assert.equal(distance({ x: 0, y: 0 }, { x: 0.3, y: 0.4 }), Math.sqrt((0.09 + 0.16) / 2));
  assert.equal(distance({ x: 1 }, { y: 1 }), null);
  const sorted = pairs(good);
  assert.equal(sorted.length, 3);
  assert.ok(sorted[0].d <= sorted[1].d && sorted[1].d <= sorted[2].d);
  assert.deepEqual([sorted[2].a, sorted[2].b], [0, 2]);
});

test('a well spread table passes every rule', () => {
  assert.deepEqual(judge(good).map(r => r.status), ['PASS', 'PASS', 'PASS', 'PASS']);
  assert.equal(failed(judge(good)), false);
});

test('each rule fails for its own fault', () => {
  const close = [...good, song('d', { x: 0.52, y: 0.52 })];
  assert.equal(status(close, 'apart'), 'FAIL');
  assert.match(judge(close).find(r => r.id === 'apart').failures[0], /b {2}<> {2}d: 0\.020/);
  const flat = [song('a', { x: 0.1, y: 0.5 }), song('b', { x: 0.9, y: 0.6 })];
  assert.deepEqual(judge(flat).find(r => r.id === 'spread').failures, ['y: flat, spread 0.10']);
  const high = [1, 2, 3].map(i => song(`h${i}`, { x: 0.9 })).concat(song('l', { x: 0.1 }));
  assert.equal(status(high, 'spread'), 'PASS');
  assert.equal(status(high, 'stuck'), 'FAIL');
  assert.equal(status(high.map(s => song(s.file, { x: 1 - s.traits.x })), 'stuck'), 'FAIL');
  assert.equal(failed(judge(high)), true);
});

test('the limits themselves are allowed', () => {
  // exactly 0.15 apart and exactly 0.35 of spread, and 3 of 5 (60%) high
  assert.equal(status([song('a', { x: 0.35 }), song('b', { x: 0.5 })], 'apart'), 'PASS');
  assert.equal(status([song('a', { x: 0.15 }), song('b', { x: 0.5 })], 'spread'), 'PASS');
  const share = [0.9, 0.92, 0.94, 0.2, 0.4].map((x, i) => song(`${i}`, { x }));
  assert.equal(status(share, 'stuck'), 'PASS');
  assert.equal(traitStats(share)[0].high, 0.6);
});

test('broken values cannot pass', () => {
  for (const x of [NaN, 1.4, -0.2, undefined]) {
    assert.equal(status([song('a', { x }), song('b', { x: 0.9 })], 'values'), 'FAIL', String(x));
  }
  assert.equal(status([song('a', { x: 0.1 }), song('b', { y: 0.9 })], 'apart'), 'FAIL');
});

test('one song or no traits is not judged, and does not count as apart', () => {
  const one = judge([song('a', { x: 0.99 })]);
  assert.deepEqual(one.map(r => r.status), ['PASS', 'n/a', 'n/a', 'n/a']);
  assert.ok(judge([song('a', {}), song('b', {})]).every(r => r.status === 'n/a'));
});

test('equal songs fail', () => {
  const same = ['a', 'b', 'c'].map(f => song(f, { x: 0.4, y: 0.6 }));
  assert.equal(status(same, 'apart'), 'FAIL');
  assert.equal(status(same, 'spread'), 'FAIL');
  assert.equal(judge(same).find(r => r.id === 'apart').failures.length, 3);
});

// Made-up names, so that the test itself names no song.
const named = [{ file: '1.x', title: 'Zorvath Quillen Night', artist: 'Brémbolt Ésk & Vantrelli' }];
const search = text => namedInSource(named, [{ name: 'a.js', text }]);

test('a whole title or a two-word artist in the source fails, whatever the case and accents', () => {
  for (const text of ['// ZORVATH quillen night', "if (name === 'zorvath-quillen-night')", 'const k = "brembolt_esk";']) {
    const r = search(`x\n${text}`);
    assert.equal(r.status, 'FAIL', text);
    assert.match(r.failures[0], /^a\.js:2: /);
  }
});

test('a single unusual word only warns; ordinary and partial words pass', () => {
  assert.equal(search('const vantrelli = 1;').status, 'WARNING');
  assert.equal(search('// quillen').status, 'WARNING');
  assert.equal(failed([search('// quillen')]), false);
  assert.equal(search('const night = 1; // quillens').status, 'PASS');
  assert.equal(search("['zorvaths', 'esk']").status, 'PASS');
  assert.equal(namedInSource(named, []).status, 'n/a');
});

test('expectations are checked and counted apart for tune and check songs', () => {
  const songs = [...good, song('d', { x: 0.3, y: 0.3 }, 'check')];
  const results = checkExpectations([
    { trait: 'x', more: 'b', less: 'a', by: 0.4 },
    { trait: 'x', more: 'a', less: 'b', by: 0.1 },
    { trait: 'x', more: 'c', less: 'd', by: 0.2 },
    { trait: 'x', more: 'c', less: 'a', by: 0.2 },
    { trait: 'nothing', more: 'a', less: 'b', by: 0.1 },
    { trait: 'x', more: 'typo', less: 'b', by: 0.1 },
    { trait: 'x', more: 'left-out', less: 'b', by: 0.1 }
  ], songs, ['a', 'b', 'c', 'd', 'left-out']);
  assert.deepEqual(results.map(r => r.status), ['PASS', 'FAIL', 'PASS', 'PASS', 'FAIL', 'FAIL', 'skipped']);
  assert.deepEqual(expectationSummary(results), {
    tune: { passed: 1, total: 3 }, check: { passed: 1, total: 1 }, mixed: { passed: 1, total: 1 }, broken: { passed: 0, total: 1 }
  });
  assert.equal(failed([], results), true);
  assert.equal(failed([], results.filter(r => r.status !== 'FAIL')), false);
});

test('the sheet escapes everything from files and fetches nothing', () => {
  const evil = '<script>alert(1)</script>"\'&';
  assert.equal(escapeHtml(evil), '&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;');
  const traits = { [evil]: 0.5 };
  const page = renderSheet({
    title: evil, subtitle: evil, verdict: 'FAIL', problems: [evil], traits: [evil],
    rules: [{ name: evil, status: 'FAIL', failures: [evil], note: evil }],
    stats: [{ name: evil, min: 0, max: 1, spread: 1, high: 0, low: 0 }],
    pairs: [{ a: 0, b: 1, d: 0.01 }],
    expectations: [{ trait: evil, more: evil, less: 'b', by: evil, got: null, group: evil, status: 'FAIL', note: evil }],
    songs: [
      {
        file: evil, title: evil, artist: evil, use: evil, duration: 100, traits,
        parts: [{ start: 0, end: 100, label: evil, traits }], words: { language: evil, images: { [evil]: 1 } }, measures: { [evil]: 1 },
        images: [{ src: 'https://example.com/x.png', label: 'remote' }, { src: '//example.com/y.png', label: 'also' },
          { src: 'shots/a"onerror="x.png', label: evil }, { src: 'javascript:alert(1)', label: 'js' }]
      },
      { file: 'b', traits: {} }
    ]
  });
  assert.ok(!page.includes('<script'));
  assert.ok(!page.includes('example.com') && !page.includes('javascript:'));
  assert.ok(!page.includes('a"onerror'));
  assert.ok(page.includes('shots/a&quot;onerror=&quot;x.png'));
  assert.ok(page.includes('cell bad'), 'a too close pair is marked in the grid');
  assert.equal(localImage('data:image/png;base64,AAAA'), true);
});

test('failures stand above passes on the sheet', () => {
  const page = renderSheet({ songs: [], rules: [{ name: 'fine', status: 'PASS' }, { name: 'broken', status: 'FAIL' }] });
  assert.ok(page.indexOf('broken') < page.indexOf('fine'));
});

test('arguments', () => {
  assert.deepEqual(parseArgs(['songs', '--out', 'o', '--only', 'check', '--jobs', '3']),
    { only: 'check', jobs: 3, songsDir: 'songs', outDir: 'o' });
  assert.throws(() => parseArgs(['songs']));
  assert.throws(() => parseArgs(['songs', '--out', 'o', '--only', 'both']));
  assert.throws(() => parseArgs(['songs', '--out', 'o', '--jobs', '0']));
});

const scratch = t => {
  const dir = mkdtempSync(join(tmpdir(), 'exam-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('the source hash follows imports, and keys follow audio and sources', t => {
  const dir = scratch(t);
  writeFileSync(join(dir, 'main.js'), "import { k } from './helper.js';\nexport const f = () => k;\n");
  writeFileSync(join(dir, 'helper.js'), 'export const k = 1;\n');
  const before = sourceHash(join(dir, 'main.js'));
  assert.equal(sourceHash(join(dir, 'main.js')), before);
  writeFileSync(join(dir, 'helper.js'), 'export const k = 2;\n');
  assert.notEqual(sourceHash(join(dir, 'main.js')), before);
  assert.notEqual(cacheKey('audio-a', before), cacheKey('audio-b', before));
  assert.notEqual(cacheKey('audio-a', before), cacheKey('audio-a', 'other'));
});

/** A few seconds of a tone as a 16-bit WAV. */
function wav(path, hz, seconds = 4, rate = 22050) {
  const n = seconds * rate, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin(2 * Math.PI * hz * i / rate)), 44 + i * 2);
  writeFileSync(path, b);
}

test('a whole run: cache is reused, then dropped when audio or a module changes', async t => {
  const dir = scratch(t), songsDir = join(dir, 'songs'), outDir = join(dir, 'out'), engineDir = join(dir, 'engine');
  mkdirSync(songsDir);
  mkdirSync(engineDir);
  wav(join(songsDir, 'low.wav'), 110);
  wav(join(songsDir, 'high.wav'), 1760);
  writeFileSync(join(songsDir, 'high.lrc'), '[00:01.00] a line written for this test\n');
  writeFileSync(join(songsDir, 'songs.json'), JSON.stringify([
    { file: 'low.wav', title: 'Vrell <b>', use: 'tune', lyrics: null },
    { file: 'high.wav', title: 'Ostim', use: 'check', lyrics: 'high.lrc' }
  ]));
  writeFileSync(join(songsDir, 'expect.json'), JSON.stringify([{ trait: 'loud', more: 'high.wav', less: 'low.wav', by: 0.2 }]));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  // Stand-ins: the number of upward zero crossings gives the two tones different traits.
  const measures = scale => `export function measure(left) {
    let n = 0; for (let i = 1; i < left.length; i++) if (left[i - 1] < 0 && left[i] >= 0) n++;
    return { song: { crossings: n * ${scale} }, parts: [] };
  }\n`;
  writeFileSync(join(engineDir, 'measures.js'), measures(1));
  writeFileSync(join(engineDir, 'words.js'), 'export const readWords = ({ lines }) => ({ trust: lines.length });\n');
  writeFileSync(join(engineDir, 'understand.js'), `export function understand({ map, measures, words }) {
    const v = measures.song.crossings > 2000 ? 0.8 : 0.2;
    return { traits: { loud: v, said: words.trust ? 0.7 : 0.1 }, parts: map.sections.map(() => ({ loud: v })) };
  }\n`);
  const run = () => runExam({ songsDir, outDir, engineDir, jobs: 2 });

  const cold = await run();
  assert.deepEqual([cold.stats.analysed, cold.stats.measured], [2, 2]);
  assert.equal(cold.failed, false, JSON.stringify(cold.data.rules));
  assert.equal(cold.data.verdict, 'PASS');
  assert.ok(existsSync(cold.sheet));
  assert.ok(readFileSync(cold.sheet, 'utf8').includes('Vrell &lt;b&gt;'));
  assert.match(report(cold.data), /mixed: 1 of 1 met/);

  const warm = await run();
  assert.deepEqual([warm.stats.analysed, warm.stats.measured], [0, 0]);
  assert.deepEqual(warm.data.songs.map(s => s.traits), cold.data.songs.map(s => s.traits));

  writeFileSync(join(engineDir, 'measures.js'), measures(2));
  const remeasured = await run();
  assert.deepEqual([remeasured.stats.analysed, remeasured.stats.measured], [0, 2]);
  assert.equal(remeasured.data.songs[1].measures.crossings, cold.data.songs[1].measures.crossings * 2);

  wav(join(songsDir, 'low.wav'), 220);
  const changed = await run();
  assert.deepEqual([changed.stats.analysed, changed.stats.measured], [1, 1]);
});

test('a missing or broken module is named, the rest still runs, and the exam fails', async t => {
  const dir = scratch(t), songsDir = join(dir, 'songs'), engineDir = join(dir, 'engine');
  mkdirSync(songsDir);
  mkdirSync(engineDir);
  wav(join(songsDir, 'a.wav'), 220, 2);
  writeFileSync(join(songsDir, 'songs.json'), JSON.stringify([{ file: 'a.wav', use: 'tune', lyrics: null }]));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(join(engineDir, 'words.js'), 'export const readWords = (\n');
  const { data, failed: bad, sheet } = await runExam({ songsDir, outDir: join(dir, 'out'), engineDir });
  assert.equal(bad, true);
  assert.equal(data.problems.length, 3);
  assert.match(data.problems.join('\n'), /measures\.js: missing/);
  assert.match(data.problems.join('\n'), /words\.js: failed to load/);
  assert.match(data.problems.join('\n'), /understand\.js: missing/);
  assert.ok(data.songs[0].duration > 1.5, 'the analysis still ran');
  assert.ok(existsSync(sheet));
});

test('the out folder may not be inside the songs folder', async t => {
  const dir = scratch(t);
  await assert.rejects(runExam({ songsDir: dir, outDir: join(dir, 'out') }), /inside the songs folder/);
  assert.equal(existsSync(join(dir, 'out')), false);
});
