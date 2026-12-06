// The Kestrel system itself: one ship, six planets, a station, a belt, three
// wandering signals and three derelict wrecks, all moving on fixed orbits, so
// the same seed replays the same system. The world advances in fixed steps;
// each step returns the events that happened, as a bitmask, and the renderer
// paints the state.
//
// The mission: survey planets, resolve anomalies and salvage derelicts (hold
// Space, slow and close), gather ore and data, sell ore at the station for
// credits, fit upgrades with those credits, and bring the best score home
// before day 12 ends. Fuel burns on thrust; the sun burns the hull.
import {
  ANOMALIES, BELT, COMET, DAY_SECONDS, DERELICTS, DERELICT_SCAN_SECONDS, FIELD,
  FLARE_DAYS, FUEL_MAX, HULL_MAX, MISSION_DAYS, PICKUP, PLANETS, SCAN, SHIP,
  STATION, SUN, THEROS_SYNTHESIS, TOTAL_SURVEYS, UPGRADES, priceForDay, scoreOf,
} from './config.js';
import { createRandom } from './random.js';
import { rockShape } from './texture.js';

export const EVENT_SURVEY = 1;
export const EVENT_ANOMALY = 2;
export const EVENT_DOCK = 4;
export const EVENT_PICKUP = 8;
export const EVENT_HIT = 16;
export const EVENT_DAY = 32;
export const EVENT_OVER = 64;
export const EVENT_BUY = 128;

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
      const radius = BELT.minRadius + random() * (BELT.maxRadius - BELT.minRadius);
      rocks.push({
        orbitRadius: BELT.inner + random() * (BELT.outer - BELT.inner),
        orbitSpeed: BELT.speed * (0.7 + random() * 0.6) * (random() < 0.5 ? 1 : -1),
        angle: random() * Math.PI * 2,
        radius,
        points: rockShape(random, radius),
        spin: (random() - 0.5) * 0.6,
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
        vx: 0, vy: 0, angle: -Math.PI / 2, fuel: FUEL_MAX, hull: HULL_MAX, trail: [],
      },
      planets: PLANETS.map((planet) => ({ ...planet, x: 0, y: 0, vx: 0, vy: 0, surveyed: false, progress: 0 })),
      anomalies: ANOMALIES.map((anomaly) => ({ ...anomaly, x: 0, y: 0, vx: 0, vy: 0, resolved: false, progress: 0 })),
      derelicts: DERELICTS.map((wreck) => ({ ...wreck, x: 0, y: 0, vx: 0, vy: 0, salvaged: false, progress: 0 })),
      comet: { ...COMET, x: 0, y: 0, vx: 0, vy: 0, surveyed: false, progress: 0, active: false, trail: [] },
      upgrades: { engine: false, plating: false, scanner: false, scoop: false },
      hullMax: HULL_MAX,
      banner: null,
      objective: null,
      particles: [],
      floaters: [],
      fxCounter: 0,
      autoTarget: null,
      shake: 0,
      flash: null,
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
    updateObjective(world.state);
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
    for (const wreck of state.derelicts) {
      const at = orbitPosition(wreck.orbitRadius, wreck.orbitSpeed, wreck.angle, time);
      wreck.x = at.x; wreck.y = at.y; wreck.vx = at.vx; wreck.vy = at.vy;
    }
    const stationAt = orbitPosition(STATION.orbitRadius, STATION.orbitSpeed, 0.6, time);
    state.station.x = stationAt.x; state.station.y = stationAt.y;
    state.station.vx = stationAt.vx; state.station.vy = stationAt.vy;
    const cometAt = orbitPosition(COMET.orbitRadius, COMET.orbitSpeed, COMET.angle, time);
    state.comet.x = cometAt.x; state.comet.y = cometAt.y;
    state.comet.vx = cometAt.vx; state.comet.vy = cometAt.vy;
    state.comet.active = state.day >= COMET.activeDay;
    state.comet.trail.push({ x: cometAt.x, y: cometAt.y });
    if (state.comet.trail.length > 26) state.comet.trail.shift();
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

  /** A big centre-screen event banner: discoveries, warnings, arrivals. */
  function banner(state, title, sub, seconds = 3.5) {
    state.banner = { title, sub, until: state.time + seconds };
  }

  /** Scan range with the Long Scanner fitted. */
  function scanRange(state) {
    return SCAN.range + (state.upgrades.scanner ? 45 : 0);
  }

  /** A burst of sparks where something just happened. Seeded by a counter, so
   * the same expedition always throws the same sparks (screenshots repeat). */
  function burst(state, x, y, color, count, speed) {
    state.fxCounter += 1;
    const random = createRandom((seed * 7919 + state.fxCounter * 104729) | 0);
    for (let index = 0; index < count; index += 1) {
      const angle = random() * Math.PI * 2;
      const velocity = speed * (0.3 + random() * 0.9);
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: 0,
        maxLife: 0.5 + random() * 0.8,
        size: 1.2 + random() * 2.2,
        color,
      });
    }
    if (state.particles.length > 420) {
      state.particles.splice(0, state.particles.length - 420);
    }
  }

  /** Reward text that rises from where it was earned and fades. */
  function floater(state, x, y, text, color) {
    state.floaters.push({ x, y, text, color, until: state.time + 2.2 });
    if (state.floaters.length > 8) state.floaters.shift();
  }

  /**
   * The tracked objective the HUD arrow points at: refuel when dry, sell a
   * full hold on a good-price day, otherwise the nearest unfinished survey
   * (the comet is weighted down — it is fast and far), and home when done.
   */
  function updateObjective(state) {
    const ship = state.ship;
    const station = state.station;
    if (ship.fuel < 25) {
      state.objective = { kind: 'station', label: 'Dock at Kestrel Station — refuel', x: station.x, y: station.y };
      return;
    }
    if (state.cargo.ore >= 60 && priceForDay(state.day) >= 8) {
      state.objective = { kind: 'station', label: `Sell ${state.cargo.ore} ore at ${priceForDay(state.day)}/unit`, x: station.x, y: station.y };
      return;
    }
    let best = null;
    const consider = (kind, body, verb, weight) => {
      const weighted = distance(ship.x, ship.y, body.x, body.y) * weight;
      if (best === null || weighted < best.weighted) {
        best = { kind, label: `${verb} ${body.name}`, x: body.x, y: body.y, weighted };
      }
    };
    for (const planet of state.planets) if (!planet.surveyed) consider('planet', planet, 'Survey', 1);
    for (const anomaly of state.anomalies) if (!anomaly.resolved) consider('anomaly', anomaly, 'Resolve', 1);
    for (const wreck of state.derelicts) if (!wreck.salvaged) consider('derelict', wreck, 'Salvage', 1);
    if (state.comet.active && !state.comet.surveyed) consider('comet', state.comet, 'Scan', 1.35);
    if (best) {
      state.objective = { kind: best.kind, label: best.label, x: best.x, y: best.y };
    } else if (!state.comet.surveyed) {
      state.objective = { kind: 'comet', label: `${COMET.name} arrives day ${COMET.activeDay}`, x: state.comet.x, y: state.comet.y };
    } else {
      state.objective = { kind: 'station', label: 'All surveys done — dock and sell', x: station.x, y: station.y };
    }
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
      if (state.day === COMET.activeDay) {
        log(state, `${COMET.name} has entered the system — scan it for ${COMET.data} data`);
        banner(state, `${COMET.name.toUpperCase()} IN SYSTEM`, `Scan the comet for ${COMET.data} data`, 4.5);
        say(state, `Day ${state.day} of ${MISSION_DAYS}`, 3);
      } else if (state.flare) {
        log(state, `Day ${state.day} — solar flare, the sun burns twice as hot`);
        banner(state, 'SOLAR FLARE', 'The sun burns twice as hot today', 4);
        say(state, 'Solar flare! Keep clear of the sun', 4);
      } else if (FLARE_DAYS.includes(state.day + 1)) {
        log(state, `Forecast: solar flare tomorrow (day ${state.day + 1})`);
        banner(state, 'FLARE FORECAST', 'Solar flare tomorrow — finish inner-system work today', 4);
        say(state, `Day ${state.day} of ${MISSION_DAYS}`, 3);
      } else {
        say(state, `Day ${state.day} of ${MISSION_DAYS}`, 3);
      }
    }

    // Theros surveyed means ice synthesis: fuel trickles back in, up to a cap.
    const theros = state.planets.find((planet) => planet.name === 'Theros');
    if (theros && theros.surveyed && !state.docked && state.ship.fuel < THEROS_SYNTHESIS.cap) {
      state.ship.fuel = Math.min(THEROS_SYNTHESIS.cap, state.ship.fuel + THEROS_SYNTHESIS.rate * dt);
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
        const scoop = state.upgrades.scoop ? 2 : 1;
        if (pickup.kind === 'fuel') {
          state.ship.fuel = Math.min(FUEL_MAX, state.ship.fuel + PICKUP.fuelValue * scoop);
          say(state, `Fuel cache +${PICKUP.fuelValue * scoop}`);
          floater(state, pickup.x, pickup.y - 14, `+${PICKUP.fuelValue * scoop} FUEL`, '#ffb454');
          burst(state, pickup.x, pickup.y, '#ffb454', 10, 60);
        } else {
          state.cargo.ore += PICKUP.oreValue * scoop;
          say(state, `Ore cache +${PICKUP.oreValue * scoop}`);
          floater(state, pickup.x, pickup.y - 14, `+${PICKUP.oreValue * scoop} ORE`, '#e0a13c');
          burst(state, pickup.x, pickup.y, '#e0a13c', 10, 60);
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
          ship.hull -= ROCK_DAMAGE * (state.upgrades.plating ? 0.5 : 1);
          state.lastHit = state.time;
          state.shake = Math.max(state.shake, 7);
          burst(state, ship.x, ship.y, '#ffb454', 16, 110);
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
          ship.hull -= BRUSH_DAMAGE * (state.upgrades.plating ? 0.5 : 1);
          state.lastHit = state.time;
          state.shake = Math.max(state.shake, 4);
          burst(state, ship.x, ship.y, '#e8eef7', 10, 80);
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
      if (ship.hull < state.hullMax) ship.hull = Math.min(state.hullMax, ship.hull + STATION.repairRate * dt);
      if (!dockedBefore) {
        if (state.cargo.ore > 0) {
          const price = priceForDay(state.day);
          const paid = state.cargo.ore * price;
          state.cargo.credits += paid;
          log(state, `Docked — sold ${state.cargo.ore} ore at ${price}/unit for ${paid} credits`);
          state.cargo.ore = 0;
        } else {
          log(state, 'Docked at Kestrel Station — refuelling');
        }
        say(state, 'Docked — refuelling, ore sold', 3);
        events |= EVENT_DOCK;
      }
    }

    // The station shop: keys 1-4 (or a click on the panel) while docked fit
    // an upgrade for credits. Spending leaves the score, so the fitting has
    // to earn its price back before the mission ends.
    if (state.docked && effective.buy >= 0 && effective.buy < UPGRADES.length) {
      const fitting = UPGRADES[effective.buy];
      if (state.upgrades[fitting.id]) {
        say(state, `${fitting.name} already fitted`, 2);
      } else if (state.cargo.credits < fitting.cost) {
        say(state, `${fitting.name} needs ${fitting.cost} credits`, 2);
      } else {
        state.cargo.credits -= fitting.cost;
        state.upgrades[fitting.id] = true;
        if (fitting.id === 'plating') {
          state.hullMax += 40;
          ship.hull += 40;
        }
        log(state, `Fitted ${fitting.name} for ${fitting.cost} credits`);
        banner(state, fitting.name.toUpperCase(), fitting.desc, 3);
        burst(state, station.x, station.y, '#ffd94d', 22, 90);
        events |= EVENT_BUY;
      }
    }

    // Scanning: hold Space, slow and close to an unsurveyed body, and the survey lands.
    const range = scanRange(state);
    let candidate = null;
    for (let index = 0; index < state.planets.length; index += 1) {
      const planet = state.planets[index];
      if (planet.surveyed) continue;
      const d = distance(ship.x, ship.y, planet.x, planet.y);
      if (d < planet.radius + range && (candidate === null || d < candidate.distance)) {
        candidate = { kind: 'planet', index, body: planet, distance: d, needed: SCAN.planetSeconds };
      }
    }
    for (let index = 0; index < state.anomalies.length; index += 1) {
      const anomaly = state.anomalies[index];
      if (anomaly.resolved) continue;
      const d = distance(ship.x, ship.y, anomaly.x, anomaly.y);
      if (d < 40 + range && (candidate === null || d < candidate.distance)) {
        candidate = { kind: 'anomaly', index, body: anomaly, distance: d, needed: SCAN.anomalySeconds };
      }
    }
    for (let index = 0; index < state.derelicts.length; index += 1) {
      const wreck = state.derelicts[index];
      if (wreck.salvaged) continue;
      const d = distance(ship.x, ship.y, wreck.x, wreck.y);
      if (d < 34 + range && (candidate === null || d < candidate.distance)) {
        candidate = { kind: 'derelict', index, body: wreck, distance: d, needed: DERELICT_SCAN_SECONDS };
      }
    }
    if (state.comet.active && !state.comet.surveyed) {
      const d = distance(ship.x, ship.y, state.comet.x, state.comet.y);
      if (d < 40 + range && (candidate === null || d < candidate.distance)) {
        candidate = { kind: 'comet', index: 0, body: state.comet, distance: d, needed: COMET.scanSeconds };
      }
    }
    state.scan = { kind: null, index: -1, needed: 0 };
    if (candidate !== null && !state.docked) {
      const relSpeed = Math.hypot(ship.vx - candidate.body.vx, ship.vy - candidate.body.vy);
      const locked = relSpeed < SCAN.maxSpeed + (state.upgrades.scanner ? 25 : 0);
      state.scan = { kind: candidate.kind, index: candidate.index, needed: candidate.needed };
      if (effective.scan && locked) {
        candidate.body.progress += dt * (state.upgrades.scanner ? 1.6 : 1);
        if (candidate.body.progress >= candidate.needed) {
          if (candidate.kind === 'planet') {
            const planet = candidate.body;
            planet.surveyed = true;
            const oreGain = planet.ore + (state.upgrades.scoop ? 8 : 0);
            state.cargo.ore += oreGain;
            state.cargo.data += planet.data;
            state.surveyedCount += 1;
            state.flash = { x: planet.x, y: planet.y, time: state.time };
            log(state, `${planet.name} surveyed — ${planet.blurb}`);
            banner(state, `${planet.name.toUpperCase()} SURVEYED`, `+${oreGain} ore · +${planet.data} data · ${state.surveyedCount}/${TOTAL_SURVEYS}`);
            floater(state, planet.x, planet.y - planet.radius - 26, `+${oreGain} ORE · +${planet.data} DATA`, '#9fe8b0');
            burst(state, planet.x, planet.y, '#9fe8b0', 26, 120);
            say(state, `${planet.name} surveyed! +${oreGain} ore, +${planet.data} data`, 4);
            if (planet.name === 'Theros') {
              log(state, 'Theros ice online — fuel synthesis trickling in');
            }
            events |= EVENT_SURVEY;
          } else if (candidate.kind === 'comet') {
            const comet = candidate.body;
            comet.surveyed = true;
            state.cargo.data += comet.data;
            state.surveyedCount += 1;
            state.flash = { x: comet.x, y: comet.y, time: state.time };
            log(state, `${comet.name} scanned — ${comet.data} data from the tail`);
            banner(state, `${comet.name.toUpperCase()} SCANNED`, `+${comet.data} data · ${state.surveyedCount}/${TOTAL_SURVEYS}`);
            floater(state, comet.x, comet.y - 30, `+${comet.data} DATA`, '#bfe9ff');
            burst(state, comet.x, comet.y, '#bfe9ff', 30, 130);
            say(state, `${comet.name} scanned! +${comet.data} data`, 4);
            events |= EVENT_SURVEY;
          } else if (candidate.kind === 'derelict') {
            const wreck = candidate.body;
            wreck.salvaged = true;
            state.cargo.ore += wreck.ore;
            state.cargo.data += wreck.data;
            state.surveyedCount += 1;
            state.flash = { x: wreck.x, y: wreck.y, time: state.time };
            log(state, `${wreck.name} salvaged — ${wreck.blurb}`);
            banner(state, 'DERELICT SALVAGED', `${wreck.name} · +${wreck.ore} ore · +${wreck.data} data · ${state.surveyedCount}/${TOTAL_SURVEYS}`);
            floater(state, wreck.x, wreck.y - 30, `+${wreck.ore} ORE · +${wreck.data} DATA`, '#d8c9a8');
            burst(state, wreck.x, wreck.y, '#d8c9a8', 24, 100);
            say(state, `${wreck.name} salvaged! +${wreck.ore} ore, +${wreck.data} data`, 4);
            events |= EVENT_SURVEY;
          } else {
            const anomaly = candidate.body;
            anomaly.resolved = true;
            state.cargo.data += anomaly.data;
            state.surveyedCount += 1;
            state.flash = { x: anomaly.x, y: anomaly.y, time: state.time };
            log(state, `${anomaly.name} resolved — ${anomaly.data} data recovered`);
            banner(state, `${anomaly.name.toUpperCase()} RESOLVED`, `+${anomaly.data} data · ${state.surveyedCount}/${TOTAL_SURVEYS}`);
            floater(state, anomaly.x, anomaly.y - 30, `+${anomaly.data} DATA`, '#7cc7ff');
            burst(state, anomaly.x, anomaly.y, '#7cc7ff', 24, 110);
            say(state, `${anomaly.name} resolved! +${anomaly.data} data`, 4);
            // A resolved signal shakes a hidden cache loose — worth grabbing.
            state.pickups.push({
              x: anomaly.x, y: anomaly.y,
              vx: (state.ship.x - anomaly.x) * 0.02, vy: (state.ship.y - anomaly.y) * 0.02,
              kind: candidate.index % 2 === 0 ? 'fuel' : 'ore',
              age: 0,
            });
            log(state, `${anomaly.name} shook a cache loose — grab it`);
            events |= EVENT_ANOMALY;
          }
        }
      } else if (candidate.body.progress > 0) {
        candidate.body.progress = Math.max(0, candidate.body.progress - dt);
      }
    }

    // Sparks drift and fade; reward text rises; the shake settles.
    for (let index = state.particles.length - 1; index >= 0; index -= 1) {
      const particle = state.particles[index];
      particle.life += dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.max(0, 1 - 1.8 * dt);
      particle.vy *= Math.max(0, 1 - 1.8 * dt);
      if (particle.life >= particle.maxLife) state.particles.splice(index, 1);
    }
    for (let index = state.floaters.length - 1; index >= 0; index -= 1) {
      if (state.time > state.floaters[index].until) state.floaters.splice(index, 1);
    }
    state.shake = Math.max(0, state.shake - 26 * dt);
    updateObjective(state);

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
      const engine = state.upgrades.engine ? 1.35 : 1;
      ship.vx += Math.cos(ship.angle) * SHIP.thrust * engine * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrust * engine * dt;
      if (!free) ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * (state.upgrades.engine ? 0.8 : 1) * dt);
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
    // Engine trail: a short fading wake while thrusting, so motion reads.
    if (ship.thrusting) {
      ship.trail.push({ x: ship.x, y: ship.y });
      if (ship.trail.length > 36) ship.trail.shift();
    } else if (ship.trail.length > 0) {
      ship.trail.shift();
      ship.trail.shift();
    }
  }

  world.state = freshState();
  placeBodies(world.state, 0);
  return world;
}
