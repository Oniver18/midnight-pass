import * as THREE from 'three';
import { buildTrack, wrap } from './track.js';
import { THEMES } from './themes.js';
import { buildPeople } from './people.js';
import { SKINS, buildSkinPicker } from './skins.js';
import { MEDAL_TIMES, UNLOCKS, medalFor, bestTime, ghostFor, isUnlocked, recordFinish } from './progress.js';
import { buildScenery } from './scenery.js';
import { Player, AICar, makeCockpit, makeCarMesh } from './cars.js';
import { GameAudio } from './audio.js';
import { Music } from './music.js';
import { createFx, makeFlames, confetti, makeBubble } from './fx.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
document.body.prepend(renderer.domElement);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 9000);
const audio = new GameAudio();
const music = new Music(audio);
let wasAir = false;
const CAM = new THREE.Vector3(0, 1.2, -0.1);
const AI_CFG = [
  { name: 'VIPER', color: '#e8e2f0', spoiler: true, aggressive: true, seed: 1,
    top: 61, accel: 15.5, latAcc: 33, brake: 30, apex: 90, latRate: 4.5, weave: 0.35, weaveF: 1.3 },
  { name: 'ATLAS', color: '#22d8ff', spoiler: false, aggressive: false, seed: 2,
    top: 61, accel: 15.5, latAcc: 31, brake: 25, apex: 60, latRate: 2.6, weave: 0, weaveF: 0 },
];
let skinId = 'classic';
try { skinId = localStorage.getItem('mp-skin') || 'classic'; } catch (e) { /* storage unavailable */ }
if (!isUnlocked(skinId)) skinId = 'classic';
let fx, flames, pickups = [], nitro = 0, boostT = 0, airT = 0, won = false, spin = 0, msgT = 0;
const bubbles = {};
const LINES = {
  VIPER: { // tsundere, mildly
    pass: ['Hmph. Try to keep up.', "It's not like I waited for you!", 'D-don\'t get the wrong idea.', 'Hmph. Too slow.'],
    passed: ['W-whatever! I let you pass!', 'Hmph... not bad. For a rookie.', "D-don't look at me like that!"],
    bump: ['Hey! Personal space!', 'W-watch it!'] },
  ATLAS: { pass: ['Excuse me!', 'Passing on your left.', 'Pardon me.'], passed: ['Nice move!', 'Well driven.', 'Good line!'], bump: ['Oops, sorry!', 'Careful now.'] },
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
let ghostMesh, ghostRun = null, rec = [], recT = 0, lastResult = null;
let scene, track, sky, sceneryUpdate, people, player, cockpit, body, ais, racers, mapId = null;
let lastLegend = '';
let view = 'cockpit', lookBack = false, chaseYaw = 0, paused = false;
const tmpV = new THREE.Vector3();

function disposeScene(sc) {
  sc.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); }
  });
}

