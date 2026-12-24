// The song decides how its world is made. Not which world it gets: there is no list of worlds. Each question below (where do you
// stand, how is it ordered, what is it made of, what moves it, how is it filmed, where does the light come from, how is it cut)
// is answered on its own, by odds that come from the music. Many answers are tried, those that don't suit the mood are thrown
// away, and of the rest the one least like the listener's other songs is kept.
import { clamp, mix, dice, lch, unit } from './tools.js';
import { read } from './read.js';
import { habits, THINGS } from './grow.js';

const pos = x => Math.max(0, x);
/** Where you are. This changes a picture more than anything else. */
const SPACE = t => ({ object: 1.1 + .4 * t.pure, land: .9 + .8 * t.tender + .4 * t.joy - .5 * t.grit, chamber: .8 + .4 * t.machine, plan: .55 + .7 * t.machine * t.pace + .4 * t.joy, wall: .5 + .5 * t.machine + .3 * t.grit, shaft: .5 + .6 * t.swing, swarm: .7 + .5 * t.power, ink: .9 + 1.1 * t.tender + .6 * t.sad - .1 * t.machine, ridge: .30 + .4 * t.machine });
const ORDER = t => ({ lone: .5 + 1.4 * t.sad + .6 * t.tender, rows: .5 + .7 * t.machine, grid: .4 + .9 * t.machine, rings: .8 + .3 * t.pace, spiral: .7 + .3 * t.swing, tree: .7, scatter: .8 + .5 * (1 - t.machine), wave: .5 + .4 * t.pace, burst: .3 + .9 * t.wild });
const MATTER = t => ({ stone: 1, metal: .3 + .9 * t.machine + .3 * t.grit, skin: .35 + .9 * t.tender + .4 * t.joy, veins: .3 + .8 * t.wild + .3 * t.machine, lines: .5 + .3 * t.machine, pearl: .2 + .5 * t.joy + .2 * t.machine, dust: .7 + .5 * t.tender + .3 * t.machine, flat: .5 + .5 * t.joy + .4 * t.grit, glow: .2 + .5 * t.machine });
/** What moves things. */
const LAW = t => ({ still: .4 + 1.2 * t.sad + .7 * t.tender, spin: .7, breathe: .7 + .5 * t.voice, rise: .3 + .7 * (t.does.rise || 0) + .3 * (t.does.float || 0), fall: .1 + .9 * (t.does.fall || 0) + .3 * t.sad, wave: .6 + .5 * t.pace, step: .2 + 1.0 * t.machine * t.power, drift: .5 + .8 * (t.does.float || 0), swing: .3 + .5 * (t.does.dance || 0), burst: .1 + .7 * (t.does.shatter || 0), grow: .4 + .8 * (t.does.bloom || 0), orbit: .5 + .6 * (t.does.turn || 0) + .3 * (t.does.meet || 0) });
/** How it is filmed. */
const CAMERA = t => ({ locked: .4 + .9 * t.sad + .4 * t.machine, push: .9, orbit: .8, crane: .7, glide: .7 + .3 * t.pace, macro: .6 + .4 * t.tender, hand: .3 + .8 * t.wild + .3 * (1 - t.machine), snap: .1 + .9 * t.machine * t.power * t.pace + .4 * t.wild, reveal: .6 + .5 * t.swing });
const TONE = t => ({ void: .3 + .7 * t.wild, night: .75 - .5 * t.joy * t.tender, dim: .5 + .7 * t.sad + .2 * t.tender, mist: (.35 + 1.2 * t.sad + .7 * t.tender) * (1 - .8 * t.grit), day: (.35 + 1.8 * pos(t.joy - .4)) * (1 - .8 * t.sad) * (1 - .75 * pos(t.grit - .3) / .7) });
const FRAME = t => ({ plain: 3.6, mirror: .25 + .45 * t.machine + .2 * t.power, kaleido: .08 + .35 * t.pace * t.machine, strips: .1 + .4 * t.wild });
const PRINT = t => ({ photo: 3.4, paper: .3 + .9 * t.tender + .5 * (1 - t.machine) * t.sad, halftone: .04 + .14 * t.grit + .08 * t.joy * t.power });
const WAYS = t => ({ totem: 1, folded: .7 + .8 * t.machine, rings: .7, branch: .5 + .7 * (1 - t.machine), spiral: .7, crystal: .6 + .6 * t.grit, drops: .4 + .7 * t.tender, carved: .9, blades: .7 + .4 * t.power, thread: .8 + .4 * t.pure, veil: .3 + .9 * t.tender + .4 * t.sad, tower: .3 + .4 * t.machine });
const CUTS = t => ({ dissolve: .3 + 1.2 * t.tender, bleed: .4 + .8 * t.tender + .3 * t.sad, light: .6, bright: .5, iris: .25, slice: .1 + .8 * t.machine * t.power, hard: .3 + 1.6 * t.power });

