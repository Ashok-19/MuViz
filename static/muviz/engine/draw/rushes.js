// The rushes: before the film begins, small pictures of every shot go to the judge. A shot with something wrong goes back to the
// operator, who finds another place to stand; after a few tries the best of them is taken. When the time runs out, the shots that nobody
// has looked at stay as the operator first found them, so a slow computer may show a song from slightly different places.
import { RenderTarget, UnsignedByteType, RGBAFormat, NoColorSpace, Vector2 } from '../../vendor/three.js';
import { measure, faults, blame, trace, differs, SEEN, LOOK } from '../judge.js';

const W = LOOK.width * 2, H = LOOK.height * 2, DARK = new Set(['alone', 'quiet', 'gather', 'last']), MOMENTS = [0.5, 0.08, 0.92]; // of each shot, the middle first

/** Rows of a picture that was read back; some graphics cards leave a gap after each. */
const rows = (raw, numbers = 4) => { const wide = Math.round(raw.length / H); return (x, y, c) => raw[y * wide + x * numbers + c]; };

/**
 * Looks at every shot and has the bad ones done again. Returns { seen, again, left }: pictures looked at, shots changed, shots that still have
 * something wrong. tries: places per shot. step(share): told how far it has come. budget: milliseconds after which the rest is taken as it is.
 */
export async function review({ renderer, film, stage, ear, tries = 5, budget = 12000, step = null }) {
  const { operator, arc } = stage.world, memory = [], was = renderer.getSize(new Vector2()), sheet = new RenderTarget(W, H, { type: UnsignedByteType, format: RGBAFormat, colorSpace: NoColorSpace }), start = performance.now(), found = { seen: 0, again: 0, left: [] }, aspect = film.camera.aspect;
  const draw = () => { const out = renderer.getOutputRenderTarget(); renderer.setOutputRenderTarget(sheet); renderer.setRenderTarget(sheet); film.render(); renderer.setRenderTarget(null); renderer.setOutputRenderTarget(out); };
  /** The share of the picture that is hero. */
  const share = async () => {
    const t = film.shot.renderTarget, raw = rows(await renderer.readRenderTargetPixelsAsync(t, 0, 0, W, H, t.textures.findIndex((x) => x.name === 'velocity'))); let n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = raw(x, y, 2); if (v === 0x3c00 || v === 1) n++; } return n / (W * H); // 1 as a half or as a whole number
  };
  const look = async (shot, at) => {
    const t = shot.from + (shot.to - shot.from) * at; for (const q of [t - 1 / 30, t]) { film.known = stage.heroSeen = false; stage.update(q, operator.look(shot, q), ear.update(q, 1 / 30)); draw(); }
    const raw = rows(await renderer.readRenderTargetPixelsAsync(sheet, 0, 0, W, H)), small = new Uint8Array(LOOK.width * LOOK.height * 4), seen = await share();
    for (let y = 0; y < LOOK.height; y++) for (let x = 0; x < LOOK.width; x++) for (let c = 0; c < 4; c++) small[(y * LOOK.width + x) * 4 + c] = (raw(2 * x, 2 * y, c) + raw(2 * x + 1, 2 * y, c) + raw(2 * x, 2 * y + 1, c) + raw(2 * x + 1, 2 * y + 1, c)) / 4;
    // Once more with nothing but the hero.
    const others = stage.scene.children.filter((o) => o.visible && !o.isLight && !stage.hero.objects.includes(o)); for (const o of others) o.visible = false; draw(); const alone = await share(); for (const o of others) o.visible = true;
    const hero = { alone, seen }, m = measure(small), wrong = faults(m, { dark: DARK.has(arc[shot.part]?.role), hero: shot.on ? null : hero }); found.seen++; return { wrong, blame: blame(wrong, shot.on ? null : hero), bright: m.bright, trace: trace(small) };
  };
  if (stage.letters) stage.letters.quiet = true; // words come later; now it is about the place
  renderer.setSize(W, H, false); film.camera.aspect = W / H;
  try {
    for (let i = 0; i < operator.shots.length; i++) {
      if (performance.now() - start > budget) break; step?.(i / operator.shots.length); let best = null; const first = operator.shots[i];
      for (let k = 0; k < tries; k++) {
        if (k && performance.now() - start > budget) break; if (k) operator.again(i); const shot = operator.shots[i], r = { shot, wrong: [], blame: 0 };
        for (const at of MOMENTS) { const one = await look(shot, at); r.wrong.push(...one.wrong); r.blame += one.blame; (r.light ??= []).push(one.bright);
          // A picture that has been there before is a fault like any other.
          if (at === MOMENTS[0]) { r.trace = one.trace; if (memory.some((m) => differs(m, one.trace) < SEEN)) { r.wrong.push('seen before'); r.blame += 1.6; } } if (best && r.blame >= best.blame) break; } // no need to see more of a place that has lost already
        if (!best || r.blame < best.blame) best = r; if (!best.wrong.length || (k > 1 && best.blame < 1.5)) break; // a small fault may stay
      }
      best.shot.bright = best.light.reduce((a, b) => a + b, 0) / best.light.length; // so that words know what they will stand against
      memory.push(best.trace); operator.shots[i] = best.shot; if (best.shot !== first) found.again++; if (best.wrong.length) found.left.push({ shot: i, from: +best.shot.from.toFixed(1), wrong: [...new Set(best.wrong)] });
    }
  } finally { if (stage.letters) stage.letters.quiet = false; sheet.dispose(); renderer.setSize(was.x, was.y, false); film.camera.aspect = aspect; film.known = stage.heroSeen = false; stage.again(); found.ms = Math.round(performance.now() - start); }
  return found;
}
