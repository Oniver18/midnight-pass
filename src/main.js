import * as THREE from 'three';
import { buildTrack, wrap } from './track.js';
import { THEMES } from './themes.js';
import { buildPeople } from './people.js';
import { SKINS } from './skins.js';
import { initMenu } from './menu.js';
import { MEDAL_TIMES, medalFor, bestTime, ghostFor, isUnlocked, recordFinish, hasWon, questLabel, setFlag } from './progress.js';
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
let pads = [], debris = [], stuckT = 0, resetReq = false;
let obstacles = [], driftCharge = 0, raceStats = { pickups: 0, drift: 0, near: 0 }, raceUnlocks = [], clearedJumps = new Set(), slowMo = false;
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
let motes, menuMode = 'main', menuT = 0, orbitA = 0.6, flyS = 0, garRot = 0, spinV = 0, popT = 0;
const tmpW = new THREE.Vector3(), tmpL = new THREE.Vector3();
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
  // drifting motes for the menu backdrop (embers / sea spray / neon dust)
  const mc = 260, mp = new Float32Array(mc * 3);
  for (let i = 0; i < mc * 3; i++) mp[i] = (Math.random() - 0.5) * 40;
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  motes = new THREE.Points(mg, new THREE.PointsMaterial({ color: { mountain: '#ffb070', beach: '#ffffff', city: '#ff6ad5' }[id], size: 0.09, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  motes.frustumCulled = false;
  scene.add(motes);
  // destructible obstacles: dodge them or smash through (costs a little speed)
  obstacles = [];
  const OB = {
    mountain: [['crate', '#8a5a34', 0.9]], beach: [['barrel', '#7a4a26', 0.9]], city: [['cone', '#ff3cc8', 0.96], ['barrier', '#2ef2ff', 0.9]],
    construction: [['cone', '#ff6a1a', 0.96], ['barrier', '#ffc21a', 0.9]], atlantis: [['urn', '#c8a060', 0.92]],
  }[id];
  const obGeo = { crate: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), barrel: new THREE.CylinderGeometry(0.45, 0.45, 1.1, 10).translate(0, 0.55, 0),
    cone: new THREE.ConeGeometry(0.35, 0.9, 8).translate(0, 0.45, 0), barrier: new THREE.BoxGeometry(1.8, 0.8, 0.3).translate(0, 0.4, 0),
    urn: new THREE.SphereGeometry(0.5, 8, 6).scale(1, 1.3, 1).translate(0, 0.65, 0) };
  for (let s = track.startS + 160, k = 0; s < track.finishS - 120; s += 150 + ((k * 53) % 90), k++) {
    if (track.shortcuts.some((c) => s > c.sa - 20 && s < c.sb + 20)) continue;
    const [type, col, pen] = OB[k % OB.length], n = 1 + (k % 3), lat0 = ((k * 29) % 9) - 4.5;
    for (let q = 0; q < n; q++) {
      const lat = Math.max(-5, Math.min(5, lat0 + q * 1.3)), ss = s + q * 1.6, p = track.pointAt(ss, lat);
      const m = new THREE.Mesh(obGeo[type], new THREE.MeshLambertMaterial({ color: col, flatShading: true }));
      const y = track.groundY(ss, lat);
      m.position.set(p.x, y, p.z); m.rotation.y = track.H[track.idxAt(ss)];
      scene.add(m);
      obstacles.push({ m, home: m.position.clone(), rot: m.rotation.y, base: y, pen, vel: new THREE.Vector3(), spin: 0, hit: false });
    }
  }
  // boost pads: on fast straights, and in front of every jump so you can make it
  pads = [];
  const padTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#062a3a'; g.fillRect(0, 0, 64, 128); g.fillStyle = '#2ef2ff';
    for (let y = 0; y < 128; y += 32) { g.beginPath(); g.moveTo(8, y + 26); g.lineTo(32, y + 6); g.lineTo(56, y + 26); g.lineTo(56, y + 32); g.lineTo(32, y + 14); g.lineTo(8, y + 32); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1.5); return t; })();
  const padMat = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const addPad = (x, y, z, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 6).rotateX(-Math.PI / 2), padMat); m.position.set(x, y + 0.05, z); m.rotation.y = h; scene.add(m); pads.push({ m, x, z, h, cool: 0 }); };
  for (let s = track.startS + 420, k = 0; s < track.finishS - 200; s += 520, k++) {
    let ss = s; for (let t2 = 0; t2 < 30 && Math.abs(track.K[track.idxAt(ss)]) > 0.0025; t2++) ss += 8;
    if (track.shortcuts.some((c) => ss > c.sa - 30 && ss < c.sb + 10)) continue;
    const lat = ((k % 3) - 1) * 2.6, p = track.pointAt(ss, lat);
    addPad(p.x, track.groundY(ss, lat), p.z, track.headingAt(ss));
  }
  for (const c of track.shortcuts) { // one on each shortcut, just before the jump if it has one
    const a2 = c.jump ? c.jump.r0 - 22 : c.len * 0.35;
    let k = 1; while (k < c.cum.length - 1 && c.cum[k] < a2) k++;
    const p0 = c.pts[k - 1], p1 = c.pts[k];
    addPad(p0.x, p0.y + 0.14, p0.z, Math.atan2(p1.x - p0.x, p1.z - p0.z));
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
function applySkin(id = skinId) {
  const skin = SKINS.find((s) => s.id === id) || SKINS[0];
  if (body) { player.group.remove(body); player.group.remove(cockpit.group); }
  cockpit = makeCockpit(skin.color);
  body = skin.build(); // visible in chase / rear views
  body.userData.rearY = skin.rearY ?? 1.45;
  player.stats = skin.stats;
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
  if ((e.code === 'KeyP' || (e.code === 'Escape' && state !== 'menu')) && !e.repeat) setPaused(!paused);
  if ((e.code === 'KeyN' || e.code === 'KeyE') && !e.repeat) fireNitro();
  if (e.code === 'KeyR' && !e.repeat && state === 'racing') resetReq = true;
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
const hud = { pos: $('pos'), time: $('time'), speed: $('speed'), slip: $('slip'), cd: $('countdown'), progress: $('progress'), rear: $('rear'), delta: $('delta'), nitro: $('nitro'), msg: $('msg'), rev: $('rev'), revFill: $('revFill') };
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
  driftCharge = 0; raceStats = { pickups: 0, drift: 0, near: 0 }; raceUnlocks = []; clearedJumps = new Set(); slowMo = false;
  for (const o of obstacles) { o.hit = false; o.m.visible = true; o.m.position.copy(o.home); o.m.rotation.set(0, o.rot, 0); }
  for (const d of debris) { scene.remove(d.m); d.m.geometry.dispose(); }
  debris = []; stuckT = 0;
  pickups.forEach((p) => { p.taken = false; p.g.visible = true; });
  for (const a of ais) { a.wasAhead = a.s > player.s; a.cool = 0; if (!bubbles[a.name]) { const b = makeBubble(a.color), say = b.say, pitch = a.name === 'VIPER' ? 1.35 : 0.9; b.say = (txt, secs) => { audio.blip(pitch); say(txt, secs); }; bubbles[a.name] = b; } bubbles[a.name].clear(); }
  countdown = 3.999; lastBeep = 4; player.launch = 0;
  state = 'countdown';
  $('results').classList.add('hidden');
  hud.cd.textContent = '';
}

// park the car on the road behind the grid for the menu backdrop
function menuPark() {
  placeGrid();
  player.reset(track.startS - 22, 0);
  flyS = track.startS - 30;
}
const fadeEl = $('fade');
function fadeThrough(fn) {
  return new Promise((res) => {
    fadeEl.classList.add('on');
    setTimeout(() => { fn(); requestAnimationFrame(() => requestAnimationFrame(() => { fadeEl.classList.remove('on'); res(); })); }, 230);
  });
}
function toMenu(screen = 'main') {
  fadeThrough(() => {
    setPaused(false);
    state = 'menu';
    audio.silence();
    $('results').classList.add('hidden');
    hud.cd.textContent = '';
    ghostMesh.visible = false; flames.visible = false;
    for (const b of Object.values(bubbles)) b.clear();
    menuPark();
    music.play(mapId); music.level(0.55);
    menu.open(screen);
  });
}
$('pauseMenuBtn').onclick = () => toMenu('main');
$('resultsMenuBtn').onclick = () => toMenu('track');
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
function toggleMusic() { const on = music.toggle(); if (state === 'menu') music.level(0.55); $('musicBtn').textContent = `MUSIC: ${on ? 'ON' : 'OFF'}`; }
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
    for (const id of x.unlocked) lines.push(`<div class="unlock">\u{1F513} ${THEMES[id] ? `NEW TRACK UNLOCKED: ${THEMES[id].title}` : `NEW CAR UNLOCKED: ${SKINS.find((k) => k.id === id).name.toUpperCase()}`}</div>`);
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
  const dt = Math.min(clock.getDelta(), 1 / 30) * (slowMo && !paused ? 0.45 : 1);
  document.body.classList.toggle('playing', state !== 'menu' && !paused && $('results').classList.contains('hidden'));
  if (motes) motes.visible = state === 'menu';
  if (!paused) {
    if (state !== 'menu') update(dt); else menuCam(dt);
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
    if (countdown <= 0) {
      const rv = audio.rev || 0; // launch: revs in the green zone give a boost, the limiter gives wheelspin
      if (audio.limT > 0 || rv > 6500) { player.launch = 2; flash('WHEELSPIN!'); }
      else if (rv >= 4800) { player.launch = 7.5; flash('PERFECT LAUNCH!'); }
      else if (false) { player.launch = 2; flash('WHEELSPIN!'); }
      hud.rev.classList.remove('show');
      state = 'racing'; audio.beep(880, 0.45); audio.roar(0.8); hud.cd.textContent = 'GO!'; setTimeout(() => { if (state === 'racing') hud.cd.textContent = ''; }, 900); }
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
  if (player.launch && racing) { player.speed = Math.max(player.speed, player.launch); player.launch = 0; }
  // countdown revving: car rocks on its springs, rev meter + exhaust flashes on the limiter
  const revAmt = state === 'countdown' ? Math.max(0, ((audio.rev || 950) - 950) / 6050) : 0;
  player.group.rotation.z = revAmt ? Math.sin(performance.now() / 1000 * 38) * 0.006 * revAmt - revAmt * 0.01 : 0;
  if (state === 'countdown') {
    if (!player.launch) player.group.rotation.x = -revAmt * 0.025; // nose lifts under torque
    hud.rev.classList.add('show');
    hud.revFill.style.width = `${Math.round(revAmt * 100)}%`;
    hud.rev.classList.toggle('green', (audio.rev || 0) >= 4800 && (audio.rev || 0) <= 6500);
    hud.rev.classList.toggle('red', !!audio.limiter);
  }
  flames.visible = (!!boost || (state === 'countdown' && audio.limiter)) && (view !== 'cockpit' || lookBack);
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
        racers[j].closeHit = true;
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
    if (racing && Math.hypot(p.x - player.x, p.z - player.z) < 2.6) { p.taken = true; p.g.visible = false; nitro = Math.min(3, nitro + 1); raceStats.pickups++; audio.chime(); flash('+1 NITRO'); }
  }

  // obstacles: smash (slows you a bit) or dodge; knocked ones tumble away
  for (const o of obstacles) {
    if (!o.hit) {
      for (const r of racers) {
        const rp = r.isPlayer ? player.group.position : r.mesh.position;
        if (Math.abs(rp.x - o.home.x) > 2 || Math.abs(rp.z - o.home.z) > 2 || Math.hypot(rp.x - o.home.x, rp.z - o.home.z) > 1.7 || rp.y > o.base + 1.5) continue;
        const ang = r.isPlayer ? r.velAngle : track.headingAt(r.s), sp = Math.max(8, r.speed);
        o.hit = true; o.m.visible = false; // burst into tumbling chunks; no speed lost
        for (let k = 0; k < 9; k++) {
          const sz = 0.18 + Math.random() * 0.3, m = new THREE.Mesh(new THREE.BoxGeometry(sz, sz, sz), o.m.material);
          m.position.set(o.home.x, o.base + 0.5, o.home.z); scene.add(m);
          debris.push({ m, base: o.base, life: 2.4, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18),
            vel: new THREE.Vector3(Math.sin(ang) * sp * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * 9, 3 + Math.random() * 7, Math.cos(ang) * sp * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * 9) });
        }
        if (r.isPlayer) { audio.smash(); fx.emitSparks(o.home.x, o.base + 0.6, o.home.z, Math.sin(ang) * sp * 0.4, Math.cos(ang) * sp * 0.4, 14); shake = Math.min(1, shake + 0.18); driftCharge = Math.min(0.99, driftCharge + 0.12); }
        break;
      }
    }
  }
  for (const d of debris) { // chunks bounce, settle and fade out
    if (d.life <= 0) continue;
    d.life -= dt; d.vel.y -= 20 * dt; d.m.position.addScaledVector(d.vel, dt);
    d.m.rotation.x += d.spin.x * dt; d.m.rotation.y += d.spin.y * dt; d.m.rotation.z += d.spin.z * dt;
    if (d.m.position.y < d.base + 0.1 && d.vel.y < 0) { d.m.position.y = d.base + 0.1; d.vel.multiplyScalar(0.5); d.vel.y = -d.vel.y * 0.4; d.spin.multiplyScalar(0.6); }
    if (d.life < 0.6) d.m.scale.setScalar(Math.max(0.01, d.life / 0.6));
    if (d.life <= 0) d.m.visible = false;
  }

  // boost pads: free burst of speed
  for (const p of pads) {
    p.cool -= dt;
    if (p.cool > 0 || !racing || player.finished) continue;
    const dx = player.x - p.x, dz = player.z - p.z, along = dx * Math.sin(p.h) + dz * Math.cos(p.h), side = dx * Math.cos(p.h) - dz * Math.sin(p.h);
    if (Math.abs(along) < 3.2 && Math.abs(side) < 2 && Math.abs(player.y - p.m.position.y) < 1.5) { p.cool = 1.2; boostT = Math.max(boostT, 1.5); player.speed = Math.max(player.speed, 30); audio.whoosh(); flash('BOOST!'); }
  }
  if (pads[0]) pads[0].m.material.map.offset.y -= dt * 1.6;

  // never stay stuck: auto-recover after a few seconds of pushing against nothing, or press R
  stuckT = racing && !player.finished && keys.up && Math.abs(player.speed) < 2 ? stuckT + dt : 0;
  if ((stuckT > 2.5 || resetReq) && racing && !player.finished) {
    const t0 = player.time; player.reset(Math.max(track.startS, player.s - 4), 0); player.time = t0;
    stuckT = 0; flash('BACK ON TRACK');
  }
  resetReq = false;

  // drifting charges nitro
  if (racing && !player.finished && !player.air && player.slip > 0.22 && Math.abs(player.speed) > 14) {
    driftCharge += dt * 0.34; raceStats.drift += dt;
    if (driftCharge >= 1) { driftCharge -= 1; nitro = Math.min(3, nitro + 1); audio.chime(); flash('DRIFT \u2192 +1 NITRO'); }
  }

  // near misses: slip past a rival within a car's width without touching -> bonus boost
  for (const a of ais) {
    const ds = a.s - player.s, dl = Math.abs(a.lat - player.lat);
    if (Math.abs(ds) < 4.6 && dl > 1.95 && dl < 3.3 && player.speed > 20) a.close = true;
    if (a.close && Math.abs(ds) > 6) {
      if (!a.closeHit && racing && !player.finished) { raceStats.near++; boostT = Math.max(boostT, 1.1); driftCharge = Math.min(0.99, driftCharge + 0.25); flash('NEAR MISS! +BOOST'); audio.whoosh(); }
      a.close = false; a.closeHit = false;
    }
  }

  // dangerous jumps: clearing one earns nitro (and can unlock things)
  const zj = track.shortcutAt(player.s, player.lat);
  slowMo = !!(player.air && zj?.jump?.mega && racing);
  if (zj?.jump?.gap && !clearedJumps.has(zj) && !player.air) {
    const pi = track.pathInfo(zj, player.x, player.z);
    if (pi.d < zj.w + 0.5 && pi.along > zj.jump.o1 + 3) {
      clearedJumps.add(zj);
      nitro = Math.min(3, nitro + 1);
      flash(zj.jump.mega ? 'GIANT JUMP! +1 NITRO' : 'BRIDGE CLEARED! +1 NITRO'); audio.roar(0.8);
      const fl = zj.jump.mega ? 'mega' : mapId === 'mountain' ? 'bridge' : `gap_${mapId}`;
      raceUnlocks.push(...setFlag(fl));
    }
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
    lastResult = recordFinish(mapId, player.time, place, rec, raceStats);
    lastResult.unlocked = [...raceUnlocks, ...lastResult.unlocked];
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
  const amp = revAmt * 0.006 + (audio.limiter ? 0.004 : 0) + (v / 62) * 0.006 + Math.max(0, v - 48) / 14 * 0.012 + boost * 0.01 + (player.offroad ? 0.025 * Math.min(1, v / 15) : 0) + shake * 0.06;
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
  cockpit.needle.rotation.z = 0.75 * Math.PI - (state === 'countdown' ? revAmt * 0.9 : Math.min(1, (v * 3.6) / 260)) * 1.5 * Math.PI;

  audio.update(player, state === 'countdown' ? !!keys.up : !!inp.up, ais, dt, people.cheer || 0, racing ? slips[0] : 0);
  for (const a of ais) bubbles[a.name].update(a.mesh, camera);
  hud.nitro.innerHTML = `NITRO <b>${'<i class="on"></i>'.repeat(nitro)}${'<i></i>'.repeat(3 - nitro)}</b><span class="dc"><i style="width:${Math.round(driftCharge * 100)}%"></i></span>`;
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

// ---------- settings (persisted)
const settings = { volume: '0.7', camera: 'cockpit', quality: 'high' };
try { Object.assign(settings, JSON.parse(localStorage.getItem('mp-settings') || '{}')); } catch (e) { /* defaults */ }
function applySettings() {
  if (audio.master) audio.master.gain.value = 0.55 * (+settings.volume / 0.7);
  renderer.setPixelRatio(Math.min(devicePixelRatio, settings.quality === 'low' ? 0.85 : isTouch ? 1.25 : 1.5));
  renderer.setSize(innerWidth, innerHeight);
}
applySettings();

// ---------- menu camera: orbit the parked car, garage turntable, track fly-over
function menuCam(dt) {
  menuT += dt;
  const portrait = innerHeight > innerWidth * 1.05;
  cockpit.group.visible = false; body.visible = true; flames.visible = false; ghostMesh.visible = false;
  const mpos = motes.geometry.attributes.position;
  for (let i = 0; i < mpos.count; i++) { let y = mpos.getY(i) + dt * 0.35; if (y > 12) y = -4; mpos.setY(i, y); }
  mpos.needsUpdate = true;
  motes.position.set(player.x, player.y, player.z);
  popT = Math.max(0, popT - dt);
  body.scale.setScalar(1 - Math.sin(Math.min(1, popT / 0.28) * Math.PI) * 0.12);
  player.group.updateMatrixWorld();
  let fov;
  if (menuMode === 'track') { // cinematic fly-over along the real track
    flyS += dt * 15;
    if (flyS > track.startS + 700) flyS = track.startS - 30;
    const i = track.idxAt(flyS), R = track.R[i], sway = Math.sin(menuT * 0.35) * 4 - 8;
    const p = track.pointAt(flyS, 0), q = track.pointAt(flyS + 45, 0);
    tmpW.set(p.x + R.x * sway, p.y + 6.5 + Math.sin(menuT * 0.25) * 1.5, p.z + R.z * sway);
    camera.position.copy(player.group.worldToLocal(tmpW));
    camera.lookAt(tmpW.set(q.x, q.y + 1.2, q.z));
    fov = portrait ? 75 : 58;
  } else {
    const garage = menuMode === 'garage';
    if (garage) { spinV *= Math.exp(-dt * 4); garRot += dt * (0.45 + spinV); body.rotation.y = garRot; }
    else { orbitA += dt * 0.09; body.rotation.y += wrap(0 - body.rotation.y) * Math.min(1, dt * 3); garRot = body.rotation.y; }
    const short = !portrait && innerHeight < 540; // landscape phones: lift the car above the info panel
    const a = garage ? 0.85 : orbitA, R = garage ? (portrait ? 9.5 : short ? 8 : 6.6) : (portrait ? 11 : 8.2), h = garage ? 1.5 : 2.3;
    camera.position.set(Math.sin(a) * R, h + Math.sin(menuT * 0.35) * 0.12, Math.cos(a) * R);
    tmpL.set(0, garage ? (portrait ? -0.9 : short ? -0.9 : 0.15) : (portrait ? -1.9 : 0.8), 0);
    if (!garage && !portrait) { // frame the car to the right of the menu
      const fx = -camera.position.x, fz = -camera.position.z, n = Math.hypot(fx, fz);
      tmpL.x += (fz / n) * 2.4; tmpL.z -= (fx / n) * 2.4;
    }
    camera.lookAt(player.group.localToWorld(tmpL));
    fov = garage ? (portrait ? 58 : 44) : (portrait ? 62 : 50);
  }
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();
}

let savedMap = 'mountain';
try { savedMap = localStorage.getItem('mp-map') || 'mountain'; } catch (e) { /* default */ }
buildWorld(THEMES[savedMap] ? savedMap : 'mountain');
menuPark();
camera.fov = 50;

const TRACKS = [
  { id: 'mountain', title: 'Mountain High', accent: '#ff8a5a', desc: 'A sunset descent through the pines, with cliff-edge hairpins, a narrow bridge and a broken one for the brave.' },
  { id: 'beach', title: "Pirate's Pass", accent: '#ffd56a', desc: 'A sun-soaked coastal run past the pirate bay, with sandy shortcuts and a narrow track through the palms.' },
  { id: 'city', title: 'Midnight Drifters', accent: '#2ef2ff', desc: 'Neon streets after dark: a tight back alley, traffic barriers and a bus jump if you dare.' },
  { id: 'construction', title: 'Construction Site', accent: '#ffc21a', desc: 'Dust, cranes and cones, with a giant jump off a steel causeway that only the fastest clear.' },
  { id: 'atlantis', title: 'Atlantis', accent: '#3ad8e8', desc: 'Race the sunken city through coral, kelp and ruined temples. Jumps float a little longer down here.' },
]
const menu = initMenu({
  isTouch, audio, fmt, skins: SKINS, tracks: TRACKS,
  carStats: (id) => { const st = SKINS.find((k) => k.id === id).stats; let v = 0, t = 0; while (v < 27.78) { v += (17 * (1 - v / st.top) + 2.5) * st.accel * 0.005; t += 0.005; } return { top: Math.round(st.top * 3.6), nitroTop: Math.round(st.top * (1 + 0.2 * st.boost) * 3.6), zeroTo100: t, handling: st.handling, grip: st.grip }; },
  getSkin: () => skinId,
  lockLabel: (id) => questLabel(id),
  previewSkin(id, dir = 0) { applySkin(id); if (menuMode === 'garage') { body.rotation.y = garRot; spinV = dir * 5; popT = 0.28; } },
  commitSkin(id) { skinId = id; try { localStorage.setItem('mp-skin', id); } catch (e) { /* ignore */ } applySkin(); },
  getMap: () => mapId,
  previewTrack: (id) => fadeThrough(() => { buildWorld(id); menuPark(); music.play(id); music.level(0.55); }),
  startRace() {
    try { localStorage.setItem('mp-map', mapId); } catch (e) { /* ignore */ }
    fadeThrough(() => { menu.close(); body.scale.setScalar(1); body.rotation.y = 0; view = settings.camera; camera.fov = 72; reset(); });
  },
  records: () => TRACKS.map((t) => { const b = bestTime(t.id); return { id: t.id, title: t.title, best: b, medal: medalFor(t.id, b), targets: MEDAL_TIMES[t.id], won: hasWon(t.id) }; }),
  settings: {
    get: (k) => (k === 'music' ? (music.enabled ? 'on' : 'off') : settings[k]),
    set(k, v) {
      if (k === 'music') { if ((v === 'on') !== music.enabled) toggleMusic(); return; }
      settings[k] = v;
      try { localStorage.setItem('mp-settings', JSON.stringify(settings)); } catch (e) { /* ignore */ }
      applySettings();
    },
  },
  setMode(m) { if (m === 'garage' && menuMode !== 'garage') garRot = body.rotation.y; menuMode = m; },
  onStart() { audio.init(); applySettings(); music.play(mapId); music.level(0.55); },
});
frame();
// test hook: advance simulation deterministically
Object.defineProperty(window, '__g', { get: () => ({ player, track, ais }) });
window.__sim = (n, k = {}) => { Object.assign(keys, k); for (let i = 0; i < n; i++) update(1 / 60); return { state, s: player.s, lat: player.lat, v: player.speed * 3.6, ai: ais.map((a) => [a.s, a.lat, a.speed * 3.6]), t: raceTime }; };
