// Where a song can take place. The words of the song choose first, its sound settles the rest.
import { clamp, mix, lch } from './tools.js';
import { AHEAD, HUE, CHAN, KIND } from './land.js';
import { EMBLEMS } from './emblems.js';

// Colour scripts: [lightness, strength, hue]. Two darks and three lights that belong together, tuned by eye.
const scheme = (key, accent, second, shadow, { L = .8, C = .15, dark = .17, glow = null, dawn = null } = {}) => ({ shadow: [dark, .045, shadow], haze: [dark + .15, .055, shadow + 6], key: [L, C, key], accent: [.68, .25, accent], second: [.72, .19, second], glow: glow || [.7, .24, accent], window: [.86, .09, 75], dawn: dawn || [.78, .13, 45] });
export const SCHEMES = {
  sodium: scheme(64, 24, 345, 262, { glow: [.62, .25, 25] }), scarlet: scheme(56, 24, 195, 222, { glow: [.86, .15, 80] }), moonlit: scheme(66, 12, 45, 236, { L: .84, C: .12, dark: .19, glow: [.85, .12, 70] }), violet: scheme(300, 350, 200, 282), teal: scheme(192, 25, 70, 232, { C: .11 }), gold: scheme(84, 52, 350, 300, { L: .85, C: .16 }), rose: scheme(18, 355, 60, 285, { L: .8, C: .12 }), jungle: scheme(150, 30, 85, 200, { C: .13, glow: [.88, .12, 85] }), ice: scheme(225, 262, 190, 256, { L: .88, C: .07 }), acid: scheme(125, 330, 200, 275, { L: .88, C: .2 }), ember: scheme(42, 26, 212, 262, { L: .72, C: .18, dark: .14 }), dusk: scheme(40, 330, 270, 292, { L: .8, C: .13, dark: .22 }),
  sunset: { ...scheme(62, 12, 330, 300, { L: .86, C: .13 }), shadow: [.36, .11, 305], haze: [.60, .135, 38], glow: [.9, .11, 75], dawn: [.80, .16, 52] }, polar: { ...scheme(70, 300, 165, 250, { L: .86, C: .10, dark: .22 }), shadow: [.25, .07, 255], second: [.80, .17, 165], accent: [.68, .20, 300], glow: [.88, .10, 80] }, velvet: scheme(74, 22, 350, 12, { L: .84, C: .12, dark: .13, glow: [.88, .11, 80] }), circuit: scheme(150, 195, 25, 210, { L: .86, C: .17, dark: .13, glow: [.95, .05, 160] }), nightfall: { ...scheme(66, 350, 200, 282, { L: .84, C: .14, dark: .19 }), haze: [.33, .075, 300], glow: [.9, .11, 75] }, sunrise: { ...scheme(66, 12, 330, 288, { L: .86, C: .12, dark: .27 }), haze: [.60, .105, 25], glow: [.92, .10, 70], dawn: [.82, .13, 45] }, petal: { ...scheme(70, 355, 20, 275, { L: .86, C: .075, dark: .21 }), accent: [.78, .13, 355], glow: [.9, .10, 80] }
};

// What the words are about. Each entry pulls towards places, colours and a sign of its own.
const LEXICON = [
  [/\b(night|nights|city|street|streets|road|drive|driving|car|cars|highway|neon|lights?|blinding|downtown|ride|speed)\b|नाइट|ராத்திரி|சாலை/gi, { drive: 1 }, { sodium: 1 }, null], [/\b(blinding|see|eyes?|look|watching|ojos|kann\w*|aankh\w*)\b|கண்|आँख/gi, {}, {}, 'eye'],
  [/\b(sea|ocean|waves?|water|river|swim|drown\w*|boat|mar|agua|moon|kadal|alai|nila\w*|pogathe\w*|samundar|chaand)\b|கடல்|அலை|நிலவ|நீர|வானிலை|समंदर|चाँद/gi, { water: 1 }, { moonlit: 1 }, null], [/\b(moon|nila\w*|chaand|luna)\b|நிலவ|चाँद/gi, {}, {}, 'moon'], [/\b(lotus|thamarai|kamal|pogathe\w*)\b|தாமரை|कमल/gi, {}, {}, 'lotus'],
  [/\b(dance|dancing|party|fiesta|festival|baila\w*|nach\w*|dj|crowd|celebrat\w*|carnival|monica|kuthu|aattam)\b|கூத்த|ஆட்ட|नाच/gi, { festival: 1 }, { scarlet: .6, gold: .2 }, null], [/\b(forest|trees?|garden|flowers?|jungle|leaves|birds?|rose|gabriela|kaadu|poo|malar|phool)\b|காடு|பூ|மலர்|फूल/gi, { garden: 1, forest: .5 }, { petal: 1, jungle: .3 }, 'rose'],
  [/\b(robot|computer|machine|rap|cyber|digital|code|laptop|system|future|matrix)\b/gi, { machine: 1 }, { circuit: 1.2 }, null], [/\b(god|king|queen|crown|boss|throne|legend|immortal\w*)\b/gi, { machine: .2, palace: .2 }, {}, 'crown'], [/\b(gun|kill\w*|fight|war|beast|power|loud|bass|paulo|underground)\b/gi, { stage: 1 }, { ember: .5, acid: .4, violet: .3 }, 'bolt'],
  [/\b(slave|master|monster|devil|mask|theat\w*|sin\w*|puppet|mona|beauty)\b/gi, { velvet: 1.1 }, { velvet: 1.6 }, 'mask'], [/\b(red|fire|burn\w*|blood|hot|flames?|danger|thee)\b|தீ|செவப்ப|आग/gi, {}, { scarlet: .8, ember: .5 }, 'flame'], [/\b(gold|golden|sone|sona|money|diamonds?|rich|pittal|thangam|doll|karats?)\b|தங்க|सोन/gi, { palace: 1.1 }, { gold: 1.8 }, 'diamond'],
  [/\b(love|heart|kiss|touch|baby|darling|kadhal|kaadhal|dil|pyaar|amor|corazon)\b|காதல்|முத்த|இதய|दिल|प्यार/gi, {}, { rose: .4 }, 'heart'], [/\b(cold|ice|snow|winter|alone|lonely|gone|anymore|cry|tears|goodbye|away|miss|used to)\b/gi, { snow: 1 }, { polar: 1.4 }, null], [/\b(anymore|goodbye|broken|used to|leave|left|without)\b/gi, {}, {}, 'broken'],
  [/\b(dreams?|stars?|sky|heaven|space|magic|kanavu)\b|கனவ|வானம்|सपन/gi, { forest: .3, snow: .2 }, { violet: .6 }, 'star'], [/\b(summer|beach|sun|sunset|island|palm|tropic\w*|unforgettable|vibes?|sip|vacation|playa|sol)\b|சூரிய|सूरज/gi, { beach: 1 }, { sunset: 1.4 }, 'sun'], [/\b(rain|storm|thunder|mazhai|baarish|lluvia)\b|மழை|बारिश/gi, { drive: .4, water: .4 }, { teal: .4 }, 'wave']
];
/** taken: how many of the listener's other songs already live in each place, so that a library doesn't share one. */
export function choose(map, info, rnd) {
  const place = Object.fromEntries(Object.keys(SETTINGS).map(k => [k, 0])), col = Object.fromEntries(Object.keys(SCHEMES).map(k => [k, 0])), sign = {}, title = info.title || '', words = info.words || '';
  const many = Math.max(1, words.split(/\s+/).length / 250); for (const [re, p, c, e] of LEXICON) { const a = (title.match(re) || []).length, b = Math.min(6, (words.match(re) || []).length / many), w = a * 1.6 + b * .14; if (!w) continue; for (const k in p) place[k] += p[k] * w; for (const k in c) col[k] += c[k] * w; if (e) sign[e] = (sign[e] || 0) + a * 2 + b * .3; }
  const S = map.sections, D = map.duration, avg = k => S.reduce((a, s) => a + s[k] * (s.end - s.start), 0) / D, e = avg('energy'), drums = avg('drums'), voice = avg('voice'), low = avg('low'), joy = map.key.lean, fast = clamp((map.bpm - 80) / 70);
  const feel = { drive: .35 + .5 * fast + .3 * e - .3 * joy, water: .3 + 1.1 * (1 - e) + .4 * voice - .5 * drums, festival: .25 + .6 * joy + .5 * drums - .2 * low, forest: .35 + .5 * joy * (1 - fast) + .4 * (1 - drums), stage: .2 + .7 * low + .5 * e - .5 * joy, beach: .3 + .5 * joy + .3 * (1 - fast), snow: .25 + .7 * (1 - e) + .4 * (1 - joy), palace: .2 + .4 * joy + .3 * drums, velvet: .15 + .4 * (1 - joy) + .3 * drums, machine: .15 + .5 * fast + .4 * low, garden: .3 + .5 * (1 - e) + .3 * joy };
  for (const k in place) place[k] += (feel[k] || 0) - .9 * (info.taken?.[k] || 0); const best = o => Object.entries(o).map(([k, v]) => [v + rnd() * .3, k]).sort((a, b) => b[0] - a[0])[0][1], id = info.place || best(place);
  // Each place has colours it was made for; the words, the mood and the cover picture choose among them.
  const own = SETTINGS[id].schemes, warm = joy - .5; own.forEach((k, i) => col[k] += .9 - i * .12); col.gold += warm * .5; col.ice -= warm * .5; col.teal -= warm * .4; for (const k in col) if (!own.includes(k)) col[k] -= 9; else col[k] -= 1.1 * (info.taken?.[id + '/' + k] || 0);
  if (info.hues?.length) for (const k of own) { const s = SCHEMES[k], gap = h => Math.min(...[s.key, s.accent, s.shadow].map(c => { const d = Math.abs(c[2] - h * 360) % 360; return Math.min(d, 360 - d); })); col[k] += .9 * (1 - Math.min(...info.hues.map(gap)) / 60); }
  const colour = info.colour || best(col), names = Object.keys(EMBLEMS), emblem = info.emblem || (Object.keys(sign).length ? Object.entries(sign).sort((a, b) => b[1] - a[1])[0][0] : (SETTINGS[id].signs || names)[Math.floor(rnd() * (SETTINGS[id].signs || names).length)]);
  return { id, colour, scheme: SCHEMES[colour], emblem };
}

export const capital = t => /^[\x00-\u024f]+$/.test(t) ? t.toUpperCase() : t;
export const words = info => { const w = `${info.title || ''} ${info.artist || ''}`.replace(/\(.*?\)|\bfeat\.?|\bft\.?|[,&·|]/gi, ' ').split(/\s+/).filter(x => [...x].length > 2 && !/^(the|and|for|you|your|from|with|this|that)$/i.test(x)); return [...new Set(w)].slice(0, 7); };

