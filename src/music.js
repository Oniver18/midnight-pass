// =============================================================================
// music.js: the soundtrack
// =============================================================================
// Like audio.js, the music is generated live, not played from files.
//
//   makeInstruments  simple synth instruments: kick, snare, hi-hat, bass,
//                    lead, pads... each call plays one note at a given time
//   SONGS            one original song per track, written as patterns of
//                    notes (numbers are MIDI notes: 60 = middle C)
//   Music            plays the current track's song on a loop, schedules
//                    notes slightly ahead of time, and fades in/out
// =============================================================================
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------- instruments (each call schedules one note at time t)
function makeInstruments(ctx, dry, wet) {
  const noise = (() => { const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
  const env = (g, t, a, peak, dec, sus = 0.0001) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + dec); };
  const send = (node, rev) => { node.connect(dry); if (rev) { const s = ctx.createGain(); s.gain.value = rev; node.connect(s).connect(wet); } };
  const noiseHit = (t, type, freq, q, peak, dec, rev = 0) => {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, 0.002, peak, dec);
    s.connect(f).connect(g); send(g, rev); s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
  };
  const tone = (t, type, f0, f1, peak, dec, rev = 0) => {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dec * 0.6);
    const g = ctx.createGain(); env(g, t, 0.003, peak, dec);
    o.connect(g); send(g, rev); o.start(t); o.stop(t + dec + 0.05);
  };
  const synth = (t, midi, dur, { types = ['sawtooth'], detune = 8, cut = 1500, cutEnv = 0, q = 1, peak = 0.1, a = 0.01, rel = 0.15, rev = 0.2, vib = 0 }) => {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = q;
    f.frequency.setValueAtTime(cut + cutEnv, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, cut), t + Math.min(dur, 0.25));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur - 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
    f.connect(g); send(g, rev);
    let lfo;
    if (vib) { lfo = ctx.createOscillator(); lfo.frequency.value = 5.5; const lg = ctx.createGain(); lg.gain.value = vib; lfo.connect(lg); lfo.start(t); lfo.stop(t + dur + rel); lfo.out = lg; }
    types.forEach((type, i) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = mtof(midi);
      o.detune.value = (i - (types.length - 1) / 2) * detune;
      if (lfo) lfo.out.connect(o.detune);
      o.connect(f); o.start(t); o.stop(t + dur + rel + 0.05);
    });
  };
  return {
    kick: (t, v = 1) => tone(t, 'sine', 160, 42, 0.9 * v, 0.32),
    snare: (t, v = 1) => { noiseHit(t, 'highpass', 1400, 0.7, 0.35 * v, 0.16, 0.4); tone(t, 'triangle', 220, 160, 0.25 * v, 0.08); },
    clap: (t, v = 1) => { for (let k = 0; k < 3; k++) noiseHit(t + k * 0.011, 'bandpass', 1300, 1.2, 0.35 * v, 0.09, 0.55); },
    hat: (t, v = 1, open = false) => noiseHit(t, 'highpass', 7500, 0.8, 0.09 * v, open ? 0.22 : 0.04),
    shaker: (t, v = 1) => noiseHit(t, 'bandpass', 6000, 1.5, 0.07 * v, 0.06),
    tom: (t, v = 1) => tone(t, 'sine', 120, 70, 0.55 * v, 0.22, 0.15),
    synth,
    bass: (t, m, d, o = {}) => synth(t, m, d, { types: ['sawtooth', 'square'], detune: 4, cut: 420, cutEnv: 900, q: 4, peak: 0.16, rel: 0.05, rev: 0, ...o }),
    pluck: (t, m, d, o = {}) => synth(t, m, d, { types: ['square'], cut: 1200, cutEnv: 2500, peak: 0.05, rel: 0.12, rev: 0.35, ...o }),
    pad: (t, ms, d, o = {}) => ms.forEach((m) => synth(t, m, d, { types: ['sawtooth', 'sawtooth', 'sawtooth'], detune: 14, cut: 1100, peak: 0.022, a: 0.35, rel: 0.6, rev: 0.5, ...o })),
    lead: (t, m, d, o = {}) => synth(t, m, d, { types: ['sawtooth', 'square'], detune: 10, cut: 2600, cutEnv: 1500, peak: 0.06, a: 0.02, rel: 0.25, rev: 0.45, vib: 14, ...o }),
    steel: (t, m, d) => { tone(t, 'sine', mtof(m), mtof(m), 0.09, d + 0.35, 0.3); tone(t, 'sine', mtof(m) * 2.01, mtof(m) * 2.01, 0.035, d * 0.5 + 0.1, 0.3); },
  };
}

