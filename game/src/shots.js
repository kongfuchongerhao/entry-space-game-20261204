// The screenshot scenes behind ?shot=start|play|survey|end. Each one plays the real
// rules forward from a fresh world, steered by an autopilot that flies like a
// careful player — it chases the nearest unfinished survey, matches its speed to
// scan, sells ore on a good-price day, fits upgrades at the station, and goes
// home when fuel runs low — so every frame is what a real expedition looks
// like, and the same seed always gives the same frame.
import { SCAN, STEP, SUN, UPGRADES, priceForDay } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_LIMIT_SECONDS = 110;
const SURVEY_LIMIT_SECONDS = 170;
const END_LIMIT_SECONDS = 320;
/** Fitting order at the shop: the scoop and scanner pay for themselves first. */
const BUY_ORDER = ['scoop', 'scanner', 'engine', 'plating'];

/**
 * The control that flies the ship toward `target` while matching its velocity, so
 * the ship arrives slow enough to scan or dock. Rocks nearby push the ship off
 * its line, so it does not fly through the belt blind.
 */
function seekControl(state, target, skipPlanet = null, calmSun = false) {
  const ship = state.ship;
  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy);
  const closing = Math.min(155, dist * 0.55);
  const desVx = target.vx + (dist > 0.01 ? (dx / dist) * closing : 0);
  const desVy = target.vy + (dist > 0.01 ? (dy / dist) * closing : 0);
  // The sun pushes back: never drift into its danger ring. Station trips
  // switch this off: the station's orbit (168) is inside the push zone, so
  // the push holds the ship ~116 units short of docking forever, and the
  // hard sun guard still covers real danger.
  let avoidX = 0;
  let avoidY = 0;
  const sunDist = Math.hypot(ship.x - SUN.x, ship.y - SUN.y);
  if (!calmSun && sunDist < SUN.dangerRadius + 70 && sunDist > 0.01) {
    const push = (SUN.dangerRadius + 70 - sunDist) * 2;
    avoidX = ((ship.x - SUN.x) / sunDist) * push;
    avoidY = ((ship.y - SUN.y) / sunDist) * push;
  }
  // Rocks push back too: steer around the ones dead ahead. The push starts
  // further out than v1 — the belt cost the v2 probe three strikes.
  for (const rock of state.rocks) {
    const rx = ship.x - rock.x;
    const ry = ship.y - rock.y;
    const rd = Math.hypot(rx, ry);
    if (rd < 140 && rd > 0.01) {
      const push = (140 - rd) * 2.2;
      avoidX += (rx / rd) * push;
      avoidY += (ry / rd) * push;
    }
  }
  // Planets that are not the destination push back as well: the v2 probe kept
  // brushing worlds on the way past them. Only the destination planet itself
  // is skipped — the ship is meant to close with that one, via a gate point
  // or its standoff. (Skipping any planet near the target point let the v3
  // probe grind itself to death on Theros while station-bound.) The push is
  // strong and starts far out: at approach speed a soft push is not enough
  // to bend the ship around a world in its path.
  for (const planet of state.planets) {
    if (planet === skipPlanet) continue;
    const rx = ship.x - planet.x;
    const ry = ship.y - planet.y;
    const rd = Math.hypot(rx, ry);
    const edge = planet.radius + 160;
    if (rd < edge && rd > 0.01) {
      const push = (edge - rd) * 2.5;
      avoidX += (rx / rd) * push;
      avoidY += (ry / rd) * push;
    }
  }
  // Cap the total avoidance below the closing speed: stacked pushes (sun +
  // planet + belt) otherwise cancel the approach exactly and pin the ship in
  // a hover it never escapes — the v3 probe sat motionless for half a minute
  // with a planet between it and its target, then burned its tank the same
  // way short of the station.
  const avoidMag = Math.hypot(avoidX, avoidY);
  const avoidCap = Math.min(80, closing * 0.75);
  if (avoidMag > avoidCap) {
    avoidX *= avoidCap / avoidMag;
    avoidY *= avoidCap / avoidMag;
  }
  const errX = desVx + avoidX - ship.vx;
  const errY = desVy + avoidY - ship.vy;
  const errMag = Math.hypot(errX, errY);
  const wanted = Math.atan2(errY, errX);
  let diff = wanted - ship.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  // Speed limiter: never fly faster than the approach wants, plus a margin. The
  // brake is a retro burn that works whatever way the ship faces, so it stops an
  // overshoot into a planet — or a plunge into the sun — before the ship can turn.
  // The margin is tight: the v2 probe brushed planets on hot approaches.
  const desSpeed = Math.hypot(desVx + avoidX, desVy + avoidY);
  const shipSpeed = Math.hypot(ship.vx, ship.vy);
  const brake = shipSpeed > desSpeed + 25;
  return {
    thrust: !brake && errMag > 32 && Math.abs(diff) < 0.7,
    turn: diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0,
    brake,
    scan: false,
    buy: -1,
    target: null,
    clearTarget: false,
  };
}

