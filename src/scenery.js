import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RAIL, makeRng, canvasTex } from './track.js';

const srgb = (hex) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

export function buildScenery(scene, track, theme) {
  const rand = makeRng(777);
  const [fogCol, fogNear, fogFar] = theme.fog;
  scene.fog = new THREE.Fog(fogCol, fogNear, fogFar);
  scene.background = new THREE.Color(fogCol);
  const sunDir = new THREE.Vector3(...theme.sky.sunDir).normalize();

  // sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(4500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        sunDir: { value: sunDir }, hor: { value: srgb(fogCol) }, mid: { value: srgb(theme.sky.mid) }, top: { value: srgb(theme.sky.top) },
        sunCol: { value: srgb(theme.sky.sunCol) }, glowCol: { value: srgb(theme.sky.glowCol) }, sunSize: { value: theme.sky.sunSize }, stars: { value: theme.sky.stars },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 sunDir, hor, mid, top, sunCol, glowCol; uniform float sunSize, stars; varying vec3 vDir;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vDir); float h = d.y;
          float sd = max(dot(d, sunDir), 0.0);
          vec3 warm = mix(hor, glowCol, pow(sd, 3.0) * 0.8);
          vec3 col = mix(warm, mid, smoothstep(0.0, 0.22, h));
          col = mix(col, top, smoothstep(0.22, 0.75, h));
          col = mix(col, hor * 0.8, smoothstep(0.0, -0.25, h));
          col += glowCol * pow(sd, 24.0) * 0.5;
          col = mix(col, sunCol, smoothstep(sunSize, sunSize + 0.001, sd));
          col += stars * step(0.9965, hash(floor(d * 300.0))) * smoothstep(0.08, 0.35, h) * 0.9;
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(...theme.hemi));
  const sun = new THREE.DirectionalLight(...theme.sun);
  sun.position.copy(sunDir).multiplyScalar(100);
  scene.add(sun);

  const box = new THREE.Box3().setFromPoints(track.P);
  const center = box.getCenter(new THREE.Vector3());
  const ctx = { scene, track, theme, rand, box, center, updates: [] };

  if (theme.decor !== 'beach') {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshLambertMaterial({ color: theme.ground }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(center.x, track.minY - (theme.decor === 'city' ? 0.6 : 130), center.z);
    scene.add(ground);
  }
  ({ mountain: mountainDecor, beach: beachDecor, city: cityDecor })[theme.decor](ctx);

  return { sky, update: (t) => ctx.updates.forEach((f) => f(t)) };
}

// ---------- helpers
function peak(rand, r, hgt, seg) {
  const g = new THREE.ConeGeometry(r, hgt, seg, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < hgt / 2 - 1) { p.setX(i, p.getX(i) * (0.7 + rand() * 0.6)); p.setZ(i, p.getZ(i) * (0.7 + rand() * 0.6)); }
  return g.translate(0, hgt / 2, 0);
}

// scatter instanced objects beside the road; place(i, side, off) may veto by returning false
function scatter({ track, rand }, count, sides, offMin, offMax, place) {
  const out = [];
  for (let k = 0; k < count * 4 && out.length < count; k++) {
    const s = rand() * track.total, i = track.idxAt(s);
    const side = sides[Math.floor(rand() * sides.length)];
    const off = offMin + rand() * (offMax - offMin);
    const p = track.P[i], r = track.R[i];
    const x = p.x + r.x * side * off, z = p.z + r.z * side * off;
    if (track.nearOtherRoad(x, z, i, RAIL + 12) >= 0 || track.nearShortcut(x, z, 8)) continue;
    const y = p.y + track.heightAt(side, off, i * track.step);
    if (place && place(i, side, off, y) === false) continue;
    out.push({ i, side, off, x, y, z });
  }
  return out;
}

function instance(scene, geo, mat, items, fn) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
  items.forEach((it, n) => {
    const r = fn(it, n, col);
    pos.set(it.x, it.y, it.z);
    q.setFromEuler(new THREE.Euler(r.tilt || 0, r.rot || 0, 0, 'YXZ'));
    sc.setScalar(r.scale || 1);
    if (r.sy) sc.y *= r.sy;
    m.setMatrixAt(n, mx.compose(pos, q, sc));
    if (r.color) m.setColorAt(n, col);
  });
  m.count = items.length;
  scene.add(m);
  return m;
}

