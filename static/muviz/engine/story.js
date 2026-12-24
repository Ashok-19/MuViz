// What a director can tell stories with. Plain words and leanings, no logic: director.js does the thinking.
//
// Everything here is something code can draw convincingly in real time: light, cloth, paper, water, birds, machines, stone. No faces.
// likes: which traits of a song call for it (0.5 is neutral, minus means the opposite). images: which words of the lyrics do.

/** Who the song is about. One of them, with one mark that nothing else in the picture may have. */
export const HEROES = {
  lantern: { say: 'a paper lantern', short: 'lantern', many: 'lanterns', move: 'drifts', matter: 'thin paper with a flame inside', mark: 'the only warm light', on: ['water', 'cloud', 'field', 'forest', 'city'], likes: { tender: 1.4, sung: 0.6, power: -0.8 }, images: { light: 1, night: 0.6, home: 0.7, dream: 0.4, faith: 0.5 } },
  boat: { say: 'a small wooden boat', short: 'boat', many: 'boats', move: 'crosses', matter: 'worn, tarred wood', mark: 'one red sail', on: ['water', 'cloud'], likes: { tender: 0.7, room: 0.7, sorrow: 0.5, machine: -0.6 }, images: { water: 1.2, home: 0.6, road: 0.3, apart: 0.4 } },
  cloth: { say: 'a long red cloth', short: 'cloth', many: 'cloths', move: 'flies', matter: 'silk with a frayed edge', mark: 'the only red', on: ['stone', 'sand', 'field', 'city', 'cloud'], likes: { sung: 0.8, drama: 0.7, machine: -0.5 }, images: { body: 0.7, dance: 0.6, sky: 0.4, heart: 0.5 } },
  kite: { say: 'a kite that lost its string', short: 'kite', many: 'kites', move: 'climbs', matter: 'patched paper on bamboo', mark: 'a bright, torn tail', on: ['field', 'stone', 'city', 'sand'], likes: { joy: 0.9, bright: 0.6, weight: -0.5 }, images: { sky: 1, dream: 0.6, home: 0.3 } },
  bird: { say: 'a single white bird', short: 'bird', many: 'birds', move: 'flies', matter: 'white feathers, dark tips', mark: 'the only white', on: ['water', 'stone', 'ice', 'cloud', 'city'], likes: { sung: 0.8, sorrow: 0.6, room: 0.4, machine: -0.4 }, images: { sky: 1, dream: 0.4, faith: 0.5, apart: 0.5 } },
  moth: { say: 'a moth with glowing wings', short: 'moth', many: 'moths', move: 'flutters', matter: 'dust and light', mark: 'the glow of its wings', on: ['forest', 'city', 'field'], likes: { tender: 0.9, dark: 0.7, power: -0.4 }, images: { light: 0.9, night: 0.8, fire: 0.5 } },
  train: { say: 'a night train', short: 'train', many: 'trains', move: 'runs', matter: 'black steel, steamed-up glass', mark: 'its row of lit windows', on: ['ice', 'city', 'stone', 'field', 'forest'], likes: { machine: 1.0, dance: 0.5, weight: 0.6, tender: -0.4 }, images: { road: 1.1, city: 0.5, time: 0.6, night: 0.4, home: 0.3 } },
  car: { say: 'a car with one working headlight', short: 'car', many: 'cars', move: 'speeds', matter: 'wet paint and chrome', mark: 'one beam of light', on: ['city', 'sand', 'stone', 'forest'], likes: { dance: 0.7, machine: 0.8, power: 0.5, tender: -0.7 }, images: { road: 1.2, night: 0.8, city: 0.8 } },
  comet: { say: 'a falling star', short: 'star', many: 'falling stars', move: 'burns', matter: 'fire shedding sparks', mark: 'the hottest light in the sky', on: ['cloud', 'water', 'sand', 'ice', 'city'], likes: { power: 0.9, bright: 0.4, wild: 0.6 }, images: { space: 1.1, fire: 0.8, night: 0.4, dream: 0.4 } },
  machine: { say: 'an old walking machine', short: 'machine', many: 'machines', move: 'marches', matter: 'rust, bolts and moss', mark: 'one glowing eye', on: ['stone', 'sand', 'city', 'ice', 'forest'], likes: { machine: 0.8, raw: 0.9, weight: 0.8, tender: -0.8 }, images: { machine: 1.3, war: 0.8, city: 0.3, break: 0.3 } },
  drum: { say: 'a great bronze drum', short: 'drum', many: 'drums', move: 'rolls', matter: 'hammered bronze', mark: 'gold where it was struck', on: ['sand', 'stone', 'city', 'field'], likes: { dance: 1.5, power: 0.6, joy: 0.7, sung: -0.4 }, images: { dance: 1.4, gold: 0.8, war: 0.3 } },
  masks: { say: 'a dancer made of ribbons', short: 'dancer', many: 'dancers', move: 'spins', matter: 'hundreds of loose ribbons', mark: 'ribbons in one burning colour', on: ['city', 'sand', 'field', 'forest', 'stone'], likes: { dance: 1.6, joy: 0.9, wild: 0.4, sorrow: -0.4 }, images: { dance: 1.9, body: 0.7, gold: 0.3 } },
  wolf: { say: 'a wolf made of smoke', short: 'wolf', many: 'wolves', move: 'hunts', matter: 'smoke over embers', mark: 'its ember heart', on: ['ice', 'forest', 'stone', 'city'], likes: { raw: 1.0, wild: 0.8, dark: 0.7, dance: -0.9, joy: -0.7, tender: -0.8 }, images: { night: 0.4, dance: -1.2, fire: 0.6, war: 0.5, body: 0.4 } },
  letters: { say: 'a flock of loose pages', short: 'flock', many: 'pages', move: 'swarms', matter: 'paper covered in ink', mark: 'ink that glows as it is read', on: ['city', 'stone', 'field', 'sand'], likes: { wordy: 1.5, restless: 0.7, sung: -0.6 }, images: { time: 0.3, machine: 0.2, break: 0.2 } },
  crown: { say: 'a crown of broken glass', short: 'crown', many: 'shards', move: 'turns', matter: 'clear, sharp glass', mark: 'the one thing that splits the light', on: ['stone', 'ice', 'city'], likes: { wordy: 0.7, power: 0.8, raw: 0.5, tender: -0.5 }, images: { gold: 1, war: 0.4, break: 0.7, faith: 0.3 } },
  whale: { say: 'a whale carrying lights', short: 'whale', many: 'whales', move: 'glides', matter: 'scarred, wet skin', mark: 'the lights along its back', on: ['water', 'cloud', 'deep'], likes: { room: 0.8, weight: 0.8, tender: 0.4, restless: -0.6 }, images: { water: 0.9, dream: 0.8, space: 0.4 } },
  seed: { say: 'a glowing seed', short: 'seed', many: 'seeds', move: 'floats', matter: 'down around a point of light', mark: 'the green light inside', on: ['field', 'stone', 'city', 'forest', 'ice'], likes: { tender: 0.8, joy: 0.5, bright: 0.3, power: -0.5 }, images: { flower: 1.2, earth: 0.7, time: 0.3, dream: 0.3 } },
  bell: { say: 'a sunken bell', short: 'bell', many: 'bells', move: 'rises', matter: 'bronze under green algae', mark: 'the gold it still has inside', on: ['deep', 'water'], likes: { sorrow: 0.9, room: 0.9, weight: 0.4, dance: -0.5 }, images: { water: 0.6, faith: 1, time: 0.8, home: 0.2 } },
};