/** A tunnel from song second a to b, with rings of light on the beat that crowd together as the end comes near. */
function tunnel(F, L, p, { r = 8.6, h = 6.4, hue = HUE.key, kind = KIND.tunnel, power = 120 } = {}) {
  const s0 = F.at(p.a) + AHEAD, s1 = F.at(p.b) + 1.5; for (let s = s0; s < s1; s += 6) L.put('shell', kind, 0, 0, s, [r, h, Math.min(6, s1 - s)], 0, [L.rnd(), hue, 0, 0]); L.put('sheet', KIND.portal, 0, -1, s0, [150, 46, 0], 0, [r / 150, (h + 1) / 46, L.rnd(), 0]); L.mark(s0, s1, 0, 1, 7);
  const half = []; F.map.beats.forEach((t, i) => { half.push(t); const u = F.map.beats[i + 1]; if (u && t > p.a + (p.b - p.a) * .55) half.push((t + u) / 2); });
  L.beats(p.a, p.b, 5, (s, t) => { if (s < s0 + 1 || s > s1 - .5) return; const k = (t - p.a) / (p.b - p.a), q = p.build && k > .6 ? HUE.accent : hue; L.put('shell', KIND.light, 0, 0, s, [r - .12, h - .12, .32], 0, [L.rnd(), q, .8 + k * .8, CHAN.kick]); L.light(0, h - .8, s, { hue: q, power: power * (.8 + k * .7), chan: CHAN.kick, reach: 24, down: .2, size: .01, glow: 0 }); }, half);
}

/** A great bridge: towers, and cables hung with lamps that the beat runs along. */
function span(F, L, p, a, b) {
  const R = L.rnd, n = Math.max(1, Math.round((b - a) / 210)), W = (b - a) / n; for (let k = 0; k < n; k++) { const c = a + W * (k + .5); for (const x of [-11, 11]) { L.put('box', KIND.plain, x, 0, c, [2.2, 62, 3], 0, [R(), .5, 0, 0]); L.put('box', KIND.light, x - Math.sign(x) * 1.15, 4, c - 1.55, [.14, 56, .1], 0, [R(), HUE.accent, .5, CHAN.voice]); } for (const y of [13, 34, 56]) L.put('slab', KIND.plain, 0, y, c, [22, 2.4, 2.4], 0, [R(), .5, 0, 0]); L.light(0, 12, c - 3, { hue: HUE.accent, power: 160, chan: CHAN.kick, reach: 40, down: .3, size: .01, glow: 0 });
    for (const x of [-10.6, 10.6]) for (let s = -W / 2; s < W / 2; s += 5.2) { const u = Math.abs(s) / (W / 2), y = 60 - 53 * Math.sin(Math.min(1, u) * Math.PI / 2) ** .9; L.light(x, y, c + s, { hue: Math.floor(s / 5.2) % 4 ? HUE.key : HUE.second, power: 0, chan: CHAN.kick, size: .34, glow: .9, reach: 1 }); if (Math.round(s / 5.2) % 2) L.put('box', KIND.plain, x, .8, c + s, [.09, y - .8, .09], 0, [R(), .9, 0, 0]); } }
}

const drive = {
  schemes: ['sodium', 'violet', 'teal', 'acid', 'scarlet'], type: { font: 'narrow', style: 0, caps: true, up: .30 }, swarm: { y: 64, size: 34, at: 250 }, signs: ['eye', 'bolt', 'star'],
  pace: [12, 38], bends: [46, 5], fog: .0042, sky: 0, ground: 0, rain: .6, exposure: .92, haze: .0007, moon: { k: 0 }, hero: { kind: 'car', x: -2.1, roam: 1.1 },
  shots: {
    first: { h: 26, d: 34, x: 7, tilt: .1, fov: 58 }, start: [{ h: 2.2, d: 8.5, x: -.6, tilt: .015, fov: 64 }], open: [{ h: 11, d: 22, x: 2.5, tilt: .1, fov: 62 }, { h: .95, d: 5.6, x: 1.4, tilt: .05, fov: 62 }], street: [{ h: 1.75, d: 7.4, x: -.9, tilt: .035, fov: 66 }, { h: .85, d: 5.4, x: 1.2, tilt: .06, fov: 68 }, { h: 3.6, d: 10, x: -.2, tilt: .06, fov: 64 }],
    peak: [{ h: 1.35, d: 6.4, x: -.4, tilt: .075, fov: 74 }, { h: .72, d: 4.9, x: 1.3, tilt: .09, fov: 76 }, { h: 6.4, d: 12, x: 1.6, tilt: .11, fov: 72 }, { h: 1.6, d: 7.6, x: 2.9, tilt: .075, fov: 74 }], inside: [{ h: 1.5, d: 6.6, x: -.6, tilt: .03, fov: 70 }], under: [{ h: 1.4, d: 6.4, x: -.6, tilt: .03, fov: 68 }], end: [{ h: 2, d: 9, x: -.5, tilt: .03, fov: 60 }, { h: 16, d: 36, x: 3, tilt: .13, fov: 56 }]
  },
  build(F, L) {
    const R = L.rnd, rects = F.signs, end = L.length;
    for (const p of F.places) {
      const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), closed = p.kind === 'inside'; if (p.kind === 'open' || p.kind === 'start' || p.kind === 'end' || (p.kind === 'peak' || p.kind === 'street') && p.look % 3 === 1 && p.b - p.a > 9) L.mark(a + 20, b, 1, 1, 30); if (p.kind === 'peak') L.mark(a, b, 2, p.e, 20);
      if (closed) { tunnel(F, L, p); continue; } if (p.kind === 'under') { const s0 = a + AHEAD, d = Math.max(9, b - a - 2); L.put('slab', KIND.plain, 0, 6.6, s0 + d / 2, [70, 2.2, d], 0, [R(), .5, 0, 0]); for (const x of [-10.5, 10.5]) L.put('box', KIND.plain, x, 0, s0 + d / 2, [1.4, 6.6, d * .9], 0, [R(), .5, 0, 0]); L.mark(s0, s0 + d, 0, .8, 5); continue; }
      const wide = p.kind === 'open' || p.kind === 'start' || p.kind === 'end', bridge = p.span = (p.kind === 'peak' || p.kind === 'street') && p.look % 3 === 1 && p.b - p.a > 9, open = wide || bridge, peak = p.kind === 'peak' && !bridge;
      if (bridge) span(F, L, p, a, b);
      L.beats(p.a, p.b, open ? 24 : 15, (s, t, n) => { const both = peak || open && n % 4 === 0; for (const side of both ? [-1, 1] : [n % 2 ? 1 : -1]) { L.put('lamp', KIND.lamp, side * 9.4, 0, s, [1, 1, 1], side > 0 ? 0 : Math.PI, [R(), HUE.key, 1, CHAN.kick]); L.light(side * 6.85, 8.3, s, { hue: HUE.key, power: 74, chan: CHAN.kick, reach: 34, down: .95, size: .5 }); } });
      // Over the road on every other bar when it is loud: a gantry with the song's own name on it.
      if (!bridge && (peak || p.kind === 'street')) L.beats(p.a + .1, p.b, peak ? 95 : 170, (s, t, n) => { L.put('slab', KIND.plain, 0, 7.6, s + .3, [21, .35, .35], 0, [R(), .3, 0, 0]); L.put('slab', KIND.plain, 0, 9.9, s + .3, [21, .3, .3], 0, [R(), .3, 0, 0]); for (const x of [-10.4, 10.4]) L.put('box', KIND.plain, x, 0, s + .3, [.4, 10, .4], 0, [R(), .3, 0, 0]); if (rects.length) { const r = rects[n % 2 ? 1 + Math.floor(R() * (rects.length - 1)) : 0] || rects[0], h = Math.min(2.6, 17 / r.a), hue = n % 2 ? HUE.accent : HUE.second; L.put('sheet', KIND.sign, 0, 8.85 - h / 2, s, [h * r.a, h, hue + .001], 0, [r.u0, r.v0, r.u1, r.v1]); L.light(0, 8, s - 1.2, { hue, power: 46, chan: CHAN.snare, reach: 26, down: .3, size: .01, glow: 0 }); } }, F.map.bars);
      if (peak) L.beats(p.a, p.b, 60, (s, t, n) => { const x = (n % 2 ? 1 : -1) * (30 + R() * 30); L.beam(x, 20 + R() * 40, s + 70, 150, 9, n % 3 ? HUE.key : HUE.accent, CHAN.kick, 0); }, F.map.bars);
      if (open) for (let s = a + 10; s < b; s += 4) for (const x of [-8.5, 8.5]) { L.put('slab', KIND.plain, x, .55, s, [.1, .32, 4.02], 0, [.5, .9, 0, 0]); L.put('box', KIND.plain, x, 0, s, [.12, .6, .12], 0, [.5, .6, 0, 0]); }
    }
    // Two walls of city, set back where the song is open.
    for (const side of [-1, 1]) for (const row of [0, 1, 2]) for (let s = -20; s < end;) {
      const p = F.placeAt(F.timeAt(s)), open = p.kind === 'open' || p.kind === 'start' || p.kind === 'end' || p.span || s > F.length, peak = p.kind === 'peak', len = (row ? 26 : 15) + R() * (row ? 34 : 17), c = s + len / 2; s += len + (R() < .16 ? 9 + R() * 8 : .4); if (open && row < 2) continue; if (p.kind === 'inside' || p.kind === 'under' && row === 0) continue;
      const near = [15 + R() * 3, 44 + R() * 22, open ? 190 + R() * 190 : 110 + R() * 90][row], w = [16 + R() * 10, 24 + R() * 14, 34 + R() * 26][row], tall = peak ? [mix(16, 62, R() ** 1.6), mix(40, 130, R()), mix(70, 190, R())][row] : [mix(9, 26, R()), mix(22, 70, R()), mix(26, 120, R() ** 2)][row];
      L.put('box', KIND.facade, side * (near + w / 2), 0, c, [w, tall, len], 0, [R(), Math.floor(R() * 3), peak ? .36 : .2, row]);
      if (row === 0 && rects.length > 1 && R() < (peak ? .95 : .4)) { const r = rects[1 + Math.floor(R() * (rects.length - 1))], hue = [HUE.accent, HUE.second, HUE.key][Math.floor(R() * 2.6)], h = Math.min(tall - 6, 5 + R() * 7), y = 4.4 + R() * Math.max(0, Math.min(9, tall - h - 5)), wd = r.stack ? h * r.a : h / r.a, x = side * (near - .4 - wd / 2), at = c - len / 2 - .3; L.put('sheet', KIND.sign, x, y, at, [wd, h, hue + (r.stack ? 20.001 : 10.001)], 0, [r.u0, r.v0, r.u1, r.v1]); L.light(side * (near - 1.6), y + h / 2, at - 1, { hue, power: 40, chan: R() < .5 ? CHAN.voice : CHAN.snare, reach: 20, down: 0, size: .01, glow: 0 }); }
    }
    // Cars that meet you on the snare.
    let last = -9; for (const t of F.map.snareTimes) { const p = F.placeAt(t); if (p.kind === 'inside' || p.e < .3 || t - last < (p.kind === 'peak' ? .9 : 1.9)) continue; last = t; L.traffic.push({ t, x: R() < .6 ? 3.4 : 6.1, v: 11 + R() * 8, seed: R(), dir: -1 }); if (R() < .3) L.traffic.push({ t: t + .2, x: -5.9, v: -7, seed: R(), dir: 1 }); }
  }
};