// ---------- MOUNTAIN HIGH
function mountainDecor(ctx) {
  const { scene, track, rand, box, center } = ctx;
  const layers = [['#6e3a6e', 3200, 900], ['#4e2a58', 2500, 700], ['#36203f', 1900, 520]];
  for (const [color, dist, hMax] of layers) {
    const geos = [];
    for (let a = 0; a < 40; a++) {
      const ang = (a / 40) * Math.PI * 2 + rand() * 0.1, d = dist + rand() * 400;
      const g = peak(rand, 250 + rand() * 350, hMax * (0.45 + rand() * 0.6), 5 + Math.floor(rand() * 3));
      geos.push(g.translate(center.x + Math.sin(ang) * d, track.minY - 200, center.z + Math.cos(ang) * d));
    }
    scene.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ color, fog: false })));
  }
  const geos = [];
  for (let tries = 0; geos.length < 45 && tries < 2000; tries++) {
    const r = 120 + rand() * 200, hgt = 200 + rand() * 350;
    const px = box.min.x - 600 + rand() * (box.max.x - box.min.x + 1200), pz = box.min.z - 600 + rand() * (box.max.z - box.min.z + 1200);
    if (track.nearOtherRoad(px, pz, -999, r + 120) >= 0) continue;
    geos.push(peak(rand, r, hgt, 6).translate(px, track.minY - 120, pz));
  }
  scene.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ color: '#4d3552', flatShading: true })));

  const trees = scatter(ctx, 2600, [-1, 1], RAIL + 3.5, RAIL + 53);
  const trunk = new THREE.CylinderGeometry(0.22, 0.3, 2, 5).translate(0, 1, 0);
  const leaf = mergeGeometries([
    new THREE.ConeGeometry(2.2, 4.2, 6).translate(0, 3.6, 0),
    new THREE.ConeGeometry(1.7, 3.4, 6).translate(0, 5.6, 0),
    new THREE.ConeGeometry(1.1, 2.6, 6).translate(0, 7.4, 0),
  ]);
  const sizes = trees.map(() => [0.7 + rand() * 0.9, rand() * 6.28, 0.85 + rand() * 0.4, rand(), rand(), rand()]);
  instance(scene, trunk, new THREE.MeshLambertMaterial({ color: '#3b2620' }), trees, (it, n) => ({ scale: sizes[n][0], rot: sizes[n][1], sy: sizes[n][2] }));
  instance(scene, leaf, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), trees, (it, n, c) => {
    const z = sizes[n];
    c.setHSL(0.36 + z[3] * 0.08, 0.3 + z[4] * 0.2, 0.17 + z[5] * 0.08);
    return { scale: z[0], rot: z[1], sy: z[2], color: true };
  });
}

// ---------- PIRATE'S PASS
function pirateShip(rand) {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: '#6b4226', flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: '#3a2416', flatShading: true });
  const sail = new THREE.MeshLambertMaterial({ color: '#efe6cf', flatShading: true, side: THREE.DoubleSide });
  const shape = new THREE.Shape([[-12, 0], [11, 0], [15, 4.5], [10, 4.2], [-9, 4.4], [-13, 6.5]].map(([x, y]) => new THREE.Vector2(x, y)));
  const hull = new THREE.ExtrudeGeometry(shape, { depth: 7, bevelEnabled: false }).translate(0, 0, -3.5);
  g.add(new THREE.Mesh(hull, wood));
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(5, 2.5, 6.4), dark);
  cabin.position.set(-9, 6.5, 0);
  g.add(cabin);
  for (const [x, hgt] of [[-2, 18], [6, 15]]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, hgt, 6), dark);
    mast.position.set(x, 4 + hgt / 2, 0);
    g.add(mast);
    for (const [y, w] of [[hgt * 0.45, 9], [hgt * 0.78, 7]]) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.5, w), sail);
      sl.position.set(x + 0.6, 4 + y, 0);
      sl.rotation.y = 0.15;
      g.add(sl);
    }
  }
  const flag = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 0.1), new THREE.MeshBasicMaterial({ color: '#111' }));
  flag.position.set(-0.7, 23, 0);
  g.add(flag);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 4), new THREE.MeshBasicMaterial({ color: '#eee' }));
  skull.position.set(-0.7, 23.1, 0.1);
  g.add(skull);
  g.rotation.y = rand() * 6.28;
  return g;
}