/** What the world stands on. Not finished places: each is bent by the laws of the song, by its hour and by its air. */
export const GROUNDS = {
  water: { way: 'across', say: 'open water', likes: { room: 0.7, tender: 0.5, sorrow: 0.3 }, images: { water: 1.4 }, forces: ['storm', 'tide', 'dark'] },
  deep: { way: 'through', say: 'a drowned city', likes: { room: 0.8, dark: 0.7, bright: -0.8 }, images: { water: 0.9, dream: 0.6 }, forces: ['dark', 'tide', 'weight'] },
  sand: { way: 'across', say: 'a red desert', likes: { raw: 0.6, power: 0.4, joy: 0.2, tender: -0.3 }, images: { earth: 0.8, fire: 0.8, gold: 0.5, war: 0.3 }, forces: ['wind', 'heat', 'dark'] },
  ice: { way: 'across', say: 'a frozen sea', likes: { sorrow: 0.8, room: 0.5, bright: 0.3, dance: -0.4 }, images: { ice: 1.5 }, forces: ['cold', 'cracks', 'dark'] },
  stone: { way: 'through', say: 'a canyon of black stone', likes: { power: 0.6, weight: 0.6, drama: 0.6 }, images: { earth: 0.7, break: 0.5, war: 0.6, faith: 0.3 }, forces: ['weight', 'wind', 'storm'] },
  city: { way: 'through', say: 'a city of towers', likes: { machine: 0.7, dance: 0.3, wordy: 0.3, room: -0.3 }, images: { city: 1.4, road: 0.6, night: 0.4, machine: 0.5 }, forces: ['crowd', 'dark', 'storm'] },
  forest: { way: 'through', say: 'a forest of giant trees', likes: { sung: 0.4, dark: 0.4, machine: -0.8 }, images: { earth: 0.6, flower: 0.6, night: 0.2 }, forces: ['dark', 'fire', 'season'] },
  field: { way: 'across', say: 'endless tall grass', likes: { joy: 0.7, tender: 0.5, bright: 0.4, dark: -0.4 }, images: { flower: 1, sky: 0.5, home: 0.5, earth: 0.4 }, forces: ['wind', 'season', 'fire'] },
  cloud: { way: 'across', say: 'an ocean of clouds', likes: { room: 0.7, bright: 0.6, drama: 0.4, weight: -0.4 }, images: { sky: 1, dream: 0.9, faith: 0.5, space: 0.7 }, forces: ['storm', 'wind', 'dark'] },
};

