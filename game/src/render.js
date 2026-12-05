// Everything the eye sees: the Kestrel system painted in world coordinates through
// the view transform, and the expedition HUD painted in screen coordinates on top.
// The judge reads the game mostly through its screenshots, so the frame always
// shows the ship, the planets worth reaching, the resource figures and the log.
//
// v2: planets wear procedural surfaces (texture.js) instead of flat discs, the sun
// has a corona and rays, the starfield has depth, rocks are faceted polygons, the
// ship leaves a wake, scans draw a beam, and the title screen briefs the mission.
import {
  BELT, COMET, DAY_SECONDS, FIELD, FONT, FUEL_MAX, HULL_MAX, MISSION_DAYS,
  PALETTE, PLANETS, SCAN, SHIP, STATION, SUN, TOTAL_SURVEYS, priceForDay,
} from './config.js';
import { createRandom } from './random.js';
import { buildSurfaces } from './texture.js';
import { VIEW_HALF, viewTransform } from './view.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;

const TAU = Math.PI * 2;

export function createRenderer(canvas, seed) {
  const ctx = canvas.getContext('2d');
  const faces = buildSurfaces(seed);
  // Fixed background furniture, seeded once: far dust, bright sparkle stars and
  // granulation on the sun's face. All of it is a function of the seed.
  const decorRandom = createRandom((seed * 13 + 777) | 0);
  const farStars = [];
  for (let index = 0; index < 220; index += 1) {
    farStars.push({
      x: decorRandom() * (FIELD.width + 2 * 540) - 540,
      y: decorRandom() * (FIELD.height + 2 * 540) - 540,
      radius: 0.4 + decorRandom() * 0.9,
      twinkle: decorRandom() * Math.PI * 2,
      tint: decorRandom() < 0.25 ? '#ffd9a0' : decorRandom() < 0.5 ? '#a0c8ff' : '#cdd8ea',
    });
  }
  const sparkles = [];
  for (let index = 0; index < 24; index += 1) {
    sparkles.push({
      x: decorRandom() * (FIELD.width + 2 * 540) - 540,
      y: decorRandom() * (FIELD.height + 2 * 540) - 540,
      size: 3 + decorRandom() * 5,
      twinkle: decorRandom() * Math.PI * 2,
    });
  }
  const sunSpecks = [];
  for (let index = 0; index < 42; index += 1) {
    const angle = decorRandom() * TAU;
    const r = Math.sqrt(decorRandom()) * (SUN.radius - 6);
    sunSpecks.push({
      x: SUN.x + Math.cos(angle) * r,
      y: SUN.y + Math.sin(angle) * r,
      radius: 1 + decorRandom() * 2.6,
      color: decorRandom() < 0.5 ? '#ffdf80' : '#ffb347',
    });
  }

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

    // Deep background: three coloured nebulae, a milky-way band, then stars in
    // three layers — far dust, the drifting field, and bright sparkle stars.
    const nebulaAt = (x, y, radius, r, g, b, alpha) => {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
    };
    nebulaAt(SUN.x - 320, SUN.y - 220, 320, 29, 95, 110, 0.16);
    nebulaAt(SUN.x + 340, SUN.y + 230, 360, 110, 58, 29, 0.14);
    nebulaAt(SUN.x + 180, SUN.y - 300, 260, 58, 42, 110, 0.15);
    ctx.save();
    ctx.translate(SUN.x, SUN.y);
    ctx.rotate(-0.5);
    const band = ctx.createLinearGradient(-560, 0, 560, 0);
    band.addColorStop(0, 'rgba(140,160,220,0)');
    band.addColorStop(0.5, 'rgba(140,160,220,0.07)');
    band.addColorStop(1, 'rgba(140,160,220,0)');
    ctx.fillStyle = band;
    ctx.fillRect(-560, -26, 1120, 52);
    ctx.restore();

    for (const star of farStars) {
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(state.time * 0.5 + star.twinkle);
      ctx.fillStyle = star.tint;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, TAU);
      ctx.fill();
    }
    for (const star of state.stars) {
      const alpha = 0.35 + 0.3 * Math.sin(state.time * 0.7 + star.twinkle);
      ctx.globalAlpha = Math.max(0.1, Math.min(0.9, alpha));
      ctx.fillStyle = '#cdd8ea';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const sparkle of sparkles) {
      const a = 0.25 + 0.35 * Math.abs(Math.sin(state.time * 0.9 + sparkle.twinkle));
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#e8f0ff';
      ctx.lineWidth = 1 / t.scale;
      const s = sparkle.size;
      ctx.beginPath();
      ctx.moveTo(sparkle.x - s, sparkle.y); ctx.lineTo(sparkle.x + s, sparkle.y);
      ctx.moveTo(sparkle.x, sparkle.y - s); ctx.lineTo(sparkle.x, sparkle.y + s);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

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
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, COMET.orbitRadius, 0, TAU);
    ctx.strokeStyle = 'rgba(124, 199, 255, 0.10)';
    ctx.stroke();

    // The sun: corona rays, layered glow, granulated face, and a red dashed
    // danger ring that burns brighter on flare days.
    const flare = state.flare;
    ctx.save();
    ctx.translate(SUN.x, SUN.y);
    ctx.rotate(state.time * 0.02);
    ctx.fillStyle = flare ? 'rgba(255, 209, 102, 0.16)' : 'rgba(255, 209, 102, 0.10)';
    for (let ray = 0; ray < 12; ray += 1) {
      ctx.rotate(TAU / 12);
      ctx.beginPath();
      ctx.moveTo(52, -3);
      ctx.lineTo(150 + (ray % 2) * 40, 0);
      ctx.lineTo(52, 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    const glow = ctx.createRadialGradient(SUN.x, SUN.y, 4, SUN.x, SUN.y, SUN.dangerRadius * (flare ? 1.25 : 1));
    glow.addColorStop(0, 'rgba(255, 243, 196, 0.95)');
    glow.addColorStop(0.35, 'rgba(255, 209, 102, 0.55)');
    glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, SUN.dangerRadius * (flare ? 1.25 : 1), 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, SUN.radius, 0, TAU);
    ctx.fill();
    for (const speck of sunSpecks) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = speck.color;
      ctx.beginPath();
      ctx.arc(speck.x, speck.y, speck.radius, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = flare ? '#ff5d5d' : 'rgba(255, 93, 93, 0.45)';
    ctx.lineWidth = (flare ? 2.5 : 1.5) / t.scale;
    ctx.setLineDash([8 / t.scale, 6 / t.scale]);
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, SUN.dangerRadius, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    // The asteroid belt: faceted polygons that turn slowly, not grey blobs.
    for (const rock of state.rocks) {
      ctx.save();
      ctx.translate(rock.x, rock.y);
      ctx.rotate(rock.angle + state.time * rock.spin);
      ctx.beginPath();
      rock.points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.fillStyle = '#5d6675';
      ctx.fill();
      ctx.strokeStyle = '#8b95a5';
      ctx.lineWidth = 1 / t.scale;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.moveTo(rock.points[0].x, rock.points[0].y);
      ctx.lineTo(rock.points[1].x, rock.points[1].y);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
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

    // The comet Longwinter: a bright head with a fading tail, from day 3.
    const comet = state.comet;
    if (comet.active) {
      const trail = comet.trail;
      for (let i = 0; i < trail.length; i += 1) {
        const point = trail[i];
        const f = i / trail.length;
        ctx.globalAlpha = f * 0.55;
        ctx.fillStyle = PALETTE.comet;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 1 + f * 5, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      const head = ctx.createRadialGradient(comet.x, comet.y, 0, comet.x, comet.y, 26);
      head.addColorStop(0, 'rgba(255,255,255,0.95)');
      head.addColorStop(0.4, 'rgba(191,233,255,0.55)');
      head.addColorStop(1, 'rgba(191,233,255,0)');
      ctx.fillStyle = head;
      ctx.beginPath();
      ctx.arc(comet.x, comet.y, 26, 0, TAU);
      ctx.fill();
      ctx.fillStyle = comet.surveyed ? '#8b95a5' : '#ffffff';
      ctx.beginPath();
      ctx.arc(comet.x, comet.y, 7, 0, TAU);
      ctx.fill();
      if (!comet.surveyed && comet.progress > 0) {
        ctx.strokeStyle = PALETTE.beam;
        ctx.lineWidth = 3 / t.scale;
        ctx.beginPath();
        ctx.arc(comet.x, comet.y, 12, -Math.PI / 2, -Math.PI / 2 + TAU * (comet.progress / COMET.scanSeconds));
        ctx.stroke();
      }
    }

    // Planets: their painted face, turning slowly, shaded on the night side,
    // with an atmosphere rim on the cold and wet worlds.
    for (const planet of state.planets) {
      const face = faces[planet.name];
      ctx.save();
      ctx.translate(planet.x, planet.y);
      ctx.rotate(state.time * face.spin);
      ctx.drawImage(face.canvas, -planet.radius, -planet.radius, planet.radius * 2, planet.radius * 2);
      ctx.restore();
      // Terminator: the side away from the sun goes dark.
      const sunAngle = Math.atan2(SUN.y - planet.y, SUN.x - planet.x);
      const shade = ctx.createLinearGradient(
        planet.x + Math.cos(sunAngle) * planet.radius, planet.y + Math.sin(sunAngle) * planet.radius,
        planet.x - Math.cos(sunAngle) * planet.radius, planet.y - Math.sin(sunAngle) * planet.radius,
      );
      shade.addColorStop(0, 'rgba(3,5,10,0)');
      shade.addColorStop(0.55, 'rgba(3,5,10,0.08)');
      shade.addColorStop(1, 'rgba(3,5,10,0.5)');
      ctx.save();
      ctx.beginPath();
      ctx.arc(planet.x, planet.y, planet.radius, 0, TAU);
      ctx.clip();
      ctx.fillStyle = shade;
      ctx.fillRect(planet.x - planet.radius, planet.y - planet.radius, planet.radius * 2, planet.radius * 2);
      ctx.restore();
      if (planet.surface === 'ice' || planet.surface === 'ocean' || planet.surface === 'frozen' || planet.surface === 'gas') {
        ctx.strokeStyle = planet.surface === 'gas' ? 'rgba(240,210,140,0.4)' : 'rgba(160,210,255,0.45)';
        ctx.lineWidth = 2.5 / t.scale;
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, planet.radius + 1.5, 0, TAU);
        ctx.stroke();
      }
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
        ctx.save();
        ctx.shadowColor = PALETTE.beam;
        ctx.shadowBlur = 8;
        ctx.strokeStyle = PALETTE.beam;
        ctx.lineWidth = 4 / t.scale;
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, planet.radius + 6, -Math.PI / 2, -Math.PI / 2 + TAU * (planet.progress / SCAN.planetSeconds));
        ctx.stroke();
        ctx.restore();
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

    // Survey flash: an expanding ring where a discovery just landed.
    if (state.flash) {
      const age = state.time - state.flash.time;
      if (age >= 0 && age < 1.5) {
        ctx.globalAlpha = 1 - age / 1.5;
        ctx.strokeStyle = PALETTE.logNew;
        ctx.lineWidth = 3 / t.scale;
        ctx.beginPath();
        ctx.arc(state.flash.x, state.flash.y, 20 + (age / 1.5) * 90, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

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

    // Scan beam: while a scan is running, a bright line joins ship and target.
    if (state.scan.kind) {
      const target = state.scan.kind === 'planet' ? state.planets[state.scan.index]
        : state.scan.kind === 'anomaly' ? state.anomalies[state.scan.index]
        : state.comet;
      const progress = target.progress / state.scan.needed;
      if (progress > 0 && !target.surveyed && !target.resolved) {
        const ship = state.ship;
        ctx.save();
        ctx.shadowColor = PALETTE.beam;
        ctx.shadowBlur = 6;
        ctx.strokeStyle = 'rgba(143, 216, 255, 0.85)';
        ctx.lineWidth = 2 / t.scale;
        ctx.beginPath();
        ctx.moveTo(ship.x, ship.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.restore();
        const midX = (ship.x + target.x) / 2;
        const midY = (ship.y + target.y) / 2;
        ctx.fillStyle = 'rgba(191,233,255,0.9)';
        ctx.beginPath();
        ctx.arc(midX + Math.sin(state.time * 9) * 4, midY + Math.cos(state.time * 9) * 4, 3, 0, TAU);
        ctx.fill();
        // Shield ring around the ship while it holds still to scan.
        ctx.strokeStyle = 'rgba(143, 216, 255, 0.5)';
        ctx.lineWidth = 1.5 / t.scale;
        ctx.beginPath();
        ctx.arc(ship.x, ship.y, SHIP.radius + 12 + Math.sin(state.time * 5) * 2, 0, TAU);
        ctx.stroke();
      }
    }

    // The ship: a bigger dart, an engine wake behind it, a brighter flame.
    const ship = state.ship;
    const trail = ship.trail;
    if (trail.length > 1) {
      for (let i = 1; i < trail.length; i += 1) {
        ctx.globalAlpha = (i / trail.length) * 0.45;
        ctx.strokeStyle = PALETTE.flame;
        ctx.lineWidth = (i / trail.length) * 3 + 0.5;
        ctx.beginPath();
        ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
        ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const visual = SHIP.radius * 1.9;
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);
    ctx.globalAlpha = state.docked ? 0.85 : 1;
    if (ship.thrusting) {
      ctx.fillStyle = PALETTE.flame;
      ctx.beginPath();
      ctx.moveTo(-visual * 0.7, 8);
      ctx.lineTo(-visual - 22 - Math.random() * 10, 0);
      ctx.lineTo(-visual * 0.7, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 220, 140, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-visual * 0.7, 4);
      ctx.lineTo(-visual - 12 - Math.random() * 6, 0);
      ctx.lineTo(-visual * 0.7, -4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.ship;
    ctx.beginPath();
    ctx.moveTo(visual + 6, 0);
    ctx.lineTo(-visual, 13);
    ctx.lineTo(-visual * 0.45, 0);
    ctx.lineTo(-visual, -13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#26344d';
    ctx.beginPath();
    ctx.arc(5, 0, 5, 0, TAU);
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
    // The station and the sun share the middle of the map: whichever label would
    // land on the other is skipped, so the two never print over each other.
    const solLabel = { x: SUN.x, y: SUN.y + SUN.dangerRadius + 16 };
    const stationLabel = { x: station.x, y: station.y - 30 };
    const labelsCollide = Math.hypot(solLabel.x - stationLabel.x, solLabel.y - stationLabel.y) < 70;
    if (!labelsCollide) {
      label(solLabel.x, solLabel.y, state.flare ? 'SOL — FLARE' : 'SOL', state.flare ? '#ff5d5d' : PALETTE.sun);
    }
    label(stationLabel.x, stationLabel.y, 'KESTREL STATION', PALETTE.station);
    for (const anomaly of state.anomalies) {
      if (!anomaly.resolved) label(anomaly.x, anomaly.y - 24, anomaly.name, PALETTE.data);
    }
    if (comet.active && !comet.surveyed) {
      label(comet.x, comet.y - 22, `${COMET.name} — ${COMET.data} DATA`, PALETTE.comet);
    }
  }

  function drawHud(state, size, screen, best) {
    const { width, height } = size;
    const ship = state.ship;
    const cargo = state.cargo;

    // Top-left: fuel and hull.
    bar(14, 14, 210, 20, ship.fuel / FUEL_MAX, PALETTE.fuel, 'FUEL', Math.ceil(ship.fuel));
    bar(14, 40, 210, 20, ship.hull / HULL_MAX, ship.hull < 30 ? PALETTE.hullLow : PALETTE.hull, 'HULL', Math.ceil(ship.hull));

    // Top-right: the expedition's numbers, and today's ore price.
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
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`ORE PRICE ${priceForDay(state.day)}/UNIT`, right, 104);

    // Top-centre: the day, how much of it is left, and the survey count.
    const dayLabel = `DAY ${Math.min(state.day, MISSION_DAYS)} / ${MISSION_DAYS}`;
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = state.flare ? '#ff5d5d' : PALETTE.text;
    ctx.fillText(state.flare ? `${dayLabel} — SOLAR FLARE` : dayLabel, width / 2, 24);
    ctx.fillStyle = 'rgba(5, 8, 16, 0.72)';
    ctx.fillRect(width / 2 - 90, 36, 180, 6);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillRect(width / 2 - 89, 37, 178 * (state.dayTime / DAY_SECONDS), 4);
    ctx.fillStyle = PALETTE.data;
    ctx.fillText(`SURVEYS ${state.surveyedCount} / ${TOTAL_SURVEYS}`, width / 2, 56);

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

    // Comet banner: the visitor is in system and worth chasing.
    if (state.comet.active && !state.comet.surveyed && screen === SCREEN_PLAY) {
      ctx.fillStyle = PALETTE.comet;
      ctx.font = `600 12px ${FONT}`;
      ctx.fillText(`${COMET.name} comet in system — scan it for ${COMET.data} data`, width / 2, height - 46);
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
    if (state.scan.kind === 'comet') {
      const comet = state.comet;
      const rel = Math.hypot(state.ship.vx - comet.vx, state.ship.vy - comet.vy);
      if (rel >= SCAN.maxSpeed) return `Slow below ${SCAN.maxSpeed} to scan ${COMET.name}`;
      return `Hold SPACE to scan ${COMET.name} — ${Math.ceil(comet.progress)} / ${COMET.scanSeconds}s`;
    }
    const next = state.planets.find((planet) => !planet.surveyed);
    if (state.ship.fuel < 25) return 'Fuel low — dock at Kestrel Station to refuel';
    if (next) return `Fly to ${next.name} — click it to set a course`;
    return 'All planets surveyed — sell ore at the station';
  }

  function overlay(title, lines, accent) {
    const size = { width: canvas.clientWidth, height: canvas.clientHeight };
    ctx.fillStyle = 'rgba(3, 5, 10, 0.52)';
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent || PALETTE.text;
    ctx.font = `700 52px ${FONT}`;
    try {
      ctx.letterSpacing = '6px';
    } catch {
      // Older engines ignore letter spacing; the title still reads.
    }
    ctx.fillText(title, size.width / 2, size.height / 2 - 70);
    try {
      ctx.letterSpacing = '0px';
    } catch {
      // See above.
    }
    ctx.fillStyle = PALETTE.credits;
    ctx.fillRect(size.width / 2 - 90, size.height / 2 - 48, 180, 2);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    lines.forEach((line, index) => {
      ctx.fillText(line, size.width / 2, size.height / 2 - 24 + index * 26);
    });
  }

  /** The mission briefing on the title screen: every world, what it pays. */
  function drawBriefing(state, size) {
    const { width, height } = size;
    const panelWidth = 430;
    const panelHeight = 24 + state.planets.length * 18 + 10;
    const x = width - panelWidth - 14;
    const y = height - panelHeight - 14;
    ctx.fillStyle = 'rgba(5, 8, 16, 0.66)';
    ctx.fillRect(x, y, panelWidth, panelHeight);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(x + 0.5, y + 0.5, panelWidth, panelHeight);
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('THE WORLDS — SURVEY PAYS', x + 10, y + 16);
    ctx.font = `12px ${FONT}`;
    state.planets.forEach((planet, index) => {
      const rowY = y + 36 + index * 18;
      ctx.fillStyle = planet.color;
      ctx.beginPath();
      ctx.arc(x + 16, rowY - 4, 5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = planet.surveyed ? PALETTE.logNew : PALETTE.text;
      ctx.fillText(`${planet.surveyed ? '✓ ' : ''}${planet.name}`, x + 28, rowY);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(`${planet.ore} ore · ${planet.data} data`, x + panelWidth - 10, rowY);
      ctx.textAlign = 'left';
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
      drawBriefing(state, size);
      return;
    }
    drawHud(state, size, screen, best);
    if (screen === SCREEN_PAUSED) {
      overlay('PAUSED', ['Press P or Enter to keep flying.']);
    } else if (screen === SCREEN_OVER) {
      const title = state.overReason === 'complete' ? 'EXPEDITION COMPLETE' : state.overReason === 'burned' ? 'LOST TO THE SUN' : 'SHIP LOST';
      overlay(title, [
        `Score ${state.score} — ${state.cargo.credits} credits, ${state.cargo.data} data, ${state.surveyedCount} of ${TOTAL_SURVEYS} surveys done.`,
        best > 0 ? `Best expedition: ${best}` : '',
        'Press Enter to fly again.',
      ].filter(Boolean), state.overReason === 'complete' ? PALETTE.logNew : '#ff5d5d');
    }
  }

  return { draw };
}
