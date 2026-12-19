import { put, S, type V } from "./core";
export const SYSTEM = 10;
// Layout is in simulation units. The optical radius is exaggerated separately.
export const bodies = [
  {
    name: "曜心",
    class: "黄矮星",
    mass: 880,
    rad: 2.7,
    size: 3.85,
    color: 0xffac44,
    orbit: 0,
    phase: 0,
    tilt: 0,
  },
  {
    name: "赤岩",
    class: "岩质行星",
    mass: 0.012,
    rad: 0.18,
    size: 1.02,
    color: 0xcd6843,
    orbit: 9,
    phase: 1.85,
    tilt: 0.12,
  },
  {
    name: "澜海",
    class: "海洋行星",
    mass: 0.09,
    rad: 0.31,
    size: 1.85,
    color: 0x288ae2,
    orbit: 15,
    phase: 3.42,
    tilt: -0.06,
  },
  {
    name: "苍岚",
    class: "气态巨行星",
    mass: 2.8,
    rad: 0.72,
    size: 1.32,
    color: 0xffb47c,
    orbit: 27,
    phase: 0.36,
    tilt: 0.04,
  },
  {
    name: "绮环",
    class: "带环巨行星",
    mass: 4.1,
    rad: 0.83,
    size: 1.68,
    color: 0xe5c59d,
    orbit: 41,
    phase: 3.5,
    tilt: -0.04,
  },
  {
    name: "霜蓝",
    class: "冰巨行星",
    mass: 1.2,
    rad: 0.54,
    size: 2.26,
    color: 0x66bfe6,
    orbit: 59,
    phase: 5.12,
    tilt: 0.09,
  },
  {
    name: "砾月",
    class: "岩质卫星",
    mass: 0.0005,
    rad: 0.052,
    size: 0.25,
    color: 0xb6b2aa,
    orbit: 1.8,
    phase: 1.5,
    tilt: 0.11,
  },
  {
    name: "远汐",
    class: "冰卫星",
    mass: 0.0002,
    rad: 0.039,
    size: 0.29,
    color: 0xd5e8ee,
    orbit: 3.36,
    phase: 3.26,
    tilt: -0.09,
  },
  {
    name: "逐光",
    class: "长椭圆轨道彗星",
    mass: 0.00001,
    rad: 0.028,
    size: 0.34,
    color: 0x92e6ff,
    orbit: 43,
    phase: 2.46,
    tilt: 0.84,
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
      i === 6 ? 3 : i === 7 ? 4 : 0,
      i === 8 ? 0.54 : i === 6 || i === 7 ? -1 : 1,
    ),
  );
  for (let i = bodies.length; i < n; i++) {
    const outer = u() < 0.36,
      angle = u() * Math.PI * 2,
      scatter = u() + u() + u() - 1.5;
    const d = outer ? 50 + scatter * 5 : 20.5 + scatter * 2.8;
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
export function majorCount(a: Float32Array) {
  let k = 0;
  for (let i = 0; i < Math.min(a.length / S, 32); i++)
    if (a[i * S + 19]) k = i + 1;
  return k;
}