export const HOURS = {
  'before dawn': { likes: { tender: 0.8, sorrow: 0.3 }, images: { dream: 0.5, home: 0.3 } },
  'at first light': { likes: { joy: 0.7, tender: 0.4, dark: -0.6 }, images: { light: 0.8, flower: 0.3 } },
  'under a white noon sun': { likes: { raw: 0.6, bright: 0.8, dark: -0.8 }, images: { fire: 0.4, gold: 0.4 } },
  'in the last light of day': { likes: { drama: 0.5, sung: 0.4, joy: 0.2 }, images: { gold: 0.5, time: 0.4, body: 0.3 } },
  'in the middle of the night': { likes: { dark: 0.9, dance: 0.4, machine: 0.3 }, images: { night: 1.1, space: 0.4 } },
  'under a storm sky': { likes: { power: 0.6, wild: 0.6, drama: 0.3 }, images: { war: 0.5, break: 0.5 } },
};

/** What the hero wants. {goal} is something you can see from far away: that is what makes a journey. */
export const WANTS = {
  reach: { say: 'tries to reach {goal}', goals: ['the one window still lit', 'the far shore', 'a light on the horizon'], ends: ['arrives', 'changes'], likes: { tender: 0.9, sung: 0.5 }, images: { home: 1, light: 0.5, heart: 0.5, apart: 0.4 } },
  return: { say: 'looks for the way back to {goal}', goals: ['the place where it began', 'a door left open'], ends: ['loses', 'changes'], likes: { sorrow: 1.2, room: 0.4 }, images: { home: 0.9, time: 0.8, apart: 1.3 } },
  gather: { say: 'calls the others to {goal}', goals: ['one great fire', 'the open square', 'the middle of it all'], ends: ['multiplies'], likes: { dance: 1.1, joy: 0.9 }, images: { dance: 1, body: 0.4, apart: -1 } },
  escape: { say: 'breaks out towards {goal}', goals: ['the open sky', 'the edge of the map', 'a gap in the wall'], ends: ['breaks', 'arrives'], likes: { power: 0.7, wild: 0.8, raw: 0.4 }, images: { break: 0.9, road: 0.4, sky: 0.3 } },
  outrun: { say: 'races {force} to {goal}', goals: ['the last bridge', 'the sunrise', 'the end of the line'], ends: ['arrives', 'breaks'], likes: { restless: 0.7, machine: 0.5, dance: 0.4 }, images: { road: 0.9, time: 0.7, night: 0.3 } },
  climb: { say: 'climbs towards {goal}', goals: ['a crown of light', 'the top no one has seen'], ends: ['arrives', 'multiplies'], likes: { drama: 0.8, power: 0.5, wordy: 0.4 }, images: { sky: 0.4, gold: 0.7, faith: 0.8 } },
  wake: { say: 'wakes everything it passes on the way to {goal}', goals: ['the sleeping giant', 'the dark side of the world'], ends: ['multiplies', 'changes'], likes: { joy: 0.6, dance: 0.6, weight: 0.4 }, images: { light: 0.6, flower: 0.6, machine: 0.3 } },
  follow: { say: 'follows {goal}', goals: ['another just like it, always a little ahead', 'a thread of light'], ends: ['loses', 'changes'], likes: { sung: 0.8, sorrow: 0.6, tender: 0.4 }, images: { heart: 1.1, body: 0.5, dream: 0.5, apart: 0.8 } },
  face: { say: 'goes to meet {goal}', goals: ['the thing that broke it', 'a giant of its own kind'], ends: ['breaks', 'changes'], likes: { raw: 0.9, power: 0.6, wordy: 0.6 }, images: { war: 1.1, break: 0.6 } },
};

