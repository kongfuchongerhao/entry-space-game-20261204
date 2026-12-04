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
 * the ship arrives slow enough to scan or dock.
 */
function seekControl(state, target) {
  const ship = state.ship;
  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy);
  const closing = Math.min(200, dist * 0.7);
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
  const errX = desVx + avoidX - ship.vx;
  const errY = desVy + avoidY - ship.vy;
  const errMag = Math.hypot(errX, errY);
  const wanted = Math.atan2(errY, errX);
  let diff = wanted - ship.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return {
    thrust: errMag > 25 && Math.abs(diff) < 0.7,
    turn: diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0,
    brake: errMag < 15 && Math.hypot(ship.vx, ship.vy) > 60,
    scan: false,
    target: null,
    clearTarget: false,
  };
}

/** The autopilot's control for this frame: survey, refuel, or hold a scan. */
function autopilot(state) {
  const ship = state.ship;
  if (state.docked) {
    if (ship.fuel > 85) return { thrust: true, turn: 0, brake: false, scan: false, target: null, clearTarget: false };
    return { thrust: false, turn: 0, brake: false, scan: false, target: null, clearTarget: false };
  }
  if (ship.fuel < FUEL_RESERVE) {
    return seekControl(state, { x: state.station.x, y: state.station.y, vx: state.station.vx, vy: state.station.vy });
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
  if (best === null) {
    // Everything is surveyed: head for the station and sell the ore.
    return seekControl(state, { x: state.station.x, y: state.station.y, vx: state.station.vx, vy: state.station.vy });
  }
  const range = best.kind === 'planet' ? best.body.radius + SCAN.range : 40 + SCAN.range;
  const control = seekControl(state, { x: best.body.x, y: best.body.y, vx: best.body.vx, vy: best.body.vy });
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
