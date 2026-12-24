// Reads a song against the shelf of reference songs that comes with the app. The thinking is in traits.js.
import shelf from './reference.js';
import { makeReader, profile } from './traits.js';
import { readWords } from './words.js';

let read = null;

/** song: { map, measures, words }, from analyse.js, measures.js and words.js. */
export function understand(song) {
  // What is sung in each part, for itself: a verse about the road and a chorus about fire belong in different places.
  const lines = song.words?.lines || [], partWords = song.measures.parts.map((p) => { const own = lines.filter((l) => l.t >= p.start - 0.5 && l.t < p.end - 0.5); return own.length ? readWords({ lines: own, duration: p.end - p.start }) : null; });
  return profile({ ...song, partWords, read: (read ||= makeReader(shelf)) });
}
