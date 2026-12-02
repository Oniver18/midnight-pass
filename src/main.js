// =============================================================================
// main.js: the heart of the game. Everything starts here.
// =============================================================================
// index.html loads this file. It:
//   1. creates the 3D renderer, camera and sound
//   2. builds the world for the chosen track (road, scenery, cars, props)
//   3. listens for keyboard / touch input
//   4. runs the GAME LOOP: about 60 times a second it calls update() to move
//      everything a tiny step forward, then draws a new picture
//   5. connects the menus (menu.js) to the actual game
//
// The game is always in one of four STATES:
//   'menu'      you're in the menus; the camera slowly circles your car
//   'countdown' 3-2-1 at the start line (rev the engine for a good launch!)
//   'racing'    the race is on
//   'finished'  you crossed the line; results appear after a short delay
//
// Helpful words:
//   dt   "delta time": seconds since the last frame (about 0.016)
//   s    distance along the track in metres
//   lat  sideways distance from the centre of the road
//
// Read top to bottom: setup, world building, input, race flow, the game
// loop, then the menu wiring at the very end.
// =============================================================================
import * as THREE from 'three';
import { buildTrack, wrap } from './track.js';
import { THEMES, TRACK_LIST } from './themes.js';
import { buildPeople } from './people.js';
import { SKINS } from './skins.js';
import { initMenu } from './menu.js';
import { MEDAL_TIMES, medalFor, bestTime, ghostFor, isUnlocked, recordFinish, hasWon, questLabel, setFlag, fmt } from './progress.js';
import { buildScenery } from './scenery.js';
import { Player, AICar, makeCockpit, makeCarMesh } from './cars.js';
import { GameAudio } from './audio.js';
import { Music } from './music.js';
import { createFx, makeFlames, confetti, makeBubble } from './fx.js';
import { RIVALS, RIVAL_LINES, RIVAL_VOICE_PITCH, resultQuotes, pickRandom } from './rivals.js';
import {
  buildPickups, updatePickups, resetPickups,
  buildObstacles, smashObstacles, updateDebris, resetObstacles,
  buildBoostPads, updateBoostPads, buildMotes, updateMotes,
} from './props.js';

// =============================================================================
// 1. SETUP: renderer, camera, sound
// =============================================================================

// The renderer draws the 3D scene onto a <canvas> that fills the page.
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
document.body.prepend(renderer.domElement);

// 72 = field of view in degrees. 0.05 and 9000 = nearest and farthest things it can see.
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 9000);
const COCKPIT_CAM = new THREE.Vector3(0, 1.2, -0.1); // driver's eye position inside the car
const audio = new GameAudio();
const music = new Music(audio);

const MAX_NITRO = 3;

// =============================================================================
// 2. GAME STATE: every variable that changes while you play
// =============================================================================

// --- the current world (rebuilt whenever you pick a different track)
let mapId = null;     // which track is loaded, e.g. 'mountain'
let scene, track, sky, sceneryUpdate, people;
let player, cockpit, body, ais, racers;  // racers = [player, ...ais]
let fx, flames, ghostMesh, motes;
let pickups = [], obstacles = [], debris = [], pads = [];

// --- the current race
let state = 'menu';
let countdown = 0, lastBeep = 0, raceTime = 0, finishTimer = 0;
let nitro = 0;          // nitro charges you hold (0..3)
let boostT = 0;         // seconds of boost left (nitro, pads, near misses)
let driftCharge = 0;    // fills up while drifting; at 1 you get a nitro
let airT = 0, wasAir = false;   // time spent in the air (for "BIG AIR!")
let stuckT = 0, resetReq = false;
let won = false, slowMo = false;
let raceStats = { pickups: 0, drift: 0, near: 0 };  // counted for quests
let raceUnlocks = [], clearedJumps = new Set();
let lastResult = null;  // what recordFinish() said (new best? medal?)

// --- ghost car: a see-through replay of your best run
let ghostRun = null;    // the saved best run we're replaying
let rec = [], recT = 0; // this run, being recorded 10 times a second

// --- camera
let view = 'cockpit';   // 'cockpit' or 'chase'
let lookBack = false, chaseYaw = 0, shake = 0, victorySpin = 0;
let paused = false;

// --- menu backdrop camera
let menuMode = 'main', menuT = 0, orbitA = 0.6, flyS = 0, garRot = 0, spinV = 0, popT = 0;

// --- your car
let skinId = 'classic';
try { skinId = localStorage.getItem('mp-skin') || 'classic'; } catch (e) { /* storage unavailable */ }
if (!isUnlocked(skinId)) skinId = 'classic';

const bubbles = {};    // speech bubbles for each rival, by name
const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3(), tmpL = new THREE.Vector3(); // reused to avoid making garbage every frame

// =============================================================================
// 3. HUD helpers (the on-screen text: position, time, speed, nitro...)
// =============================================================================
const $ = (id) => document.getElementById(id);
const hud = {
  pos: $('pos'), time: $('time'), speed: $('speed'), slip: $('slip'), cd: $('countdown'), progress: $('progress'),
  rear: $('rear'), delta: $('delta'), nitro: $('nitro'), msg: $('msg'), rev: $('rev'), revFill: $('revFill'),
};
let dots = [];          // one dot per racer on the progress bar
let lastLegend = '';
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][n] || 'th'); // 1 -> "1st"

