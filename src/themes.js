// =============================================================================
// themes.js: the settings that make each track look and feel different
// =============================================================================
// The game has ONE road-building recipe (track.js) and ONE scenery builder
// (scenery.js). What makes Mountain High different from Atlantis is the
// settings object for that track in THEMES below. Each theme says:
//
//   seed       a number that the random generator starts from. Same seed =
//              same road every time. Change it to get a brand-new layout!
//   turn       how often / how sharply the road bends
//   elev       a function giving the road's height (hills and dips)
//   fog, sky, hemi, sun     colours and lighting
//   road, rail colours of the tarmac, lines and guardrails
//   profile    the shape of the ground to the left/right of the road
//              (side < 0 is left, side > 0 is right; "off" = distance from
//              the road edge, "h" = height at that distance)
//   colors     ground colours for those same strips
//   shortcuts  which kinds of shortcut this track gets (see track.js)
//   decor      which decoration function in scenery.js to use
//   crowd      shirt colours for the spectators
//   gravity    (Atlantis only) lower gravity so jumps float longer
//
// TRACK_LIST (at the bottom) is the short version shown on the track-select
// menu: display name, accent colour and description.
// =============================================================================

// Smooth wobbly "noise": three sine waves added together. Used to make the
// hillsides lumpy instead of perfectly flat.
const nz = (s, k) => Math.sin(s * 0.013 + k) * 0.5 + Math.sin(s * 0.037 + 1.3 + k) * 0.3 + Math.sin(s * 0.091 + 4.1 + k) * 0.2;

