// The director. Reads the map of the whole song and plans the show the way a music video is cut:
// one world per part of the song, the same world again when the chorus returns, shots that change on the bar,
// calm parts left to breathe, and the biggest look kept back for the biggest moment.
import { WORLDS } from './worlds/index.js';
import { PALETTES } from './palettes.js';

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export function dice(seed) { let s = (seed * 2654435761) >>> 0 || 1; const roll = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; for (let i = 0; i < 8; i++) roll(); return roll; }

function fit(id, s, map) {
  const w = WORLDS[id], L = w.likes, [lo, hi] = w.energy, off = Math.max(0, lo - s.energy, s.energy - hi);
  return 1 - off * 3.2 + (L.drums || 0) * (s.drums - .45) + (L.low || 0) * (s.low - .4) + (L.voice || 0) * (s.voice - .3) * 1.4 + (L.build || 0) * (s.build ? .45 : 0) + (L.drop || 0) * (s.drop ? .5 : 0) + (L.calm || 0) * (.5 - s.energy) + (L.major || 0) * (map.key.lean - .5) * .8 + (L.pace || 0) * (clamp(((map.bpm || 105) - 65) / 45) - .45);
}

function hueOf(hex) { const v = parseInt(hex.slice(1), 16), r = v >> 16, g = v >> 8 & 255, b = v & 255, M = Math.max(r, g, b), d = M - Math.min(r, g, b) || 1; return ((M === r ? (g - b) / d : M === g ? 2 + (b - r) / d : 4 + (r - g) / d) / 6 + 1) % 1; }
const hueGap = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };

/** Three palettes for the song: home for verses, bright for the high points, dusk for the quiet. hues come from the cover picture. */
export function choosePalettes(map, rnd, hues) {
  const energy = map.sections.reduce((a, s) => a + s.energy * (s.end - s.start), 0) / map.duration, joy = clamp(.1 + map.key.lean * .5 + map.mood.drums * .2 + energy * .25), warm = (map.key.lean - .5) * .8 + (rnd() - .5) * 1.4;
  const rate = (p, lift) => { let s = -Math.abs(p.lift - lift) * 1.1 - Math.abs(p.warm - warm) * .35 + rnd() * .5; if (hues?.length) s -= Math.min(...hues.map(h => Math.min(hueGap(h, hueOf(p.c[2])), hueGap(h, hueOf(p.c[3])) + .03))) * 6; return s; };
  const best = (lift, not) => PALETTES.filter(p => !not.includes(p)).map(p => [rate(p, lift) + (not.length ? Math.min(...not.map(n => hueGap(hueOf(p.c[2]), hueOf(n.c[2])))) * 3.2 : 0), p]).sort((a, b) => b[0] - a[0])[0][1];
  const home = best(joy, []), bright = best(Math.min(1, joy + .25), [home]), dusk = best(Math.max(0, joy - .4), [home, bright]), extra = best(joy, [home, bright, dusk]);
  return { home, bright, dusk, extra };
}

const nearBar = (map, t) => { let b = map.bars[0]; for (const x of map.bars) if (Math.abs(x - t) < Math.abs(b - t)) b = x; return b; };