drive.bits = [[0, 1400, (v, f, F) => v.place.kind === 'inside' ? 0 : .35 + .65 * v.e]];
drive.act = (stage, F, v, f, t, more) => {
  const h = v.hero, lean = Math.cos(t * .27 + 1) * .03; stage.movers.push({ mesh: 'car', d: [h.x, 0, h.s, lean, 1, 1, 1, KIND.car, 0, 0, 0, 1] }); const tail = 4 + 12 * f.voice + 5 * f.kick; more.push({ x: h.x, y: .8, s: h.s - 2.7, power: tail, chan: 0, reach: 13, down: 0, hue: HUE.glow, seed: 0 }); more.push({ x: h.x, y: .7, s: h.s + 6, power: 26, chan: 0, reach: 22, down: 0, hue: HUE.window, seed: 0 });
  for (const x of [-.72, .72]) stage.flares.push([h.x + x, .74, h.s - 2.35, .16, HUE.glow, 0, 0, .5 + 1.3 * f.voice + .7 * f.kick]);
  const T = F.land.traffic; let i = F.ti || 0; while (i > 0 && T[i - 1].t > t - 2) i--; while (i < T.length && T[i].t < t - 2) i++; F.ti = i;
  for (; i < T.length && T[i].t < t + 14; i++) { const c = T[i], s = F.at(c.t) + AHEAD + (c.t - t) * c.v; if (s < v.s - 14 || s > v.s + 420) continue; const back = c.dir < 0; stage.movers.push({ mesh: 'car', d: [c.x, 0, s, back ? Math.PI : 0, 1, 1, 1, KIND.car, c.seed, 0, 0, 0] }); const z = s + (back ? -2.3 : -2.35); for (const x of [-.75, .75]) stage.flares.push([c.x + x, back ? .62 : .74, z, back ? .30 : .12, back ? HUE.window : HUE.accent, 0, 0, back ? 2.4 : .7]); if (back) more.push({ x: c.x, y: .7, s: s - 4, power: 46, chan: 0, reach: 22, down: 0, hue: HUE.window, seed: 0 }); }
};


// ── Night water: a small boat, a temple the sea has taken, and lanterns ──
const water = {
  schemes: ['moonlit', 'teal', 'rose', 'ice'], type: { font: 'serif', style: 1, up: .22, ink: [.62, .80, 1.05], rim: 0 }, swarm: { y: 66, size: 32, at: 240 }, signs: ['lotus', 'moon', 'wave'],
  pace: [3.6, 15], bends: [30, 0], fog: .0046, fogH: 26, sky: 1, ground: 1, rain: 0, exposure: 1.1, haze: .0004, far: 520, moon: { at: [-.2, .235, 1], r: .062, k: .2, c: [.72, .86, 1] }, hero: { kind: 'boat', x: 0, roam: 1.4 },
  shots: { first: { h: 7, d: 24, x: 4, tilt: .06, fov: 52 }, start: [{ h: 1.5, d: 13, x: 1.6, tilt: .045, fov: 56 }], open: [{ h: .8, d: 9, x: 2.2, tilt: .07, fov: 58 }, { h: 9, d: 26, x: -3, tilt: .08, fov: 56 }], street: [{ h: 1.6, d: 10, x: -1.8, tilt: .06, fov: 62 }, { h: .7, d: 7.4, x: 2.1, tilt: .08, fov: 64 }, { h: 4, d: 15, x: 1, tilt: .07, fov: 60 }], peak: [{ h: 1.1, d: 9, x: 1.4, tilt: .13, fov: 72 }, { h: 6, d: 17, x: -2, tilt: .12, fov: 68 }, { h: .7, d: 7.6, x: -1.9, tilt: .14, fov: 74 }], inside: [{ h: 1.3, d: 9, x: .9, tilt: .05, fov: 64 }], under: [{ h: 1.2, d: 9, x: .9, tilt: .05, fov: 62 }], end: [{ h: 2, d: 15, x: -1, tilt: .06, fov: 54 }, { h: 12, d: 34, x: 3, tilt: .08, fov: 50 }] },
  build(F, L) {
    const R = L.rnd, end = L.length; const lamp = (x, y, s, k = 1, g = 1) => { L.put('lantern', KIND.lantern, x, y, s, [k, k, k], R() * 6, [R(), R() < .16 ? HUE.accent : HUE.key, g, R() < .5 ? CHAN.kick : CHAN.voice]); };
    for (const p of F.places) {
      const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak'; if (peak) L.mark(a, b, 2, p.e, 14); if (p.kind === 'inside') { cave(F, L, p); continue; } if (p.kind === 'under') { for (const x of [-1, 1]) L.put('rock', KIND.rock, x * 11, -2, (a + b) / 2 + AHEAD, [15, 15, 12], R() * 6, [R(), 0, 0, 0]); L.put('rock', KIND.rock, 0, 6.4, (a + b) / 2 + AHEAD, [30, 7, 11], 0, [R(), 0, 0, 0]); continue; }
      // One lantern to a beat, close enough to touch.
      L.beats(p.a, p.b, peak ? 4.5 : p.kind === 'street' ? 6 : 9, (s, t, n) => { const side = n % 2 ? 1 : -1, x = side * (3.2 + R() * 2.2); lamp(x, .5, s, .8 + R() * .35, 1.25); L.light(x, .75, s, { hue: HUE.key, power: 22, chan: CHAN.kick, reach: 15, down: 0, size: .42, glow: .8 }); });
      const crowd = peak ? 1.5 : p.kind === 'street' ? .5 : .22; for (let s = a; s < b; s += 1 / crowd) { const far = 7 + R() ** 1.7 * 70, side = R() < .5 ? -1 : 1; lamp(side * far, .45, s, .7 + R() * .5, 1); if (R() < .6) L.light(side * far, .7, s, { hue: HUE.key, power: 0, chan: CHAN.kick, reach: 1, size: .5, glow: .55 }); }
      // In the chorus the lanterns let go of the water.
      if (peak) for (let s = a; s < b + 60; s += .42) { const r = R(), x = (R() - .5) * 2 * (6 + 70 * R()), y = 3 + 46 * r ** 1.4; if (Math.abs(x) < 4 && y < 7) continue; const k = .9 + R() * .7; lamp(x, y, s, k, 1.5); L.light(x, y, s, { hue: R() < .13 ? HUE.accent : HUE.key, power: Math.abs(x) < 12 && y < 9 ? 16 : 0, chan: CHAN.kick, reach: 13, down: 0, size: .7 * k, glow: .7 }); }
      // Pillars of the drowned temple stand on the bars.
      if (p.kind === 'street' || peak) L.beats(p.a, p.b, peak ? 17 : 21, (s, t, n) => { const gate = n % 4 === 0, h = gate ? 9.5 : 5 + R() * 4, w = gate ? 7.6 : 7 + R() * 1.4; for (const x of [-w, w]) { if (!gate && R() < .2) continue; pillar(L, x, s, gate ? h : h * (.6 + R() * .5), 1.15, !gate && R() < .4); L.light(x - Math.sign(x) * 1.2, 1.4, s - 1.1, { hue: n % 3 ? HUE.key : HUE.accent, power: 30, chan: CHAN.snare, reach: 17, down: 0, size: .25, glow: .7 }); } if (gate) { L.put('slab', KIND.stone, 0, h, s, [w * 2 + 3.4, 1.1, 2.1], 0, [R(), 0, 0, 0]); L.put('slab', KIND.stone, 0, h + 1.1, s, [w * 2 + 1.6, .7, 1.6], 0, [R(), 0, 0, 0]); for (let i = -3; i <= 3; i++) { lamp(i * 2, h - 1.2 - .25 * Math.abs(i), s, .55, 1.6); } L.light(0, h - 1.3, s, { hue: HUE.key, power: 70, chan: CHAN.snare, reach: 24, down: .2, size: .01, glow: 0 }); } });
    }
    for (const side of [-1, 1]) { for (let s = 0; s < end; s += 9 + R() * 26) { const p = F.placeAt(F.timeAt(s)), k = 2 + R() ** 2 * 9; if (p.kind === 'inside') continue; L.put('rock', KIND.rock, side * (13 + k + R() * 50), -k * .35, s, [k * 1.5, k * (1 + R()), k * 1.4], R() * 6, [R(), 0, 0, 0]); } for (let s = 60 + R() * 90; s < end; s += 170 + R() * 160) tower(L, side * (75 + R() * 90), s, 26 + R() * 26); }
  },
  bits: [[1, 420, (v, f) => .25 + .6 * v.e]],
  act(stage, F, v, f, t, more) { const h = v.hero, y = .12 + Math.sin(t * 1.3) * .05, k = .7 + .9 * f.voice; stage.movers.push({ mesh: 'boat', d: [h.x, y, h.s, Math.cos(t * .27 + 1) * .1, 1, 1, 1, KIND.boat, .3, HUE.glow, 1, 0] }); more.push({ x: h.x, y: y + 1.75, s: h.s - 1.5, power: 26 * k, chan: 0, reach: 20, down: 0, hue: HUE.glow, seed: 0 }); stage.flares.push([h.x, y + 1.78, h.s - 1.55, .5, HUE.glow, 0, 0, 1.1 * k]); }
};
function pillar(L, x, s, h, r, broken) { const R = L.rnd; L.put('box', KIND.stone, x, -1, s, [r * 2.1, 1.8, r * 2.1], 0, [R(), 0, 0, 0]); L.put('column', KIND.stone, x, .7, s, [r * 1.5, h - .7, r * 1.5], broken ? R() : 0, [R(), 0, 0, 0]); if (!broken) { L.put('box', KIND.stone, x, h - .9, s, [r * 2, .5, r * 2], 0, [R(), 0, 0, 0]); L.put('box', KIND.stone, x, h - .45, s, [r * 2.6, .5, r * 2.6], 0, [R(), 0, 0, 0]); } L.put('box', KIND.stone, x, h * .42, s, [r * 1.8, .7, r * 1.8], .78, [R(), 0, 0, 0]); }
// A stepped temple tower, a lamp on every ledge.
function tower(L, x, s, h) { const R = L.rnd, n = 7; let w = h * .52, y = 0; for (let i = 0; i < n; i++) { const g = h / n * (1.15 - i * .05); L.put('box', KIND.stone, x, y, s, [w, g * .82, w * .7], 0, [R(), 0, 0, 0]); L.put('box', KIND.stone, x, y + g * .8, s, [w * 1.07, g * .2, w * .77], 0, [R(), 0, 0, 0]); for (let k = 0; k <= 4; k++) if (R() < .42) L.light(x + (k / 4 - .5) * w, y + g * .5, s - w * .36, { hue: HUE.key, power: 0, chan: CHAN.level, reach: 1, size: .5, glow: .7 }); y += g; w *= .82; } L.put('ball', KIND.stone, x, y + w * .1, s, [w * .5, w * .3, w * .35], 0, [R(), 0, 0, 0]); }
// A cave in the sea wall. It glows along the waterline, and lanterns hang where the beats are.
function cave(F, L, p) {
  const R = L.rnd, s0 = F.at(p.a) + AHEAD, s1 = F.at(p.b) + 1.5, r = 8.4, h = 8.2; for (let s = s0; s < s1; s += 4) L.put('shell', KIND.cave, 0, -.6, s, [r, h, Math.min(4, s1 - s)], 0, [R(), 0, 0, 0]); L.put('sheet', KIND.portal, 0, -1.6, s0, [230, 60, 0], 0, [r / 230, (h + 1) / 60, R(), 1]); L.mark(s0, s1, 0, 1, 5); const half = []; F.map.beats.forEach((t, i) => { half.push(t); const u = F.map.beats[i + 1]; if (u && t > p.a + (p.b - p.a) * .5) half.push((t + u) / 2); });
  L.beats(p.a, p.b, 2.6, (s, t, n) => { if (s > s1 - 1 || s < s0) return; const x = (n % 2 ? 1 : -1) * (2.4 + R() * 2.6), y = 4 + R() * 1.8; L.put('lantern', KIND.lantern, x, y, s, [.7, .7, .7], R() * 6, [R(), n % 5 ? HUE.key : HUE.accent, 1.8, CHAN.kick]); L.light(x, y, s, { hue: n % 5 ? HUE.key : HUE.accent, power: 46, chan: CHAN.kick, reach: 19, down: 0, size: .4, glow: .7 }); }, half);
}

