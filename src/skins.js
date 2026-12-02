// =============================================================================
// skins.js: all the cars you can drive
// =============================================================================
// SKINS is the list of player cars. Each entry has:
//   id, name, color     what it's called and its main colour
//   stats               how it drives (read by the Player class in cars.js):
//                         top = top speed, accel, handling, grip, boost
//   build()             makes the 3D model out of simple shapes
//
// Most cars are unlocked by quests (see QUESTS in progress.js).
// Want to add your own car? Copy one of the build functions below, give it
// a new id, add it to SKINS, and (optionally) a quest in progress.js.
// =============================================================================
import * as THREE from 'three';
import { extrudeProfile, makeCarMesh } from './cars.js';

// Player car skins. Each build() returns a Group facing +Z with wheels on y = 0.
// Optional userData.animate(t, speed) is called every frame (wolf tail).

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

function wheels(g, xs = 0.86, zs = 1.4, r = 0.36, w = 0.3) {
  const geo = new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2), mat = lam('#131117');
  for (const x of [xs, -xs]) for (const z of [zs, -zs]) g.add(mesh(geo, mat, x, r, z));
}

function lights(g, z, y, x = 0.6) {
  const tail = new THREE.MeshBasicMaterial({ color: '#ff1e3c' }), head = new THREE.MeshBasicMaterial({ color: '#fff3c8' });
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.1, 0.06), tail, s * x, y, -z));
    g.add(mesh(new THREE.BoxGeometry(0.42, 0.09, 0.06), head, s * x, y - 0.1, z));
  }
}

function sports() {
  const g = new THREE.Group();
  const paint = lam('#ffc21a'), glass = lam('#1e1a2a'), black = lam('#141218');
  g.add(new THREE.Mesh(extrudeProfile([[-2.3, 0.18], [2.45, 0.2], [2.4, 0.42], [0.9, 0.62], [-1.5, 0.68], [-2.3, 0.6]], 2.05), paint));
  g.add(new THREE.Mesh(extrudeProfile([[-1.5, 0.64], [0.75, 0.62], [-0.15, 0.95], [-0.95, 0.95]], 1.45), glass));
  g.add(mesh(new THREE.BoxGeometry(0.32, 0.02, 4.7), black, 0.25, 0.66, 0), mesh(new THREE.BoxGeometry(0.32, 0.02, 4.7), black, -0.25, 0.66, 0));
  g.add(mesh(new THREE.BoxGeometry(2.1, 0.06, 0.45), black, 0, 1.0, -2.05));
  for (const s of [-0.7, 0.7]) g.add(mesh(new THREE.BoxGeometry(0.06, 0.35, 0.12), black, s, 0.8, -2.05));
  wheels(g, 0.92, 1.45, 0.33, 0.38);
  lights(g, 2.33, 0.52, 0.65);
  return g;
}

function pickle() {
  const g = new THREE.Group();
  const green = lam('#5f9e3a'), dark = lam('#3f7424');
  const bodyGeo = new THREE.CapsuleGeometry(0.85, 2.9, 6, 10).rotateX(Math.PI / 2);
  const p = bodyGeo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.05 * p.getZ(i) ** 2 * 0.12); // gentle banana curve
  g.add(mesh(bodyGeo, green, 0, 1.05, 0));
  const bump = new THREE.SphereGeometry(0.12, 5, 4);
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 46; k++) {
    const a = rnd() * Math.PI * 2, z = (rnd() - 0.5) * 3.6;
    g.add(mesh(bump, dark, Math.cos(a) * 0.84, 1.05 + Math.sin(a) * 0.84 + 0.006 * z * z, z));
  }
  const white = lam('#ffffff'), black = lam('#111111');
  for (const s of [-1, 1]) { // googly eyes up front
    g.add(mesh(new THREE.SphereGeometry(0.2, 10, 8), white, s * 0.32, 1.55, 2.1));
    g.add(mesh(new THREE.SphereGeometry(0.09, 8, 6), black, s * 0.32, 1.57, 2.28));
  }
  wheels(g, 0.8, 1.35);
  lights(g, 2.25, 0.62, 0.45);
  return g;
}

