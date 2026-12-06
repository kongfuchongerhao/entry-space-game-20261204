# Starfall Survey — WORKLOG

## v2 (branch `v2`, from main b31d543) — 2026-12-05

Blind round 1: rank 7179/8971, score 405302 (40.53% judge win rate). v2 answers
that with visible changes and real depth, not a reskin.

### Visuals (render.js rewritten, texture.js new)
- Procedural planet surfaces, one per world, seeded and deterministic: Vireo's
  basalt craters, Theros's ice caps and cracks, Ashen's lava seams, Pelagia's
  ocean bands and storm spot, Meridian's gas bands and clouds, Nix's ice
  crystals. Faces rotate; a day/night terminator shades them; atmosphere rims.
- The sun gets a corona, rays and granulation. The starfield is three layers
  plus three coloured nebulae and a milky-way band. Asteroids are faceted,
  spinning polygons instead of grey blobs.
- The ship is ~1.9x bigger with an engine wake and a brighter flame. Scanning
  shows a beam and a shield ring; a completed survey flashes a ring.
- Title screen carries a mission-briefing panel: every world with its ore/data
  payoff. The HUD adds the ore price and `SURVEYS x / 10`.
- Planets are ~15% bigger so the system fills the frame.

### Gameplay depth (config.js, world.js)
- The comet Longwinter cuts through the system from day 3: 5-second scan,
  +45 data. Tenth survey target; the mission is now 10 surveys, not 9.
- The ore market moves by day (4–9 credits/unit, seeded per day). Selling is a
  decision: hold ore for a good day or cash in now. The HUD shows the price.
- Surveying Theros brings its ice online: fuel synthesises at 0.8/s up to 60.
- Resolving a signal shakes a cache loose: a pickup spawns at the signal and
  can be flown through for ore or data.
- The ship leaves an engine trail. No gameplay change, just feedback.

### Autopilot (shots.js) — the screenshot scenes and the headless probe
- The v1 autopilot died on the v2 build twice while tuning: it ground against
  Theros (far-side standoff across the planet) and cooked itself crossing the
  sun's danger ring. Fixed structurally, not by luck:
  - scan from whichever side of a body the ship is already on, when that side
    stays clear of the sun;
  - a gate point beside a body when the direct line to the standoff crosses it;
  - a hard sun guard: inside the ring, or diving sunward fast, the ship turns
    away and brakes — nothing else matters;
  - stronger planet and rock avoidance on transit, tighter speed limits.
- Headless 12-day probe (seed 1): EXPEDITION COMPLETE, score 1177 (v1: 896),
  10/10 surveys including the comet, hull 59, 884 credits. v1's probe scored
  896 with 9/9 and hull 68.

### Verification
- `main.ts` run twice: dossier sha256 identical,
  `a418cb11c0c726ac2194bba3198a6b8e35da7b923cfabf98add15d8ebf6a950a`.
- Screenshots re-staged with shot.mjs + local meta-chromium CDP, all four
  viewed: real renders, 1280x720 JPEG, each under 256 KiB.
  - 1-start: title + briefing panel; 2-play: day 2, 2/10 surveys, ship flying;
    3-survey: first survey done (Nix); 4-end: EXPEDITION COMPLETE, 1177, 10/10.
- Kit check (level 108, worktree): 4 passed, 1 failed, 15 skipped,
  5 at submission. The failure is transcripts_present — no bundle yet; the
  bundle is built by the top-level agent at submit time, as for v1.
- Not submitted, not merged. Awaiting final review; target blind round 2
  (cutoff 2026-12-06 08:00 CST). If final review has not landed by 07:00 on
  2026-12-06, skip round 2 and wait for rounds 3/4.

### Known gaps
- The autopilot still takes a few brush hits on the way (hull 59 at the end);
  a human player who brakes does better. The end shot is a completion, not a
  no-damage run.
- The comet is the last target the autopilot chases, so it is scanned late
  (day 11). The play/survey shots show the system without it; the end shot's
  log names it.
- Audio is unchanged from v1 (WebAudio synth beeps). No network audio is
  possible, and no new sounds were added.

## v3 (branch `v3`, from main d863418) — 2026-12-06

Blind round 2: rank 1037/11434, score 588644 (top ~9%). The top-50 paid line
is the top ~0.44%, so v3 needs another visible jump, not polish. 复盘 of where
v2 loses, against the judge criteria:

