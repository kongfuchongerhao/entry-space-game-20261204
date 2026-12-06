// Keyboard and mouse, read as one control each frame. Keys fly the ship; a mouse
// click sets a navigation target the ship steers itself toward; Space holds a scan;
// keys 1-4 fit a station upgrade while docked; M mutes the synth.
// The control a frame sees: { thrust, turn, brake, scan, buy, target, clearTarget }.
import { FIELD } from './config.js';
import { VIEW_HALF, screenToWorld } from './view.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

/** Keys that fly the ship. */
const KEY_THRUST = ['ArrowUp', 'KeyW'];
const KEY_LEFT = ['ArrowLeft', 'KeyA'];
const KEY_RIGHT = ['ArrowRight', 'KeyD'];
const KEY_BRAKE = ['ArrowDown', 'KeyS'];
const KEY_SCAN = ['Space'];
const KEY_CONFIRM = ['Enter', 'Space'];
const KEY_PAUSE = ['KeyP', 'Escape'];
const KEY_MUTE = ['KeyM'];
/** Shop keys: Digit1-4 and the numpad twins, as upgrade indices 0-3. */
const KEY_BUY = {
  Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3,
  Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3,
};

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  /** Navigation target in logical field coordinates, or null. Set by a mouse click. */
  let target = null;
  let clearTarget = false;
  /** One-shot shop purchase (upgrade index), or -1. Set by keys 1-4. */
  let buy = -1;

  function codeOf(event) {
    return event.code;
  }

  window.addEventListener('keydown', (event) => {
    if (KEY_CONFIRM.includes(codeOf(event)) || KEY_PAUSE.includes(codeOf(event)) || KEY_MUTE.includes(codeOf(event))) {
      // Confirm, pause and mute are actions, taken once; the rest are held keys.
      if (!event.repeat) {
        if (KEY_CONFIRM.includes(codeOf(event))) actions |= ACTION_CONFIRM;
        if (KEY_PAUSE.includes(codeOf(event))) actions |= ACTION_PAUSE;
        if (KEY_MUTE.includes(codeOf(event))) actions |= ACTION_MUTE;
      }
    }
    if (!event.repeat && codeOf(event) in KEY_BUY) buy = KEY_BUY[codeOf(event)];
    keys.add(codeOf(event));
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(codeOf(event))) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(codeOf(event));
  });
  window.addEventListener('blur', () => {
    keys.clear();
  });

  // Click: set a navigation target where the pointer lands, in world coordinates.
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(rect.width, rect.height, event.clientX - rect.left, event.clientY - rect.top);
    if (world.x >= -VIEW_HALF && world.x <= FIELD.width + VIEW_HALF && world.y >= -VIEW_HALF && world.y <= FIELD.height + VIEW_HALF) {
      target = { x: world.x, y: world.y };
      clearTarget = false;
    }
    actions |= ACTION_CONFIRM;
  });

  const held = (list) => list.some((code) => keys.has(code));

  return {
    /** The control for this frame; reading it clears one-shot flags. */
    control() {
      const control = {
        thrust: held(KEY_THRUST),
        turn: (held(KEY_LEFT) ? -1 : 0) + (held(KEY_RIGHT) ? 1 : 0),
        brake: held(KEY_BRAKE),
        scan: held(KEY_SCAN),
        buy,
        target,
        clearTarget,
      };
      clearTarget = false;
      buy = -1;
      return control;
    },
    /** Drop the navigation target (a key press takes over from it). */
    dropTarget() {
      target = null;
    },
    /** True while any fly key is held. */
    hasManualInput() {
      return held(KEY_THRUST) || held(KEY_LEFT) || held(KEY_RIGHT) || held(KEY_BRAKE);
    },
    /** Confirm/pause actions since the last take, then cleared. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