function tutu() {
  const g = makeCarMesh('#ff7ac4', false);
  const ruffle = (r1, r2, y, color) => {
    const geo = new THREE.CylinderGeometry(r1, r2, 0.32, 28, 1, true);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const a = Math.atan2(p.getZ(i), p.getX(i)); const k = 1 + Math.sin(a * 14) * 0.07; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    const m = mesh(geo, lam(color, { side: THREE.DoubleSide }), 0, y, 0);
    m.scale.set(1, 1, 2.0);
    return m;
  };
  g.add(ruffle(1.0, 1.45, 0.72, '#ffc8e8'), ruffle(0.98, 1.3, 0.86, '#ffffff'));
  const bow = lam('#ff3c9a');
  g.add(mesh(new THREE.ConeGeometry(0.16, 0.3, 4).rotateZ(Math.PI / 2), bow, 0.15, 1.36, -0.3), mesh(new THREE.ConeGeometry(0.16, 0.3, 4).rotateZ(-Math.PI / 2), bow, -0.15, 1.36, -0.3));
  return g;
}

function topHat() {
  const g = makeCarMesh('#2c2438', false);
  const felt = lam('#121014'), band = lam('#c0182c');
  const hat = new THREE.Group();
  hat.add(mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.05, 20), felt, 0, 0.03, 0));
  hat.add(mesh(new THREE.CylinderGeometry(0.46, 0.43, 0.95, 20), felt, 0, 0.52, 0));
  hat.add(mesh(new THREE.CylinderGeometry(0.445, 0.445, 0.16, 20), band, 0, 0.16, 0));
  hat.position.set(0, 1.29, -0.3);
  hat.rotation.z = 0.12;
  g.add(hat);
  const tache = lam('#121014');
  for (const s of [-1, 1]) { // dapper moustache on the grille
    const m = mesh(new THREE.TorusGeometry(0.18, 0.06, 5, 10, Math.PI), tache, s * 0.19, 0.42, 2.27);
    m.rotation.z = s > 0 ? Math.PI : 0;
    g.add(m);
  }
  return g;
}

function wolf() {
  const g = makeCarMesh('#7c8290', false);
  const fur = lam('#5e6470'), pink = lam('#e8a0a8'), white = lam('#f2f2f2');
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.22, 0.5, 4), fur, s * 0.45, 1.5, 0.05);
    ear.rotation.set(-0.15, Math.PI / 4, s * -0.25);
    const inner = mesh(new THREE.ConeGeometry(0.12, 0.32, 4), pink, s * 0.45, 1.46, 0.13);
    inner.rotation.copy(ear.rotation);
    g.add(ear, inner);
  }
  const tail = new THREE.Group(); // pivot at the rear bumper
  tail.position.set(0, 0.85, -2.2);
  const segs = [[0.22, fur], [0.26, fur], [0.24, fur], [0.18, white]];
  segs.forEach(([r, m], k) => {
    const s = mesh(new THREE.SphereGeometry(r, 7, 5), m, 0, 0.15 + k * 0.28, -0.25 - k * 0.22);
    s.scale.set(1, 1.3, 1);
    tail.add(s);
  });
  tail.rotation.x = -0.35;
  g.add(tail);
  g.userData.animate = (t, speed) => {
    tail.rotation.z = Math.sin(t * (4 + Math.abs(speed) * 0.15)) * 0.35;
    tail.rotation.x = -0.35 - Math.min(0.5, Math.abs(speed) * 0.012);
  };
  return g;
}

