// =============================================================================
// props.js: the things lying ON the road during a race
// =============================================================================
// Every track gets four kinds of "props" placed along it:
//
//   - Nitro pickups:  glowing cans. Drive through one to get +1 nitro charge.
//   - Obstacles:      crates, barrels, cones... Hit one and it bursts into
//                     tumbling chunks ("debris") that bounce and fade away.
//   - Boost pads:     arrow pads on the road that give a free burst of speed.
//   - Menu motes:     floating sparkles shown behind the menu (not in races).
//
// Each prop has a "build" function (called once when a track loads) and,
// for the ones that move or can be touched, an "update" function that
// main.js calls every frame. The update functions don't know about nitro,
// sounds or the HUD; they just report what happened and main.js reacts.
//
// A note on "s" and "lat": the track is described as a long line. "s" is
// how far along that line you are (in metres) and "lat" is how far left or
// right of the centre line you are. track.pointAt(s, lat) turns that into a
// real 3D position.
// =============================================================================
import * as THREE from 'three';

// -----------------------------------------------------------------------------
// Nitro pickups
// -----------------------------------------------------------------------------

/** Place nitro cans every ~500 m along the road. */
export function buildPickups(scene, track) {
  const pickups = [];
  const canMat = new THREE.MeshBasicMaterial({ color: '#2ef2ff' });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  for (let s = track.startS + 330, k = 0; s < track.finishS - 150; s += 480 + (k++ % 3) * 60) {
    const lat = ((k * 37) % 7) - 3.5; // move each can sideways a bit so they're not all in one line
    const p = track.pointAt(s, lat);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10), canMat));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 20), ringMat);
    g.add(ring);
    g.position.set(p.x, track.groundY(s, lat) + 1.1, p.z);
    scene.add(g);
    pickups.push({ g, ring, x: p.x, z: p.z, taken: false, base: g.position.y });
  }
  return pickups;
}

/** Spin and bob the cans. Returns how many the player collected this frame. */
export function updatePickups(pickups, dt, raceTime, player, racing) {
  let collected = 0;
  for (const p of pickups) {
    if (p.taken) continue;
    p.ring.rotation.y += dt * 3;
    p.g.position.y = p.base + Math.sin(raceTime * 3 + p.x) * 0.15;
    if (racing && Math.hypot(p.x - player.x, p.z - player.z) < 2.6) {
      p.taken = true;
      p.g.visible = false;
      collected++;
    }
  }
  return collected;
}

export function resetPickups(pickups) {
  pickups.forEach((p) => { p.taken = false; p.g.visible = true; });
}

// -----------------------------------------------------------------------------
// Obstacles + debris
// -----------------------------------------------------------------------------

// Which obstacles each track uses: [shape, colour]
const OBSTACLE_TYPES = {
  mountain: [['crate', '#8a5a34']],
  beach: [['barrel', '#7a4a26']],
  city: [['cone', '#ff3cc8'], ['barrier', '#2ef2ff']],
  construction: [['cone', '#ff6a1a'], ['barrier', '#ffc21a']],
  atlantis: [['urn', '#c8a060']],
};

/** Scatter small groups of obstacles along the road (never inside a shortcut). */
export function buildObstacles(scene, track, mapId) {
  const obstacles = [];
  const types = OBSTACLE_TYPES[mapId];
  // .translate(0, h/2, 0) moves each shape up so it sits ON the ground instead of half inside it
  const shapes = {
    crate: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    barrel: new THREE.CylinderGeometry(0.45, 0.45, 1.1, 10).translate(0, 0.55, 0),
    cone: new THREE.ConeGeometry(0.35, 0.9, 8).translate(0, 0.45, 0),
    barrier: new THREE.BoxGeometry(1.8, 0.8, 0.3).translate(0, 0.4, 0),
    urn: new THREE.SphereGeometry(0.5, 8, 6).scale(1, 1.3, 1).translate(0, 0.65, 0),
  };
  for (let s = track.startS + 160, k = 0; s < track.finishS - 120; s += 150 + ((k * 53) % 90), k++) {
    if (track.shortcuts.some((c) => s > c.sa - 20 && s < c.sb + 20)) continue;
    const [type, col] = types[k % types.length];
    const count = 1 + (k % 3);
    const lat0 = ((k * 29) % 9) - 4.5;
    for (let q = 0; q < count; q++) {
      const lat = Math.max(-5, Math.min(5, lat0 + q * 1.3)), ss = s + q * 1.6, p = track.pointAt(ss, lat);
      const m = new THREE.Mesh(shapes[type], new THREE.MeshLambertMaterial({ color: col, flatShading: true }));
      const y = track.groundY(ss, lat);
      m.position.set(p.x, y, p.z);
      m.rotation.y = track.H[track.idxAt(ss)]; // face along the road
      scene.add(m);
      obstacles.push({ m, home: m.position.clone(), rot: m.rotation.y, base: y, hit: false });
    }
  }
  return obstacles;
}

