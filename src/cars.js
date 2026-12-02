// =============================================================================
// cars.js: car models and how cars drive
// =============================================================================
//   makeCarMesh(colour)  builds a simple low-poly car out of boxes and
//                        cylinders (used for the rivals and the ghost).
//   makeCockpit(colour)  the inside view: dashboard, steering wheel and
//                        speedometer needle that you see when driving.
//   Player               YOUR car's physics. Every frame update() reads the
//                        keys and works out speed, steering, drifting, grip,
//                        jumps and landings, barriers and shortcuts. Each car
//                        in skins.js has `stats` (top speed, accel, handling,
//                        grip, boost) that change how it drives.
//   AICar                a rival. It pre-computes the safe speed for every
//                        part of the track (slower in sharp bends), then
//                        follows that, picks lanes and tries to overtake.
//
// Speeds are in metres per second (multiply by 3.6 to get km/h).
// =============================================================================
import * as THREE from 'three';
import { HW, RAIL, wrap } from './track.js';

const clamp = THREE.MathUtils.clamp;

export function extrudeProfile(pts, width) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  g.rotateY(-Math.PI / 2);
  g.translate(width / 2, 0, 0);
  return g;
}

export function makeCarMesh(color, spoiler) {
  const g = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const glass = new THREE.MeshLambertMaterial({ color: '#2a2440', flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: '#131117' });
  g.add(new THREE.Mesh(extrudeProfile([[-2.2, 0.25], [2.25, 0.3], [2.15, 0.68], [1.0, 0.9], [-1.4, 0.93], [-2.2, 0.86]], 1.9), paint));
  g.add(new THREE.Mesh(extrudeProfile([[-1.4, 0.9], [1.0, 0.89], [0.15, 1.3], [-0.75, 1.29]], 1.6), glass));
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10).rotateZ(Math.PI / 2);
  for (const [x, z] of [[0.86, 1.4], [-0.86, 1.4], [0.86, -1.4], [-0.86, -1.4]]) {
    const w = new THREE.Mesh(wheelGeo, dark);
    w.position.set(x, 0.36, z);
    g.add(w);
  }
  const tail = new THREE.MeshBasicMaterial({ color: '#ff1e3c' });
  const head = new THREE.MeshBasicMaterial({ color: '#fff3c8' });
  for (const sx of [-1, 1]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.06), tail);
    t.position.set(sx * 0.6, 0.72, -2.22);
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.06), head);
    h.position.set(sx * 0.62, 0.56, 2.22);
    g.add(t, h);
  }
  if (spoiler) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.38), dark);
    wing.position.set(0, 1.2, -1.95);
    g.add(wing);
    for (const sx of [-0.6, 0.6]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.1), dark);
      st.position.set(sx, 1.03, -1.95);
      g.add(st);
    }
  }
  g.rotation.order = 'YXZ';
  return g;
}

export function makeCockpit(color) {
  const g = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const dash = new THREE.MeshLambertMaterial({ color: '#1d1822', flatShading: true });
  const trim = new THREE.MeshLambertMaterial({ color: '#2e2734' });

  const hood = new THREE.Mesh(extrudeProfile([[0.9, 0.48], [3.1, 0.45], [3.0, 0.62], [0.9, 0.76]], 1.9), paint);
  g.add(hood);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 0.55), dash);
  board.position.set(0, 0.6, 0.85);
  board.rotation.x = 0.12;
  g.add(board);
  const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.3), dash); // gauge cowl
  hoodTop.position.set(0, 0.76, 0.75);
  g.add(hoodTop);
  for (const sx of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.06), trim);
    pillar.position.set(sx * 1.0, 1.15, 0.85);
    pillar.rotation.x = -0.65;
    pillar.rotation.z = sx * 0.12;
    g.add(pillar);
  }

  // gauge
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#0c0a10'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill();
  x.strokeStyle = '#ffb35a'; x.lineWidth = 3;
  for (let i = 0; i <= 13; i++) {
    const a = Math.PI * 0.75 + (i / 13) * Math.PI * 1.5;
    x.beginPath(); x.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); x.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); x.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), new THREE.MeshBasicMaterial({ map: tex }));
  dial.position.set(0, 0.79, 0.86);
  dial.rotation.set(-0.25, Math.PI, 0);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.085, 0.004).translate(0, 0.04, 0), new THREE.MeshBasicMaterial({ color: '#ff4a4a' }));
  needle.position.z = 0.002;
  dial.add(needle);
  g.add(dial);

  // steering wheel
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 6, 20), dash);
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.035, 0.02), trim);
  const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.02).translate(0, -0.09, 0), trim);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), new THREE.MeshBasicMaterial({ color: '#ffb35a' }));
  mark.position.y = 0.19;
  wheel.add(rim, spoke, spoke2, mark);
  const mount = new THREE.Group();
  mount.position.set(0, 0.8, 0.45);
  mount.rotation.x = 0.35;
  mount.add(wheel);
  g.add(mount);

  return { group: g, wheel, needle };
}