// Light rooms in baby pink suit few songs. Without flowers or hearts in it, a song gets a cleaner wall.
const blush = (h, r) => h > 318 || h < 42 ? r.pick({ sun: 1, sky: 1, mint: .6, sand: .8 }) === 'sun' ? r.in(82, 100) : r.yes(.5) ? r.in(200, 255) : r.in(55, 75) : h;

/** Colour. A song gets one strong colour at most, and how strong is decided by its heart: sad songs are nearly grey, wild ones are black and one hot colour. */
// Dark greens and dark yellows turn to mud, so a dark or grey world leans to the hues that stay clean.
const round = h => ((h % 360) + 360) % 360, off = (a, b) => { const d = Math.abs(round(a) - round(b)); return Math.min(d, 360 - d); };
const clean = (h, dark, r) => { h = ((h % 360) + 360) % 360; if (!dark || h < 62 || h > 168) return h; return h < 105 ? 62 - (h - 62) * .5 : 168 + (168 - h) * .6 + r() * 6; };
/** Ten colour schemes that suit the song are mixed, and the one furthest from what the listener's other songs already wear is kept. */
export function palette(t, tone, r, hues, others = [], dull = false) {
  const worn = others.map(o => o.hue).filter(h => h !== undefined); let best, top = -9; for (let i = 0; i < (worn.length ? 12 : 1); i++) { const p = scheme(t, tone, r, hues, dull), near = Math.min(180, ...worn.map(h => off(h, p.main))), s = near / 180 + .25 * r() - (worn.length ? worn.filter(h => off(h, p.main) < 35).length * .12 : 0); if (s > top) { top = s; best = p; } } return best;
}
function scheme(t, tone, r, hues, dull) {
  const sad = t.sad, light = tone === 'day' || tone === 'mist', dark = tone !== 'day', cover = hues?.length && r.yes(.55), raw = cover ? hues[r.int(0, hues.length - 1)] * 360 + 18 : sad > .35 ? r.in(215, 285) : t.wild > .45 && r.yes(.4) ? r.in(20, 40) : r.yes(.3 + .4 * t.joy) ? r.in(28, 100) : r.in(165, 330), h0 = light && !t.is.flower && !t.is.heart ? blush(clean(raw, dark, r), r) : clean(raw, dark, r);
  const rel = r.pick({ same: .7 + sad, near: .9, across: 1 + .4 * t.power, split: .7, third: .25 + .4 * t.joy }), hA = clean(h0 + { same: r.in(-12, 12), near: r.side() * r.in(35, 70), across: 180 + r.in(-28, 28), split: r.side() * r.in(130, 155), third: r.side() * 115 }[rel], !t.is.tree && !t.is.flower, r);
  const heat = clamp(.12 + .8 * t.joy * (.4 + .6 * t.power) + .3 * t.wild - sad), bold = tone === 'day' && heat > .36 && r.yes(.8), few = !bold && r.yes(.35 + .4 * t.wild + .3 * sad);
  const warmBg = dark && !light && off(h0, 20) < 75 ? .3 : 1, hard = bold && t.grit > .5, bgC = bold ? (hard ? r.in(.15, .20) : r.in(.10, .16)) : few ? r.in(0, .012) : { void: r.in(.01, .03), night: r.in(.025, .06), dim: r.in(.02, .055), mist: r.in(.012, .035), day: r.in(.015, .045) }[tone] * (1 - .7 * sad) * (.6 + .6 * heat) * warmBg;
  const sour = off(h0, 95) < 30, L = hard && !sour ? [r.in(.54, .62), r.in(.62, .69)] : bold && sour ? [r.in(.80, .84), r.in(.86, .90)] : // yellow is only yellow when it is bright
    bold ? [r.in(.66, .76), r.in(.78, .88)] : { void: [.02, .06], night: [.07, .24], dim: [.09, .29], mist: [.46, .70], day: t.power > .55 ? [.74, .90] : [.84, .95] }[tone].map(x => x + r.in(-.015, .02)), drift = r.side() * r.in(15, 75) * (1 - sad * .8) * (light ? .3 : 1), hB = clean(h0 + drift, dark, r);
  const acc = sad > .4 ? r.in(.03, .10) : mix(.11, .26, clamp(heat + .3 * t.power)); let body = r.pick(bold ? { pale: hard ? .4 : .8, black: (.5 + .9 * t.power) * (hard ? 2 : 1), deep: hard ? .1 : .5 } : light ? { black: .1 + 1.3 * t.power, deep: .8, bright: .7 * heat + .2 + .8 * t.joy * t.tender, pale: 0 } : { pale: 1.3 + .4 * sad, black: .8 + .4 * t.machine, deep: .15, tint: .5, bright: .5 * heat });
  if (dull && body === 'black' && !light) body = heat > .3 ? r.pick({ bright: 1.4, tint: .8 }) : sad > .3 ? 'pale' : 'tint'; // black only looks good on something polished: on stone or skin the light has nothing to hold
  if (body === 'pale' && !light && off(h0, 15) < 45) body = heat > .3 ? 'bright' : 'black'; // pale and red together make skin
  const B = { pale: [light ? .9 : .80, .015, h0], tint: [.60, .45 * acc, hA], deep: [.34, .5 * acc, hA], black: [.13, .008, h0], bright: [light ? .56 : .66, acc, hA] }[body], two = body === 'bright' ? [light ? .2 : .9, .015, h0] : [bold ? (body === 'pale' ? .3 : .95) : .68, bold && body !== 'pale' ? .02 : acc, hA], hot = sad > .4 && r.yes(.7) ? r.in(48, 72) : hA;
  const warm = r.in(48, 82), sunH = r.pick({ warm: 1.2 - sad, own: .5, across: .3 * heat }), sunC = few || sad > .3 ? .012 : mix(.02, .085, heat), power = { void: r.in(2.4, 3.8), night: r.in(1.8, 3), dim: r.in(1.4, 2.3), mist: r.in(.8, 1.3), day: bold ? r.in(.9, 1.3) : r.in(1.1, 1.8) }[tone];
  const goal = { void: .10, night: .15, dim: .16, mist: .5, day: hard && sour ? .6 : hard ? .36 : bold ? .55 : t.power > .55 ? .6 : .8 }[tone];
  const c = (l, q, h) => lch(clamp(l, .01, .985), Math.max(0, q), h);
  return { main: bold ? h0 : body === 'bright' || two[1] > .05 ? hA : h0, goal, tone, light, body, h0, hA, heat, acc, bold,
    zen: c(L[0], bgC * (bold ? 1 : 1.15), h0), hor: c(L[1], bgC * (bold ? .9 : 1.3), hB), gnd: c(L[0] * (light ? .84 : .6), bgC * .8, h0), ground: c(light ? L[1] - .04 : L[0] * .8 + .07, bgC * .7, hB), cloud: c(light ? .97 : L[1] + .14, bgC, hB),
    sun: c(.95, sunC, { warm, own: h0, across: hA }[sunH]).map(x => x * power), a: c(...B), b: c(...two), glow: c(.70, acc * 1.1, hot), glow2: c(.80, acc * .7, rel === 'same' ? hot + 30 : h0 + 10), ink: light ? c(.13, .015, h0) : c(.94, Math.min(.03, bgC), hB), paper: c(.95, .012 + bgC * .15, hB), line: c(.12, .02 + bgC * .3, h0) };
}

