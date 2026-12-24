// Everything MuViz takes from Three.js. To update: change the version in package.json, then `npm install && npm run build` here.
export * from 'three/webgpu';
export * as TSL from 'three/tsl';
export { bloom } from 'three/addons/tsl/display/BloomNode.js';
export { taau } from 'three/addons/tsl/display/TAAUNode.js';
export { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