/** Pop up a big message in the middle of the screen ("NITRO!", "BOOST!"...). */
function flash(text) {
  hud.msg.textContent = text;
  hud.msg.classList.remove('show');
  void hud.msg.offsetWidth; // forces the browser to restart the CSS animation
  hud.msg.classList.add('show');
}

// =============================================================================
// 4. BUILDING THE WORLD for a track
// =============================================================================

// Free the GPU memory used by the old scene before building a new one.
function disposeScene(sc) {
  sc.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); }
  });
}

function buildWorld(id) {
  if (scene) disposeScene(scene);
  mapId = id;
  const theme = THEMES[id];
  scene = new THREE.Scene();

  // road, sky + decorations, crowds
  track = buildTrack(scene, theme);
  ({ sky, update: sceneryUpdate } = buildScenery(scene, track, theme));
  people = buildPeople(scene, track, theme);

  // the player's car (the camera rides along inside it)
  player = new Player(track);
  body = null;
  scene.add(player.group);
  player.group.add(camera);
  applySkin();
  if (theme.decor === 'city') { // headlights for the night track
    const lamp = new THREE.SpotLight('#fff2d8', 5, 110, 0.55, 0.6, 0);
    lamp.position.set(0, 0.8, 2);
    lamp.target.position.set(0, 0, 30);
    player.group.add(lamp, lamp.target);
  }

  // ghost car: same shape, but see-through
  ghostMesh = makeCarMesh('#9fe8ff', false);
  ghostMesh.traverse((o) => { if (o.material) o.material = new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.28, depthWrite: false }); });
  ghostMesh.visible = false;
  scene.add(ghostMesh);

  // effects
  fx?.dispose();
  fx = createFx(scene, camera);
  flames = makeFlames();
  player.group.add(flames);

  // things on the road (see props.js)
  pickups = buildPickups(scene, track);
  motes = buildMotes(scene, id);
  obstacles = buildObstacles(scene, track, id);
  pads = buildBoostPads(scene, track);

  // rivals
  ais = RIVALS.map((c) => new AICar(track, c));
  ais.forEach((a) => scene.add(a.mesh));
  racers = [player, ...ais];

  // progress-bar dots, one per racer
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

// Swap the player's car model and cockpit colour (and its driving stats).
function applySkin(id = skinId) {
  const skin = SKINS.find((s) => s.id === id) || SKINS[0];
  if (body) { player.group.remove(body); player.group.remove(cockpit.group); }
  cockpit = makeCockpit(skin.color);
  body = skin.build(); // the outside of the car: seen in chase / rear views
  body.userData.rearY = skin.rearY ?? 1.45;
  player.stats = skin.stats;
  player.group.add(cockpit.group, body);
}

// Line everyone up on the starting grid.
function placeGrid() {
  const s0 = track.startS;
  ais[0].reset(s0 + 9, -2.6);
  ais[1].reset(s0 + 9, 2.6);
  player.reset(s0, 0);
  chaseYaw = player.heading;
}

// =============================================================================
// 5. INPUT: keyboard and touch buttons
// =============================================================================

// `keys` holds what's being pressed right now, e.g. { up: true, left: false }
const keys = {};
const KEY_MAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hb', // hb = handbrake
};
addEventListener('keydown', (e) => { if (KEY_MAP[e.code]) { keys[KEY_MAP[e.code]] = true; e.preventDefault(); } });
addEventListener('keyup', (e) => { if (KEY_MAP[e.code]) keys[KEY_MAP[e.code]] = false; });