function beachDecor(ctx) {
  const { scene, track, rand, center } = ctx;
  // low-poly sea
  const seaGeo = new THREE.PlaneGeometry(9000, 9000, 90, 90);
  const sp = seaGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setZ(i, (rand() - 0.5) * 1.2);
  const sea = new THREE.Mesh(seaGeo, new THREE.MeshLambertMaterial({ color: ctx.theme.ground, flatShading: true }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(center.x, 0, center.z);
  scene.add(sea);
  ctx.updates.push((t) => { sea.position.y = Math.sin(t * 0.6) * 0.25; });

  // inland hills (left side) and islands out at sea (right side)
  const hills = [], isles = [];
  for (let k = 0; k < 140; k++) {
    const i = Math.floor(rand() * track.N), p = track.P[i], r = track.R[i];
    const left = k % 2 === 0, d = left ? 220 + rand() * 500 : 350 + rand() * 900;
    const x = p.x - r.x * (left ? d : -d), z = p.z - r.z * (left ? d : -d);
    if (track.nearOtherRoad(x, z, -999, left ? 200 : 300) >= 0) continue;
    (left ? hills : isles).push(peak(rand, left ? 120 + rand() * 160 : 40 + rand() * 90, left ? 60 + rand() * 120 : 20 + rand() * 50, 7).translate(x, -2, z));
  }
  if (hills.length) scene.add(new THREE.Mesh(mergeGeometries(hills), new THREE.MeshLambertMaterial({ color: '#6c9a50', flatShading: true })));
  if (isles.length) scene.add(new THREE.Mesh(mergeGeometries(isles), new THREE.MeshLambertMaterial({ color: '#c9b07a', flatShading: true })));

  // palms: curved trunk + drooping fronds
  const trunk = new THREE.CylinderGeometry(0.22, 0.35, 7, 6, 6).translate(0, 3.5, 0);
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + 0.035 * tp.getY(i) ** 2);
  const fronds = [];
  for (let k = 0; k < 7; k++) {
    const f = new THREE.ConeGeometry(0.5, 4.2, 3).rotateX(Math.PI / 2).translate(0, 0, 2.1).scale(1, 0.25, 1).rotateX(0.45).rotateY((k / 7) * Math.PI * 2);
    fronds.push(f.translate(1.7, 7, 0));
  }
  const frond = mergeGeometries(fronds);
  const palms = scatter(ctx, 700, [-1, 1], RAIL + 3, RAIL + 45, (i, side, off, y) => y > 1.2 && (side < 0 || off < RAIL + 14));
  const ps = palms.map(() => [0.8 + rand() * 0.6, rand() * 6.28, rand()]);
  instance(scene, trunk, new THREE.MeshLambertMaterial({ color: '#8a6a44', flatShading: true }), palms, (it, n) => ({ scale: ps[n][0], rot: ps[n][1] }));
  instance(scene, frond, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, side: THREE.DoubleSide }), palms, (it, n, c) => {
    c.setHSL(0.27 + ps[n][2] * 0.06, 0.55, 0.32);
    return { scale: ps[n][0], rot: ps[n][1], color: true };
  });

  // beach umbrellas on the sand
  const umb = scatter(ctx, 120, [1], RAIL + 4, RAIL + 12, (i, s, o, y) => y > 1);
  const pole = new THREE.CylinderGeometry(0.05, 0.05, 2.4, 4).translate(0, 1.2, 0);
  const canopy = new THREE.ConeGeometry(1.6, 0.7, 8).translate(0, 2.5, 0);
  const uc = ['#ff5a5a', '#ffd23c', '#2fc4ff', '#ffffff', '#ff8ad0'];
  instance(scene, pole, new THREE.MeshLambertMaterial({ color: '#eeeeee' }), umb, () => ({}));
  instance(scene, canopy, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), umb, (it, n, c) => { c.set(uc[n % uc.length]); return { color: true, tilt: 0.15, rot: n }; });

  // pirate ships anchored in the bay
  for (let k = 0, placed = 0; k < 40 && placed < 5; k++) {
    const i = Math.floor((0.05 + rand() * 0.9) * track.N), p = track.P[i], r = track.R[i];
    const d = 110 + rand() * 260, x = p.x + r.x * d, z = p.z + r.z * d;
    if (track.nearOtherRoad(x, z, -999, 90) >= 0) continue;
    const ship = pirateShip(rand);
    ship.position.set(x, -0.5, z);
    scene.add(ship);
    const ph = rand() * 6;
    ctx.updates.push((t) => { ship.rotation.z = Math.sin(t * 0.7 + ph) * 0.03; ship.position.y = -0.5 + Math.sin(t * 0.9 + ph) * 0.3; });
    placed++;
  }
}