// (re)build everything for a map
function buildWorld(id) {
  if (scene) disposeScene(scene);
  mapId = id;
  const theme = THEMES[id];
  scene = new THREE.Scene();
  track = buildTrack(scene, theme);
  ({ sky, update: sceneryUpdate } = buildScenery(scene, track, theme));
  people = buildPeople(scene, track, theme);
  player = new Player(track);
  body = null;
  scene.add(player.group);
  player.group.add(camera);
  applySkin();
  if (theme.decor === 'city') { // headlights for the night map
    const lamp = new THREE.SpotLight('#fff2d8', 5, 110, 0.55, 0.6, 0);
    lamp.position.set(0, 0.8, 2);
    lamp.target.position.set(0, 0, 30);
    player.group.add(lamp, lamp.target);
  }
  ghostMesh = makeCarMesh('#9fe8ff', false); // translucent replay of your best run
  ghostMesh.traverse((o) => { if (o.material) o.material = new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.28, depthWrite: false }); });
  ghostMesh.visible = false;
  scene.add(ghostMesh);
  fx?.dispose();
  fx = createFx(scene, camera);
  flames = makeFlames();
  player.group.add(flames);
  // nitro pickups spaced along the road
  pickups = [];
  const canMat = new THREE.MeshBasicMaterial({ color: '#2ef2ff' }), ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  for (let s = track.startS + 330, k = 0; s < track.finishS - 150; s += 480 + (k++ % 3) * 60) {
    const lat = ((k * 37) % 7) - 3.5, p = track.pointAt(s, lat), g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10), canMat));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 20), ringMat);
    g.add(ring);
    g.position.set(p.x, track.groundY(s, lat) + 1.1, p.z);
    scene.add(g);
    pickups.push({ g, ring, x: p.x, z: p.z, taken: false, base: g.position.y });
  }
  ais = AI_CFG.map((c) => new AICar(track, c));
  ais.forEach((a) => scene.add(a.mesh));
  racers = [player, ...ais];
  hud.progress.querySelectorAll('.dot').forEach((d) => d.remove());
  dots = racers.map((r) => {
    const d = document.createElement('div');
    d.className = 'dot';
    d.style.background = r.color;
    if (r.isPlayer) d.style.zIndex = 2;
    hud.progress.appendChild(d);
    return d;
  });
  lastLegend = '';
  placeGrid();
  }

// swap the player's car model + cockpit hood colour
function applySkin() {
  const skin = SKINS.find((s) => s.id === skinId) || SKINS[0];
  if (body) { player.group.remove(body); player.group.remove(cockpit.group); }
  cockpit = makeCockpit(skin.color);
  body = skin.build(); // visible in chase / rear views
  body.userData.rearY = skin.rearY ?? 1.45;
  player.group.add(cockpit.group, body);
}

function placeGrid() {
  const s0 = track.startS;
  ais[0].reset(s0 + 9, -2.6);
  ais[1].reset(s0 + 9, 2.6);
  player.reset(s0, 0);
  chaseYaw = player.heading;
}