// one-press actions
addEventListener('keydown', (e) => {
  if (e.code === 'KeyQ' && !e.repeat) view = view === 'cockpit' ? 'chase' : 'cockpit';
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') lookBack = true;
  if ((e.code === 'KeyP' || (e.code === 'Escape' && state !== 'menu')) && !e.repeat) setPaused(!paused);
  if ((e.code === 'KeyN' || e.code === 'KeyE') && !e.repeat) fireNitro();
  if (e.code === 'KeyR' && !e.repeat && state === 'racing') resetReq = true;
  if (e.code === 'KeyM' && !e.repeat) toggleMusic();
});
addEventListener('keyup', (e) => { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') lookBack = false; });

// auto-pause when you switch tabs or windows
addEventListener('blur', () => { for (const k in keys) keys[k] = false; lookBack = false; setPaused(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

// Touch controls (only shown on phones / tablets). Each button has data-k="up" etc. in index.html.
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) {
  document.body.classList.add('touch');
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); // a bit lower resolution keeps phones smooth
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

function fireNitro() {
  if (state !== 'racing' || player.finished || nitro <= 0 || boostT > 0) return;
  nitro--;
  boostT = 2.2;
  audio.whoosh();
  flash('NITRO!');
}

// =============================================================================
// 6. RACE FLOW: start, pause, back to menu, results
// =============================================================================

// Give each rival a speech bubble (once), with a little voice blip.
function ensureBubble(a) {
  if (bubbles[a.name]) return;
  const b = makeBubble(a.color), say = b.say, pitch = RIVAL_VOICE_PITCH[a.name];
  b.say = (txt, secs) => { audio.blip(pitch); say(txt, secs); };
  bubbles[a.name] = b;
}

/** Start (or restart) a race on the current track. */
function reset() {
  audio.fading = false;
  placeGrid();
  raceTime = 0; finishTimer = 0; shake = 0;
  music.play(mapId);
  rec = []; recT = 0; ghostRun = ghostFor(mapId); ghostMesh.visible = false; lastResult = null;
  nitro = 0; boostT = 0; airT = 0; won = false; victorySpin = 0;
  driftCharge = 0; raceStats = { pickups: 0, drift: 0, near: 0 }; raceUnlocks = []; clearedJumps = new Set(); slowMo = false;
  resetObstacles(obstacles, debris, scene);
  stuckT = 0;
  resetPickups(pickups);
  for (const a of ais) {
    a.wasAhead = a.s > player.s;
    a.cool = 0;
    ensureBubble(a);
    bubbles[a.name].clear();
  }
  countdown = 3.999; lastBeep = 4; player.launch = 0;
  state = 'countdown';
  $('results').classList.add('hidden');
  hud.cd.textContent = '';
}

// Park the car on the road behind the grid, as the menu backdrop.
function menuPark() {
  placeGrid();
  player.reset(track.startS - 22, 0);
  flyS = track.startS - 30;
}

// Fade to black, run fn() (e.g. load a new track), then fade back in.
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

function setPaused(p) {
  const canPause = state === 'countdown' || state === 'racing' || (state === 'finished' && $('results').classList.contains('hidden'));
  if (p && !canPause) return;
  paused = p;
  for (const k in keys) keys[k] = false;
  $('pause').classList.toggle('hidden', !paused);
  audio.setPaused(paused);
}

function toggleMusic() {
  const on = music.toggle();
  if (state === 'menu') music.level(0.55);
  $('musicBtn').textContent = `MUSIC: ${on ? 'ON' : 'OFF'}`;
}

// buttons on the pause and results panels
$('pauseMenuBtn').onclick = () => toMenu('main');
$('resultsMenuBtn').onclick = () => toMenu('track');
$('restartBtn').onclick = () => { audio.init(); reset(); };
$('resumeBtn').onclick = () => setPaused(false);
$('pauseRestartBtn').onclick = () => { setPaused(false); reset(); };
$('musicBtn').textContent = `MUSIC: ${music.enabled ? 'ON' : 'OFF'}`;
$('musicBtn').onclick = toggleMusic;

// menu sounds: tick on hover, click on press (not the on-screen driving buttons)
document.addEventListener('click', (e) => { if (e.target.closest('.panel button')) audio.click(); });
document.addEventListener('pointerover', (e) => { const b = e.target.closest?.('.skinBtn, .trackBtn, .panel button'); if (b && !b.contains(e.relatedTarget)) audio.hover(); });

/** Fill in and show the results panel. */
function showResults() {
  // racers who haven't finished get an estimated time (marked with *)
  const rows = racers
    .map((r) => ({ r, t: r.finished ? r.time : raceTime + (track.finishS - r.s) / Math.max(r.speed, 25), est: !r.finished }))
    .sort((a, b) => a.t - b.t);
  const place = rows.findIndex((x) => x.r === player) + 1;
  $('resTitle').textContent = place === 1 ? 'VICTORY' : `${ord(place).toUpperCase()} PLACE`;
  $('resTable').innerHTML = rows.map((x, i) =>
    `<tr class="${x.r.isPlayer ? 'me' : ''}"><td>${ord(i + 1)}</td><td style="color:${x.r.color}">${x.r.name}</td><td>${fmt(x.t)}${x.est ? ' *' : ''}</td></tr>`).join('');

  const x = lastResult, lines = [];
  if (x) {
    const [gold, silver, bronze] = MEDAL_TIMES[mapId];
    if (x.medal) lines.push(`<div class="earned"><i class="medal ${x.medal}"></i>${x.medal.toUpperCase()} MEDAL${x.medalUp ? ' — NEW!' : ''}</div>`);
    else lines.push(`<div class="earned">No medal yet — bronze is ${fmt(bronze)}</div>`);
    lines.push(x.newBest ? `<div class="newbest">NEW BEST TIME${x.prev != null ? ` (was ${fmt(x.prev)})` : ''}</div>` : `<div>Best time ${fmt(x.prev)}</div>`);
    lines.push(`<div class="targets"><i class="medal gold"></i>${fmt(gold)} <i class="medal silver"></i>${fmt(silver)} <i class="medal bronze"></i>${fmt(bronze)}</div>`);
    for (const id of x.unlocked) lines.push(`<div class="unlock">\u{1F513} ${THEMES[id] ? `NEW TRACK UNLOCKED: ${THEMES[id].title}` : `NEW CAR UNLOCKED: ${SKINS.find((k) => k.id === id).name.toUpperCase()}`}</div>`);
  }
  const beatAtlas = rows.findIndex((r) => r.r.name === 'ATLAS') + 1 > place;
  const quotes = resultQuotes(place === 1, beatAtlas);
  lines.push(`<div class="quotes"><span class="q" style="--c:${ais[1].color}">ATLAS: ${quotes.ATLAS}</span><span class="q" style="--c:${ais[0].color}">VIPER: ${quotes.VIPER}</span></div>`);
  $('resExtra').innerHTML = lines.join('');
  if (x) audio.fanfare(x.unlocked.length ? 2 : x.medal === 'gold' ? 2 : x.medal === 'silver' ? 1 : 0);
  $('results').classList.remove('hidden');
}

// =============================================================================
// 7. THE GAME LOOP
// =============================================================================
// frame() runs once per screen refresh. requestAnimationFrame asks the
// browser to call it again next time, which keeps the loop going forever.
const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  // cap dt so a slow frame can't make cars jump through walls; slow-mo on the giant jump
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
  sky.position.copy(camera.getWorldPosition(new THREE.Vector3())); // the sky dome follows the camera
  renderer.render(scene, camera);
}

/** One step of the race. Each line below is a small function further down. */
function update(dt) {
  updateCountdown(dt);
  const racing = state === 'racing' || state === 'finished';
  if (racing) raceTime += dt;
  if (racing && raceTime > 0.9 && hud.cd.textContent === 'GO!') hud.cd.textContent = '';

  // --- move the cars
  const slips = racers.map(slipstreamFor);
  const inp = driverInput(racing);
  const boost = boostT > 0 ? 1 : 0;
  boostT = Math.max(0, boostT - dt);
  player.update(dt, inp, slips[0], !racing, boost);
  if (player.launch && racing) { player.speed = Math.max(player.speed, player.launch); player.launch = 0; }
  const revAmt = updateLaunchRevs();
  flames.visible = (!!boost || (state === 'countdown' && audio.limiter)) && (view !== 'cockpit' || lookBack);
  flames.scale.setScalar(0.85 + Math.random() * 0.3); // flicker
  if (racing) ais.forEach((a, i) => a.update(dt, racers, player, slips[i + 1]));
  else ais.forEach((a) => a.place());

  // --- crashes, props and bonuses
  const hit = handleCarCollisions();
  handleScrapesAndWipeouts(dt);
  updateProps(dt, racing);
  handleStuck(dt, racing);
  handleDrift(dt, racing);
  handleNearMisses(racing);
  handleJumps(racing);
  handleRivalChatter(dt, racing);
  if (hit > 1.5) { audio.impact(hit); shake = Math.min(1, shake + hit * 0.08); }
  player.constrain();
  player.place(-1);

  // --- finish line, ghost, camera, sound, HUD
  handleFinish(dt, racing);
  updateGhost(racing);
  updateCamera(dt, boost, revAmt);
  audio.update(player, state === 'countdown' ? !!keys.up : !!inp.up, ais, dt, people.cheer || 0, racing ? slips[0] : 0);
  for (const a of ais) bubbles[a.name].update(a.mesh, camera);
  updateHud(slips, racing, boost);
}

// --- countdown: beeps on 3, 2, 1 and a launch bonus on GO ---------------------
function updateCountdown(dt) {
  if (state !== 'countdown') return;
  countdown -= dt;
  const n = Math.ceil(countdown);
  if (n < lastBeep) { lastBeep = n; if (n > 0) { audio.beep(440); hud.cd.textContent = n; } }
  if (countdown <= 0) {
    // launch: revs in the green zone give a boost, hitting the rev limiter gives wheelspin
    const rv = audio.rev || 0;
    if (audio.limT > 0 || rv > 6500) { player.launch = 2; flash('WHEELSPIN!'); }
    else if (rv >= 4800) { player.launch = 7.5; flash('PERFECT LAUNCH!'); }
    hud.rev.classList.remove('show');
    state = 'racing';
    audio.beep(880, 0.45);
    audio.roar(0.8);
    hud.cd.textContent = 'GO!';
    setTimeout(() => { if (state === 'racing') hud.cd.textContent = ''; }, 900);
  }
}

// During the countdown the car rocks on its springs and the rev meter shows. Returns 0..1 rev amount.
function updateLaunchRevs() {
  const revAmt = state === 'countdown' ? Math.max(0, ((audio.rev || 950) - 950) / 6050) : 0;
  player.group.rotation.z = revAmt ? Math.sin(performance.now() / 1000 * 38) * 0.006 * revAmt - revAmt * 0.01 : 0;
  if (state === 'countdown') {
    if (!player.launch) player.group.rotation.x = -revAmt * 0.025; // nose lifts under torque
    hud.rev.classList.add('show');
    hud.revFill.style.width = `${Math.round(revAmt * 100)}%`;
    hud.rev.classList.toggle('green', (audio.rev || 0) >= 4800 && (audio.rev || 0) <= 6500);
    hud.rev.classList.toggle('red', !!audio.limiter);
  }
  return revAmt;
}

// What the player's car should do this frame.
function driverInput(racing) {
  if (player.finished) { // autopilot after the finish: hold the lane and coast to a stop
    const target = track.headingAt(player.s + 15);
    const e = Math.atan2(Math.sin(target - player.heading), Math.cos(target - player.heading)) + player.lat * 0.05;
    return { coast: true, left: e > 0.03, right: e < -0.03 };
  }
  return racing ? keys : { left: keys.left, right: keys.right }; // no throttle before GO
}

// Slipstream: driving close behind another car = less air resistance = more speed. Returns 0..1.
function slipstreamFor(follower) {
  let b = 0;
  for (const leader of racers) {
    if (leader === follower) continue;
    const ds = leader.s - follower.s;
    if (ds > 4 && ds < 28 && Math.abs(leader.lat - follower.lat) < 2.2) b = Math.max(b, ds < 20 ? 1 : 1 - (ds - 20) / 8); // full tow up to 20 m back
  }
  return follower.speed > 15 ? b : 0;
}

// --- car vs car -----------------------------------------------------------------

// Push two cars apart if they overlap. Returns how hard they hit (0 = no contact).
// Cars are treated as boxes about 4.3 m long and 1.95 m wide.
function collide(a, b) {
  const ds = b.s - a.s, dl = b.lat - a.lat;
  if (Math.abs(ds) > 4.3 || Math.abs(dl) > 1.95) return 0;
  const penL = 1.95 - Math.abs(dl), penS = 4.3 - Math.abs(ds); // how much they overlap sideways / lengthways
  if (penL < penS * 0.8) { // side-by-side rub: push sideways
    const sg = Math.sign(dl) || 1;
    a.nudge(0, -sg * penL * 0.5); b.nudge(0, sg * penL * 0.5);
    a.speed *= 0.985; b.speed *= 0.985;
    return 2 + Math.abs(a.speed - b.speed) * 0.3;
  }
  // rear-end: the car behind loses speed, the car in front gets a shove
  const front = ds > 0 ? b : a, back = ds > 0 ? a : b;
  const rel = back.speed - front.speed;
  if (rel > 0) { back.speed -= rel * 0.7 + 1; front.speed += rel * 0.3; }
  back.nudge(-penS, 0);
  return Math.max(rel, 2);
}

function handleCarCollisions() {
  let hit = player.impact;
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const h = collide(racers[i], racers[j]);
      if (h && i === 0) { // i === 0 means the player was involved
        hit = Math.max(hit, h);
        const other = racers[j];
        other.closeHit = true;
        const p = track.pointAt((player.s + other.s) / 2, (player.lat + other.lat) / 2);
        fx.emitSparks(p.x, p.y + 0.5, p.z, 0, 0, 10);
        if (h > 3 && other.cool <= 0) { bubbles[other.name].say(pickRandom(RIVAL_LINES[other.name].bump)); other.cool = 4; }
      }
    }
  }
  return hit;
}

// Sparks from scraping barriers, falling off the broken bridge, big crashes, jumps and landings.
function handleScrapesAndWipeouts(dt) {
  if (player.scrape || player.impact > 4) {
    const R = track.R[player.idx], sg = player.scrape || Math.sign(player.lat);
    const vx = Math.sin(player.velAngle) * player.speed, vz = Math.cos(player.velAngle) * player.speed;
    fx.emitSparks(player.x + R.x * sg * 1.0, player.y + 0.35, player.z + R.z * sg * 1.0, vx, vz, player.impact > 4 ? 14 : 3);
  }
  if (player.fell) { // fell off the broken bridge: put back on the road before it
    const zone = player.fell, t0 = player.time;
    player.reset(zone.sa - 25, 0); player.time = t0;
    flash('WIPEOUT!'); audio.crash(); shake = 1; airT = 0;
  }
  if (player.crashed) { fx.emitSparks(player.x, player.y + 1, player.z, 0, 0, 40); flash('WIPEOUT!'); audio.crash(); shake = 1; airT = 0; }
  if (player.air && !wasAir && player.vy > 2) audio.launch();
  wasAir = player.air;
  if (player.landHit > 4) { audio.impact(player.landHit * 0.7); shake = Math.min(1, shake + player.landHit * 0.05); }
  airT = player.air ? airT + dt : (airT > 0.5 && !player.crashed ? (flash('BIG AIR!'), 0) : 0);
}

// --- props: nitro cans, obstacles, boost pads (see props.js) -------------------
function updateProps(dt, racing) {
  const got = updatePickups(pickups, dt, raceTime, player, racing);
  for (let i = 0; i < got; i++) { nitro = Math.min(MAX_NITRO, nitro + 1); raceStats.pickups++; audio.chime(); flash('+1 NITRO'); }

  smashObstacles(obstacles, debris, scene, racers, track, player, (o, ang, sp) => {
    audio.smash();
    fx.emitSparks(o.home.x, o.base + 0.6, o.home.z, Math.sin(ang) * sp * 0.4, Math.cos(ang) * sp * 0.4, 14);
    shake = Math.min(1, shake + 0.18);
    driftCharge = Math.min(0.99, driftCharge + 0.12);
  });
  updateDebris(debris, dt);

  if (updateBoostPads(pads, dt, player, racing && !player.finished)) {
    boostT = Math.max(boostT, 1.5);
    player.speed = Math.max(player.speed, 30);
    audio.whoosh();
    flash('BOOST!');
  }
}

// Never stay stuck: auto-recover after a few seconds of pushing against nothing, or press R.
function handleStuck(dt, racing) {
  stuckT = racing && !player.finished && keys.up && Math.abs(player.speed) < 2 ? stuckT + dt : 0;
  if ((stuckT > 2.5 || resetReq) && racing && !player.finished) {
    const t0 = player.time;
    player.reset(Math.max(track.startS, player.s - 4), 0);
    player.time = t0;
    stuckT = 0;
    flash('BACK ON TRACK');
  }
  resetReq = false;
}

// Drifting (sliding sideways at speed) slowly charges up a nitro.
function handleDrift(dt, racing) {
  if (racing && !player.finished && !player.air && player.slip > 0.22 && Math.abs(player.speed) > 14) {
    driftCharge += dt * 0.34;
    raceStats.drift += dt;
    if (driftCharge >= 1) { driftCharge -= 1; nitro = Math.min(MAX_NITRO, nitro + 1); audio.chime(); flash('DRIFT → +1 NITRO'); }
  }
}

// Near miss: slip past a rival within a car's width without touching = bonus boost.
function handleNearMisses(racing) {
  for (const a of ais) {
    const ds = a.s - player.s, dl = Math.abs(a.lat - player.lat);
    if (Math.abs(ds) < 4.6 && dl > 1.95 && dl < 3.3 && player.speed > 20) a.close = true;
    if (a.close && Math.abs(ds) > 6) { // we've now moved apart: was it a clean pass?
      if (!a.closeHit && racing && !player.finished) {
        raceStats.near++;
        boostT = Math.max(boostT, 1.1);
        driftCharge = Math.min(0.99, driftCharge + 0.25);
        flash('NEAR MISS! +BOOST');
        audio.whoosh();
      }
      a.close = false; a.closeHit = false;
    }
  }
}

// Dangerous jumps: clearing one earns a nitro (and can unlock cars/tracks).
function handleJumps(racing) {
  const zone = track.shortcutAt(player.s, player.lat);
  slowMo = !!(player.air && zone?.jump?.mega && racing);
  if (zone?.jump?.gap && !clearedJumps.has(zone) && !player.air) {
    const pi = track.pathInfo(zone, player.x, player.z);
    if (pi.d < zone.w + 0.5 && pi.along > zone.jump.o1 + 3) { // landed safely on the far side
      clearedJumps.add(zone);
      nitro = Math.min(MAX_NITRO, nitro + 1);
      flash(zone.jump.mega ? 'GIANT JUMP! +1 NITRO' : 'BRIDGE CLEARED! +1 NITRO');
      audio.roar(0.8);
      const flag = zone.jump.mega ? 'mega' : mapId === 'mountain' ? 'bridge' : `gap_${mapId}`;
      raceUnlocks.push(...setFlag(flag));
    }
  }
}

// Rivals say something when you overtake each other.
function handleRivalChatter(dt, racing) {
  for (const a of ais) {
    a.cool -= dt; // cooldown so they don't talk constantly
    const ahead = a.s > player.s;
    const swapped = ahead !== a.wasAhead;
    if (racing && swapped && Math.abs(a.s - player.s) < 12 && Math.abs(a.lat - player.lat) < 5) audio.swish();
    if (racing && !player.finished && swapped && Math.abs(a.s - player.s) < 25 && a.cool <= 0) {
      bubbles[a.name].say(pickRandom(RIVAL_LINES[a.name][ahead ? 'pass' : 'passed']));
      a.cool = a.name === 'VIPER' ? 6 : 9;
    }
    a.wasAhead = ahead;
  }
}

// --- finish line ----------------------------------------------------------------
function handleFinish(dt, racing) {
  for (const r of racers) if (!r.finished && r.s >= track.finishS && racing) { r.finished = true; r.time = raceTime; }
  if (player.finished && state === 'racing') {
    state = 'finished';
    finishTimer = 1.6; // wait a moment before showing results
    const place = racers.filter((r) => r.finished).length;
    audio.finish(place === 1);
    won = place === 1;
    music.level(0.35);
    audio.roar(won ? 1.2 : 0.7);
    if (won) { confetti(); flash('VICTORY!'); }
    lastResult = recordFinish(mapId, player.time, place, rec, raceStats); // saves best time + ghost
    lastResult.unlocked = [...raceUnlocks, ...lastResult.unlocked];
  }
  if (state === 'finished' && finishTimer > 0 && (finishTimer -= dt) <= 0) showResults();
}

// --- ghost car: record this run (10 times a second) and replay the saved best ----
// Each recorded sample is [time, x, y, z, heading, s].
function updateGhost(racing) {
  if (racing && !player.finished && raceTime >= recT) {
    rec.push([+raceTime.toFixed(2), +player.x.toFixed(2), +player.group.position.y.toFixed(2), +player.z.toFixed(2), +player.heading.toFixed(3), +player.s.toFixed(1)]);
    recT += 0.1;
  }
  let delta = null; // seconds ahead (-) or behind (+) your best
  if (ghostRun && ghostRun.length > 1) {
    // find the two samples around "now" and blend between them for smooth movement
    const k = Math.min(ghostRun.length - 2, Math.floor(raceTime * 10)), a = ghostRun[k], b = ghostRun[k + 1];
    const f = Math.max(0, Math.min(1, (raceTime - a[0]) / Math.max(0.01, b[0] - a[0])));
    ghostMesh.visible = racing && raceTime <= ghostRun[ghostRun.length - 1][0] + 1;
    ghostMesh.position.set(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f);
    ghostMesh.rotation.y = a[4] + wrap(b[4] - a[4]) * f;
    if (racing && !player.finished && player.s > track.startS + 20) {
      // when did the ghost reach where I am now? (binary search on distance)
      let lo = 0, hi = ghostRun.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (ghostRun[m][5] < player.s) lo = m + 1; else hi = m; }
      if (ghostRun[lo][5] >= player.s) delta = raceTime - ghostRun[lo][0];
    }
  }
  hud.delta.textContent = delta == null ? '' : `${delta < 0 ? '−' : '+'}${Math.abs(delta).toFixed(2)} vs best`;
  hud.delta.className = 'hud ' + (delta == null ? '' : delta < 0 ? 'ahead' : 'behind');
}

