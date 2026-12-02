// =============================================================================
// track.js: builds the road itself
// =============================================================================
// This is where a track is born. buildTrack(scene, theme) does it in steps:
//
//   1. CENTRE LINE: pick ~50 random points that wind left/right and up/down
//      (using the theme's seed, so the same track appears every time), then
//      draw a smooth curve through them.
//   2. SAMPLE it every ~2 m. For each sample we store:
//        P = position, H = heading (which way the road points),
//        R = "right" direction, K = curvature (how sharp the bend is).
//   3. ROAD SURFACE: a long strip of triangles following the curve.
//   4. TERRAIN: strips of ground either side (cliffs, beach, pavement...).
//   5. SHORTCUTS: alternate paths across the inside of big bends. Kinds:
//        sand, narrow, alley, bus (jump over a wrecked bus),
//        gap (jump a broken bridge), narrowBridge, mega (giant jump).
//   6. GUARDRAILS and the START / FINISH gantries.
//
// It returns a `track` object full of helper functions the rest of the game
// uses, e.g. pointAt(s, lat) for "where is this spot on the road?" and
// groundY(s, lat) for "how high is the ground here?".
//
// Also exports small helpers used by other files: HW (half the road width),
// RAIL (where the guardrails are), makeRng (repeatable random numbers),
// wrap (keep an angle between -PI and PI) and canvasTex (draw a texture).
// =============================================================================
import * as THREE from 'three';

export const HW = 6;            // road half width
export const RAIL = HW + 1.4;   // guardrail lateral offset

