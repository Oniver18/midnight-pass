# MIDNIGHT PASS: notes for Claude

Low-poly 3D arcade racer. Three.js + Vite, plain JavaScript, no other dependencies.
Run with `npm install` then `npm run dev`. Build with `npm run build`. Pushing to `main` auto-deploys to GitHub Pages
(https://oniver18.github.io/midnight-pass/) via `.github/workflows/pages.yml`.

## Map of the code (read only what the task needs)
- `index.html`: all HTML + CSS (race HUD, touch controls, menus, pause/results panels).
- `src/main.js`: the big one. World building (`buildWorld`), race loop (`update`), menu camera (`menuCam`),
  race props (obstacles, boost pads, nitro pickups), near-miss/drift/jump logic, HUD, settings, menu wiring.
- `src/menu.js`: menu screens (intro, main, garage, track select, records, settings, how to play). DOM only.
- `src/cars.js`: car meshes, cockpit, `Player` physics (per-car `stats`), `AICar`.
- `src/track.js`: road generation from a theme, terrain strips, shortcuts (kinds: sand, narrow, alley, bus,
  gap, narrowBridge, mega), guardrails, gantries.
- `src/themes.js`: per-track settings (colours, fog, profile, shortcut kinds). Tracks: mountain, beach, city, construction, atlantis.
- `src/scenery.js`: sky, lights and per-theme decor (`mountainDecor`, `beachDecor`, ...).
- `src/people.js`: crowds and the start-line flag wavers.
- `src/skins.js`: player cars (`SKINS` with `stats`) and their models.
- `src/progress.js`: saved progress, medal times, `QUESTS` that unlock cars and tracks.
- `src/audio.js`: procedural engine/SFX. `src/music.js`: procedural original music, one song per track.
- `src/fx.js`: sparks, speed lines, nitro flames, confetti, speech bubbles.

## Conventions
- Keep driving physics and saved-data keys (`mp-progress-v1`, `mp-skin`, `mp-map`, `mp-settings`) backward compatible.
- Test hook: `window.__sim(frames, keys)` steps the game; `window.__g` gives `{ player, track, ais }`.
- Don't add dependencies. Keep changes small and focused.