/** What stands against it: it gathers through the build-ups and breaks loose on the drop. now: how it shows early; grown: at its worst. */
export const FORCES = {
  storm: { say: 'a storm', now: 'the air goes still and heavy', grown: 'the storm breaks over everything', image: { sky: 0.3, war: 0.3 } },
  tide: { say: 'the tide', now: 'the water begins to pull', grown: 'a wave as tall as a house rises', image: { water: 0.5 } },
  dark: { say: 'the dark', now: 'lights go out in the distance, one by one', grown: 'the dark swallows the horizon', image: { night: 0.6 } },
  wind: { say: 'the wind', now: 'loose things start to lift', grown: 'the wind tears the ground open', image: { sky: 0.4 } },
  heat: { say: 'the heat', now: 'the horizon starts to swim', grown: 'the air itself catches fire', image: { fire: 0.8 } },
  cold: { say: 'the cold', now: 'frost creeps over every surface', grown: 'everything freezes in the middle of its movement', image: { ice: 0.8 } },
  cracks: { say: 'the breaking ice', now: 'one thin crack runs ahead', grown: 'the ground breaks into moving plates', image: { break: 0.7, ice: 0.4 } },
  weight: { say: 'falling stone', now: 'dust trickles from above', grown: 'the walls come down', image: { earth: 0.4, break: 0.4 } },
  crowd: { say: 'the crowd', now: 'shapes close in from the sides', grown: 'the whole city moves as one body', image: { city: 0.4, dance: 0.4 } },
  fire: { say: 'the fire', now: 'a red line glows at the edge', grown: 'fire runs through everything at once', image: { fire: 0.9 } },
  season: { say: 'the turning season', now: 'the first leaves let go', grown: 'a whole year passes in one breath', image: { time: 0.8, flower: 0.4 } },
};