const PARTS = (t, r, tone) => {
  const kind = r.pick({ none: .5, dust: 1, rain: .15 + 1.5 * (t.does.flood || 0) * (1 - t.joy) + .7 * t.sad, snow: .1 + 1.4 * (t.does.freeze || 0) + .4 * t.sad, ember: .1 + 1.2 * (t.does.burn || 0) + .5 * t.wild, petal: .1 + .9 * (t.does.bloom || 0) * (1 - t.grit), spark: .2 + .6 * t.power * t.machine, ash: .1 + .5 * t.grit });
  const k = r.in(.7, 1.4), P = { none: null, dust: { a: [.03, .02, .03, .5], b: [.012 * k, 1, .4, .1], c: [7, 0, .2, .5], n: 700 }, rain: { a: [r.in(-1, 1), -11, .3, 0], b: [.0045, 24, .06, .3], c: [9, 0, tone === 'day' || tone === 'mist' ? .7 : 0, .55], n: 1500 }, snow: { a: [.25, -.55 * k, .1, .8], b: [.018 * k, 1, 0, .1], c: [8, 0, 0, .8], n: 900 }, ember: { a: [.2, .9 * k, .1, 1.1], b: [.012, 1.4, 1, .1], c: [7, 0, 0, 1], n: 500 }, petal: { a: [.5, -.5, .2, 1.2], b: [.045 * k, 1.5, .6, .8], c: [8, 1, 0, .9], n: 220 }, spark: { a: [0, .1, r.side() * 3 * k, .3], b: [.008, 9, 1, .2], c: [9, 0, 0, .8], n: 420 }, ash: { a: [.3, .15, .1, 1.4], b: [.02 * k, 1, 0, .75], c: [7, 0, .8, .7], n: 420 } }[kind];
  return P && { kind, ...P };
};

