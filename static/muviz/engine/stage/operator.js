// The camera operator. The director says how close, how the camera moves and why; the operator finds where to stand. For every shot many
// places are tried, and the one is kept from which the hero can be seen all the way through, with something near, something far, and
// the picture not split down the middle.
import { clamp, mix, smooth, dice, wander } from '../../voyage/maths.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** How far away, in lengths of the hero, and how wide the lens is, in degrees from top to bottom. */
const SIZES = { detail: [0.55, 34], near: [1.05, 36], middle: [2.3, 38], wide: [3.5, 44], vast: [7.5, 50] };
/** Where the camera may stand around the hero (0: ahead of it, looking back; PI: behind it), how high, and how it moves during the shot. */
const MOVES = {
  'hold': { around: [0.3, 2.2], up: [-0.15, 0.3], drift: 0.05 }, 'draw back': { around: [2.2, 3.1], up: [0.1, 0.4], out: [0.55, 1.5] }, 'follow': { around: [2.3, 3.0], up: [0.05, 0.3], drift: 0.12 }, 'look ahead': { around: [2.7, 3.14], up: [0.1, 0.3], out: [1, 0.8], ahead: 0.6 },
  'beside': { around: [1.2, 1.9], up: [-0.05, 0.2], drift: 0.25 }, 'alongside': { around: [1.1, 2.0], up: [0, 0.25], drift: 0.4 }, 'pass close': { around: [0.5, 1.2], up: [-0.1, 0.2], swing: 1.3 }, 'from ahead': { around: [0.15, 0.6], up: [-0.1, 0.15], out: [1.35, 0.8] },
  'same move as before': { around: [1.1, 2.0], up: [0, 0.25], drift: 0.4 }, 'drift': { around: [1.5, 2.9], up: [0.2, 0.5], swing: 0.35 }, 'push in slowly': { around: [0.4, 1.5], up: [-0.05, 0.2], out: [1.25, 0.7] }, 'thrown back': { around: [0.2, 0.8], up: [-0.2, 0.05], out: [0.6, 1.4], fast: true },
  'by hand': { around: [1.0, 2.4], up: [-0.1, 0.2], drift: 0.2, shake: 1 }, 'find it again': { around: [1.4, 2.6], up: [0.1, 0.35], out: [1.4, 0.95] }, 'burst open': { around: [2.4, 3.1], up: [0.05, 0.25], out: [0.35, 1.25], fast: true }, 'race past': { around: [0.4, 1.0], up: [-0.1, 0.1], swing: 1.8 },
  'circle': { around: [0.8, 2.4], up: [0.1, 0.35], swing: 1.1 }, 'glide': { around: [1.3, 2.6], up: [0.05, 0.3], drift: 0.3 }, 'rise': { around: [1.8, 3.0], up: [0.1, 0.2], lift: 0.8 },
  // For the show: through the crowd, up at the sky, over the roofs, and small before something huge.
  'sweep': { around: [0.7, 1.5], up: [0, 0.02], swing: 0.6, eye: 1.75 }, 'walk': { around: [2.5, 3.0], up: [0, 0.02], drift: 0.3, out: [1.15, 0.85], eye: 1.7 }, 'look up': { around: [2.7, 3.14], up: [-0.02, 0.05], drift: 0.15 }, 'fly over': { around: [2.2, 3.0], up: [0.55, 0.8], out: [1.3, 0.8] }, 'before the giant': { around: [2.7, 3.14], up: [-0.02, 0.06], out: [0.9, 1.15] },
};

