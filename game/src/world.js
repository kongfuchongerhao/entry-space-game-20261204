// The Kestrel system itself: one ship, six planets, a station, a belt and three
// wandering signals, all moving on fixed orbits, so the same seed replays the same
// system. The world advances in fixed steps; each step returns the events that
// happened, as a bitmask, and the renderer paints the state.
//
// The mission: survey planets and resolve anomalies (hold Space, slow and close),
// gather ore and data, sell ore at the station for credits, and bring the best
// score home before day 12 ends. Fuel burns on thrust; the sun burns the hull.
import {
  ANOMALIES, BELT, DAY_SECONDS, FIELD, FLARE_DAYS, FUEL_MAX, HULL_MAX,
  MISSION_DAYS, PICKUP, PLANETS, SCAN, SHIP, STATION, SUN, scoreOf,
} from './config.js';
import { createRandom } from './random.js';

export const EVENT_SURVEY = 1;
export const EVENT_ANOMALY = 2;
export const EVENT_DOCK = 4;
export const EVENT_PICKUP = 8;
export const EVENT_HIT = 16;
export const EVENT_DAY = 32;
export const EVENT_OVER = 64;

/** How fast the ship turns, radians per second. */
const TURN_RATE = 3.4;
/** Hull lost on an asteroid strike, and on brushing a planet or the station. */
const ROCK_DAMAGE = 12;
const BRUSH_DAMAGE = 4;
/** Seconds between damage ticks from the same hazard. */
const HIT_COOLDOWN = 0.6;
/** A pickup drifts away after this many seconds. */
const PICKUP_LIFE = 40;

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a body on a circular orbit around the sun is at `time`, and how fast it moves. */
function orbitPosition(orbitRadius, orbitSpeed, angle0, time) {
  const angle = angle0 + orbitSpeed * time;
  return {
    x: SUN.x + orbitRadius * Math.cos(angle),
    y: SUN.y + orbitRadius * Math.sin(angle),
    vx: -orbitRadius * orbitSpeed * Math.sin(angle),
    vy: orbitRadius * orbitSpeed * Math.cos(angle),
  };
}

