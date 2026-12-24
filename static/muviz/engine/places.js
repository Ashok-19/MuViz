// Where a story can happen. The laws of the song bend each of them; this says only what kind of thing stands there, how much of it, and
// what the ground is made of. Everything named here is a shape in grow/.
//   tall     [maker, height, width] of what stands beside the way    fill   how much of it, 1 is a crowded city
//   small    [maker, size] of what lies about                         heaps  how much of that
//   bridges  whether anybody built any                                lamps  whether anybody lives there
//   floor    a form from grow/nature.js instead of the land of stone and sand
//   colours  of the matter, where it differs from an old grey city    slick  how wet the ground shines
import * as structures from './grow/structures.js';
import * as ground from './grow/ground.js';
import * as nature from './grow/nature.js';

const CITY = [44, 58, 72, 52, 96].map((h) => [structures.tower, h, null]), STONES = [[ground.rock, 5], [ground.rock, 2.5], [ground.rubble, 8]], spires = (...heights) => heights.map((h) => [nature.spire, h, h * 0.36]);

/** No two places may have the same outline against the sky: that is what one knows them by. */
export const PLACES = {
  deep: { tall: CITY, fill: 1, small: [...STONES, [ground.weed, 7], [ground.weed, 4], [ground.coral, 4], [ground.lampPost, 6], [ground.wreck, 9]], heaps: 1, bridges: true, lamps: true, colours: {} },
  city: { tall: CITY, fill: 1.1, small: [[ground.lampPost, 6], [ground.lampPost, 7], [ground.rubble, 7], [ground.rock, 2]], heaps: 0.5, bridges: true, lamps: true, slick: 0.8, colours: { stone: [0.115, 0.105, 0.115], silt: [0.022, 0.022, 0.026], sand: [0.050, 0.047, 0.050] } },
  stone: { tall: spires(62, 90, 120, 48, 75), fill: 0.62, small: STONES, heaps: 0.9, colours: { stone: [0.098, 0.090, 0.096], silt: [0.058, 0.053, 0.055], sand: [0.150, 0.132, 0.120], growth: [0.055, 0.065, 0.030] } },
  sand: { tall: [...spires(46, 70), [ground.wreck, 52], [structures.tower, 40, null]], fill: 0.16, small: STONES, heaps: 0.35, colours: { stone: [0.30, 0.125, 0.060], silt: [0.26, 0.105, 0.048], sand: [0.46, 0.215, 0.095], growth: [0.09, 0.075, 0.03] } },
  ice: { tall: [30, 46, 22, 62].map((h) => [nature.blades, h, h * 0.55]), fill: 0.34, small: [[nature.blades, 4], [nature.blades, 2.4]], heaps: 0.6, floor: 'ice', slick: 1, colours: { stone: [0.34, 0.47, 0.56], silt: [0.30, 0.39, 0.46], sand: [0.62, 0.68, 0.72], growth: [0.2, 0.3, 0.33] } },
  forest: { tall: [62, 78, 54, 88].map((h) => [nature.tree, h, h * 0.085]), fill: 0.95, small: [[ground.rock, 4], [ground.weed, 5], [ground.weed, 3], [nature.grass, 6]], heaps: 1.2, colours: { stone: [0.085, 0.060, 0.042], silt: [0.030, 0.028, 0.016], sand: [0.052, 0.062, 0.024], growth: [0.045, 0.105, 0.030] } },
  field: { tall: [19, 26, 15].map((h) => [nature.tree, h, h * 0.075]), fill: 0.10, small: [[nature.grass, 9], [nature.grass, 7], [nature.grass, 11]], heaps: 3.2, colours: { stone: [0.11, 0.082, 0.058], silt: [0.075, 0.068, 0.026], sand: [0.15, 0.125, 0.045], growth: [0.235, 0.200, 0.062] } },
  cloud: { tall: [86, 120, 64].map((h) => [structures.tower, h, null]), fill: 0.22, small: [], heaps: 0, lamps: true, floor: 'cloud', colours: { stone: [0.20, 0.125, 0.095], silt: [0.40, 0.42, 0.52], sand: [0.70, 0.66, 0.66] } },
  water: { tall: [...spires(38, 60), [ground.wreck, 46]], fill: 0.09, small: [], heaps: 0, floor: 'water', slick: 1, colours: { stone: [0.085, 0.082, 0.085], silt: [0.004, 0.018, 0.028], sand: [0.004, 0.018, 0.028] } },
};