// ---------- input
const keys = {};
const map = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hb' };
addEventListener('keydown', (e) => { if (map[e.code]) { keys[map[e.code]] = true; e.preventDefault(); } });
addEventListener('keyup', (e) => { if (map[e.code]) keys[map[e.code]] = false; });
addEventListener('keydown', (e) => {
  if (e.code === 'KeyQ' && !e.repeat) view = view === 'cockpit' ? 'chase' : 'cockpit';
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') lookBack = true;
  if (e.code === 'KeyP' && !e.repeat) setPaused(!paused);
  if ((e.code === 'KeyN' || e.code === 'KeyE') && !e.repeat) fireNitro();
  if (e.code === 'KeyM' && !e.repeat) toggleMusic();
});
addEventListener('keyup', (e) => { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') lookBack = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; lookBack = false; setPaused(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

// ---------- touch controls (shown on phones/tablets)
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) {
  document.body.classList.add('touch');
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); // keep phones smooth
  document.querySelectorAll('#touch button').forEach((btn) => {
    const k = btn.dataset.k;
    const set = (on) => {
      btn.classList.toggle('on', on);
      if (k === 'rear') lookBack = on;
      else if (k in { up: 1, down: 1, left: 1, right: 1, hb: 1 }) keys[k] = on;
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ }
      if (k === 'cam') view = view === 'cockpit' ? 'chase' : 'cockpit';
      else if (k === 'nitro') fireNitro();
      else if (k === 'pause') setPaused(!paused);
      set(true);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, () => set(false));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}

// ---------- HUD
const $ = (id) => document.getElementById(id);
const hud = { pos: $('pos'), time: $('time'), speed: $('speed'), slip: $('slip'), cd: $('countdown'), progress: $('progress'), rear: $('rear'), delta: $('delta'), nitro: $('nitro'), msg: $('msg') };
let dots = [];
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

// ---------- race state
let state = 'menu', countdown = 0, lastBeep = 0, raceTime = 0, finishTimer = 0, shake = 0;

function reset() {
  audio.fading = false;
  placeGrid();
  raceTime = 0; finishTimer = 0; shake = 0;
  music.play(mapId);
  rec = []; recT = 0; ghostRun = ghostFor(mapId); ghostMesh.visible = false; lastResult = null;
  nitro = 0; boostT = 0; airT = 0; won = false; spin = 0;
  pickups.forEach((p) => { p.taken = false; p.g.visible = true; });
  for (const a of ais) { a.wasAhead = a.s > player.s; a.cool = 0; if (!bubbles[a.name]) { const b = makeBubble(a.color), say = b.say, pitch = a.name === 'VIPER' ? 1.35 : 0.9; b.say = (txt, secs) => { audio.blip(pitch); say(txt, secs); }; bubbles[a.name] = b; } bubbles[a.name].clear(); }
  countdown = 3.999; lastBeep = 4;
  state = 'countdown';
  $('results').classList.add('hidden');
  hud.cd.textContent = '';
}

document.querySelectorAll('.trackBtn').forEach((b) => {
  b.onclick = () => {
    audio.init();
    if (mapId !== b.dataset.map) buildWorld(b.dataset.map);
    $('menu').classList.add('hidden');
    reset();
  };
});
function toMenu() {
  setPaused(false);
  state = 'menu';
  audio.silence();
  music.stop();
  $('results').classList.add('hidden');
  $('menu').classList.remove('hidden');
  hud.cd.textContent = '';
}
$('pauseMenuBtn').onclick = toMenu;
const picker = buildSkinPicker($('skins'), skinId, (id) => {
  skinId = id;
  try { localStorage.setItem('mp-skin', id); } catch (e) { /* ignore */ }
  if (player) applySkin();
}, (id) => (isUnlocked(id) ? null : UNLOCKS[id].label));

// best time + medal shown on each track button
function refreshTrackButtons() {
  document.querySelectorAll('.trackBtn').forEach((b) => {
    const id = b.dataset.map, t = bestTime(id), m = medalFor(id, t);
    let el = b.querySelector('.best');
    if (!el) { el = document.createElement('span'); el.className = 'best'; b.appendChild(el); }
    el.innerHTML = t == null ? `No time yet · gold ${fmt(MEDAL_TIMES[id][0])}` : `<i class="medal ${m || 'none'}"></i>Best ${fmt(t)}`;
  });
}
refreshTrackButtons();
$('resultsMenuBtn').onclick = toMenu;
$('restartBtn').onclick = () => { audio.init(); reset(); };

function fireNitro() {
  if (state !== 'racing' || player.finished || nitro <= 0 || boostT > 0) return;
  nitro--; boostT = 2.2; audio.whoosh(); flash('NITRO!');
}
function flash(text) { hud.msg.textContent = text; hud.msg.classList.remove('show'); void hud.msg.offsetWidth; hud.msg.classList.add('show'); }

function setPaused(p) {
  const canPause = state === 'countdown' || state === 'racing' || (state === 'finished' && $('results').classList.contains('hidden'));
  if (p && !canPause) return;
  paused = p;
  for (const k in keys) keys[k] = false;
  $('pause').classList.toggle('hidden', !paused);
  audio.setPaused(paused);
}
$('resumeBtn').onclick = () => setPaused(false);
$('pauseRestartBtn').onclick = () => { setPaused(false); reset(); };
function toggleMusic() { const on = music.toggle(); $('musicBtn').textContent = `MUSIC: ${on ? 'ON' : 'OFF'}`; }
$('musicBtn').textContent = `MUSIC: ${music.enabled ? 'ON' : 'OFF'}`;
$('musicBtn').onclick = toggleMusic;
// menu sounds: tick on hover, click on press (not the on-screen driving buttons)
document.addEventListener('click', (e) => { if (e.target.closest('.panel button')) audio.click(); });
document.addEventListener('pointerover', (e) => { const b = e.target.closest?.('.skinBtn, .trackBtn, .panel button'); if (b && !b.contains(e.relatedTarget)) audio.hover(); });

function slipFor(f) {
  let b = 0;
  for (const l of racers) {
    if (l === f) continue;
    const ds = l.s - f.s;
    if (ds > 4 && ds < 28 && Math.abs(l.lat - f.lat) < 2.2) b = Math.max(b, ds < 20 ? 1 : 1 - (ds - 20) / 8); // full tow up to 20 m back
  }
  return f.speed > 15 ? b : 0;
}

function collide(a, b) {
  const ds = b.s - a.s, dl = b.lat - a.lat;
  if (Math.abs(ds) > 4.3 || Math.abs(dl) > 1.95) return 0;
  const penL = 1.95 - Math.abs(dl), penS = 4.3 - Math.abs(ds);
  if (penL < penS * 0.8) {
    const sg = Math.sign(dl) || 1;
    a.nudge(0, -sg * penL * 0.5); b.nudge(0, sg * penL * 0.5);
    a.speed *= 0.985; b.speed *= 0.985;
    return 2 + Math.abs(a.speed - b.speed) * 0.3;
  }
  const front = ds > 0 ? b : a, back = ds > 0 ? a : b;
  const rel = back.speed - front.speed;
  if (rel > 0) { back.speed -= rel * 0.7 + 1; front.speed += rel * 0.3; }
  back.nudge(-penS, 0);
  return Math.max(rel, 2);
}

function showResults() {
  const rows = racers.map((r) => ({ r, t: r.finished ? r.time : raceTime + (track.finishS - r.s) / Math.max(r.speed, 25), est: !r.finished }))
    .sort((a, b) => a.t - b.t);
  const place = rows.findIndex((x) => x.r === player) + 1;
  $('resTitle').textContent = place === 1 ? 'VICTORY' : `${ord(place).toUpperCase()} PLACE`;
  $('resTable').innerHTML = rows.map((x, i) =>
    `<tr class="${x.r.isPlayer ? 'me' : ''}"><td>${ord(i + 1)}</td><td style="color:${x.r.color}">${x.r.name}</td><td>${fmt(x.t)}${x.est ? ' *' : ''}</td></tr>`).join('');
  const x = lastResult, lines = [];
  if (x) {
    const [g, sv, b] = MEDAL_TIMES[mapId];
    if (x.medal) lines.push(`<div class="earned"><i class="medal ${x.medal}"></i>${x.medal.toUpperCase()} MEDAL${x.medalUp ? ' \u2014 NEW!' : ''}</div>`);
    else lines.push(`<div class="earned">No medal yet \u2014 bronze is ${fmt(b)}</div>`);
    lines.push(x.newBest ? `<div class="newbest">NEW BEST TIME${x.prev != null ? ` (was ${fmt(x.prev)})` : ''}</div>` : `<div>Best time ${fmt(x.prev)}</div>`);
    lines.push(`<div class="targets"><i class="medal gold"></i>${fmt(g)} <i class="medal silver"></i>${fmt(sv)} <i class="medal bronze"></i>${fmt(b)}</div>`);
    for (const id of x.unlocked) lines.push(`<div class="unlock">\u{1F513} NEW CAR UNLOCKED: ${SKINS.find((k) => k.id === id).name.toUpperCase()}</div>`);
  }
  const pPlace = rows.findIndex((r) => r.r === player) + 1, atlasBehind = rows.findIndex((r) => r.r.name === 'ATLAS') + 1 > pPlace;
  lines.push(`<div class="quotes"><span class="q" style="--c:${ais[1].color}">ATLAS: ${atlasBehind ? '"Good race! You earned that one."' : '"Good race! Well driven."'}</span><span class="q" style="--c:${ais[0].color}">VIPER: ${pPlace === 1 ? '"I-it\'s not like I wanted to win anyway... Good race. Hmph."' : '"Hmph. You did... okay, I guess."'}</span></div>`);
  $('resExtra').innerHTML = lines.join('');
  if (x) audio.fanfare(x.unlocked.length ? 2 : x.medal === 'gold' ? 2 : x.medal === 'silver' ? 1 : 0);
  $('results').classList.remove('hidden');
}

// ---------- loop
const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 30);
  document.body.classList.toggle('playing', state !== 'menu' && !paused && $('results').classList.contains('hidden'));
  if (!paused) {
    if (state !== 'menu') update(dt);
    const t = performance.now() / 1000;
    sceneryUpdate(t);
    body.userData.animate?.(t, player.speed);
    people.update(t, state === 'racing' || state === 'finished' ? 'go' : 'wave', raceTime, player.x, player.z);
  }
  sky.position.copy(camera.getWorldPosition(new THREE.Vector3()));
  renderer.render(scene, camera);
}