export function plan(map, { seed = 1, hues = null, only = null } = {}) {
  const rnd = dice(seed), pals = choosePalettes(map, rnd, hues), ids = only || Object.keys(WORLDS), used = {}, looks = {}, acts = []; let last = null;
  const pick = (s, not = []) => {
    const luck = s === map.sections[0] ? .9 : .6; // openings are quiet more often than not: draw wider, or every song would start alike
   
    const r = ids.map(id => [fit(id, s, map) - (used[id] || 0) * .55 + rnd() * luck - (id === last || not.includes(id) ? 9 : 0), id]).sort((a, b) => b[0] - a[0])[0][1];
    used[r] = (used[r] || 0) + 1; last = r; return r;
  };
  // The main drop chooses first, so nothing spends its look too early.
  const main = map.sections.filter(s => s.drop).sort((a, b) => (b.jump + b.energy) - (a.jump + a.energy))[0] || map.sections.slice().sort((a, b) => b.energy - a.energy)[0];
  const star = pick(main); looks[main.label + 'x'] = null; last = null;
  let calmTurn = 0, lastPal = null; const tint = {};
  map.sections.forEach((s, i) => {
    // A part keeps its colours when it returns; neighbours never share them.
    const order = s === main ? [pals.bright] : s.energy < .34 ? (calmTurn++ % 2 ? [pals.home, pals.dusk] : [pals.dusk, pals.home]) : s.kind === 'peak' ? [pals.bright, pals.extra, pals.home] : i % 2 ? [pals.home, pals.extra] : [pals.extra, pals.home];
    const len = s.end - s.start, pal = tint[s.label] && tint[s.label] !== lastPal ? tint[s.label] : order.find(p => p !== lastPal) || order[0]; tint[s.label] = tint[s.label] || pal; lastPal = pal;
    // Long parts are told in acts; each act is its own world.
    const n = Math.max(1, Math.round(len / (s.energy > .7 ? 19 : 25))), marks = [s.start]; for (let k = 1; k < n; k++) marks.push(nearBar(map, s.start + len * k / n)); marks.push(s.end);
    const look = looks[s.label] || (looks[s.label] = { worlds: [], seed: rnd(), turns: 0 }); look.turns++;
    for (let k = 0; k < n; k++) {
      let a = marks[k], b = marks[k + 1]; if (n > 1 && b - a < 2) continue;
      let w = look.worlds[k]; if (!w || w === last || (used[w] || 0) >= 3) w = s === main && k === 0 && last !== star ? star : pick(s, s.start < main.start && used[star] < 2 ? [star] : []); else used[w]++; look.worlds[k] = w; last = w;
      const act = { a, b, world: w, seed: (look.seed + k * .37) % 1, pal, s, first: k === 0, turn: look.turns };
      // A build-up earns its own picture if it is long enough to climb.
      if (k === n - 1 && s.build && s.end - s.build > 5 && s.build - a > 6) { const t = nearBar(map, s.build); acts.push({ ...act, b: t }); const v = pick({ ...s, energy: .6 }, [star]); acts.push({ ...act, a: t, world: v, seed: rnd(), first: false, build: true }); } else acts.push(act);
    }
  });
  const cues = [], bar = 60 / map.bpm * map.metre;
  acts.forEach((x, i) => {
    const e = x.build ? .55 : x.s.energy, goal = e > .75 ? 4.6 : e > .52 ? 6.5 : e > .3 ? 9 : 11; let nb = 1; while (nb * 2 * bar <= goal * 1.35) nb *= 2;
    const shots = WORLDS[x.world].shots, bars = [...map.bars].filter(t => t >= x.a - .05 && t < x.b - bar * nb * .6), drop = x.first && x.s.drop, punch = drop && x.s.drums > .55;
    let how = 'cut', secs = 0, lead = 0; if (i) { if (punch) [how, secs, lead] = ['burst', 1.1, 0]; else if (e > .55 && acts[i - 1].s.energy > .4) [how, secs, lead] = ['dive', .9, .45]; else [how, secs, lead] = ['melt', e < .35 ? 3.4 : 2.4, 1.2]; }
    let shot = (Math.floor(x.seed * 7) + x.turn) % shots;
    cues.push({ t: Math.max(0, x.a - lead), world: x.world, shot, seed: x.seed, how, secs, pal: x.pal.c, palId: x.pal.id, form: Math.floor(rnd() * 5), hit: drop, act: i });
    for (let k = nb; k < bars.length; k += nb) { shot = (shot + 1 + (rnd() > .6 ? 1 : 0)) % shots; cues.push({ ...cues[cues.length - 1], t: bars[k], shot, how: e > .5 ? 'cut' : 'melt', secs: e > .5 ? 0 : 1.5, hit: false }); }
  });
  cues.forEach((c, i) => c.end = cues[i + 1]?.t ?? map.duration);
  return { cues, palettes: Object.fromEntries(Object.entries(pals).map(([k, v]) => [k, v.id])), star };
}