function pirate() {
  const g = new THREE.Group();
  const wood = lam('#7a4a26'), plank = lam('#5a3418'), black = lam('#141014'), bone = lam('#f2ead8'), sail = lam('#efe6cf', { side: THREE.DoubleSide });
  g.add(new THREE.Mesh(extrudeProfile([[-2.3, 0.32], [1.9, 0.32], [2.6, 1.15], [2.2, 1.12], [-2.15, 1.1], [-2.45, 1.38]], 1.9), wood));
  for (const y of [0.55, 0.8]) for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.02, 0.06, 4.1), plank, s * 0.96, y, 0));
  for (const s of [-1, 1]) for (const z of [-1.2, -0.2, 0.8]) { // portholes
    const ph = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 10).rotateZ(Math.PI / 2), black, s * 0.97, 0.95, z);
    g.add(ph);
  }
  g.add(mesh(new THREE.BoxGeometry(1.9, 0.12, 0.08), plank, 0, 1.2, -2.2)); // stern rail
  const mast = mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 6), plank, 0, 2.35, -0.7);
  const sl = mesh(new THREE.BoxGeometry(1.6, 1.2, 0.05), sail, 0, 2.5, -0.62);
  sl.rotation.x = -0.12;
  const flag = mesh(new THREE.BoxGeometry(0.6, 0.38, 0.03), black, 0.3, 3.45, -0.7);
  g.add(mast, sl, flag, mesh(new THREE.SphereGeometry(0.07, 6, 4), bone, 0.3, 3.47, -0.68));
  // the skull hat: black tricorn on the front deck with a skull badge
  const hat = new THREE.Group();
  const brim = mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.1, 3), black, 0, 0, 0);
  brim.rotation.y = Math.PI / 6;
  const crown = mesh(new THREE.SphereGeometry(0.36, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), black, 0, 0.02, 0);
  crown.scale.y = 1.1;
  hat.add(brim, crown, mesh(new THREE.SphereGeometry(0.11, 8, 6), bone, 0, 0.2, 0.33));
  for (const s of [-1, 1]) hat.add(mesh(new THREE.SphereGeometry(0.03, 5, 4), black, s * 0.04, 0.22, 0.43));
  hat.position.set(0, 1.2, 0.9);
  g.add(hat);
  wheels(g, 0.88, 1.35);
  lights(g, 2.4, 0.55, 0.55);
  return g;
}

function volt() {
  const g = new THREE.Group();
  const paint = lam('#eef1f6'), glass = lam('#1a1c2c'), black = lam('#0e0e14');
  const cyan = new THREE.MeshBasicMaterial({ color: '#2ef2ff' }), red = new THREE.MeshBasicMaterial({ color: '#ff2050' });
  g.add(new THREE.Mesh(extrudeProfile([[-2.3, 0.24], [2.4, 0.24], [2.45, 0.48], [1.25, 0.7], [-1.2, 0.93], [-2.3, 0.8]], 1.95), paint));
  g.add(new THREE.Mesh(extrudeProfile([[-1.6, 0.86], [1.25, 0.68], [0.05, 1.16], [-0.9, 1.18]], 1.5), glass));
  g.add(mesh(new THREE.BoxGeometry(1.9, 0.05, 0.05), cyan, 0, 0.5, 2.44), mesh(new THREE.BoxGeometry(1.9, 0.07, 0.05), red, 0, 0.74, -2.3));
  for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.03, 0.04, 3.9), cyan, s * 0.99, 0.42, 0));
  const glow = mesh(new THREE.PlaneGeometry(2.1, 4.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2ef2ff', transparent: true, opacity: 0.35, depthWrite: false }), 0, 0.03, 0);
  g.add(glow);
  // VR visor strapped across the windscreen
  const vtex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 32;
    const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 128, 0);
    gr.addColorStop(0, '#2ef2ff'); gr.addColorStop(1, '#ff3cc8');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 32);
    x.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 128; i += 8) x.fillRect(i, 14, 4, 4);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const visor = new THREE.Group();
  visor.add(mesh(new THREE.BoxGeometry(1.6, 0.34, 0.36), black, 0, 0, 0));
  visor.add(mesh(new THREE.PlaneGeometry(1.5, 0.24), new THREE.MeshBasicMaterial({ map: vtex }), 0, 0, 0.185));
  const strap = mesh(new THREE.TorusGeometry(0.8, 0.045, 4, 24, Math.PI), black, 0, 0, -0.75);
  strap.rotation.set(Math.PI / 2, 0, 0);
  strap.scale.set(1, 1.0, 1);
  visor.add(strap);
  visor.position.set(0, 1.0, 0.75);
  visor.rotation.x = -0.35;
  g.add(visor);
  const rim = new THREE.TorusGeometry(0.24, 0.03, 4, 14).rotateY(Math.PI / 2);
  for (const x of [0.88, -0.88]) for (const z of [1.42, -1.42]) g.add(mesh(rim, cyan, x * 1.2, 0.34, z));
  wheels(g, 0.88, 1.42, 0.34, 0.32);
  return g;
}

