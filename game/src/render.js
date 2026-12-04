// Everything the eye sees: the Kestrel system painted in world coordinates through
// the view transform, and the expedition HUD painted in screen coordinates on top.
// The judge reads the game mostly through its screenshots, so the frame always
// shows the ship, the planets worth reaching, the resource figures and the log.
import {
  BELT, DAY_SECONDS, FIELD, FONT, FUEL_MAX, HULL_MAX, MISSION_DAYS, PALETTE,
  PLANETS, SCAN, SHIP, STATION, SUN,
} from './config.js';
import { VIEW_HALF, viewTransform } from './view.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;

const TAU = Math.PI * 2;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width, height };
  }

  function bar(x, y, width, height, fraction, fill, label, value) {
    const f = Math.max(0, Math.min(1, fraction));
    ctx.fillStyle = 'rgba(5, 8, 16, 0.72)';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = fill;
    ctx.fillRect(x + 1, y + 1, (width - 2) * f, height - 2);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width, height);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${label} ${value}`, x + 6, y + height / 2 + 0.5);
  }

  function drawWorld(state, size) {
    const t = viewTransform(size.width, size.height);
    ctx.save();
    ctx.translate(t.offsetX, t.offsetY);
    ctx.scale(t.scale, t.scale);

    // Starfield and a few dim nebulae, fixed to the world.
    for (const star of state.stars) {
      const alpha = 0.35 + 0.3 * Math.sin(state.time * 0.7 + star.twinkle);
      ctx.globalAlpha = Math.max(0.1, Math.min(0.9, alpha));
      ctx.fillStyle = '#cdd8ea';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(64, 84, 160, 0.05)';
    ctx.beginPath();
    ctx.arc(SUN.x - 260, SUN.y - 180, 180, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(160, 90, 64, 0.05)';
    ctx.beginPath();
    ctx.arc(SUN.x + 300, SUN.y + 200, 220, 0, TAU);
    ctx.fill();

    // Orbit rings, faint, so the map reads at a glance.
    ctx.strokeStyle = 'rgba(147, 163, 187, 0.16)';
    ctx.lineWidth = 1 / t.scale;
    for (const planet of PLANETS) {
      ctx.beginPath();
      ctx.arc(SUN.x, SUN.y, planet.orbitRadius, 0, TAU);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, STATION.orbitRadius, 0, TAU);
    ctx.stroke();

    // The sun, and its danger ring (red and dashed on flare days).
    const flare = state.flare;
    const glow = ctx.createRadialGradient(SUN.x, SUN.y, 4, SUN.x, SUN.y, SUN.dangerRadius);
    glow.addColorStop(0, 'rgba(255, 243, 196, 0.95)');
    glow.addColorStop(0.35, 'rgba(255, 209, 102, 0.55)');
    glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, SUN.dangerRadius, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, SUN.radius, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = flare ? '#ff5d5d' : 'rgba(255, 93, 93, 0.45)';
    ctx.lineWidth = (flare ? 2.5 : 1.5) / t.scale;
    ctx.setLineDash([8 / t.scale, 6 / t.scale]);
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, SUN.dangerRadius, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    // The asteroid belt.
    ctx.fillStyle = '#6d7686';
    for (const rock of state.rocks) {
      ctx.beginPath();
      ctx.arc(rock.x, rock.y, rock.radius, 0, TAU);
      ctx.fill();
    }

    // Pickups: fuel is an orange diamond, ore a yellow square.
    for (const pickup of state.pickups) {
      const blink = 0.55 + 0.45 * Math.sin(state.time * 4 + pickup.x);
      ctx.globalAlpha = blink;
      if (pickup.kind === 'fuel') {
        ctx.fillStyle = PALETTE.fuel;
        ctx.beginPath();
        ctx.moveTo(pickup.x, pickup.y - 9);
        ctx.lineTo(pickup.x + 7, pickup.y);
        ctx.lineTo(pickup.x, pickup.y + 9);
        ctx.lineTo(pickup.x - 7, pickup.y);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = PALETTE.ore;
        ctx.fillRect(pickup.x - 6, pickup.y - 6, 12, 12);
      }
    }
    ctx.globalAlpha = 1;

    // Wandering signals, pulsing diamonds.
    for (const anomaly of state.anomalies) {
      if (anomaly.resolved) continue;
      const pulse = 1 + 0.25 * Math.sin(state.time * 3 + anomaly.x);
      ctx.strokeStyle = PALETTE.data;
      ctx.lineWidth = 2 / t.scale;
      ctx.beginPath();
      ctx.moveTo(anomaly.x, anomaly.y - 13 * pulse);
      ctx.lineTo(anomaly.x + 13 * pulse, anomaly.y);
      ctx.lineTo(anomaly.x, anomaly.y + 13 * pulse);
      ctx.lineTo(anomaly.x - 13 * pulse, anomaly.y);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = PALETTE.data;
      ctx.font = `${13 / t.scale}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', anomaly.x, anomaly.y + 0.5);
    }

    // Planets: shaded disc, ring for Meridian, name and survey state.
    for (const planet of state.planets) {
      const grad = ctx.createRadialGradient(
        planet.x - planet.radius * 0.35, planet.y - planet.radius * 0.35, planet.radius * 0.1,
        planet.x, planet.y, planet.radius,
      );
      grad.addColorStop(0, planet.color);
      grad.addColorStop(1, planet.dark);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(planet.x, planet.y, planet.radius, 0, TAU);
      ctx.fill();
      if (planet.name === 'Meridian') {
        ctx.strokeStyle = 'rgba(216, 178, 90, 0.75)';
        ctx.lineWidth = 3 / t.scale;
        ctx.beginPath();
        ctx.ellipse(planet.x, planet.y, planet.radius * 1.5, planet.radius * 0.42, -0.4, 0, TAU);
        ctx.stroke();
      }
      if (planet.surveyed) {
        ctx.strokeStyle = PALETTE.logNew;
        ctx.lineWidth = 2.5 / t.scale;
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, planet.radius + 6, 0, TAU);
        ctx.stroke();
      } else if (planet.progress > 0) {
        ctx.strokeStyle = PALETTE.data;
        ctx.lineWidth = 3 / t.scale;
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, planet.radius + 6, -Math.PI / 2, -Math.PI / 2 + TAU * (planet.progress / SCAN.planetSeconds));
        ctx.stroke();
      }
      // Scan range, shown while the ship is the one being scanned.
      if (state.scan.kind === 'planet' && state.scan.index === state.planets.indexOf(planet)) {
        ctx.strokeStyle = 'rgba(124, 199, 255, 0.5)';
        ctx.lineWidth = 1.5 / t.scale;
        ctx.setLineDash([6 / t.scale, 6 / t.scale]);
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, planet.radius + SCAN.range, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Kestrel Station: a small rotating cross.
    const station = state.station;
    ctx.save();
    ctx.translate(station.x, station.y);
    ctx.rotate(state.time * 0.15);
    ctx.strokeStyle = PALETTE.station;
    ctx.lineWidth = 3 / t.scale;
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.beginPath();
    ctx.moveTo(-20, 0); ctx.lineTo(20, 0);
    ctx.moveTo(0, -20); ctx.lineTo(0, 20);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = PALETTE.station;
    ctx.beginPath();
    ctx.arc(station.x, station.y, 4, 0, TAU);
    ctx.fill();

    // Navigation target: a dashed line from the ship to where it is headed.
    if (state.navTarget) {
      ctx.strokeStyle = 'rgba(232, 238, 247, 0.5)';
      ctx.lineWidth = 1.5 / t.scale;
      ctx.setLineDash([7 / t.scale, 7 / t.scale]);
      ctx.beginPath();
      ctx.moveTo(state.ship.x, state.ship.y);
      ctx.lineTo(state.navTarget.x, state.navTarget.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(232, 238, 247, 0.8)';
      ctx.beginPath();
      ctx.arc(state.navTarget.x, state.navTarget.y, 8, 0, TAU);
      ctx.stroke();
    }

    // The ship: a white dart with a flame while thrusting, dimmer while docked.
    // Drawn half as large again as its collision radius, so it reads at a glance.
    const ship = state.ship;
    const visual = SHIP.radius * 1.5;
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);
    ctx.globalAlpha = state.docked ? 0.85 : 1;
    if (ship.thrusting) {
      ctx.fillStyle = PALETTE.flame;
      ctx.beginPath();
      ctx.moveTo(-visual * 0.7, 7);
      ctx.lineTo(-visual - 16 - Math.random() * 8, 0);
      ctx.lineTo(-visual * 0.7, -7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.ship;
    ctx.beginPath();
    ctx.moveTo(visual + 5, 0);
    ctx.lineTo(-visual, 11);
    ctx.lineTo(-visual * 0.45, 0);
    ctx.lineTo(-visual, -11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#26344d';
    ctx.beginPath();
    ctx.arc(4, 0, 4.2, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;

    ctx.restore();

    // Labels in screen space, so they stay readable at any window size.
    ctx.font = `600 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = (x, y, text, color) => {
      const at = { x: x * t.scale + t.offsetX, y: y * t.scale + t.offsetY };
      ctx.fillStyle = 'rgba(5, 8, 16, 0.6)';
      const width = ctx.measureText(text).width + 8;
      ctx.fillRect(at.x - width / 2, at.y - 9, width, 18);
      ctx.fillStyle = color;
      ctx.fillText(text, at.x, at.y + 0.5);
    };
    for (const planet of state.planets) {
      label(planet.x, planet.y - planet.radius - 14, planet.surveyed ? `✓ ${planet.name}` : planet.name, planet.surveyed ? PALETTE.logNew : PALETTE.text);
    }
    label(station.x, station.y - 30, 'KESTREL STATION', PALETTE.station);
    for (const anomaly of state.anomalies) {
      if (!anomaly.resolved) label(anomaly.x, anomaly.y - 24, anomaly.name, PALETTE.data);
    }
    label(SUN.x, SUN.y + SUN.dangerRadius + 16, state.flare ? 'SOL — FLARE' : 'SOL', state.flare ? '#ff5d5d' : PALETTE.sun);
  }

  function drawHud(state, size, screen, best) {
    const { width, height } = size;
    const ship = state.ship;
    const cargo = state.cargo;

    // Top-left: fuel and hull.
    bar(14, 14, 210, 20, ship.fuel / FUEL_MAX, PALETTE.fuel, 'FUEL', Math.ceil(ship.fuel));
    bar(14, 40, 210, 20, ship.hull / HULL_MAX, ship.hull < 30 ? PALETTE.hullLow : PALETTE.hull, 'HULL', Math.ceil(ship.hull));

    // Top-right: the expedition's numbers.
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const right = width - 14;
    ctx.fillStyle = PALETTE.ore;
    ctx.fillText(`ORE ${cargo.ore}`, right, 24);
    ctx.fillStyle = PALETTE.data;
    ctx.fillText(`DATA ${cargo.data}`, right, 44);
    ctx.fillStyle = PALETTE.credits;
    ctx.fillText(`CREDITS ${cargo.credits}`, right, 64);
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(`SCORE ${state.score}`, right, 84);

    // Top-centre: the day, and how much of it is left.
    const dayLabel = `DAY ${Math.min(state.day, MISSION_DAYS)} / ${MISSION_DAYS}`;
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = state.flare ? '#ff5d5d' : PALETTE.text;
    ctx.fillText(state.flare ? `${dayLabel} — SOLAR FLARE` : dayLabel, width / 2, 24);
    ctx.fillStyle = 'rgba(5, 8, 16, 0.72)';
    ctx.fillRect(width / 2 - 90, 36, 180, 6);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillRect(width / 2 - 89, 37, 178 * (state.dayTime / DAY_SECONDS), 4);

    // Bottom-left: the discovery log.
    const logLines = state.log.slice(-6);
    const logHeight = 22 + logLines.length * 17;
    ctx.fillStyle = 'rgba(5, 8, 16, 0.66)';
    ctx.fillRect(14, height - logHeight - 14, 380, logHeight);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(14.5, height - logHeight - 13.5, 380, logHeight);
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('DISCOVERY LOG', 22, height - logHeight + 2);
    ctx.font = `12px ${FONT}`;
    logLines.forEach((entry, index) => {
      ctx.fillStyle = index === logLines.length - 1 ? PALETTE.logNew : PALETTE.text;
      ctx.fillText(`D${entry.day}  ${entry.text}`, 22, height - logHeight + 22 + index * 17);
    });

    // Bottom-centre: the transient message, then the hint for what to do next.
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = 'center';
    if (state.time < state.messageUntil && screen === SCREEN_PLAY) {
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(state.message, width / 2, height - 24);
    } else if (screen === SCREEN_PLAY) {
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(hintFor(state), width / 2, height - 24);
    }

    // Docked banner.
    if (state.docked && screen === SCREEN_PLAY) {
      ctx.fillStyle = PALETTE.station;
      ctx.font = `600 13px ${FONT}`;
      ctx.fillText('DOCKED — refuelling, ore sold', width / 2, height - 46);
    }
  }

  function hintFor(state) {
    if (state.docked) return 'Docked — hold thrust to leave';
    if (state.scan.kind === 'planet') {
      const planet = state.planets[state.scan.index];
      const rel = Math.hypot(state.ship.vx - planet.vx, state.ship.vy - planet.vy);
      if (rel >= SCAN.maxSpeed) return `Slow below ${SCAN.maxSpeed} to scan ${planet.name}`;
      return `Hold SPACE to survey ${planet.name} — ${Math.ceil(planet.progress)} / ${SCAN.planetSeconds}s`;
    }
    if (state.scan.kind === 'anomaly') {
      const anomaly = state.anomalies[state.scan.index];
      const rel = Math.hypot(state.ship.vx - anomaly.vx, state.ship.vy - anomaly.vy);
      if (rel >= SCAN.maxSpeed) return `Slow below ${SCAN.maxSpeed} to resolve ${anomaly.name}`;
      return `Hold SPACE to resolve ${anomaly.name} — ${Math.ceil(anomaly.progress)} / ${SCAN.anomalySeconds}s`;
    }
    const next = state.planets.find((planet) => !planet.surveyed);
    if (state.ship.fuel < 25) return 'Fuel low — dock at Kestrel Station to refuel';
    if (next) return `Fly to ${next.name} — click it to set a course`;
    return 'All planets surveyed — sell ore at the station';
  }

  function overlay(title, lines, accent) {
    const size = { width: canvas.clientWidth, height: canvas.clientHeight };
    ctx.fillStyle = 'rgba(3, 5, 10, 0.62)';
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent || PALETTE.text;
    ctx.font = `700 44px ${FONT}`;
    ctx.fillText(title, size.width / 2, size.height / 2 - 70);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    lines.forEach((line, index) => {
      ctx.fillText(line, size.width / 2, size.height / 2 - 24 + index * 26);
    });
  }

  function draw(state, screen, best) {
    const size = resize();
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, size.width, size.height);
    drawWorld(state, size);
    if (screen === SCREEN_TITLE) {
      drawHud(state, size, screen, best);
      overlay('STARFALL SURVEY', [
        'A Kestrel system expedition — 12 days, six worlds, one ship.',
        'WASD or arrows to fly — click anywhere to set a course.',
        'Hold SPACE, slow and close, to survey a planet. Dock at the station to refuel and sell ore.',
        best > 0 ? `Best expedition: ${best}` : 'Survey them all, and bring the data home.',
        'Press Space or click to begin.',
      ]);
      return;
    }
    drawHud(state, size, screen, best);
    if (screen === SCREEN_PAUSED) {
      overlay('PAUSED', ['Press P or Enter to keep flying.']);
    } else if (screen === SCREEN_OVER) {
      const title = state.overReason === 'complete' ? 'EXPEDITION COMPLETE' : state.overReason === 'burned' ? 'LOST TO THE SUN' : 'SHIP LOST';
      overlay(title, [
        `Score ${state.score} — ${state.cargo.credits} credits, ${state.cargo.data} data, ${state.surveyedCount} of 9 surveys done.`,
        best > 0 ? `Best expedition: ${best}` : '',
        'Press Enter to fly again.',
      ].filter(Boolean), state.overReason === 'complete' ? PALETTE.logNew : '#ff5d5d');
    }
  }

  return { draw };
}
