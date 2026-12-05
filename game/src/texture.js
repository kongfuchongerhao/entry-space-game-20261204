// Procedural planet surfaces: every world gets its own face, painted once from
// the seed into an offscreen canvas, then drawn with a slow rotation. A planet
// stops being a flat coloured disc and starts reading as a place — craters on
// Vireo, cracks and vents on Theros, lava seams on Ashen, cloud swirls on
// Pelagia, bands and a storm on Meridian, ice crystals on Nix.
//
// Nothing here touches the document at module load: buildSurfaces() runs in the
// browser only, so the simulation (world.js, shots.js) still imports cleanly
// under node for the headless probe.
import { PLANETS } from './config.js';
import { createRandom } from './random.js';

/** Crater: a dark rim ring with a lighter floor, offset so the light feels directional. */
function crater(ctx, random, cx, cy, radius, rim, floor) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = floor;
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = Math.max(1, radius * 0.18);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - radius * 0.25, cy - radius * 0.25, radius * 0.55, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
}

/** A jagged polyline, for cracks and lava seams. */
function jagged(ctx, random, x, y, length, turns, color, width, glow) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
  }
  ctx.beginPath();
  ctx.moveTo(x, y);
  let angle = random() * Math.PI * 2;
  for (let step = 0; step < turns; step += 1) {
    angle += (random() - 0.5) * 1.4;
    x += Math.cos(angle) * (length / turns);
    y += Math.sin(angle) * (length / turns);
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Horizontal bands with a sine wobble, for the gas giant. */
function bands(ctx, random, size, colors) {
  let y = 0;
  let index = 0;
  while (y < size) {
    const height = size * (0.06 + random() * 0.09);
    ctx.fillStyle = colors[index % colors.length];
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= size; x += 8) {
      ctx.lineTo(x, y + Math.sin(x * 0.05 + index) * 2.5);
    }
    for (let x = size; x >= 0; x -= 8) {
      ctx.lineTo(x, y + height + Math.sin(x * 0.05 + index + 1) * 2.5);
    }
    ctx.closePath();
    ctx.fill();
    y += height;
    index += 1;
  }
}

/** Paint one planet's face onto a square canvas twice its radius, at 2x detail. */
function paintSurface(planet, seed) {
  const random = createRandom((seed * 97 + planet.orbitRadius) | 0);
  const diameter = planet.radius * 2;
  const size = diameter * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2;

  // Clip everything to the disc.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  const base = ctx.createLinearGradient(0, 0, size, size);
  base.addColorStop(0, planet.color);
  base.addColorStop(1, planet.dark);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  if (planet.surface === 'basalt') {
    for (let i = 0; i < 9; i += 1) {
      ctx.fillStyle = `rgba(60, 28, 12, ${0.18 + random() * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(random() * size, random() * size, radius * (0.15 + random() * 0.3), radius * (0.1 + random() * 0.2), random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 16; i += 1) {
      crater(ctx, random, random() * size, random() * size, radius * (0.04 + random() * 0.09), 'rgba(40,18,8,0.55)', 'rgba(120,70,35,0.5)');
    }
    for (let i = 0; i < 6; i += 1) {
      jagged(ctx, random, random() * size, random() * size, radius * 0.9, 5, 'rgba(214,120,60,0.5)', 2, false);
    }
  } else if (planet.surface === 'ice') {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(cx, 6, radius * 0.9, radius * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, size - 6, radius * 0.9, radius * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i += 1) {
      jagged(ctx, random, random() * size, random() * size, radius * 1.1, 6, 'rgba(190,225,245,0.8)', 1.5, false);
    }
    for (let i = 0; i < 7; i += 1) {
      const x = random() * size;
      const y = random() * size;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 0.16);
      glow.addColorStop(0, 'rgba(190,235,255,0.9)');
      glow.addColorStop(1, 'rgba(190,235,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.surface === 'volcanic') {
    for (let i = 0; i < 5; i += 1) {
      const x = random() * size;
      const y = random() * size;
      const pool = ctx.createRadialGradient(x, y, 0, x, y, radius * (0.12 + random() * 0.12));
      pool.addColorStop(0, 'rgba(255,170,60,0.95)');
      pool.addColorStop(0.5, 'rgba(220,90,20,0.7)');
      pool.addColorStop(1, 'rgba(220,90,20,0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 7; i += 1) {
      jagged(ctx, random, random() * size, random() * size, radius * 1.2, 6, 'rgba(255,150,50,0.9)', 2, true);
    }
    for (let i = 0; i < 10; i += 1) {
      crater(ctx, random, random() * size, random() * size, radius * (0.04 + random() * 0.08), 'rgba(10,6,4,0.6)', 'rgba(60,32,14,0.55)');
    }
  } else if (planet.surface === 'ocean') {
    for (let i = 0; i < 10; i += 1) {
      ctx.strokeStyle = `rgba(255,255,255,${0.12 + random() * 0.16})`;
      ctx.lineWidth = radius * (0.05 + random() * 0.07);
      ctx.beginPath();
      const y = random() * size;
      ctx.moveTo(random() * size * 0.3, y);
      ctx.bezierCurveTo(size * 0.35, y + (random() - 0.5) * 30, size * 0.65, y + (random() - 0.5) * 30, size * (0.7 + random() * 0.3), y + (random() - 0.5) * 20);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.ellipse(cx, 8, radius * 0.7, radius * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, size - 8, radius * 0.7, radius * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = 'rgba(30,60,50,0.8)';
      ctx.beginPath();
      ctx.ellipse(random() * size, random() * size, radius * (0.06 + random() * 0.08), radius * (0.04 + random() * 0.05), random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.surface === 'gas') {
    bands(ctx, random, size, [planet.color, planet.dark, 'rgba(240,210,140,0.85)', planet.color, 'rgba(160,120,50,0.8)']);
    const sx = size * (0.3 + random() * 0.4);
    const sy = size * (0.55 + random() * 0.2);
    ctx.fillStyle = 'rgba(235,190,130,0.9)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, radius * 0.26, radius * 0.14, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,90,40,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(sx, sy, radius * 0.26, radius * 0.14, 0.2, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // frozen: dark ground, ice crystal speckles, bright cracks, one beacon glint.
    for (let i = 0; i < 90; i += 1) {
      ctx.fillStyle = `rgba(220,210,255,${0.15 + random() * 0.5})`;
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 0.6 + random() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 5; i += 1) {
      jagged(ctx, random, random() * size, random() * size, radius * 0.9, 5, 'rgba(200,190,255,0.75)', 1.5, false);
    }
    const bx = size * 0.62;
    const by = size * 0.4;
    const beacon = ctx.createRadialGradient(bx, by, 0, bx, by, radius * 0.2);
    beacon.addColorStop(0, 'rgba(255,255,255,0.95)');
    beacon.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = beacon;
    ctx.beginPath();
    ctx.arc(bx, by, radius * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return canvas;
}

/**
 * One painted face per planet, keyed by name, plus the slow spin direction the
 * renderer uses. Call once per page load; the seed fixes every face.
 */
export function buildSurfaces(seed) {
  const faces = {};
  for (const planet of PLANETS) {
    faces[planet.name] = {
      canvas: paintSurface(planet, seed),
      spin: (planet.orbitRadius % 2 === 0 ? 1 : -1) * 0.02,
    };
  }
  return faces;
}

/** An irregular rock outline: 9 vertices around the radius, jittered, seeded. */
export function rockShape(random, radius) {
  const points = [];
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const r = radius * (0.72 + random() * 0.45);
    points.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
  }
  return points;
}