/** Runs a planned show, or makes one up from what it hears when the song can't be read ahead. */
export class Show {
  constructor(engine, ear, { map = null, seed = 1, hues = null, only = null } = {}) {
    this.e = engine; this.ear = ear; this.rnd = dice(seed); this.i = -1; this.t = -1;
    if (map) { this.plan = plan(map, { seed, hues, only }); this.cues = this.plan.cues; } else this.live = { bag: [], next: 0, pals: PALETTES.slice().sort(() => this.rnd() - .5), p: 0 };
  }
  /** Compile the worlds the next minute needs, a few at a time. */
  prepare() { if (this.cues) for (let i = Math.max(0, this.i), n = 0; i < this.cues.length && n < 3; i++) if (!this.e.warm(this.cues[i].world)) n++; }
  skip() { this.nudge = (this.nudge || 0) + 1; }
  update(f, dt) {
    if (!this.cues) return this.improvise(f, dt);
    const c = this.cues, jumped = Math.abs(f.t - this.t) > .6 || this.t < 0; this.t = f.t; let i = this.i < 0 || jumped ? 0 : this.i; while (i + 1 < c.length && c[i + 1].t <= f.t) i++;
    if (i !== this.i) {
      const q = c[i], prev = c[this.i]; this.i = i; let w = q.world; if (this.swap && this.swap.act === q.act) w = this.swap.world; if (!this.e.usable(w)) w = Object.keys(WORLDS).find(id => this.e.usable(id));
      this.e.show({ ...q, world: w, shot: q.shot % WORLDS[w].shots, how: jumped || !prev ? 'cut' : q.how });
    }
    if (this.nudge) { this.nudge = 0; const q = c[i], now = this.e.b || this.e.a, ids = Object.keys(WORLDS).filter(id => id !== now.world && this.e.usable(id)); const w = ids[Math.floor(this.rnd() * ids.length)]; this.swap = { act: q.act, world: w }; this.e.show({ ...q, pal: PALETTES[Math.floor(this.rnd() * PALETTES.length)].c, world: w, seed: this.rnd(), shot: 0, how: 'dive', secs: .9 }); }
    const q = c[i], L = (f.t - q.t) / Math.max(.1, q.end - q.t); if (this.e.b) this.e.b.life = L; else if (this.e.a) this.e.a.life = L; return q;
  }
  improvise(f) {
    const L = this.live, now = f.t, first = !L.world, drop = f.sinceDrop < .1 && now - (L.at || -9) > 4, due = now > L.next && f.barPhase < .12;
    if (first || drop || due || this.nudge) {
      const big = first || drop || this.nudge || (L.n = (L.n || 0) + 1) % 4 === 0; this.nudge = 0; L.at = now; L.next = now + (f.energy > .6 ? 5 : 9);
      if (big) {
        const ids = Object.keys(WORLDS).filter(id => this.e.usable(id) && id !== L.world), s = { energy: f.energy, drums: .6, low: f.low, voice: f.voice, drop, build: 0 }; L.world = ids.map(id => [fit(id, s, { key: { lean: .5 } }) + this.rnd() * .9 - (L.bag.includes(id) ? 1.2 : 0), id]).sort((a, b) => b[0] - a[0])[0][1]; L.bag.push(L.world); if (L.bag.length > 5) L.bag.shift(); L.seed = this.rnd(); L.shot = 0;
        L.pal = L.pals[L.p++ % L.pals.length].c; this.e.show({ pal: L.pal, world: L.world, shot: 0, seed: L.seed, form: Math.floor(this.rnd() * 5), how: first ? 'cut' : drop ? 'burst' : 'melt', secs: drop ? 1.1 : 2.2 });
      } else this.e.show({ pal: L.pal, world: L.world, shot: L.shot = (L.shot + 1) % WORLDS[L.world].shots, seed: L.seed, form: 0, how: f.energy > .5 ? 'cut' : 'melt', secs: 1.6 });
    }
  }
}
