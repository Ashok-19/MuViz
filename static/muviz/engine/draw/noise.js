// Chance, worked out once. A block of soft noise that repeats without seams; everything that needs unevenness looks it up here
// instead of working it out for every pixel of every picture.
import { TSL, Data3DTexture, RGBAFormat, UnsignedByteType, LinearFilter, RepeatWrapping } from '../../vendor/three.js';
import { dice, mix } from '../../voyage/maths.js';

const SIZE = 64, fade = (x) => x * x * x * (x * (x * 6 - 15) + 10);

/** Gradient noise on `cells` that wraps around, sampled over the whole block at once. */
function layer(cells, r) {
  const g = new Float32Array(cells ** 3 * 3); for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1;
  const out = new Float32Array(SIZE ** 3), step = cells / SIZE, at = (i, j, k, x, y, z) => { const q = (i % cells + (j % cells + (k % cells) * cells) * cells) * 3; return g[q] * x + g[q + 1] * y + g[q + 2] * z; };
  let o = 0;
  for (let c = 0; c < SIZE; c++) for (let b = 0; b < SIZE; b++) for (let a = 0; a < SIZE; a++) {
    const X = (a + 0.5) * step, Y = (b + 0.5) * step, Z = (c + 0.5) * step, i = X | 0, j = Y | 0, k = Z | 0, x = X - i, y = Y - j, z = Z - k, u = fade(x), v = fade(y), w = fade(z);
    out[o++] = mix(mix(mix(at(i, j, k, x, y, z), at(i + 1, j, k, x - 1, y, z), u), mix(at(i, j + 1, k, x, y - 1, z), at(i + 1, j + 1, k, x - 1, y - 1, z), u), v),
      mix(mix(at(i, j, k + 1, x, y, z - 1), at(i + 1, j, k + 1, x - 1, y, z - 1), u), mix(at(i, j + 1, k + 1, x, y - 1, z - 1), at(i + 1, j + 1, k + 1, x - 1, y - 1, z - 1), u), v), w);
  }
  return out;
}

let made = null;
/** Red, green and blue are three different noises of three octaves each; alpha is one of a single octave. All lie around one half. */
export function noiseBlock() {
  if (made) return made;
  const r = dice(4711), data = new Uint8Array(SIZE ** 3 * 4), mixes = [0, 1, 2].map(() => [layer(8, r), layer(16, r), layer(32, r)]), soft = layer(8, r);
  for (let i = 0; i < SIZE ** 3; i++) { for (let c = 0; c < 3; c++) { const [a, b, d] = mixes[c]; data[i * 4 + c] = Math.max(0, Math.min(255, 128 + 118 * (a[i] + b[i] * 0.5 + d[i] * 0.25))); } data[i * 4 + 3] = Math.max(0, Math.min(255, 128 + 150 * soft[i])); }
  made = new Data3DTexture(data, SIZE, SIZE, SIZE); made.format = RGBAFormat; made.type = UnsignedByteType; made.minFilter = made.magFilter = LinearFilter; made.wrapS = made.wrapT = made.wrapR = RepeatWrapping; made.unpackAlignment = 1; made.needsUpdate = true;
  return made;
}
/** The noise at a point whose waves are about one unit long. */
export const noiseAt = (p) => TSL.texture3D(noiseBlock(), p.mul(1 / 8));