export class Player {
  constructor(track) {
    this.track = track;
    this.name = 'YOU';
    this.isPlayer = true;
    this.color = '#ffcf6e';
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
  }
  reset(s, lat) {
    const p = this.track.pointAt(s, lat);
    this.x = p.x; this.z = p.z;
    this.heading = this.velAngle = this.track.headingAt(s);
    this.speed = 0; this.steer = 0; this.slip = 0; this.impact = 0;
    this.idx = this.track.idxAt(s); this.s = s; this.lat = lat;
    this.offroad = false; this.finished = false; this.time = 0; this.wasOut = false; this.px = this.x; this.pz = this.z;
    this.air = false; this.vy = 0; this.y = this.track.groundY(s, lat); this.scrape = 0; this.landHit = 0; this.crashed = false; this.fell = null;
    this.place();
  }
  update(dt, inp, slipBonus, frozen, boost = 0) {
    const st = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
    this.steer += (st - this.steer) * Math.min(1, dt * (st === 0 ? 8 : 5));
    this.impact = 0; this.scrape = 0; this.landHit = 0; this.crashed = false;
    if (frozen) { this.place(); return; }
    const v = this.speed, av = Math.abs(v);
    const S = this.stats || { top: 62, accel: 1, handling: 1, grip: 1, boost: 1 }; // per-car stats
    const top = S.top * (1 + 0.05 * slipBonus) // slipstream: +5% top speed
      * (this.offroad ? 0.6 : 1) * (1 + 0.2 * S.boost * boost); // nitro: +20% top speed (scaled per car)
    if (inp.coast) this.speed = Math.max(0, this.speed - 5 * dt);
    else if (inp.up && v >= 0 && !this.air) { if (v < top) this.speed += ((17 * (1 - v / top) + 2.5) * S.accel + slipBonus * 6 + boost * 14 * S.boost) * dt; }
    else if (boost && !this.air) this.speed += boost * 14 * S.boost * dt;
    else this.speed -= Math.sign(v) * Math.min(av, 2.5 * dt);
    if (inp.down) {
      if (v > 0.5) this.speed -= 30 * dt;
      else this.speed = Math.max(-9, this.speed - 9 * dt);
    }
    if (v > top) this.speed -= (v - top) * 1.2 * dt;
    if (inp.hb) this.speed -= this.speed * 0.3 * dt;
    if (this.offroad) this.speed -= this.speed * 0.5 * dt;

    let yaw = this.steer * 2.4 * S.handling * Math.min(1, av / 8) / (1 + av / 30);
    if (v < 0) yaw = -yaw;
    if (inp.hb) yaw *= 1.7;
    if (this.air) yaw *= 0.25; // little steering in mid-air
    this.heading += yaw * dt;
    const grip = (inp.hb ? 1.3 : this.offroad ? 3.5 : 6.5) * S.grip;
    let diff = wrap(this.heading - this.velAngle);
    this.velAngle += diff * (1 - Math.exp(-grip * dt));
    diff = wrap(this.heading - this.velAngle);
    if (Math.abs(diff) > 0.95) { this.velAngle = this.heading - Math.sign(diff) * 0.95; diff = Math.sign(diff) * 0.95; }
    this.slip = Math.abs(Math.sin(diff)) * Math.min(1, av / 10);
    this.speed -= this.speed * this.slip * 0.6 * dt; // drifting scrubs a little speed

    this.x += Math.sin(this.velAngle) * this.speed * dt;
    this.z += Math.cos(this.velAngle) * this.speed * dt;
    this.constrain();
    this.place(dt);
  }
  constrain() {
    const t = this.track;
    const pr = t.project(this.x, this.z, this.idx);
    this.idx = pr.i; this.s = pr.s; this.lat = pr.lat;
    const zone = t.shortcutAt(this.s, this.lat);
    const onPath = zone && t.pathInfo(zone, this.x, this.z).d < zone.w + 0.5;
    this.offroad = Math.abs(this.lat) > HW + 0.2 && !onPath;
    const lim = RAIL - 1.0;
    if (false) { /* (old snap-back removed: it could trap the car) */
    } else if (zone && Math.abs(this.lat) > lim && t.pathInfo(zone, this.x, this.z).d < zone.edge + 2.5) {
      const pi = t.pathInfo(zone, this.x, this.z);
      const edge = zone.edge; // bridge rails / alley walls, or loose ground either side of the path
      if (pi.d > edge) {
        this.x = pi.nx + (this.x - pi.nx) * edge / pi.d; this.z = pi.nz + (this.z - pi.nz) * edge / pi.d; this.speed *= 0.97;
        const pr3 = t.project(this.x, this.z, this.idx); this.idx = pr3.i; this.s = pr3.s; this.lat = pr3.lat;
      }
    } else if (Math.abs(this.lat) > lim) {
      const R = t.R[this.idx], sign = Math.sign(this.lat), push = Math.abs(this.lat) - lim;
      this.x -= R.x * sign * push; this.z -= R.z * sign * push; this.lat = sign * lim;
      let vx = Math.sin(this.velAngle) * this.speed, vz = Math.cos(this.velAngle) * this.speed;
      const vLat = vx * R.x + vz * R.z;
      if (vLat * sign > 0) {
        vx -= R.x * vLat * 1.25; vz -= R.z * vLat * 1.25;
        const hit = Math.abs(vLat);
        const sp = Math.hypot(vx, vz) * (1 - Math.min(0.35, hit * 0.025));
        this.velAngle = this.speed >= 0 ? Math.atan2(vx, vz) : Math.atan2(-vx, -vz);
        this.speed = Math.sign(this.speed) * sp;
        this.heading += wrap(this.velAngle - this.heading) * 0.35;
        this.impact = hit;
      }
      if (Math.abs(this.speed) > 8) this.scrape = sign; // grinding along the barrier: sparks
    }
    if (zone && zone.jump && !zone.jump.gap) { // ploughed into the wrecked bus instead of jumping it
      const pi = t.pathInfo(zone, this.x, this.z), j = zone.jump;
      if (pi.d < zone.w + 0.5 && pi.along > j.o0 && pi.along < j.o1 && this.y < pi.base + j.top) {
        this.crashed = true; this.impact = Math.abs(this.speed);
        const back = Math.max(0.5, pi.along - j.o0 + 1.5), dir = this.velAngle;
        this.x -= Math.sin(dir) * back; this.z -= Math.cos(dir) * back;
        this.speed = 0; this.air = false; this.vy = 0;
        const pr2 = t.project(this.x, this.z, this.idx); this.idx = pr2.i; this.s = pr2.s; this.lat = pr2.lat;
      }
    }
    this.wasOut = Math.abs(this.lat) > lim;
    this.px = this.x; this.pz = this.z;
  }
  nudge(ds, dl) {
    const TF = this.track.TF[this.idx], R = this.track.R[this.idx];
    this.x += TF.x * ds + R.x * dl; this.z += TF.z * ds + R.z * dl;
    this.s += ds; this.lat += dl;
  }
  // vertical motion: follow the ground, fly off ramps and crests, land with a thump
  place(dt = 0) {
    const g = this.track.groundAt(this.s, this.lat, this.x, this.z);
    if (dt === -1) { /* transform refresh only */ } // after collision nudges
    else if (!dt) { this.y = g; this.air = false; this.vy = 0; }
    else if (!this.air) {
      const drop = this.y - g;
      if (drop > 0.3 && (this.vy > 1 || drop > 1)) this.air = true;
      else { this.vy = Math.min((g - this.y) / dt, 30); this.y = g; }
    }
    if (this.air && dt > 0) {
      this.vy -= (this.track.gravity || 22) * dt; this.y += this.vy * dt;
      if (this.y <= g) { this.landHit = -this.vy; this.y = g; this.air = false; this.vy = 0; }
    }
    const zc = dt > 0 && this.track.shortcutAt(this.s, this.lat);
    if (zc && zc.jump?.gap) { const pi = this.track.pathInfo(zc, this.x, this.z); if (pi.d < zc.w + 0.5 && this.y < pi.base - 5) this.fell = zc; } // dropped through the broken bridge
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.heading;
    this.group.rotation.x = this.air ? THREE.MathUtils.clamp(-this.vy * 0.03, -0.35, 0.35) : this.track.pitchAt(this.s);
  }
}

