// Every tuning number, colour and body in the Kestrel system in one place. The system is a
// fixed 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Planets orbit the sun; the station orbits with them. All motion is a
// function of elapsed time and the seed, so the same seed always replays the same system.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The sun sits at the centre of the system; flying too close cooks the hull. */
export const SUN = { x: 640, y: 360, radius: 46, dangerRadius: 130 };

/** One expedition day lasts this long in real seconds; the mission runs 12 days. */
export const DAY_SECONDS = 25;
export const MISSION_DAYS = 12;

export const SHIP = {
  radius: 11,
  /** Acceleration while thrusting, px/s^2. */
  thrust: 300,
  /** Top speed the thrusters will push to, px/s. */
  maxSpeed: 430,
  /** How much velocity bleeds off per second with no thrust (space is not quite empty). */
  drag: 0.1,
  /** Fuel burnt per second at full thrust. */
  fuelBurn: 5.5,
  /** Hull lost per second inside the sun's danger radius (doubled during a flare). */
  sunBurn: 7,
};

export const SCAN = {
  /** Extra range beyond a body's radius inside which a scan can run. */
  range: 78,
  /** Relative speed, px/s, above which the scanner cannot lock on. */
  maxSpeed: 70,
  /** Seconds of locked scanning to survey a planet. */
  planetSeconds: 4,
  /** Seconds of locked scanning to resolve an anomaly. */
  anomalySeconds: 3,
};

export const STATION = {
  orbitRadius: 168,
  orbitSpeed: 0.02,
  /** Docking needs to be this close and this slow. */
  dockRange: 46,
  dockSpeed: 90,
  refuelRate: 30,
  /** Credits paid per unit of ore sold at the station. */
  orePrice: 6,
};

/** Fuel and ore drifting in the belt, and how often more shows up. */
export const PICKUP = { radius: 9, fuelValue: 14, oreValue: 8, interval: 9, max: 6 };

export const HULL_MAX = 100;
export const FUEL_MAX = 100;

/**
 * The survey targets. orbitRadius / orbitSpeed are around the sun; angle is the starting
 * position. ore/data are what a full survey brings home; blurb is the log line on discovery.
 */
export const PLANETS = [
  { name: 'Vireo',    color: '#c96f3f', dark: '#8a4526', radius: 30, orbitRadius: 150, orbitSpeed: 0.055, angle: 2.4,  ore: 22, data: 18, blurb: 'Basalt plains, rich veins of ferric ore' },
  { name: 'Theros',   color: '#9fd8ef', dark: '#5d9db8', radius: 36, orbitRadius: 205, orbitSpeed: -0.042, angle: 5.1, ore: 12, data: 26, blurb: 'Cryo vents under the ice — water, and fuel' },
  { name: 'Ashen',    color: '#e0a13c', dark: '#9c6a1d', radius: 32, orbitRadius: 262, orbitSpeed: 0.036, angle: 0.7,  ore: 30, data: 22, blurb: 'Volcanic glass fields, rare-earth traces' },
  { name: 'Pelagia',  color: '#4f9fd8', dark: '#2a6394', radius: 42, orbitRadius: 330, orbitSpeed: -0.028, angle: 3.6, ore: 10, data: 34, blurb: 'Open ocean — biosignatures in the shallows' },
  { name: 'Meridian', color: '#d8b25a', dark: '#a8842f', radius: 52, orbitRadius: 415, orbitSpeed: 0.02,  angle: 1.9,  ore: 16, data: 30, blurb: 'Ringed giant — storms hide old wreckage' },
  { name: 'Nix',      color: '#b8a8d8', dark: '#7d6ba3', radius: 26, orbitRadius: 480, orbitSpeed: -0.016, angle: 4.4, ore: 18, data: 40, blurb: 'Frozen dark — a beacon, still broadcasting' },
];

/** Wandering signals worth chasing: resolving one pays pure data. */
export const ANOMALIES = [
  { name: 'Signal K-1', orbitRadius: 235, orbitSpeed: 0.05,  angle: 3.9, data: 22 },
  { name: 'Signal K-2', orbitRadius: 375, orbitSpeed: -0.033, angle: 0.4, data: 26 },
  { name: 'Signal K-3', orbitRadius: 455, orbitSpeed: 0.024, angle: 2.8, data: 30 },
];

/** The asteroid belt: rocks on slow orbits between the inner and outer planets. */
export const BELT = { inner: 285, outer: 355, count: 26, minRadius: 7, maxRadius: 16, speed: 0.02 };

/** Solar flares: on these days the sun burns twice as hot for the whole day. */
export const FLARE_DAYS = [4, 8];

/** Points the expedition is graded on: credits banked plus data brought home. */
export function scoreOf(cargo) {
  return cargo.credits + cargo.data;
}

export const PALETTE = {
  backdrop: '#05070f',
  panel: '#101827',
  panelEdge: '#26344d',
  text: '#e8eef7',
  muted: '#93a3bb',
  dim: '#5f7089',
  fuel: '#ffb454',
  hull: '#57d977',
  hullLow: '#ff5d5d',
  ore: '#e0a13c',
  data: '#7cc7ff',
  credits: '#ffd94d',
  ship: '#eef3ff',
  flame: '#ffb454',
  station: '#8fd0ff',
  sun: '#ffd166',
  sunCore: '#fff3c4',
  logNew: '#9fe8b0',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'starfall-survey.best';