// ---------- MIDNIGHT DRIFTERS
function windowTexture() {
  const t = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const lit = ['#ffd27a', '#ffe9b0', '#7ef0ff', '#ff7ad8', '#b48cff'];
    for (let y = 8; y < h; y += 16) for (let x = 4; x < w; x += 16) {
      const r = Math.random();
      g.fillStyle = r < 0.45 ? lit[Math.floor(Math.random() * lit.length)] : r < 0.6 ? '#2a2440' : '#0c0a14';
      g.fillRect(x, y, 9, 10);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function building(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // faces: +x,-x,+y,-y,+z,-z ; scale UVs so windows keep a constant size
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    const fw = f < 2 ? d : w;
    if (f === 2 || f === 3) uv.setXY(i, 0, 0.995); // roofs: black corner
    else uv.setXY(i, uv.getX(i) * fw / 16, uv.getY(i) * h / 32);
  }
  return g.translate(0, h / 2, 0);
}

function cityDecor(ctx) {
  const { scene, track, rand, center } = ctx;
  const winMat = new THREE.MeshLambertMaterial({ color: '#1d1a2a', emissive: '#ffffff', emissiveMap: windowTexture(), emissiveIntensity: 1.1 });
  const geos = [], neon = [];
  const neonCols = ['#2ef2ff', '#ff3cc8', '#b46cff', '#ffd23c', '#3cff9a'].map((c) => new THREE.Color(c));
  const nm = new THREE.Matrix4();
  for (let i = 0; i <= track.N; i += 7) {
    for (const side of [-1, 1]) {
      for (const row of [0, 1]) {
        if (rand() < 0.15) continue;
        const w = 12 + rand() * 14, d = 12 + rand() * 14, h = row ? 40 + rand() * 110 : 12 + rand() * 45;
        const off = RAIL + 7 + w / 2 + (row ? 28 + rand() * 20 : rand() * 4);
        const p = track.P[i], r = track.R[i];
        const x = p.x + r.x * side * off, z = p.z + r.z * side * off;
        if (track.nearOtherRoad(x, z, i, RAIL + Math.max(w, d) * 0.75 + 4) >= 0 || track.nearShortcut(x, z, Math.max(w, d) * 0.75 + 7)) continue;
        const rot = track.H[i];
        geos.push(building(w, h, d).rotateY(rot).translate(x, p.y - 0.5, z));
        if (row === 0 && rand() < 0.55) { // vertical neon sign on the road-facing wall
          const c = neonCols[Math.floor(rand() * neonCols.length)];
          const sg = new THREE.BoxGeometry(1.2, 6 + rand() * 8, 0.4);
          const fx = -side * (w / 2 + 0.4);
          const u = (rand() - 0.5) * d * 0.6;
          nm.makeRotationY(rot).setPosition(x + r.x * fx + Math.sin(rot) * u, p.y + 6 + rand() * 6, z + r.z * fx + Math.cos(rot) * u);
          sg.applyMatrix4(nm);
          const cols = new Float32Array(sg.attributes.position.count * 3);
          for (let k = 0; k < cols.length; k += 3) { cols[k] = c.r; cols[k + 1] = c.g; cols[k + 2] = c.b; }
          sg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
          sg.deleteAttribute('uv'); sg.deleteAttribute('normal');
          neon.push(sg);
        }
      }
    }
  }
  scene.add(new THREE.Mesh(mergeGeometries(geos), winMat));
  if (neon.length) scene.add(new THREE.Mesh(mergeGeometries(neon), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // far skyline silhouettes (unfogged)
  const sky = [];
  for (let a = 0; a < 160; a++) {
    const ang = (a / 160) * Math.PI * 2, dist = 1700 + rand() * 600;
    const w = 60 + rand() * 90, h = 80 + rand() * 320;
    sky.push(new THREE.BoxGeometry(w, h, w).translate(center.x + Math.sin(ang) * dist, track.minY + h / 2 - 10, center.z + Math.cos(ang) * dist));
  }
  scene.add(new THREE.Mesh(mergeGeometries(sky), new THREE.MeshBasicMaterial({ color: '#120a26', fog: false })));

  // streetlights
  const lamps = [];
  for (let i = 0; i <= track.N; i += 16) for (const side of [-1, 1]) {
    const p = track.P[i], r = track.R[i], o = RAIL + 1.2;
    if (track.nearShortcut(p.x + r.x * side * o, p.z + r.z * side * o, 7)) continue;
    lamps.push({ x: p.x + r.x * side * o, y: p.y, z: p.z + r.z * side * o, rot: track.H[i] + (side < 0 ? Math.PI : 0) }); // arm points over the road
  }
  const poleGeo = mergeGeometries([new THREE.CylinderGeometry(0.12, 0.16, 8, 6).translate(0, 4, 0), new THREE.BoxGeometry(2.4, 0.15, 0.15).translate(1.1, 8, 0)]);
  const headGeo = new THREE.BoxGeometry(0.9, 0.18, 0.5).translate(2.1, 7.9, 0);
  instance(scene, poleGeo, new THREE.MeshLambertMaterial({ color: '#2a2836' }), lamps, (it) => ({ rot: it.rot }));
  instance(scene, headGeo, new THREE.MeshBasicMaterial({ color: '#bff8ff' }), lamps, (it) => ({ rot: it.rot }));
}
