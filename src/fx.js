// =============================================================================
// fx.js: visual effects
// =============================================================================
//   createFx    sparks (from crashes and scraping barriers) and white speed
//               lines that rush past at high speed / while using nitro
//   makeFlames  blue exhaust flames shown while nitro is firing
//   confetti    a burst of confetti over the screen when you win
//   makeBubble  the speech bubbles that float above the rival cars
//
// Particles are many tiny points stored in one big list of numbers
// (a Float32Array), which is much faster than making an object for each.
// =============================================================================
import * as THREE from 'three';

// Sparks (world-space particles), speed lines (camera-space streaks), nitro flames.
export function createFx(scene, camera) {
  // ---- sparks
  const N = 260, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffc45a', size: 0.14, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  let next = 0;
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -1e4;
  function emitSparks(x, y, z, vx, vz, count = 6) {
    for (let k = 0; k < count; k++) {
      const i = next; next = (next + 1) % N;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = vx * 0.6 + (Math.random() - 0.5) * 5;
      vel[i * 3 + 1] = 1.5 + Math.random() * 4;
      vel[i * 3 + 2] = vz * 0.6 + (Math.random() - 0.5) * 5;
      life[i] = 0.35 + Math.random() * 0.35;
    }
  }

  // ---- speed lines: streaks around the view edge rushing past the camera
  const L = 70, lp = new Float32Array(L * 6), seeds = [];
  for (let i = 0; i < L; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.9 + Math.random() * 1.2;
    seeds.push({ x: Math.cos(a) * r * 1.6, y: Math.sin(a) * r * 0.9, z: -2 - Math.random() * 10 });
  }
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  const lmat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const lines = new THREE.LineSegments(lgeo, lmat);
  lines.frustumCulled = false;
  camera.add(lines);

  return {
    emitSparks,
    // speedAmt 0..1 (top speed / nitro)
    update(dt, speedAmt) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        vel[i * 3 + 1] -= 14 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (life[i] <= 0) pos[i * 3 + 1] = -1e4;
      }
      geo.attributes.position.needsUpdate = true;

      lmat.opacity = speedAmt * 0.3;
      lines.visible = speedAmt > 0.01;
      if (!lines.visible) return;
      const v = 40 + speedAmt * 90, len = 0.6 + speedAmt * 2.2;
      seeds.forEach((sd, i) => {
        sd.z += v * dt;
        if (sd.z > -0.5) sd.z = -12 - Math.random() * 4;
        lp.set([sd.x, sd.y, sd.z, sd.x * 1.04, sd.y * 1.04, sd.z + len], i * 6);
      });
      lgeo.attributes.position.needsUpdate = true;
    },
    dispose() { camera.remove(lines); lgeo.dispose(); lmat.dispose(); },
  };
}

// exhaust flames shown while nitro fires (third-person / rear views)
export function makeFlames() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: '#59d8ff', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const core = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const x of [-0.45, 0.45]) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.3, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.65), mat);
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.7, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.35), core);
    f.position.set(x, 0.4, -2.25); c.position.copy(f.position);
    g.add(f, c);
  }
  g.visible = false;
  return g;
}

// confetti burst over the whole screen (2D canvas overlay)
export function confetti() {
  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:20';
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d'), dpr = Math.min(devicePixelRatio, 2);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const cols = ['#ffd23c', '#ff5f7a', '#2ef2ff', '#6dff9c', '#b46cff', '#ffffff'];
  const bits = Array.from({ length: 180 }, () => ({
    x: cv.width * (0.2 + Math.random() * 0.6), y: cv.height * 0.35, vx: (Math.random() - 0.5) * 18 * dpr, vy: (-8 - Math.random() * 14) * dpr,
    r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, w: (6 + Math.random() * 6) * dpr, h: (3 + Math.random() * 4) * dpr, c: cols[Math.floor(Math.random() * cols.length)],
  }));
  const t0 = performance.now();
  const step = (now) => {
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const b of bits) {
      b.vy += 0.45 * dpr; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.globalAlpha = Math.max(0, 1 - t / 4);
      ctx.fillStyle = b.c; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
    }
    if (t < 4) requestAnimationFrame(step); else cv.remove();
  };
  requestAnimationFrame(step);
}

// speech bubbles that float above a rival car
export function makeBubble(color) {
  const el = document.createElement('div');
  el.className = 'bubble';
  el.style.setProperty('--c', color);
  document.body.appendChild(el);
  let until = 0;
  const v = new THREE.Vector3();
  return {
    say(text, secs = 2.6) { el.textContent = text; until = performance.now() + secs * 1000; },
    clear() { until = 0; el.style.opacity = 0; },
    update(obj, camera, maxDist = 90) {
      const on = performance.now() < until;
      if (!on) { el.style.opacity = 0; return; }
      obj.getWorldPosition(v); v.y += 2.4;
      const d = v.distanceTo(camera.getWorldPosition(new THREE.Vector3()));
      v.project(camera);
      if (v.z > 1 || d > maxDist || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { el.style.opacity = 0; return; }
      el.style.opacity = 1;
      el.style.transform = `translate(-50%, -100%) translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px)`;
    },
  };
}