// ── A festival street: arches of coloured bulbs, garlands on the beat, a crowd, and fireworks when it peaks ──
const festival = {
  schemes: ['scarlet', 'gold', 'rose', 'violet'], type: { font: 'round', style: 2, up: .34 }, swarm: { y: 58, size: 26, at: 210 }, signs: ['flower', 'star', 'sun', 'heart'],
  pace: [5, 19], bends: [26, 2.4], fog: .0048, sky: 1, ground: 2, rain: .3, exposure: 1.2, haze: .0005, far: 460, moon: { k: 0 }, hero: { kind: 'spark', x: 0, y: 2.6, roam: 2.2 },
  shots: { first: { h: 13, d: 22, x: 2, tilt: .08, fov: 58 }, start: [{ h: 2.2, d: 11, x: .8, tilt: .07, fov: 62 }], open: [{ h: 1.5, d: 10, x: 1.6, tilt: .08, fov: 62 }, { h: 7.4, d: 18, x: -1.5, tilt: .06, fov: 60 }], street: [{ h: 1.8, d: 10, x: -1.2, tilt: .09, fov: 66 }, { h: 1, d: 8, x: 1.9, tilt: .12, fov: 68 }, { h: 4.6, d: 14, x: 0, tilt: .07, fov: 66 }], peak: [{ h: 1.4, d: 10, x: .6, tilt: .14, fov: 76 }, { h: 5.2, d: 14, x: -1.4, tilt: .12, fov: 74 }, { h: .8, d: 8, x: -2, tilt: .16, fov: 78 }], inside: [{ h: 1.6, d: 9, x: .4, tilt: .06, fov: 68 }], under: [{ h: 1.6, d: 9, x: .4, tilt: .05, fov: 66 }], end: [{ h: 2.4, d: 13, x: -.6, tilt: .09, fov: 60 }, { h: 14, d: 26, x: 2, tilt: .07, fov: 56 }] },
  build(F, L) {
    const R = L.rnd, rects = F.flat, end = L.length; const design = Math.floor(R() * 5);
    for (const p of F.places) {
      const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak', calm = p.kind === 'open' || p.kind === 'start' || p.kind === 'end'; if (peak) L.mark(a, b, 2, p.e, 14);
      if (p.kind === 'inside' || p.kind === 'under') { // a covered lane of cloth and lamps
        tunnel(F, L, p, { r: 7, h: 6, kind: KIND.cloth, power: 70 }); continue; }
      L.beats(p.a, p.b, peak ? 3.2 : 6, (s, t, n) => { const y = 6 + (n % 3) * .8, sag = 1.3 + R(), m = 17, h = [HUE.key, HUE.accent, HUE.key, HUE.second][n % 4]; for (let i = 0; i <= m; i++) { const u = i / m * 2 - 1, lit = i === 5 || i === 12; L.light(u * 8.6, y - sag * (1 - u * u), s + u * (n % 2 ? 2.4 : -2.4), { hue: lit ? HUE.key : i % 4 === 3 ? HUE.window : h, power: lit ? (peak ? 44 : 60) : 0, chan: CHAN.kick, reach: 17, down: .1, size: .17, glow: 1.5 }); } for (const x of [-8.7, 8.7]) L.put('box', KIND.plain, x, 0, s, [.14, y + .4, .14], 0, [R(), .5, 0, 0]); });
      if (peak) for (const side of [-1, 1]) for (let s = a + 5; s < b; s += 7.6) L.put('sheet', KIND.arcade, side * 8.1, 0, s + 3.8, [7.6, 8.2, 0], side * Math.PI / 2, [design, 1, Math.floor(s / 7.6), 0]);
      L.beats(p.a + .05, p.b, peak ? 26 : 46, (s, t, n) => { const w = 24, h = 17; L.put('sheet', KIND.arch, 0, 0, s, [w, h, 0], 0, [design + n % 2 * .5, peak ? 1 : calm ? .35 : .6, n, 0]); for (const x of [-7.5, 7.5]) L.light(x, 6, s - 2, { hue: n % 2 ? HUE.accent : HUE.key, power: 90, chan: CHAN.kick, reach: 26, down: 0, size: .01, glow: 0 }); L.light(0, 12, s - 2, { hue: HUE.second, power: 60, chan: CHAN.snare, reach: 26, down: 0, size: .01, glow: 0 }); if (rects.length) { const r = rects[n % rects.length], g = Math.min(1.9, 9 / r.a); L.put('sheet', KIND.sign, 0, 7.5, s - .4, [g * r.a, g, (n % 2 ? HUE.second : HUE.accent) + .001], 0, [r.u0, r.v0, r.u1, r.v1]); } }, F.map.bars);
      if (!calm) for (const side of [-1, 1]) for (let s = a; s < b; s += peak ? .62 : 1.7) { const row = R(); L.put('sheet', KIND.crowd, side * (3.7 + row * 3.4), 0, s + R(), [1.3, 1.95 + R() * .35, 0], (R() - .5) * .8 + side * .5, [R(), side, peak ? 1 : .35, 0]); }
      if (peak) L.beats(p.a, p.b, 42, (s, t, n) => { for (const side of [-1, 1]) L.beam(side * 9.5, .4, s, 60, 4.2, n % 2 ? HUE.accent : HUE.second, CHAN.kick, side * -.3); }, F.map.bars);
      if (peak) rockets(F, L, p);
    }
    for (const side of [-1, 1]) for (const row of [0, 1]) for (let s = -10; s < end;) { const len = 7 + R() * 9, c = s + len / 2, w = 9 + R() * 5, p = F.placeAt(F.timeAt(s)); s += len + (R() < .1 ? 6 : .1); if (p.kind === 'inside') continue; L.put('box', KIND.facade, side * ((row ? 30 + R() * 14 : p.kind === 'peak' ? 15 + R() * 3 : 10.6 + R() * 1.2) + w / 2), 0, c, [w, row ? 10 + R() * 16 : 5.5 + R() * 6.5, len], 0, [R(), Math.floor(R() * 3), .42, row]); }
  },
  bits: [[2, 900, (v, f) => clamp(v.e * 2 - .8)], [3, 300, (v) => .35 * v.e]],
  act(stage, F, v, f, t, more) { spark(stage, F, v, f, t, more); fire(stage, F, v, t); }
};

/** The one light that is with you from the first bar to the last. It sings with the voice and draws a line through the air. */
function spark(stage, F, v, f, t, more) { const K = F.set.hero, at = u => { const s = F.at(u) + (v.hero.s - v.s), x = Math.sin(u * .9) * K.roam * .7 + Math.sin(u * .37 + 2) * K.roam * .5, y = K.y + Math.sin(u * 1.3 + 1) * .7 + Math.sin(u * .53) * .5; return [x, y, s]; }, p = at(t), k = .8 + 1.5 * f.voice; more.push({ x: p[0], y: p[1], s: p[2], power: 26 * k, chan: 0, reach: 22, down: 0, hue: HUE.glow, seed: 0 }); stage.flares.push([p[0], p[1], p[2], .5, HUE.glow, 0, 0, 1.6 * k]); for (let i = 1; i < 150; i++) { const q = at(t - i * .004), w = 1 - i / 150; stage.flares.push([q[0], q[1] - i * .0016, q[2], .05 + .10 * w, HUE.glow, 0, 0, .24 * w * w * k]); } }
/** Fireworks on the snare. */
function rockets(F, L, p) { const R = L.rnd; let last = -9; for (const t of [p.a, ...F.map.snareTimes.filter(t => t >= p.a && t < p.b)]) { if (t - last < .85) continue; last = t; const big = t === p.a && p.drop; for (let k = 0; k < (big ? 4 : 1); k++) L.rockets.push({ t: t + k * .12, x: (R() - .5) * 80, y: 34 + R() * 30, ahead: 95 + R() * 60, hue: Math.floor(R() * 3), size: (big ? 24 : 15) + R() * 9, seed: R() }); } }
function fire(stage, F, v, t) { const A = F.land.rockets; for (const r of A) { if (r.t > t) break; const age = t - r.t; if (age > 2.6) continue; const s = F.at(r.t) + r.ahead; stage.bursts.push({ u: { uAt: [r.x, r.y, s, r.seed], uInk: stage.colour(r.hue), uRim: stage.colour((r.hue + 1) % 3), uAge: age, uSizeR: r.size } }); } }

