// The screenshot scenes behind ?shot=start|play|survey|end. Each one plays the real
// rules forward from a fresh world, steered by an autopilot that flies like a
// careful player — it chases the nearest unsurveyed body, matches its speed to
// scan, and goes home to the station when fuel runs low — so every frame is what
// a real expedition looks like, and the same seed always gives the same frame.
import { SCAN, STEP, SUN } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 50;
const SURVEY_LIMIT_SECONDS = 150;
const END_LIMIT_SECONDS = 320;
/** Head for the station once fuel falls to this. */
const FUEL_RESERVE = 35;

/**
 * The control that flies the ship toward `target` while matching its velocity, so
 * the ship arrives slow enough to scan or dock. Rocks nearby push the ship off
 * its line, so it does not fly through the belt blind.
 */
function seekControl(state, target) {
  const ship = state.ship;
  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy);
  const closing = Math.min(180, dist * 0.6);
  const desVx = target.vx + (dist > 0.01 ? (dx / dist) * closing : 0);
  const desVy = target.vy + (dist > 0.01 ? (dy / dist) * closing : 0);
  // The sun pushes back: never drift into its danger ring.
  let avoidX = 0;
  let avoidY = 0;
  const sunDist = Math.hypot(ship.x - SUN.x, ship.y - SUN.y);
  if (sunDist < SUN.dangerRadius + 70 && sunDist > 0.01) {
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
  // brushing worlds on the way past them. The target planet is skipped — the
  // ship is meant to close with that one, via a gate point or its standoff.
  // The push is strong and starts far out: at approach speed a soft push is
  // not enough to bend the ship around a world in its path.
  for (const planet of state.planets) {
    const toTarget = Math.hypot(target.x - planet.x, target.y - planet.y);
    if (toTarget < planet.radius + SCAN.range + 40) continue;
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
    thrust: !brake && errMag > 25 && Math.abs(diff) < 0.7,
    turn: diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0,
    brake,
    scan: false,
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

/** The autopilot's control for this frame: survey, refuel, or hold a scan. */
export function autopilot(state) {
  const ship = state.ship;
  if (state.docked) {
    if (ship.fuel > 85) return { thrust: true, turn: 0, brake: false, scan: false, target: null, clearTarget: false };
    return { thrust: false, turn: 0, brake: false, scan: false, target: null, clearTarget: false };
  }
  if (ship.fuel < FUEL_RESERVE) {
    return seekControl(state, { x: state.station.x, y: state.station.y, vx: state.station.vx, vy: state.station.vy });
  }
  // Hard sun guard: never fly into the sun. The soft push in seekControl is not
  // enough at approach speed — the v2 probe cooked itself crossing the ring. If
  // the ship is inside the ring, or diving sunward fast, nothing else matters:
  // turn away from the sun and thrust out, braking all the while so the inward
  // speed dies while the ship turns. (A ship holding a scan has almost no
  // radial velocity, so this never fights a scan.)
  const sunDx = ship.x - SUN.x;
  const sunDy = ship.y - SUN.y;
  const sunDist = Math.hypot(sunDx, sunDy);
  const radialV = (ship.vx * sunDx + ship.vy * sunDy) / (sunDist || 1);
  if (sunDist < SUN.dangerRadius + 25 || (sunDist < SUN.dangerRadius + 80 && radialV < -20)) {
    const away = Math.atan2(sunDy, sunDx);
    let diff = away - ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return {
      thrust: Math.abs(diff) < 1.0,
      turn: diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0,
      brake: true,
      scan: false, target: null, clearTarget: false,
    };
  }
  let best = null;
  for (const planet of state.planets) {
    if (planet.surveyed) continue;
    const d = Math.hypot(planet.x - ship.x, planet.y - ship.y);
    if (best === null || d < best.distance) {
      best = { kind: 'planet', body: planet, distance: d };
    }
  }
  if (best === null) {
    for (const anomaly of state.anomalies) {
      if (anomaly.resolved) continue;
      const d = Math.hypot(anomaly.x - ship.x, anomaly.y - ship.y);
      if (best === null || d < best.distance) {
        best = { kind: 'anomaly', body: anomaly, distance: d };
      }
    }
  }
  if (best === null && state.comet.active && !state.comet.surveyed) {
    // The comet is the last target: big data, but it cuts through the belt.
    best = { kind: 'comet', body: state.comet, distance: Math.hypot(state.comet.x - ship.x, state.comet.y - ship.y) };
  }
  if (best === null) {
    // Everything is surveyed: head for the station and sell the ore.
    return seekControl(state, { x: state.station.x, y: state.station.y, vx: state.station.vx, vy: state.station.vy });
  }
  const range = best.kind === 'planet' ? best.body.radius + SCAN.range : 40 + SCAN.range;
  const point = scanPoint(best.body, best.kind, ship);
  // Route via a gate beside the body when the direct line would cross it.
  const gate = gateFor(state, best.body, point);
  const target = gate && Math.hypot(gate.x - ship.x, gate.y - ship.y) > 40 ? gate : point;
  const control = seekControl(state, target);
  if (best.distance < range - 6) {
    const rel = Math.hypot(ship.vx - best.body.vx, ship.vy - best.body.vy);
    control.scan = rel < SCAN.maxSpeed;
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
  if (name === 'survey') {
    for (let index = 0; index < SURVEY_LIMIT_SECONDS / STEP; index += 1) {
      world.step(STEP, autopilot(world.state), false);
      if (world.state.surveyedCount >= 1) {
        for (let extra = 0; extra < 2 / STEP; extra += 1) world.step(STEP, autopilot(world.state), false);
        break;
      }
      if (world.state.over) break;
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    if (world.step(STEP, autopilot(world.state), false) & EVENT_OVER) break;
  }
  const over = world.state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
