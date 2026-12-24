// Who can be on the stage. The director picks a hero by name; this says how it is made and how it wants to be led and filmed.
// Pure numbers, like the rest of the world: draw/actor.js puts it in front of the camera.
import * as creatures from './grow/creatures.js';
import * as machines from './grow/machines.js';
import * as flyers from './grow/flyers.js';

/**
 * make, far  the hero itself, and a simpler one that is only ever seen from far away
 * moves    how draw/actor.js moves it: 'swim' (one bending body), 'bones' (rigid parts), 'sheets' (corners worked out for every moment)
 * size     metres that count as its length when the camera chooses a distance    rise, back: from its own place to its middle
 * pace     metres a second in the calmest and in the strongest part              lift: how much of the usual height it flies at; 0 rolls or walks
 * aisle    how far towers stay away from its way                                 stand: how high its own place is above its feet
 */
const HEROES = {
  whale: { make: (r, laws) => creatures.whale(r, laws, { length: 24, detail: 1 }), far: (r, laws) => creatures.whale(r, laws, { length: 24, detail: 1 }), moves: 'swim', size: 24, pace: [2.2, 8], lift: 1, aisle: 24 },
  car: { make: machines.car, far: machines.car, moves: 'bones', size: 5.5, rise: 0.8, pace: [5, 14], lift: 0, aisle: 13 },
  train: { make: machines.train, far: machines.train, moves: 'bones', size: 15, rise: 2.4, back: -10, pace: [5, 14], lift: 0, stand: 0.3, aisle: 14 },
  machine: { make: machines.walker, far: machines.walker, moves: 'bones', size: 11, rise: 4.8, pace: [1.6, 3.6], lift: 0, aisle: 17 },
  drum: { make: machines.drum, far: machines.drum, moves: 'bones', size: 6, rise: 2.3, pace: [2, 7], lift: 0, aisle: 13 },
  cloth: { make: flyers.cloth, far: (r, laws) => flyers.cloth(r, laws, { detail: 0 }), moves: 'sheets', size: 14, back: 4, pace: [2.5, 9], lift: 0.7, aisle: 20 },
  masks: { make: (r, laws) => flyers.dancer(r, laws, { height: 3.6 }), far: (r, laws) => flyers.dancer(r, laws, { height: 3.6, detail: 0.5 }), moves: 'sheets', size: 4.2, pace: [0.8, 1.9], lift: 0, stand: 1.9, aisle: 9 },
  letters: { make: flyers.pages, far: (r, laws) => flyers.pages(r, laws, { detail: 0 }), moves: 'sheets', size: 14, back: 7, pace: [2.5, 9], lift: 0.7, aisle: 20 },
  lantern: { make: flyers.lantern, far: (r, laws) => flyers.lantern(r, laws, { detail: 0 }), moves: 'sheets', size: 10, pace: [1.5, 5], lift: 0.7, aisle: 17 },
  bird: { make: flyers.bird, far: (r, laws) => flyers.bird(r, laws, { detail: 0 }), moves: 'sheets', size: 11, pace: [4, 10], lift: 1, aisle: 22 },
  wolf: { make: flyers.wolf, far: (r, laws) => flyers.wolf(r, laws, { detail: 0 }), moves: 'sheets', size: 11, back: 1.5, pace: [3, 9], lift: 0, stand: 3.4, aisle: 15 },
};
/** The names a director may cast. */
export const READY = Object.keys(HEROES);

/** detail 0: a simpler one, for when it is far away. */
export function heroOf(name, r, laws, detail = 1) {
  const h = HEROES[name]; if (!h) throw new Error(`nobody can play "${name}" yet`);
  const shape = detail ? h.make(r, laws) : h.far(r, laws); return { rise: 0, back: 0, stand: 0, ...h, name, shape, step: shape.stride ? shape.stride / 2 : 0 }; // step: metres from one foot to the next
}
