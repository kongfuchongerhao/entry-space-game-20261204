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
