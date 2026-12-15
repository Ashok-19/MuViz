// Visual QA sweep: plays each library song through every cinematic scene in
// headless Chrome on the real GPU, measures each frame (brightness, coverage,
// clipping, colourfulness, motion), records console errors per page and
// writes a contact sheet (rows = songs, columns = scenes).
//
// Needs Playwright (npm i -g playwright) and Google Chrome. Start the dev
// server first, then:
//
//   NODE_PATH=$(npm root -g) node tools/visual-sweep.js
//
// Env: BASE (default http://127.0.0.1:8000), SONGS (comma ids; default: the
// landing-page library), SCENES (default 0-5), SEEK (fraction of the song to
// start at, default 0.38, always leaving 35 s of song), LIMIT (max songs), OUT (default visual-sweep/). Stops early if free
// memory drops below 2 GB. Flags in the sheet: DARK, EMPTY, BLOWN, STATIC.
// Thin-line scenes (Tunnel, Ridgeline) are judged by peak brightness (99th
// percentile at full render resolution), not coverage: DARK/EMPTY only fire
// when nothing in the frame is bright.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://127.0.0.1:8000';
let SONGS = process.env.SONGS ? process.env.SONGS.split(',').map(Number) : null;
const SCENES = (process.env.SCENES || '0,1,2,3,4,5').split(',').map(Number);
const SEEK = parseFloat(process.env.SEEK || '0.38');
const OUT = process.env.OUT || 'visual-sweep';
fs.mkdirSync(OUT, { recursive: true });
const memMB = () => { const m = fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/); return m ? +m[1] / 1024 : 0; };

