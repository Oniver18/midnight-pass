// =============================================================================
// audio.js: all the sound effects
// =============================================================================
// There are NO sound files in this game. Every sound is made from scratch
// with the browser's Web Audio API, by mixing simple waves and noise:
//
//   engines       a V8-like wave played faster as revs rise, with gear
//                 changes; the rivals have their own engines too
//   tyre squeal, wind, crowd cheering
//   one-shots     beeps, crashes, whooshes, chimes, the victory fanfare
//
// GameAudio.init() must be called after a click or key press, because
// browsers don't allow sound to start on its own.
// =============================================================================
const GEARS = [13, 22, 31, 40, 50, 65];

function saturator(ctx, amount) {
  const ws = ctx.createWaveShaper(), n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(x * amount) / Math.tanh(amount); }
  ws.curve = curve;
  ws.oversample = '2x';
  return ws;
}

// one 4-stroke cycle of a V8: strong 8th harmonic (firing), weaker uneven ones for the lumpy gas-engine feel
function engineWave(ctx, seed) {
  let r = seed;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const n = 56, real = new Float32Array(n), imag = new Float32Array(n);
  for (let h = 1; h < n; h++) {
    let a = h % 8 === 0 ? 1 : h % 4 === 0 ? 0.5 : h % 2 === 0 ? 0.22 : 0.1 + rnd() * 0.15;
    a *= Math.pow(8 / Math.max(h, 8), 0.8);
    const ph = rnd() * Math.PI * 2;
    real[h] = a * Math.cos(ph); imag[h] = a * Math.sin(ph);
  }
  return ctx.createPeriodicWave(real, imag);
}