// ── A forest at night that lights up where the music touches it ──
const forest = {
  schemes: ['jungle', 'violet', 'teal', 'dusk'], type: { font: 'serif', style: 3, up: .24, drift: true }, swarm: { y: 50, size: 26, at: 200 }, signs: ['bird', 'moon', 'star'],
  pace: [5, 21], bends: [34, 2.6], fog: .0075, fogH: 24, sky: 1, ground: 3, rain: 0, exposure: 1.3, haze: .0007, far: 300, moon: { at: [.25, .34, 1], r: .05, k: .22, c: [.8, .95, .95] }, hero: { kind: 'spark', x: 0, y: 1.7, roam: 1.8 },
  shots: { first: { h: 12, d: 20, x: 2, tilt: .04, fov: 56 }, start: [{ h: 1.5, d: 9, x: .8, tilt: .07, fov: 60 }], open: [{ h: .9, d: 7.5, x: 1.2, tilt: .1, fov: 60 }, { h: 5, d: 15, x: -1.5, tilt: .05, fov: 58 }], street: [{ h: 1.4, d: 8.4, x: -.9, tilt: .09, fov: 66 }, { h: .7, d: 6.6, x: 1.2, tilt: .12, fov: 68 }], peak: [{ h: 1.2, d: 8, x: .5, tilt: .13, fov: 76 }, { h: 3.6, d: 12, x: -1, tilt: .12, fov: 74 }, { h: .7, d: 6.8, x: -1.3, tilt: .14, fov: 78 }], inside: [{ h: 1.3, d: 8, x: .3, tilt: .06, fov: 68 }], under: [{ h: 1.3, d: 8, x: .3, tilt: .06, fov: 66 }], end: [{ h: 2, d: 11, x: -.5, tilt: .08, fov: 58 }] },
  build(F, L) {
    const R = L.rnd, end = L.length;
    for (const p of F.places) { const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak'; if (peak) L.mark(a, b, 2, p.e, 14); if (p.kind === 'inside') { cave(F, L, p); continue; }
      L.beats(p.a, p.b, peak ? 6 : 8, (s, t, n) => { const x = (n % 2 ? 1 : -1) * (3.3 + R() * 1.6), h = [HUE.key, HUE.key, HUE.accent][n % 3]; for (let k = 0; k < 4; k++) { const g = .16 + R() * .28; L.put('ball', KIND.lantern, x + (R() - .5) * 1.3, .1 + g * .5, s + (R() - .5) * 1.2, [g, g * .7, g], 0, [R(), h, 1.6, CHAN.kick]); } L.light(x, .7, s, { hue: h, power: 30, chan: CHAN.kick, reach: 16, down: 0, size: .6, glow: .5 }); });
      const step = peak ? .55 : 1.5; for (let s = a; s < b; s += step) { const x = (R() < .5 ? -1 : 1) * (4 + R() * 22), y = 2.5 + R() * 11; L.light(x, y, s, { hue: R() < .25 ? HUE.accent : R() < .3 ? HUE.second : HUE.key, power: 0, chan: peak ? CHAN.band : CHAN.voice, reach: 1, size: .2 + R() * .25, glow: peak ? 1.4 : .5 }); }
      L.beats(p.a, p.b, 38, (s, t, n) => L.beam((n % 2 ? 1 : -1) * (6 + R() * 6), 26, s + 12, -30, 4.5, peak ? HUE.accent : HUE.haze, CHAN.voice, 0), F.map.bars);
    }
    for (const side of [-1, 1]) for (let s = -20; s < end; s += 2.1 + R() * 2.6) { const x = 4.8 + R() ** 1.5 * 40, h = 11 + R() * 13, p = F.placeAt(F.timeAt(s)); if (p.kind === 'inside') continue; L.put('tree', KIND.tree, side * x, -.3, s, [h, h, h], R() * 6.3, [R(), 0, 0, 0]); if (R() < .3) { const k = .8 + R() * 2; L.put('rock', KIND.rock, side * (4.6 + R() * 7), -k * .25, s, [k * 1.1, k * .6, k], R() * 6, [R(), 0, 0, 0]); } }
  },
  bits: [[1, 900, (v) => .35 + .65 * v.e]],
  act(stage, F, v, f, t, more) { spark(stage, F, v, f, t, more); }
};

// ── Under the city: concrete, wet floor, tubes of light that hit with the drums ──
const stage = {
  schemes: ['ember', 'violet', 'acid', 'ice'], type: { font: 'narrow', style: 4, caps: true, by: 'word', up: .18 }, swarm: { y: 6.8, size: 5, at: 50, scale: .12 }, signs: ['bolt', 'flame', 'sun'],
  pace: [7, 27], bends: [26, 0], fog: .0062, fogH: 60, sky: 0, ground: 2, rain: .1, exposure: 1, haze: .0005, far: 420, moon: { k: 0 }, hero: { kind: 'spark', x: 0, y: 2.1, roam: 2 },
  shots: { first: { h: 6, d: 18, x: 2, tilt: .03, fov: 58 }, start: [{ h: 1.8, d: 10, x: .8, tilt: .05, fov: 62 }], open: [{ h: 1, d: 8, x: 1.6, tilt: .08, fov: 62 }], street: [{ h: 1.6, d: 9, x: -1, tilt: .06, fov: 68 }, { h: .8, d: 7, x: 1.6, tilt: .1, fov: 70 }], peak: [{ h: 1.2, d: 8, x: .5, tilt: .08, fov: 78 }, { h: 4, d: 12, x: -1.2, tilt: .04, fov: 76 }, { h: .7, d: 7, x: -1.8, tilt: .12, fov: 80 }], inside: [{ h: 1.5, d: 8, x: .4, tilt: .04, fov: 70 }], under: [{ h: 1.5, d: 8, x: .4, tilt: .04, fov: 68 }], end: [{ h: 2, d: 12, x: -.6, tilt: .05, fov: 60 }] },
  build(F, L) {
    const R = L.rnd, end = L.length, rects = F.flat;
    for (const p of F.places) { const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak', calm = p.kind === 'open' || p.kind === 'start' || p.kind === 'end'; if (peak) L.mark(a, b, 2, p.e, 14); if (p.kind === 'inside') { tunnel(F, L, p, { r: 6.4, h: 5.4, hue: HUE.accent, power: 90 }); continue; } const H = peak ? 15 : 9.5, wide = peak ? 11 : 8.4;
      for (let s = a; s < b; s += 24) L.put('slab', KIND.plain, 0, H, s + 12, [wide * 2 + 60, 1.4, 24.2], 0, [R(), .4, 0, 0]);
      L.beats(p.a, p.b, peak ? 7 : 10, (s, t, n) => { for (const x of [-wide, wide]) { L.put('box', KIND.plain, x + Math.sign(x) * .9, 0, s, [1.5, H, 1.5], 0, [R(), .5, 0, 0]); L.put('box', KIND.light, x - Math.sign(x) * .02, .6, s - .5, [.13, H - 1.4, .13], 0, [R(), n % 4 === 3 ? HUE.accent : HUE.key, calm ? .5 : 1, n % 2 ? CHAN.snare : CHAN.kick]); L.light(x - Math.sign(x) * .7, H * .45, s - .6, { hue: n % 4 === 3 ? HUE.accent : HUE.key, power: calm ? 40 : 84, chan: n % 2 ? CHAN.snare : CHAN.kick, reach: 24, down: 0, size: .01, glow: 0 }); } L.put('slab', KIND.plain, 0, H - .9, s, [wide * 2 + 2, .7, .7], 0, [R(), .5, 0, 0]); if (!calm && n % 2 === 0) L.put('slab', KIND.light, 0, H - 1.06, s, [wide * 1.7, .12, .16], 0, [R(), HUE.second, .8, CHAN.snare]); });
      if (peak) L.beats(p.a, p.b, 30, (s, t, n) => { for (const x of [-6, 0, 6]) L.beam(x, H - 1.2, s, -(H - 1.4), 2.2, n % 2 ? HUE.accent : HUE.key, CHAN.kick, 0); }, F.map.bars);
      if (!calm && rects.length) L.beats(p.a + .02, p.b, 52, (s, t, n) => { const r = rects[n % rects.length], g = Math.min(4.2, (wide * 1.8) / r.a); L.put('sheet', KIND.sign, 0, H - 2.2 - g, s, [g * r.a, g, (n % 2 ? HUE.accent : HUE.second) + .001], 0, [r.u0, r.v0, r.u1, r.v1]); L.light(0, H - 4, s - 2, { hue: n % 2 ? HUE.accent : HUE.second, power: 80, chan: CHAN.snare, reach: 24, down: 0, size: .01, glow: 0 }); }, F.map.bars);
      for (const side of [-1, 1]) for (let s = a; s < b; s += 14) L.put('box', KIND.screen, side * (wide + 9), 0, s + 7, [6, H, 13.6], 0, [R(), Math.floor(R() * 3), peak ? 1 : .3, 0]);
    }
  },
  bits: [[3, 700, (v, f) => .1 + .9 * v.e * v.e]],
  act(stage, F, v, f, t, more) { spark(stage, F, v, f, t, more); }
};

