// The view transform between world coordinates (the Kestrel system, sun at
// 640,360, Nix out to radius 480) and screen coordinates (the canvas, any size).
//
// v3: the camera flies with the ship. In play it centres on the ship — led a
// little by its velocity, pulled toward a scan target — zoomed in so planets
// and the ship fill the frame, easing out as speed builds so fast flight
// still reads ahead. Title and game-over pull back to the whole-system
// overview; during play the minimap (render.js) carries the overview. The
// HUD is drawn in screen coordinates on top, untransformed.
import { SUN } from './config.js';

/** Half the side of the square of world the overview always shows, in world units. */
export const VIEW_HALF = 540;

/** Screen ids that show the whole system (title and game over in render.js). */
const OVERVIEW_SCREENS = [0, 3];

/** The live camera: the world point at screen centre, and zoom over the overview. */
export const camera = { x: SUN.x, y: SUN.y, zoom: 1, ready: false };

/** Scale and offset mapping world (x, y) to screen (sx, sy) for a canvas of this size. */
export function viewTransform(width, height) {
  const scale = (Math.min(width, height) / (VIEW_HALF * 2)) * camera.zoom;
  return {
    scale,
    offsetX: width / 2 - camera.x * scale,
    offsetY: height / 2 - camera.y * scale,
  };
}

export function worldToScreen(width, height, x, y) {
  const t = viewTransform(width, height);
  return { x: x * t.scale + t.offsetX, y: y * t.scale + t.offsetY, scale: t.scale };
}

export function screenToWorld(width, height, sx, sy) {
  const t = viewTransform(width, height);
  return { x: (sx - t.offsetX) / t.scale, y: (sy - t.offsetY) / t.scale };
}

/** The body a scan is locked onto, whatever kind it is. */
function scanBody(state) {
  if (!state.scan || !state.scan.kind) return null;
  if (state.scan.kind === 'planet') return state.planets[state.scan.index];
  if (state.scan.kind === 'anomaly') return state.anomalies[state.scan.index];
  if (state.scan.kind === 'derelict') return state.derelicts[state.scan.index];
  return state.comet;
}

/**
 * Ease the camera toward where the current screen wants it. Called once per
 * drawn frame by the renderer. The first call — and any jump across the
 * system, as in a staged screenshot — snaps instead of gliding, so a staged
 * frame is already composed. `snap` forces that behaviour (screenshot mode
 * paints only twice, so an eased camera would still be travelling).
 */
export function updateCamera(state, screen, snap = false) {
  const ship = state.ship;
  let targetX = SUN.x;
  let targetY = SUN.y;
  let targetZoom = 1;
  if (!OVERVIEW_SCREENS.includes(screen)) {
    const speed = Math.hypot(ship.vx, ship.vy);
    // Lead the ship by its velocity, so the frame shows where it is going.
    targetX = ship.x + ship.vx * 0.32;
    targetY = ship.y + ship.vy * 0.32;
    targetZoom = 2.45 - Math.min(1, speed / 430) * 0.6;
    const body = scanBody(state);
    if (state.docked) {
      targetX = state.station.x;
      targetY = state.station.y;
      targetZoom = 2.7;
    } else if (body) {
      // Frame ship and target together while a scan runs.
      targetX = ship.x + (body.x - ship.x) * 0.38;
      targetY = ship.y + (body.y - ship.y) * 0.38;
      targetZoom = 2.55;
    }
  }
  const jump = Math.hypot(targetX - camera.x, targetY - camera.y);
  if (snap || !camera.ready || jump > 420) {
    camera.x = targetX;
    camera.y = targetY;
    camera.zoom = targetZoom;
    camera.ready = true;
    return;
  }
  camera.x += (targetX - camera.x) * 0.07;
  camera.y += (targetY - camera.y) * 0.07;
  camera.zoom += (targetZoom - camera.zoom) * 0.045;
}