// A repeatable random number generator: the same seed always gives the same
// sequence, so a track looks identical every time you play it.
export function makeRng(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Keep an angle between -PI and PI (so turning "350 degrees" becomes "-10 degrees").
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const noise1 = (x) => Math.sin(x * 0.013) * 0.5 + Math.sin(x * 0.037 + 1.3) * 0.3 + Math.sin(x * 0.091 + 4.1) * 0.2;

// Draw a picture on a hidden canvas and turn it into a texture for 3D objects.
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ramp: length L along +Z, height from h0 to h1, width W
function extrudeWedge(L, h0, h1, W) {
  const shape = new THREE.Shape([new THREE.Vector2(-L / 2, 0), new THREE.Vector2(L / 2, 0), new THREE.Vector2(L / 2, h1), new THREE.Vector2(-L / 2, h0)]);
  return new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(W / 2, 0, 0);
}

export function buildTrack(scene, theme) {
  const rand = makeRng(theme.seed);
  const y0 = theme.id === 'beach' ? 10 : 0;

  // --- centerline control points: winding, descending, never doubling back
  const ctrl = [new THREE.Vector3(0, y0, -80), new THREE.Vector3(0, y0, 0)];
  let x = 0, y = y0, z = 0, h = 0, dir = 1;
  for (let i = 0; i < 50; i++) {
    let len = 55 + rand() * 45;
    if (i > 1) {
      if (rand() < 0.4) dir = -dir;
      const [tb, tr, sc, sa] = theme.turn;
      const sharp = rand() < sc ? sa : 0;
      h = THREE.MathUtils.clamp(h + dir * (tb + rand() * tr + sharp), -theme.clampH, theme.clampH);
      y = theme.elev(i, rand(), y);
    } else len = 80;
    x += Math.sin(h) * len; z += Math.cos(h) * len;
    ctrl.push(new THREE.Vector3(x, y, z));
  }
  // straight run-off after finish
  ctrl.push(new THREE.Vector3(x + Math.sin(h) * 120, y - 3, z + Math.cos(h) * 120));
  for (const d of [240, 360, 480, 600]) ctrl.push(new THREE.Vector3(x + Math.sin(h) * d, y - d / 40, z + Math.cos(h) * d));

  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  const total = curve.getLength();
  const N = Math.floor(total / 2);
  const step = total / N;
  const P = curve.getSpacedPoints(N);
  const T = [], TF = [], R = [], H = [], K = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(N, i + 1)];
    const t = b.clone().sub(a).normalize();
    T.push(t);
    const tf = new THREE.Vector3(t.x, 0, t.z).normalize();
    TF.push(tf);
    R.push(new THREE.Vector3(-tf.z, 0, tf.x));
    H.push(Math.atan2(tf.x, tf.z));
  }
  for (let i = 0; i <= N; i++) {
    const a = Math.max(0, i - 5), b = Math.min(N, i + 5);
    K[i] = b > a ? wrap(H[b] - H[a]) / ((b - a) * step) : 0;
  }

  const idxAt = (s) => Math.max(0, Math.min(N - 1, Math.floor(s / step)));
  const tmpR = new THREE.Vector3();
  const track = {
    N, step, total, P, T, TF, R, H, K,
    startS: 60, finishS: total - 520,
    idxAt,
    pointAt(s, lat, out = new THREE.Vector3()) {
      const i = idxAt(s), f = THREE.MathUtils.clamp(s / step - i, 0, 1);
      out.lerpVectors(P[i], P[i + 1], f);
      tmpR.lerpVectors(R[i], R[i + 1], f).normalize();
      out.x += tmpR.x * lat; out.z += tmpR.z * lat;
      return out;
    },
    headingAt(s) {
      const i = idxAt(s), f = s / step - i;
      return H[i] + wrap(H[i + 1] - H[i]) * f;
    },
    pitchAt(s) { return -Math.asin(T[idxAt(s)].y); },
    project(px, pz, hint) {
      let best = hint, bd = Infinity;
      for (let j = Math.max(0, hint - 30), e = Math.min(N, hint + 30); j <= e; j++) {
        const dx = px - P[j].x, dz = pz - P[j].z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = j; }
      }
      const p = P[best], dx = px - p.x, dz = pz - p.z;
      return {
        i: best,
        s: THREE.MathUtils.clamp(best * step + dx * TF[best].x + dz * TF[best].z, 0, total - 1),
        lat: dx * R[best].x + dz * R[best].z,
      };
    },
    // is (x,z) close to a part of the road that is NOT near sample i?
    nearOtherRoad(px, pz, i, margin) {
      const m2 = margin * margin;
      for (let j = 0; j <= N; j += 5) {
        if (Math.abs(j - i) < 30) continue;
        const dx = px - P[j].x, dz = pz - P[j].z;
        if (dx * dx + dz * dz < m2) return j;
      }
      return -1;
    },
    heightAt(side, off, s) {
      const i = idxAt(s), pr = theme.profile(side, s, P[i].y), o = pr.off.map((v, c) => (c ? RAIL + v : HW));
      for (let c = 1; c < o.length; c++) if (off <= o[c]) return pr.h[c - 1] + (pr.h[c] - pr.h[c - 1]) * (off - o[c - 1]) / (o[c] - o[c - 1]);
      return pr.h[pr.h.length - 1];
    },
  };

  // --- road surface
  const roadTex = canvasTex(256, 512, (g, w, hh) => {
    g.fillStyle = theme.road.base; g.fillRect(0, 0, w, hh);
    for (let i = 0; i < 4000; i++) {
      const v = 30 + Math.random() * 40;
      g.fillStyle = `rgba(${v},${v - 4},${v + 6},0.5)`;
      g.fillRect(Math.random() * w, Math.random() * hh, 2, 2);
    }
    g.fillStyle = theme.road.edge; g.fillRect(8, 0, 7, hh); g.fillRect(w - 15, 0, 7, hh);
    g.fillStyle = theme.road.center; g.fillRect(w / 2 - 4, 0, 8, hh / 2);
  });
  roadTex.wrapT = THREE.RepeatWrapping;
  {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const p = P[i], r = R[i];
      pos.push(p.x - r.x * HW, p.y, p.z - r.z * HW, p.x + r.x * HW, p.y, p.z + r.z * HW);
      uv.push(0, i * step / 14, 1, i * step / 14);
      if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: roadTex, side: THREE.DoubleSide, emissive: theme.road.glow ? '#ffffff' : '#000000', emissiveMap: theme.road.glow ? roadTex : null, emissiveIntensity: theme.road.glow })));
  }

  // --- terrain strips either side of the road (shape + colours from theme)
  const tmpC = new THREE.Color(), cA = new THREE.Color(), cB = new THREE.Color();
  for (const side of [-1, 1]) {
    const C = 6, pos = [], col = [], idx = [];
    let rows = 0;
    for (let i = 0; i <= N; i += 2, rows++) {
      const p = P[i], r = R[i], pr = theme.profile(side, i * step, p.y);
      for (let c = 0; c < C; c++) {
        const o = c ? RAIL + pr.off[c] : HW;
        const px = p.x + r.x * side * o, pz = p.z + r.z * side * o;
        let py = p.y + pr.h[c];
        if (c > 0) {
          const j = track.nearOtherRoad(px, pz, i, RAIL + 10);
          if (j >= 0) py = Math.min(py, P[j].y - 3);
        }
        pos.push(px, py, pz);
        const cc = theme.colors(side, c);
        if (Array.isArray(cc)) tmpC.copy(cA.set(cc[0])).lerp(cB.set(cc[1]), 0.5 + 0.5 * noise1(i * 7.3 + c * 91));
        else tmpC.set(cc);
        tmpC.offsetHSL(0, 0, (Math.sin(i * 12.9898 + c * 78.233) * 0.5) * 0.04);
        col.push(tmpC.r, tmpC.g, tmpC.b);
      }
    }
    for (let rI = 0; rI < rows - 1; rI++)
      for (let c = 0; c < C - 1; c++) {
        const a = rI * C + c;
        idx.push(a, a + C, a + 1, a + 1, a + C, a + C + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })));
  }

  // --- shortcuts: alternate routes across the inside of big bends; each theme lists the kinds it gets
  const KINDS = {
    sand: { w: 5, edge: 14, min: 30, sign: 'SHORTCUT' },
    narrow: { w: 2.6, edge: 14, min: 25, sign: 'NARROW ROUTE' },
    alley: { w: 2.8, edge: 2.4, min: 25, walls: true, sign: 'BACK ALLEY' },
    bus: { w: 5, edge: 14, min: 40, jump: 'bus', sign: 'DANGER: JUMP' },
    gap: { w: 5, edge: 4.3, min: 33, bridge: true, cliff: true, jump: 'gap', sign: 'BROKEN BRIDGE' },
    narrowBridge: { w: 2.6, edge: 2.0, min: 18, bridge: true, cliff: true, sign: 'NARROW BRIDGE' },
    mega: { w: 5.5, edge: 4.8, min: 45, bridge: true, jump: 'mega', elev: 9, sign: 'GIANT JUMP' },
  };
  track.shortcuts = [];
  const SC = theme.shortcuts;
  if (SC) {
    const peaks = [];
    for (let i = 70; i < N - 70; i++) { const k = Math.abs(K[i]); if (k >= 0.004 && k >= Math.abs(K[i - 1]) && k >= Math.abs(K[i + 1])) peaks.push(i); }
    const bez = (A, c1x, c1z, c2x, c2z, B, f) => { const u = 1 - f; return [u * u * u * A.x + 3 * u * u * f * c1x + 3 * u * f * f * c2x + f * f * f * B.x, u * u * u * A.z + 3 * u * u * f * c1z + 3 * u * f * f * c2z + f * f * f * B.z]; };
    for (const kind of SC.kinds) {
      const kd = KINDS[kind];
      let best = null;
      for (const i of peaks) {
        const sc = i * step, side = K[i] < 0 ? 1 : -1;
        if ((kd.cliff && side < 0) || sc < track.startS + 250 || sc > track.finishS - 250) continue;
        for (let L = 50; L <= 170; L += 15) {
          const sa = sc - L, sb = sc + L;
          if (track.shortcuts.some((z) => sa < z.sb + 150 && sb > z.sa - 150)) continue;
          const A = track.pointAt(sa, side * 2), B = track.pointAt(sb, side * 2);
          const d = Math.hypot(B.x - A.x, B.z - A.z) / 3, ta = TF[idxAt(sa)], tb = TF[idxAt(sb)];
          const c1x = A.x + ta.x * d, c1z = A.z + ta.z * d, c2x = B.x - tb.x * d, c2z = B.z - tb.z * d;
          let len = 0, lx = A.x, lz = A.z;
          for (let k2 = 1; k2 <= 40; k2++) { const [x, z] = bez(A, c1x, c1z, c2x, c2z, B, k2 / 40); len += Math.hypot(x - lx, z - lz); lx = x; lz = z; }
          const saving = (sb - sa) - len;
          if (best && saving <= best.saving) continue;
          let ok = true, maxLat = 0;
          const pts = [];
          for (let k2 = 0; k2 <= 40 && ok; k2++) {
            const f = k2 / 40, [x, z] = bez(A, c1x, c1z, c2x, c2z, B, f);
            const pr = track.project(x, z, idxAt(sa + (sb - sa) * f)), sl = pr.lat * side;
            if (k2 > 6 && k2 < 34 && sl < HW - 0.5) ok = false;
            // bridges run level between the two ends (the giant jump rises onto a tall steel causeway)
            const lift = kd.elev ? kd.elev * THREE.MathUtils.smoothstep(f, 0, 0.25) * (1 - THREE.MathUtils.smoothstep(f, 0.75, 1)) : 0;
            const y = kd.bridge ? A.y + (B.y - A.y) * f + lift : P[pr.i].y + track.heightAt(side, Math.max(HW, sl), pr.s);
            if ((!kd.bridge && (y < SC.minY || Math.abs(y - P[pr.i].y) > SC.maxDy)) || sl > 70 || track.nearOtherRoad(x, z, pr.i, RAIL + 8) >= 0) ok = false;
            maxLat = Math.max(maxLat, sl);
            pts.push(new THREE.Vector3(x, y, z));
          }
          if (ok && maxLat > 12) best = { sa, sb, side, maxLat, A, B, pts, saving };
        }
      }
      if (best && best.saving > kd.min) track.shortcuts.push(Object.assign(best, kd, { kind }));
    }
  }
  const segDist = (x, z, a, b) => {
    const dx = b.x - a.x, dz = b.z - a.z, f = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(x - (a.x + dx * f), z - (a.z + dz * f));
  };
  const pathDist = (x, z, c) => { let m = Infinity; for (let k = 1; k < c.pts.length; k++) m = Math.min(m, segDist(x, z, c.pts[k - 1], c.pts[k])); return m; };
  track.shortcutAt = (s, lat) => track.shortcuts.find((z) => lat * z.side > 0 && s > z.sa - 1 && s < z.sb + 1);
  track.nearShortcut = (x, z, m) => track.shortcuts.some((c) => pathDist(x, z, c) < m + c.w - 5);
  // distance along each path + jump layout
  for (const c of track.shortcuts) {
    c.cum = [0];
    for (let k = 1; k < c.pts.length; k++) c.cum.push(c.cum[k - 1] + Math.hypot(c.pts[k].x - c.pts[k - 1].x, c.pts[k].z - c.pts[k - 1].z));
    c.len = c.cum[c.cum.length - 1];
    const m = c.len * 0.5;
    if (c.jump === 'bus') c.jump = { r0: m - 14, o0: m, o1: m + 12, l1: m + 24, h: 2.6, hl: 2.0, top: 2.4 };
    else if (c.jump === 'gap') c.jump = { r0: m - 16, o0: m, o1: m + 18, l1: m + 18, h: 2.4, hl: 0, top: -1, gap: true };
    else if (c.jump === 'mega') c.jump = { r0: m - 24, o0: m - 4, o1: m + 26, l1: m + 26, h: 3.4, hl: 0, top: -1, gap: true, mega: true };
    else c.jump = null;
  }
  const jumpH = (j, a) => (!j ? 0 : j.gap && a > j.o0 && a < j.o1 ? -80 : a > j.r0 && a < j.o0 ? j.h * (a - j.r0) / (j.o0 - j.r0) : a >= j.o1 && a < j.l1 ? j.hl * (1 - (a - j.o1) / (j.l1 - j.o1)) : 0);
  // where am I along a shortcut path, and how high is its surface there?
  track.pathInfo = (c, x, z) => {
    let bk = 1, bf = 0, bd = Infinity, nx = 0, nz = 0;
    for (let k = 1; k < c.pts.length; k++) {
      const a = c.pts[k - 1], b = c.pts[k], dx = b.x - a.x, dz = b.z - a.z;
      const f = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = Math.hypot(x - (a.x + dx * f), z - (a.z + dz * f));
      if (d < bd) { bd = d; bk = k; bf = f; nx = a.x + dx * f; nz = a.z + dz * f; }
    }
    const a = c.pts[bk - 1], b = c.pts[bk], along = c.cum[bk - 1] + (c.cum[bk] - c.cum[bk - 1]) * bf;
    const base = a.y + (b.y - a.y) * bf + 0.14;
    return { d: bd, along, base, ground: base + jumpH(c.jump, along), nx, nz };
  };
  track.groundAt = (s, lat, x, z) => {
    const c = track.shortcutAt(s, lat);
    if (c) { const pi = track.pathInfo(c, x, z); if (pi.d < c.w + 0.5) return pi.ground; }
    return track.groundY(s, lat);
  };
  track.groundY = (s, lat) => {
    if (Math.abs(lat) <= HW) return track.pointAt(s, lat).y;
    return P[idxAt(s)].y + track.heightAt(Math.sign(lat), Math.abs(lat), s) + 0.1;
  };
  const inGap = (side, s) => track.shortcuts.some((z) => z.side === side && s > z.sa - 2 && s < z.sb + 2);
  for (const c of track.shortcuts) {
    const pos = [], idx = [], j = c.jump;
    const inHole = (k) => j?.gap && c.cum[k] > j.o0 && c.cum[k - 1] < j.o1;
    c.pts.forEach((p, k) => {
      const q0 = c.pts[Math.max(0, k - 1)], q1 = c.pts[Math.min(c.pts.length - 1, k + 1)];
      const dx = q1.x - q0.x, dz = q1.z - q0.z, len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len;
      pos.push(p.x - nx * c.w, p.y + 0.14, p.z - nz * c.w, p.x + nx * c.w, p.y + 0.14, p.z + nz * c.w);
      if (k && !inHole(k)) { const a = (k - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const deckCol = c.bridge ? (c.kind === 'mega' ? '#5c5866' : theme.bridgeColor || '#7a5638') : theme.pathColor || '#b98a52';
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: deckCol, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    // bridges: pillars + side rails (none across a gap); alleys: tall walls with a neon edge
    if (c.bridge || c.walls) {
      const mat = new THREE.MeshLambertMaterial({ color: c.walls ? '#24222e' : c.kind === 'mega' ? '#3c3a44' : theme.bridgeRail || '#4a3424' });
      const glow = c.walls ? new THREE.MeshBasicMaterial({ color: '#ff3cc8' }) : c.kind === 'mega' ? new THREE.MeshBasicMaterial({ color: '#ffc21a' }) : null;
      c.pts.forEach((p, k) => {
        if (k === c.pts.length - 1) return;
        const q = c.pts[k + 1], hd = Math.atan2(q.x - p.x, q.z - p.z), L = Math.hypot(q.x - p.x, q.z - p.z);
        const nearHole = j?.gap && c.cum[k + 1] > j.o0 - 2 && c.cum[k] < j.o1 + 2;
        if (c.bridge && k % 3 === 0 && k > 0 && !nearHole) { const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 70, 6), mat); pil.position.set(p.x, p.y - 35, p.z); scene.add(pil); }
        if (nearHole || (c.walls && (k < 3 || k > c.pts.length - 4))) return;
        const hgt = c.walls ? 3.6 : 0.15, yy = c.walls ? 1.8 : 0.9;
        for (const sx of [-1, 1]) {
          const ox = Math.cos(hd) * sx * (c.w + 0.15), oz = -Math.sin(hd) * sx * (c.w + 0.15);
          const rl = new THREE.Mesh(new THREE.BoxGeometry(c.walls ? 0.4 : 0.15, hgt, L + 0.05), mat);
          rl.position.set((p.x + q.x) / 2 + ox, (p.y + q.y) / 2 + yy, (p.z + q.z) / 2 + oz); rl.rotation.y = hd; scene.add(rl);
          if (glow) { const g2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, L + 0.05), glow); g2.position.set(rl.position.x, (p.y + q.y) / 2 + (c.walls ? 3.65 : 1.0), rl.position.z); g2.rotation.y = hd; scene.add(g2); }
        }
      });
    }
    if (j) { // kicker ramp (+ wrecked neon bus and landing ramp in the city)
      const at = (a) => { let k = 1; while (k < c.cum.length - 1 && c.cum[k] < a) k++; const p0 = c.pts[k - 1], p1 = c.pts[k], f = (a - c.cum[k - 1]) / (c.cum[k] - c.cum[k - 1]); return { x: p0.x + (p1.x - p0.x) * f, y: p0.y + (p1.y - p0.y) * f + 0.14, z: p0.z + (p1.z - p0.z) * f, h: Math.atan2(p1.x - p0.x, p1.z - p0.z) }; };
      const rampMat = new THREE.MeshLambertMaterial({ color: j.mega ? '#d8a21a' : '#3a3648' }), neonMat = new THREE.MeshBasicMaterial({ color: j.mega ? '#111111' : '#ffd23c' });
      const wedge = (a0, a1, h0, h1) => {
        const p = at((a0 + a1) / 2), L = a1 - a0, W = c.w * 2 - 0.4;
        const g = new THREE.Group();
        g.add(new THREE.Mesh(extrudeWedge(L, h0, h1, W), rampMat));
        for (const sx of [-W / 2, W / 2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, Math.hypot(L, h1 - h0)), neonMat); e.position.set(sx, (h0 + h1) / 2 + 0.05, 0); e.rotation.x = -Math.atan2(h1 - h0, L); g.add(e); }
        g.position.set(p.x, p.y, p.z); g.rotation.y = p.h; scene.add(g);
      };
      wedge(j.r0, j.o0, 0, j.h);
      if (!j.gap) {
        wedge(j.o1, j.l1, j.hl, 0);
        const bp = at((j.o0 + j.o1) / 2), bus = new THREE.Group();
        bus.add(new THREE.Mesh(new THREE.BoxGeometry(7.6, j.top - 0.1, j.o1 - j.o0 - 1), new THREE.MeshLambertMaterial({ color: '#ff3cc8' })));
        bus.children[0].position.y = (j.top - 0.1) / 2;
        for (const yy of [0.8, 1.6]) { const st = new THREE.Mesh(new THREE.BoxGeometry(7.7, 0.12, j.o1 - j.o0 - 0.8), new THREE.MeshBasicMaterial({ color: '#2ef2ff' })); st.position.y = yy; bus.add(st); }
        bus.position.set(bp.x, bp.y, bp.z); bus.rotation.y = bp.h + 0.08; scene.add(bus);
      }
    }
    // warning sign before the entry
    const danger = c.jump && c.jump.top !== 2.4 || c.kind === 'bus';
    // glowing themed markers along both edges + painted arrows on the road leading in
    const glowCol = { mountain: '#ffb35a', beach: '#ff7a3c', city: '#ff3cc8', construction: '#ff7a1a', atlantis: '#7ef0ff' }[theme.id] || '#ffb35a';
    const marks = c.pts.filter((p, k) => k % 3 === 1 && !(j?.gap && c.cum[k] > j.o0 - 3 && c.cum[k] < j.o1 + 3)).length * 2;
    const postI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 1.3, 6).translate(0, 0.65, 0), new THREE.MeshLambertMaterial({ color: theme.rail.post }), marks);
    const capI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 1.4, 0), new THREE.MeshBasicMaterial({ color: glowCol }), marks);
    const mm = new THREE.Matrix4();
    let mi = 0;
    c.pts.forEach((p, k) => {
      if (k % 3 !== 1 || (j?.gap && c.cum[k] > j.o0 - 3 && c.cum[k] < j.o1 + 3)) return;
      const q = c.pts[Math.min(c.pts.length - 1, k + 1)], hd = Math.atan2(q.x - p.x, q.z - p.z);
      for (const sx of [-1, 1]) {
        const off = c.w + (c.walls ? -0.3 : 0.5);
        mm.makeRotationY(hd).setPosition(p.x + Math.cos(hd) * sx * off, p.y + (c.bridge ? 0.15 : 0), p.z - Math.sin(hd) * sx * off);
        postI.setMatrixAt(mi, mm); capI.setMatrixAt(mi, mm); mi++;
      }
    });
    scene.add(postI, capI);
    const chev = new THREE.Shape([[-1.1, -0.5], [0, 0.6], [1.1, -0.5], [1.1, -1.1], [0, 0], [-1.1, -1.1]].map(([x, y]) => new THREE.Vector2(x, y)));
    const chevMat = new THREE.MeshBasicMaterial({ color: glowCol, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    for (const [ds, lat] of [[-48, 0.6], [-34, 1.8], [-20, 3.0], [-8, 4.2]]) {
      const si2 = idxAt(c.sa + ds), pp = track.pointAt(c.sa + ds, c.side * lat);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(chev).rotateX(-Math.PI / 2).scale(1.5, 1, 2.1), chevMat);
      m.position.set(pp.x, pp.y + 0.04, pp.z);
      m.rotation.y = H[si2] - c.side * 0.45 + Math.PI; // points forward and toward the shortcut
      scene.add(m);
    }
    const sTex = canvasTex(320, 96, (g, w, h) => {
      g.fillStyle = theme.signBg || '#7a4a26'; g.fillRect(0, 0, w, h);
      if (danger) { g.fillStyle = '#ffc21a'; for (let x = -40; x < w; x += 40) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 20, h); g.lineTo(x + 40, h - 14); g.lineTo(x + 20, h - 14); g.fill(); } }
      g.fillStyle = theme.signInk || '#f4e2b8'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center';
      g.fillText(c.side > 0 ? `${c.sign} ↘` : `↙ ${c.sign}`, w / 2, 56, w - 16);
    });
    const wood = new THREE.MeshLambertMaterial({ color: '#4a3a30' });
    const sg = new THREE.Group(), si = idxAt(c.sa - 30), sp = P[si];
    const board = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.4, 0.12), [wood, wood, wood, wood, new THREE.MeshBasicMaterial({ map: sTex }), wood]);
    board.position.y = 2.6;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), wood);
    post.position.y = 1.3;
    sg.add(board, post);
    const so = c.side * (RAIL + 1.6);
    sg.position.set(sp.x + R[si].x * so, sp.y + track.heightAt(c.side, RAIL + 1.6, c.sa - 30), sp.z + R[si].z * so);
    sg.rotation.y = H[si] + Math.PI;
    scene.add(sg);
  }

  // --- guardrails, posts, reflectors
  {
    const pos = [], idx = [];
    for (const side of [-1, 1]) {
      const base = pos.length / 3;
      let rows = 0;
      for (let i = 0; i <= N; i += 2, rows++) {
        const p = P[i], r = R[i], px = p.x + r.x * side * RAIL, pz = p.z + r.z * side * RAIL;
        pos.push(px, p.y + 0.45, pz, px, p.y + 0.85, pz);
      }
      for (let k = 0; k < rows - 1; k++) { if (inGap(side, k * 2 * step) || inGap(side, (k + 1) * 2 * step)) continue; const a = base + k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, theme.rail.glow ? new THREE.MeshBasicMaterial({ color: theme.rail.color, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ color: theme.rail.color, side: THREE.DoubleSide })));

    const postEvery = 3, count = Math.floor(N / postEvery) + 1;
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.95, 0.16), new THREE.MeshLambertMaterial({ color: theme.rail.post }), count * 2);
    const refl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.14, 0.22), new THREE.MeshBasicMaterial({ color: theme.rail.refl }), count * 2);
    const m = new THREE.Matrix4();
    let n = 0, nr = 0;
    for (let i = 0; i <= N; i += postEvery) {
      for (const side of [-1, 1]) {
        if (inGap(side, i * step)) continue;
        const p = P[i], r = R[i], px = p.x + r.x * side * (RAIL + 0.1), pz = p.z + r.z * side * (RAIL + 0.1);
        m.makeRotationY(H[i]).setPosition(px, p.y + 0.47, pz);
        posts.setMatrixAt(n++, m);
        if ((i / postEvery) % 4 === 0) { m.setPosition(px, p.y + 1.0, pz); refl.setMatrixAt(nr++, m); }
      }
    }
    posts.count = n; refl.count = nr;
    scene.add(posts, refl);
  }

  // --- start / finish gantries
  const startTex = canvasTex(512, 64, (g, w, hh) => {
    g.fillStyle = '#16101e'; g.fillRect(0, 0, w, hh);
    g.fillStyle = '#ffb35a'; g.font = 'italic bold 40px sans-serif'; g.textAlign = 'center'; g.fillText(theme.title, w / 2, 46, w - 24);
  });
  const finTex = canvasTex(512, 64, (g, w, hh) => {
    for (let xx = 0; xx < 32; xx++) for (let yy = 0; yy < 4; yy++) { g.fillStyle = (xx + yy) % 2 ? '#111' : '#eee'; g.fillRect(xx * 16, yy * 16, 16, 16); }
  });
  const gantry = (s, tex) => {
    const i = idxAt(s), p = P[i], g = new THREE.Group();
    const postM = new THREE.MeshLambertMaterial({ color: '#2a2230' });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 6.5, 0.35), postM);
      post.position.set(side * (RAIL + 0.6), 3.25, 0);
      g.add(post);
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry((RAIL + 0.6) * 2, 1.4, 0.2),
      [postM, postM, postM, postM, new THREE.MeshBasicMaterial({ map: tex }), new THREE.MeshBasicMaterial({ map: tex })]);
    banner.position.y = 6;
    g.add(banner);
    g.position.copy(p);
    g.rotation.y = H[i] + Math.PI; // text faces oncoming cars
    scene.add(g);
  };
  gantry(track.startS + 6, startTex);
  gantry(track.finishS, finTex);

  let minY = Infinity;
  for (const p of P) minY = Math.min(minY, p.y);
  track.minY = minY;
  track.gravity = theme.gravity; // Atlantis: floaty underwater jumps
  return track;
}
