# Starfall Survey

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/kongfuchongerhao/entry-space-game-20261204/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/kongfuchongerhao/entry-space-game-20261204/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

Starfall Survey — a Kestrel system expedition. Fly a survey ship through six
orbiting worlds, hold a scan to survey each planet, resolve wandering signals,
and chase the comet Longwinter when it cuts through the system from day 3 —
ten surveys in all. Gather ore and data, and sell the ore at Kestrel Station:
the price moves day by day, so when you sell is a decision. Theros's ice
synthesises fuel once surveyed. The mission runs 12 days. Fuel burns on
thrust, the sun burns the hull, and solar flares on days 4 and 8 make it burn
twice as hot.

## How to play

- **WASD / arrow keys** — thrust, turn, brake. **Click** anywhere to set a
  course the ship steers itself toward.
- **Hold Space** — scan, when slow and close to an unsurveyed planet or signal.
- **Dock** at Kestrel Station (slow and close) to refuel and sell ore — check
  the ore price in the HUD first; it changes every day.
- **P / Esc** — pause. **Enter** — start again.

## Run it

Serve `game/` with any static server and open `game/index.html` in a desktop
browser — no network requests, no build step:

```sh
node serve.ts   # serves game/ at http://localhost:8080
```

Build the entry dossier the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Files

- `game/index.html` — the page; `game/src/main.js` — boot and the game loop.
- `game/src/world.js` — the simulation: orbits, fuel, hull, scanning, docking.
- `game/src/render.js` — everything the eye sees, plus the HUD and log.
- `game/src/input.js` — keyboard and mouse. `game/src/view.js` — the view transform.
- `game/src/shots.js` — the autopilot that stages the screenshot scenes.
- `game/src/config.js` — every tuning number, colour and body in one place.
- `game/src/texture.js` — procedural planet surfaces: craters, bands, clouds,
  lava, ice; the asteroid polygons. No images, no network.
- `game/src/random.js` — the seeded RNG, so a seed always replays the same system.
- `main.ts` — the entry program (Node 22, standard library only).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
