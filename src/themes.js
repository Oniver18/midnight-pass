// Per-map settings: track shape, terrain profile, colours, lighting and decor style.
const nz = (s, k) => Math.sin(s * 0.013 + k) * 0.5 + Math.sin(s * 0.037 + 1.3 + k) * 0.3 + Math.sin(s * 0.091 + 4.1 + k) * 0.2;

export const THEMES = {
  mountain: {
    id: 'mountain', title: 'MOUNTAIN HIGH', subtitle: 'Sunset descent through the pines', shortcuts: { count: 1, bridge: true },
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
    id: 'beach', title: "PIRATE'S PASS", subtitle: 'Coastal run past the pirate bay', shortcuts: { count: 2, maxDy: 99, minY: 0.5 },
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
    id: 'city', title: 'MIDNIGHT DRIFTERS', subtitle: 'Neon streets after dark', shortcuts: { count: 1, maxDy: 3, minY: -1e9, jump: true },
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
};
