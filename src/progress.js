// =============================================================================
// progress.js: saving your progress
// =============================================================================
// Everything here is stored in the browser's localStorage, so it's still
// there next time you open the game (on the same browser).
//
//   MEDAL_TIMES  gold / silver / bronze target times for each track
//   QUESTS       challenges that unlock cars and the two bonus tracks
//   recordFinish called when you finish a race: saves best times and the
//                ghost run, and reports any new medals or unlocks
//   setFlag      records one-off achievements like clearing a big jump
// =============================================================================
const KEY = 'mp-progress-v1';

// target times in seconds: [gold, silver, bronze]
export const MEDAL_TIMES = { mountain: [77.5, 81, 86], beach: [74, 78, 83], city: [85, 90, 96], construction: [83, 87, 92], atlantis: [82, 87, 93] };
export const MEDALS = ['gold', 'silver', 'bronze'];

let data = { best: {}, ghost: {}, wins: {}, flags: {}, stats: {} };
try { data = { ...data, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* storage unavailable */ }
data.flags ??= {}; data.stats ??= {};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* full or blocked */ } };

export const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export const medalFor = (map, t) => { const m = MEDAL_TIMES[map]; return t == null || !m ? null : t <= m[0] ? 'gold' : t <= m[1] ? 'silver' : t <= m[2] ? 'bronze' : null; };
const medalCount = (d, ok = ['gold', 'silver', 'bronze']) => Object.keys(d.best).filter((m) => ok.includes(medalFor(m, d.best[m]))).length;

// small quests: every car except Classic, and the two bonus maps
export const QUESTS = {
  sports: { label: 'Finish a race in the top 2', test: (d) => d.flags.top2 },
  pickle: { label: 'Grab 4 nitro canisters in one race', test: (d) => (d.stats.pickups || 0) >= 4, prog: (d) => `${Math.min(4, d.stats.pickups || 0)}/4` },
  tutu: { label: 'Drift for 6 seconds in one race', test: (d) => (d.stats.drift || 0) >= 6, prog: (d) => `${Math.min(6, d.stats.drift || 0).toFixed(1)}/6s` },
  tophat: { label: 'Earn a silver medal or better', test: (d) => medalCount(d, ['gold', 'silver']) >= 1 },
  wolf: { label: 'Pull off 3 near misses in one race', test: (d) => (d.stats.near || 0) >= 3, prog: (d) => `${Math.min(3, d.stats.near || 0)}/3` },
  pirate: { label: "Win on Pirate's Pass", test: (d) => d.wins.beach },
  volt: { label: 'Win on Midnight Drifters', test: (d) => d.wins.city },
  tractor: { label: 'Clear the giant jump at the Construction Site', test: (d) => d.flags.mega },
  fish: { label: 'Win in Atlantis', test: (d) => d.wins.atlantis },
  // maps
  construction: { label: 'Earn medals on 2 tracks', test: (d) => medalCount(d) >= 2, prog: (d) => `${Math.min(2, medalCount(d))}/2` },
  atlantis: { label: 'Jump the broken bridge on Mountain High', test: (d) => d.flags.bridge },
};

export const bestTime = (map) => data.best[map] ?? null;
export const ghostFor = (map) => data.ghost[map] || null;
export const hasWon = (map) => !!data.wins[map];
export const isUnlocked = (id) => !QUESTS[id] || !!QUESTS[id].test(data);
export const questLabel = (id) => (isUnlocked(id) ? null : QUESTS[id].label + (QUESTS[id].prog ? ` (${QUESTS[id].prog(data)})` : ''));
const unlockedSet = () => Object.keys(QUESTS).filter(isUnlocked);

// a one-off achievement during a race (e.g. clearing a jump); returns ids it newly unlocked
export function setFlag(name) {
  if (data.flags[name]) return [];
  const before = unlockedSet();
  data.flags[name] = true; save();
  return unlockedSet().filter((id) => !before.includes(id));
}

// record a finished race; returns what changed for the results screen
export function recordFinish(map, time, place, ghost, race = {}) {
  const before = unlockedSet();
  const prev = data.best[map] ?? null;
  const newBest = prev == null || time < prev;
  const prevMedal = medalFor(map, prev);
  if (newBest) { data.best[map] = time; data.ghost[map] = ghost; }
  if (place === 1) data.wins[map] = true;
  if (place <= 2) data.flags.top2 = true;
  for (const k of ['pickups', 'drift', 'near']) data.stats[k] = Math.max(data.stats[k] || 0, race[k] || 0);
  save();
  const medal = medalFor(map, time);
  const unlocked = unlockedSet().filter((id) => !before.includes(id));
  return { newBest, prev, medal, medalUp: medal && medal !== prevMedal && MEDALS.indexOf(medal) < (prevMedal ? MEDALS.indexOf(prevMedal) : 9), unlocked };
}