// --- camera: speed makes the view wider and shakier --------------------------------
function updateCamera(dt, boost, revAmt) {
  const v = Math.max(0, player.speed);
  camera.fov = 72 + Math.min(1, v / 62) * 16 + boost * 8;
  camera.updateProjectionMatrix();
  shake = Math.max(0, shake - dt * 2.5);
  const tm = performance.now() / 1000;
  // shake amount: revving, top speed, nitro, off-road bumps and crashes all add some
  const amp = revAmt * 0.006 + (audio.limiter ? 0.004 : 0) + (v / 62) * 0.006 + Math.max(0, v - 48) / 14 * 0.012
    + boost * 0.01 + (player.offroad ? 0.025 * Math.min(1, v / 15) : 0) + shake * 0.06;
  fx.update(dt, Math.min(1, Math.max(0, (v - 42) / 20) * 0.8 + boost * 0.5));
  const sx = Math.sin(tm * 37) * amp, sy = Math.sin(tm * 43 + 1) * amp;
  const spinning = won && state === 'finished';
  const inCockpit = view === 'cockpit' && !lookBack && !spinning;
  cockpit.group.visible = inCockpit;
  body.visible = !inCockpit;
  chaseYaw += wrap(player.heading - chaseYaw) * Math.min(1, dt * 5); // chase camera swings round smoothly
  // (camera positions are relative to the car, because the camera is attached to it)
  if (spinning) { // victory: camera circles the car
    victorySpin += dt * 0.7;
    camera.position.set(Math.sin(victorySpin) * 7, 2.6, Math.cos(victorySpin) * 7);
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
  } else { // cockpit
    camera.position.set(COCKPIT_CAM.x + sx, COCKPIT_CAM.y + sy, COCKPIT_CAM.z);
    camera.rotation.set(Math.sin(tm * 29) * amp * 0.5 - 0.01, Math.PI, player.steer * 0.025 * Math.min(1, v / 20));
  }
  hud.rear.style.opacity = lookBack ? 1 : 0;
  // steering wheel and speedometer needle inside the cockpit
  cockpit.wheel.rotation.z = -player.steer * 1.9;
  cockpit.needle.rotation.z = 0.75 * Math.PI - (state === 'countdown' ? revAmt * 0.9 : Math.min(1, (v * 3.6) / 260)) * 1.5 * Math.PI;
}

