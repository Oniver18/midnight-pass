// =============================================================================
// people.js: the crowds and the flag wavers
// =============================================================================
// buildPeople(scene, track, theme) places:
//   - spectators in groups at the start, the finish and the sharpest
//     corners. They bounce, and cheer harder when you drive past.
//   - two flag wavers on the start line who wave chequered flags during
//     the countdown, then step back behind the barrier when the race starts.
//
// Its update() also reports `cheer` (0..1): how close you are to a crowd.
// audio.js uses that to make the crowd noise louder.
// =============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HW, RAIL, makeRng, canvasTex } from './track.js';

const SKIN = ['#f1c7a5', '#d9a07a', '#a8714e', '#6e4630', '#e8b894'];

function coloured(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

// cheering crowds in clusters along the barriers + two flag wavers at the start line
export function buildPeople(scene, track, theme) {
  const rand = makeRng(99);

  // ---- spectators (instanced, arms up)
  const bodyGeo = mergeGeometries([
    coloured(new THREE.BoxGeometry(0.42, 0.8, 0.25).translate(0, 0.42, 0), '#3a3a44'),     // legs (dark trousers)
    coloured(new THREE.BoxGeometry(0.5, 0.62, 0.3).translate(0, 1.13, 0), '#ffffff'),     // shirt
    coloured(new THREE.BoxGeometry(0.12, 0.6, 0.12).translate(0, 0.3, 0).rotateZ(-0.35).translate(0.3, 1.38, 0), '#ffffff'),
    coloured(new THREE.BoxGeometry(0.12, 0.6, 0.12).translate(0, 0.3, 0).rotateZ(0.35).translate(-0.3, 1.38, 0), '#ffffff'),
  ]);
  const headGeo = new THREE.SphereGeometry(0.16, 7, 5).translate(0, 1.62, 0);

  const spots = [];
  const cluster = (s0, s1) => {
    for (let s = s0; s < s1; s += 1.4) for (const side of [-1, 1]) for (let row = 0; row < 2; row++) {
      if (rand() < 0.3) continue;
      const ss = s + rand() * 0.8, i = track.idxAt(ss), p = track.P[i], r = track.R[i];
      const off = RAIL + 1.1 + row * 1.0 + rand() * 0.4;
      const x = p.x + r.x * side * off, z = p.z + r.z * side * off;
      if (track.nearOtherRoad(x, z, i, RAIL + 3) >= 0 || track.nearShortcut(x, z, 6)) continue;
      spots.push({ x, z, y: p.y + track.heightAt(side, off, i * track.step), rot: track.H[i] + side * Math.PI / 2 + (rand() - 0.5) * 0.6, ph: rand() * 6.28, sp: 4 + rand() * 4 });
    }
  };
  cluster(track.startS - 25, track.startS + 70);
  cluster(track.finishS - 90, track.finishS + 25);
  // crowds at the tightest corners
  const corners = [];
  for (let i = 0; i <= track.N; i++) corners.push(i);
  corners.sort((a, b) => Math.abs(track.K[b]) - Math.abs(track.K[a]));
  const used = [];
  for (const i of corners) {
    const s = i * track.step;
    if (used.length >= 7) break;
    if (s < track.startS + 150 || s > track.finishS - 150 || used.some((u) => Math.abs(u - s) < 250)) continue;
    used.push(s);
    cluster(s - 20, s + 20);
  }

  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), spots.length);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), spots.length);
  const col = new THREE.Color();
  spots.forEach((p, n) => {
    bodies.setColorAt(n, col.set(theme.crowd[Math.floor(rand() * theme.crowd.length)]));
    heads.setColorAt(n, col.set(SKIN[Math.floor(rand() * SKIN.length)]));
  });
  scene.add(bodies, heads);

  // ---- flag wavers
  const flagTex = canvasTex(64, 64, (g) => { for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x * 8, y * 8, 8, 8); } });
  const mats = {
    skin: new THREE.MeshLambertMaterial({ color: SKIN[0] }),
    suit: new THREE.MeshLambertMaterial({ color: theme.accent }),
    white: new THREE.MeshLambertMaterial({ color: '#f4f4f4' }),
    hair: new THREE.MeshLambertMaterial({ color: '#2a1a14' }),
    flag: new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide }),
  };
  const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };
  const wavers = [-1, 1].map((side, k) => {
    const g = new THREE.Group();
    g.add(box(0.12, 0.8, 0.13, mats.skin, 0.09, 0.48, 0), box(0.12, 0.8, 0.13, mats.skin, -0.09, 0.48, 0));
    g.add(box(0.14, 0.14, 0.2, mats.white, 0.09, 0.07, 0.03), box(0.14, 0.14, 0.2, mats.white, -0.09, 0.07, 0.03));
    g.add(box(0.36, 0.2, 0.22, mats.suit, 0, 0.92, 0));
    g.add(box(0.32, 0.5, 0.19, mats.suit, 0, 1.27, 0), box(0.06, 0.48, 0.01, mats.white, 0, 1.27, 0.1));
    g.add(box(0.08, 0.1, 0.08, mats.skin, 0, 1.55, 0));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mats.skin);
    head.position.y = 1.7;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), mats.hair);
    hair.position.set(0, 1.73, -0.025);
    g.add(head, hair, box(0.08, 0.32, 0.08, mats.hair, 0, 1.52, -0.14));
    const arms = [1, -1].map((ax) => {
      const a = new THREE.Group();
      a.position.set(ax * 0.21, 1.48, 0);
      a.add(box(0.085, 0.55, 0.085, mats.skin, 0, -0.27, 0));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 4), mats.white);
      pole.position.y = -0.85;
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), mats.flag);
      flag.position.set(ax * 0.26, -1.0, 0);
      a.add(pole, flag);
      g.add(a);
      return a;
    });
    const s = track.startS + 24, i = track.idxAt(s);
    g.rotation.y = track.H[i] + Math.PI; // face the grid
    g.scale.setScalar(1.1);
    scene.add(g);
    return { g, arms, k, side, s, i };
  });

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const lerp = THREE.MathUtils.lerp;
  return {
    // phase: 'wave' (before the start) or 'go' (goT seconds since the green light)
    update(t, phase, goT, px = 1e9, pz = 1e9) {
      let cheer = 0;
      spots.forEach((p, n) => {
        const d = Math.hypot(p.x - px, p.z - pz), near = Math.max(0, 1 - d / 35);
        if (near > cheer) cheer = near;
        pos.set(p.x, p.y + Math.abs(Math.sin(t * p.sp * (1 + near) + p.ph)) * 0.18 * (1 + near * 2.5), p.z);
        q.setFromAxisAngle(up, p.rot + Math.sin(t * 1.3 + p.ph) * 0.15);
        m.compose(pos, q, one);
        bodies.setMatrixAt(n, m);
        heads.setMatrixAt(n, m);
      });
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
      this.cheer = cheer;

      const drop = phase === 'go' ? Math.min(1, goT * 5) * (goT > 3 ? Math.max(0, 1 - (goT - 3) * 2) : 1) : 0;
      for (const w of wavers) {
        w.arms.forEach((a, j) => {
          const sgn = j === 0 ? 1 : -1;
          const wave = Math.sin(t * 7 + j * Math.PI + w.k) * 0.35;
          a.rotation.z = lerp(sgn * (2.75 + wave), sgn * 0.25, drop);
          a.rotation.x = lerp(0, -1.3, drop);
        });
        // stand on the road edge, then step back behind the barrier once the race is on
        const lat = phase === 'go' ? lerp(HW - 0.3, RAIL + 1.2, Math.min(1, goT * 1.4)) : HW - 0.3;
        const p = track.P[w.i], r = track.R[w.i];
        const ground = lat > HW ? track.heightAt(w.side, lat, w.s) : 0;
        w.g.position.set(p.x + r.x * w.side * lat, p.y + ground + Math.abs(Math.sin(t * 7 + w.k)) * 0.04 * (1 - drop), p.z + r.z * w.side * lat);
      }
    },
  };
}
