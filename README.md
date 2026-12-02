# MIDNIGHT PASS

A low-poly 3D arcade racing game built with Three.js and Vite. Race two AI rivals (VIPER and ATLAS) on five tracks: Mountain High, Pirate's Pass, Midnight Drifters, Construction Site and Atlantis. The game has ghost cars, medals, unlockable cars, shortcuts, nitro and an original procedural soundtrack.

## Play locally

```bash
npm install
npm run dev
```

Then open http://localhost:5173/

Play online: https://oniver18.github.io/midnight-pass/

## Controls

W/↑ accelerate · S/↓ brake · A/D or ←/→ steer · Space drift · N nitro · Q camera · hold Shift look behind · R back on track · P pause · M music. On phones and tablets, on-screen touch buttons are shown instead.

## What's in the project

Every file starts with a comment explaining what it does. New to the code? Read **[HOW-IT-WORKS.md](HOW-IT-WORKS.md)** first.

```
index.html          the page: HUD, menus and all the CSS
src/
  main.js           starts everything and runs the game loop
  menu.js           the menu screens
  track.js          builds the road, terrain, shortcuts and guardrails
  themes.js         settings that make each track look different
  scenery.js        sky, lights, trees, buildings and other decorations
  people.js         crowds and flag wavers
  cars.js           car models and driving physics (yours and the rivals')
  skins.js          all the cars you can unlock
  rivals.js         VIPER and ATLAS: driving style and what they say
  props.js          nitro cans, obstacles and boost pads on the road
  fx.js             sparks, speed lines, nitro flames, confetti
  audio.js          engine and sound effects, made from code (no sound files)
  music.js          the soundtrack, also made from code
  progress.js       saved best times, medals and unlock quests
vite.config.js      build settings
.github/workflows/  publishes the game to GitHub Pages when you push to main
```
