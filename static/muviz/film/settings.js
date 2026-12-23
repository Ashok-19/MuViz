// Where a song can take place. The words of the song choose first, its sound settles the rest.
import { clamp, mix, lch } from './tools.js';
import { AHEAD, HUE, CHAN, KIND } from './land.js';

// Colour scripts: [lightness, strength, hue]. Two darks and three lights that belong together, tuned by eye.
const scheme = (key, accent, second, shadow, { L = .8, C = .15, dark = .17, glow = null, dawn = null } = {}) => ({ shadow: [dark, .045, shadow], haze: [dark + .15, .055, shadow + 6], key: [L, C, key], accent: [.68, .25, accent], second: [.72, .19, second], glow: glow || [.7, .24, accent], window: [.86, .09, 75], dawn: dawn || [.78, .13, 45] });
export const SCHEMES = {
  sodium: scheme(64, 24, 345, 262, { glow: [.62, .25, 25] }), scarlet: scheme(56, 24, 195, 222, { glow: [.86, .15, 80] }), moonlit: scheme(66, 12, 45, 236, { L: .84, C: .12, dark: .19, glow: [.85, .12, 70] }), violet: scheme(300, 350, 200, 282), teal: scheme(192, 25, 70, 232, { C: .11 }), gold: scheme(84, 52, 350, 300, { L: .85, C: .16 }), rose: scheme(18, 355, 60, 285, { L: .8, C: .12 }), jungle: scheme(150, 30, 85, 200, { C: .13, glow: [.88, .12, 85] }), ice: scheme(225, 262, 190, 256, { L: .88, C: .07 }), acid: scheme(125, 330, 200, 275, { L: .88, C: .2 }), ember: scheme(42, 26, 212, 262, { L: .72, C: .18, dark: .14 }), dusk: scheme(40, 330, 270, 292, { L: .8, C: .13, dark: .22 })
};