/**
 * Check every car against every obstacle. A hit obstacle disappears and is
 * replaced by 9 small flying cubes (pushed into `debris`).
 * Calls onPlayerSmash(obstacle, angle, speed) when it was the player who hit it.
 */
export function smashObstacles(obstacles, debris, scene, racers, track, player, onPlayerSmash) {
  for (const o of obstacles) {
    if (o.hit) continue;
    for (const r of racers) {
      const rp = r.isPlayer ? player.group.position : r.mesh.position;
      // quick "is this car touching it?" test: close on the ground and not flying over the top
      if (Math.abs(rp.x - o.home.x) > 2 || Math.abs(rp.z - o.home.z) > 2 || Math.hypot(rp.x - o.home.x, rp.z - o.home.z) > 1.7 || rp.y > o.base + 1.5) continue;
      const ang = r.isPlayer ? r.velAngle : track.headingAt(r.s), sp = Math.max(8, r.speed);
      o.hit = true;
      o.m.visible = false;
      for (let k = 0; k < 9; k++) {
        const sz = 0.18 + Math.random() * 0.3;
        const m = new THREE.Mesh(new THREE.BoxGeometry(sz, sz, sz), o.m.material);
        m.position.set(o.home.x, o.base + 0.5, o.home.z);
        scene.add(m);
        debris.push({
          m, base: o.base, life: 2.4,
          spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18),
          // fly forwards in the direction the car was going, plus some random scatter, plus upwards
          vel: new THREE.Vector3(
            Math.sin(ang) * sp * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * 9,
            3 + Math.random() * 7,
            Math.cos(ang) * sp * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * 9),
        });
      }
      if (r.isPlayer) onPlayerSmash(o, ang, sp);
      break;
    }
  }
}

/** Simple physics for the chunks: gravity, bounce on the ground, shrink and vanish. */
export function updateDebris(debris, dt) {
  for (const d of debris) {
    if (d.life <= 0) continue;
    d.life -= dt;
    d.vel.y -= 20 * dt; // gravity
    d.m.position.addScaledVector(d.vel, dt);
    d.m.rotation.x += d.spin.x * dt; d.m.rotation.y += d.spin.y * dt; d.m.rotation.z += d.spin.z * dt;
    if (d.m.position.y < d.base + 0.1 && d.vel.y < 0) { // hit the ground: bounce and lose energy
      d.m.position.y = d.base + 0.1;
      d.vel.multiplyScalar(0.5);
      d.vel.y = -d.vel.y * 0.4;
      d.spin.multiplyScalar(0.6);
    }
    if (d.life < 0.6) d.m.scale.setScalar(Math.max(0.01, d.life / 0.6));
    if (d.life <= 0) d.m.visible = false;
  }
}

/** Put every obstacle back and delete all debris (used when a race restarts). */
export function resetObstacles(obstacles, debris, scene) {
  for (const o of obstacles) { o.hit = false; o.m.visible = true; o.m.position.copy(o.home); o.m.rotation.set(0, o.rot, 0); }
  for (const d of debris) { scene.remove(d.m); d.m.geometry.dispose(); }
  debris.length = 0;
}

// -----------------------------------------------------------------------------
// Boost pads
// -----------------------------------------------------------------------------

