// The director. Before anything is built it answers one question: what is this song about? The answer is a treatment: one sentence,
// one hero, a story that changes from part to part, a moment that everything leads to, and the shots, each with a reason.
//
// It invents many treatments, asks of each what a director would ask, and keeps the one that belongs to this song most.
import { intensities } from '../voyage/journey.js';
import { dice } from '../voyage/maths.js';
import { actsOf } from './acts.js';
import { journeyOf } from './journey.js';
import { HEROES, GROUNDS, HOURS, WANTS, FORCES, ENDS, MOTIFS, GOAL_ON, CANNOT } from './story.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const capital = (s) => s[0].toUpperCase() + s.slice(1);

/** How strongly a song calls for something. Traits count from their middle; images only when the words carry them. */
function call({ likes = {}, images = {} }, profile) {
  let sum = 0;
  for (const [trait, weight] of Object.entries(likes)) sum += weight * ((profile.traits[trait] ?? 0.5) - 0.5) * 2;
  for (const [image, weight] of Object.entries(images)) sum += weight * (profile.images[image] || 0) * 1.3;
  return sum;
}

/** One way to cast the story. Null when the pieces don't belong together. */
function cast(r, calls, can, where) {
  // Strong calls are chosen far more often, but nothing is ruled out: that is where surprises come from.
  const choose = (kind, keys) => { const odds = {}; for (const k of keys) odds[k] = Math.exp(1.5 * calls[kind][k]); return r.pick(odds); };
  const hero = choose('heroes', can), ground = choose('grounds', where?.length ? where : HEROES[hero].on), want = choose('wants', Object.keys(WANTS));
  if (CANNOT[want]?.includes(hero)) return null;
  const goals = WANTS[want].goals.filter((g) => !GOAL_ON[g] || GOAL_ON[g].includes(ground)); if (!goals.length) return null;
  const motifs = Object.keys(MOTIFS).filter((m) => MOTIFS[m].on.includes(ground));
  return {
    hero, ground, want, goal: goals[r.int(0, goals.length - 1)], hour: choose('hours', Object.keys(HOURS)),
    force: choose('forces', GROUNDS[ground].forces), end: choose('ends', WANTS[want].ends), motif: choose('motifs', motifs),
  };
}

/** Would it be wrong for another song? What the listener's other songs already have calls less, so that no two songs share a hero
    as long as there is another one left that fits. */
const WORN = { heroes: ['hero', 7], grounds: ['ground', 0.7], wants: ['want', 0.7], ends: ['end', 0.6], hours: ['hour', 0.4], forces: ['force', 0.4], motifs: ['motif', 0.4] };
function wear(calls, others) { for (const [kind, [name, much]] of Object.entries(WORN)) for (const o of others) if (o[name] in calls[kind]) calls[kind][o[name]] -= much; }

/** What a director would ask: how much of this belongs to this song? More is better. */
const judge = (c, calls) => 1.3 * calls.heroes[c.hero] + calls.grounds[c.ground] + 0.8 * calls.wants[c.want] + 0.7 * calls.hours[c.hour] + 0.6 * calls.ends[c.end] + 0.4 * calls.forces[c.force] + 0.3 * calls.motifs[c.motif];

/** The parts of the song as steps of the story. */
export function arcOf(sections) {
  const force = intensities(sections), last = sections.length - 1, end = sections[last].end, most = Math.max(...force);
  // The moment everything leads to: the first of the very strongest parts once the song is well under way.
  let peak = sections.findIndex((s, i) => s.start > end * 0.42 && force[i] > most * 0.9); if (peak < 0) peak = force.indexOf(most);
  const first = Math.max(0, force.findIndex((f) => f > 0.35)), heard = new Map(), told = {};
  return sections.map((s, i) => {
    const again = heard.get(s.label) || 0; heard.set(s.label, again + 1);
    const role = i === peak ? 'peak' : i === last && i > peak ? 'last' : i < first ? 'alone' : i === first ? 'leave'
      : s.build && i < peak ? 'gather' : i > peak ? (force[i] > 0.6 ? 'after' : 'quiet') : s.drop ? 'blow' : force[i] < 0.3 ? 'quiet' : again ? 'return' : 'travel';
    const nth = told[role] ?? 0; told[role] = nth + 1;
    return { part: i, start: s.start, end: s.end, force: force[i], role, again, nth };
  });
}