/** What the greatest moment shows, and what it costs. An ending that costs nothing means nothing. */
export const ENDS = {
  arrives: { event: '{Force} opens, and {goal} is right there, far larger than it seemed', cost: '{mark} is nearly gone', last: '{hero} rests, close to {goal}', likes: { joy: 0.4, tender: 0.5, drama: 0.3 } },
  loses: { event: '{hero} lets go, and for the first time we see how large the world is', cost: 'we never see {goal} again', last: 'the same place as at the start, without {hero}', likes: { sorrow: 1.2, joy: -0.8 }, images: { apart: 1.2 } },
  multiplies: { event: 'thousands of {many} rise at once and answer', cost: '{hero} can no longer be told from the others', last: 'one of the {many} stays behind and looks like the first', likes: { dance: 0.8, joy: 0.8 }, images: { dance: 0.4, apart: -0.8 } },
  breaks: { event: '{hero} bursts apart, and every piece carries on', cost: 'it will never be whole again', last: 'the pieces come to rest, still glowing', likes: { power: 0.7, wild: 0.7, raw: 0.5 } },
  changes: { event: '{hero} becomes what it was looking for', cost: 'there is no way back', last: 'the first picture again, but now {hero} is the light in it', likes: { sung: 0.5, tender: 0.4, sorrow: 0.3 } },
};

/** A small thing that returns, a little larger every time. The eye learns it, so it can carry meaning at the end. */
export const MOTIFS = {
  rings: { say: 'rings spreading outwards', on: ['water', 'deep', 'cloud'], images: { water: 0.4 } }, sparks: { say: 'sparks carried on the air', on: ['sand', 'city', 'forest', 'field', 'stone'], images: { fire: 0.6, light: 0.3 } },
  threads: { say: 'one thin thread of light', on: ['city', 'stone', 'forest', 'cloud', 'ice', 'deep'], images: { heart: 0.6, dream: 0.3 } }, windows: { say: 'a window lighting up', on: ['city', 'deep', 'ice', 'field'], images: { home: 0.8, city: 0.4 } },
  petals: { say: 'petals passing by', on: ['field', 'forest', 'water', 'stone'], images: { flower: 1 } }, cracks: { say: 'a hairline crack that glows', on: ['ice', 'stone', 'sand', 'city'], images: { break: 0.8 } },
  shadows: { say: 'a huge shadow passing over', on: ['sand', 'field', 'cloud', 'water', 'city', 'ice'], images: { war: 0.4, dream: 0.3 } }, steps: { say: 'prints that light up behind it', on: ['sand', 'ice', 'field', 'forest', 'stone'], images: { road: 0.5, dance: 0.5 } },
};

/** Goals that only make sense in some places. All others can stand anywhere. */
export const GOAL_ON = {
  'the one window still lit': ['water', 'deep', 'ice', 'city', 'forest', 'field', 'stone'], 'the far shore': ['water', 'ice'], 'the open square': ['city', 'deep'], 'a gap in the wall': ['stone', 'city', 'deep'],
  'the last bridge': ['stone', 'city', 'ice', 'forest'], 'the end of the line': ['city', 'field', 'ice', 'stone'], 'a door left open': ['city', 'field', 'deep', 'ice', 'forest'], 'the open sky': ['deep', 'stone', 'city', 'forest'],
};
/** Things that can't do what a want asks of them. */
export const CANNOT = { climb: ['boat', 'train', 'car', 'whale', 'drum'], outrun: ['bell', 'seed', 'lantern', 'whale'], gather: ['crown', 'car', 'train'], follow: ['drum', 'crown', 'bell'], escape: ['drum'] };

/** Where each hero can go on its journey. Whoever walks or rolls needs firm ground; whoever flies goes nearly everywhere, and a few also under water. */
const FIRM = ['sand', 'ice', 'stone', 'city', 'forest', 'field'], OPEN = [...FIRM, 'cloud', 'water'], ALL = [...OPEN, 'deep'];
export const GOES = { car: FIRM, train: FIRM, machine: FIRM, drum: FIRM, masks: FIRM, wolf: FIRM, crown: FIRM, boat: ['water', 'cloud', 'deep'], kite: OPEN, bird: OPEN, moth: OPEN, letters: OPEN, comet: OPEN, lantern: ALL, cloth: ALL, seed: ALL, whale: ALL, bell: ['deep', 'water', 'cloud'] };
