// The acts: what happens around the hero, part by part. One figure on its way is a story, but it is not yet a show. So each strong part
// of a song brings something large of its own, each return brings more of it, and the greatest moment brings everything at once.
// Like the director this only decides, in plain data; draw/spectacle.js carries it out.
import { clamp, smooth, mix } from '../voyage/maths.js';

/** likes, images: as in story.js. not: grounds where it can't be. */
export const PIECES = {
  parade: { say: 'hundreds of dancers line the way', likes: { dance: 1.5, joy: 1.2, power: 0.2, tender: -0.8, wordy: -0.2 }, images: { dance: 1.1, body: 0.3 }, not: ['deep', 'water', 'cloud', 'ice'] },
  fireworks: { say: 'the sky breaks into fire and colour', likes: { joy: 0.9, dance: 0.7, power: 0.4, sorrow: -0.7 }, images: { light: 0.4, sky: 0.4, gold: 0.4 }, not: ['deep'] },
  beams: { say: 'beams of light sweep the air', likes: { machine: 0.9, dance: 0.8, power: 0.4, tender: -0.8 }, images: { night: 0.4, city: 0.4 }, not: [] },
  jets: { say: 'fire shoots up beside the way on every beat', likes: { raw: 0.9, power: 0.9, wild: 0.6, tender: -1 }, images: { fire: 1, war: 0.6 }, not: ['deep', 'water', 'forest', 'field', 'cloud', 'ice'] },
  jump: { say: 'everything that stands leaps with the drums', likes: { dance: 0.7, machine: 0.7, weight: 0.5, power: 0.5, tender: -0.6 }, images: { city: 0.4 }, not: ['water', 'cloud', 'field'] },
  lights: { say: 'a thousand small lights rise', likes: { tender: 1.2, sung: 0.7, sorrow: 0.5, room: 0.4, raw: -0.7, power: -0.4 }, images: { light: 0.7, night: 0.3, dream: 0.4, heart: 0.3 }, not: [] },
  giant: { say: 'a giant of its own kind rises over the world', likes: { power: 0.7, drama: 0.6, weight: 0.4, wild: 0.3 }, images: { dream: 0.2, faith: 0.3 }, not: [] },
};

/** Hours too bright for what lives by shining, and the pieces that do. */
const DAY = new Set(['at first light', 'under a white noon sun']), NIGHTLY = new Set(['beams', 'fireworks']);

/** How much a step may show, before its own strength counts. */
const ROOM = { alone: 0, leave: 0.45, travel: 0.7, return: 0.85, quiet: 0, gather: 0.3, blow: 1, peak: 1, after: 0.85, last: 0 };

/** For every step of the arc: { piece: how much of it, 0 to 1 }. Something new comes each time, and nothing that has come is taken away again. */
export function actsOf({ arc, profile, ground, hour, call }) {
  // What does not suit the song stays away, however little is left then.
  const order = Object.entries(PIECES).filter(([k, p]) => k !== 'giant' && !p.not.includes(ground) && !(DAY.has(hour) && NIGHTLY.has(k))).map(([k, p]) => [k, call(p, profile)]).sort((a, b) => b[1] - a[1]).filter(([, v], i) => !i || v > 0.35).map(([k]) => k).slice(0, 5); let known = 0;
  return arc.map((b) => {
    const room = ROOM[b.role] ?? 0.6, strong = b.force > 0.5, much = room * clamp(0.35 + 0.75 * b.force); if (much < 0.12) return {};
    if (b.role === 'peak') known = order.length; else if (strong && ['travel', 'return', 'blow', 'after'].includes(b.role)) known = Math.min(order.length, known + 1);
    const n = Math.max(1, b.role === 'gather' || !strong ? 1 : known), out = {}; order.slice(0, n).forEach((k, i) => { out[k] = clamp(much * (i ? 0.9 : 1)); }); if (b.role === 'peak' || (b.role === 'after' && b.nth === 0 && strong)) out.giant = 1; return out;
  });
}
/** Where the giant stands: ahead of the hero and a little to one side, and how many times its size it is. Used by the world, which keeps that
    place open, and by the spectacle, which puts it there. */
export function giantOf({ way, hero, arc, acts, seed, bar }) {
  if (!acts?.some((a) => a.giant)) return null; const tall = { swim: 4.2, sheets: 7.6, bones: 7.6 }[hero.moves], k = hero.moves === 'swim' ? 4 : clamp(tall * 10 / hero.size, 2.5, 13), side = seed % 2 ? 1 : -1, swims = hero.moves === 'swim', ahead = swims ? 46 : 74 + hero.size, aside = side * (swims ? 20 : 34 + hero.size * 0.5), high = swims ? 40 : hero.lift ? k * hero.size * 0.52 : 0;
  const first = (t) => { let i = 0; while (i + 1 < arc.length && arc[i + 1].start <= t) i++; while (i > 0 && acts[i - 1].giant) i--; return arc[i].start; };
  const at = (t) => { const h = way.at(t), f = way.at(way.when(h.far + ahead)); return { ...f, x: f.x - Math.cos(f.heading) * aside, z: f.z + Math.sin(f.heading) * aside, up: smooth(0, bar * 0.9, t - first(t)), far: h.far / k + 7, speed: h.speed / k }; };
  const spans = arc.filter((_, i) => acts[i].giant).map((a) => [a.start, a.end]); return { size: k, high, at, spans };
}
/** What is on at a moment. On a blow or the peak it is there at once, otherwise it grows over a bar; it always leaves over a bar. */
export function onAt(acts, arc, t, bar) {
  let i = 0; while (i + 1 < arc.length && arc[i + 1].start <= t) i++; const now = acts[i] || {}, was = acts[i - 1] || {}, quick = arc[i].role === 'peak' || arc[i].role === 'blow', k = smooth(0, quick ? 0.25 : bar, t - arc[i].start), gone = smooth(0, bar, t - arc[i].start), out = {};
  for (const name of Object.keys(PIECES)) { const a = was[name] || 0, b = now[name] || 0; if (a || b) out[name] = mix(a, b, b > a ? k : gone); } return out;
}
