import { put, S, type V } from "./core";
export const SYSTEM = 10;
// Layout is in simulation units. The optical radius is exaggerated separately.
export const bodies: {
  name: string;
  class: string;
  mass: number;
  rad: number;
  size: number;
  color: number;
  orbit: number;
  phase: number;
  tilt: number;
  parent?: number;
}[] = [
  {
    name: "太阳",
    class: "黄矮星",
    mass: 880,
    rad: 2.7,
    size: 3.85,
    color: 0xffcc66,
    orbit: 0,
    phase: 0,
    tilt: 0,
  },
  {
    name: "水星",
    class: "岩质行星",
    mass: 0.008,
    rad: 0.12,
    size: 0.72,
    color: 0xb5b0a8,
    orbit: 6.5,
    phase: 0.42,
    tilt: 0.12,
  },
  {
    name: "金星",
    class: "岩质行星",
    mass: 0.04,
    rad: 0.22,
    size: 1.18,
    color: 0xe6c27a,
    orbit: 9.5,
    phase: 2.15,
    tilt: 0.06,
  },
  {
    name: "地球",
    class: "海洋行星",
    mass: 0.72,
    rad: 0.18,
    size: 1.42,
    color: 0x3a7bd5,
    orbit: 13,
    phase: 3.42,
    tilt: -0.04,
  },
  {
    name: "火星",
    class: "岩质行星",
    mass: 0.012,
    rad: 0.16,
    size: 0.96,
    color: 0xc1440e,
    orbit: 17.5,
    phase: 5.05,
    tilt: 0.08,
  },
  {
    name: "木星",
    class: "气态巨行星",
    mass: 2.8,
    rad: 0.78,
    size: 1.72,
    color: 0xd4a574,
    orbit: 28,
    phase: 0.36,
    tilt: 0.03,
  },
  {
    name: "土星",
    class: "带环巨行星",
    mass: 1.6,
    rad: 0.7,
    size: 1.58,
    color: 0xe6d3a3,
    orbit: 40,
    phase: 3.5,
    tilt: -0.05,
  },
  {
    name: "天王星",
    class: "冰巨行星",
    mass: 0.35,
    rad: 0.42,
    size: 1.86,
    color: 0x7fdbda,
    orbit: 53,
    phase: 5.12,
    tilt: 0.07,
  },
  {
    name: "海王星",
    class: "冰巨行星",
    mass: 0.38,
    rad: 0.4,
    size: 1.78,
    color: 0x3d6cb3,
    orbit: 64,
    phase: 1.18,
    tilt: -0.06,
  },
  {
    name: "月球",
    class: "岩质卫星",
    mass: 0.0006,
    rad: 0.05,
    size: 0.32,
    color: 0xc8c4bc,
    orbit: 0.32,
    phase: 1.5,
    tilt: 0.09,
    parent: 3,
  },
];
export function design(a: Float32Array, u: () => number) {
  const n = a.length / S;
  function orbit(
    i: number,
    d: number,
    t: number,
    tilt: number,
    m: number,
    color: number,
    r: number,
    temp: number,
    parent = 0,
    ratio = 1,
  ) {
    const base = S * parent,
      angle = 0.88 + tilt,
      c = Math.cos(t),
      s = Math.sin(t),
      y = Math.cos(angle),
      z = Math.sin(angle);
    const speed = d ? ratio * Math.sqrt((bodies[parent].mass + m) / d) : 0;
    const pos: V = [
      a[base] + d * c,
      a[base + 1] + d * s * y,
      a[base + 2] + d * s * z,
    ];
    const vel: V = [
      a[base + 4] - speed * s,
      a[base + 5] + speed * c * y,
      a[base + 6] + speed * c * z,
    ];
    put(
      a,
      i,
      i + 1,
      pos,
      vel,
      m,
      color,
      r,
      0,
      temp,
      i < bodies.length ? 3 + i : 0,
    );
  }
  bodies.forEach((b, i) =>
    orbit(
      i,
      b.orbit,
      b.phase,
      b.tilt,
      b.mass,
      b.color,
      b.rad,
      1,
      b.parent ?? 0,
      1,
    ),
  );
  for (let i = bodies.length; i < n; i++) {
    const outer = u() < 0.36,
      angle = u() * Math.PI * 2,
      scatter = u() + u() + u() - 1.5;
    const d = outer ? 72 + scatter * 5 : 22.6 + scatter * 2.4;
    orbit(
      i,
      d,
      angle,
      (u() - 0.5) * (outer ? 0.24 : 0.13),
      0.008 / n,
      outer ? 0x83b6e6 : 0xeabb8a,
      0.012,
      (0.1 + u() ** 8 * 0.95) * Math.min(2, (20000 / n) ** 0.24),
      0,
      0.988 + 0.024 * u(),
    );
  }
  // The frame initially follows the barycentre, including satellite velocities.
  for (let k of [0, 1, 2, 4, 5, 6]) {
    let total = 0,
      p = 0;
    for (let j = 0; j < a.length; j += S) {
      p += a[j + k] * a[j + 3];
      total += a[j + 3];
    }
    for (let j = 0; j < a.length; j += S) a[j + k] -= p / total;
  }
}
export function bodySize(kind: number, r: number) {
  const b = bodies[kind - 3];
  return b ? (b.size * r) / b.rad : r;
}
// Optical radii are enlarged, so a physically stable moon can sit inside its
// parent. Push the drawn satellite out along the same direction.
export function displayPosition(a: Float32Array, i: number): V {
  const p: V = [a[i], a[i + 1], a[i + 2]];
  const b = bodies[a[i + 19] - 3];
  if (b?.parent === undefined) return p;
  const base = b.parent * S;
  const dx = p[0] - a[base],
    dy = p[1] - a[base + 1],
    dz = p[2] - a[base + 2];
  const dist = Math.hypot(dx, dy, dz) || 1;
  const need =
    bodySize(3 + b.parent, a[base + 7]) + bodySize(a[i + 19], a[i + 7]) + 0.18;
  if (dist >= need) return p;
  const s = need / dist;
  return [a[base] + dx * s, a[base + 1] + dy * s, a[base + 2] + dz * s];
}
export function majorCount(a: Float32Array) {
  let k = 0;
  for (let i = 0; i < Math.min(a.length / S, 32); i++)
    if (a[i * S + 19]) k = i + 1;
  return k;
}
export function starIndices(a: Float32Array) {
  const out: number[] = [];
  for (let i = 0; i < a.length; i += S) if (a[i + 19]) out.push(i / S);
  return out;
}
export function holeIndices(a: Float32Array) {
  const out: number[] = [];
  for (let i = 0; i < a.length; i += S)
    if (a[i + 19] === 2 && a[i + 3] > 0) out.push(i / S);
  return out;
}