function answer(t, r) {
  const g = { space: r.pick(SPACE(t)), order: r.pick(ORDER(t)), law: r.pick(LAW(t)), camera: r.pick(CAMERA(t)), frame: r.pick(FRAME(t)), print: r.pick(PRINT(t)), way: r.pick(WAYS(t)), cut: r.pick(CUTS(t)) }; const odds = MATTER(t);
  g.matter = r.pick(odds); g.matter2 = r.yes(.55) ? r.pick({ ...odds, [g.matter]: 0, dust: 0 }) : null; g.second = r.pick({ ...SPACE(t), [g.space]: 0, ridge: .15 }); g.order2 = r.pick({ ...ORDER(t), [g.order]: 0 }); g.law2 = r.pick({ ...LAW(t), [g.law]: 0 }); g.camera2 = r.pick({ ...CAMERA(t), [g.camera]: 0 }); g.way2 = r.pick({ ...WAYS(t), [g.way]: 0 });
  // The thing the words speak of, when they speak of one clearly enough.
  const things = Object.entries(t.is).filter(([k, w]) => THINGS[k] && w > .5); g.thing = things.length && r.yes(.85) ? r.pick(Object.fromEntries(things)) : null; g.thing2 = things.length > 1 ? r.pick(Object.fromEntries(things.filter(([k]) => k !== g.thing))) : null; if (g.thing === 'figure' && (t.does.meet || 0) > (t.does.part || 0) * 1.5) g.thing = 'pair';
  g.amount = r(); g.gap = r.in(.6, 1.6); g.jitter = r() * (1 - t.machine * .7); g.lean = r.in(-.5, .5); g.back = r(); g.wide = r(); g.ground = r.pick({ none: .5, mirror: .8 + .8 * (t.does.flood || 0) + .3 * t.tender, dunes: .5 + .4 * t.tender, hills: .5, floor: .6 + .5 * t.machine, map: .3 }); g.water = clamp((t.does.flood || 0) * .4);
  return g;
}
// How well the answers suit the song, beyond the odds: some combinations simply don't speak to each other.
function suits(g, t) {
  let s = 0; if (g.space === 'ink' && g.frame !== 'plain') s -= 2; if (g.frame === 'mirror' && ['heart', 'head', 'figure', 'door', 'pair'].includes(g.thing)) s -= 1.5; if (t.sad > .5 && (g.frame === 'kaleido' || g.print === 'halftone')) s -= 2; if (t.sad > .4 && ['burst', 'step', 'swing'].includes(g.law)) s -= 1.4; if (t.sad > .4 && ['snap', 'hand'].includes(g.camera)) s -= 1; if (t.power > .75 && g.law === 'still') s -= .8; if (t.power > .75 && g.camera === 'locked' && g.law !== 'step' && g.law !== 'burst') s -= .6;
  if (g.thing && g.space !== 'object' && g.space !== 'land' && g.space !== 'ink' && g.space !== 'chamber') s -= .2; if (g.print === 'halftone' && (g.space === 'ink' || g.second === 'ink' || g.tone === 'day' || g.tone === 'mist')) s -= 3; if (g.print === 'paper' && !(g.tone === 'day' || g.tone === 'mist')) s -= 3; if (g.space === 'plan' && g.order === 'lone') s -= 1.5; if (g.space === 'chamber' && g.order === 'lone') s -= .8; if (g.space === 'wall' && ['lone', 'rings', 'tree'].includes(g.order)) s -= .7; if (g.space === 'ridge' && g.print !== 'photo') s -= .6; if (g.matter === 'dust' && g.tone === 'mist') s -= 5; if (t.tender > .6 && g.print === 'halftone') s -= .6; if (g.frame !== 'plain' && g.print !== 'photo') s -= .4; return s;
}
// How natural each answer is for this song: 0 for the most natural one, less for the others.
const ODDS = { space: SPACE, order: ORDER, law: LAW, camera: CAMERA, matter: MATTER, tone: TONE, print: PRINT, way: WAYS };
const likely = (g, t) => { let s = 0; for (const k in ODDS) { const o = ODDS[k](t), m = Math.max(...Object.values(o)); s += Math.max(-2.2, Math.log(Math.max(.02, o[g[k]]) / m)) * (k === 'tone' ? 1.6 : .7); } return s; };
const WEIGH = { space: 3, second: .8, order: 1.3, law: 1.4, camera: 1, matter: 1.4, way: 1, frame: 1.3, print: 1.5, ground: .5, tone: 1.8, cut: .3 };
/** How different two worlds are to look at, with colour left out on purpose. */
export const apart = (a, b) => { let d = 0; for (const k in WEIGH) if (a[k] !== b[k]) d += WEIGH[k]; if (a.thing && a.thing === b.thing) d -= 3; if (a.second === b.space && a.space === b.second) d -= 1; return d; };

