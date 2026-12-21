import { S, put, rng, type State } from "./core";
import type { Camera } from "./renderer/camera";

// Added particles are ordinary simulated matter. Only initial position and
// velocity are prescribed, with sub-circular angular momentum and small infall.
export function addGas(w: State) {
  const a = w.data,
    i = a.findIndex((v, j) => j % S === 19 && v === 2) - 19;
  if (i < 0) return;
  const b = new Float32Array(a.length + 1200 * S),
    u = rng(w.next + w.seed);
  b.set(a);
  for (let j = 0; j < 1200; j++) {
    const t = u() * Math.PI * 2,
      c = Math.cos(t),
      s = Math.sin(t),
      d = a[i + 7] * (3 + u() * 5);
    const v = Math.sqrt((Math.max(0, w.r.G) * a[i + 3]) / d),
      speed = v * (0.61 + 0.26 * u());
    const vx = -s * speed - c * v * 0.15,
      vy = c * speed - s * v * 0.15;
    put(
      b,
      a.length / S + j,
      w.next++,
      [
        a[i] + c * d,
        a[i + 1] + s * d * 0.6 + (u() - 0.5) * d * 0.06,
        a[i + 2] + s * d * 0.8,
      ],
      [a[i + 4] + vx, a[i + 5] + vy * 0.6, a[i + 6] + vy * 0.8],
      0.001,
      j % 4 ? 0xff8c42 : 0xffe7c4,
      0.03,
      0,
      0.55 + u() * 0.8,
    );
  }
  w.data = b;
}

// Short paths of the same IDs in world space. Reproject when the camera
// turns, and never advance a path while paused.
export function infall() {
  type Point = { x: number; y: number; z: number; t: number };
  const paths = new Map<number, Point[]>();
  const bands = Array.from({ length: 8 }, () => [] as number[]);
  let world: State | undefined,
    tick = -1;
  return (w: State, cam: Camera, ctx: CanvasRenderingContext2D) => {
    const a = w.data;
    if (w !== world || w.tick < tick) {
      world = w;
      paths.clear();
      tick = -1;
    }
    const holes: number[] = [];
    for (let i = 0; i < a.length; i += S)
      if (a[i + 19] === 2 && a[i + 3] > 0) holes.push(i);
    if (!holes.length) {
      paths.clear();
      return;
    }
    if (tick !== w.tick) {
      tick = w.tick;
      const taken = holes.map(() => 0);
      for (let i = 0; i < a.length; i += S) {
        if (!a[i + 3] || a[i + 19]) continue;
        const x = a[i],
          y = a[i + 1],
          z = a[i + 2],
          id = a[i + 15];
        let near = -1;
        for (let h = 0; h < holes.length; h++) {
          const hole = holes[h];
          if (
            (x - a[hole]) ** 2 +
              (y - a[hole + 1]) ** 2 +
              (z - a[hole + 2]) ** 2 <=
            Math.max(15, a[hole + 7] * 11) ** 2
          ) {
            near = h;
            break;
          }
        }
        if (near < 0 || taken[near] >= 192) continue;
        taken[near]++;
        let list = paths.get(id);
        if (!list) {
          list = [];
          paths.set(id, list);
        }
        list.push({ x, y, z, t: tick });
      }
      for (let [id, list] of paths) {
        while (list.length && tick - list[0].t > 18) list.shift();
        while (list.length > 2) {
          let len = 0;
          for (let j = 1; j < list.length; j++)
            len += Math.hypot(
              list[j].x - list[j - 1].x,
              list[j].y - list[j - 1].y,
              list[j].z - list[j - 1].z,
            );
          if (len <= 1.6) break;
          list.shift();
        }
        if (!list.length) paths.delete(id);
      }
    }
    const m = cam.matrix.elements;
    const shadows = holes.map(i => {
      const [x, y] = cam.project(a[i], a[i + 1], a[i + 2]);
      const depth = m[3] * a[i] + m[7] * a[i + 1] + m[11] * a[i + 2] + m[15];
      const radius = (2.6 * a[i + 7] * cam.radius) / (cam.unit * depth);
      return { x, y, depth, radius };
    });
    ctx.save();
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = "#ffbb71";
    for (const band of bands) band.length = 0;
    const span = Math.max(12, cam.h * 0.02);
    for (const list of paths.values()) {
      const pts: { x: number; y: number; t: number }[] = [];
      for (let j = 0; j < list.length; j++) {
        const { x, y, z, t } = list[j];
        const depth = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (depth <= 0) {
          pts.push({ x: NaN, y: NaN, t });
          continue;
        }
        const sx = cam.w * 0.5 * (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / depth);
        const sy = cam.h * 0.5 * (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / depth);
        // Break the path where the gas passes behind the shadow. Once the
        // particle is captured the remaining tail must not cross the horizon.
        const hidden = shadows.some(s => s.depth > 0 &&
          Math.hypot(sx - s.x, sy - s.y) < s.radius * (depth >= s.depth ? 1 : .43));
        pts.push({ x: hidden ? NaN : sx, y: sy, t });
      }
      let head = pts.length - 1;
      while (head >= 0 && !Number.isFinite(pts[head].x)) head--;
      if (head < 1) continue;
      let traveled = 0;
      for (let j = head; j > 0; j--) {
        const a = pts[j - 1],
          b = pts[j];
        if (!Number.isFinite(a.x) || !Number.isFinite(b.x) || b.t - a.t >= 17)
          break;
        const step = Math.hypot(b.x - a.x, b.y - a.y);
        if (step > span * 1.4) break;
        traveled += step;
        if (traveled > span) break;
        bands[Math.min(7, Math.floor(((tick - b.t) * 8) / 19))].push(
          a.x,
          a.y,
          b.x,
          b.y,
        );
      }
    }
    bands.forEach((band, i) => {
      ctx.globalAlpha = 0.55 * (1 - i / 8) ** 1.8;
      ctx.beginPath();
      for (let j = 0; j < band.length; j += 4) {
        ctx.moveTo(band[j], band[j + 1]);
        ctx.lineTo(band[j + 2], band[j + 3]);
      }
      ctx.stroke();
    });
    ctx.restore();
  };
}
