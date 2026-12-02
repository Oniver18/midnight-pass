# How MIDNIGHT PASS works

A beginner's tour of the code. Read this with the files open beside it. Every file also starts with a comment saying what it does.

## The tools

- **JavaScript**: the programming language the whole game is written in.
- **Three.js**: a library for 3D graphics in the browser. It gives us scenes, cameras, shapes (boxes, cylinders...), materials (colours) and lights.
- **Vite**: the dev tool. `npm run dev` starts a local web server that reloads the page whenever you save a file. `npm run build` packs everything into the `dist/` folder for publishing.

No images, 3D models or sound files are used. Every car, tree, sound and song is made from code.

## What happens when you open the page

1. The browser loads `index.html`, which loads `src/main.js`.
2. `main.js` creates a **renderer** (it draws 3D onto the screen), a **camera** and the **audio**.
3. It calls `buildWorld()` for the last track you played. That calls:
   - `buildTrack()` in `track.js`: the road
   - `buildScenery()` in `scenery.js`: sky and decorations
   - `buildPeople()` in `people.js`: crowds
   - `new Player()` and `new AICar()` in `cars.js`: you and the two rivals
   - the `build...` functions in `props.js`: nitro cans, obstacles, boost pads
4. `initMenu()` in `menu.js` sets up the menu buttons.
5. `frame()` starts the **game loop**.

## The game loop

Games work like a flip-book. About 60 times a second, `frame()` in `main.js`:

1. works out **dt**, the time since the last frame (about 0.016 seconds)
2. calls `update(dt)`, which moves everything forward by that little bit of time
3. draws the new picture with `renderer.render(scene, camera)`

`update()` is a list of small steps, each one its own function: count down, move the cars, check crashes, collect nitro, check the finish line, move the camera, update the HUD. If you want to know how a feature works, find its step in `update()` and jump to that function.

## States

The variable `state` in `main.js` says what the game is doing:

| state | what's happening |
|---|---|
| `'menu'` | in the menus; `menuCam()` slowly moves the camera around your car |
| `'countdown'` | 3-2-1 at the start line |
| `'racing'` | the race is on |
| `'finished'` | you crossed the line; results appear after 1.6 seconds |

## How the track is described

The road is one long curvy line. Positions on it use two numbers:

- **`s`**: how far along the road, in metres (like a distance marker)
- **`lat`**: how far left (negative) or right (positive) of the centre

`track.pointAt(s, lat)` turns those into a real 3D position. This makes things like "which car is ahead?" easy: just compare `s`.

Each track comes from a **seed** number in `themes.js`. The random generator (`makeRng` in `track.js`) always gives the same numbers for the same seed, so the same track appears every time.

## Where things are saved

`progress.js` saves best times, ghost runs, wins and quest progress in the browser's **localStorage**. The chosen car, track and settings are saved there too (keys starting with `mp-`). Clearing your browser data resets your progress.

## Things to try

Make one change, save, and watch the game reload. If something breaks, undo it.

1. **New track layout**: in `src/themes.js`, change `seed: 20261130` under `mountain` to any other number.
2. **Faster rivals**: in `src/rivals.js`, raise `top` (top speed) for VIPER from `61` to `70`.
3. **More nitro**: in `src/main.js`, change `MAX_NITRO = 3` to `5`.
4. **New rival lines**: add your own sentences to `RIVAL_LINES` in `src/rivals.js`.
5. **Moon gravity everywhere**: Atlantis has `gravity: 13` in `themes.js`. Try adding `gravity: 5` to another track.
6. **Recolour a car**: in `src/skins.js`, change a car's `color`.
7. **Easier medals**: change the times in `MEDAL_TIMES` in `src/progress.js` (in seconds: gold, silver, bronze).

## Words you'll see a lot

- **mesh**: a 3D object: a shape (geometry) plus a look (material)
- **group**: a bundle of meshes that move together, like a whole car
- **scene**: everything in the 3D world
- **heading**: which way something points, as an angle in radians (`Math.PI` = half a turn)
- **instancing**: drawing one shape many times in a single go (used for trees and crowds)
- **HUD**: heads-up display, the speed, position and time on screen
