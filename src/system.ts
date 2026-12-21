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
  rings?: number;
  ecc?: number;
  spin?: number;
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
    spin: 0.18,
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
    spin: 0.04,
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
    spin: -0.03,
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
    spin: 0.55,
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
    spin: 0.52,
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
    spin: 1.2,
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
    rings: 1,
    spin: 1.1,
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
    rings: 2,
    spin: -0.7,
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
    spin: 0.75,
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
    spin: 0.08,
  },
  {
    name: "谷神星",
    class: "矮行星",
    mass: 0.0004,
    rad: 0.04,
    size: 0.28,
    color: 0x9a9186,
    orbit: 22.4,
    phase: 1.12,
    tilt: 0.18,
    spin: 0.4,
  },
  {
    name: "冥王星",
    class: "矮行星",
    mass: 0.0005,
    rad: 0.045,
    size: 0.3,
    color: 0xc4b09a,
    orbit: 78,
    phase: 4.4,
    tilt: 0.29,
    spin: 0.12,
  },
  {
    name: "阋神星",
    class: "矮行星",
    mass: 0.00045,
    rad: 0.042,
    size: 0.27,
    color: 0xd8d2c8,
    orbit: 94,
    phase: 0.7,
    tilt: 0.44,
    spin: 0.1,
  },
  {
    name: "哈雷彗星",
    class: "彗星",
    mass: 0.00002,
    rad: 0.02,
    size: 0.16,
    color: 0xddeeff,
    orbit: 16,
    phase: 0.15,
    tilt: 0.32,
    ecc: 0.74,
    spin: 0.2,
  },
  {
    name: "火卫一",
    class: "岩质卫星",
    mass: 0.00002,
    rad: 0.018,
    size: 0.12,
    color: 0x8d7b6a,
    orbit: 0.2,
    phase: 0.4,
    tilt: 0.04,
    parent: 4,
    spin: 0.3,
  },
  {
    name: "火卫二",
    class: "岩质卫星",
    mass: 0.00001,
    rad: 0.014,
    size: 0.1,
    color: 0xa09080,
    orbit: 0.28,
    phase: 2.2,
    tilt: 0.03,
    parent: 4,
    spin: 0.18,
  },
  {
    name: "木卫一",
    class: "火山卫星",
    mass: 0.00008,
    rad: 0.03,
    size: 0.22,
    color: 0xe0c15a,
    orbit: 0.42,
    phase: 0.8,
    tilt: 0.02,
    parent: 5,
    spin: 0.22,
  },
  {
    name: "木卫二",
    class: "冰卫星",
    mass: 0.00007,
    rad: 0.028,
    size: 0.2,
    color: 0xd9cbb0,
    orbit: 0.54,
    phase: 2.4,
    tilt: 0.02,
    parent: 5,
    spin: 0.16,
  },
  {
    name: "木卫三",
    class: "冰卫星",
    mass: 0.00012,
    rad: 0.034,
    size: 0.26,
    color: 0xb7b0a4,
    orbit: 0.68,
    phase: 4.1,
    tilt: 0.03,
    parent: 5,
    spin: 0.12,
  },
  {
    name: "木卫四",
    class: "冰卫星",
    mass: 0.0001,
    rad: 0.032,
    size: 0.24,
    color: 0x8f8680,
    orbit: 0.86,
    phase: 5.5,
    tilt: 0.03,
    parent: 5,
    spin: 0.1,
  },
  {
    name: "土卫六",
    class: "大气卫星",
    mass: 0.00011,
    rad: 0.033,
    size: 0.25,
    color: 0xd2a15a,
    orbit: 0.92,
    phase: 1.7,
    tilt: 0.05,
    parent: 6,
    spin: 0.09,
  },
  {
    name: "土卫二",
    class: "冰卫星",
    mass: 0.00003,
    rad: 0.016,
    size: 0.13,
    color: 0xe8eef2,
    orbit: 0.48,
    phase: 3.3,
    tilt: 0.04,
    parent: 6,
    spin: 0.2,
  },
  {
    name: "海卫一",
    class: "冰卫星",
    mass: 0.00006,
    rad: 0.026,
    size: 0.18,
    color: 0xc9b7c4,
    orbit: 0.5,
    phase: 0.9,
    tilt: 0.4,
    parent: 8,
    spin: 0.11,
  },
  {
    name: "冥卫一",
    class: "冰卫星",
    mass: 0.00004,
    rad: 0.022,
    size: 0.16,
    color: 0xb9b3aa,
    orbit: 0.22,
    phase: 2.6,
    tilt: 0.12,
    parent: 11,
    spin: 0.12,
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
    ecc = 0,
  ) {
    const base = S * parent,
      angle = 0.88 + tilt,
      c = Math.cos(t),
      s = Math.sin(t),
      y = Math.cos(angle),
      z = Math.sin(angle);
    const e = Math.min(0.92, Math.max(0, ecc));
    const radius = e ? (d * (1 + e)) / (1 + e * Math.cos(t)) : d;
    const mu = bodies[parent].mass + m;
    const sma = e ? d / (1 - e) : d;
    const speed = radius
      ? ratio *
        (e
          ? Math.sqrt(Math.max(0, mu * (2 / radius - 1 / sma)))
          : Math.sqrt(mu / radius))
      : 0;
    const pos: V = [
      a[base] + radius * c,
      a[base + 1] + radius * s * y,
      a[base + 2] + radius * s * z,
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
      b.ecc ?? 0,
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
  // Inserting a hole or removing a captured body changes particle slots.
  let base = 0;
  while (base < a.length && (a[base + 19] !== 3 + b.parent || a[base + 3] <= 0))
    base += S;
  if (base === a.length) return p;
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