/** A number from the sound of the song itself, so that the same recording always leads to the same world, whatever the file is called. */
export function fingerprint(map) { let h = 2166136261; const eat = x => { h = Math.imul(h ^ (x | 0), 16777619) >>> 0; }; eat(map.duration); eat(map.bpm); eat((map.key?.tonic ?? 0) * 7 + (map.key?.major ? 1 : 0)); for (const s of map.sections) { eat(s.start * 2); eat(s.energy * 40); } return h % 999983 + 1; }

export function decide(map, info = {}) {
  const t = read(map, info), seed = info.seed || fingerprint(map), theme = info.theme || 0, others = info.others || [], made = info.genes; let best = null, top = -1e9; const worn = k => others.filter(o => o.thing === k).length > others.length * .05; // a heart is only that song's heart while no other song wears one
  if (made && made.space) best = { ...made }; else for (let i = 0; i < (others.length ? 70 : 9); i++) {
    const r = dice(seed + i * 7717), g = answer(t, r); if (g.thing && worn(g.thing)) { const free = Object.entries(t.is).filter(([k, w]) => THINGS[k] && w > .5 && k !== 'figure' && !worn(k)).sort((a, b) => b[1] - a[1])[0]; g.thing = free ? free[0] : null; if (g.thing2 === g.thing) g.thing2 = null; } g.tone = r.pick(TONE(t)); let near = 9, all = 0; for (const o of others) { const d = apart(g, o); near = Math.min(near, d); all += d / others.length; } const s = suits(g, t) * 1.6 + Math.min(0, likely(g, t) + 4) * .7 + (g.thing ? 1.2 : 0) + (others.length ? .75 * near + .35 * all : 0) + r() * 1.1 + (i < 3 ? .4 : 0); if (s > top) { top = s; best = g; }
  }
  for (const k of ['space', 'order', 'law', 'camera', 'matter', 'matter2', 'frame', 'print', 'way', 'tone', 'thing', 'second', 'ground', 'cut']) if (info[k]) best[k] = info[k] === 'none' && k !== 'ground' && k !== 'print' ? null : info[k];
  // The world stays; the theme is new on every play: another light, another weather, other colours from the same heart.
  const r = dice(seed + 31), v = dice(seed + 101 + theme * 6007), tone = theme && v.yes(.45) && !info.tone ? v.pick({ ...TONE(t), [best.tone]: .3 }) : best.tone, g = best; g.now = tone;
  const pal = palette(t, tone, v, info.hues, others, ![g.matter, g.matter2].some(m => ['metal', 'lines', 'veins', 'glow', 'flat'].includes(m))), h = habits(r, t), M = [g.matter, g.matter2], has = k => M.includes(k) ? (g.matter === k ? 1 : .55) : 0, light = pal.light;
  const look = {
    mat1: [has('metal') * v.in(.75, 1), clamp(has('metal') * v.in(.6, .95) + has('pearl') * (pal.bold ? 1 : .7) + (h.soft < .4 ? .25 : .05) + v.in(0, .25)), clamp(has('skin') + has('pearl') * .3), has('flat') ? .9 : h.soft < .3 && r.yes(.4) ? 1 : 0], mat2: [has('veins') * v.in(.6, 1), has('lines') * (light ? .9 : .8), has('pearl') * (pal.bold ? 0 : light ? .22 : .55), has('stone') * v.in(.25, .6) * (pal.bold ? .3 : 1) + h.rough * 3 + (has('flat') || has('metal') ? 0 : .06)], pat: r.in(.6, 2.4), rim: light ? 0 : .25 + .5 * v(), two: v.in(-.6, .8), flat: has('flat') || (g.print === 'hatch' ? .3 : 0), glow: has('glow'), dust: g.matter === 'dust',
    contrast: mix(.38, .8, clamp(t.power + .3 * (tone === 'void') - .4 * t.sad)), sat: 1, vig: light ? .25 : .55, fringe: .02 * t.machine + .05 * t.wild * v(), grain: mix(.012, .03, t.grit) + (1 - t.machine) * .008, bloom: light ? .03 : mix(.04, .12, v()),
    sun: unit([v.side() * v.in(.4, 1), mix(.12, 1.1, v() * (light ? 1 : .8)), g.back < .5 ? v.in(.3, 1) : v.in(-1, .2)]), sky: [v.in(.35, 1.1), tone === 'void' ? 0 : v.yes(.4) ? v.in(.03, .30) : 0, light ? v.in(.1, .5) : v.in(.1, .8), v.yes(.5) ? v.in(.2, .9) : 0], sky2: [!light && v.yes(.45) ? v.in(.3, 1) : 0, v.yes(.045) ? v.in(.3, .8) : 0, has('metal') || tone === 'void' ? v.in(.4, 1.1) : has('pearl') * .5, v.pick({ 1: 1, 3: .6, 6: .4 }) * 1], fog: tone === 'mist' ? v.in(.05, .11) : tone === 'void' ? .004 : v.in(.012, .05), kick: unit([-v.side() * v.in(.5, 1), v.in(-.5, .4), v.in(-.6, .6)]), kicks: light ? v.in(0, .25) : v.in(.5, 1.5) * (1 - .5 * t.sad), beams: v.yes(.55) ? v.in(.4, 1) * (light ? .5 : 1) : 0, blurred: v.in(.2, 1)
  };
  if (pal.bold) look.fog *= .35; if (pal.body === 'black' && light && !has('metal')) look.mat1[1] *= .35; // black on a bright sky must not mirror it
  if (pal.body === 'black') look.two = -Math.abs(look.two) * .7; // black stays black; only its cracks may show the other colour
  g.hue = pal.main;
  // Lettering and how it arrives, chosen for the same temper.
  const face = v.pick({ serif: .5 + .9 * t.tender + .3 * t.sad, light: .4 + .8 * t.tender, narrow: .3 + 1.2 * t.power, sans: .7, mono: .1 + .7 * t.machine * t.grit, script: .1 + .5 * t.joy * t.tender + .2 * t.sad, round: .2 + .7 * t.joy * t.power }), how = r.pick({ 0: .6 + .6 * t.tender, 1: .4 + .9 * t.sad + .6 * (g.space === 'ink'), 2: .3 + .5 * (t.does.float || 0) + .4 * (t.does.flood || 0), 3: .3 + .6 * (g.matter === 'dust') + .3 * (t.does.part || 0), 4: .1 + .8 * t.machine * t.grit, 5: .1 + .8 * t.wild, 6: .1 + 1.1 * t.power * t.pace, 7: .3 + .4 * (1 - t.machine) + .3 * t.tender }) * 1;
  const type = { face, how, caps: face === 'narrow' || (face === 'sans' && t.power > .7), size: v.pick({ small: .6 + t.tender, mid: 1, huge: .2 + 1.0 * t.power }), at: v.pick({ low: 1, middle: .5 + .4 * t.power, left: .5, right: .4, high: .35 }), tilt: t.wild > .4 && v.yes(.4) ? v.in(-.14, .14) : 0, line: v.yes(.18) ? 1 : 0, word: how === 6 || (t.power > .75 && r.yes(.35)) };
  return { t, g, h, pal, look, type, seed, theme, parts: PARTS(t, v, tone) };
}
