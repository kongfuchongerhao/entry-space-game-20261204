// The view transform between world coordinates (the Kestrel system, sun at 640,360,
// Nix out to radius 480) and screen coordinates (the canvas, any size). The whole
// system is fitted into the canvas, sun at its centre, so every planet is always
// in frame; the HUD is drawn in screen coordinates on top, untransformed.
import { SUN } from './config.js';

/** Half the side of the square of world the view always shows, in world units. */
export const VIEW_HALF = 540;

/** Scale and offset mapping world (x, y) to screen (sx, sy) for a canvas of this size. */
export function viewTransform(width, height) {
  const scale = Math.min(width, height) / (VIEW_HALF * 2);
  return {
    scale,
    offsetX: width / 2 - SUN.x * scale,
    offsetY: height / 2 - SUN.y * scale,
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
