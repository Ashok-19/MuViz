// The natural laws of a world. They come from the character of the song, are bent by the kind of ground the story stands on, and
// everything that is built reads the same ones. That is why ground, towers, creatures and light belong together.
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

/** What a ground asks of the laws, whatever the song: water is wet, a desert is not. [towards, how strongly] */
const BENDS = {
  water: { wetness: [1, 0.8], openness: [1, 0.5] }, deep: { wetness: [1, 1], darkness: [0.85, 0.6], age: [0.85, 0.6], growth: [0.6, 0.3] }, sand: { wetness: [0, 0.9], openness: [0.9, 0.5], warmth: [0.85, 0.6], age: [0.75, 0.4] },
  ice: { warmth: [0.05, 0.8], hardness: [0.9, 0.7], openness: [0.8, 0.4] }, stone: { hardness: [0.8, 0.5], gravity: [0.9, 0.5], growth: [0.15, 0.4] }, city: { order: [0.75, 0.4], density: [0.8, 0.5], growth: [0.1, 0.5] },
  forest: { growth: [1, 0.8], order: [0.2, 0.5], wetness: [0.7, 0.4] }, field: { growth: [0.9, 0.6], openness: [0.9, 0.6], darkness: [0.25, 0.4] }, cloud: { gravity: [0.05, 0.8], openness: [1, 0.6], hardness: [0.2, 0.5] },
};

export function lawsOf(profile, ground) {
  const t = profile.traits, w = profile.words || { trust: 0, feel: 0 }, im = profile.images || {}, heat = (im.fire || 0) + (im.gold || 0) * 0.6 - (im.ice || 0);
  const laws = {
    order: clamp(0.15 + 0.7 * t.machine + 0.2 * (t.dance - 0.5)), hardness: clamp(0.5 + 0.55 * (t.raw - 0.5) + 0.45 * (t.power - 0.5) - 0.3 * (t.sung - 0.5)), growth: clamp(0.5 + 0.6 * (t.sung - 0.5) - 0.7 * (t.machine - 0.5) + 0.3 * (im.flower || 0)),
    age: clamp(0.45 + 0.4 * (t.raw - 0.5) + 0.4 * (t.sorrow - 0.4) + 0.25 * (im.time || 0)), gravity: clamp(0.2 + 0.7 * t.weight), density: clamp(0.5 * t.restless + 0.4 * t.wordy + 0.1), openness: clamp(0.25 + 0.7 * t.room), scale: clamp(0.35 + 0.6 * t.drama),
    wetness: clamp(0.3 + 0.35 * t.room + 0.3 * (t.tender - 0.3) + 0.5 * (im.water || 0)), warmth: clamp(0.5 + 0.45 * (t.joy - t.sorrow) + 0.35 * heat * w.trust), darkness: clamp(t.dark * 0.8 + 0.25 * (im.night || 0)), restlessness: clamp(t.restless * 0.7 + t.wild * 0.3),
  };
  for (const [name, [to, much]] of Object.entries(BENDS[ground] || {})) laws[name] += (to - laws[name]) * much;
  return laws;
}
