import { dt, S, type State } from "../core";
import {
  canTear,
  DEBRIS_AGE,
  FLASH_SECONDS,
  isDebris,
  tidalSource,
} from "../stellar";
import { bodySize, displayPosition } from "../system";
import type { Camera } from "./camera";

type P = { x: number; y: number; z: number; i: number };

function visible(x: number, y: number, z: number) {
  return Number.isFinite(x) && Number.isFinite(y) && z >= -1 && z <= 1;
}

// Reuse soft gas sprites rather than blurring the whole frame.
function plume(inner: string, outer: string) {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const ctx = sprite.getContext("2d")!;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, inner);
  glow.addColorStop(0.32, outer + "77");
  glow.addColorStop(0.67, outer + "19");
  glow.addColorStop(1, outer + "00");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return sprite;
}

const plasma = plume("#fff4cc", "#ff8e30");
const ash = plume("#ffbc78", "#bb4317");
const vapor = plume("#def5ff", "#679ee8");

// Stable seeds keep the same eddies when pausing or scrubbing.
function random(seed: number) {
  const value = Math.sin(seed * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

// The surface shader deforms around local +X, towards the disrupting body.
export function tidalShape(ratio: number) {
  const strain = Math.min(1, (2.1 - ratio) / 1.1) ** 2;
  const along = 1 + strain * 1.32;
  return { strain, along, across: 1 / Math.sqrt(along) };
}

export function drawTidal(w: State, c: Camera, ctx: CanvasRenderingContext2D) {
  const a = w.data;
  const holes: number[] = [];
  for (let i = 0; i < a.length; i += S)
    if (a[i + 19] === 2 && a[i + 3] > 0) holes.push(i);
  if (!holes.length) return;

  const debris: P[] = [];
  for (let i = 0; i < a.length; i += S) {
    if (!isDebris(a, i)) continue;
    const [x, y, z] = c.project(a[i], a[i + 1], a[i + 2]);
    if (visible(x, y, z)) debris.push({ x, y, z, i });
  }

  const shadows = holes.map((h) => {
    const [x, y, z] = c.project(a[h], a[h + 1], a[h + 2]);
    const m = c.matrix.elements;
    const depth = m[3] * a[h] + m[7] * a[h + 1] + m[11] * a[h + 2] + m[15];
    const edge = c.project(
      a[h] + c.c.matrixWorld.elements[0] * a[h + 7] * 2.6,
      a[h + 1] + c.c.matrixWorld.elements[1] * a[h + 7] * 2.6,
      a[h + 2] + c.c.matrixWorld.elements[2] * a[h + 7] * 2.6,
    );
    return { x, y, z, depth, r: Math.hypot(edge[0] - x, edge[1] - y) };
  });
  const behindShadow = (x: number, y: number, depthZ: number) =>
    shadows.some(
      (s) => s.depth > 0 && Math.hypot(x - s.x, y - s.y) < s.r && depthZ >= s.z,
    );
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const time = w.tick * dt;
  const scaleAt = (i: number) => {
    const m = c.matrix.elements;
    const depth = m[3] * a[i] + m[7] * a[i + 1] + m[11] * a[i + 2] + m[15];
    return c.radius / (Math.max(depth, 0.001) * c.unit);
  };

  // Streams leaving bodies that are being stretched but have not broken yet.
  for (let i = 0; i < a.length; i += S) {
    if (!canTear(a[i + 19]) || a[i + 3] <= 0) continue;
    const source = tidalSource(w, i, holes);
    if (!source) continue;
    const { hole, ratio } = source;
    const { strain: pull, along, across } = tidalShape(ratio);
    if (pull < 0.08) continue;
    const [x, y, z] = c.project(...displayPosition(a, i));
    const [hx, hy, hz] = c.project(a[hole], a[hole + 1], a[hole + 2]);
    if (!visible(x, y, z) || !visible(hx, hy, hz) || behindShadow(x, y, z))
      continue;
    let dx = hx - x,
      dy = hy - y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    dx /= len;
    dy /= len;
    const planet = a[i + 19] >= 3 && a[i + 19] <= 26;
    const scale = scaleAt(i);
    const radius = Math.min(180, bodySize(a[i + 19], a[i + 7]) * scale);
    const axis = Math.min(1, len / (scale * source.distance));
    const half = radius * along * axis;
    const width = Math.min(45, Math.max(2, radius * across));
    const blue = a[i + 18] > a[i + 16];
    const m = c.c.matrixWorld.elements;
    const vx = a[i + 4] - a[hole + 4],
      vy = a[i + 5] - a[hole + 5],
      vz = a[i + 6] - a[hole + 6];
    const tangent =
      (m[0] * vx + m[1] * vy + m[2] * vz) * dy +
      (m[4] * vx + m[5] * vy + m[6] * vz) * dx;
    const shear = Math.tanh(-tangent / 5);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx));
    for (const sign of [1, -1]) {
      const tip =
        half * (planet ? 0.78 + (0.15 + sign * 0.1) * pull ** 2 : 0.48);
      const reach =
        Math.min(len * 0.65, (width * 2 + scale * 4) * pull) *
        (sign > 0 ? 1 : 0.7);
      const strength = pull * axis * (sign > 0 ? 1 : 0.76);
      // Accelerating gas is stripped along the tidal axis, then sheared
      // in opposite directions by the body's tangential motion.
      for (let k = 0; k < 64; k++) {
        const seed = k + a[i + 15] * 93 + sign * 37;
        const u = (random(seed) + time * (0.46 + 0.16 * random(seed + 17))) % 1;
        const t = u * (0.35 + 0.65 * u);
        const px = sign * (tip + reach * t + width * (random(seed + 11) - 0.5));
        const py =
          sign * shear * reach * t * t * 0.38 +
          width *
            ((random(seed + 45) - 0.5) * (0.84 + t) +
              0.12 * Math.sin(t * 8 - time * 3));
        if (
          sign > 0 &&
          behindShadow(x + dx * px - dy * py, y + dy * px + dx * py, z)
        )
          continue;
        const size = width * (0.45 + 0.76 * random(seed + 21)) * (1 - 0.4 * t);
        ctx.globalAlpha =
          strength * (0.05 + 0.09 * random(seed + 29)) * (1 - t);
        ctx.drawImage(
          blue && k % 3 ? vapor : plasma,
          px - size,
          py - size,
          size * 2,
          size * 2,
        );
        if (k % 3 === 0) {
          ctx.globalAlpha = strength * (1 - t);
          ctx.fillStyle = blue ? "#c3e5ff" : "#ffda98";
          ctx.fillRect(px, py, 1 + t * 2, 1);
        }
      }
    }
    ctx.restore();
  }

  if (debris.length) {
    const count = Math.min(debris.length, 700);
    const step = Math.max(1, Math.ceil(debris.length / count));
    // Back-project a short exposure using velocity and local acceleration.
    for (let k = 0; k < debris.length; k += step) {
      const p = debris[k];
      if (behindShadow(p.x, p.y, p.z)) continue;
      const i = p.i;
      const seed = a[i + 15];
      const age = Math.max(0, a[i + 14] - DEBRIS_AGE);
      const fade = Math.min(1, -a[i + 14] / 3);
      const hot = Math.exp(-age * 0.8);
      const exposure = Math.min(age, 0.06 + random(seed) * 0.11);
      const half = exposure * exposure * 0.5;
      const [vx, vy, vz] = c.project(
        a[i] - a[i + 4] * exposure + a[i + 8] * half,
        a[i + 1] - a[i + 5] * exposure + a[i + 9] * half,
        a[i + 2] - a[i + 6] * exposure + a[i + 10] * half,
      );
      if (!visible(vx, vy, vz) || behindShadow(vx, vy, vz)) continue;
      const scale = scaleAt(i);
      const radius = Math.min(12, Math.max(0.55, a[i + 7] * scale));
      const speed = Math.hypot(a[i + 4], a[i + 5], a[i + 6]);
      const heat = Math.min(1, hot + Math.min(0.65, speed * speed * 0.0015));
      const blue = a[i + 18] > a[i + 16];
      const size = Math.min(
        52,
        (radius * 4 + scale * (0.24 + 0.35 * hot)) * (0.8 + random(seed + 1)),
      );
      ctx.globalAlpha = fade * (0.07 + 0.14 * heat);
      ctx.drawImage(
        blue ? vapor : heat > 0.68 ? plasma : ash,
        p.x - size,
        p.y - size,
        size * 2,
        size * 2,
      );
      ctx.globalAlpha = fade * (0.32 + 0.58 * heat);
      ctx.lineWidth = Math.min(2.4, 0.45 + radius * 0.65);
      const grad = ctx.createLinearGradient(p.x, p.y, vx, vy);
      const rgb = `${Math.round(a[i + 16] * 255)},${Math.round(a[i + 17] * 255)},${Math.round(a[i + 18] * 255)}`;
      grad.addColorStop(0, `rgba(${rgb},0.58)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      const [cx, cy, cz] = c.project(
        a[i] - a[i + 4] * exposure * 0.5,
        a[i + 1] - a[i + 5] * exposure * 0.5,
        a[i + 2] - a[i + 6] * exposure * 0.5,
      );
      if (!visible(cx, cy, cz)) continue;
      ctx.quadraticCurveTo(cx, cy, vx, vy);
      ctx.stroke();
      // Unresolved grit around each simulated shard, expanding as it cools.
      ctx.fillStyle = blue ? "#acd6ff" : "#ffbc78";
      for (let j = 0; j < 5; j++) {
        const id = seed * 7 + j;
        const spread = Math.min(70, scale * (0.24 + 0.9 * Math.min(2, age)));
        const grain = 0.55 + random(id + 13) * 0.85;
        ctx.globalAlpha = fade * (0.14 + 0.5 * heat) * random(id + 25);
        ctx.fillRect(
          p.x + (random(id) - 0.5) * spread,
          p.y + (random(id + 37) - 0.5) * spread,
          grain,
          grain,
        );
      }
    }
  }

  // Each flash stays at its own rupture site even if the debris is captured.
  for (const event of w.ruptures ?? []) {
    const age = (w.tick - event.tick) * dt;
    if (age < 0 || age >= FLASH_SECONDS) continue;
    const [sx, sy, z] = c.project(...event.position);
    if (!visible(sx, sy, z) || behindShadow(sx, sy, z)) continue;
    const fade = (1 - age / FLASH_SECONDS) ** 3;
    const radius = Math.min(200, (2.8 + age * 5) / c.unit);
    ctx.globalAlpha = 0.65 * fade;
    ctx.drawImage(plasma, sx - radius, sy - radius, radius * 2, radius * 2);
  }
  ctx.restore();
}
