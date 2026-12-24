// Reads a song against the shelf of reference songs that comes with the app. The thinking is in traits.js.
import shelf from './reference.js';
import { makeReader, profile } from './traits.js';

let read = null;

/** song: { map, measures, words }, from analyse.js, measures.js and words.js. */
export const understand = (song) => profile({ ...song, read: (read ||= makeReader(shelf)) });