function tractor() {
  const g = new THREE.Group();
  const paint = lam('#f2b21a'), dark = lam('#1a1a1e'), glass = lam('#2a3440'), chrome = lam('#c8ccd4');
  g.add(mesh(new THREE.BoxGeometry(1.5, 0.9, 2.4), paint, 0, 1.15, 0.95));                       // long hood
  g.add(mesh(new THREE.BoxGeometry(1.9, 0.35, 4.2), dark, 0, 0.6, 0.1));                         // chassis
  g.add(mesh(new THREE.BoxGeometry(1.9, 1.5, 1.6), paint, 0, 1.55, -1.1));                       // cab
  g.add(mesh(new THREE.BoxGeometry(1.75, 1.0, 1.5), glass, 0, 1.85, -1.08));                     // cab windows
  g.add(mesh(new THREE.BoxGeometry(2.0, 0.12, 1.75), paint, 0, 2.38, -1.1));                     // roof
  g.add(mesh(new THREE.BoxGeometry(1.6, 0.5, 0.15), chrome, 0, 1.0, 2.18));                      // grille
  const big = new THREE.CylinderGeometry(0.78, 0.78, 0.55, 14).rotateZ(Math.PI / 2), small = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 12).rotateZ(Math.PI / 2);
  for (const x of [1.15, -1.15]) { g.add(mesh(big, dark, x, 0.78, -1.15)); g.add(mesh(small, dark, x * 0.95, 0.45, 1.55)); }
  const hub = new THREE.CylinderGeometry(0.32, 0.32, 0.58, 10).rotateZ(Math.PI / 2);
  for (const x of [1.16, -1.16]) g.add(mesh(hub, paint, x, 0.78, -1.15));
  // the giant twin exhaust stacks
  const stacks = new THREE.Group();
  for (const x of [0.55, -0.55]) {
    stacks.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 3.2, 10), chrome, x, 2.75, 0.55));
    stacks.add(mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.35, 10), dark, x, 4.45, 0.55));
  }
  g.add(stacks);
  const lights = new THREE.MeshBasicMaterial({ color: '#fff3c8' }), tail = new THREE.MeshBasicMaterial({ color: '#ff1e3c' });
  for (const sx of [-1, 1]) { g.add(mesh(new THREE.BoxGeometry(0.3, 0.2, 0.06), lights, sx * 0.55, 1.35, 2.18)); g.add(mesh(new THREE.BoxGeometry(0.3, 0.16, 0.06), tail, sx * 0.75, 0.95, -1.92)); }
  g.userData.animate = (t, speed) => { stacks.position.y = Math.abs(Math.sin(t * (8 + Math.abs(speed) * 0.4))) * 0.04; };
  return g;
}

// surprisingly simple: an egg of a fish on four wheels
function fish() {
  const g = new THREE.Group();
  const scale = lam('#ff8a3c'), fin = lam('#ffd23c', { side: THREE.DoubleSide });
  const body = mesh(new THREE.SphereGeometry(1, 12, 8), scale, 0, 1.05, 0.1);
  body.scale.set(0.95, 0.75, 2.1);
  g.add(body);
  const tailGeo = new THREE.ConeGeometry(0.55, 0.9, 4).rotateX(-Math.PI / 2).scale(0.15, 1.1, 0.9);
  g.add(mesh(tailGeo, fin, 0, 1.1, -2.35));
  const dorsal = mesh(new THREE.ConeGeometry(0.4, 0.9, 3).scale(0.25, 1, 1.4), fin, 0, 1.95, -0.1);
  g.add(dorsal);
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(0.2, 10, 8), lam('#ffffff'), sx * 0.62, 1.3, 1.55));
    g.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), lam('#111111'), sx * 0.72, 1.32, 1.68));
  }
  wheels(g, 0.82, 1.3, 0.34, 0.26);
  return g;
}