export class Operator {
  /** way: where the hero goes. shots: from the director. hero: { size, rise, back }, see heroes.js. sight: metres after
      which the hero is lost, in the air or in the size of the picture. solids: upright cylinders { x, z, radius, top }. ground(x, z). */
  constructor({ way, shots, hero, solids, ground, seed, sight = Infinity }) {
    Object.assign(this, { sight: typeof sight === 'function' ? sight : () => sight, way, hero: hero.size, rise: hero.rise, back: hero.back, ground, seed }); this.grid = new Map();
    for (const s of solids) for (let i = Math.floor((s.x - s.radius) / 40); i <= Math.floor((s.x + s.radius) / 40); i++) for (let j = Math.floor((s.z - s.radius) / 40); j <= Math.floor((s.z + s.radius) / 40); j++) { const k = i + ':' + j; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(s); }
    this.solids = solids; let last = null; this.shots = shots.map((shot, i) => (last = this.stand(shot, dice(seed * 131 + i * 977), last)));
  }
  /** Send one shot back: the judge has looked at it and it is no good. Another place is found, further down the operator's own list. */
  again(i) { const old = this.shots[i]; this.shots[i] = this.stand({ ...old, how: undefined }, dice(this.seed * 131 + i * 977 + 7919 * ((old.tries || 0) + 1)), this.shots[i - 1]); this.shots[i].tries = (old.tries || 0) + 1; }
  /** Is anything solid between two points? */
  blocked(a, b, t) {
    const d = sub(b, a), l = Math.hypot(d[0], d[2]), seen = new Set(), steps = Math.max(1, Math.ceil(l / 20));
    for (let q = 0; q <= steps; q++) for (const s of this.grid.get(Math.floor((a[0] + d[0] * q / steps) / 40) + ':' + Math.floor((a[2] + d[2] * q / steps) / 40)) || []) {
      if (seen.has(s) || s.since > t || s.until < t) continue; seen.add(s); const e = clamp(((s.x - a[0]) * d[0] + (s.z - a[2]) * d[2]) / (l * l || 1)), x = a[0] + d[0] * e - s.x, z = a[2] + d[2] * e - s.z; const y = a[1] + d[1] * e; if (Math.hypot(x, z) < s.radius && y < s.top && y > s.low) return true;
    }
    return false;
  }
  stand(shot, r, last) {
    const [away, fov] = SIZES[shot.size], how = MOVES[shot.move] || MOVES.hold; let best = null, top = -Infinity;
    // When no place at the wished distance is any good, step closer and look again; then from higher up, over the roofs; then from very close.
    for (const [nearer, higher] of [[1, 0], [0.7, 0], [0.45, 0], [0.8, 0.45], [0.55, 0.8], [0.28, 0.1]]) { if (top > -0.4) break; for (let k = 0; k < 60; k++) {
      const c = { ...shot, how, near: nearer, fov: fov * r.in(0.92, 1.08), far: Math.min(away * this.hero * nearer * r.in(0.8, 1.25), this.sight((shot.from + shot.to) / 2) / Math.max(1, ...(how.out || []))), side: r.side(), around: r.in(...how.around), up: r.in(...how.up) + higher, aside: r.in(0.12, 0.3) * (shot.heroSide === 'left' ? 1 : -1), roll: r.in(-0.03, 0.03), luck: r.int(0, 9999) }; let s = 0.6 * r();
      for (const u of [0.02, 0.35, 0.7, 0.98]) {
        const at = mix(shot.from, shot.to, u), v = this.look(c, at), H = this.middle(this.way.at(at)), floor = this.ground(v.p[0], v.p[2], at);
        if (v.p[1] < floor + 1.2) s -= 4; if (this.blocked(v.p, H, at)) s -= 3;
        // The land must not stand between us and the hero, nor fill the lower half of the picture from close by.
        s -= this.buried(v, H, at) * 3 + this.crowded(v, at) * 2.6;
        // Something close by at the side of the picture gives depth; a wall across it does not.
        const near = this.beside(v.p, at); s += Math.min(2, near) * 0.25;
      }
      if (last && last.side === c.side) s += 0.35; // stay on one side of the hero, or left and right get lost
      // The whole way of the camera has to be free, not only the places looked at above: half a second inside a wall is half a second of black.
      for (let q = 0, n = Math.ceil((shot.to - shot.from) / 0.35); q <= n && s > top; q++) { const t = mix(shot.from, shot.to, q / n); if (this.inside(this.look(c, t).p, 2.5, t)) s -= 40; }
      if (last && !shot.cut && s > top) for (let q = 1; q < 9 && s > top; q++) { const e = q / 9, t = shot.from + this.passage(c) * e, v = this.between(last, c, t, smooth(0, 1, smooth(0, 1, e))); if (this.inside(v.p, 1.5, t)) s -= 14; else if (this.blocked(v.p, this.middle(this.way.at(t)), t)) s -= 0.4; }
      if (s > top) { top = s; best = c; }
    } }
    // The main light stands behind what we look at, a little to one side: that is what gives a dark thing a bright edge, and haze its beams.
    const m = this.look(best, mix(shot.from, shot.to, 0.5)), side = r.side() * r.in(0.25, 0.75), a = Math.atan2(m.f[0], m.f[2]) + side; best.light = [Math.sin(a), Math.cos(a)];
    best.worth = top;
    // If every way from the last place leads through a wall, there has to be a cut after all.
    if (last && !best.cut) for (let q = 1; q < 16; q++) { const e = q / 16, t = shot.from + this.passage(best) * e; if (this.inside(this.between(last, best, t, smooth(0, 1, smooth(0, 1, e))).p, 0.4, t)) { best.cut = true; break; } }
    return best;
  }
  /** How many solid things stand close to a point without touching it. */
  beside(p, t) { const i = Math.floor(p[0] / 40), j = Math.floor(p[2] / 40), seen = new Set(); let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of this.grid.get((i + a) + ':' + (j + b)) || []) { if (seen.has(o) || o.since > t || o.until < t) continue; seen.add(o); const d = Math.hypot(o.x - p[0], o.z - p[2]) - o.radius; if (d > 2 && d < 26) n++; } return n; }
  /** How much of the line to the hero runs through the land. */
  buried(v, H, t) { let n = 0; for (let k = 1; k < 8; k++) { const q = k / 8, x = mix(v.p[0], H[0], q), z = mix(v.p[2], H[2], q); if (mix(v.p[1], H[1], q) < this.ground(x, z, t) + 1) n++; } return n / 7; }
  /** Whether the land rises into the picture right in front of the lens. */
  crowded(v, t) {
    const side = unit(cross(v.f, [0, 1, 0])), wide = Math.tan(v.fov * Math.PI / 360) * 1.78; let n = 0;
    for (const d of [5, 11, 20]) for (const a of [-0.6, 0, 0.6]) { const x = v.p[0] + (v.f[0] + side[0] * a * wide) * d, z = v.p[2] + (v.f[2] + side[2] * a * wide) * d, line = v.p[1] + (v.f[1] - Math.tan(v.fov * Math.PI / 360) * 0.22) * d; if (this.ground(x, z, t) > line) n++; }
    return n / 9;
  }
  /** t: when; without it everything counts that ever stands there. */
  inside(p, margin, t) { return (this.grid.get(Math.floor(p[0] / 40) + ':' + Math.floor(p[2] / 40)) || []).some((s) => !(s.since > t || s.until < t) && p[1] < s.top + margin && p[1] > s.low - margin && Math.hypot(p[0] - s.x, p[2] - s.z) < s.radius + margin); }

  /** The middle of the hero, which is what a camera looks at. */
  middle(h) { return [h.x - Math.sin(h.heading) * this.back, h.y + this.rise, h.z - Math.cos(h.heading) * this.back]; }

  /** Where the camera is and how it looks, for one shot at a moment. */
  look(c, t) {
    const h = this.way.at(t), how = c.how, u = clamp((t - c.from) / Math.max(0.1, c.to - c.from)), e = how.fast ? 1 - (1 - u) ** 4 : smooth(0, 1, u) * 0.6 + u * 0.4, centre = this.middle(h);
    const angle = h.heading + c.side * (c.around + (how.swing || 0) * (e - 0.5) + (how.drift || 0) * (e - 0.5)), out = how.out ? mix(how.out[0], how.out[1], e) : 1, lift = c.up + (how.lift || 0) * e, d = c.far * out, ce = Math.cos(lift);
    const p = [centre[0] + Math.sin(angle) * ce * d, centre[1] + Math.sin(lift) * d, centre[2] + Math.cos(angle) * ce * d], low = this.ground(p[0], p[2], t) + 1.6; if (how.eye) p[1] = low - 1.6 + how.eye; else if (p[1] < low) p[1] = low;
    // Look past the hero, so that it stands to one side with room in front of it.
    const sight = c.on && c.on !== 'crowd' ? this.beyond(c, t, h, p) : null; if (sight) return sight;
    const ahead = how.ahead ? add(centre, [Math.sin(h.heading), 0, Math.cos(h.heading)], how.ahead * d) : centre, f0 = unit(sub(ahead, p)), side = unit(cross(f0, [0, 1, 0])), span = d * Math.tan(c.fov * Math.PI / 360) * 1.78, f1 = unit(sub(add(ahead, side, c.aside * span * 1.2), p));
    const s = this.seed + c.luck, live = (how.shake ? 1 : 0.28), f = unit(add(add(f1, side, live * 0.012 * (wander(t * 0.7, s) + 0.5 * wander(t * 1.9, s + 3))), [0, 1, 0], live * 0.01 * (wander(t * 0.8, s + 7) + 0.5 * wander(t * 2.1, s + 9)))), rr = unit(cross(f, [0, 1, 0])), up0 = cross(rr, f), roll = c.roll + live * 0.012 * wander(t * 0.4, s + 11);
    return { p, f, u: unit(add(up0, rr, Math.tan(roll))), fov: c.fov, focus: Math.max(1, dot(sub(centre, p), f)), open: { detail: 1.7, near: 1.15, middle: 0.7, wide: 0.4, vast: 0.25 }[c.size], shot: c, along: u };
  }
  /** Shots that look past the hero at what is larger than it: the camera stays low behind it, so that it is small in front. */
  beyond(c, t, h, p) {
    if (c.on === 'all') return null; if (c.on === 'world') return this.beholding(c, t, h);
    const far = c.on === 'giant' && this.sights?.giant ? this.sights.middle('giant', t) : [h.x + Math.sin(h.heading) * 90, h.y + 46, h.z + Math.cos(h.heading) * 90], centre = this.middle(h), to = [Math.sin(h.heading), 0, Math.cos(h.heading)], side = unit(cross(to, [0, 1, 0])), d = Math.min(c.far, this.hero * 2.4 + 6), u = clamp((t - c.from) / Math.max(0.1, c.to - c.from));
    const q = [centre[0] - to[0] * d * (1 + 0.25 * u) + side[0] * d * 0.22 * c.side, centre[1] + this.hero * 0.12, centre[2] - to[2] * d * (1 + 0.25 * u) + side[2] * d * 0.22 * c.side], low = this.ground(q[0], q[2], t) + 1.3; if (q[1] < low) q[1] = low; void p;
    const f = unit(add(unit(sub(far, q)), unit(sub(centre, q)), c.on === 'giant' ? 0.7 : 0.6)), rr = unit(cross(f, [0, 1, 0])), live = 0.012 * wander(t * 0.9, this.seed + c.luck); return { p: q, f, u: unit(add(cross(rr, f), rr, live)), fov: c.on === 'giant' ? 58 : 56, focus: Math.max(2, len(sub(far, q)) * 0.6), open: 0.2, shot: c, along: u };
  }
  /** The world itself: from behind and above the hero, far ahead along the way, where things come up. The hero is small in it. */
  beholding(c, t, h) {
    const u = clamp((t - c.from) / Math.max(0.1, c.to - c.from)), to = [Math.sin(h.heading), 0, Math.cos(h.heading)], side = unit(cross(to, [0, 1, 0])), centre = this.middle(h), d = (this.hero * (c.size === 'vast' ? 2.6 : 1.7) + 7) * (0.85 + 0.35 * u) * (0.75 + (c.luck % 71) * 0.008) * (c.near ?? 1), low_ = c.luck % 3 === 0, turn = c.side * (0.15 + (c.luck % 100) * 0.009 - 0.5 * u), back = add(add([0, 0, 0], to, -Math.cos(turn)), side, Math.sin(turn));
    const q = add(centre, back, d); q[1] += low_ ? -this.rise - 0.4 + 0.10 * d * u : d * (0.12 + (c.luck % 37) * 0.006 + 0.22 * u) + 1.2; const low = this.ground(q[0], q[2], t) + 1.8; if (q[1] < low) q[1] = low; const far = add(centre, to, 60 + d); far[1] += c.size === 'vast' ? 12 : 7;
    const f = unit(add(unit(sub(far, q)), unit(sub(centre, q)), 0.55)), rr = unit(cross(f, [0, 1, 0])), live = 0.008 * wander(t * 0.5, this.seed + c.luck); return { p: q, f, u: unit(add(cross(rr, f), rr, live)), fov: 54, focus: Math.max(3, d * 1.8), open: 0.18, shot: c, along: u };
  }
  /** How long the camera takes to come from the shot before: it never hurries, and never needs all of the shot for it. */
  passage(c) { return Math.min(9, (c.to - c.from) * 0.7); }
  /** Which way round the hero it goes, decided once when it sets out. Without that it could change its mind half-way. */
  round(a, b) {
    const known = (this.rounds ??= new WeakMap()).get(b); if (known?.a === a) return known.turn; const C = this.middle(this.way.at(b.from)), angle = (c) => { const v = this.look(c, b.from); return Math.atan2(v.p[0] - C[0], v.p[2] - C[2]); }, d = angle(b) - angle(a), turn = Math.atan2(Math.sin(d), Math.cos(d)); this.rounds.set(b, { a, turn }); return turn;
  }
  /** The same moment seen on the way from one place to the next. The camera goes round the hero, not through it, and a little higher in the middle. */
  between(a, b, t, e) {
    const A = this.look(a, t), B = this.look(b, t), C = this.middle(this.way.at(t)), rel = (v) => { const x = v.p[0] - C[0], y = v.p[1] - C[1], z = v.p[2] - C[2]; return { a: Math.atan2(x, z), d: Math.max(0.5, Math.hypot(x, z)), y }; }, p = rel(A), q = rel(B), first = this.round(a, b); let turn = q.a - p.a; turn -= Math.PI * 2 * Math.round((turn - first) / (Math.PI * 2));
    const angle = p.a + turn * e, far = Math.exp(mix(Math.log(p.d), Math.log(q.d), e)), P = [C[0] + Math.sin(angle) * far, C[1] + mix(p.y, q.y, e) + Math.sin(Math.PI * e) * Math.min(6, far * 0.10), C[2] + Math.cos(angle) * far], low = this.ground(P[0], P[2], t) + 1.5; if (P[1] < low) P[1] = low;
    // Where it looks passes from one to the other by way of the hero, so that it never looks at nothing.
    const home = unit(sub(C, P)), through = Math.sin(Math.PI * e) * (0.6 + 1.3 * Math.max(0, 0.4 - dot(A.f, B.f))), f = unit(add(add(A.f.map((v) => v * (1 - e)), B.f, e), home, through)), side = unit(cross(f, [0, 1, 0])), up = cross(side, f); return { ...B, p: P, f, u: unit(add(up, side, 0.006 * wander(t * 0.5, this.seed))), fov: mix(A.fov, B.fov, e), focus: Math.exp(mix(Math.log(A.focus), Math.log(B.focus), e)), open: mix(A.open, B.open, e) };
  }
  /** Where the camera is at a moment of the song. One take: only a shot marked as a cut starts anew. take: a number that changes at cuts. */
  at(t) {
    let i = 0; while (i + 1 < this.shots.length && this.shots[i + 1].from <= t) i++; const c = this.shots[i], before = this.shots[i - 1], long = this.passage(c); let take = 0; for (let k = 0; k <= i; k++) if (this.shots[k].cut) take++;
    const v = before && !c.cut && t < c.from + long ? this.between(before, c, t, smooth(0, 1, smooth(0, 1, (t - c.from) / long))) : this.look(c, t); v.take = take; return v;
  }
}