// ── A beach road as the sun goes down: palms on the beat, fires on the sand, the sea on your right ──
const beach = {
  schemes: ['sunset', 'dusk', 'rose'], type: { font: 'script', style: 8, up: .30, ink: [2.3, 1.95, 1.6], rim: 1 }, signs: ['sun', 'bird', 'wave'],
  pace: [6, 23], bends: [24, 0], fog: .0030, fogH: 60, sky: 3, ground: 4, rain: 0, exposure: .82, haze: .0004, far: 520, dusk: .95, dawn: 0, moon: { at: [.16, .075, 1], r: .085, k: .85, c: [1, .52, .22] }, hero: { kind: 'birds', x: .5, y: 3.2, roam: 1.6 }, swarm: { y: 42, size: 34, at: 230 },
  shots: { first: { h: 9, d: 20, x: -2, tilt: .03, fov: 54 }, start: [{ h: 1.6, d: 11, x: 1, tilt: .06, fov: 58 }], open: [{ h: .7, d: 9, x: 3.6, tilt: .07, fov: 60 }, { h: 8, d: 20, x: 5, tilt: .05, fov: 58 }], street: [{ h: 1.5, d: 10, x: .8, tilt: .07, fov: 64 }, { h: .8, d: 8, x: 3.4, tilt: .09, fov: 66 }, { h: 4.4, d: 14, x: 2.4, tilt: .05, fov: 62 }], peak: [{ h: 1.2, d: 9, x: 2.2, tilt: .1, fov: 74 }, { h: 5.4, d: 14, x: 3.6, tilt: .08, fov: 72 }, { h: .7, d: 8, x: 4.2, tilt: .11, fov: 76 }], inside: [{ h: 1.5, d: 9, x: .4, tilt: .06, fov: 66 }], under: [{ h: 1.4, d: 9, x: .6, tilt: .06, fov: 64 }], end: [{ h: 2, d: 12, x: 2.6, tilt: .05, fov: 56 }, { h: 13, d: 26, x: 6, tilt: .05, fov: 52 }] },
  build(F, L) {
    const R = L.rnd, end = L.length, palm = (x, s, h) => L.put('palm', KIND.frond, x, -.1, s, [h, h, h], R() * 6.3, [R(), 0, 0, 0]);
    for (const p of F.places) { const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak', calm = p.kind === 'open' || p.kind === 'start' || p.kind === 'end'; if (peak) L.mark(a, b, 2, p.e, 14);
      if (p.kind === 'inside' || p.kind === 'under') { for (let s = a; s < b + 6; s += 2.4) for (const side of [-1, 1]) palm(side * (3.4 + R() * 1.6), s + R(), 7 + R() * 2.5); L.beats(p.a, p.b, 3.4, (s, t, n) => { for (let i = 0; i < 9; i++) { const u = i / 8 * 2 - 1; L.light(u * 3.6, 4.6 - .9 * (1 - u * u), s, { hue: i % 3 ? HUE.window : HUE.accent, power: i === 4 ? 40 : 0, chan: CHAN.kick, reach: 13, down: .1, size: .13, glow: 1.5 }); } }); continue; }
      L.beats(p.a, p.b, peak ? 11 : 14, (s, t, n) => { palm(-(4.4 + R() * 1.6), s, 7.5 + R() * 4); if (peak || n % 2) palm(5.4 + R() * .8, s + 2, 6.5 + R() * 3); if (peak) L.put('box', KIND.plain, n % 2 ? 4.3 : -3.9, 0, s, [.09, 1.5, .09], 0, [R(), .5, 0, 0]), L.light(n % 2 ? 4.3 : -3.9, 1.65, s, { hue: HUE.key, power: 34, chan: CHAN.kick, reach: 13, down: 0, size: .34, glow: 1.4 }); });
      if (p.act === 1 && !calm) { for (const side of [-1, 1]) for (let s = a; s < b; s += 2.1) if (R() < (peak ? .85 : .45)) L.put('sheet', KIND.crowd, side * (5.6 + R() * 2.4), 0, s + R(), [1.2, 1.9 + R() * .25, 0], 0, [R(), side, peak ? 1 : .3, 0]); L.beats(p.a, p.b, peak ? 5 : 9, (s, t, n) => { for (let i = 0; i <= 20; i++) { const u = i / 20 * 2 - 1; L.light(u * 6.4, 6.2 - 2.1 * (1 - u * u), s, { hue: [HUE.window, HUE.accent, HUE.window, HUE.key][(i + n) % 4], power: i === 10 ? 60 : 0, chan: n % 2 ? CHAN.snare : CHAN.kick, reach: 17, down: .1, size: .17, glow: 1.5 }); } }); }
      if (p.act === 2) { for (let k = 0; k < (b - a) * (peak ? .75 : .3); k++) { const far = R(), x = (R() < .5 ? -1 : 1) * (4 + far * 60), y = 3 + R() ** .8 * (10 + far * 34), q = .7 + R() * .5; L.put('lantern', KIND.lantern, x, y, a + R() * (b - a), [q, q * 1.1, q], R() * 6, [R(), R() < .75 ? HUE.key : HUE.accent, 1.6, CHAN.band]); } if (peak) rockets(F, L, p); }
      L.beats(p.a, p.b, p.act === 1 && peak ? 17 : peak ? 24 : 44, (s, t, n) => { const x = -(7 + R() * 5); for (let i = 0; i < 6; i++) L.put('slab', KIND.plain, x + (R() - .5) * .7, .05 + i * .07, s + (R() - .5) * .7, [1.2, .13, .13], R() * 3, [R(), .2, 0, 0]); for (let i = 0; i < 7; i++) L.light(x + (R() - .5) * .5, .35 + i * .17, s + (R() - .5) * .4, { hue: i < 4 ? HUE.key : HUE.accent, power: i === 2 ? 90 : 0, chan: CHAN.level, reach: 18, down: 0, size: .42 - i * .035, glow: 1.6 }); for (let i = 0; i < 6; i++) { const q = i / 6 * 6.28 + R(); if (Math.cos(q) > .75) continue; L.put('sheet', KIND.crowd, x + Math.sin(q) * 2.3, 0, s + Math.cos(q) * 2.3, [1.2, 1.9 + R() * .2, 0], 0, [R(), 1, peak ? 1 : .2, 0]); } }, F.map.bars);
      if (!calm) L.beats(p.a, p.b, 15, (s, t, n) => { for (let i = 0; i <= 16; i++) { const u = i / 16; L.light(-5.2 + u * .6, 4.6 - 1.4 * Math.sin(u * Math.PI), s + u * 15, { hue: i % 4 ? HUE.window : HUE.accent, power: 0, chan: CHAN.kick, reach: 1, size: .13, glow: 1.4 }); } }); }
    for (let s = -20; s < end; s += 9 + R() * 14) palm(-(8 + R() ** 1.5 * 46), s, 8 + R() * 7); for (let s = 30; s < end; s += 42 + R() * 60) { const x = -(12 + R() * 10); L.put('box', KIND.facade, x, 0, s, [6, 3.6, 6 + R() * 4], 0, [R(), 0, .8, 3]); L.put('slab', KIND.plain, x, 3.6, s, [8, .25, 9], 0, [R(), .2, 0, 0]); }
    for (let s = 60; s < end; s += 130 + R() * 160) L.put('boat', KIND.boat, 26 + R() * 60, .1, s, [2.2, 2.2, 2.2], R() * 6, [R(), HUE.window, 1, 0]); for (let s = 80; s < end; s += 150 + R() * 200) { const k = 8 + R() * 16; L.put('rock', KIND.rock, 70 + R() * 120, -k * .3, s, [k * 2, k * 1.3, k * 1.6], R() * 6, [R(), 0, 0, 0]); }
  },
  bits: [[3, 260, v => .15 + .7 * v.e]],
  act(stage, F, v, f, t, more) { flock(stage, F, v, f, t); fire(stage, F, v, t); }
};
/** A few birds that keep you company, black against the sky. */
function flock(stage, F, v, f, t) { const K = F.set.hero; for (let i = 0; i < 7; i++) { const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1, x = K.x + Math.sin(t * .33) * K.roam + side * row * 1.15 + Math.sin(t * .9 + i) * .2, y = K.y + .8 * Math.sin(t * .47 + 1) + Math.sin(t * 1.1 + i * 2) * .16 + row * .12, s = v.hero.s + 3 - row * 1.1; stage.movers.push({ mesh: 'bird', d: [x, y, s, 0, .55, .55, .55, KIND.wing, i * .13, 0, 0, 0] }); } }

// ── Snow under the northern lights: the voice draws them across the sky. Two small lights travel together, and apart ──
const snow = {
  schemes: ['polar', 'ice', 'violet'], type: { font: 'light', style: 5, up: .26, drift: true }, signs: ['snow', 'star', 'broken'],
  pace: [5, 19], bends: [30, 2.2], fog: .0044, fogH: 34, sky: 2, ground: 5, rain: 0, exposure: 1.2, haze: .0005, far: 460, moon: { at: [-.5, .42, 1], r: .026, k: .20, c: [.78, .86, 1] }, hero: { kind: 'pair', x: 0, y: 1.5, roam: 1 }, swarm: { y: 60, size: 34, at: 240 },
  shots: { first: { h: 11, d: 22, x: 3, tilt: .09, fov: 56 }, start: [{ h: 1.6, d: 11, x: 1, tilt: .1, fov: 60 }], open: [{ h: .9, d: 9, x: 1.4, tilt: .13, fov: 62 }, { h: 7, d: 19, x: -2, tilt: .1, fov: 60 }], street: [{ h: 1.5, d: 10, x: -.8, tilt: .11, fov: 64 }, { h: .8, d: 8, x: 1.5, tilt: .14, fov: 66 }], peak: [{ h: 1.2, d: 9, x: .5, tilt: .19, fov: 76 }, { h: 4.6, d: 14, x: -1.4, tilt: .16, fov: 74 }, { h: .7, d: 8, x: -1.4, tilt: .2, fov: 78 }], inside: [{ h: 1.4, d: 9, x: .4, tilt: .07, fov: 66 }], under: [{ h: 1.4, d: 9, x: .4, tilt: .08, fov: 64 }], end: [{ h: 2, d: 13, x: -.6, tilt: .12, fov: 58 }, { h: 15, d: 30, x: 3, tilt: .1, fov: 54 }] },
  build(F, L) {
    const R = L.rnd, end = L.length;
    for (const p of F.places) { const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak'; if (peak) L.mark(a, b, 2, p.e, 14); if (p.kind === 'inside') { cave(F, L, p); continue; }
      L.beats(p.a, p.b, peak ? 6.5 : 10, (s, t, n) => { for (const side of peak ? [-1, 1] : [n % 2 ? 1 : -1]) { const x = side * (3.4 + R() * .8), k = .62; L.put('lantern', KIND.lantern, x, .5, s, [k, k, k], R() * 6, [R(), n % 6 === 5 ? HUE.accent : HUE.key, 1.7, CHAN.kick]); L.light(x, .7, s, { hue: n % 6 === 5 ? HUE.accent : HUE.key, power: 34, chan: CHAN.kick, reach: 15, down: 0, size: .4, glow: .9 }); } });
      if (p.act === 1) L.beats(p.a, p.b, peak ? 11 : 19, (s, t, n) => { L.put('shell', KIND.cave, 0, -.4, s, [6.4, 7.2, 1.5], 0, [R(), 0, 0, 0]); L.light(0, 5.6, s - 1.4, { hue: n % 3 === 2 ? HUE.accent : HUE.second, power: 90, chan: n % 2 ? CHAN.snare : CHAN.kick, reach: 20, down: 0, size: .3, glow: .8 }); });
      L.beats(p.a, p.b, 34, (s, t, n) => { for (const x of [-6.4]) { L.put('box', KIND.plain, x, 0, s, [.2, 8.4, .2], 0, [R(), .4, 0, 0]); L.put('slab', KIND.plain, x, 7.5, s, [2.4, .14, .14], 0, [R(), .4, 0, 0]); for (let i = 0; i < 12; i++) { const u = (i + .5) / 12; for (const e of [-1, 1]) L.put('slab', KIND.plain, x + e, 7.4 - 1.3 * Math.sin(u * Math.PI), s + u * 34, [.03, .03, 3], 0, [R(), .2, 0, 0]); } } }, F.map.bars); }
    for (const side of [-1, 1]) for (let s = -20; s < end; s += 1.7 + R() * 3) { const x = 6.6 + R() ** 1.6 * 60, h = 6 + R() * 11, p = F.placeAt(F.timeAt(s)); if (p.kind === 'inside') continue; if (R() < .82) L.put('pine', KIND.snowy, side * x, -.2, s, [h, h, h], R() * 6.3, [R(), 0, 0, 0]); }
    for (let s = 60; s < end; s += 70 + R() * 90) { const side = R() < .5 ? -1 : 1, x = side * (11 + R() * 9); L.put('box', KIND.facade, x, 0, s, [6, 3, 5], 0, [R(), 0, .9, 3]); L.put('rock', KIND.snowy, x, 2.7, s, [8.4, 2.2, 7.4], 0, [R(), 0, 0, 0]); L.light(x - side * 3.4, 1.7, s - 2, { hue: HUE.window, power: 60, chan: CHAN.steady, reach: 16, down: 0, size: .3, glow: .8 }); }
  },
  bits: [[4, 1500, v => .3 + .7 * v.e]],
  act(stage, F, v, f, t, more) { pair(stage, F, v, f, t, more); }
};
/** Two lights. In the verse they keep their distance, in the chorus they circle each other. */
function pair(stage, F, v, f, t, more) { const near = clamp((v.e - .25) * 1.8), R = mix(2.7, .7, near); for (const e of [0, 1]) { const at = u => { const a = u * mix(.35, 2.6, near) + e * Math.PI; return [Math.cos(a) * R + Math.sin(u * .4) * .5, 1.5 + Math.sin(a * .7 + e * 2) * mix(.35, .6, near), F.at(u) + (v.hero.s - v.s) + Math.sin(a) * R * .8 + e * (1 - near) * 3]; }, p = at(t), k = .7 + 1.5 * f.voice, h = e ? HUE.accent : HUE.glow; more.push({ x: p[0], y: p[1], s: p[2], power: 22 * k, chan: 0, reach: 17, down: 0, hue: h, seed: 0 }); stage.flares.push([p[0], p[1], p[2], .42, h, 0, 0, 1.4 * k]); for (let i = 1; i < 90; i++) { const q = at(t - i * .0062), w = 1 - i / 90; stage.flares.push([q[0], q[1], q[2], .04 + .09 * w, h, 0, 0, .25 * w * w * k]); } } }