// --- HUD text ---------------------------------------------------------------------
function updateHud(slips, racing, boost) {
  hud.nitro.innerHTML = `NITRO <b>${'<i class="on"></i>'.repeat(nitro)}${'<i></i>'.repeat(MAX_NITRO - nitro)}</b><span class="dc"><i style="width:${Math.round(driftCharge * 100)}%"></i></span>`;
  hud.nitro.classList.toggle('firing', boost > 0);

  // race position: finished racers first (by time), then whoever is furthest along
  const key = (r) => (r.finished ? 1e7 - r.time : r.s);
  const order = [...racers].sort((a, b) => key(b) - key(a));
  const place = order.indexOf(player) + 1;
  hud.pos.innerHTML = `${ord(place)}<small> / 3</small>`;
  const legendKey = order.map((r) => r.name).join();
  if (legendKey !== lastLegend) { // only rebuild the name list when the order changes
    lastLegend = legendKey;
    $('legend').innerHTML = order.map((r, i) => `<span style="color:${r.color}">${i + 1}. ${r.name}</span>`).join('');
  }
  hud.time.textContent = fmt(raceTime);
  hud.speed.innerHTML = `${Math.round(Math.abs(player.speed) * 3.6)}<small>KM/H</small>`; // m/s -> km/h
  hud.slip.style.opacity = slips[0] > 0.05 && racing ? 1 : 0;
  const len = track.finishS - track.startS;
  racers.forEach((r, i) => { dots[i].style.left = `${Math.max(0, Math.min(100, ((r.s - track.startS) / len) * 100))}%`; });
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// =============================================================================
// 8. SETTINGS (saved in the browser so they're remembered next time)
// =============================================================================
const settings = { volume: '0.7', camera: 'cockpit', quality: 'high' };
try { Object.assign(settings, JSON.parse(localStorage.getItem('mp-settings') || '{}')); } catch (e) { /* use defaults */ }
function applySettings() {
  if (audio.master) audio.master.gain.value = 0.55 * (+settings.volume / 0.7);
  renderer.setPixelRatio(Math.min(devicePixelRatio, settings.quality === 'low' ? 0.85 : isTouch ? 1.25 : 1.5));
  renderer.setSize(innerWidth, innerHeight);
}
applySettings();

// =============================================================================
// 9. MENU CAMERA: orbit the parked car, garage turntable, track fly-over
// =============================================================================
function menuCam(dt) {
  menuT += dt;
  const portrait = innerHeight > innerWidth * 1.05;
  cockpit.group.visible = false; body.visible = true; flames.visible = false; ghostMesh.visible = false;
  updateMotes(motes, dt, player);
  popT = Math.max(0, popT - dt);
  body.scale.setScalar(1 - Math.sin(Math.min(1, popT / 0.28) * Math.PI) * 0.12); // little "pop" when you change car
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
    if (garage) { spinV *= Math.exp(-dt * 4); garRot += dt * (0.45 + spinV); body.rotation.y = garRot; } // turntable
    else { orbitA += dt * 0.09; body.rotation.y += wrap(0 - body.rotation.y) * Math.min(1, dt * 3); garRot = body.rotation.y; } // slow orbit
    const short = !portrait && innerHeight < 540; // landscape phones: lift the car above the info panel
    const a = garage ? 0.85 : orbitA;
    const R = garage ? (portrait ? 9.5 : short ? 8 : 6.6) : (portrait ? 11 : 8.2);
    const h = garage ? 1.5 : 2.3;
    camera.position.set(Math.sin(a) * R, h + Math.sin(menuT * 0.35) * 0.12, Math.cos(a) * R);
    tmpL.set(0, garage ? (portrait ? -0.9 : short ? -0.9 : 0.15) : (portrait ? -1.9 : 0.8), 0);
    if (!garage && !portrait) { // frame the car to the right of the menu
      const fx = -camera.position.x, fz = -camera.position.z, n = Math.hypot(fx, fz);
      tmpL.x += (fz / n) * 2.4; tmpL.z -= (fx / n) * 2.4;
    }
    camera.lookAt(player.group.localToWorld(tmpL));
    fov = garage ? (portrait ? 58 : 44) : (portrait ? 62 : 50);
  }
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); // ease towards the target zoom
  camera.updateProjectionMatrix();
}