// What the words are about. Each entry pulls towards a place and towards colours.
const LEXICON = [
  [/\b(night|nights|city|street|streets|road|drive|driving|car|cars|highway|neon|lights?|blinding|downtown|ride|speed)\b|नाइट|ராத்திரி|சாலை/gi, { drive: 1 }, { sodium: 1 }], [/\b(sea|ocean|wave|waves|water|river|rain|swim|drown\w*|shore|beach|boat|mar|agua|lluvia|moon|kadal|alai|mazhai|nila\w*|pogathe\w*|samundar|baarish|chaand)\b|கடல்|அலை|மழை|நிலவ|நீர|வானிலை|समंदर|बारिश|चाँद/gi, { water: 1 }, { moonlit: 1 }],
  [/\b(dance|dancing|party|fiesta|festival|baila\w*|nach\w*|dj|crowd|celebrat\w*|carnival|monica|doll|kuthu|aattam)\b|கூத்த|ஆட்ட|नाच/gi, { festival: 1 }, { scarlet: .5, gold: .4 }], [/\bdoll\b/gi, {}, { gold: .9 }], [/\b(forest|tree|trees|garden|flower|flowers|wild|jungle|leaves|bird|birds|summer|kaadu|poo|malar)\b|காடு|பூ|மலர்|फूल/gi, { forest: 1 }, { jungle: .8 }],
  [/\b(slave|monster|devil|god|gun|kill\w*|robot|king|power|machine|fight|war|beast|rap|boss)\b/gi, { stage: 1 }, { ember: .5, acid: .3 }], [/\b(red|fire|burn\w*|blood|hot|flame\w*|danger|thee)\b|தீ|செவப்ப|आग/gi, {}, { scarlet: 1, ember: .6 }], [/\b(gold|golden|sone|sona|money|diamond|rich|pittal|thangam)\b|தங்க|सोन/gi, { festival: .3 }, { gold: 1.6 }],
  [/\b(love|heart|kiss|touch|baby|darling|kadhal|kaadhal|dil|pyaar|amor|corazon)\b|காதல்|முத்த|இதய|दिल|प्यार/gi, {}, { rose: .5 }], [/\b(cold|ice|snow|winter|alone|lonely|gone|anymore|cry|tears|goodbye|away|miss)\b/gi, { water: .5 }, { ice: .7, teal: .4 }], [/\b(dream\w*|star|stars|sky|heaven|space|purple|magic|kanavu)\b|கனவ|வானம்|सपन/gi, { water: .2, forest: .3 }, { violet: .8 }]
];
export function choose(map, info, rnd) {
  const place = { drive: 0, water: 0, festival: 0, forest: 0, stage: 0 }, col = Object.fromEntries(Object.keys(SCHEMES).map(k => [k, 0])), motifs = [], title = info.title || '', words = info.words || '';
  LEXICON.forEach(([re, p, c], i) => { const a = (title.match(re) || []).length, b = Math.min(6, (words.match(re) || []).length), w = a * 1.6 + b * .16; if (!w) return; motifs.push(i); for (const k in p) place[k] += p[k] * w; for (const k in c) col[k] += c[k] * w; });
  const S = map.sections, D = map.duration, avg = k => S.reduce((a, s) => a + s[k] * (s.end - s.start), 0) / D, e = avg('energy'), drums = avg('drums'), voice = avg('voice'), low = avg('low'), joy = map.key.lean, fast = clamp((map.bpm - 80) / 70);
  place.drive += .35 + .5 * fast + .3 * e - .3 * joy; place.water += .3 + 1.1 * (1 - e) + .4 * voice - .5 * drums; place.festival += .25 + .6 * joy + .5 * drums - .2 * low; place.forest += .55 + .5 * joy * (1 - fast) + .5 * (1 - drums); place.stage += .2 + .7 * low + .5 * e - .5 * joy;
  const warm = joy - .5; Object.assign(col, { sodium: col.sodium + .3 * fast, violet: col.violet + .35 + .2 * low, teal: col.teal + .3 - warm * .4, rose: col.rose + .25 + warm * .4, dusk: col.dusk + .35, ice: col.ice + .2 - warm * .5, acid: col.acid + .15 + .3 * low, ember: col.ember + .15 + .3 * e - warm * .4, gold: col.gold + .2 + warm * .5, jungle: col.jungle + (place.forest > 1 ? .4 : 0) });
  // The cover picture has the last word on colour when it has a strong one.
  if (info.hues?.length) for (const k in SCHEMES) { const s = SCHEMES[k], gap = h => Math.min(...[s.key, s.accent, s.shadow].map(c => { const d = Math.abs(c[2] - h * 360) % 360; return Math.min(d, 360 - d); })); col[k] += .9 * (1 - Math.min(...info.hues.map(gap)) / 60); }
  const best = o => Object.entries(o).map(([k, v]) => [v + rnd() * .3, k]).sort((a, b) => b[0] - a[0])[0][1], id = info.place || (b => SETTINGS[b] ? b : 'drive')(best(place)); return { id, scheme: SCHEMES[info.colour || best(col)], colour: best(col), motifs };
}