/** What each step shows, in words a set builder could work from. */
const BEATS = {
  alone: (w) => `${w.Hero} alone, ${w.way} ${w.ground}. Very little moves.`,
  leave: (w) => `It sets out. Far off, for the first time, we see ${w.goal}.`,
  // The road never says the same thing twice: each stretch adds something, and the last ones bring the trouble close.
  travel: (w, b) => [
    `It ${w.move} on. ${capital(w.now)}.`, `Other ${w.many} cross its way, look like company, and turn off.`, `The road has left marks on it, but it has not lost ${w.mark}.`,
    `${capital(w.goal)} shows itself for a moment, nearer than it was.`, `${capital(w.force)} is all around now. There is no going back.`, `It is almost there, and almost done for.`,
  ][Math.min(b.nth, 5)],
  return: (w, b) => `The same road, further along: ${w.motif} again, ${b.again > 1 ? 'everywhere now' : 'larger than before'}.`,
  quiet: (w) => `A rest. Only ${w.motif}, and ${w.goal} seems further away than before.`,
  gather: (w) => `Everything holds its breath: ${w.now}.`,
  blow: (w) => `${capital(w.force)} strikes for the first time. ${w.Hero} is thrown off its path, and keeps going.`,
  peak: (w) => `${capital(w.grown)}. Then ${w.event}.`,
  after: (w, b) => [`Everything is changed. ${capital(w.cost)}.`, `Small things start to move again. ${capital(w.motif)}, on every side.`, `From high up: how far it all reached.`, `Close again, and quiet: what is left of ${w.hero}.`, `The road back looks different from this side.`][Math.min(b.nth, 4)],
  last: (w) => `${capital(w.last)}.`,
};

/** How a step is filmed: how close, what the camera does, and why. The first entry opens the step. */
const SHOTS = {
  alone: [['wide', 'draw back', 'to show how alone it is'], ['detail', 'hold', 'to know the hero by touch'], ['middle', 'follow', 'to be on its side']],
  leave: [['middle', 'follow', 'we leave with it'], ['vast', 'look ahead', 'to see the goal'], ['near', 'beside', 'to stay with it']],
  travel: [['wide', 'alongside', 'to feel the speed'], ['near', 'follow', 'to see what the way does to it'], ['detail', 'pass close', 'the marks of the road'], ['middle', 'from ahead', 'it comes towards us']],
  return: [['wide', 'same move as before', 'so that the change is felt'], ['detail', 'hold', 'on what keeps returning'], ['middle', 'follow', 'we know the way now']],
  quiet: [['near', 'hold', 'to let it rest'], ['vast', 'drift', 'the world without a hurry']],
  gather: [['near', 'push in slowly', 'the space gets smaller'], ['detail', 'hold', 'one last breath']],
  blow: [['wide', 'thrown back', 'the blow reaches us too'], ['near', 'by hand', 'in the middle of it'], ['middle', 'find it again', 'it is still there']],
  peak: [['vast', 'burst open', 'the whole world at once, for the first time'], ['detail', 'race past', 'what it does to small things'], ['wide', 'circle', 'to take it in'], ['near', 'follow', 'it is still about the one']],
  after: [['middle', 'glide', 'through what is left'], ['detail', 'hold', 'on what it cost'], ['vast', 'rise', 'to see how far it reaches'], ['near', 'beside', 'the hero, changed']],
  last: [['vast', 'draw back', 'the first picture again, so that the difference can be seen'], ['detail', 'hold', 'until the sound is gone']],
};

/** What there is to look at besides the hero, for each piece of the show, and how it is filmed. */
const SIGHTS = {
  parade: [['crowd', 'near', 'walk', 'we walk among them'], ['crowd', 'middle', 'sweep', 'the whole street dances']], fireworks: [['sky', 'vast', 'look up', 'the sky answers']],
  jets: [['all', 'wide', 'alongside', 'fire on both sides']], lights: [['sky', 'vast', 'look up', 'they rise all around']], giant: [['giant', 'vast', 'before the giant', 'to feel how small we are'], ['giant', 'wide', 'before the giant', 'it looks at us']],
};

/** Cuts lie on bars. A calm song looks at one thing for long; a restless one changes sooner. Two shots in a row are never equally close.
    Where the show is on, every other shot leaves the hero and looks at what is happening. */