const HOOK = () => {
  const r = window.__muviz.engine.renderer;
  const c2 = document.createElement('canvas'); c2.width = 320; c2.height = 180;
  const x2 = c2.getContext('2d', { willReadFrequently: true });
  // Peak brightness is read at full render resolution: a thumbnail averages a
  // 1-2 px line with the black around it and badly under-reports line art.
  const c3 = document.createElement('canvas');
  const x3 = c3.getContext('2d', { willReadFrequently: true });
  const fullPeak = () => {
    c3.width = r.canvas.width; c3.height = r.canvas.height;
    x3.drawImage(r.canvas, 0, 0);
    const d = x3.getImageData(0, 0, c3.width, c3.height).data;
    const hist = new Uint32Array(256); const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) hist[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++;
    let acc = 0; const target = n * 0.99;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= target) return v / 255; }
    return 1;
  };
  window.__grab = null;
  const orig = r._render.bind(r);
  r._render = function (dt, f) {
    const out = orig(dt, f);
    const g = window.__grab;
    if (g && !g.done) {
      x2.drawImage(r.canvas, 0, 0, c2.width, c2.height);
      const d = x2.getImageData(0, 0, c2.width, c2.height).data;
      const n = d.length / 4; let sl = 0, cov = 0, clip = 0, mrg = 0, myb = 0, srg = 0, syb = 0;
      const lum = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
        const L = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255; lum[i] = L; sl += L;
        if (L > 0.06) cov++; if (Math.max(R, G, B) > 250) clip++;
        const rg = R - G, yb = 0.5 * (R + G) - B; mrg += rg; myb += yb; srg += rg * rg; syb += yb * yb;
      }
      mrg /= n; myb /= n;
      const colorful = Math.sqrt(Math.max(0, srg / n - mrg * mrg) + Math.max(0, syb / n - myb * myb)) + 0.3 * Math.sqrt(mrg * mrg + myb * myb);
      g.frames.push({ meanL: sl / n, peak: g.frames.length === 0 ? fullPeak() : 0, coverage: cov / n, clip: clip / n, colorful, lum, url: g.frames.length === 0 ? c2.toDataURL('image/jpeg', 0.82) : null });
      if (g.frames.length >= 2) g.done = true;
    }
    return out;
  };
};

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  let errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  if (!SONGS) SONGS = await page.evaluate(() => JSON.parse(document.getElementById('libraryData').textContent).map(t => t.id));
  if (process.env.LIMIT) SONGS = SONGS.slice(0, +process.env.LIMIT);
  await page.evaluate(() => { localStorage.setItem('muviz-settings', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('muviz-settings') || '{}'), { mode: 'cinematic', autoCycle: false, scene: 0, palette: 'auto', quality: 'auto', lyricsOn: false, volume: 0.6, muted: false }))); sessionStorage.clear(); });
  const results = [];
  for (const id of SONGS) {
    if (memMB() < 2000) { console.log('ABORT: low memory', memMB().toFixed(0)); break; }
    errors = [];
    const t0 = Date.now();
    await page.goto(`${BASE}/play/${id}/`, { waitUntil: 'domcontentloaded' });
    const title = (await page.title()).replace(/ — MuViz$/, '');
    await page.getByRole('button', { name: 'Start playback' }).click();
    await page.waitForFunction(() => { const a = document.querySelector('audio'); return a && a.duration > 0 && !a.paused; }, null, { timeout: 15000 });
    const info = await page.evaluate((seek) => { const a = document.querySelector('audio'); a.currentTime = Math.max(0, Math.min(a.duration * seek, a.duration - 35)); const gl = window.__muviz.engine.renderer.gl; const ext = gl.getExtension('WEBGL_debug_renderer_info'); return { dur: a.duration, gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?' }; }, SEEK);
    await page.evaluate(HOOK);
    await page.waitForTimeout(5000);
    const row = { id, title, dur: Math.round(info.dur), gpu: info.gpu, scenes: [] };
    for (const s of SCENES) {
      await page.evaluate(s => window.__muviz.engine.renderer.setScene(s, true), s);
      await page.waitForTimeout(s === 5 ? 4500 : 1600);
      await page.evaluate(() => { window.__grab = { frames: [], done: false }; });
      await page.waitForFunction(() => window.__grab.frames.length >= 1, null, { timeout: 8000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => { const g = window.__grab; if (g.frames.length >= 1) { g.done = false; g.frames.length = 1; } });
      await page.waitForFunction(() => window.__grab.done, null, { timeout: 8000 });
      const m = await page.evaluate(() => {
        const r = window.__muviz.engine.renderer; const f = window.__muviz.analyzer.features;
        const [a, b] = window.__grab.frames; let motion = 0;
        for (let i = 0; i < a.lum.length; i++) motion += Math.abs(a.lum[i] - b.lum[i]);
        return { scene: r.scenes[r.sceneIndex].name, meanL: a.meanL, peak: a.peak, coverage: a.coverage, clip: a.clip, colorful: a.colorful, motion: motion / a.lum.length, url: a.url, energy: f.energy, bass: f.bass, bpm: f.bpm };
      });
      fs.writeFileSync(`${OUT}/${id}-${s}.jpg`, Buffer.from(m.url.split(',')[1], 'base64'));
      delete m.url;
      row.scenes.push(m);
    }
    row.errors = errors.filter(e => !/favicon/i.test(e));
    row.secs = ((Date.now() - t0) / 1000).toFixed(0);
    results.push(row);
    console.log(`${id} ${title.slice(0, 40)} | ${row.secs}s | mem ${memMB().toFixed(0)}MB | errors ${row.errors.length} | ` + row.scenes.map(x => `${x.scene}:L${x.meanL.toFixed(2)} pk${x.peak.toFixed(2)} c${x.coverage.toFixed(2)} m${x.motion.toFixed(3)}`).join(' '));
  }
  fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
  await page.evaluate(() => document.querySelector('audio') && document.querySelector('audio').pause());
  // Contact sheet: rows = songs, columns = scenes.
  const names = results[0] ? results[0].scenes.map(s => s.scene) : [];
  const cell = (id, s, m) => {
    // Thin-line scenes are mostly black by design: only flag a frame dark or
    // empty when nothing in it is bright (peak = 99th-percentile luminance).
    const faint = m.peak < 0.25;
    const flag = [m.meanL < 0.035 && faint && 'DARK', m.coverage < 0.08 && faint && 'EMPTY', m.clip > 0.04 && 'BLOWN', m.motion < 0.003 && 'STATIC'].filter(Boolean).join(' ');
    return `<td><img src="data:image/jpeg;base64,${fs.readFileSync(`${OUT}/${id}-${s}.jpg`).toString('base64')}"><div class="m${flag ? ' bad' : ''}">L${m.meanL.toFixed(2)} pk${m.peak.toFixed(2)} cov${(m.coverage * 100).toFixed(0)}% mot${(m.motion * 1000).toFixed(0)} ${flag}</div></td>`;
  };
  const html = `<html><body style="margin:0;background:#111;color:#ccc;font:11px system-ui"><table style="border-spacing:4px"><tr><th></th>${names.map(n => `<th>${n}</th>`).join('')}</tr>` +
    results.map(r => `<tr><th style="width:120px;text-align:left;font-weight:500">${r.id} ${r.title.slice(0, 34)}</th>${r.scenes.map((m, k) => cell(r.id, SCENES[k], m)).join('')}</tr>`).join('') +
    `</table><style>img{width:240px;height:135px;display:block}.m{padding:2px 0}.bad{color:#ff7a6b;font-weight:600}</style></body></html>`;
  await page.setContent(html);
  await page.setViewportSize({ width: 1640, height: 800 });
  await page.screenshot({ path: `${OUT}/contact-sheet.png`, fullPage: true });
  await browser.close();
  console.log('done', results.length, 'songs');
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