/**
 * The point to hold a scan from: on the far side of the body from the sun, inside
 * scan range but clear of the body itself, moving with it. Scanning from the far
 * side keeps the ship out of the sun's danger ring even for the inner planets.
 * The standoff sits further out than v1 (0.8 of scan range): the bigger v2
 * worlds need the extra margin on approach.
 *
 * But a far-side point is a trap when the ship is already on the near side: the
 * straight line to it crosses the planet, and the ship slides along the surface
 * taking brush damage (that is how the v2 probe died on Meridian). So when the
 * near side stays clear of the sun's danger ring, the ship scans from whichever
 * side it is already on.
 */
function scanPoint(body, kind, ship) {
  const standoff = kind === 'planet' ? body.radius + SCAN.range * 0.8 : 40 + SCAN.range * 0.8;
  const nx = body.x - SUN.x;
  const ny = body.y - SUN.y;
  const n = Math.hypot(nx, ny) || 1;
  const ux = nx / n;
  const uy = ny / n;
  const far = { x: body.x + ux * standoff, y: body.y + uy * standoff };
  const near = { x: body.x - ux * standoff, y: body.y - uy * standoff };
  let point = far;
  if (ship) {
    const nearSunDist = Math.hypot(near.x - SUN.x, near.y - SUN.y);
    if (nearSunDist > SUN.dangerRadius + 30) {
      const dFar = Math.hypot(ship.x - far.x, ship.y - far.y);
      const dNear = Math.hypot(ship.x - near.x, ship.y - near.y);
      if (dNear < dFar) point = near;
    }
  }
  // The standoff point rides with the body: its velocity is the body's, plus the
  // turn of the offset as the body circles the sun.
  const px = point.x - body.x;
  const py = point.y - body.y;
  const pl = Math.hypot(px, py) || 1;
  const orbitSpeed = body.orbitSpeed;
  return {
    x: point.x,
    y: point.y,
    vx: body.vx + (-py / pl) * orbitSpeed * standoff,
    vy: body.vy + (px / pl) * orbitSpeed * standoff,
  };
}

/**
 * A gate point beside the target body, on the ship's side: when the straight
 * line from the ship to the standoff point crosses the body, the ship routes
 * via this gate first instead of flying into the body's near side and grinding
 * against it. Returns null when the direct line is already clear.
 */
function gateFor(state, body, point) {
  const ship = state.ship;
  const radius = body.radius ?? 40;
  // Only the final approach needs a gate: from far away the straight line is
  // fine, and routing via the gate from across the system wastes the mission.
  if (Math.hypot(body.x - ship.x, body.y - ship.y) > radius + 160) return null;
  const dx = point.x - ship.x;
  const dy = point.y - ship.y;
  const len = Math.hypot(dx, dy) || 1;
  const relX = body.x - ship.x;
  const relY = body.y - ship.y;
  const cross = Math.abs(relX * dy - relY * dx) / len;
  if (cross > radius + 25) return null;
  const nx = body.x - SUN.x;
  const ny = body.y - SUN.y;
  const n = Math.hypot(nx, ny) || 1;
  const ux = nx / n;
  const uy = ny / n;
  const side = (relX * uy - relY * ux) >= 0 ? 1 : -1;
  return {
    x: body.x + (-uy) * side * (radius + 110),
    y: body.y + (ux) * side * (radius + 110),
    vx: body.vx,
    vy: body.vy,
  };
}