export function createWorld(seed) {
  const world = {
    seed,
    state: null,
    reset,
    step,
  };

  function freshState() {
    const random = createRandom(seed);
    const rocks = [];
    for (let index = 0; index < BELT.count; index += 1) {
      rocks.push({
        orbitRadius: BELT.inner + random() * (BELT.outer - BELT.inner),
        orbitSpeed: BELT.speed * (0.7 + random() * 0.6) * (random() < 0.5 ? 1 : -1),
        angle: random() * Math.PI * 2,
        radius: BELT.minRadius + random() * (BELT.maxRadius - BELT.minRadius),
        x: 0, y: 0,
      });
    }
    const stars = [];
    for (let index = 0; index < 140; index += 1) {
      stars.push({
        x: random() * (FIELD.width + 2 * 540) - 540,
        y: random() * (FIELD.height + 2 * 540) - 540,
        radius: 0.5 + random() * 1.3,
        twinkle: random() * Math.PI * 2,
      });
    }
    return {
      seed,
      time: 0,
      day: 1,
      dayTime: 0,
      flare: FLARE_DAYS.includes(1),
      ship: {
        x: SUN.x + STATION.orbitRadius + 60, y: SUN.y - 40,
        vx: 0, vy: 0, angle: -Math.PI / 2, fuel: FUEL_MAX, hull: HULL_MAX,
      },
      planets: PLANETS.map((planet) => ({ ...planet, x: 0, y: 0, vx: 0, vy: 0, surveyed: false, progress: 0 })),
      anomalies: ANOMALIES.map((anomaly) => ({ ...anomaly, x: 0, y: 0, vx: 0, vy: 0, resolved: false, progress: 0 })),
      station: { x: 0, y: 0, vx: 0, vy: 0 },
      rocks,
      stars,
      pickups: [],
      pickupTimer: 4,
      cargo: { ore: 0, data: 0, credits: 0 },
      log: [{ day: 1, text: 'Expedition begins — survey the Kestrel system' }],
      score: 0,
      over: false,
      overReason: '',
      message: 'Fly with WASD or arrows — click anywhere to set a course',
      messageUntil: 4,
      scan: { kind: null, index: -1, needed: 0 },
      docked: false,
      dockCooldown: 0,
      navTarget: null,
      lastHit: -10,
      surveyedCount: 0,
    };
  }

  function reset() {
    world.state = freshState();
    placeBodies(world.state, 0);
  }

  /** Put every orbiting body where the clock says it is. */
  function placeBodies(state, time) {
    for (const planet of state.planets) {
      const at = orbitPosition(planet.orbitRadius, planet.orbitSpeed, planet.angle, time);
      planet.x = at.x; planet.y = at.y; planet.vx = at.vx; planet.vy = at.vy;
    }
    for (const anomaly of state.anomalies) {
      const at = orbitPosition(anomaly.orbitRadius, anomaly.orbitSpeed, anomaly.angle, time);
      anomaly.x = at.x; anomaly.y = at.y; anomaly.vx = at.vx; anomaly.vy = at.vy;
    }
    const stationAt = orbitPosition(STATION.orbitRadius, STATION.orbitSpeed, 0.6, time);
    state.station.x = stationAt.x; state.station.y = stationAt.y;
    state.station.vx = stationAt.vx; state.station.vy = stationAt.vy;
    for (const rock of state.rocks) {
      const at = orbitPosition(rock.orbitRadius, rock.orbitSpeed, rock.angle, time);
      rock.x = at.x; rock.y = at.y;
    }
  }

  function log(state, text) {
    const last = state.log[state.log.length - 1];
    if (last && last.day === state.day && last.text === text) return;
    state.log.push({ day: state.day, text });
    if (state.log.length > 40) state.log.shift();
  }

  function say(state, text, seconds = 3) {
    state.message = text;
    state.messageUntil = state.time + seconds;
  }

  /** Steer toward a point: the turn and thrust that fly the ship there, gently. */
  function steerToward(state, targetX, targetY, arriveSpeed) {
    const ship = state.ship;
    const dx = targetX - ship.x;
    const dy = targetY - ship.y;
    const dist = Math.hypot(dx, dy);
    const wanted = Math.atan2(dy, dx);
    let diff = wanted - ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turn = diff > 0.12 ? 1 : diff < -0.12 ? -1 : 0;
    // Match speed to the distance: arrive slow enough to scan or dock.
    const speed = Math.hypot(ship.vx, ship.vy);
    const desired = Math.min(190, Math.max(arriveSpeed, dist * 0.6));
    const thrust = Math.abs(diff) < 0.6 && dist > 26 && speed < desired + 30;
    return { thrust, turn, brake: dist < 60 && speed > arriveSpeed + 25 };
  }

  function step(dt, control, attract) {
    const state = world.state;
    if (state.over && !attract) return 0;
    let events = 0;
    state.time += dt;

    // The clock and the bodies move whatever the ship does.
    placeBodies(state, state.time);

    // The title screen flies a lazy loop around the station; nothing is spent or lost.
    if (attract) {
      const waypoint = {
        x: SUN.x + 230 * Math.cos(state.time * 0.05),
        y: SUN.y + 230 * Math.sin(state.time * 0.05),
      };
      const pilot = steerToward(state, waypoint.x, waypoint.y, 60);
      fly(state, pilot, dt, true);
      state.navTarget = null;
      return 0;
    }

    if (control.clearTarget) state.navTarget = null;
    else if (control.target) state.navTarget = control.target;

    // A navigation target steers itself until the pilot takes the keys.
    let effective = control;
    if (state.navTarget && !control.thrust && control.turn === 0 && !control.brake) {
      const pilot = steerToward(state, state.navTarget.x, state.navTarget.y, 40);
      effective = { ...control, thrust: pilot.thrust, turn: pilot.turn, brake: pilot.brake };
      if (distance(state.ship.x, state.ship.y, state.navTarget.x, state.navTarget.y) < 30) {
        state.navTarget = null;
      }
    }

    const dockedBefore = state.docked;
    fly(state, effective, dt, false);
    state.docked = false;

    // Days pass; the mission ends after day 12.
    state.dayTime += dt;
    if (state.dayTime >= DAY_SECONDS) {
      state.dayTime -= DAY_SECONDS;
      state.day += 1;
      state.flare = FLARE_DAYS.includes(state.day);
      events |= EVENT_DAY;
      if (state.day > MISSION_DAYS) {
        state.over = true;
        state.overReason = 'complete';
        events |= EVENT_OVER;
        return events;
      }
      if (state.flare) {
        log(state, `Day ${state.day} — solar flare, the sun burns twice as hot`);
        say(state, 'Solar flare! Keep clear of the sun', 4);
      } else {
        say(state, `Day ${state.day} of ${MISSION_DAYS}`, 3);
      }
    }

    // Pickups drift in on a timer, and drift out again.
    state.pickupTimer -= dt;
    if (state.pickupTimer <= 0) {
      state.pickupTimer = PICKUP.interval;
      if (state.pickups.length < PICKUP.max) {
        const random = createRandom((seed * 31 + Math.floor(state.time)) | 0);
        const angle = random() * Math.PI * 2;
        const radius = BELT.inner + random() * (BELT.outer - BELT.inner);
        state.pickups.push({
          x: SUN.x + radius * Math.cos(angle),
          y: SUN.y + radius * Math.sin(angle),
          vx: (random() - 0.5) * 8, vy: (random() - 0.5) * 8,
          kind: random() < 0.5 ? 'fuel' : 'ore',
          age: 0,
        });
      }
    }
    for (let index = state.pickups.length - 1; index >= 0; index -= 1) {
      const pickup = state.pickups[index];
      pickup.age += dt;
      pickup.x += pickup.vx * dt;
      pickup.y += pickup.vy * dt;
      if (pickup.age > PICKUP_LIFE) {
        state.pickups.splice(index, 1);
        continue;
      }
      if (distance(state.ship.x, state.ship.y, pickup.x, pickup.y) < PICKUP.radius + SHIP.radius) {
        if (pickup.kind === 'fuel') {
          state.ship.fuel = Math.min(FUEL_MAX, state.ship.fuel + PICKUP.fuelValue);
          say(state, `Fuel cache +${PICKUP.fuelValue}`);
        } else {
          state.cargo.ore += PICKUP.oreValue;
          say(state, `Ore cache +${PICKUP.oreValue}`);
        }
        state.pickups.splice(index, 1);
        events |= EVENT_PICKUP;
      }
    }

    const ship = state.ship;

    // The sun cooks the hull inside its danger radius, twice as fast on flare days.
    const sunDist = distance(ship.x, ship.y, SUN.x, SUN.y);
    if (sunDist < SUN.dangerRadius) {
      ship.hull -= SHIP.sunBurn * (state.flare ? 2 : 1) * dt;
      if (state.time > state.messageUntil) say(state, 'Too close to the sun!', 2);
      if (ship.hull <= 0) {
        ship.hull = 0;
        state.over = true;
        state.overReason = 'burned';
        events |= EVENT_OVER;
        return events;
      }
    }

    // Asteroids and planets are solid: bounce off, lose hull. A docked ship sits in
    // the station's hangar, so it takes no hits while it is docked — and the station
    // keeps a safe envelope around itself, so a ship on final approach is not swept
    // by a planet crossing the station's orbit either.
    const canHit = state.time - state.lastHit > HIT_COOLDOWN;
    const nearStation = distance(ship.x, ship.y, state.station.x, state.station.y) < STATION.dockRange + 24;
    if (!dockedBefore && !nearStation) {
    for (const rock of state.rocks) {
      const d = distance(ship.x, ship.y, rock.x, rock.y);
      if (d < rock.radius + SHIP.radius && d > 0.01) {
        const nx = (ship.x - rock.x) / d;
        const ny = (ship.y - rock.y) / d;
        ship.x = rock.x + nx * (rock.radius + SHIP.radius + 0.5);
        ship.y = rock.y + ny * (rock.radius + SHIP.radius + 0.5);
        const into = ship.vx * nx + ship.vy * ny;
        if (into < 0) {
          ship.vx -= 1.6 * into * nx;
          ship.vy -= 1.6 * into * ny;
        }
        if (canHit) {
          ship.hull -= ROCK_DAMAGE;
          state.lastHit = state.time;
          say(state, 'Asteroid strike!');
          events |= EVENT_HIT;
          if (ship.hull <= 0) {
            ship.hull = 0;
            state.over = true;
            state.overReason = 'wrecked';
            events |= EVENT_OVER;
            return events;
          }
        }
      }
    }
    for (const planet of state.planets) {
      const d = distance(ship.x, ship.y, planet.x, planet.y);
      if (d < planet.radius + SHIP.radius && d > 0.01) {
        const nx = (ship.x - planet.x) / d;
        const ny = (ship.y - planet.y) / d;
        ship.x = planet.x + nx * (planet.radius + SHIP.radius + 0.5);
        ship.y = planet.y + ny * (planet.radius + SHIP.radius + 0.5);
        const into = (ship.vx - planet.vx) * nx + (ship.vy - planet.vy) * ny;
        if (into < 0) {
          ship.vx -= 1.5 * into * nx;
          ship.vy -= 1.5 * into * ny;
        }
        if (canHit) {
          ship.hull -= BRUSH_DAMAGE;
          state.lastHit = state.time;
          say(state, `Brushed ${planet.name}`);
          events |= EVENT_HIT;
          if (ship.hull <= 0) {
            ship.hull = 0;
            state.over = true;
            state.overReason = 'wrecked';
            events |= EVENT_OVER;
            return events;
          }
        }
      }
    }
    }

    // Docking: slow and close to the station refuels the ship and sells its ore.
    // Thrust or a turn leaves the hangar; a short cooldown keeps the ship from
    // docking again on the step it left.
    const station = state.station;
    const stationDist = distance(ship.x, ship.y, station.x, station.y);
    const stationSpeed = Math.hypot(ship.vx - station.vx, ship.vy - station.vy);
    if (dockedBefore && (effective.thrust || effective.turn !== 0)) {
      state.dockCooldown = state.time + 1.5;
      say(state, 'Undocked', 2);
    } else if (state.time > (state.dockCooldown || 0) && stationDist < STATION.dockRange && stationSpeed < STATION.dockSpeed) {
      state.docked = true;
      ship.x = station.x;
      ship.y = station.y;
      ship.vx = station.vx;
      ship.vy = station.vy;
      if (ship.fuel < FUEL_MAX) ship.fuel = Math.min(FUEL_MAX, ship.fuel + STATION.refuelRate * dt);
      if (!dockedBefore) {
        if (state.cargo.ore > 0) {
          const paid = state.cargo.ore * STATION.orePrice;
          state.cargo.credits += paid;
          log(state, `Docked — sold ${state.cargo.ore} ore for ${paid} credits`);
          state.cargo.ore = 0;
        } else {
          log(state, 'Docked at Kestrel Station — refuelling');
        }
        say(state, 'Docked — refuelling, ore sold', 3);
        events |= EVENT_DOCK;
      }
    }

    // Scanning: hold Space, slow and close to an unsurveyed body, and the survey lands.
    let candidate = null;
    for (let index = 0; index < state.planets.length; index += 1) {
      const planet = state.planets[index];
      if (planet.surveyed) continue;
      const d = distance(ship.x, ship.y, planet.x, planet.y);
      if (d < planet.radius + SCAN.range && (candidate === null || d < candidate.distance)) {
        candidate = { kind: 'planet', index, body: planet, distance: d, needed: SCAN.planetSeconds };
      }
    }
    for (let index = 0; index < state.anomalies.length; index += 1) {
      const anomaly = state.anomalies[index];
      if (anomaly.resolved) continue;
      const d = distance(ship.x, ship.y, anomaly.x, anomaly.y);
      if (d < 40 + SCAN.range && (candidate === null || d < candidate.distance)) {
        candidate = { kind: 'anomaly', index, body: anomaly, distance: d, needed: SCAN.anomalySeconds };
      }
    }
    state.scan = { kind: null, index: -1, needed: 0 };
    if (candidate !== null && !state.docked) {
      const relSpeed = Math.hypot(ship.vx - candidate.body.vx, ship.vy - candidate.body.vy);
      const locked = relSpeed < SCAN.maxSpeed;
      state.scan = { kind: candidate.kind, index: candidate.index, needed: candidate.needed };
      if (effective.scan && locked) {
        candidate.body.progress += dt;
        if (candidate.body.progress >= candidate.needed) {
          if (candidate.kind === 'planet') {
            const planet = candidate.body;
            planet.surveyed = true;
            state.cargo.ore += planet.ore;
            state.cargo.data += planet.data;
            state.surveyedCount += 1;
            log(state, `${planet.name} surveyed — ${planet.blurb}`);
            say(state, `${planet.name} surveyed! +${planet.ore} ore, +${planet.data} data`, 4);
            events |= EVENT_SURVEY;
          } else {
            const anomaly = candidate.body;
            anomaly.resolved = true;
            state.cargo.data += anomaly.data;
            state.surveyedCount += 1;
            log(state, `${anomaly.name} resolved — ${anomaly.data} data recovered`);
            say(state, `${anomaly.name} resolved! +${anomaly.data} data`, 4);
            events |= EVENT_ANOMALY;
          }
        }
      } else if (candidate.body.progress > 0) {
        candidate.body.progress = Math.max(0, candidate.body.progress - dt);
      }
    }

    state.score = scoreOf(state.cargo);
    return events;
  }

  /** Move the ship one step under `control`; `free` skips fuel and damage (attract mode). */
  function fly(state, control, dt, free) {
    const ship = state.ship;
    ship.thrusting = Boolean(control.thrust) && (free || ship.fuel > 0);
    ship.braking = Boolean(control.brake);
    ship.angle += control.turn * TURN_RATE * dt;
    if (control.brake) {
      const damp = Math.max(0, 1 - 2.5 * dt);
      ship.vx *= damp;
      ship.vy *= damp;
    }
    if (control.thrust && (free || ship.fuel > 0)) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
      if (!free) ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * dt);
    }
    const drag = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
  }

  world.state = freshState();
  placeBodies(world.state, 0);
  return world;
}