function update(dt) {
  if (state === 'countdown') {
    countdown -= dt;
    const n = Math.ceil(countdown);
    if (n < lastBeep) { lastBeep = n; if (n > 0) { audio.beep(440); hud.cd.textContent = n; } }
    if (countdown <= 0) { state = 'racing'; audio.beep(880, 0.45); audio.roar(0.8); hud.cd.textContent = 'GO!'; setTimeout(() => { if (state === 'racing') hud.cd.textContent = ''; }, 900); }
  }
  const racing = state === 'racing' || state === 'finished';
  if (racing) raceTime += dt;
  if (racing && raceTime > 0.9 && hud.cd.textContent === 'GO!') hud.cd.textContent = '';

  const slips = racers.map(slipFor);
  let inp = racing ? keys : { left: keys.left, right: keys.right };
  if (player.finished) { // autopilot: hold the lane and coast to a stop
    const target = track.headingAt(player.s + 15);
    const e = Math.atan2(Math.sin(target - player.heading), Math.cos(target - player.heading)) + player.lat * 0.05;
    inp = { coast: true, left: e > 0.03, right: e < -0.03 };
  }
  const boost = boostT > 0 ? 1 : 0;
  boostT = Math.max(0, boostT - dt);
  player.update(dt, inp, slips[0], !racing, boost);
  flames.visible = !!boost && (view !== 'cockpit' || lookBack);
  flames.scale.setScalar(0.85 + Math.random() * 0.3);
  if (racing) ais.forEach((a, i) => a.update(dt, racers, player, slips[i + 1]));
  else ais.forEach((a) => a.place());

  // collisions
  let hit = player.impact;
  for (let i = 0; i < racers.length; i++)
    for (let j = i + 1; j < racers.length; j++) {
      const h = collide(racers[i], racers[j]);
      if (h && i === 0) {
        hit = Math.max(hit, h);
        const o = racers[j], p = track.pointAt((player.s + o.s) / 2, (player.lat + o.lat) / 2);
        fx.emitSparks(p.x, p.y + 0.5, p.z, 0, 0, 10);
        if (h > 3 && o.cool <= 0) { bubbles[o.name].say(pick(LINES[o.name].bump)); o.cool = 4; }
      }
    }
  // sparks: grinding a barrier, and a big shower when you hit the wrecked bus
  if (player.scrape || player.impact > 4) {
    const R = track.R[player.idx], sg = player.scrape || Math.sign(player.lat), vx = Math.sin(player.velAngle) * player.speed, vz = Math.cos(player.velAngle) * player.speed;
    fx.emitSparks(player.x + R.x * sg * 1.0, player.y + 0.35, player.z + R.z * sg * 1.0, vx, vz, player.impact > 4 ? 14 : 3);
  }
  if (player.fell) { // fell off the broken bridge: back on the road before it
    const z = player.fell, t0 = player.time;
    player.reset(z.sa - 25, 0); player.time = t0;
    flash('WIPEOUT!'); audio.crash(); shake = 1; airT = 0;
  }
  if (player.crashed) { fx.emitSparks(player.x, player.y + 1, player.z, 0, 0, 40); flash('WIPEOUT!'); audio.crash(); shake = 1; airT = 0; }
  if (player.air && !wasAir && player.vy > 2) audio.launch();
  wasAir = player.air;
  if (player.landHit > 4) { audio.impact(player.landHit * 0.7); shake = Math.min(1, shake + player.landHit * 0.05); }
  airT = player.air ? airT + dt : (airT > 0.5 && !player.crashed ? (flash('BIG AIR!'), 0) : 0);

  // nitro pickups
  for (const p of pickups) {
    if (p.taken) continue;
    p.ring.rotation.y += dt * 3; p.g.position.y = p.base + Math.sin(raceTime * 3 + p.x) * 0.15;
    if (racing && Math.hypot(p.x - player.x, p.z - player.z) < 2.6) { p.taken = true; p.g.visible = false; nitro = Math.min(3, nitro + 1); audio.chime(); flash('+1 NITRO'); }
  }

  // rival chatter on overtakes
  for (const a of ais) {
    a.cool -= dt;
    const ahead = a.s > player.s;
    if (racing && ahead !== a.wasAhead && Math.abs(a.s - player.s) < 12 && Math.abs(a.lat - player.lat) < 5) audio.swish();
    if (racing && !player.finished && ahead !== a.wasAhead && Math.abs(a.s - player.s) < 25 && a.cool <= 0) {
      bubbles[a.name].say(pick(LINES[a.name][ahead ? 'pass' : 'passed']));
      a.cool = a.name === 'VIPER' ? 6 : 9;
    }
    a.wasAhead = ahead;
  }
  if (hit > 1.5) { audio.impact(hit); shake = Math.min(1, shake + hit * 0.08); }
  player.constrain();
  player.place(-1);

  // finish
  for (const r of racers) if (!r.finished && r.s >= track.finishS && racing) { r.finished = true; r.time = raceTime; }
  if (player.finished && state === 'racing') {
    state = 'finished'; finishTimer = 1.6;
    const place = racers.filter((r) => r.finished).length;
    audio.finish(place === 1);
    won = place === 1;
    music.level(0.35); audio.roar(won ? 1.2 : 0.7);
    if (won) { confetti(); flash('VICTORY!'); }
    lastResult = recordFinish(mapId, player.time, place, rec);
    if (lastResult.unlocked.length) picker.refresh();
    refreshTrackButtons();
  }
  if (state === 'finished' && finishTimer > 0 && (finishTimer -= dt) <= 0) showResults();

  // ghost: record this run (10 Hz) and replay the saved best
  if (racing && !player.finished && raceTime >= recT) {
    rec.push([+raceTime.toFixed(2), +player.x.toFixed(2), +player.group.position.y.toFixed(2), +player.z.toFixed(2), +player.heading.toFixed(3), +player.s.toFixed(1)]);
    recT += 0.1;
  }
  let delta = null;
  if (ghostRun && ghostRun.length > 1) {
    const k = Math.min(ghostRun.length - 2, Math.floor(raceTime * 10)), a = ghostRun[k], b = ghostRun[k + 1];
    const f = Math.max(0, Math.min(1, (raceTime - a[0]) / Math.max(0.01, b[0] - a[0])));
    ghostMesh.visible = racing && raceTime <= ghostRun[ghostRun.length - 1][0] + 1;
    ghostMesh.position.set(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f);
    ghostMesh.rotation.y = a[4] + wrap(b[4] - a[4]) * f;
    if (racing && !player.finished && player.s > track.startS + 20) { // when did the ghost reach where I am now?
      let lo = 0, hi = ghostRun.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (ghostRun[m][5] < player.s) lo = m + 1; else hi = m; }
      if (ghostRun[lo][5] >= player.s) delta = raceTime - ghostRun[lo][0];
    }
  }
  hud.delta.textContent = delta == null ? '' : `${delta < 0 ? '\u2212' : '+'}${Math.abs(delta).toFixed(2)} vs best`;
  hud.delta.className = 'hud ' + (delta == null ? '' : delta < 0 ? 'ahead' : 'behind');

  // camera feel
  const v = Math.max(0, player.speed);
  camera.fov = 72 + Math.min(1, v / 62) * 16 + boost * 8;
  camera.updateProjectionMatrix();
  shake = Math.max(0, shake - dt * 2.5);
  const tm = performance.now() / 1000;
  const amp = (v / 62) * 0.006 + Math.max(0, v - 48) / 14 * 0.012 + boost * 0.01 + (player.offroad ? 0.025 * Math.min(1, v / 15) : 0) + shake * 0.06;
  fx.update(dt, Math.min(1, Math.max(0, (v - 42) / 20) * 0.8 + boost * 0.5));
  const sx = Math.sin(tm * 37) * amp, sy = Math.sin(tm * 43 + 1) * amp;
  const spinning = won && state === 'finished';
  const inCockpit = view === 'cockpit' && !lookBack && !spinning;
  cockpit.group.visible = inCockpit; body.visible = !inCockpit;
  chaseYaw += wrap(player.heading - chaseYaw) * Math.min(1, dt * 5);
  if (spinning) { // victory: camera circles the car
    spin += dt * 0.7;
    camera.position.set(Math.sin(spin) * 7, 2.6, Math.cos(spin) * 7);
    player.group.updateMatrixWorld();
    camera.lookAt(player.group.localToWorld(tmpV.set(0, 0.9, 0)));
  } else if (lookBack) { // roof camera looking backwards
    camera.position.set(sx, body.userData.rearY + sy, -1.25);
    camera.rotation.set(-0.05, 0, 0);
  } else if (view === 'chase') {
    const off = wrap(chaseYaw - player.heading), d = 6.5 + v * 0.03;
    camera.position.set(-d * Math.sin(off) + sx * 3, 2.4 + sy * 3, -d * Math.cos(off));
    player.group.updateMatrixWorld();
    camera.lookAt(player.group.localToWorld(tmpV.set(0, 1.1, 4)));
  } else {
    camera.position.set(CAM.x + sx, CAM.y + sy, CAM.z);
    camera.rotation.set(Math.sin(tm * 29) * amp * 0.5 - 0.01, Math.PI, player.steer * 0.025 * Math.min(1, v / 20));
  }
  hud.rear.style.opacity = lookBack ? 1 : 0;
  cockpit.wheel.rotation.z = -player.steer * 1.9;
  cockpit.needle.rotation.z = 0.75 * Math.PI - Math.min(1, (v * 3.6) / 260) * 1.5 * Math.PI;

  audio.update(player, !!inp.up, ais, dt, people.cheer || 0, racing ? slips[0] : 0);
  for (const a of ais) bubbles[a.name].update(a.mesh, camera);
  hud.nitro.innerHTML = `NITRO <b>${'<i class="on"></i>'.repeat(nitro)}${'<i></i>'.repeat(3 - nitro)}</b>`;
  hud.nitro.classList.toggle('firing', boost > 0);

  // HUD
  const key = (r) => (r.finished ? 1e7 - r.time : r.s);
  const order = [...racers].sort((a, b) => key(b) - key(a));
  const place = order.indexOf(player) + 1;
  hud.pos.innerHTML = `${ord(place)}<small> / 3</small>`;
  const legendKey = order.map((r) => r.name).join();
  if (legendKey !== lastLegend) { // names reorder by race position
    lastLegend = legendKey;
    $('legend').innerHTML = order.map((r, i) => `<span style="color:${r.color}">${i + 1}. ${r.name}</span>`).join('');
  }
  hud.time.textContent = fmt(raceTime);
  hud.speed.innerHTML = `${Math.round(Math.abs(player.speed) * 3.6)}<small>KM/H</small>`;
  hud.slip.style.opacity = slips[0] > 0.05 && racing ? 1 : 0;
  const len = track.finishS - track.startS;
  racers.forEach((r, i) => { dots[i].style.left = `${Math.max(0, Math.min(100, ((r.s - track.startS) / len) * 100))}%`; });
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

buildWorld('mountain');
frame();
// test hook: advance simulation deterministically
Object.defineProperty(window, '__g', { get: () => ({ player, track, ais }) });
window.__sim = (n, k = {}) => { Object.assign(keys, k); for (let i = 0; i < n; i++) update(1 / 60); return { state, s: player.s, lat: player.lat, v: player.speed * 3.6, ai: ais.map((a) => [a.s, a.lat, a.speed * 3.6]), t: raceTime }; };