// =============================================================================
// 10. START-UP: load the last track you played and connect the menus
// =============================================================================
let savedMap = 'mountain';
try { savedMap = localStorage.getItem('mp-map') || 'mountain'; } catch (e) { /* default */ }
buildWorld(THEMES[savedMap] ? savedMap : 'mountain');
menuPark();
camera.fov = 50;

// Estimate a car's stats for the garage screen (top speed, 0-100 km/h time...).
function carStats(id) {
  const st = SKINS.find((k) => k.id === id).stats;
  let v = 0, t = 0;
  while (v < 27.78) { v += (17 * (1 - v / st.top) + 2.5) * st.accel * 0.005; t += 0.005; } // 27.78 m/s = 100 km/h
  return { top: Math.round(st.top * 3.6), nitroTop: Math.round(st.top * (1 + 0.2 * st.boost) * 3.6), zeroTo100: t, handling: st.handling, grip: st.grip };
}

// menu.js only handles buttons and screens. These functions let it control the game.
const menu = initMenu({
  isTouch, audio, fmt, skins: SKINS, tracks: TRACK_LIST, carStats,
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
  records: () => TRACK_LIST.map((t) => { const b = bestTime(t.id); return { id: t.id, title: t.title, best: b, medal: medalFor(t.id, b), targets: MEDAL_TIMES[t.id], won: hasWon(t.id) }; }),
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

frame(); // start the game loop!

// Test hooks (for automated testing, not used by the game itself):
//   window.__g          gives { player, track, ais }
//   window.__sim(n, k)  runs n frames with keys k held, e.g. __sim(60, { up: true })
Object.defineProperty(window, '__g', { get: () => ({ player, track, ais }) });
window.__sim = (n, k = {}) => { Object.assign(keys, k); for (let i = 0; i < n; i++) update(1 / 60); return { state, s: player.s, lat: player.lat, v: player.speed * 3.6, ai: ais.map((a) => [a.s, a.lat, a.speed * 3.6]), t: raceTime }; };