// ── A palace: chandeliers on the beat, columns on the bar, a floor like a mirror. In red velvet it is a theatre ──
const hall = velvet => ({
  schemes: velvet ? ['velvet', 'ember', 'violet'] : ['gold', 'rose', 'velvet'], type: { font: 'serif', style: velvet ? 7 : 6, up: .30, by: velvet ? 'line' : 'line' }, signs: velvet ? ['mask', 'rose', 'eye'] : ['diamond', 'crown', 'lotus'],
  pace: [5, 20], bends: [22, 0], fog: velvet ? .0075 : .0042, fogH: 90, sky: 0, ground: 6, rain: 0, exposure: velvet ? 1.15 : 1, haze: .0005, far: 380, moon: { k: 0 }, hero: { kind: 'spark', x: 0, y: 2.2, roam: 1.9 }, swarm: { y: 6.2, size: 5, at: 46, scale: .12 },
  shots: { first: { h: 7, d: 18, x: 1.5, tilt: .03, fov: 58 }, start: [{ h: 1.7, d: 11, x: .8, tilt: .08, fov: 62 }], open: [{ h: 1, d: 9, x: 1.4, tilt: .11, fov: 62 }, { h: 6, d: 15, x: -1, tilt: .03, fov: 60 }], street: [{ h: 1.6, d: 10, x: -1, tilt: .1, fov: 68 }, { h: .8, d: 8, x: 1.6, tilt: .14, fov: 70 }], peak: [{ h: 1.2, d: 9, x: .4, tilt: .16, fov: 78 }, { h: 4.4, d: 12, x: -1.2, tilt: .1, fov: 76 }, { h: .7, d: 8, x: -1.6, tilt: .18, fov: 80 }], inside: [{ h: 1.4, d: 9, x: .3, tilt: .06, fov: 68 }], under: [{ h: 1.4, d: 9, x: .3, tilt: .06, fov: 66 }], end: [{ h: 2, d: 12, x: -.6, tilt: .09, fov: 60 }] },
  build(F, L) {
    const R = L.rnd, end = L.length;
    for (const p of F.places) { const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak', calm = p.kind === 'open' || p.kind === 'start' || p.kind === 'end', H = peak ? 17 : 11.5, W = peak ? 9.6 : 7.6; if (peak) L.mark(a, b, 2, p.e, 14);
      if (p.kind === 'inside' || p.kind === 'under') { // behind the curtain
        for (let s = a; s < b + 1; s += 5) for (const side of [-1, 1]) L.put('sheet', KIND.drape, side * 3.7, 0, s + 2.5, [5.2, 7.5, 0], side * Math.PI / 2, [R(), 0, 0, 0]); for (let s = a; s < b; s += 5) L.put('slab', KIND.plain, 0, 7.2, s + 2.5, [12, .4, 5.1], 0, [R(), .1, 0, 0]); L.mark(a, b, 0, 1, 3); L.beats(p.a, p.b, 3, (s, t, n) => { for (const x of [-3.2, 3.2]) { L.put('lantern', KIND.lantern, x, 2.4, s, [.26, .3, .26], 0, [R(), HUE.key, 2, CHAN.kick]); L.light(x * .92, 2.5, s - .2, { hue: HUE.key, power: 24, chan: CHAN.kick, reach: 10, down: 0, size: .25, glow: .9 }); } }); continue; }
      // columns, and an arch over your head
      L.beats(p.a, p.b, peak ? 9 : 11, (s, t, n) => { for (const x of [-W, W]) { L.put('box', KIND.gold, x, 0, s, [1.5, .7, 1.5], 0, [R(), 0, 0, 0]); L.put('column', velvet ? KIND.stone : KIND.gold, x, .7, s, [1.05, H - 3.4, 1.05], 0, [R(), 0, 0, 0]); L.put('box', KIND.gold, x, H - 2.8, s, [1.6, .55, 1.6], 0, [R(), 0, 0, 0]); L.light(x * .86, 2.6, s - .7, { hue: n % 3 === 2 && velvet ? HUE.accent : HUE.key, power: 0, chan: CHAN.kick, reach: 1, size: .3, glow: 1 }); } L.put('shell', KIND.gold, 0, H - 3.2, s - .35, [W + .5, peak ? 6 : 4.4, .7], 0, [R(), 0, 0, 0]); });
      L.beats(p.a, p.b, peak ? 9 : 14, (s, t, n) => { const y = peak ? 8.2 : 6.2, r = peak ? 2.5 : 1.7, m = 22; for (const [k, h] of [[1, 0], [.62, .55], [.3, 1.05]]) for (let i = 0; i < m * k; i++) { const q = i / (m * k) * 6.283; L.light(Math.cos(q) * r * k, y + h, s + Math.sin(q) * r * k, { hue: i % 5 === 4 ? HUE.accent : HUE.window, power: 0, chan: CHAN.kick, reach: 1, size: .17, glow: 1.9 }); } L.put('column', KIND.gold, 0, y + 1, s, [.09, H - y, .09], 0, [R(), 0, 0, 0]); L.light(0, y - .4, s, { hue: HUE.key, power: velvet ? 420 : 460, chan: CHAN.kick, reach: 34, down: 0, size: .01, glow: 0 }); });
      const out = !velvet && p.act === 1; if (out) { if (peak) rockets(F, L, p); for (const side of [-1, 1]) for (let s = a; s < b; s += 3.2) { L.put('box', KIND.stone, side * (W + 1.4), 0, s + 1.6, [.5, 1.15, 3.2], 0, [R(), 0, 0, 0]); if (R() < .7) L.put('tree', KIND.tree, side * (W + 5 + R() * 16), -.3, s + R() * 3, [7, 6 + R() * 4, 7], R() * 6, [R(), 0, 0, 0]); } } else for (const side of [-1, 1]) for (let s = a; s < b; s += 7.5) { if (velvet ? p.act !== 1 || Math.floor(s / 7.5) % 2 : (Math.floor(s / 7.5) % 4 === 3)) L.put('sheet', KIND.drape, side * (W + 2.2), 0, s + 3.75, [7.7, H - 1, 0], side * Math.PI / 2, [R(), 0, 0, 0]); else L.put('sheet', KIND.wall, side * (W + 2.2), 0, s + 3.75, [7.6, H + 3, 0], side * Math.PI / 2, [R(), .8, 0, 0]); }
      if (!out) for (let s = a; s < b; s += 20) L.put('slab', KIND.coffer, 0, H + 3, s + 10, [W * 2 + 30, 1, 20.2], 0, [R(), .3, 0, 0]);
      if (peak) L.beats(p.a, p.b, 27, (s, t, n) => { for (const x of [-5, 5]) L.beam(x, H - .5, s, -(H - 1), 2.4, n % 2 ? HUE.accent : HUE.key, CHAN.snare, 0); }, F.map.bars);
      if (velvet && !calm) for (const side of [-1, 1]) for (let s = a; s < b; s += 1.5) if (R() < .7) L.put('sheet', KIND.crowd, side * (W - 1.6 - R() * 1.4), 0, s + R(), [1.25, 1.95 + R() * .3, 0], side * .5, [R(), side, peak ? 1 : .2, 0]); }
  },
  bits: [[velvet ? 2 : 1, 500, v => .2 + .7 * v.e]],
  act(stage, F, v, f, t, more) { spark(stage, F, v, f, t, more); fire(stage, F, v, t); }
});
const palace = hall(false), velvet = hall(true);

// ── A city of machines: black glass towers with code running down them, faster the faster the words come ──
const machine = {
  schemes: ['circuit', 'ice', 'acid', 'ember'], type: { font: 'mono', style: 9, caps: true, by: 'word', up: .16 }, signs: ['robot', 'bolt', 'eye'],
  pace: [9, 34], bends: [34, 0], fog: .0058, fogH: 70, sky: 0, ground: 7, rain: 0, exposure: 1.15, haze: .0004, far: 520, moon: { k: 0 }, hero: { kind: 'spark', x: 0, y: 2, roam: 2.2 }, swarm: { y: 34, size: 26, at: 190 },
  shots: { first: { h: 18, d: 26, x: 3, tilt: .05, fov: 60 }, start: [{ h: 2, d: 10, x: .8, tilt: .08, fov: 64 }], open: [{ h: 1, d: 8, x: 1.6, tilt: .12, fov: 64 }, { h: 12, d: 22, x: -2, tilt: .06, fov: 62 }], street: [{ h: 1.6, d: 9, x: -1, tilt: .1, fov: 70 }, { h: .7, d: 7, x: 1.7, tilt: .14, fov: 72 }, { h: 6, d: 13, x: .5, tilt: .06, fov: 70 }], peak: [{ h: 1.2, d: 8, x: .5, tilt: .14, fov: 80 }, { h: 7, d: 13, x: -1.6, tilt: .08, fov: 78 }, { h: .6, d: 7, x: -1.9, tilt: .17, fov: 82 }], inside: [{ h: 1.5, d: 8, x: .4, tilt: .04, fov: 72 }], under: [{ h: 1.5, d: 8, x: .4, tilt: .04, fov: 70 }], end: [{ h: 2, d: 12, x: -.6, tilt: .09, fov: 62 }] },
  build(F, L) {
    const R = L.rnd, end = L.length;
    for (const p of F.places) { const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak', calm = p.kind === 'open' || p.kind === 'start' || p.kind === 'end'; if (peak) L.mark(a, b, 2, p.e, 14); if (p.kind === 'inside') { tunnel(F, L, p, { r: 5.4, h: 5, hue: HUE.key, power: 40 }); continue; }
      L.beats(p.a, p.b, peak ? 8 : 13, (s, t, n) => { if (p.act === 1) { const q = 6.5 + (n % 3) * 1.2, col = [HUE.key, HUE.second, HUE.key, HUE.accent][n % 4]; L.put('shell', KIND.light, 0, .4, s, [q, q * 1.1, .16], 0, [R(), col, calm ? .5 : 1.2, n % 2 ? CHAN.snare : CHAN.kick]); L.light(0, q * .7, s, { hue: col, power: calm ? 40 : 95, chan: n % 2 ? CHAN.snare : CHAN.kick, reach: 26, down: 0, size: .01, glow: 0 }); for (let k = 0; k < (peak ? 5 : 2); k++) { const z = .6 + R() * 1.6, side = R() < .5 ? -1 : 1; L.put('box', KIND.code, side * (6 + R() * 22), 4 + R() * 22, s + R() * 8, [z, z, z], R() * 6, [R(), col, 1, 0]); } return; } const w = 5.6 + (n % 3) * .8, h = 5.4 + (n % 4) * 1.5, c = [HUE.key, HUE.key, HUE.accent, HUE.second][n % 4], g = calm ? .5 : 1.1; for (const x of [-w, w]) L.put('box', KIND.light, x, 0, s, [.1, h, .1], 0, [R(), c, g, n % 2 ? CHAN.snare : CHAN.kick]); L.put('slab', KIND.light, 0, h, s, [w * 2, .1, .1], 0, [R(), c, g, n % 2 ? CHAN.snare : CHAN.kick]); L.light(0, h - .6, s, { hue: c, power: calm ? 40 : 90, chan: n % 2 ? CHAN.snare : CHAN.kick, reach: 24, down: .2, size: .01, glow: 0 }); });
      if (peak) L.beats(p.a, p.b, 40, (s, t, n) => { for (const side of [-1, 1]) L.beam(side * 13, .3, s, 110, 5, n % 2 ? HUE.accent : HUE.key, CHAN.kick, side * -.12); }, F.map.bars); }
    for (const side of [-1, 1]) for (const row of [0, 1, 2]) for (let s = -20; s < end;) { const p = F.placeAt(F.timeAt(s)), peak = p.kind === 'peak', len = [4 + R() * 5, 9 + R() * 9, 14 + R() * 14][row], c = s + len / 2; s += len + [1.2 + R() * 3, 5 + R() * 9, 12 + R() * 16][row]; if (p.kind === 'inside') continue; const w = [4, 8, 14][row] * (.8 + R() * .5), h = [mix(6, 26, R() ** 1.7), mix(18, 70, R()), mix(40, 150, R())][row] * (peak ? 1.35 : 1); L.put('box', KIND.code, side * ([8.6, 22, 60][row] + R() * [2, 8, 40][row] + w / 2), 0, c, [w, h, len], 0, [R(), R() < .72 ? HUE.key : R() < .6 ? HUE.accent : HUE.second, 1, row]); }
  },
  bits: [[3, 500, v => .1 + .8 * v.e]],
  act(stage, F, v, f, t, more) { spark(stage, F, v, f, t, more); }
};