/** The autopilot's control for this frame: survey, refuel, shop, or hold a scan. */
export function autopilot(state) {
  const ship = state.ship;
  const idle = { thrust: false, turn: 0, brake: false, scan: false, buy: -1, target: null, clearTarget: false };
  if (state.docked) {
    // Fit what the credits allow, in payoff order, one fitting per frame.
    for (const id of BUY_ORDER) {
      const index = UPGRADES.findIndex((fitting) => fitting.id === id);
      const fitting = UPGRADES[index];
      if (state.upgrades[id] || state.cargo.credits < fitting.cost) continue;
      if (id === 'engine' && state.cargo.credits < fitting.cost + 150) continue;
      if (id === 'plating' && ship.hull > 60 && state.cargo.credits < fitting.cost + 200) continue;
      return { ...idle, buy: index };
    }
    // Stay for repairs only when badly hurt; the clock is worth more.
    if (ship.fuel > 85 && (ship.hull > 45 || ship.hull >= state.hullMax - 1)) {
      return { ...idle, thrust: true };
    }
    return idle;
  }
  // Surface escape first: grinding along a planet's skin takes brush damage
  // every cooldown tick and the steering cannot always peel off. If the ship
  // is touching a world it is not holding a scan on, nothing else matters:
  // brake, turn straight away from the surface, and thrust clear. A proper
  // scan hold sits at standoff (radius + 62), never touching, so contact
  // always escapes — banked scan progress decays slower than the hull does.
  for (const planet of state.planets) {
    const dx = ship.x - planet.x;
    const dy = ship.y - planet.y;
    const dist = Math.hypot(dx, dy);
    const scanningThis = state.scan.kind === 'planet'
      && state.planets[state.scan.index] === planet && planet.progress > 0;
    if (dist < planet.radius + 30 && !(scanningThis && dist > planet.radius + 22)) {
      const away = Math.atan2(dy, dx);
      let diff = away - ship.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return {
        thrust: Math.abs(diff) < 0.9,
        turn: diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0,
        brake: true,
        scan: false, buy: -1, target: null, clearTarget: false,
      };
    }
  }
  // Rock escape: a belt rock overlapping the ship strikes every cooldown
  // tick, and the capped avoidance in seekControl cannot always clear it —
  // the v3 probe sat in the belt at speed 3 and took six strikes in a row.
  for (const rock of state.rocks) {
    const dx = ship.x - rock.x;
    const dy = ship.y - rock.y;
    if (Math.hypot(dx, dy) < rock.radius + 26) {
      const away = Math.atan2(dy, dx);
      let diff = away - ship.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return {
        thrust: Math.abs(diff) < 0.9,
        turn: diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0,
        brake: false,
        scan: false, buy: -1, target: null, clearTarget: false,
      };
    }
  }
  // Hard sun guard: never cook in the ring. It fires only when truly in
  // danger — inside the ring's edge, or diving sunward fast — because
  // Vireo's whole orbit (150) sits inside a wider guard, and a blunt guard
  // oscillates there until the fuel is gone. Turn away from the sun and
  // thrust out, braking all the while so the inward speed dies while the
  // ship turns. A ship holding a scan has almost no radial velocity, so
  // this never fights a scan.
  const sunDx = ship.x - SUN.x;
  const sunDy = ship.y - SUN.y;
  const sunDist = Math.hypot(sunDx, sunDy);
  const radialV = (ship.vx * sunDx + ship.vy * sunDy) / (sunDist || 1);
  if (sunDist < SUN.dangerRadius + 12 || (sunDist < SUN.dangerRadius + 55 && radialV < -35)) {
    const away = Math.atan2(sunDy, sunDx);
    let diff = away - ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return {
      thrust: Math.abs(diff) < 1.0,
      turn: diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0,
      brake: true,
      scan: false, buy: -1, target: null, clearTarget: false,
    };
  }
  // Station trips: fuel (reserve grows with distance home), a full hold on
  // a good-price day, the endgame sell, or an early sell-and-fit run once
  // three surveys are banked.
  const price = priceForDay(state.day);
  const stationDist = Math.hypot(state.station.x - ship.x, state.station.y - ship.y);
  const wantStation = ship.fuel < 18 + stationDist * 0.07
    || (state.cargo.ore >= 64 && price >= 8)
    || state.cargo.ore >= 115
    || (state.day >= 11 && state.cargo.ore >= 45)
    || (state.day >= 12 && state.cargo.ore >= 25)
    || (state.surveyedCount >= 3 && state.cargo.ore >= 42 && price >= 7
      && (!state.upgrades.scoop || !state.upgrades.scanner));
  if (wantStation) {
    return seekControl(state, { x: state.station.x, y: state.station.y, vx: state.station.vx, vy: state.station.vy }, null, true);
  }
  // Nearest unfinished survey wins, whatever kind it is — routing by
  // distance instead of by kind is what leaves time for the derelicts. The
  // comet is weighted down: fast, far out, only worth the chase when close.
  // The choice is sticky: re-picking the nearest every frame makes the ship
  // oscillate between two targets and burn its fuel going nowhere, so the
  // current target is kept until it is done or another is far closer.
  let best = null;
  const consider = (kind, body, weight) => {
    const distance = Math.hypot(body.x - ship.x, body.y - ship.y);
    if (best === null || distance * weight < best.weighted) {
      best = { kind, body, distance, weighted: distance * weight };
    }
  };
  for (const planet of state.planets) if (!planet.surveyed) consider('planet', planet, 1);
  for (const anomaly of state.anomalies) if (!anomaly.resolved) consider('anomaly', anomaly, 1);
  for (const wreck of state.derelicts) if (!wreck.salvaged) consider('derelict', wreck, 1);
  // The comet is only worth chasing when already close: it is fast, its path
  // leaves the system, and an open-ended chase burns the whole tank.
  if (state.comet.active && !state.comet.surveyed
    && Math.hypot(state.comet.x - ship.x, state.comet.y - ship.y) < 400) {
    consider('comet', state.comet, 1.35);
  }
  // A target chased too long without a survey is dropped for a while: some
  // geometries (a fast comet, a planet behind the sun) never close, and the
  // clock and tank are worth more than one stubborn target.
  const skipped = state.autoSkip && state.time < state.autoSkip.until
    ? state.autoSkip.body : null;
  if (best !== null && best.body === skipped) {
    const first = best;
    best = null;
    for (const planet of state.planets) {
      if (!planet.surveyed && planet !== skipped) consider('planet', planet, 1);
    }
    for (const anomaly of state.anomalies) {
      if (!anomaly.resolved && anomaly !== skipped) consider('anomaly', anomaly, 1);
    }
    for (const wreck of state.derelicts) {
      if (!wreck.salvaged && wreck !== skipped) consider('derelict', wreck, 1);
    }
    if (best === null) best = first;
  }
  if (best === null) {
    // Everything is surveyed: head for the station and sell the ore.
    state.autoTarget = null;
    return seekControl(state, { x: state.station.x, y: state.station.y, vx: state.station.vx, vy: state.station.vy }, null, true);
  }
  const held = state.autoTarget;
  const heldDone = !held
    || (held.kind === 'planet' && held.body.surveyed)
    || (held.kind === 'anomaly' && held.body.resolved)
    || (held.kind === 'derelict' && held.body.salvaged)
    || (held.kind === 'comet' && (held.body.surveyed || !held.body.active));
  if (!heldDone && held.body !== best.body) {
    const heldDistance = Math.hypot(held.body.x - ship.x, held.body.y - ship.y)
      * (held.kind === 'comet' ? 1.35 : 1);
    if (best.weighted > heldDistance * 0.55) {
      best = {
        kind: held.kind,
        body: held.body,
        distance: Math.hypot(held.body.x - ship.x, held.body.y - ship.y),
        weighted: heldDistance,
      };
    }
  }
  state.autoTarget = { kind: best.kind, body: best.body };
  if (!held || held.body !== best.body) state.autoSince = state.time;
  if (state.time - (state.autoSince ?? state.time) > 42) {
    state.autoSkip = { body: best.body, until: state.time + 25 };
    state.autoTarget = null;
    state.autoSince = state.time;
  }
  const range = (best.kind === 'planet' ? best.body.radius : best.kind === 'derelict' ? 34 : 40)
    + SCAN.range + (state.upgrades.scanner ? 45 : 0);
  const point = scanPoint(best.body, best.kind, ship);
  // Route via a gate beside the body when the direct line would cross it.
  const gate = gateFor(state, best.body, point);
  const target = gate && Math.hypot(gate.x - ship.x, gate.y - ship.y) > 40 ? gate : point;
  const control = seekControl(state, target, best.kind === 'planet' ? best.body : null);
  if (best.distance < range - 6) {
    const rel = Math.hypot(ship.vx - best.body.vx, ship.vy - best.body.vy);
    control.scan = rel < SCAN.maxSpeed + (state.upgrades.scanner ? 25 : 0);
  }
  return control;
}