export class AICar {
  constructor(track, cfg) {
    this.track = track;
    this.cfg = cfg;
    this.name = cfg.name;
    this.color = cfg.color;
    this.mesh = makeCarMesh(cfg.color, cfg.spoiler);
    this.seed = cfg.seed;
    // speed profile: corner limit + braking pass
    const N = track.N, prof = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) prof[i] = Math.min(cfg.top, Math.sqrt(cfg.latAcc / Math.max(Math.abs(track.K[i]), 1e-4)));
    for (let i = N - 1; i >= 0; i--) prof[i] = Math.min(prof[i], Math.sqrt(prof[i + 1] ** 2 + 2 * cfg.brake * track.step));
    this.prof = prof;
  }
  reset(s, lat) {
    this.s = s; this.lat = lat; this.speed = 0; this.latVel = 0;
    this.finished = false; this.time = 0; this.t = 0;
    this.place();
  }
  update(dt, racers, player, slipBonus) {
    const t = this.track, c = this.cfg;
    this.t += dt;
    let target = this.prof[t.idxAt(this.s + 4)] * (1 + 0.05 * slipBonus);
    if (this.finished) target = 0;
    else if (!player.finished) {
      const gap = player.s - this.s; // gentle rubber band
      if (gap > 40) target *= 1 + Math.min(0.09, (gap - 40) * 0.001);
      else if (gap < -250) target *= 0.98;
    }
    if (this.finished) this.speed = Math.max(0, this.speed - 5 * dt);
    else if (this.speed < target) this.speed += c.accel * (1 - this.speed / (c.top * 1.15)) * (1 + slipBonus * 0.3) * dt;
    else this.speed = Math.max(target, this.speed - c.brake * dt);

    // racing line: drift to inside of upcoming corners
    const k = t.K[t.idxAt(this.s + 20 + this.speed * 0.5)];
    let tl = -clamp(k * c.apex, -1, 1) * (HW - 1.4) + Math.sin(this.t * c.weaveF + this.seed) * c.weave;
    for (const o of racers) {
      if (o === this) continue;
      const ds = o.s - this.s;
      if (ds > 0 && ds < 22 && Math.abs(o.lat - this.lat) < 2.6 && this.speed > o.speed - 2) {
        let pass = o.lat + (o.lat > 0 ? -3.2 : 3.2);
        if (Math.abs(pass) > HW - 1) pass = o.lat + (o.lat > 0 ? 3.2 : -3.2);
        tl = pass;
        if (ds < 5.5) this.speed = Math.min(this.speed, o.speed + 0.5); // only to avoid an imminent rear-end
      }
    }
    tl = clamp(tl, -(HW - 1.1), HW - 1.1);
    // rivals running alongside each other hold their own side of the road
    for (const o of racers) {
      const gap = o.isPlayer ? 2.5 : 2.7;
      if (o === this || Math.abs(o.s - this.s) > (o.isPlayer ? 8 : 7)) continue;
      if (this.lat <= o.lat) tl = Math.min(tl, o.lat - gap);
      else tl = Math.max(tl, o.lat + gap);
    }
    tl = clamp(tl, -(RAIL - 1.2), RAIL - 1.2);
    const dl = clamp(tl - this.lat, -c.latRate * dt, c.latRate * dt);
    this.lat += dl;
    this.latVel += (dl / dt - this.latVel) * Math.min(1, dt * 6);
    this.s = Math.min(this.s + this.speed * dt, t.total - 2);
    this.place();
  }
  nudge(ds, dl) {
    this.s += ds;
    this.lat = clamp(this.lat + dl, -(RAIL - 1), RAIL - 1);
  }
  place() {
    const t = this.track;
    this.mesh.position.copy(t.pointAt(this.s, this.lat));
    this.mesh.rotation.y = t.headingAt(this.s) - Math.atan2(this.latVel, Math.max(this.speed, 4));
    this.mesh.rotation.x = t.pitchAt(this.s);
  }
}