// ── A garden at night, all of it in blossom, paper lanterns in the branches ──
const garden = {
  schemes: ['petal', 'rose', 'dusk'], type: { font: 'serif', style: 3, up: .26, drift: true }, signs: ['rose', 'flower', 'bird'],
  pace: [5, 19], bends: [32, 2.2], fog: .0058, fogH: 30, sky: 1, ground: 3, rain: 0, exposure: 1.2, haze: .0006, far: 330, moon: { at: [-.22, .36, 1], r: .05, k: .26, c: [.86, .9, 1] }, hero: { kind: 'spark', x: 0, y: 1.9, roam: 1.7 }, swarm: { y: 52, size: 26, at: 190 },
  shots: forest.shots,
  build(F, L) {
    const R = L.rnd, end = L.length, tree = (x, s, h) => { L.put('tree', KIND.tree, x, -.2, s, [h * 1.25, h * .8, h * 1.25], R() * 6.3, [R(), 0, 0, 0]); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 + R(), q = h * (.16 + R() * .16), g = h * (.19 + R() * .09); L.put('ball', KIND.blossom, x + Math.cos(a) * q, h * (.52 + R() * .24), s + Math.sin(a) * q, [g, g * .66, g], 0, [R(), 0, 0, 0]); } L.put('ball', KIND.blossom, x, h * .78, s, [h * .26, h * .17, h * .26], 0, [R(), 0, 0, 0]); };
    for (const p of F.places) { const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak'; if (peak) L.mark(a, b, 2, p.e, 14); const close = p.kind === 'inside' || p.kind === 'under'; if (close) L.mark(a, b, 0, .5, 5);
      for (let s = a; s < b; s += close ? 3.4 : peak ? 5.2 : 7) for (const side of [-1, 1]) if (close || R() < .85) tree(side * (close ? 3.8 + R() * .5 : 5.2 + R() * 2.4), s + R() * 2, close ? 6.6 + R() : 7 + R() * 4);
      if (p.act === 1) L.beats(p.a, p.b, peak ? 5.2 : 9, (s, t, n) => { for (const x of [-3.9, 3.9]) L.put('column', KIND.lacquer, x, 0, s, [.55, 8.6, .55], 0, [R(), 0, 0, 0]); L.put('box', KIND.lacquer, 0, 8.4, s, [10.6, .55, .7], 0, [R(), 0, 0, 0]); L.put('box', KIND.lacquer, 0, 7.2, s, [8.4, .36, .45], 0, [R(), 0, 0, 0]); L.light(0, 6.6, s - .3, { hue: HUE.key, power: 90, chan: CHAN.kick, reach: 18, down: 0, size: .26, glow: .9 }); });
      L.beats(p.a, p.b, peak ? 4.6 : 7.5, (s, t, n) => { const x = (n % 2 ? 1 : -1) * (1.9 + R() * 2.2), y = 3.1 + R() * 1.9, k = .42 + R() * .22, h = n % 5 === 4 ? HUE.second : HUE.key; L.put('lantern', KIND.lantern, x, y, s, [k * 1.15, k, k * 1.15], R() * 6, [R(), h, 1.7, CHAN.kick]); L.light(x, y, s, { hue: h, power: 44, chan: CHAN.kick, reach: 16, down: .1, size: .4, glow: .8 }); });
      L.beats(p.a, p.b, 30, (s, t, n) => { for (const x of [-3.4, 3.4]) { L.put('box', KIND.stone, x, 0, s, [.7, .35, .7], 0, [R(), 0, 0, 0]); L.put('box', KIND.stone, x, .35, s, [.32, .8, .32], 0, [R(), 0, 0, 0]); L.put('box', KIND.light, x, 1.15, s, [.34, .3, .34], 0, [R(), HUE.key, .5, CHAN.voice]); L.put('box', KIND.stone, x, 1.45, s, [.85, .16, .85], 0, [R(), 0, 0, 0]); L.light(x * .9, 1.3, s - .4, { hue: HUE.key, power: 20, chan: CHAN.voice, reach: 11, down: 0, size: .3, glow: .8 }); } }, F.map.bars); }
    for (const side of [-1, 1]) for (let s = -20; s < end; s += 6 + R() * 6) tree(side * (13 + R() * 26), s, 8 + R() * 6);
  },
  bits: [[2, 1000, v => .35 + .65 * v.e], [1, 260, v => .5]],
  act(stage, F, v, f, t, more) { spark(stage, F, v, f, t, more); }
};

// The same place on another night. Each colour script brings its own weather, sky and time, so that two songs that share
// a place still don't share a view.
const RAIN = [0, 900, v => .35 + .5 * v.e], SNOW = [4, 1300, v => .35 + .6 * v.e], PETALS = [2, 900, v => .3 + .7 * v.e], SPARKS = [3, 420, v => .15 + .7 * v.e], low = (c, x = .12, r = .075) => ({ at: [x, .085, 1], r, k: .7, c });
drive.takes = { violet: { rain: 1, fog: .0056 }, teal: { rain: .25, fog: .0060, bits: [SNOW] }, acid: { rain: 0, sky: 1, fog: .0032, bits: [SPARKS] }, scarlet: { rain: 0, sky: 1, fog: .0034, bits: [SPARKS], moon: low([1, .30, .14], .02, .10) } };
water.takes = { teal: { sky: 2, moon: { at: [.4, .40, 1], r: .03, k: .14, c: [.75, .95, .95] } }, rose: { sky: 3, exposure: .95, bits: [PETALS], moon: low([1, .50, .36], -.10, .09) , type: { ...water.type, ink: null } }, ice: { fog: .0085, bits: [SNOW], moon: { at: [.1, .33, 1], r: .11, k: .26, c: [.8, .9, 1] } } };
festival.takes = { gold: { rain: 0, bits: [SPARKS, [2, 300, v => .5 * v.e]] }, rose: { rain: .1, bits: [PETALS] }, violet: { rain: 1, fog: .0062, bits: [RAIN] } };
forest.takes = { violet: { moon: { at: [-.12, .26, 1], r: .13, k: .26, c: [.82, .74, 1] }, bits: [[1, 1300, v => .5 + .5 * v.e]] }, teal: { rain: .9, fog: .0105, bits: [RAIN, [1, 300, v => .5]] }, dusk: { sky: 3, moon: low([1, .52, .24], .16), bits: [PETALS] } };
beach.takes = { dusk: { sky: 1, exposure: 1.15, moon: { at: [-.12, .30, 1], r: .055, k: .30, c: [.86, .90, 1] }, bits: [[1, 500, v => .4 + .5 * v.e]] }, rose: { exposure: .95, moon: low([1, .62, .50], .26, .06), bits: [PETALS] } };
snow.takes = { ice: { sky: 1, fog: .0080, moon: { at: [.05, .30, 1], r: .12, k: .30, c: [.80, .90, 1] } }, violet: { moon: { k: 0 }, fog: .0036 } };
garden.takes = { rose: { rain: .9, bits: [RAIN, [2, 500, v => .5]] }, dusk: { sky: 3, moon: low([1, .56, .26], -.08), fog: .0048 } };

// Three acts for every place: [where it starts, the turn in the middle, the way home].
const NIGHT = { stars: 1, cloud: .5, aurora: 0 };
drive.acts = [null, { scheme: ['violet', 'teal'], mix: .8 }, { rain: 0, stars: .5, cloud: .7, mix: .25, scheme: ['rose'] }];
water.acts = [null, { scheme: ['teal', 'ice'], mix: .75, aurora: .8, cloud: .4, moon: { r: .034 } }, { scheme: ['rose', 'moonlit'], mix: .7, moon: { at: [.22, .10, 1], r: .10, k: .5, c: [1, .62, .40] } }];
festival.acts = [null, { scheme: ['violet', 'gold'], mix: .85 }, { scheme: ['gold', 'scarlet'], mix: .35 }];
forest.acts = [null, { scheme: ['violet', 'teal'], mix: .9, moon: { r: .10 } }, { scheme: ['dusk', 'jungle'], mix: .6, moon: { at: [.1, .13, 1], c: [1, .6, .34], k: .45, r: .07 } }];
stage.acts = [null, { scheme: ['ice', 'violet'], mix: 1 }, { scheme: ['violet', 'ember'], mix: .55 }];
beach.acts = [null, { scheme: ['dusk', 'rose'], mix: .75, stars: .6, cloud: .8, exposure: .95, moon: { at: [.16, -.055, 1], k: .75 } }, { scheme: ['nightfall'], ...NIGHT, exposure: 1.15, bits: [[1, 420, v => .4 + .5 * v.e], [3, 260, v => .6 * v.e]], moon: { at: [-.26, .34, 1], r: .045, k: .26, c: [.86, .90, 1] } }];
snow.acts = [null, { scheme: ['violet', 'ice'], mix: .6, aurora: 1.5, moon: { k: 0 } }, { scheme: ['sunrise'], mix: .85, aurora: .25, stars: .35, cloud: .7, moon: { at: [.12, .075, 1], r: .06, k: .55, c: [1, .62, .42] } }];
palace.acts = [null, { ...NIGHT, scheme: ['moonlit', 'violet'], mix: .75, fog: .0030, moon: { at: [-.12, .40, 1], r: .06, k: .22, c: [.86, .92, 1] } }, { scheme: ['velvet', 'gold'], mix: .45 }];
velvet.acts = [null, { scheme: ['violet', 'ice'], mix: .85 }, { scheme: ['gold', 'velvet'], mix: .30 }];
machine.acts = [null, { scheme: ['ice', 'violet'], mix: 1 }, { scheme: ['ember', 'circuit'], mix: .85 }];
garden.acts = [null, { scheme: ['scarlet'], mix: .7, moon: { r: .085, c: [1, .80, .66] } }, { scheme: ['sunrise'], mix: .8, stars: .3, cloud: .7, moon: { at: [-.06, .11, 1], r: .065, k: .5, c: [1, .62, .44] } }];

export const SETTINGS = { drive, water, festival, forest, stage, beach, snow, palace, velvet, machine, garden };
