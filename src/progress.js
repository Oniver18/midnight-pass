// Saved progress: best times, ghost runs, medals and unlocked skins (browser localStorage).
const KEY = 'mp-progress-v1';

// target times in seconds: [gold, silver, bronze]
export const MEDAL_TIMES = { mountain: [77.5, 81, 86], beach: [74, 78, 83], city: [85, 90, 96] };
export const MEDALS = ['gold', 'silver', 'bronze'];

// skins earned by winning a track
export const UNLOCKS = { pirate: { map: 'beach', label: "Win Pirate's Pass" }, volt: { map: 'city', label: 'Win Midnight Drifters' } };

let data = { best: {}, ghost: {}, wins: {} };
try { data = { ...data, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* storage unavailable */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* full or blocked */ } };

export const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export const medalFor = (map, t) => { const m = MEDAL_TIMES[map]; return t == null ? null : t <= m[0] ? 'gold' : t <= m[1] ? 'silver' : t <= m[2] ? 'bronze' : null; };
export const bestTime = (map) => data.best[map] ?? null;
export const ghostFor = (map) => data.ghost[map] || null;
export const hasWon = (map) => !!data.wins[map];
export const isUnlocked = (skinId) => !UNLOCKS[skinId] || !!data.wins[UNLOCKS[skinId].map];

// record a finished race; returns what changed for the results screen
export function recordFinish(map, time, place, ghost) {
  const prev = data.best[map] ?? null;
  const newBest = prev == null || time < prev;
  const prevMedal = medalFor(map, prev);
  if (newBest) { data.best[map] = time; data.ghost[map] = ghost; }
  const unlocked = [];
  if (place === 1 && !data.wins[map]) {
    data.wins[map] = true;
    for (const [id, u] of Object.entries(UNLOCKS)) if (u.map === map) unlocked.push(id);
  }
  save();
  const medal = medalFor(map, time);
  return { newBest, prev, medal, medalUp: medal && medal !== prevMedal && MEDALS.indexOf(medal) < (prevMedal ? MEDALS.indexOf(prevMedal) : 9), unlocked };
}
