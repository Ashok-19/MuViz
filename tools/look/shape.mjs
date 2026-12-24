// Photographs a shape from several sides:  node tools/look/shape.mjs <module> <export> <out.png> [--seed 7] [--laws '{"age":0.6}'] [--size 640x480] [--views "az,el,dist[,height];..."] [--grey]
// The export is a function (dice, laws) that returns Shape.finish(). az and el in degrees, dist and height in radii of the shape.
import path from 'node:path'; import { open, savePng } from './browser.mjs';
const [module, name, out, ...rest] = process.argv.slice(2), arg = (k, d) => { const i = rest.indexOf('--' + k); return i < 0 ? d : rest[i + 1]; };
if (!out) { console.error('usage: shape.mjs <module> <export> <out.png> [--seed n] [--laws json] [--size WxH] [--views "az,el,dist[,height];..."] [--grey]'); process.exit(2); }
const [width, height] = arg('size', '640x480').split('x').map(Number), views = arg('views', '35,14,3.1;215,30,3.1;60,4,1.3;10,55,2.2').split(';').map((v) => { const [a, e, d, h] = v.split(',').map(Number); return [a * Math.PI / 180, e * Math.PI / 180, d, h || 0]; });
const { page, problems, close } = await open(), started = Date.now();
try {
  const r = await page.evaluate(async (o) => (await import('/tools/look/studio.js')).photograph(o), { module: '/' + path.relative(path.resolve(import.meta.dirname, '../..'), path.resolve(module)), name, seed: +arg('seed', 7), laws: JSON.parse(arg('laws', '{}')), width, height, views, grey: rest.includes('--grey') });
  savePng(path.resolve(out), r.png); delete r.png; console.log(JSON.stringify({ ...r, seconds: +((Date.now() - started) / 1000).toFixed(1) }));
} catch (e) { console.error(String(e).slice(0, 900)); process.exitCode = 1; }
if (problems.length) console.error('browser said:\n' + [...new Set(problems)].slice(0, 6).join('\n')); await close();