export const SKINS = [
  { id: 'classic', stats: { top: 62, accel: 1, handling: 1, grip: 1, boost: 1 }, name: 'Classic', color: '#d0283c', build: () => makeCarMesh('#d0283c', false) },
  { id: 'sports', stats: { top: 65, accel: 1.08, handling: 1.02, grip: 0.9, boost: 1 }, name: 'Stiletto', color: '#ffc21a', build: sports, rearY: 1.25 },
  { id: 'pickle', stats: { top: 59.5, accel: 0.96, handling: 1.15, grip: 1.15, boost: 1.05 }, name: 'Pickle', color: '#5f9e3a', build: pickle, rearY: 2.15 },
  { id: 'tutu', stats: { top: 61, accel: 1.05, handling: 1.2, grip: 0.82, boost: 1 }, name: 'Tutu', color: '#ff7ac4', build: tutu },
  { id: 'tophat', stats: { top: 63.5, accel: 0.95, handling: 0.96, grip: 1.1, boost: 1.05 }, name: 'Top Hat', color: '#2c2438', build: topHat },
  { id: 'wolf', stats: { top: 62.5, accel: 1.14, handling: 1.03, grip: 0.95, boost: 1 }, name: 'Wolf', color: '#7c8290', build: wolf },
  { id: 'pirate', stats: { top: 63, accel: 0.92, handling: 1, grip: 1.2, boost: 1.15 }, name: 'Jolly Roger', color: '#7a4a26', build: pirate },
  { id: 'volt', stats: { top: 66, accel: 1.2, handling: 1, grip: 1, boost: 1.1 }, name: 'Volt', color: '#eef1f6', build: volt },
  { id: 'tractor', stats: { top: 57, accel: 1.28, handling: 0.88, grip: 1.25, boost: 1.4 }, name: 'Big Stack', color: '#f2b21a', build: tractor, rearY: 2.75 },
  { id: 'fish', stats: { top: 64.5, accel: 1.02, handling: 1.25, grip: 0.8, boost: 1.05 }, name: 'Guppy', color: '#ff8a3c', build: fish, rearY: 2.2 },
];

// Skin picker: live 3D icons rendered by one small shared renderer; hovered icon spins.
export function buildSkinPicker(container, selected, onSelect, lockInfo = () => null) {
  const W = 150, H = 104;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.setSize(W, H);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#6a5070', 2.4));
  const sun = new THREE.DirectionalLight('#ffffff', 2.2);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(32, W / H, 0.1, 100);
  cam.position.set(5.0, 2.9, 6.0);
  cam.lookAt(0, 0.75, 0);

  const items = SKINS.map((skin) => {
    const btn = document.createElement('button');
    btn.className = 'skinBtn' + (skin.id === selected ? ' sel' : '');
    const cv = document.createElement('canvas');
    cv.width = W * r.getPixelRatio(); cv.height = H * r.getPixelRatio();
    btn.append(cv, Object.assign(document.createElement('span'), { textContent: skin.name }));
    container.appendChild(btn);
    const model = skin.build();
    const it = { skin, btn, cv, model, angle: -0.5, hover: false };
    const draw = () => {
      model.rotation.y = it.angle;
      model.userData.animate?.(performance.now() / 1000, 0);
      scene.add(model);
      r.render(scene, cam);
      scene.remove(model);
      const c = cv.getContext('2d');
      c.clearRect(0, 0, cv.width, cv.height);
      c.drawImage(r.domElement, 0, 0);
    };
    it.draw = draw;
    btn.onmouseenter = () => { it.hover = true; btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); loop(); };
    btn.onmouseleave = () => { it.hover = false; };
    const lock = Object.assign(document.createElement('em'), { className: 'lock' });
    btn.appendChild(lock);
    btn.onclick = () => {
      if (it.locked) { btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake'); return; }
      items.forEach((o) => o.btn.classList.toggle('sel', o === it));
      onSelect(skin.id);
    };
    draw();
    return it;
  });

  const refresh = (sel) => items.forEach((it) => {
    const info = lockInfo(it.skin.id);
    it.locked = !!info;
    it.btn.classList.toggle('locked', it.locked);
    it.btn.querySelector('.lock').textContent = info ? `\u{1F512} ${info}` : '';
    if (sel) it.btn.classList.toggle('sel', it.skin.id === sel);
  });
  refresh();

  let running = false, last = 0;
  function loop() {
    if (running) return;
    running = true; last = performance.now();
    const step = (now) => {
      const dt = (now - last) / 1000; last = now;
      const active = items.filter((i) => i.hover);
      active.forEach((i) => { i.angle += dt * 3.2; i.draw(); });
      if (active.length) requestAnimationFrame(step); else running = false;
    };
    requestAnimationFrame(step);
  }
  return { refresh };
}