// melody helper: notes as [step, midi, lengthInSteps] per bar
const playMel = (I, mel, bar, st, t, sd, opts) => { for (const [s, m, l] of mel[bar % mel.length]) if (s === st) I.lead(t, m, l * sd * 0.92, opts); };

// ---------- songs (all original)
export const SONGS = {
  // "Golden Hour": warm synthwave for the sunset mountain road
  mountain: {
    bpm: 96, steps: 16, div: 4,
    chords: [[57, 60, 64], [53, 57, 60], [52, 55, 60], [55, 59, 62]], // Am F C G
    mel: [
      [[0, 76, 6], [6, 74, 2], [8, 72, 4], [12, 71, 4]],
      [[0, 69, 6], [6, 72, 2], [8, 76, 8]],
      [[0, 79, 4], [4, 76, 4], [8, 74, 4], [12, 72, 4]],
      [[0, 74, 8], [8, 71, 4], [12, 67, 4]],
    ],
    play(I, bar, st, t, sd) {
      const ch = this.chords[bar % 4], cyc = Math.floor(bar / 4) % 4;
      if (st % 4 === 0) I.kick(t);
      if (st === 4 || st === 12) I.snare(t, 0.9);
      if (st % 4 === 2) I.hat(t, 0.8, st === 14 && bar % 2 === 1);
      if (st % 2 === 0) I.bass(t, ch[0] - 24 + (st % 4 === 2 ? 12 : 0), sd * 1.6);
      if (st === 0) I.pad(t, ch.map((m) => m + 12), sd * 15.5);
      if (cyc > 0) I.pluck(t, ch[st % 3] + 12 + (Math.floor(st / 3) % 2) * 12, sd * 0.8, { peak: 0.035 });
      if (cyc >= 2) playMel(I, this.mel, bar, st, t, sd);
    },
  },

  // "Jolly Breeze": a bouncy sea-shanty jig in 12/8 for the pirate coast
  beach: {
    bpm: 128, steps: 12, div: 3, gain: 1.5,
    chords: [[50, 53, 57], [48, 52, 55], [46, 50, 53], [45, 49, 52]], // Dm C Bb A
    mel: [
      [[0, 62, 2], [2, 65, 1], [3, 69, 2], [5, 65, 1], [6, 62, 2], [8, 65, 1], [9, 69, 3]],
      [[0, 67, 2], [2, 64, 1], [3, 60, 2], [5, 64, 1], [6, 67, 3], [9, 72, 3]],
      [[0, 70, 2], [2, 69, 1], [3, 67, 2], [5, 65, 1], [6, 62, 2], [8, 65, 1], [9, 70, 3]],
      [[0, 69, 3], [3, 73, 3], [6, 76, 2], [8, 73, 1], [9, 69, 3]],
    ],
    play(I, bar, st, t, sd) {
      const ch = this.chords[bar % 4], cyc = Math.floor(bar / 4) % 4;
      if (st === 0 || st === 6) { I.tom(t, st === 0 ? 1 : 0.7); I.bass(t, (st === 0 ? ch[0] : ch[2]) - 12, sd * 2.5, { types: ['triangle', 'square'], cut: 500, cutEnv: 400, peak: 0.13 }); }
      if (st === 3 || st === 9) ch.forEach((m) => I.pluck(t, m + 12, sd * 1.2, { types: ['triangle', 'square'], peak: 0.035, rev: 0.2 }));
      I.shaker(t, st % 3 === 0 ? 1 : 0.5);
      if (cyc % 2 === 1 && st % 3 === 1) I.steel(t, ch[(st + bar) % 3] + 24, sd);
      if (cyc > 0) playMel(I, this.mel, bar, st, t, sd, { types: ['square', 'sawtooth'], detune: 18, cut: 2200, peak: 0.05, vib: 22, rev: 0.3 });
    },
  },

  // "Neon Static": dark, driving cyberpunk synth for the night city
  city: {
    bpm: 120, steps: 16, div: 4,
    chords: [[52, 55, 59], [53, 57, 60], [52, 55, 59], [50, 54, 57]], // Em F Em D
    mel: [
      [[0, 64, 3], [3, 67, 3], [6, 71, 2], [8, 72, 4], [12, 71, 4]],
      [[0, 72, 6], [6, 69, 2], [8, 65, 8]],
      [[0, 64, 3], [3, 67, 3], [6, 71, 2], [8, 76, 6], [14, 74, 2]],
      [[0, 74, 8], [8, 69, 4], [12, 66, 4]],
    ],
    play(I, bar, st, t, sd) {
      const ch = this.chords[bar % 4], cyc = Math.floor(bar / 4) % 4;
      if (st % 4 === 0 || (st === 14 && bar % 2)) I.kick(t, 1.1);
      if (st === 4 || st === 12) I.clap(t);
      I.hat(t, st % 2 ? 1 : 0.45, st % 4 === 2);
      if (st % 4 !== 0) I.bass(t, ch[0] - 24 + (st % 8 === 7 ? 12 : 0), sd * 0.85, { types: ['sawtooth', 'sawtooth'], detune: 12, cut: 380, cutEnv: 1400, q: 6, peak: 0.13 });
      if (st % 2 === 0 && cyc > 0) I.pad(t, ch.map((m) => m + 12), sd * 0.7, { a: 0.005, rel: 0.05, peak: 0.02, cut: 2000, rev: 0.25 });
      if (cyc >= 1 && bar % 2 === 1) I.pluck(t, ch[(st * 2) % 3] + 24, sd * 0.6, { peak: 0.03, cut: 2500, cutEnv: 4000 });
      if (cyc >= 2) playMel(I, this.mel, bar, st, t, sd, { types: ['sawtooth', 'sawtooth'], detune: 16, cut: 3200, peak: 0.055, vib: 10, rev: 0.55 });
    },
  },
};

