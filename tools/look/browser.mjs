// Opens the test browser on the repo's own files. Used by the look tools.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '../..'), TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.css': 'text/css' };

/** extra: { '/name': '/absolute/file' }, for files outside the repo. */
export async function open(extra = {}) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') { r.setHeader('content-type', 'text/html'); return r.end('<!doctype html><body style="margin:0;background:#000">'); }
    const f = extra[p] || path.join(ROOT, p); if ((!extra[p] && !f.startsWith(ROOT + path.sep)) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
  }).listen(0, '127.0.0.1'); await new Promise((ok) => server.once('listening', ok));
  // LOOK_GPU=1 uses the installed Chrome and this computer's graphics card; without it everything is worked out in software, slowly.
  const soft = ['--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], hard = process.platform === 'linux' ? ['--enable-features=Vulkan', '--use-angle=vulkan', '--disable-vulkan-surface'] : [], gpu = process.env.LOOK_GPU === '1';
  const browser = await chromium.launch({ ...(gpu ? { channel: 'chrome' } : {}), args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', ...(gpu ? hard : soft)] }), page = await browser.newPage(), problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404|favicon/.test(m.text())) problems.push(m.text().slice(0, 600)); }); page.on('pageerror', (e) => problems.push(String(e.stack || e).slice(0, 600)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  // The first question to a sleeping graphics card can come back empty.
  if (gpu) await page.evaluate(async () => { for (let i = 0; i < 10; i++) { if (await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })) return; await new Promise((ok) => setTimeout(ok, 300)); } });
  return { page, problems, close: async () => { await browser.close(); server.close(); } };
}
export const savePng = (file, url) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64')); };