// Draw the glowing arrow pattern on a small canvas and use it as a texture.
function makePadTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#062a3a'; g.fillRect(0, 0, 64, 128);
  g.fillStyle = '#2ef2ff';
  for (let y = 0; y < 128; y += 32) { // four chevrons (^ shapes)
    g.beginPath(); g.moveTo(8, y + 26); g.lineTo(32, y + 6); g.lineTo(56, y + 26); g.lineTo(56, y + 32); g.lineTo(32, y + 14); g.lineTo(8, y + 32); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping; // lets us scroll the arrows forever
  t.repeat.set(1, 1.5);
  return t;
}

/** Boost pads on fast straights, plus one on every shortcut (just before the jump, if it has one). */
export function buildBoostPads(scene, track) {
  const pads = [];
  const padMat = new THREE.MeshBasicMaterial({ map: makePadTexture(), transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const addPad = (x, y, z, heading) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 6).rotateX(-Math.PI / 2), padMat);
    m.position.set(x, y + 0.05, z);
    m.rotation.y = heading;
    scene.add(m);
    pads.push({ m, x, z, h: heading, cool: 0 });
  };
  for (let s = track.startS + 420, k = 0; s < track.finishS - 200; s += 520, k++) {
    let ss = s;
    // slide forward until the road is fairly straight (K = how sharply the road curves)
    for (let tries = 0; tries < 30 && Math.abs(track.K[track.idxAt(ss)]) > 0.0025; tries++) ss += 8;
    if (track.shortcuts.some((c) => ss > c.sa - 30 && ss < c.sb + 10)) continue;
    const lat = ((k % 3) - 1) * 2.6, p = track.pointAt(ss, lat);
    addPad(p.x, track.groundY(ss, lat), p.z, track.headingAt(ss));
  }
  for (const c of track.shortcuts) {
    const at = c.jump ? c.jump.r0 - 22 : c.len * 0.35;
    let k = 1;
    while (k < c.cum.length - 1 && c.cum[k] < at) k++;
    const p0 = c.pts[k - 1], p1 = c.pts[k];
    addPad(p0.x, p0.y + 0.14, p0.z, Math.atan2(p1.x - p0.x, p1.z - p0.z));
  }
  return pads;
}

/** Returns true if the player drove over a pad this frame. Also scrolls the arrow texture. */
export function updateBoostPads(pads, dt, player, active) {
  let hit = false;
  for (const p of pads) {
    p.cool -= dt; // each pad has a short cooldown so it can't fire every frame
    if (p.cool > 0 || !active) continue;
    // turn the player's position into "along the pad" and "across the pad" distances
    const dx = player.x - p.x, dz = player.z - p.z;
    const along = dx * Math.sin(p.h) + dz * Math.cos(p.h);
    const side = dx * Math.cos(p.h) - dz * Math.sin(p.h);
    if (Math.abs(along) < 3.2 && Math.abs(side) < 2 && Math.abs(player.y - p.m.position.y) < 1.5) { p.cool = 1.2; hit = true; }
  }
  if (pads[0]) pads[0].m.material.map.offset.y -= dt * 1.6; // all pads share one texture
  return hit;
}

// -----------------------------------------------------------------------------
// Menu motes (embers / sea spray / neon dust drifting behind the menu)
// -----------------------------------------------------------------------------

const MOTE_COLOURS = { mountain: '#ffb070', beach: '#ffffff', city: '#ff6ad5' };

export function buildMotes(scene, mapId) {
  const count = 260, positions = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) positions[i] = (Math.random() - 0.5) * 40;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const motes = new THREE.Points(geo, new THREE.PointsMaterial({ color: MOTE_COLOURS[mapId], size: 0.09, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  motes.frustumCulled = false;
  scene.add(motes);
  return motes;
}

/** Float the motes slowly upwards around the parked car. */
export function updateMotes(motes, dt, player) {
  const pos = motes.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i) + dt * 0.35;
    if (y > 12) y = -4; // wrap back to the bottom
    pos.setY(i, y);
  }
  pos.needsUpdate = true;
  motes.position.set(player.x, player.y, player.z);
}
