// Runs a scene module and saves its picture:  node tools/look/run.mjs <module> <export> <out.png> [json options]
import path from 'node:path'; import { open, savePng } from './browser.mjs';
const [module, name, out, options = '{}'] = process.argv.slice(2), { page, problems, close } = await open(), started = Date.now();
try { const r = await page.evaluate(async ([m, n, o]) => (await import(m))[n](o), ['/' + path.relative(path.resolve(import.meta.dirname, '../..'), path.resolve(module)), name, JSON.parse(options)]); if (r.png) { savePng(path.resolve(out), r.png); delete r.png; } console.log(JSON.stringify(r), ((Date.now() - started) / 1000).toFixed(1) + 's'); } catch (e) { console.error(String(e.stack || e).slice(0, 1500)); process.exitCode = 1; }
if (problems.length) console.error('browser said:\n' + [...new Set(problems)].slice(0, 5).join('\n').slice(0, 3000)); await close();