/**
 * Set `world` to the named scene (start, play, survey or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'survey' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, null, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    // Mid-expedition: four surveys banked, comet in system, banner still up
    // from the last discovery and the ship already burning for the next one.
    let afterSurvey = -1;
    for (let index = 0; index < PLAY_LIMIT_SECONDS / STEP; index += 1) {
      world.step(STEP, autopilot(world.state), false);
      const state = world.state;
      if (state.over) break;
      if (afterSurvey < 0 && state.surveyedCount >= 4 && state.day >= 3 && !state.docked) {
        afterSurvey = state.time;
      }
      if (afterSurvey >= 0 && state.time - afterSurvey >= 2.5 && !state.docked) break;
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'survey') {
    // Mid-scan: beam locked, progress ring past halfway, two surveys already
    // in the log — the verb of the game, caught in the act.
    for (let index = 0; index < SURVEY_LIMIT_SECONDS / STEP; index += 1) {
      world.step(STEP, autopilot(world.state), false);
      const state = world.state;
      if (state.over) break;
      if (state.surveyedCount >= 2 && state.scan.kind) {
        const body = state.scan.kind === 'planet' ? state.planets[state.scan.index]
          : state.scan.kind === 'anomaly' ? state.anomalies[state.scan.index]
          : state.scan.kind === 'derelict' ? state.derelicts[state.scan.index]
          : state.comet;
        const fraction = body.progress / state.scan.needed;
        if (fraction >= 0.45 && fraction <= 0.85) break;
      }
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
    if (world.step(STEP, autopilot(world.state), false) & EVENT_OVER) break;
  }
  const over = world.state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