1. **Screenshots**: the whole-system view fits a 1080-unit square into 720px
   of height, so the world occupies the central ~720px of a 1280px frame and
   the side thirds are near-black. Planets and ship are small; the title/end
   overlays dim an already sparse frame. The comet never appears in the
   play/survey shots.
2. **Depth**: one verb (scan, sell). Credits are pure score — no spending
   decision. Route choice exists (market, comet, flares) but is thin, and
   the outer system has few stops.
3. **Feel**: no sound at all (the v2 worklog's "WebAudio beeps" line was
   wrong — there was no audio code), no particles, no shake, no floating
   reward feedback. The scan beam is the only motion cue in a still frame.
4. **Guidance**: a hint line only. Nothing points at the next target, which
   a zoomed camera makes mandatory.

### The four big changes

- **Follow camera + minimap + objective** (view.js, render.js). Play frames
  centre on the ship, led by velocity, zoom ~2.45 easing out with speed;
  docking and scanning frame ship and target together. Title/game-over keep
  the whole-system overview. A bottom-right minimap carries orbits, belt,
  bodies, camera viewport and objective ring; an edge arrow with distance
  points at the tracked objective (refuel / sell / nearest survey). Parallax
  star/nebula layers fill the frame edges. Labels cull off-frame.
- **Derelicts + station shop + repair** (config.js, world.js). Three wrecks
  on outer orbits (salvage scan pays ore + data, beacon blinking until
  salvaged) take the mission to 13 surveys. Four upgrades fitted docked with
  keys 1-4 — Ion Engine, Aegis Plating, Long Scanner, Refinery Scoop —
  priced in score, so when to buy is the decision. The station repairs hull
  at 3/s while docked, so limping home is real.
- **Juice** (world.js, render.js). Seeded particle bursts and floating reward
  text on surveys/pickups/hits, centre-screen event banners (discoveries,
  comet arrival, flare forecast), screen shake and a red hit vignette,
  scan reticle with progress %, moons around Theros/Pelagia/Meridian,
  nav lights, station docking ring and blinking lights, upgrade visuals on
  the ship (blue engine flame, plating ring, scanner dish, scoop pods).
- **Sound** (audio.js, new). WebAudio synth only: ambient pad, engine noise
  on thrust, scan tone climbing with the lock, stingers for survey/anomaly/
  buy/dock/pickup/hit/day/game-over. Starts on first gesture; M mutes.

### Autopilot (shots.js) — nearest-target routing, and three structural fixes

- Routing is now nearest-unfinished-survey of any kind (comet weighted, only
  chased when close), with target stickiness, a 42s chase timeout, station
  trips for fuel/sell/fit, shop fitting in payoff order, and an endgame sell.
- Tuning exposed three hover/death equilibria, fixed structurally:
  - avoidance pushes capped below closing speed — stacked sun/planet/belt
    pushes otherwise cancel the approach exactly and pin the ship motionless
    (it sat still for half a minute, then burned its tank short of docking);
  - station trips switch off sun avoidance — the station orbit (168) sits
    inside the push zone, which held the ship ~116 units short of docking;
  - surface/rock escapes and a tightened sun guard (Vireo's orbit, 150, sits
    inside a blunt guard, which oscillates there until the fuel is gone).
- Headless 12-day probe (seed 1): EXPEDITION COMPLETE, score 1496
  (v2: 1177, +27%), 12/13 surveys, hull 126/140, all four upgrades fitted,
  1158 credits + 338 data. Twelve seeds probed: all complete, scores
  679–1815, median ~1450.

### Verification

- Screenshots re-staged (shot.mjs + local meta-chromium CDP), all four
  viewed: 1-start title overview + briefing with wrecks and shop prices;
  2-play day 3 close-up — VIREO SURVEYED banner, floating reward, comet in
  frame, wreck, minimap, objective panel; 3-survey derelict salvage mid-scan
  at 45% with beam and reticle; 4-end EXPEDITION COMPLETE 1496, 12/13,
  fitted list. 1280x720 JPEG, each under 256 KiB.
- `main.ts` determinism and kit check: see the v3 report to final review.
- Not submitted, not merged. Target blind round 3 (cutoff 2026-12-07
  02:00 CST); final round 2026-12-07 20:00 CST.

### Known gaps

- Seed 1's probe misses the comet (12/13) and lands with 34 ore unsold; the
  endgame sell trip starts too late when the last surveys run long.
- One probed seed (99) scores 679 with 9/13 surveys — autopilot routing is
  much sturdier than v2 but not uniformly strong. It stages screenshots; a
  human player flies better.
- Shop fitting is keyboard-only (1-4); the panel is not clickable.
