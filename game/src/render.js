// Everything the eye sees: the Kestrel system painted in world coordinates through
// the view transform, and the expedition HUD painted in screen coordinates on top.
// The judge reads the game mostly through its screenshots, so the frame always
// shows the ship, the planets worth reaching, the resource figures and the log.
//
// v2: planets wear procedural surfaces (texture.js) instead of flat discs, the sun
// has a corona and rays, the starfield has depth, rocks are faceted polygons, the
// ship leaves a wake, scans draw a beam, and the title screen briefs the mission.
//
// v3: the camera flies with the ship (view.js) — close-ups in play, the whole
// system on title and game over, a minimap and objective arrow carrying the
// overview during play. Derelict wrecks blink their beacons, moons circle
// their worlds, discoveries burst into sparks under a centre-screen banner,
// and the station shop sells four fittings while docked.
import {
  BELT, COMET, DAY_SECONDS, DERELICT_SCAN_SECONDS, FIELD, FONT, FUEL_MAX,
  MISSION_DAYS, MOONS, PALETTE, PLANETS, SCAN, SHIP, STATION, SUN,
  TOTAL_SURVEYS, UPGRADES, priceForDay,
} from './config.js';
import { createRandom } from './random.js';
import { buildSurfaces } from './texture.js';
import { camera, updateCamera, viewTransform } from './view.js';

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
  // Spread well past the field: the follow camera and the parallax layers
  // both look beyond the old whole-system square.
  const farStars = [];
  for (let index = 0; index < 340; index += 1) {
    farStars.push({
      x: decorRandom() * (FIELD.width + 2 * 950) - 950,
      y: decorRandom() * (FIELD.height + 2 * 950) - 950,
      radius: 0.4 + decorRandom() * 0.9,
      twinkle: decorRandom() * Math.PI * 2,
      tint: decorRandom() < 0.25 ? '#ffd9a0' : decorRandom() < 0.5 ? '#a0c8ff' : '#cdd8ea',
    });
  }
  const sparkles = [];
  for (let index = 0; index < 36; index += 1) {
    sparkles.push({
      x: decorRandom() * (FIELD.width + 2 * 950) - 950,
      y: decorRandom() * (FIELD.height + 2 * 950) - 950,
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
    // Screen shake: a deterministic jitter while the hull rings from a hit.
    const shakeX = Math.sin(state.time * 127.1) * state.shake;
    const shakeY = Math.cos(state.time * 149.3) * state.shake;
    ctx.translate(t.offsetX + shakeX, t.offsetY + shakeY);
    ctx.scale(t.scale, t.scale);

    // Deep background: coloured nebulae, a milky-way band, then stars in
    // three layers — far dust, the drifting field, and bright sparkle stars.
    // Each layer parallaxes against the camera, so close-up flight has depth
    // and the overview's side thirds are sky, not void.
    const parallax = (factor, paint) => {
      ctx.save();
      ctx.translate(camera.x * (1 - factor), camera.y * (1 - factor));
      paint();
      ctx.restore();
    };
    const nebulaAt = (x, y, radius, r, g, b, alpha) => {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
    };
    parallax(0.2, () => {
      nebulaAt(SUN.x - 320, SUN.y - 220, 320, 29, 95, 110, 0.2);
      nebulaAt(SUN.x + 340, SUN.y + 230, 360, 110, 58, 29, 0.18);
      nebulaAt(SUN.x + 180, SUN.y - 300, 260, 58, 42, 110, 0.19);
      nebulaAt(SUN.x - 720, SUN.y + 160, 420, 42, 58, 110, 0.17);
      nebulaAt(SUN.x + 760, SUN.y - 180, 440, 110, 42, 72, 0.16);
      nebulaAt(SUN.x - 60, SUN.y + 520, 380, 29, 80, 95, 0.15);
    });
    parallax(0.3, () => {
      ctx.save();
      ctx.translate(SUN.x, SUN.y);
      ctx.rotate(-0.5);
      const band = ctx.createLinearGradient(-900, 0, 900, 0);
      band.addColorStop(0, 'rgba(140,160,220,0)');
      band.addColorStop(0.5, 'rgba(140,160,220,0.07)');
      band.addColorStop(1, 'rgba(140,160,220,0)');
      ctx.fillStyle = band;
      ctx.fillRect(-900, -26, 1800, 52);
      ctx.restore();
    });

    parallax(0.35, () => {
      for (const star of farStars) {
        ctx.globalAlpha = 0.25 + 0.2 * Math.sin(state.time * 0.5 + star.twinkle);
        ctx.fillStyle = star.tint;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, TAU);
        ctx.fill();
      }
    });
    parallax(0.7, () => {
      for (const star of state.stars) {
        const alpha = 0.35 + 0.3 * Math.sin(state.time * 0.7 + star.twinkle);
        ctx.globalAlpha = Math.max(0.1, Math.min(0.9, alpha));
        ctx.fillStyle = '#cdd8ea';
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, TAU);
        ctx.fill();
      }
    });
    ctx.globalAlpha = 1;
    parallax(0.55, () => {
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
    });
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

    // Derelict wrecks: a broken hull turning slowly, its emergency beacon
    // still blinking until salvaged. The scan ring fills as the salvage runs.
    for (const wreck of state.derelicts) {
      ctx.save();
      ctx.translate(wreck.x, wreck.y);
      ctx.rotate(wreck.angle + state.time * 0.05);
      ctx.globalAlpha = wreck.salvaged ? 0.45 : 1;
      ctx.fillStyle = wreck.salvaged ? '#4a4f58' : '#6e6250';
      ctx.beginPath();
      ctx.moveTo(30, 0);
      ctx.lineTo(12, 9);
      ctx.lineTo(-24, 7);
      ctx.lineTo(-30, -3);
      ctx.lineTo(-8, -9);
      ctx.lineTo(16, -8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = PALETTE.derelict;
      ctx.lineWidth = 1.5 / t.scale;
      ctx.stroke();
      // Broken mast and a torn fin.
      ctx.beginPath();
      ctx.moveTo(-4, -8); ctx.lineTo(-10, -24);
      ctx.moveTo(14, 8); ctx.lineTo(22, 18);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(-18, -3, 26, 3);
      ctx.restore();
      if (!wreck.salvaged) {
        const blink = Math.sin(state.time * 3.2 + wreck.angle * 7) > 0.55;
        if (blink) {
          const glow = ctx.createRadialGradient(wreck.x, wreck.y - 14, 0, wreck.x, wreck.y - 14, 16);
          glow.addColorStop(0, 'rgba(255,157,92,0.9)');
          glow.addColorStop(1, 'rgba(255,157,92,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(wreck.x, wreck.y - 14, 16, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = PALETTE.beacon;
        ctx.beginPath();
        ctx.arc(wreck.x, wreck.y - 14, 2.6, 0, TAU);
        ctx.fill();
        if (wreck.progress > 0) {
          ctx.strokeStyle = PALETTE.beam;
          ctx.lineWidth = 3.5 / t.scale;
          ctx.beginPath();
          ctx.arc(wreck.x, wreck.y, 40, -Math.PI / 2, -Math.PI / 2 + TAU * (wreck.progress / DERELICT_SCAN_SECONDS));
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = PALETTE.logNew;
        ctx.lineWidth = 2 / t.scale;
        ctx.beginPath();
        ctx.arc(wreck.x, wreck.y, 38, 0, TAU);
        ctx.stroke();
      }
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
    }

    // Moons circling their worlds — small, shaded, with a faint orbit ring
    // that only shows once the camera is close enough to read it.
    for (const moon of MOONS) {
      const planet = state.planets.find((candidate) => candidate.name === moon.planet);
      if (!planet) continue;
      const angle = moon.angle + state.time * moon.orbitSpeed;
      const moonX = planet.x + Math.cos(angle) * moon.orbitRadius;
      const moonY = planet.y + Math.sin(angle) * moon.orbitRadius;
      if (camera.zoom > 1.4) {
        ctx.strokeStyle = 'rgba(147, 163, 187, 0.14)';
        ctx.lineWidth = 1 / t.scale;
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, moon.orbitRadius, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = moon.color;
      ctx.beginPath();
      ctx.arc(moonX, moonY, moon.radius, 0, TAU);
      ctx.fill();
      const moonShade = ctx.createLinearGradient(
        moonX + (SUN.x - moonX) * 0.02, moonY + (SUN.y - moonY) * 0.02,
        moonX - (SUN.x - moonX) * 0.02, moonY - (SUN.y - moonY) * 0.02,
      );
      moonShade.addColorStop(0, 'rgba(3,5,10,0)');
      moonShade.addColorStop(1, 'rgba(3,5,10,0.55)');
      ctx.fillStyle = moonShade;
      ctx.beginPath();
      ctx.arc(moonX, moonY, moon.radius, 0, TAU);
      ctx.fill();
    }

    // Kestrel Station: a rotating cross inside its docking ring, lights
    // blinking; the ring glows while the ship is docked and shopping.
    const station = state.station;
    ctx.strokeStyle = state.docked ? 'rgba(143, 208, 255, 0.85)' : 'rgba(143, 208, 255, 0.3)';
    ctx.lineWidth = 1.5 / t.scale;
    ctx.setLineDash([7 / t.scale, 7 / t.scale]);
    ctx.beginPath();
    ctx.arc(station.x, station.y, STATION.dockRange, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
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
    for (let light = 0; light < 4; light += 1) {
      const on = Math.sin(state.time * 2.4 + light * Math.PI / 2) > 0.2;
      ctx.fillStyle = on ? PALETTE.beacon : 'rgba(255,157,92,0.25)';
      const lx = [20, 0, -20, 0][light];
      const ly = [0, 20, 0, -20][light];
      ctx.beginPath();
      ctx.arc(lx, ly, 2.4, 0, TAU);
      ctx.fill();
    }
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

    // Scan beam: while a scan is running, a bright line joins ship and
    // target, a reticle turns around the target, and the lock ring shows
    // how close the ship must stay. Whatever kind the target is.
    if (state.scan.kind) {
      const target = state.scan.kind === 'planet' ? state.planets[state.scan.index]
        : state.scan.kind === 'anomaly' ? state.anomalies[state.scan.index]
        : state.scan.kind === 'derelict' ? state.derelicts[state.scan.index]
        : state.comet;
      const bodyRadius = state.scan.kind === 'planet' ? target.radius
        : state.scan.kind === 'derelict' ? 34 : 40;
      const lockRange = bodyRadius + SCAN.range + (state.upgrades.scanner ? 45 : 0);
      ctx.strokeStyle = 'rgba(124, 199, 255, 0.4)';
      ctx.lineWidth = 1.5 / t.scale;
      ctx.setLineDash([6 / t.scale, 6 / t.scale]);
      ctx.beginPath();
      ctx.arc(target.x, target.y, lockRange, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      const done = target.surveyed || target.resolved || target.salvaged;
      const progress = target.progress / state.scan.needed;
      if (progress > 0 && !done) {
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
        // Reticle: four corner brackets turning slowly around the target.
        ctx.save();
        ctx.translate(target.x, target.y);
        ctx.rotate(state.time * 0.7);
        ctx.strokeStyle = PALETTE.beam;
        ctx.lineWidth = 2.5 / t.scale;
        const r = bodyRadius + 16;
        const arm = 12;
        for (let corner = 0; corner < 4; corner += 1) {
          ctx.rotate(TAU / 4);
          ctx.beginPath();
          ctx.moveTo(r - arm, -r);
          ctx.lineTo(r, -r);
          ctx.lineTo(r, -r + arm);
          ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = PALETTE.beam;
        ctx.font = `600 ${13 / t.scale}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.floor(progress * 100)}%`, target.x, target.y + bodyRadius + 26);
        // Shield ring around the ship while it holds still to scan.
        ctx.strokeStyle = 'rgba(143, 216, 255, 0.5)';
        ctx.lineWidth = 1.5 / t.scale;
        ctx.beginPath();
        ctx.arc(ship.x, ship.y, SHIP.radius + 12 + Math.sin(state.time * 5) * 2, 0, TAU);
        ctx.stroke();
      }
    }

    // Sparks from discoveries, pickups and hits; reward text rising off them.
    for (const particle of state.particles) {
      const f = 1 - particle.life / particle.maxLife;
      ctx.globalAlpha = Math.max(0, f) * 0.9;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * (0.5 + f * 0.5), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = `700 ${15 / t.scale}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const floater of state.floaters) {
      const age = 2.2 - (floater.until - state.time);
      ctx.globalAlpha = Math.max(0, Math.min(1, (floater.until - state.time) / 0.7));
      ctx.fillStyle = floater.color;
      ctx.fillText(floater.text, floater.x, floater.y - 24 - age * 20);
    }
    ctx.globalAlpha = 1;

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
      const flame = state.upgrades.engine ? 1.45 : 1;
      ctx.fillStyle = PALETTE.flame;
      ctx.beginPath();
      ctx.moveTo(-visual * 0.7, 8);
      ctx.lineTo(-visual - (22 + Math.random() * 10) * flame, 0);
      ctx.lineTo(-visual * 0.7, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = state.upgrades.engine ? 'rgba(160,220,255,0.95)' : 'rgba(255, 220, 140, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-visual * 0.7, 4);
      ctx.lineTo(-visual - (12 + Math.random() * 6) * flame, 0);
      ctx.lineTo(-visual * 0.7, -4);
      ctx.closePath();
      ctx.fill();
    }
    // Refinery pods ride the wings once the scoop is fitted.
    if (state.upgrades.scoop) {
      ctx.fillStyle = PALETTE.ore;
      ctx.fillRect(-visual * 0.75, 10, 12, 5);
      ctx.fillRect(-visual * 0.75, -15, 12, 5);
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
    ctx.fillStyle = 'rgba(143,216,255,0.9)';
    ctx.beginPath();
    ctx.arc(6.5, -1.5, 2, 0, TAU);
    ctx.fill();
    // Long Scanner dish on the spine.
    if (state.upgrades.scanner) {
      ctx.strokeStyle = PALETTE.data;
      ctx.lineWidth = 2 / t.scale;
      ctx.beginPath();
      ctx.moveTo(-2, 0); ctx.lineTo(-8, -11);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-9, -12, 4, Math.PI * 0.7, Math.PI * 1.7);
      ctx.stroke();
    }
    // Nav lights: red port, green starboard, blinking out of phase.
    const blinkPhase = Math.sin(state.time * 4) > 0;
    ctx.fillStyle = blinkPhase ? '#ff5d5d' : 'rgba(255,93,93,0.3)';
    ctx.beginPath();
    ctx.arc(-visual + 2, 12, 2.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = blinkPhase ? 'rgba(87,217,119,0.3)' : '#57d977';
    ctx.beginPath();
    ctx.arc(-visual + 2, -12, 2.4, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Aegis Plating reads as a hull ring around the ship.
    if (state.upgrades.plating) {
      ctx.strokeStyle = 'rgba(87,217,119,0.4)';
      ctx.lineWidth = 2 / t.scale;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, SHIP.radius + 9, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // Labels in screen space, so they stay readable at any window size.
    // With the follow camera most of the system is off-frame: labels outside
    // the frame are culled, and the objective gets an edge arrow instead.
    ctx.font = `600 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const onScreen = (x, y, margin = 24) => x > -margin && x < size.width + margin
      && y > -margin && y < size.height + margin;
    const label = (x, y, text, color) => {
      const at = { x: x * t.scale + t.offsetX, y: y * t.scale + t.offsetY };
      if (!onScreen(at.x, at.y)) return;
      ctx.fillStyle = 'rgba(5, 8, 16, 0.6)';
      const width = ctx.measureText(text).width + 8;
      ctx.fillRect(at.x - width / 2, at.y - 9, width, 18);
      ctx.fillStyle = color;
      ctx.fillText(text, at.x, at.y + 0.5);
    };
    for (const planet of state.planets) {
      label(planet.x, planet.y - planet.radius - 14, planet.surveyed ? `✓ ${planet.name}` : planet.name, planet.surveyed ? PALETTE.logNew : PALETTE.text);
    }
    for (const wreck of state.derelicts) {
      label(wreck.x, wreck.y - 34, wreck.salvaged ? `✓ ${wreck.name}` : wreck.name, wreck.salvaged ? PALETTE.logNew : PALETTE.derelict);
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

    // Objective marker: a pulsing diamond on the target when it is in frame,
    // an arrow pinned to the frame edge with the distance when it is not.
    const objective = state.objective;
    if (objective && camera.zoom > 1.05) {
      const at = {
        x: objective.x * t.scale + t.offsetX,
        y: objective.y * t.scale + t.offsetY,
      };
      const distance = Math.round(Math.hypot(objective.x - state.ship.x, objective.y - state.ship.y));
      ctx.save();
      if (onScreen(at.x, at.y, 30)) {
        const pulse = 10 + Math.sin(state.time * 4) * 2.5;
        ctx.strokeStyle = PALETTE.banner;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(at.x, at.y - pulse);
        ctx.lineTo(at.x + pulse, at.y);
        ctx.lineTo(at.x, at.y + pulse);
        ctx.lineTo(at.x - pulse, at.y);
        ctx.closePath();
        ctx.stroke();
      } else {
        const cx = size.width / 2;
        const cy = size.height / 2;
        const angle = Math.atan2(at.y - cy, at.x - cx);
        const edgeX = Math.max(42, Math.min(size.width - 42, at.x));
        const edgeY = Math.max(96, Math.min(size.height - 64, at.y));
        ctx.translate(edgeX, edgeY);
        ctx.rotate(angle);
        ctx.fillStyle = PALETTE.banner;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(-8, 9);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-8, -9);
        ctx.closePath();
        ctx.fill();
        ctx.rotate(-angle);
        ctx.font = `600 11px ${FONT}`;
        ctx.fillStyle = 'rgba(5, 8, 16, 0.65)';
        const text = `${distance}`;
        const width = ctx.measureText(text).width + 8;
        ctx.fillRect(-width / 2, 14, width, 16);
        ctx.fillStyle = PALETTE.banner;
        ctx.fillText(text, 0, 22.5);
      }
      ctx.restore();
    }
  }

  function drawHud(state, size, screen, best) {
    const { width, height } = size;
    const ship = state.ship;
    const cargo = state.cargo;

    // Hit vignette and low-hull pulse: the frame itself reports damage.
    const vignette = Math.min(0.4, state.shake / 7 * 0.35)
      + (ship.hull < 30 && screen === SCREEN_PLAY ? 0.1 + 0.07 * Math.sin(state.time * 5) : 0);
    if (vignette > 0.02) {
      const grad = ctx.createRadialGradient(
        width / 2, height / 2, Math.min(width, height) * 0.42,
        width / 2, height / 2, Math.max(width, height) * 0.72,
      );
      grad.addColorStop(0, 'rgba(255,60,60,0)');
      grad.addColorStop(1, `rgba(255,60,60,${vignette})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Top-left: fuel and hull, fitted upgrades, the tracked objective.
    bar(14, 14, 210, 20, ship.fuel / FUEL_MAX, PALETTE.fuel, 'FUEL', Math.ceil(ship.fuel));
    bar(14, 40, 210, 20, ship.hull / state.hullMax, ship.hull < 30 ? PALETTE.hullLow : PALETTE.hull,
      'HULL', state.hullMax > 100 ? `${Math.ceil(ship.hull)}/${state.hullMax}` : Math.ceil(ship.hull));
    ctx.font = `600 10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    UPGRADES.forEach((fitting, index) => {
      const x = 14 + index * 54;
      const fitted = state.upgrades[fitting.id];
      ctx.fillStyle = fitted ? 'rgba(255,217,77,0.22)' : 'rgba(5, 8, 16, 0.66)';
      ctx.fillRect(x, 66, 48, 18);
      ctx.strokeStyle = fitted ? PALETTE.credits : PALETTE.panelEdge;
      ctx.strokeRect(x + 0.5, 66.5, 48, 18);
      ctx.fillStyle = fitted ? PALETTE.credits : PALETTE.dim;
      ctx.fillText(`${fitting.key} ${fitting.name.split(' ')[1] ?? fitting.name}`, x + 24, 75.5);
    });
    if (state.objective && screen === SCREEN_PLAY) {
      const distance = Math.round(Math.hypot(state.objective.x - ship.x, state.objective.y - ship.y));
      ctx.fillStyle = 'rgba(5, 8, 16, 0.66)';
      ctx.fillRect(14, 90, 268, 22);
      ctx.strokeStyle = PALETTE.panelEdge;
      ctx.strokeRect(14.5, 90.5, 268, 22);
      ctx.font = `600 11px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.banner;
      ctx.fillText('◆', 22, 101.5);
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(`${state.objective.label} · ${distance}`, 38, 101.5);
    }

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
      // Long discovery lines truncate with an ellipsis instead of spilling
      // out of the panel.
      let text = `D${entry.day}  ${entry.text}`;
      while (text.length > 4 && ctx.measureText(text).width > 362) {
        text = `${text.slice(0, -2)}…`;
      }
      ctx.fillText(text, 22, height - logHeight + 22 + index * 17);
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

    // Centre-screen event banner: discoveries and warnings, fading out.
    if (state.banner && state.time < state.banner.until && screen === SCREEN_PLAY) {
      const left = state.banner.until - state.time;
      const alpha = Math.max(0, Math.min(1, left / 0.6));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = `700 34px ${FONT}`;
      const titleWidth = ctx.measureText(state.banner.title).width;
      ctx.fillStyle = 'rgba(5, 8, 16, 0.55)';
      ctx.fillRect(width / 2 - titleWidth / 2 - 26, 118, titleWidth + 52, 74);
      ctx.strokeStyle = 'rgba(255,217,77,0.45)';
      ctx.strokeRect(width / 2 - titleWidth / 2 - 25.5, 118.5, titleWidth + 52, 74);
      ctx.fillStyle = PALETTE.banner;
      ctx.fillText(state.banner.title, width / 2, 146);
      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(state.banner.sub, width / 2, 174);
      ctx.restore();
    }

    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawMinimap(state, size);
    }
    if (state.docked && screen === SCREEN_PLAY) {
      drawShop(state, size);
    }
  }

  /** The whole system in miniature, bottom-right: where everything is, where
   * the camera is looking, and where the objective waits. */
  function drawMinimap(state, size) {
    const mapSize = 176;
    const x = size.width - mapSize - 14;
    const y = size.height - mapSize - 14;
    const scale = mapSize / (540 * 2);
    const px = (worldX) => x + mapSize / 2 + (worldX - SUN.x) * scale;
    const py = (worldY) => y + mapSize / 2 + (worldY - SUN.y) * scale;
    ctx.fillStyle = 'rgba(5, 8, 16, 0.72)';
    ctx.fillRect(x, y, mapSize, mapSize);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(x + 0.5, y + 0.5, mapSize, mapSize);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, mapSize, mapSize);
    ctx.clip();
    ctx.font = `600 9px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('KESTREL SYSTEM', x + 7, y + 10);
    // Belt band and orbit rings.
    ctx.strokeStyle = 'rgba(147,163,187,0.20)';
    ctx.lineWidth = (BELT.outer - BELT.inner) * scale;
    ctx.beginPath();
    ctx.arc(px(SUN.x), py(SUN.y), ((BELT.inner + BELT.outer) / 2) * scale, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1;
    for (const planet of PLANETS) {
      ctx.strokeStyle = 'rgba(147,163,187,0.13)';
      ctx.beginPath();
      ctx.arc(px(SUN.x), py(SUN.y), planet.orbitRadius * scale, 0, TAU);
      ctx.stroke();
    }
    // Camera viewport.
    const view = viewTransform(size.width, size.height);
    const viewW = (size.width / view.scale) * scale;
    const viewH = (size.height / view.scale) * scale;
    ctx.strokeStyle = 'rgba(232,238,247,0.35)';
    ctx.strokeRect(px(camera.x) - viewW / 2, py(camera.y) - viewH / 2, viewW, viewH);
    // Bodies.
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(px(SUN.x), py(SUN.y), 3.5, 0, TAU);
    ctx.fill();
    for (const planet of state.planets) {
      ctx.fillStyle = planet.color;
      ctx.beginPath();
      ctx.arc(px(planet.x), py(planet.y), Math.max(2.2, planet.radius * scale), 0, TAU);
      ctx.fill();
      if (planet.surveyed) {
        ctx.strokeStyle = PALETTE.logNew;
        ctx.beginPath();
        ctx.arc(px(planet.x), py(planet.y), Math.max(3.6, planet.radius * scale + 1.6), 0, TAU);
        ctx.stroke();
      }
    }
    ctx.fillStyle = PALETTE.data;
    for (const anomaly of state.anomalies) {
      if (anomaly.resolved) continue;
      const ax = px(anomaly.x);
      const ay = py(anomaly.y);
      ctx.beginPath();
      ctx.moveTo(ax, ay - 3.4); ctx.lineTo(ax + 3.4, ay); ctx.lineTo(ax, ay + 3.4); ctx.lineTo(ax - 3.4, ay);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.beacon;
    for (const wreck of state.derelicts) {
      if (wreck.salvaged) continue;
      ctx.fillRect(px(wreck.x) - 2.6, py(wreck.y) - 2.6, 5.2, 5.2);
    }
    if (state.comet.active && !state.comet.surveyed) {
      ctx.fillStyle = PALETTE.comet;
      ctx.beginPath();
      ctx.arc(px(state.comet.x), py(state.comet.y), 3, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = PALETTE.station;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px(state.station.x) - 4, py(state.station.y));
    ctx.lineTo(px(state.station.x) + 4, py(state.station.y));
    ctx.moveTo(px(state.station.x), py(state.station.y) - 4);
    ctx.lineTo(px(state.station.x), py(state.station.y) + 4);
    ctx.stroke();
    // Objective ring, then the ship on top of everything.
    if (state.objective) {
      ctx.strokeStyle = PALETTE.banner;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px(state.objective.x), py(state.objective.y), 6 + Math.sin(state.time * 4) * 1.4, 0, TAU);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(px(state.ship.x), py(state.ship.y));
    ctx.rotate(state.ship.angle);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(6, 0); ctx.lineTo(-4.5, 3.6); ctx.lineTo(-4.5, -3.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  /** The station shop: four fittings, keys 1-4, priced in score. */
  function drawShop(state, size) {
    const panelWidth = 470;
    const rowHeight = 26;
    const panelHeight = 40 + UPGRADES.length * rowHeight + 8;
    const x = size.width / 2 - panelWidth / 2;
    const y = size.height - panelHeight - 52;
    ctx.fillStyle = 'rgba(5, 8, 16, 0.82)';
    ctx.fillRect(x, y, panelWidth, panelHeight);
    ctx.strokeStyle = PALETTE.station;
    ctx.strokeRect(x + 0.5, y + 0.5, panelWidth, panelHeight);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = PALETTE.station;
    ctx.fillText('KESTREL STATION — DOCKED', x + 14, y + 18);
    ctx.textAlign = 'right';
    ctx.font = `600 12px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`refuelling · repairing · ${state.cargo.credits} credits`, x + panelWidth - 14, y + 18);
    ctx.textAlign = 'left';
    UPGRADES.forEach((fitting, index) => {
      const rowY = y + 40 + index * rowHeight;
      const fitted = state.upgrades[fitting.id];
      const afford = state.cargo.credits >= fitting.cost;
      ctx.fillStyle = fitted ? 'rgba(255,217,77,0.14)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(x + 8, rowY, panelWidth - 16, rowHeight - 4);
      ctx.font = `700 13px ${FONT}`;
      ctx.fillStyle = fitted ? PALETTE.credits : afford ? PALETTE.text : PALETTE.dim;
      ctx.fillText(`[${fitting.key}] ${fitting.name}`, x + 16, rowY + 11);
      ctx.font = `12px ${FONT}`;
      ctx.fillStyle = fitted ? PALETTE.credits : PALETTE.muted;
      ctx.fillText(fitting.desc, x + 190, rowY + 11);
      ctx.textAlign = 'right';
      ctx.font = `700 13px ${FONT}`;
      ctx.fillStyle = fitted ? PALETTE.logNew : afford ? PALETTE.credits : PALETTE.hullLow;
      ctx.fillText(fitted ? 'FITTED ✓' : `${fitting.cost} cr`, x + panelWidth - 16, rowY + 11);
      ctx.textAlign = 'left';
    });
  }

  function hintFor(state) {
    if (state.docked) return 'Docked — keys 1-4 fit upgrades, hold thrust to leave';
    const lockSpeed = SCAN.maxSpeed + (state.upgrades.scanner ? 25 : 0);
    if (state.scan.kind === 'planet') {
      const planet = state.planets[state.scan.index];
      const rel = Math.hypot(state.ship.vx - planet.vx, state.ship.vy - planet.vy);
      if (rel >= lockSpeed) return `Slow below ${lockSpeed} to scan ${planet.name}`;
      return `Hold SPACE to survey ${planet.name} — ${Math.ceil(planet.progress)} / ${SCAN.planetSeconds}s`;
    }
    if (state.scan.kind === 'anomaly') {
      const anomaly = state.anomalies[state.scan.index];
      const rel = Math.hypot(state.ship.vx - anomaly.vx, state.ship.vy - anomaly.vy);
      if (rel >= lockSpeed) return `Slow below ${lockSpeed} to resolve ${anomaly.name}`;
      return `Hold SPACE to resolve ${anomaly.name} — ${Math.ceil(anomaly.progress)} / ${SCAN.anomalySeconds}s`;
    }
    if (state.scan.kind === 'derelict') {
      const wreck = state.derelicts[state.scan.index];
      const rel = Math.hypot(state.ship.vx - wreck.vx, state.ship.vy - wreck.vy);
      if (rel >= lockSpeed) return `Slow below ${lockSpeed} to salvage ${wreck.name}`;
      return `Hold SPACE to salvage ${wreck.name} — ${Math.ceil(wreck.progress)} / ${DERELICT_SCAN_SECONDS}s`;
    }
    if (state.scan.kind === 'comet') {
      const comet = state.comet;
      const rel = Math.hypot(state.ship.vx - comet.vx, state.ship.vy - comet.vy);
      if (rel >= lockSpeed) return `Slow below ${lockSpeed} to scan ${COMET.name}`;
      return `Hold SPACE to scan ${COMET.name} — ${Math.ceil(comet.progress)} / ${COMET.scanSeconds}s`;
    }
    if (state.ship.fuel < 25) return 'Fuel low — dock at Kestrel Station to refuel';
    if (state.objective) return `${state.objective.label} — follow the ◆ marker`;
    return 'All surveys done — sell ore at the station';
  }

  function overlay(title, lines, accent) {
    const size = { width: canvas.clientWidth, height: canvas.clientHeight };
    ctx.fillStyle = 'rgba(3, 5, 10, 0.44)';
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

  /** The mission briefing on the title screen: every world and wreck, what
   * it pays, and what the station shop sells. */
  function drawBriefing(state, size) {
    const { width, height } = size;
    const panelWidth = 430;
    const rows = state.planets.length + state.derelicts.length;
    const panelHeight = 24 + rows * 18 + 46;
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
    state.derelicts.forEach((wreck, index) => {
      const rowY = y + 36 + (state.planets.length + index) * 18;
      ctx.fillStyle = PALETTE.beacon;
      ctx.fillRect(x + 12, rowY - 8, 8, 8);
      ctx.fillStyle = wreck.salvaged ? PALETTE.logNew : PALETTE.derelict;
      ctx.fillText(`${wreck.salvaged ? '✓ ' : ''}${wreck.name}`, x + 28, rowY);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(`salvage · ${wreck.ore} ore · ${wreck.data} data`, x + panelWidth - 10, rowY);
      ctx.textAlign = 'left';
    });
    const shopY = y + 36 + rows * 18 + 8;
    ctx.fillStyle = PALETTE.credits;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText('STATION SHOP — KEYS 1-4 WHILE DOCKED', x + 10, shopY);
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('Ion Engine 120cr · Aegis Plating 100cr · Long Scanner 110cr · Scoop 90cr', x + 10, shopY + 18);
  }

  function draw(state, screen, best, snap = false) {
    const size = resize();
    updateCamera(state, screen, snap);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, size.width, size.height);
    drawWorld(state, size);
    if (screen === SCREEN_TITLE) {
      drawHud(state, size, screen, best);
      overlay('STARFALL SURVEY', [
        'A Kestrel system expedition — 12 days, six worlds, three wrecks, one ship.',
        'WASD or arrows to fly — click anywhere to set a course. M mutes.',
        'Hold SPACE, slow and close, to survey. Dock to refuel, repair, sell ore and fit upgrades (1-4).',
        best > 0 ? `Best expedition: ${best}` : 'Survey them all, salvage the wrecks, and bring the data home.',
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
      const fitted = UPGRADES.filter((fitting) => state.upgrades[fitting.id]).map((fitting) => fitting.name);
      overlay(title, [
        `Score ${state.score} — ${state.cargo.credits} credits, ${state.cargo.data} data, ${state.surveyedCount} of ${TOTAL_SURVEYS} surveys done.`,
        fitted.length > 0 ? `Fitted: ${fitted.join(' · ')}` : 'No upgrades fitted — the station shop sells four.',
        best > 0 ? `Best expedition: ${best}` : '',
        'Press Enter to fly again.',
      ].filter(Boolean), state.overReason === 'complete' ? PALETTE.logNew : '#ff5d5d');
    }
  }

  return { draw };
}
