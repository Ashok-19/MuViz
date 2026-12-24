// From the plain numbers of a grown shape to something the graphics card can draw.
import { BufferGeometry, BufferAttribute } from '../../vendor/three.js';

export function geometryOf(shape) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(shape.position, 3)); g.setAttribute('normal', new BufferAttribute(shape.normal, 3)); g.setAttribute('tone', new BufferAttribute(shape.tone, 4)); g.setIndex(new BufferAttribute(shape.index, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}