// extra tracks for the bonus maps (also original)
SONGS.construction = { // "Steel & Dust": chunky, driving work-site groove
  bpm: 112, steps: 16, div: 4,
  chords: [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59]], // Am G F E
  mel: [
    [[0, 69, 3], [3, 72, 3], [6, 71, 2], [8, 69, 4], [12, 67, 4]],
    [[0, 67, 6], [6, 71, 2], [8, 74, 8]],
    [[0, 72, 3], [3, 71, 3], [6, 69, 2], [8, 65, 4], [12, 69, 4]],
    [[0, 68, 8], [8, 71, 4], [12, 64, 4]],
  ],
  play(I, bar, st, t, sd) {
    const ch = this.chords[bar % 4], cyc = Math.floor(bar / 4) % 4;
    if (st === 0 || st === 8 || st === 10) I.kick(t, 1.05);
    if (st === 4 || st === 12) I.snare(t);
    if (st % 2 === 0) I.hat(t, st % 4 === 2 ? 1 : 0.6);
    if (st === 6 || (st === 14 && bar % 2)) I.pluck(t, 96, sd * 0.4, { types: ['square'], cut: 6000, cutEnv: 0, peak: 0.035, rel: 0.05, rev: 0.2 }); // anvil clank
    if (st % 2 === 0) I.bass(t, ch[0] - 24 + (st % 8 === 6 ? 12 : 0), sd * 1.5, { types: ['sawtooth', 'square'], cut: 500, cutEnv: 1100, q: 5, peak: 0.15 });
    if (cyc > 0 && st % 4 === 0) ch.forEach((m) => I.pluck(t, m, sd * 1.6, { types: ['sawtooth'], cut: 1400, cutEnv: 1200, peak: 0.022, rev: 0.15 }));
    if (cyc >= 2) playMel(I, this.mel, bar, st, t, sd, { types: ['sawtooth', 'square'], detune: 12, cut: 2200, peak: 0.05, vib: 8, rev: 0.3 });
  },
};
SONGS.atlantis = { // "Deep Blue": dreamy, glassy and floaty
  bpm: 86, steps: 16, div: 4, gain: 1.2,
  chords: [[50, 53, 57, 60], [46, 50, 53, 57], [53, 57, 60, 64], [48, 52, 55, 59]], // Dm9 Bbmaj7 Fmaj7 Cmaj7-ish
  mel: [
    [[0, 74, 4], [4, 72, 2], [6, 69, 2], [8, 72, 8]],
    [[0, 70, 4], [4, 69, 4], [8, 65, 8]],
    [[0, 69, 2], [2, 72, 2], [4, 76, 4], [8, 74, 4], [12, 72, 4]],
    [[0, 71, 8], [8, 67, 8]],
  ],
  play(I, bar, st, t, sd) {
    const ch = this.chords[bar % 4], cyc = Math.floor(bar / 4) % 4;
    if (st === 0) I.pad(t, ch.map((m) => m + 12), sd * 15.5, { cut: 900, peak: 0.024 });
    if (st === 0 || st === 10) I.kick(t, 0.6);
    if (st === 8) I.snare(t, 0.35);
    if (st % 2 === 1) I.shaker(t, 0.35);
    if (st === 0 || st === 8) I.bass(t, ch[0] - 12, sd * 7, { types: ['triangle', 'sine'], cut: 400, cutEnv: 200, peak: 0.16, rel: 0.3 });
    if (st % 2 === 0) I.steel(t, ch[(st / 2) % 4] + 24, sd * 1.5);
    if (cyc >= 2) playMel(I, this.mel, bar, st, t, sd, { types: ['triangle', 'sine'], detune: 4, cut: 3000, cutEnv: 0, peak: 0.07, vib: 18, rev: 0.6 });
  },
};