const capital = t => /^[\x00-\u024f]+$/.test(t) ? t.toUpperCase() : t;
const words = info => { const w = `${info.title || ''} ${info.artist || ''}`.replace(/\(.*?\)|\bfeat\.?|\bft\.?|[,&·|]/gi, ' ').split(/\s+/).filter(x => [...x].length > 2 && !/^(the|and|for|you|your|from|with|this|that)$/i.test(x)); return [...new Set(w)].slice(0, 7); };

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
  pace: [12, 38], bends: [46, 5], fog: .0042, sky: 0, ground: 0, rain: .6, exposure: .92, haze: .0007, moon: { k: 0 }, hero: { kind: 'car', x: -2.1, roam: 1.1 },
  shots: {
    first: { h: 26, d: 34, x: 7, tilt: .1, fov: 58 }, start: [{ h: 2.2, d: 8.5, x: -.6, tilt: .015, fov: 64 }], open: [{ h: 11, d: 22, x: 2.5, tilt: .1, fov: 62 }, { h: .95, d: 5.6, x: 1.4, tilt: .05, fov: 62 }], street: [{ h: 1.75, d: 7.4, x: -.9, tilt: .035, fov: 66 }, { h: .85, d: 5.4, x: 1.2, tilt: .06, fov: 68 }, { h: 3.6, d: 10, x: -.2, tilt: .06, fov: 64 }],
    peak: [{ h: 1.35, d: 6.4, x: -.4, tilt: .075, fov: 74 }, { h: .72, d: 4.9, x: 1.3, tilt: .09, fov: 76 }, { h: 6.4, d: 12, x: 1.6, tilt: .11, fov: 72 }, { h: 1.6, d: 7.6, x: 2.9, tilt: .075, fov: 74 }], inside: [{ h: 1.5, d: 6.6, x: -.6, tilt: .03, fov: 70 }], under: [{ h: 1.4, d: 6.4, x: -.6, tilt: .03, fov: 68 }], end: [{ h: 2, d: 9, x: -.5, tilt: .03, fov: 60 }, { h: 16, d: 36, x: 3, tilt: .13, fov: 56 }]
  },
  build(F, L) {
    const R = L.rnd, W = words(F.info), full = (F.info.title || '').replace(/\(.*?\)/g, '').trim(), rects = L.letters([capital(full || 'MuViz'), ...W.map(w => ({ t: capital(w), stack: capital(w) === w.toUpperCase() && w.length < 12 }))]), end = L.length; F.titleRect = rects[0];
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
  pace: [3.6, 15], bends: [30, 0], fog: .0046, fogH: 26, sky: 1, ground: 1, rain: 0, exposure: 1.1, haze: .0004, far: 520, moon: { at: [-.2, .235, 1], r: .062, k: .2, c: [.72, .86, 1] }, hero: { kind: 'boat', x: 0, roam: 1.4 },
  shots: { first: { h: 7, d: 24, x: 4, tilt: .06, fov: 52 }, start: [{ h: 1.5, d: 13, x: 1.6, tilt: .045, fov: 56 }], open: [{ h: .8, d: 9, x: 2.2, tilt: .07, fov: 58 }, { h: 9, d: 26, x: -3, tilt: .08, fov: 56 }], street: [{ h: 1.6, d: 10, x: -1.8, tilt: .06, fov: 62 }, { h: .7, d: 7.4, x: 2.1, tilt: .08, fov: 64 }, { h: 4, d: 15, x: 1, tilt: .07, fov: 60 }], peak: [{ h: 1.1, d: 9, x: 1.4, tilt: .13, fov: 72 }, { h: 6, d: 17, x: -2, tilt: .12, fov: 68 }, { h: .7, d: 7.6, x: -1.9, tilt: .14, fov: 74 }], inside: [{ h: 1.3, d: 9, x: .9, tilt: .05, fov: 64 }], under: [{ h: 1.2, d: 9, x: .9, tilt: .05, fov: 62 }], end: [{ h: 2, d: 15, x: -1, tilt: .06, fov: 54 }, { h: 12, d: 34, x: 3, tilt: .08, fov: 50 }] },
  build(F, L) {
    const R = L.rnd, end = L.length, full = (F.info.title || '').replace(/\(.*?\)/g, '').trim(); F.titleRect = L.letters([full || 'MuViz'])[0]; const lamp = (x, y, s, k = 1, g = 1) => { L.put('lantern', KIND.lantern, x, y, s, [k, k, k], R() * 6, [R(), R() < .16 ? HUE.accent : HUE.key, g, R() < .5 ? CHAN.kick : CHAN.voice]); };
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
  pace: [5, 19], bends: [26, 2.4], fog: .0048, sky: 1, ground: 2, rain: .3, exposure: 1.2, haze: .0005, far: 460, moon: { k: 0 }, hero: { kind: 'spark', x: 0, y: 2.6, roam: 2.2 },
  shots: { first: { h: 13, d: 22, x: 2, tilt: .08, fov: 58 }, start: [{ h: 2.2, d: 11, x: .8, tilt: .07, fov: 62 }], open: [{ h: 1.5, d: 10, x: 1.6, tilt: .08, fov: 62 }, { h: 7.4, d: 18, x: -1.5, tilt: .06, fov: 60 }], street: [{ h: 1.8, d: 10, x: -1.2, tilt: .09, fov: 66 }, { h: 1, d: 8, x: 1.9, tilt: .12, fov: 68 }, { h: 4.6, d: 14, x: 0, tilt: .07, fov: 66 }], peak: [{ h: 1.4, d: 10, x: .6, tilt: .14, fov: 76 }, { h: 5.2, d: 14, x: -1.4, tilt: .12, fov: 74 }, { h: .8, d: 8, x: -2, tilt: .16, fov: 78 }], inside: [{ h: 1.6, d: 9, x: .4, tilt: .06, fov: 68 }], under: [{ h: 1.6, d: 9, x: .4, tilt: .05, fov: 66 }], end: [{ h: 2.4, d: 13, x: -.6, tilt: .09, fov: 60 }, { h: 14, d: 26, x: 2, tilt: .07, fov: 56 }] },
  build(F, L) {
    const R = L.rnd, W = words(F.info), full = (F.info.title || '').replace(/\(.*?\)/g, '').trim(), rects = L.letters([full || 'MuViz', ...W.map(capital)]), end = L.length; F.titleRect = rects[0]; const design = Math.floor(R() * 5);
    for (const p of F.places) {
      const a = F.at(p.a), b = p === F.places[F.places.length - 1] ? end : F.at(p.b), peak = p.kind === 'peak', calm = p.kind === 'open' || p.kind === 'start' || p.kind === 'end'; if (peak) L.mark(a, b, 2, p.e, 14);
      if (p.kind === 'inside' || p.kind === 'under') { // a covered lane of cloth and lamps
        tunnel(F, L, p, { r: 7, h: 6, kind: KIND.cloth, power: 70 }); continue; }
      L.beats(p.a, p.b, peak ? 3.2 : 6, (s, t, n) => { const y = 6 + (n % 3) * .8, sag = 1.3 + R(), m = 17, h = [HUE.key, HUE.accent, HUE.key, HUE.second][n % 4]; for (let i = 0; i <= m; i++) { const u = i / m * 2 - 1, lit = i === 5 || i === 12; L.light(u * 8.6, y - sag * (1 - u * u), s + u * (n % 2 ? 2.4 : -2.4), { hue: lit ? HUE.key : i % 4 === 3 ? HUE.window : h, power: lit ? (peak ? 44 : 60) : 0, chan: CHAN.kick, reach: 17, down: .1, size: .17, glow: 1.5 }); } for (const x of [-8.7, 8.7]) L.put('box', KIND.plain, x, 0, s, [.14, y + .4, .14], 0, [R(), .5, 0, 0]); });
      if (peak) for (const side of [-1, 1]) for (let s = a + 5; s < b; s += 7.6) L.put('sheet', KIND.arcade, side * 8.1, 0, s + 3.8, [7.6, 8.2, 0], side * Math.PI / 2, [design, 1, Math.floor(s / 7.6), 0]);
      L.beats(p.a + .05, p.b, peak ? 26 : 46, (s, t, n) => { const w = 24, h = 17; L.put('sheet', KIND.arch, 0, 0, s, [w, h, 0], 0, [design + n % 2 * .5, peak ? 1 : calm ? .35 : .6, n, 0]); for (const x of [-7.5, 7.5]) L.light(x, 6, s - 2, { hue: n % 2 ? HUE.accent : HUE.key, power: 90, chan: CHAN.kick, reach: 26, down: 0, size: .01, glow: 0 }); L.light(0, 12, s - 2, { hue: HUE.second, power: 60, chan: CHAN.snare, reach: 26, down: 0, size: .01, glow: 0 }); if (rects.length) { const r = rects[n % rects.length], g = Math.min(1.9, 9 / r.a); L.put('sheet', KIND.sign, 0, 7.5, s - .4, [g * r.a, g, (n % 2 ? HUE.second : HUE.accent) + .001], 0, [r.u0, r.v0, r.u1, r.v1]); } }, F.map.bars);
      if (!calm) for (const side of [-1, 1]) for (let s = a; s < b; s += peak ? .62 : 1.7) { const row = R(); L.put('sheet', KIND.crowd, side * (3.7 + row * 3.4), 0, s + R(), [1.3, 1.95 + R() * .35, 0], (R() - .5) * .8 + side * .5, [R(), side, peak ? 1 : .35, 0]); }
      if (peak) L.beats(p.a, p.b, 42, (s, t, n) => { for (const side of [-1, 1]) L.beam(side * 9.5, .4, s, 60, 4.2, n % 2 ? HUE.accent : HUE.second, CHAN.kick, side * -.3); }, F.map.bars);
      if (peak) { let last = -9; for (const t of [p.a, ...F.map.snareTimes.filter(t => t >= p.a && t < p.b)]) { if (t - last < .85) continue; last = t; const big = t === p.a && p.drop; for (let k = 0; k < (big ? 4 : 1); k++) L.rockets.push({ t: t + k * .12, x: (R() - .5) * 80, y: 34 + R() * 30, ahead: 95 + R() * 60, hue: Math.floor(R() * 3), size: (big ? 24 : 15) + R() * 9, seed: R() }); } }
    }
    for (const side of [-1, 1]) for (const row of [0, 1]) for (let s = -10; s < end;) { const len = 7 + R() * 9, c = s + len / 2, w = 9 + R() * 5, p = F.placeAt(F.timeAt(s)); s += len + (R() < .1 ? 6 : .1); if (p.kind === 'inside') continue; L.put('box', KIND.facade, side * ((row ? 30 + R() * 14 : p.kind === 'peak' ? 15 + R() * 3 : 10.6 + R() * 1.2) + w / 2), 0, c, [w, row ? 10 + R() * 16 : 5.5 + R() * 6.5, len], 0, [R(), Math.floor(R() * 3), .42, row]); }
  },
  bits: [[2, 900, (v, f) => clamp(v.e * 2 - .8)], [3, 300, (v) => .35 * v.e]],
  act(stage, F, v, f, t, more) { spark(stage, F, v, f, t, more); fire(stage, F, v, t); }
};

/** The one light that is with you from the first bar to the last. It sings with the voice and draws a line through the air. */
function spark(stage, F, v, f, t, more) { const K = F.set.hero, at = u => { const s = F.at(u) + (v.hero.s - v.s), x = Math.sin(u * .9) * K.roam * .7 + Math.sin(u * .37 + 2) * K.roam * .5, y = K.y + Math.sin(u * 1.3 + 1) * .7 + Math.sin(u * .53) * .5; return [x, y, s]; }, p = at(t), k = .8 + 1.5 * f.voice; more.push({ x: p[0], y: p[1], s: p[2], power: 26 * k, chan: 0, reach: 22, down: 0, hue: HUE.glow, seed: 0 }); stage.flares.push([p[0], p[1], p[2], .5, HUE.glow, 0, 0, 1.6 * k]); for (let i = 1; i < 60; i++) { const q = at(t - i * .010), w = 1 - i / 60; stage.flares.push([q[0], q[1] - i * .004, q[2], .05 + .10 * w, HUE.glow, 0, 0, .55 * w * w * k]); } }
function fire(stage, F, v, t) { const A = F.land.rockets; for (const r of A) { if (r.t > t) break; const age = t - r.t; if (age > 2.6) continue; const s = F.at(r.t) + r.ahead; stage.bursts.push({ u: { uAt: [r.x, r.y, s, r.seed], uInk: stage.colour(r.hue), uRim: stage.colour((r.hue + 1) % 3), uAge: age, uSizeR: r.size } }); } }

// ── A forest at night that lights up where the music touches it ──
const forest = {
  pace: [5, 21], bends: [34, 2.6], fog: .0075, fogH: 24, sky: 1, ground: 3, rain: 0, exposure: 1.3, haze: .0007, far: 300, moon: { at: [.25, .34, 1], r: .05, k: .22, c: [.8, .95, .95] }, hero: { kind: 'spark', x: 0, y: 1.7, roam: 1.8 },
  shots: { first: { h: 12, d: 20, x: 2, tilt: .04, fov: 56 }, start: [{ h: 1.5, d: 9, x: .8, tilt: .07, fov: 60 }], open: [{ h: .9, d: 7.5, x: 1.2, tilt: .1, fov: 60 }, { h: 5, d: 15, x: -1.5, tilt: .05, fov: 58 }], street: [{ h: 1.4, d: 8.4, x: -.9, tilt: .09, fov: 66 }, { h: .7, d: 6.6, x: 1.2, tilt: .12, fov: 68 }], peak: [{ h: 1.2, d: 8, x: .5, tilt: .13, fov: 76 }, { h: 3.6, d: 12, x: -1, tilt: .12, fov: 74 }, { h: .7, d: 6.8, x: -1.3, tilt: .14, fov: 78 }], inside: [{ h: 1.3, d: 8, x: .3, tilt: .06, fov: 68 }], under: [{ h: 1.3, d: 8, x: .3, tilt: .06, fov: 66 }], end: [{ h: 2, d: 11, x: -.5, tilt: .08, fov: 58 }] },
  build(F, L) {
    const R = L.rnd, end = L.length, full = (F.info.title || '').replace(/\(.*?\)/g, '').trim(); F.titleRect = L.letters([full || 'MuViz'])[0];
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
  pace: [7, 27], bends: [26, 0], fog: .0062, fogH: 60, sky: 0, ground: 2, rain: .1, exposure: 1, haze: .0005, far: 420, moon: { k: 0 }, hero: { kind: 'spark', x: 0, y: 2.1, roam: 2 },
  shots: { first: { h: 6, d: 18, x: 2, tilt: .03, fov: 58 }, start: [{ h: 1.8, d: 10, x: .8, tilt: .05, fov: 62 }], open: [{ h: 1, d: 8, x: 1.6, tilt: .08, fov: 62 }], street: [{ h: 1.6, d: 9, x: -1, tilt: .06, fov: 68 }, { h: .8, d: 7, x: 1.6, tilt: .1, fov: 70 }], peak: [{ h: 1.2, d: 8, x: .5, tilt: .08, fov: 78 }, { h: 4, d: 12, x: -1.2, tilt: .04, fov: 76 }, { h: .7, d: 7, x: -1.8, tilt: .12, fov: 80 }], inside: [{ h: 1.5, d: 8, x: .4, tilt: .04, fov: 70 }], under: [{ h: 1.5, d: 8, x: .4, tilt: .04, fov: 68 }], end: [{ h: 2, d: 12, x: -.6, tilt: .05, fov: 60 }] },
  build(F, L) {
    const R = L.rnd, end = L.length, W = words(F.info), full = (F.info.title || '').replace(/\(.*?\)/g, '').trim(), rects = L.letters([capital(full || 'MuViz'), ...W.map(capital)]); F.titleRect = rects[0];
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

export const SETTINGS = { drive, water, festival, forest, stage };

