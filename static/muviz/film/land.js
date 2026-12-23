// The place a song is played in: where every lamp, wall, sign and car stands, sorted along the road so that
// only what is around you is drawn.
import { dice } from './tools.js';

export const AHEAD = 5; // things leave the edge of your eye about this far in front of you, so that is where the beat is put
export const HUE = { key: 0, accent: 1, second: 2, glow: 3, window: 4, haze: 5 };
export const CHAN = { steady: 0, kick: 1, snare: 2, voice: 3, band: 4, level: 5 };
export const KIND = { plain: 0, facade: 1, lamp: 2, car: 3, sign: 4, portal: 5, tunnel: 6, light: 7, rock: 8, lantern: 9, stone: 10, tree: 11, arch: 12, crowd: 13, cave: 14, cloth: 15, screen: 16, boat: 17, arcade: 18, idol: 19, wing: 20, gold: 21, code: 22, blossom: 23, drape: 24, snowy: 25, wall: 26, coffer: 27, frond: 28, lacquer: 29 };

export class Land {
  constructor(film) { this.film = film; this.rnd = dice(film.seed * 7 + 3); this.groups = {}; this.lights = []; this.beams = []; this.traffic = []; this.rockets = []; this.type = null; this.map = new Uint8Array(2048 * 4); this.length = film.length + 700; }
  put(mesh, kind, x, y, s, size, rot = 0, c = [0, 0, 0, 0]) { (this.groups[mesh] ||= []).push([x, y, s, rot, size[0], size[1], size[2], kind, ...c]); }
  /** A light that really lights things. power is its strength, reach how far it carries, down how much it points at the ground. */
  light(x, y, s, { hue = 0, power = 30, chan = 1, reach = 26, down = .8, size = .5, seed = 0, glow = 1 } = {}) { this.lights.push({ x, y, s, hue, power, chan, reach, down, size, seed: seed || this.rnd(), glow }); }
  beam(x, y, s, len, r, hue, chan, tilt = 0) { this.beams.push([x, y, s, 0, r, len, r, tilt, hue, chan, this.rnd(), 0]); }
  mark(a, b, ch, v, soft = 12) { const n = 2048, L = this.length, i0 = Math.max(0, Math.floor((a - soft) / L * n)), i1 = Math.min(n - 1, Math.ceil((b + soft) / L * n)); for (let i = i0; i <= i1; i++) { const s = (i + .5) / n * L, k = Math.min(1, Math.max(0, (s - a) / soft + .5), Math.max(0, (b - s) / soft + .5)); this.map[i * 4 + ch] = Math.max(this.map[i * 4 + ch], 255 * v * k); } }
  /** Walk the beats, but never closer together than gap metres. */
  beats(a, b, gap, fn, list = this.film.map.beats) { let last = -1e9, n = 0; for (const t of list) { if (t < a || t >= b) continue; const s = this.film.at(t) + AHEAD; if (s - last >= gap) { fn(s, t, n++); last = s; } } }
  /** Words as signs. typeset draws them once into one picture of distances. */
  letters(words, font) { const make = this.film.info.typeset; if (!make || !words.length) { this.type = null; return []; } this.type = make(words, { font }); return this.type.rects; }
  done() {
    const pack = a => { a.sort((p, q) => p[2] - q[2]); return { n: a.length, s: Float64Array.from(a, r => r[2]), d: Float32Array.from(a.flat()), long: a.reduce((m, r) => Math.max(m, Math.abs(r[6])), 0) }; }; for (const k in this.groups) this.groups[k] = pack(this.groups[k]); this.beams = pack(this.beams);
    this.lights.sort((a, b) => a.s - b.s); this.glows = { n: this.lights.length, s: Float64Array.from(this.lights, l => l.s), d: Float32Array.from(this.lights.flatMap(l => [l.x, l.y, l.s, l.size, l.hue, l.chan, l.seed, l.glow])) }; this.traffic.sort((a, b) => a.t - b.t); this.rockets.sort((a, b) => a.t - b.t);
  }
}
