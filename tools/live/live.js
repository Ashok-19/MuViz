// The engine on a real screen, with a real song, before it moves into the player. Shows how fast it runs.
// Keys: space pauses, left and right jump, 1 2 3 choose the sharpness, 0 leaves it to the engine, F full screen, I hides the numbers.
import { WebGPURenderer, PerspectiveCamera } from '../../static/muviz/vendor/three.js';
import { analyse } from '../../static/muviz/analyse.js';
import { SongEar } from '../../static/muviz/listen.js';
import { parseLrc, drift, shift, lengthOf } from '../../static/muviz/lyrics.js';
import { findWords } from './words.js';
import { measure } from '../../static/muviz/engine/measures.js';
import { readWords } from '../../static/muviz/engine/words.js';
import { understand } from '../../static/muviz/engine/understand.js';
import { direct } from '../../static/muviz/engine/director.js';
import { lawsOf } from '../../static/muviz/engine/laws.js';
import { READY } from '../../static/muviz/engine/heroes.js';
import { buildWorld } from '../../static/muviz/engine/world.js';
import { fingerprint } from '../../static/muviz/voyage/journey.js';
import { Film } from '../../static/muviz/engine/draw/film.js';
import { Stage } from '../../static/muviz/engine/draw/stage.js';
import { Pace } from '../../static/muviz/engine/draw/pace.js';
import { review } from '../../static/muviz/engine/draw/rushes.js';

const $ = (id) => document.getElementById(id), say = async (text) => { $('say').textContent = text; await new Promise((ok) => setTimeout(ok, 30)); }, audio = new Audio(), pace = new Pace();
let scale = 0, renderer, camera, film, stage, world, ear, treatment, shotFrom = null, asked = false, count = 0;

const size = () => { if (!renderer) return; const k = (scale || pace.share) * Math.min(devicePixelRatio, 1.5); renderer.setPixelRatio(1); renderer.setSize(Math.round(innerWidth * k), Math.round(innerHeight * k), false); camera.aspect = innerWidth / innerHeight; if (film) film.known = false; pace.again(); };
addEventListener('resize', size);

async function begin(song, lrc) {
  $('choose').hidden = true; await say('Listening to the whole song…');
  const sound = await new OfflineAudioContext(2, 1, 22050).decodeAudioData(await song.arrayBuffer()), left = sound.getChannelData(0), right = sound.numberOfChannels > 1 ? sound.getChannelData(1) : left, map = analyse(left, right, 22050);
  await say('Looking for its words…'); const text = lrc ? await lrc.text() : await findWords(song.name, map.duration); await say('Understanding it…'); const found = text ? parseLrc(text) : [], lines = shift(found, drift(found, map, lengthOf(text)).by), title = song.name.replace(/\.\w+$/, ''), profile = understand({ map, measures: measure(left, right, 22050, map), words: readWords({ title, lines, duration: map.duration }) }), seed = fingerprint(map);
  treatment = direct({ profile, map, seed, can: READY }); await say(treatment.premise);
  world = buildWorld({ map, treatment, laws: lawsOf(profile, treatment.cast.ground), seed, lines, traits: profile.traits }); renderer = new WebGPURenderer({ canvas: $('picture'), antialias: false, powerPreference: 'high-performance' }); await renderer.init(); renderer.shadowMap.enabled = true;
  camera = new PerspectiveCamera(40, 1, 0.25, 1400); size(); film = new Film(renderer, null, camera); stage = new Stage(world, film); await stage.ready(); film.open(stage.scene, stage.sun); ear = new SongEar(map); await say('Choosing where the camera stands…'); size(); await review({ renderer, film, stage, ear }); size(); draw(0, 1 / 30); for (let i = 0; i < 24; i++) pace.watch(await new Promise(requestAnimationFrame)); draw(0.05, 1 / 30);
  audio.src = URL.createObjectURL(song); $('ask').hidden = true; $('facts').hidden = false; audio.play().catch(() => { $('ask').hidden = false; $('say').textContent = 'Ready.'; $('choose').hidden = false; $('choose').textContent = 'Play'; $('choose').onclick = () => { $('ask').hidden = true; audio.play(); }; }); requestAnimationFrame(loop);
}
function draw(t, dt) {
  const f = ear.update(t, dt), eye = world.operator.at(t); if (eye.shot.from !== shotFrom || Math.abs(t - (stage.lastT ?? t)) > 0.5) { film.known = false; stage.heroSeen = false; shotFrom = eye.shot.from; if (pace.settle() && !scale) size(); } stage.update(t, eye, f); film.render(); return eye;
}
function loop(now) {
  requestAnimationFrame(loop); const ms = pace.due(now); if (!ms || (audio.paused && !asked)) return; asked = false; const eye = draw(audio.currentTime, Math.min(0.1, ms / 1000)); if (++count % 15 || pace.times.length < 15) return;
  const sorted = [...pace.times].sort((a, b) => a - b), mean = sorted.reduce((a, b) => a + b, 0) / sorted.length, step = treatment.arc.find((b) => audio.currentTime < b.end) || treatment.arc.at(-1);
  $('facts').textContent = `${(1000 / mean).toFixed(0)} pictures a second   slowest ${sorted.at(-3)?.toFixed(0) ?? '-'} ms\n${renderer.domElement.width} x ${renderer.domElement.height} (${scale ? 'chosen' : 'automatic'})   ${(stage.triangles / 1e6).toFixed(2)} M triangles   ${renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'}\n${audio.currentTime.toFixed(0)} s   ${step.role}   ${eye.shot.size}, ${eye.shot.move}`;
}
const take = (files) => { const list = [...files], lrc = list.find((f) => /\.lrc$/i.test(f.name)), song = list.find((f) => f !== lrc); if (song) begin(song, lrc).catch((e) => { console.error(e); $('ask').hidden = false; $('say').textContent = 'It stopped: ' + (e.message || e); }); };
$('choose').onclick = () => $('file').click(); $('file').onchange = (e) => take(e.target.files); addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); take(e.dataTransfer.files); });
addEventListener('keydown', (e) => {
  if (!film) return; const jump = (d) => { audio.currentTime = Math.max(0, audio.currentTime + d); asked = true; };
  const act = { ' ': () => (audio.paused ? audio.play() : audio.pause()), arrowright: () => jump(10), arrowleft: () => jump(-10), 1: () => { scale = 0.5; size(); }, 2: () => { scale = 0.75; size(); }, 3: () => { scale = 1; size(); }, 0: () => { scale = 0; size(); }, f: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()), i: () => { $('facts').hidden = !$('facts').hidden; } }[e.key.toLowerCase()]; if (act) { e.preventDefault(); act(); }
});