export { makeInstruments };

export class Music {
  constructor(audio) {
    this.audio = audio;
    this.enabled = true;
    try { this.enabled = localStorage.getItem('mp-music') !== 'off'; } catch (e) { /* default on */ }
  }
  setup() {
    if (this.bus || !this.audio.ctx) return !!this.bus;
    const ctx = this.audio.ctx;
    this.bus = ctx.createGain(); this.bus.gain.value = 0;
    this.bus.connect(this.audio.master);
    const dry = ctx.createGain(), len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    const rev = ctx.createConvolver(); rev.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    dry.connect(this.bus); wet.connect(rev).connect(this.bus);
    this.I = makeInstruments(ctx, dry, wet);
    return true;
  }
  play(id) {
    if (!this.setup()) return;
    const ctx = this.audio.ctx;
    this.song = SONGS[id]; this.step = 0; this.next = ctx.currentTime + 0.1;
    this.level(1);
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 30);
  }
  tick() {
    const ctx = this.audio.ctx, s = this.song;
    if (!s || !this.enabled || ctx.state !== 'running') { if (s) this.next = ctx.currentTime + 0.05; return; }
    const sd = 60 / s.bpm / s.div;
    if (this.next < ctx.currentTime - 0.5) this.next = ctx.currentTime + 0.05; // resync after a hiccup
    while (this.next < ctx.currentTime + 0.15) {
      s.play(this.I, Math.floor(this.step / s.steps), this.step % s.steps, this.next, sd);
      this.next += sd; this.step++;
    }
  }
  level(v, secs = 0.6) { if (this.bus) this.bus.gain.setTargetAtTime(this.enabled ? 0.34 * v * (this.song?.gain || 1) : 0, this.audio.ctx.currentTime, secs / 3); }
  stop() {
    this.level(0, 1.2);
    const tok = this.timer;
    setTimeout(() => { if (this.timer === tok) { clearInterval(tok); this.song = null; } }, 1500);
  }
  toggle() {
    this.enabled = !this.enabled;
    try { localStorage.setItem('mp-music', this.enabled ? 'on' : 'off'); } catch (e) { /* ignore */ }
    this.level(1);
    return this.enabled;
  }
}
