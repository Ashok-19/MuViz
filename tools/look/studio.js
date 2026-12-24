// The studio: photographs one shape, so that it can be judged by eye. Runs in the browser that look.mjs opens.
import * as THREE from '/static/muviz/vendor/three.js';
import { dice } from '/static/muviz/voyage/maths.js';
import { Matter } from '/static/muviz/engine/draw/matter.js';

export function geometry(shape) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(shape.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(shape.normal, 3)); g.setAttribute('tone', new THREE.BufferAttribute(shape.tone, 4)); g.setIndex(new THREE.BufferAttribute(shape.index, 1)); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
/** Draws into memory that can be read back, with the same finish a screen would get. */
export async function develop(renderer, draw, width, height, samples = 4) {
  const t = new THREE.RenderTarget(width, height, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: samples === 1 ? THREE.NoColorSpace : THREE.SRGBColorSpace, samples: samples === 1 ? 0 : samples }), was = renderer.getOutputRenderTarget();
  renderer.setOutputRenderTarget(t); renderer.setRenderTarget(t); draw(); renderer.setRenderTarget(null); renderer.setOutputRenderTarget(was);
  const raw = await renderer.readRenderTargetPixelsAsync(t, 0, 0, width, height), out = new ImageData(width, height), wide = Math.round(raw.length / height), flip = !renderer.backend.isWebGPUBackend; t.dispose();
  for (let y = 0; y < height; y++) { const from = (flip ? height - 1 - y : y) * wide; out.data.set(raw.subarray(from, from + width * 4), y * width * 4); }
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255; return out;
}
export async function photograph({ module, name, seed, laws, width, height, views, grey, backend }) {
  const make = (await import(module))[name], t0 = performance.now(), shape = make(dice(seed), laws), built = performance.now() - t0, canvas = document.createElement('canvas'); document.body.append(canvas);
  const cols = Math.min(2, views.length), rows = Math.ceil(views.length / cols), renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: backend === 'webgl' }); renderer.setSize(width, height, false); await renderer.init();
  renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  const g = geometry(shape), box = g.boundingBox, mid = box.getCenter(new THREE.Vector3()), R = g.boundingSphere.radius, scene = new THREE.Scene(); scene.background = new THREE.Color(0.16, 0.18, 0.21);
  const matter = new Matter(), mesh = new THREE.Mesh(g, grey ? new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.8, side: THREE.DoubleSide }) : matter.solid); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(R * 12, R * 12), new THREE.MeshStandardMaterial({ color: 0x35383c, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = box.min.y; floor.receiveShadow = true; scene.add(floor);
  const sun = new THREE.DirectionalLight(0xfff0dd, 3.6); sun.position.set(mid.x + R * 1.5, mid.y + R * 1.7, mid.z + R * 0.9); sun.target.position.copy(mid); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -R * 1.2, right: R * 1.2, top: R * 1.2, bottom: -R * 1.2, near: 0.1, far: R * 6 }); sun.shadow.normalBias = R * 0.002; scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0x8fb0d8, 0x3a3028, 1.1)); const rim = new THREE.DirectionalLight(0x86a8ff, 1.2); rim.position.set(-R, R * 0.6, -R * 1.4); scene.add(rim);
  const out = document.createElement('canvas'); out.width = width * cols; out.height = height * rows; const x = out.getContext('2d'), camera = new THREE.PerspectiveCamera(32, width / height, R * 0.005, R * 30);
  for (const [i, [az, el, d, ty = 0]] of views.entries()) { const c = Math.cos(el), D = R * d; camera.position.set(mid.x + Math.sin(az) * c * D, mid.y + ty * R + Math.sin(el) * D, mid.z + Math.cos(az) * c * D); camera.lookAt(mid.x, mid.y + ty * R, mid.z); x.putImageData(await develop(renderer, () => renderer.render(scene, camera), width, height), (i % cols) * width, Math.floor(i / cols) * height); }
  const png = out.toDataURL('image/png'); return { png, corners: shape.position.length / 3, triangles: shape.index.length / 3, builtMs: Math.round(built), size: box.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(1)), backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl' };
}
