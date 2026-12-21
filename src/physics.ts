import { majorCount } from "./system";
import { HALO, LENS, WHITE, WORM, haloCore2, haloV2, lensDepth, sink, transit } from "./wonders";
import { compile } from "./rules/math";
import { compact, dt, S, type State, clamp } from "./core";
import { buildTree, thetaOf, treeForce } from "./gravity";
import { burst, canTear, disrupt, evolveStar, forge, inspire, isStar, tideAccel } from "./stellar";
const key = (x: number, y: number, z: number) => x + 65536 * y + 4294967296 * z;
const bins = new Map<number, number>();
let next = new Int32Array(0);
function merge(a: Float32Array, i: number, j: number) {
  let mass = a[i + 3] + a[j + 3];
  for (let k = 0; k < 3; k++)
    a[i + 4 + k] = (a[i + 4 + k] * a[i + 3] + a[j + 4 + k] * a[j + 3]) / mass;
  a[i + 3] = mass;
  a[i + 12] += a[j + 12];
  a[j + 3] = 0;
}
function collision(
  w: State,
  i: number,
  j: number,
  x: number,
  y: number,
  z: number,
  d: number,
) {
  let { data: a, r } = w;
  if (d === 0) {
    x = 0.0001;
    d = 0.0001;
  }
  let vx = a[j + 4] - a[i + 4],
    vy = a[j + 5] - a[i + 5],
    vz = a[j + 6] - a[i + 6];
  if (r.collision === 2 && vx * vx + vy * vy + vz * vz <= r.merge ** 2) {
    a[i + 7] = Math.cbrt(a[i + 7] ** 3 + a[j + 7] ** 3);
    merge(a, i, j);
    w.hits++;
    return;
  }
  const speed = (x * vx + y * vy + z * vz) / d,
    overlap = (a[i + 7] + a[j + 7] - d) / 2;
  const f =
    (Math.min(0, speed) * (1 + r.elastic)) / (1 / a[i + 3] + 1 / a[j + 3]);
  for (let k = 0; k < 3; k++) {
    let t = (k === 0 ? x : k === 1 ? y : z) / d;
    a[i + k] -= t * overlap;
    a[j + k] += t * overlap;
    a[i + 4 + k] += (f * t) / a[i + 3];
    a[j + 4 + k] -= (f * t) / a[j + 3];
  }
  w.hits++;
}
export function step(w: State, out: Float32Array) {
  const { data: a, r } = w,
    N = a.length;
  const expr = r.formula ? compile(r.formula) : null,
    vars = new Float64Array(16);
  vars.set([r.G, r.soft, r.A, r.B], 12);
  vars[8] = w.tick * dt;
  const drag = Math.exp(-dt * r.drag),
    h = r.verlet ? dt / 2 : 0;
  const local = r.life || r.repel || r.collision;
  const stars: number[] = [],
    holes: number[] = [],
    samples: number[] = [],
    weights: number[] = [];
  let tree = -1;
  let theta = 0.68;
  const frozen = new Set<number>();
  let cell = Math.max(0.001, r.reach);
  if (local) {
    bins.clear();
    if (next.length < N / S) next = new Int32Array(N / S);
  }
  for (let i = 0; i < N; i += S) {
    if (a[i + 19]) stars.push(i);
    if (a[i + 19] === 2 && a[i + 3] > 0) holes.push(i);
    if (r.collision) cell = Math.max(cell, a[i + 7] * 2);
    for (let f of r.fields)
      if (
        f.kind === "freeze" &&
        (a[i] - f.p[0]) ** 2 +
          (a[i + 1] - f.p[1]) ** 2 +
          (a[i + 2] - f.p[2]) ** 2 <
          f.r * f.r
      )
        frozen.add(i);
    if (h && !frozen.has(i))
      for (let b = 0; b < 3; b++) a[i + b] += h * a[i + 4 + b];
  }
  for (let i of stars)
    if (a[i + 19] === 2 && a[i + 3] && !frozen.has(i)) {
      for (let j = 0; j < N; j += S)
        if (
          j !== i &&
          a[j + 3] &&
          !frozen.has(j) &&
          (a[j] - a[i]) ** 2 +
            (a[j + 1] - a[i + 1]) ** 2 +
            (a[j + 2] - a[i + 2]) ** 2 <
            a[i + 7] ** 2
        ) {
          merge(a, i, j);
          w.hits++;
          w.captured = (w.captured ?? 0) + 1;
        }
    }
  if (local)
    for (let i = 0; i < N; i += S) {
      let id = key(
        Math.floor(a[i] / cell),
        Math.floor(a[i + 1] / cell),
        Math.floor(a[i + 2] / cell),
      );
      next[i / S] = bins.get(id) ?? -1;
      bins.set(id, i);
    }
  if (r.collision)
    for (let i = 0; i < N; i += S) {
      if (!a[i + 3] || frozen.has(i) || a[i + 19] === 2) continue;
      let id = key(
        Math.floor(a[i] / cell),
        Math.floor(a[i + 1] / cell),
        Math.floor(a[i + 2] / cell),
      );
      for (let shift of neighbors)
        for (let j = bins.get(id + shift) ?? -1; j > i; j = next[j / S]) {
          if (!a[j + 3] || frozen.has(j) || a[i + 19] === 2 || a[j + 19] === 2)
            continue;
          let x = a[j] - a[i],
            y = a[j + 1] - a[i + 1],
            z = a[j + 2] - a[i + 2],
            sq = x * x + y * y + z * z;
          if (sq < (a[i + 7] + a[j + 7]) ** 2)
            collision(w, i, j, x, y, z, Math.sqrt(sq));
        }
    }
  const budget = r.samples === 256 ? 256 : r.samples === 512 ? 512 : 64;
  const exact = N <= budget * 8 * S;
  const treeMode = !exact && !expr && r.power === 2 && !!r.G;
  if (r.G || r.formula) {
    if (exact || expr || r.power !== 2) {
      if (exact) {
        for (let j = 0; j < N; j += S) {
          samples.push(j);
          weights.push(1);
        }
      } else {
        const prefix = majorCount(a);
        for (let j = 0; j < prefix * S; j += S) {
          samples.push(j);
          weights.push(1);
        }
        for (let j of stars) {
          if (j < prefix * S) continue;
          samples.push(j);
          weights.push(1);
        }
        const skip = prefix,
          count = Math.min(budget, N / S - skip),
          weight = (N / S - skip) / Math.max(1, count);
        for (let j = 0; j < count; j++) {
          const idx = (skip + Math.floor((j + 0.5) * weight)) * S;
          if (!a[idx + 19]) {
            samples.push(idx);
            weights.push(weight);
          }
        }
      }
    } else if (treeMode) {
      tree = buildTree(a);
      theta = thetaOf(budget);
    }
  }
  out.set(a);
  for (let i = 0; i < N; i += S) {
    if (!a[i + 3] || frozen.has(i)) continue;
    let x = a[i],
      y = a[i + 1],
      z = a[i + 2],
      ax = r.fx,
      ay = r.fy,
      az = r.fz;
    if (w.preset === HALO) {
      const f = r.G * r.halo * haloV2 / (x*x + y*y + z*z + haloCore2);
      ax -= x*f; ay -= y*f; az -= z*f;
    } else if (w.preset === WHITE || w.preset === LENS) {
      const jet = w.preset === WHITE;
      const rx = jet ? x - sink[0] : x, rz = jet ? z : z - lensDepth;
      const f = (jet ? 1400 : 420) / (rx*rx + y*y + rz*rz + (jet ? 1 : 4)) ** 1.5;
      ax -= rx*f; ay -= y*f; az -= rz*f;
    }
    if (treeMode) {
      const [tx, ty, tz] = treeForce(tree, a, i, r.G, r.soft, theta, r.range);
      ax += tx;
      ay += ty;
      az += tz;
    }
    for (let p = 0; p < samples.length; p++) {
      let j = samples[p];
      if (i === j || !a[j + 3]) continue;
      let dx = a[j] - x,
        dy = a[j + 1] - y,
        dz = a[j + 2] - z,
        sq = dx * dx + dy * dy + dz * dz;
      if (r.range && sq > r.range * r.range) continue;
      let d2 = sq + Math.max(1e-10, r.soft * r.soft);
      let f =
        (r.G * a[j + 3]) /
        (r.power === 2 ? d2 * Math.sqrt(d2) : d2 ** ((r.power + 1) / 2));
      if (expr) {
        let d = Math.sqrt(sq);
        vars[0] = d;
        vars[1] = dx;
        vars[2] = dy;
        vars[3] = dz;
        vars[4] = a[i + 3];
        vars[5] = a[j + 3];
        vars[6] = a[i + 12];
        vars[7] = a[j + 12];
        vars[9] = Math.sqrt(a[i + 4] ** 2 + a[i + 5] ** 2 + a[i + 6] ** 2);
        vars[10] = a[i + 11];
        vars[11] = a[j + 11];
        f = expr(vars) / (a[i + 3] * Math.max(1e-8, d));
        if (!Number.isFinite(f))
          throw Error("公式出现无效数值，检查除零和函数定义域");
      }
      if (a[j + 19] === 2 && !a[i + 19] && r.G > 0 && !expr) {
        const q = Math.max(0, 1 - Math.sqrt(sq) / Math.max(16, 12 * a[j + 7]));
        const k = (r.accretion ?? 0.28) * q * q;
        ax += (a[j + 4] - a[i + 4]) * k;
        ay += (a[j + 5] - a[i + 5]) * k;
        az += (a[j + 6] - a[i + 6]) * k;
      }
      f *= weights[p];
      ax += dx * f;
      ay += dy * f;
      az += dz * f;
      // Paczynski–Wiita excess: stronger pull inside a few horizon radii,
      // matching the CPU/GPU pair and leaving distant orbits Newtonian.
      if (a[j + 19] === 2 && a[i + 19] === 2 && r.G > 0 && !expr) {
        const [ix, iy, iz] = inspire(
          dx,
          dy,
          dz,
          a[i + 3],
          a[j + 3],
          a[j + 4] - a[i + 4],
          a[j + 5] - a[i + 5],
          a[j + 6] - a[i + 6],
        );
        ax += ix;
        ay += iy;
        az += iz;
      }
      if (
        a[j + 19] === 2 &&
        a[i + 19] !== 2 &&
        r.G > 0 &&
        !expr &&
        r.power === 2
      ) {
        const dist = Math.sqrt(sq) || 1e-6;
        const rs = 0.18 * a[j + 7];
        const inner = Math.max(dist, rs + 0.04);
        const extra =
          r.G *
          a[j + 3] *
          weights[p] *
          (1 / (inner - rs) ** 2 - 1 / (dist * dist));
        if (extra > 0) {
          ax += (dx / dist) * extra;
          ay += (dy / dist) * extra;
          az += (dz / dist) * extra;
        }
      }
      if (a[j + 19] === 2 && canTear(a[i + 19]) && r.G > 0 && !expr) {
        const [tx, ty, tz] = tideAccel(dx, dy, dz, a[j + 3], a[j + 7], a[i + 3], r.G, a[i + 7], a[i + 19] >= 3 && a[i + 19] <= 26);
        ax += tx;
        ay += ty;
        az += tz;
        const dist = Math.hypot(dx, dy, dz);
        if (isStar(a[i + 19]) && dist < a[j + 7] * 14)
          a[i + 7] = Math.min(a[i + 7] * 1.0008, a[i + 19] === 27 ? 6 : 3.2);
      }
    }
    if (treeMode) {
      for (const j of holes) {
        if (i === j || !a[j + 3]) continue;
        let dx = a[j] - x,
          dy = a[j + 1] - y,
          dz = a[j + 2] - z,
          sq = dx * dx + dy * dy + dz * dz;
        if (r.range && sq > r.range * r.range) continue;
        let d2 = sq + Math.max(1e-10, r.soft * r.soft);
        let f = (r.G * a[j + 3]) / (d2 * Math.sqrt(d2));
        ax += dx * f;
        ay += dy * f;
        az += dz * f;
        if (a[i + 19] === 2) {
          const [ix, iy, iz] = inspire(
          dx,
          dy,
          dz,
          a[i + 3],
          a[j + 3],
          a[j + 4] - a[i + 4],
          a[j + 5] - a[i + 5],
          a[j + 6] - a[i + 6],
        );
          ax += ix;
          ay += iy;
          az += iz;
        } else {
          const dist = Math.sqrt(sq) || 1e-6;
          const rs = 0.18 * a[j + 7];
          const inner = Math.max(dist, rs + 0.04);
          const extra =
            r.G * a[j + 3] * (1 / (inner - rs) ** 2 - 1 / (dist * dist));
          if (extra > 0) {
            ax += (dx / dist) * extra;
            ay += (dy / dist) * extra;
            az += (dz / dist) * extra;
          }
          if (!a[i + 19]) {
            const q = Math.max(0, 1 - dist / Math.max(16, 12 * a[j + 7]));
            const k = (r.accretion ?? 0.28) * q * q;
            ax += (a[j + 4] - a[i + 4]) * k;
            ay += (a[j + 5] - a[i + 5]) * k;
            az += (a[j + 6] - a[i + 6]) * k;
          }
          if (canTear(a[i + 19])) {
            const [tx, ty, tz] = tideAccel(dx, dy, dz, a[j + 3], a[j + 7], a[i + 3], r.G, a[i + 7], a[i + 19] >= 3 && a[i + 19] <= 26);
            ax += tx;
            ay += ty;
            az += tz;
          }
        }
      }
    }
    if (r.life || r.repel) {
      const id = key(
        Math.floor(x / cell),
        Math.floor(y / cell),
        Math.floor(z / cell),
      );
      for (let shift of neighbors)
        for (let j = bins.get(id + shift) ?? -1; j >= 0; j = next[j / S]) {
          if (i === j || !a[j + 3]) continue;
          let dx = a[j] - x,
            dy = a[j + 1] - y,
            dz = a[j + 2] - z,
            sq = dx * dx + dy * dy + dz * dz;
          if (sq >= r.reach * r.reach) continue;
          if (sq === 0) {
            dx = j > i ? 0.001 : -0.001;
            sq = 1e-6;
          }
          let d = Math.sqrt(sq),
            q = d / r.reach;
          let f =
            (q < 0.22
              ? -(r.repel + 2 * r.life) * (1 - q / 0.22)
              : r.life *
                r.matrix[a[i + 11] * 6 + a[j + 11]] *
                (1 - Math.abs(2 * q - 1.22) / 0.78)) / d;
          ax += dx * f;
          ay += dy * f;
          az += dz * f;
        }
    }
    for (let field of r.fields) {
      let dx = x - field.p[0],
        dy = y - field.p[1],
        dz = z - field.p[2],
        sq = dx * dx + dy * dy + dz * dz;
      if (field.kind === "gravity") {
        const k = -field.k / (sq + Math.max(0.001, r.soft * r.soft)) ** 1.5;
        ax += dx * k;
        ay += dy * k;
        az += dz * k;
      } else if (field.kind === "vortex" && sq < field.r ** 2) {
        const [u, v, t] = field.axis,
          k = (field.k * (1 - Math.sqrt(sq) / field.r)) / field.r;
        ax += (v * dz - t * dy) * k;
        ay += (t * dx - u * dz) * k;
        az += (u * dy - v * dx) * k;
      }
    }
    if (r.coulomb && a[i + 12]) {
      const stride = N > 2048 * S ? Math.max(1, Math.ceil(N / (S * 512))) : 1;
      for (let j = 0; j < N; j += S * stride) {
        if (i === j || !a[j + 3] || !a[j + 12]) continue;
        const dx = a[j] - x,
          dy = a[j + 1] - y,
          dz = a[j + 2] - z;
        const sq = dx * dx + dy * dy + dz * dz;
        if (r.range && sq > r.range * r.range) continue;
        const d2 = sq + Math.max(1e-10, r.soft * r.soft);
        const f =
          (-r.coulomb * a[i + 12] * a[j + 12] * stride) / (d2 * Math.sqrt(d2));
        ax += dx * f;
        ay += dy * f;
        az += dz * f;
      }
    }
    if (r.jets) {
      for (const j of stars) {
        if (a[j + 19] !== 30 || j === i || !a[j + 3]) continue;
        const dx = x - a[j],
          dy = y - a[j + 1],
          dz = z - a[j + 2];
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 0.04 || dist > 9) continue;
        let ux = a[j + 4],
          uy = a[j + 5],
          uz = a[j + 6];
        const spin = Math.hypot(ux, uy, uz);
        if (spin < 0.05) {
          ux = 0;
          uy = 1;
          uz = 0;
        } else {
          ux /= spin;
          uy /= spin;
          uz /= spin;
        }
        const along = dx * ux + dy * uy + dz * uz;
        const rx = dx - ux * along,
          ry = dy - uy * along,
          rz = dz - uz * along;
        if (Math.hypot(rx, ry, rz) > 0.28 + 0.16 * Math.abs(along)) continue;
        const push =
          r.jets * 7 * (1 - Math.abs(along) / 9) * (along >= 0 ? 1 : -1);
        ax += ux * push;
        ay += uy * push;
        az += uz * push;
      }
    }
    const limit = r.limit,
      l = r.size;
    let vx = (a[i + 4] + dt * ax) * drag,
      vy = (a[i + 5] + dt * ay) * drag,
      vz = (a[i + 6] + dt * az) * drag;
    const vs = vx * vx + vy * vy + vz * vz;
    if (limit && vs > limit * limit) {
      let k = limit / Math.sqrt(vs);
      vx *= k;
      vy *= k;
      vz *= k;
    }
    for (let b = 0; b < 3; b++) {
      let acc = b === 0 ? ax : b === 1 ? ay : az,
        v = b === 0 ? vx : b === 1 ? vy : vz;
      let pos = a[i + b] * (1 + r.expand * dt) + (dt - h) * v;
      if (Math.abs(pos) > l) {
        if (r.bound === 2) {
          pos = Math.sign(pos) * l;
          v *= -r.elastic;
        }
        if (r.bound === 3) pos -= 2 * l * Math.floor((pos + l) / (2 * l));
        if (r.bound === 4) out[i + 3] = 0;
      }
      if (!(Math.abs(acc) < 1e20 && Math.abs(pos) < 1e14 && Number.isFinite(v)))
        throw Error("数值溢出，请减小力或启用限速");
      out[i + 8 + b] = acc;
      out[i + 4 + b] = v;
      out[i + b] = pos;
    }
    if (r.bound === 1) {
      const d = Math.hypot(out[i], out[i + 1], out[i + 2]);
      if (d > l) {
        let dot = (out[i] * vx + out[i + 1] * vy + out[i + 2] * vz) / d;
        for (let b = 0; b < 3; b++) {
          out[i + 4 + b] -=
            ((1 + r.elastic) * Math.max(dot, 0) * out[i + b]) / d;
          out[i + b] *= l / d;
        }
      }
    }
    out[i + 7] = a[i + 7];
    out[i + 14] = a[i + 14] + dt;
    if(w.preset === WORM || w.preset === WHITE) transit(w,out,i);
    evolveStar(out, i);
  }
  w.tick++;
  w.data = out;
  // Check before the next capture pass, including during long replay batches.
  if (holes.length && stars.length > holes.length) disrupt(w);
}
const neighbors = Array.from({ length: 27 }, (_, i) =>
  key((i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1),
);
export function advance(w: State, n: number) {
  // Handle a newly inserted hole before even the first half-step can capture a body.
  if (n > 0) disrupt(w);
  let tmp: Float32Array = w.data.slice();
  while (n--) {
    let old = w.data;
    step(w, tmp);
    tmp = w.data.length === old.length ? old : new Float32Array(w.data.length);
  }
  compact(w);
  burst(w);
  forge(w);
}