export class GameAudio {
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());

    // master bus: compressor + a short mountain echo
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    const delay = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain(), damp = ctx.createBiquadFilter();
    delay.delayTime.value = 0.11; fb.gain.value = 0.28; wet.gain.value = 0.16; damp.type = 'lowpass'; damp.frequency.value = 1800;
    this.master.connect(delay); delay.connect(damp).connect(fb).connect(delay); damp.connect(wet).connect(comp);

    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loopNoise = (type, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master); src.start();
      return { f, g };
    };

    // player engine: V8 combustion-pulse waveform (uneven harmonics = burble) + firing-synced noise grit
    this.eFilter = ctx.createBiquadFilter(); this.eFilter.type = 'lowpass'; this.eFilter.Q.value = 0.7;
    const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 110; body.Q.value = 1; body.gain.value = 6;
    this.eGain = ctx.createGain(); this.eGain.gain.value = 0;
    const sum = ctx.createGain();
    sum.connect(saturator(ctx, 3)).connect(this.eFilter).connect(body).connect(this.eGain).connect(this.master);
    this.eOsc = ctx.createOscillator();
    this.eOsc.setPeriodicWave(engineWave(ctx, 11));
    const tone = ctx.createGain(); tone.gain.value = 0.55;
    this.eOsc.connect(tone).connect(sum);
    // noise gated by the firing pulses
    const nsrc = ctx.createBufferSource(); nsrc.buffer = buf; nsrc.loop = true;
    const nbp = ctx.createBiquadFilter(); nbp.type = 'bandpass'; nbp.frequency.value = 1100; nbp.Q.value = 0.8;
    const gate = ctx.createGain(); gate.gain.value = 0.12;
    const mod = ctx.createGain(); mod.gain.value = 0.35;
    this.eOsc.connect(mod).connect(gate.gain);
    this.grit = ctx.createGain(); this.grit.gain.value = 0.5;
    nsrc.connect(nbp).connect(gate).connect(this.grit).connect(sum);
    nsrc.start(); this.eOsc.start();

    // rivals: same recipe, lighter
    this.rivals = [0, 1].map((i) => {
      const o = ctx.createOscillator(); o.setPeriodicWave(engineWave(ctx, 23 + i * 7));
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 800;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(saturator(ctx, 2.5)).connect(f).connect(g).connect(this.master); o.start();
      return { o, g };
    });

    this.skid = loopNoise('bandpass', 1900, 2.5);
    this.wind = loopNoise('lowpass', 600, 0.7);
    this.crowd = loopNoise('bandpass', 1100, 0.6); // roar of the crowd near the barriers
    this.slipHum = loopNoise('bandpass', 380, 4); // airy hum while tucked in a slipstream
    this.gear = 0; this.liftT = 0; this.wasThrottle = false; this.rev = 950; this.limT = 0; this.limiter = false; this.gust = 0; this.shifted = false;
    this.vol = 1; this.fading = false;
  }

  rpm(speed) {
    const v = Math.abs(speed);
    let g = 0;
    while (g < GEARS.length - 1 && v > GEARS[g]) g++;
    const lo = g ? GEARS[g - 1] * 0.55 : 0;
    return { rpm: 950 + 4800 * Math.min(1, (v - lo) / (GEARS[g] - lo)), g };
  }

  update(p, throttle, rivals, dt, cheer = 0, slip = 0) {
    if (!this.ctx) return;
    this.vol = this.fading ? Math.max(0, this.vol - dt * 0.5) : 1; // fade car sounds after the finish
    const vol = this.vol, ctx = this.ctx, t = ctx.currentTime, k = 0.04;
    const { rpm, g } = this.rpm(p.speed);
    // standing still: free-revving engine with inertia and a bouncing rev limiter
    const still = Math.abs(p.speed) < 1.5;
    this.limiter = false;
    if (still) {
      this.rev += (throttle ? (this.rev < 6000 ? 9000 : 4500) : -3800) * dt;
      this.rev = Math.max(950, Math.min(7000, this.rev));
      if (throttle && this.rev > 6750) { // limiter: cut and bounce ~12 times a second
        this.limT += dt;
        this.limiter = Math.sin(this.limT * Math.PI * 24) > 0;
        if (this.limiter) this.rev = 6350;
      } else this.limT = 0;
    } else this.rev = rpm;
    const r = this.rev;
    // wind buffeting: a wandering random value that roughens level, tone and pitch as speed rises
    const v = Math.abs(p.speed), windAmt = Math.min(1, v / 55);
    this.gust += (Math.random() - 0.5) * dt * 9 - this.gust * dt * 2.5;
    const gust = Math.max(-1, Math.min(1, this.gust)) * windAmt;
    const fc = (r / 120) * (1 + (Math.random() - 0.5) * 0.012 + gust * 0.006); // cycle rate + combustion jitter
    this.eOsc.frequency.setTargetAtTime(fc, t, k);
    this.eFilter.frequency.setTargetAtTime((200 + r * (throttle ? 0.3 : 0.14)) * (1 + gust * 0.15), t, k);
    this.grit.gain.setTargetAtTime(throttle ? 0.55 : 0.25, t, 0.05);
    const level = (throttle ? 0.3 : 0.17) * vol * (1 - Math.abs(gust) * 0.15) * (this.limiter ? 0.35 : 1);
    if (g > this.gear && throttle) { // upshift: brief torque cut
      this.eGain.gain.cancelScheduledValues(t);
      this.eGain.gain.setTargetAtTime(level * 0.35, t, 0.015);
      this.eGain.gain.setTargetAtTime(level, t + 0.09, 0.05);
      this.shifted = true;
    } else this.eGain.gain.setTargetAtTime(level, t, this.limiter || this.limT ? 0.008 : 0.08);
    this.gear = g;

    // exhaust burble after lifting off, and a soft whump on upshifts
    if (this.wasThrottle && !throttle && r > 3000) this.liftT = still ? 0.6 + (r - 3000) / 5000 : 1.4;
    if (this.limiter && Math.random() < dt * 9) this.pop(0.18, vol); // limiter crackle
    this.wasThrottle = throttle;
    if (this.shifted) { this.shifted = false; this.pop(0.22, vol, 0.03); } // one soft whump per upshift
    if (this.liftT > 0) {
      this.liftT -= dt;
      if (Math.random() < dt * 7 * (0.3 + this.liftT)) this.pop(0.14 + Math.random() * 0.1, vol);
    }

    this.skid.g.gain.setTargetAtTime(Math.max(0, p.slip - 0.12) * 0.8 * vol, t, 0.05);
    this.wind.g.gain.setTargetAtTime((Math.min(0.17, v * 0.0026) + (p.offroad ? 0.3 : 0)) * vol, t, 0.1);
    this.wind.f.frequency.setTargetAtTime(p.offroad ? 250 : 400 + v * 12, t, 0.1);
    const tt = ctx.currentTime;
    this.crowd.g.gain.setTargetAtTime(cheer * 0.32 * vol * (0.75 + 0.25 * Math.sin(tt * 7.3) * Math.sin(tt * 2.9)), t, 0.15);
    this.crowd.f.frequency.setTargetAtTime(900 + 500 * Math.abs(Math.sin(tt * 1.7)), t, 0.2);
    this.slipHum.g.gain.setTargetAtTime(slip * 0.22 * vol, t, 0.2);
    this.slipHum.f.frequency.setTargetAtTime(300 + Math.abs(p.speed) * 6, t, 0.2);
    rivals.forEach((ai, i) => {
      const n = this.rivals[i];
      const dist = Math.hypot(ai.s - p.s, ai.lat - p.lat);
      n.o.frequency.setTargetAtTime(this.rpm(ai.speed).rpm / 120, t, k);
      n.g.gain.setTargetAtTime(Math.max(0, 0.13 * (1 - dist / 70)) * vol, t, 0.1);
    });
  }

  // soft exhaust burble: a warm low "blub" whose pitch falls, no sharp clicks
  pop(gain, vol, delay = 0) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = 'sine';
    const f0 = 95 + Math.random() * 35;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.12);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain * vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(lp).connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.16);
  }

  // short jingle: rising arpeggio for a win, two soft notes otherwise
  finish(won) {
    this.fading = true;
    if (!this.ctx) return;
    const notes = won ? [523, 659, 784, 1047] : [523, 392];
    const t0 = this.ctx.currentTime + 0.05;
    notes.forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      const t = t0 + i * 0.13, len = i === notes.length - 1 ? 0.7 : 0.2;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + len + 0.05);
    });
  }

  impact(strength) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(1, 0.2 + strength * 0.06), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.4);
  }

  silence() {
    if (!this.ctx) return;
    this.fading = true; this.vol = 0;
    const t = this.ctx.currentTime;
    [this.eGain, this.skid.g, this.wind.g, this.crowd.g, this.slipHum.g, ...this.rivals.map((r) => r.g)].forEach((g) => g.gain.setTargetAtTime(0, t, 0.05));
  }

  // nitro: rising rush of air
  whoosh() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.7);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    src.connect(f).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + 1.5);
  }

  // pickup: two quick bright notes
  chime() {
    if (!this.ctx) return;
    [988, 1480].forEach((fr, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + i * 0.08;
      o.type = 'triangle'; o.frequency.value = fr;
      g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.3);
    });
  }

  // ---- one-shot sound effects
  _tone(type, f0, f1, peak, dur, delay = 0, dest = this.master) {
    const ctx = this.ctx, t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  _noise(type, f0, f1, q, peak, dur, delay = 0) {
    const ctx = this.ctx, t = ctx.currentTime + delay, s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  // menu: soft airy sweep between screens
  swooshUI() { if (this.ctx) this._noise('bandpass', 600, 2600, 1.2, 0.12, 0.32); }
  // menu: confirm (bright two-note chord)
  confirmUI() { if (this.ctx) { this._tone('triangle', 660, 660, 0.12, 0.18); this._tone('triangle', 990, 990, 0.1, 0.22, 0.05); } }
  // menu: back (short falling tick)
  backUI() { if (this.ctx) this._tone('triangle', 900, 520, 0.1, 0.12); }
  // garage/track browse: whoosh + pitched ping
  carUI() { if (this.ctx) { this._noise('bandpass', 2200, 700, 1.5, 0.12, 0.25); this._tone('sine', 1250, 1500, 0.06, 0.12, 0.04); } }
  // obstacle smash: chunky thud + crunch + a few mid clatters
  smash() {
    if (!this.ctx) return;
    this._tone('sine', 150, 55, 0.45, 0.25);
    this._noise('lowpass', 1500, 300, 0.8, 0.4, 0.28);
    for (let i = 0; i < 3; i++) this._noise('bandpass', 700 + Math.random() * 600, 450, 3, 0.12, 0.09, 0.06 + i * 0.07);
  }
  click() { if (this.ctx) { this._tone('triangle', 900, 1400, 0.12, 0.06); this._tone('sine', 1800, 1800, 0.05, 0.04, 0.03); } }
  hover() { if (this.ctx) this._tone('sine', 1300, 1650, 0.05, 0.05); }
  // car rushing past you
  swish() { if (this.ctx) this._noise('bandpass', 2400, 500, 2, 0.28, 0.45); }
  // crowd burst at the start and the finish
  roar(v = 1) { if (this.ctx) { this._noise('bandpass', 700, 1300, 0.8, 0.35 * v, 2.2); this._noise('bandpass', 2200, 1600, 1, 0.12 * v, 1.8, 0.1); } }
  // crunch + debris for wipeouts
  crash() {
    if (!this.ctx) return;
    this.impact(14);
    this._tone('sine', 120, 40, 0.5, 0.5);
    for (let i = 0; i < 6; i++) this._noise('highpass', 4000 + Math.random() * 3000, 3000, 2, 0.08, 0.12, 0.05 + i * 0.05 + Math.random() * 0.04);
  }
  // ramp launch: short rising whoosh
  launch() { if (this.ctx) this._noise('bandpass', 400, 1800, 1.5, 0.25, 0.5); }
  // speech-bubble blip (higher and quicker for VIPER)
  blip(pitch = 1) { if (this.ctx) { this._tone('square', 520 * pitch, 700 * pitch, 0.05, 0.07); this._tone('square', 700 * pitch, 560 * pitch, 0.04, 0.08, 0.08); } }
  // results fanfare: brighter for better medals
  fanfare(level = 1) {
    if (!this.ctx) return;
    const seqs = [[523, 659, 784], [523, 659, 784, 1047], [523, 659, 784, 1047, 1319]];
    seqs[Math.min(2, level)].forEach((f, i) => { this._tone('triangle', f, f, 0.16, 0.35, i * 0.11); this._tone('square', f / 2, f / 2, 0.04, 0.3, i * 0.11); });
  }

  setPaused(p) { if (this.ctx) p ? this.ctx.suspend() : this.ctx.resume(); }

  beep(freq, dur = 0.18) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur);
  }
}