function shotsOf(arc, bars, traits, r, acts = [], journey = []) {
  // The film is one take. It only cuts where the music tears: on the first blow, and into the great moment.
  const out = [], turns = journey.slice(1).map((c) => c.from); let size = null, side = r.side(), blown = false, since = 0;
  for (const step of arc) {
    const tears = step.role === 'peak' || (step.role === 'blow' && !blown); if (step.role === 'blow') blown = true;
    const list = SHOTS[step.role], calm = 1 - (0.5 * traits.restless + 0.5 * traits.power), long = (11 + 11 * calm) * (step.force < 0.3 ? 1.3 : 1), show = Object.entries(acts[step.part] || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k), bar = bars.length > 2 ? (bars[bars.length - 1] - bars[0]) / (bars.length - 1) : 2;
    const span = Math.max(long, bar * 4), sights = show.flatMap((k) => SIGHTS[k]); if (show.includes('giant')) sights.sort((a, b) => (b[0] === 'giant') - (a[0] === 'giant')); let turn = show.includes('giant') ? 0 : step.part;
    const wait = (k) => (list[k][0] === 'detail' ? Math.min(span, 7) : span), near = (t) => bars.reduce((best, b) => (Math.abs(b - t) < Math.abs(best - t) ? b : best), t + 1e3);
    let from = step.start, n = 0;
    while (from < step.end - 0.01) {
      // The film opens on empty ground, and the first drums begin to fill it. Of close looks a few seconds are enough.
      const opening = !out.length; let k = n % list.length; if (list[k][0] === size) k = (k + 1) % list.length;
      let to = near(from + wait(k)); if (!(to > from + 1.5) || to > step.end - wait(k) * 0.45) to = step.end;
      // Where the world changes a new look begins, and it is one that sees the change.
      const turn_ = turns.find((x) => x > from + 0.5 && x < to - 0.5); if (turn_) to = turn_; const changes = opening || turns.some((x) => Math.abs(x - from) <= 0.5);
      if (changes || (!sights.length && since >= 2 && step.end - from > 5)) { const [as, move, why] = changes ? [size === 'vast' ? 'wide' : 'vast', 'before the world', opening ? 'nothing is there yet' : 'the world becomes another one'] : [size === 'wide' ? 'vast' : 'wide', 'before the world', 'to see it grow']; since = 0; out.push({ from, to, part: step.part, on: 'world', size: size = as, move, why, cut: !out.length || (tears && !n), heroSide: side < 0 ? 'left' : 'right' }); from = to; n++; continue; } since++;
      // First the great thing that has just begun, then the hero in the middle of it, and so on in turn.
      if (sights.length && n % 2 === (step.role === 'peak' || step.role === 'blow' ? 0 : 1)) { let q = 0; while (q < sights.length && sights[(turn + q) % sights.length][1] === size) q++; const [on, as, move, why] = sights[(turn + q) % sights.length], how = as !== size ? as : size === 'wide' ? 'near' : 'wide'; turn += q + 1; out.push({ from, to, part: step.part, on, size: size = how, move, why, cut: !out.length || (tears && !n), heroSide: side < 0 ? 'left' : 'right' }); from = to; n++; continue; }
      if (r.yes(0.3)) side = -side;
      out.push({ from, to, part: step.part, size: size = list[k][0], move: list[k][1], why: list[k][2], cut: !out.length || (tears && !n), heroSide: side < 0 ? 'left' : 'right' });
      from = to; n++;
    }
  }
  return out;
}

/** profile: from understand(). map: the song. seed: from the sound itself. others: the casts already given to the listener's other songs.
    can: the heroes that somebody can play. where: grounds to choose from, whatever the hero likes (for looking at one place). */
export function direct({ profile, map, seed, others = [], can = Object.keys(HEROES), where = null, tries = 400 }) {
  const calls = {}; for (const [kind, table] of Object.entries({ heroes: HEROES, grounds: GROUNDS, hours: HOURS, wants: WANTS, ends: ENDS, motifs: MOTIFS })) calls[kind] = Object.fromEntries(Object.entries(table).map(([k, v]) => [k, call(v, profile)]));
  calls.forces = Object.fromEntries(Object.entries(FORCES).map(([k, v]) => [k, call({ images: v.image }, profile)]));
  wear(calls, others);
  const r = dice(seed * 97 + 13); let best = null, top = -Infinity;
  for (let i = 0; i < tries; i++) { const c = cast(r, calls, can, where); if (!c) continue; const s = judge(c, calls) + 0.8 * r(); if (s > top) { top = s; best = c; } }

  const H = HEROES[best.hero], G = GROUNDS[best.ground], F = FORCES[best.force], E = ENDS[best.end];
  const w = { hero: `the ${H.short}`, Hero: `The ${H.short}`, many: H.many, move: H.move, mark: H.mark, way: G.way, ground: G.say, goal: best.goal, force: F.say, now: F.now, grown: F.grown, motif: MOTIFS[best.motif].say };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => (k === 'Force' ? capital(F.say) : w[k]));
  Object.assign(w, { event: fill(E.event).replace(/^The /, 'the ').replace(/^A /, 'a '), cost: fill(E.cost), last: fill(E.last) });
  const arc = arcOf(map.sections).map((b) => ({ ...b, what: BEATS[b.role](w, b) })), journey = journeyOf({ arc, profile, cast: best, call, calls, bars: map.bars, r: dice(seed * 41 + 3), where }), placeOf = (b) => journey.find((c) => c.from <= (b.start + b.end) / 2 && c.to > (b.start + b.end) / 2) ?? journey[0], acts = actsOf({ arc, profile, ground: best.ground, hour: best.hour, call, at: placeOf }), peak = arc.find((b) => b.role === 'peak');
  return {
    version: 1, seed, cast: best, fit: top,
    premise: `${capital(H.say)} ${fill(WANTS[best.want].say)}, ${G.way} ${G.say} ${best.hour}.`,
    hero: { what: best.hero, say: H.say, matter: H.matter, mark: H.mark }, place: G.say, hour: best.hour, against: F.say,
    motif: { what: best.motif, say: w.motif }, arc, payoff: { at: peak.start, event: w.event, cost: w.cost },
    journey, acts, shots: shotsOf(arc, Array.from(map.bars), profile.traits, r, acts, journey),
  };
}