export const THEMES = {
  mountain: {
    id: 'mountain', title: 'MOUNTAIN HIGH', subtitle: 'Sunset descent through the pines', shortcuts: { kinds: ['gap', 'narrowBridge'] },
    seed: 20261130, turn: [0.25, 0.55, 0.2, 0.5], clampH: 1.15,
    elev: (i, r, y) => y - 7 + r * 8.5,
    fog: ['#c45f7c', 90, 1100],
    sky: { top: '#1a0f3d', mid: '#783375', sunCol: '#ffe6a6', glowCol: '#ff8c40', sunDir: [0.3, 0.07, 1], sunSize: 0.9975, stars: 0 },
    hemi: ['#e0a0d8', '#5a3450', 2.6], sun: ['#ffa15c', 2.6],
    road: { base: '#2b2730', edge: '#e8e2dc', center: '#f2c14a', glow: 0 },
    rail: { color: '#c9bfc9', glow: false, post: '#7d737f', refl: '#ffae3c' },
    profile(side, s) {
      const n = nz(s, side * 5);
      return side < 0
        ? { off: [0, 0.8, 3, 9, 22, 50], h: [0, -0.15, 1.2 + n, 7 + 4 * n, 20 + 8 * n, 46 + 15 * n] }
        : { off: [0, 0.8, 2.5, 7, 22, 55], h: [0, -0.15, -1.5, -14 - 5 * n, -45 - 10 * n, -95 - 15 * n] };
    },
    colors: (side, c) => (c < 2 ? '#6e5a5c' : c === 2 ? '#5a4048' : ['#5e4a66', '#3c4a3c']),
    decor: 'mountain', ground: '#2c1c34',
    crowd: ['#e8473c', '#f2c14a', '#3a8cff', '#ffffff', '#7a3cff', '#2c2c34'], accent: '#e8243c',
  },

  beach: {
    id: 'beach', title: "PIRATE'S PASS", subtitle: 'Coastal run past the pirate bay', shortcuts: { kinds: ['sand', 'narrow'], maxDy: 99, minY: 0.5 },
    seed: 777123, turn: [0.2, 0.5, 0.15, 0.45], clampH: 1.1,
    elev: (i, r) => 9 + Math.sin(i * 0.35) * 4 + r * 1.5,
    fog: ['#a8dcea', 160, 1500],
    sky: { top: '#1f6fc4', mid: '#62b2e6', sunCol: '#fff8e0', glowCol: '#ffe0a0', sunDir: [-0.35, 0.3, 1], sunSize: 0.9985, stars: 0 },
    hemi: ['#d8f2ff', '#c9a978', 2.3], sun: ['#fff0d0', 2.4],
    road: { base: '#3a3638', edge: '#f4f0e8', center: '#f2c14a', glow: 0 },
    rail: { color: '#8a5a34', glow: false, post: '#6a4226', refl: '#ffffff' },
    profile(side, s, y) {
      const n = nz(s, side * 3);
      return side < 0
        ? { off: [0, 0.8, 3, 12, 40, 140], h: [0, -0.15, 0.3, 2 + n, 7 + 3 * n, 22 + 8 * n] }
        : { off: [0, 0.8, 3, 10, 30, 90], h: [0, -0.15, -0.8, -3 - n, -y + 0.6, -y - 6] };
    },
    colors: (side, c) => (c < 2 ? '#d9c08a' : side < 0 ? (c === 2 ? '#d9c08a' : ['#7fae5a', '#a9b866']) : c < 5 ? ['#e8d29a', '#f0dcaa'] : '#c9b07a'),
    decor: 'beach', ground: '#1fa6c0',
    crowd: ['#ff5a5a', '#ffd23c', '#2fc4ff', '#ffffff', '#ff8ad0', '#3ad17a'], accent: '#111111',
  },

  city: {
    id: 'city', title: 'MIDNIGHT DRIFTERS', subtitle: 'Neon streets after dark', shortcuts: { kinds: ['bus', 'alley'], maxDy: 3, minY: -1e9 }, pathColor: '#2a2836', signBg: '#141218', signInk: '#ffd23c',
    seed: 4242, turn: [0.3, 0.6, 0.25, 0.55], clampH: 1.2,
    elev: (i, r) => Math.sin(i * 0.45) * 2.5,
    fog: ['#1c1030', 60, 750],
    sky: { top: '#04030a', mid: '#160c2e', sunCol: '#e6dcff', glowCol: '#7a3cff', sunDir: [0.45, 0.28, 1], sunSize: 0.9992, stars: 1 },
    hemi: ['#7a6cff', '#2a1036', 1.6], sun: ['#ff4fd8', 0.8],
    road: { base: '#1c1a24', edge: '#2ef2ff', center: '#ff3cc8', glow: 0.7 },
    rail: { color: '#2ef2ff', glow: true, post: '#2a2836', refl: '#ff3cc8' },
    profile() { return { off: [0, 0.8, 4, 14, 40, 90], h: [0, 0.15, 0.15, 0.1, 0, -0.3] }; },
    colors: (side, c) => (c < 3 ? '#3a3648' : ['#22202c', '#1a1822']),
    decor: 'city', ground: '#141220',
    crowd: ['#2ef2ff', '#ff3cc8', '#b46cff', '#f2f2ff', '#ffd23c', '#20202a'], accent: '#ff3cc8',
  },

  construction: {
    id: 'construction', title: 'CONSTRUCTION SITE', subtitle: 'Dust, cranes and a giant jump',
    shortcuts: { kinds: ['mega', 'narrow'], maxDy: 4, minY: -1e9 }, pathColor: '#8a6a48', signBg: '#1b1b1b', signInk: '#ffc21a',
    seed: 9090, turn: [0.3, 0.55, 0.25, 0.5], clampH: 1.15,
    elev: (i, r) => Math.sin(i * 0.3) * 3 + r,
    fog: ['#d8996a', 110, 1200],
    sky: { top: '#3a5a8c', mid: '#c98a6a', sunCol: '#fff0c0', glowCol: '#ffb060', sunDir: [0.5, 0.12, 1], sunSize: 0.998, stars: 0 },
    hemi: ['#ffe0c0', '#8a6a4a', 2.4], sun: ['#ffc890', 2.4],
    road: { base: '#3a3634', edge: '#ffc21a', center: '#f4f0e8', glow: 0 },
    rail: { color: '#ffc21a', glow: false, post: '#2a2a2a', refl: '#ff5a1a' },
    profile(side, s) { const n = nz(s, side * 2); return { off: [0, 0.8, 4, 14, 40, 90], h: [0, -0.1, 0.1, 0.4 + n * 0.5, 1.5 + n, 3 + 2 * n] }; },
    colors: (side, c) => (c < 2 ? '#7a6a5a' : c === 2 ? '#8a6a48' : ['#9a7a52', '#7a5e40']),
    decor: 'construction', ground: '#7a5e40',
    crowd: ['#ffc21a', '#ff7a1a', '#ffffff', '#3a8cff', '#2c2c34', '#e8473c'], accent: '#ff7a1a',
  },

  atlantis: {
    id: 'atlantis', title: 'ATLANTIS', subtitle: 'Race the sunken city',
    shortcuts: { kinds: ['gap', 'narrowBridge'] }, bridgeColor: '#9aa8a8', bridgeRail: '#6a7c80', signBg: '#123a48', signInk: '#7ef0ff',
    seed: 31337, turn: [0.25, 0.55, 0.2, 0.5], clampH: 1.15,
    elev: (i, r, y) => y - 3 + r * 4.5,
    fog: ['#0f5a70', 50, 560],
    sky: { top: '#02121e', mid: '#0a3a52', sunCol: '#bff8ff', glowCol: '#3ad8e8', sunDir: [0.1, 0.9, 0.3], sunSize: 0.995, stars: 0 },
    hemi: ['#7ef0ff', '#0a2a38', 2.2], sun: ['#bff8ff', 1.6],
    road: { base: '#6a6458', edge: '#ffd27a', center: '#3ad8e8', glow: 0.25 },
    rail: { color: '#3ad8e8', glow: true, post: '#8a9a98', refl: '#ffd27a' },
    profile(side, s) {
      const n = nz(s, side * 4);
      return side < 0
        ? { off: [0, 0.8, 3, 12, 40, 100], h: [0, -0.15, 0.3, 1.5 + n, 4 + 2 * n, 9 + 4 * n] }
        : { off: [0, 0.8, 2.5, 7, 22, 55], h: [0, -0.15, -1.5, -14 - 5 * n, -40 - 10 * n, -85] };
    },
    colors: (side, c) => (c < 2 ? '#c9b894' : side < 0 ? ['#d8c8a0', '#b8a880'] : c < 4 ? '#8a7a60' : ['#2a4a58', '#1a3644']),
    decor: 'atlantis', ground: '#0a2430', gravity: 13,
    crowd: ['#ffd27a', '#3ad8e8', '#ff8ad0', '#ffffff', '#7a5cff', '#3ad17a'], accent: '#3ad8e8',
  },
};

// Shown on the track-select screen, in this order.
export const TRACK_LIST = [
  { id: 'mountain', title: 'Mountain High', accent: '#ff8a5a', desc: 'A sunset descent through the pines, with cliff-edge hairpins, a narrow bridge and a broken one for the brave.' },
  { id: 'beach', title: "Pirate's Pass", accent: '#ffd56a', desc: 'A sun-soaked coastal run past the pirate bay, with sandy shortcuts and a narrow track through the palms.' },
  { id: 'city', title: 'Midnight Drifters', accent: '#2ef2ff', desc: 'Neon streets after dark: a tight back alley, traffic barriers and a bus jump if you dare.' },
  { id: 'construction', title: 'Construction Site', accent: '#ffc21a', desc: 'Dust, cranes and cones, with a giant jump off a steel causeway that only the fastest clear.' },
  { id: 'atlantis', title: 'Atlantis', accent: '#3ad8e8', desc: 'Race the sunken city through coral, kelp and ruined temples. Jumps float a little longer down here.' },
];
