import { SYSTEM, design, bodies } from "./system";
import { isWonder, makeWonder, wonders } from "./wonders";
import { palette, defaults, put, rng, S, type State, type V } from "./core";
import { DWARF, GIANT, NEUTRON, PULSAR } from "./stellar";
export const names = [
  "星系碰撞",
  "双星系统",
  "宇宙大爆炸",
  "黑洞吸积盘",
  "三体问题",
  "粒子生命",
  "反引力宇宙",
  "宇宙坍缩",
  "环形世界",
  "未知宇宙",
  "太阳系",
  "致密天体",
  "双黑洞并合",
  "潮汐撕裂",
  ...wonders.map(w=>w.name),
];
export const descriptions = [
  "两座旋转星盘与各自的矮伴星系，观察潮汐与物质交换。",
  "等质量恒星绕共同质心公转，外围分布低质量伴星。",
  "高密度热云以不均匀初速度膨胀。",
  "观察气体绕行、螺旋内落和黑洞质量增长。",
  "三个等质量天体的八字轨道，可选择混沌初值。",
  "六种粒子按有向关系产生局部结构。",
  "长程斥力使非均匀球体膨胀。",
  "低速球状云受自身引力坍缩。",
  "多层薄环以近似圆轨道速度旋转。",
  "由种子决定质量、分布和作用矩阵。",
  "太阳、行星、卫星、矮行星、彗星，以及小行星带和柯伊伯带。",
  "红巨星、白矮星、中子星和脉冲星，周围有稀薄星场。",
  "两颗黑洞互相绕转并逐渐靠近，最终并合。",
  "行星和恒星靠近黑洞，被潮汐拉长并撕成两股碎片流。",
  ...wonders.map(w=>w.description),
];
export const distances = [122, 100, 76, 96, 5, 125, 84, 103, 112, 116, 138, 72, 64, 92, ...wonders.map(w=>w.distance)];
export function create(
  preset = 0,
  n = 20000,
  seed = 41027,
  chaos = false,
): State {
  if(isWonder(preset)) return makeWonder(preset,n,seed);
  if (preset === 4) n = 3;
  if (preset === 11 || preset === 12) n = Math.min(n, 2800);
  if (preset === 13) n = Math.max(4, Math.min(n, 2800));
  if (preset === SYSTEM) n = Math.max(bodies.length, n);
  const a = new Float32Array(n * S),
    r = defaults(),
    u = rng(seed),
    noise = () => u() + u() + u() - 1.5,
    tau = Math.PI * 2;
  if (preset === SYSTEM) {
    r.soft = 0.04;
    design(a, u);
  } else if (preset === 0) {
    for (let k = 0; k < 2; k++) {
      const sign = k ? 1 : -1,
        M = k ? 480 : 720,
        drift: V = [-sign * 0.64, sign * 0.48, sign * 0.14];
      const center: V = [sign * 22, -sign * 9, sign * 2];
      const angle = k ? 0.55 : 0.39,
        tilt = k ? -0.49 : 0.63,
        ca = Math.cos(angle),
        sa = Math.sin(angle);
      function rotate(x: number, y: number, z: number): V {
        let Y = y * tilt + z * Math.sqrt(1 - tilt * tilt);
        return [
          ca * x - sa * Y,
          sa * x + ca * Y,
          y * Math.sqrt(1 - tilt * tilt) - z * tilt,
        ];
      }
      put(a, k, k + 1, center, drift, M, k ? 0xffc48d : 0x98cfff, 1, 0, 2, 1);
      const dwarf = n >= 128,
        mass = k ? 32 : 45;
      // Dwarf galaxies have independent stellar populations and bulk velocities.
      const sx = sign * 13,
        sy = sign * 29,
        sz = sign * 7;
      const dist = Math.hypot(sx, sy, sz),
        omega = Math.sqrt(M / dist ** 3);
      const satellite: V = [center[0] + sx, center[1] + sy, center[2] + sz];
      const bulk: V = [drift[0] - sy * omega, drift[1] + sx * omega, drift[2]];
      if (dwarf)
        put(
          a,
          2 + k,
          k + 3,
          satellite,
          bulk,
          mass,
          k ? 0x97c1ff : 0xffcd9a,
          0.48,
          k,
          0.48,
          1,
        );
      for (let i = (dwarf ? 4 : 2) + k; i < n; i += 2) {
        if (dwarf && i < n * 0.064) {
          const d = 0.2 + u() ** 1.5 * 7.5,
            t = u() * tau,
            C = Math.cos(t),
            L = Math.sin(t);
          const v = Math.sqrt((mass * d * d) / (d * d + r.soft ** 2) ** 1.5);
          const p = rotate(d * C, d * L, noise() * 2),
            vel = rotate(-v * L, v * C, noise() * 0.48);
          put(
            a,
            i,
            i + 1,
            p.map((x, j) => x + satellite[j]) as V,
            vel.map((x, j) => x + bulk[j]) as V,
            120 / n,
            k ? 0xaecaff : 0xffc899,
            0.03,
            k,
            0.31 + u() ** 5 * 1.5,
          );
          continue;
        }
        let d = (k ? 26 : 32) * Math.pow(u(), 1.26) + 0.12;
        let arm = u() < 0.64,
          theta = arm
            ? Math.PI * (u() < 0.5 ? 1 : 0) +
              Math.log(d + 3) * 3.85 +
              noise() * 0.55 +
              k
            : u() * tau;
        let c = Math.cos(theta),
          s = Math.sin(theta),
          h = noise() * (1.65 + 5 * Math.exp(-d / 3)) * (u() < 0.94 ? 1 : 3);
        let speed =
          Math.sqrt((M * d * d) / Math.pow(d * d + r.soft * r.soft, 1.5)) *
          (1 + noise() * 0.085);
        let [x, y, z] = rotate(c * d, s * d, h),
          [vx, vy, vz] = rotate(-s * speed, c * speed, noise() * 0.36);
        let color = k
          ? u() < 0.3
            ? 0xffcb9e
            : 0xff792c
          : u() < 0.35
            ? 0xaddfff
            : 0x3687ff;
        if (d < 3 || u() < 0.08) color = k ? 0xffe8cc : 0xd2eaff;
        put(
          a,
          i,
          i + 1,
          [x + center[0], y + center[1], z + center[2]],
          [vx + drift[0], vy + drift[1], vz + drift[2]],
          120 / n,
          color,
          0.035,
          k,
          0.38 + u() ** 6 * 2.2,
        );
      }
    }
  } else if (preset === 1) {
    r.soft = 0.2;
    for (let i = 0; i < n; i++) {
      let t = i < 2 ? i * Math.PI : u() * tau,
        d = i < 2 ? 10 : 24 + u() * 11,
        v =
          i < 2
            ? Math.sqrt((400 * 20 * 10) / (400 + 0.04) ** 1.5)
            : Math.sqrt(800 / d);
      put(
        a,
        i,
        i + 1,
        [d * Math.cos(t), d * Math.sin(t), i < 2 ? 0 : noise() * 3],
        [-v * Math.sin(t), v * Math.cos(t), 0],
        i < 2 ? 400 : 0.01 / n,
        i % 2 ? 0xffa054 : 0x72beff,
        i < 2 ? 1 : 0.04,
        0,
        1,
        i < 2 ? 1 : 0,
      );
    }
  } else if (preset === 11) {
    r.soft = 0.35;
    put(a, 0, 1, [-16, 2, 0], [0.1, 0.42, 0], 86, 0xff6a32, 3.6, 0, 1.6, GIANT);
    put(a, 1, 2, [8, -6, 1], [-0.2, -0.3, 0], 18, 0xf4f7ff, 0.32, 0, 2.4, DWARF);
    put(a, 2, 3, [14, 9, -2], [0.15, -0.55, 0.05], 28, 0xc5e7ff, 0.22, 0, 3.1, NEUTRON);
    put(a, 3, 4, [-4, 12, 2], [-0.48, 0.1, 0], 26, 0xd7f3ff, 0.24, 0, 3.4, PULSAR);
    for (let i = 4; i < n; i++) {
      const t = u() * tau,
        d = 2.4 + u() * 26,
        speed = Math.sqrt(150 / d) * (0.82 + 0.16 * u());
      put(
        a,
        i,
        i + 1,
        [Math.cos(t) * d, Math.sin(t) * d * 0.42, (u() - 0.5) * 3.2],
        [-Math.sin(t) * speed, Math.cos(t) * speed * 0.42, 0],
        8 / n,
        u() < 0.5 ? 0xffd2a1 : 0x9ecbff,
        0.035,
        0,
        0.7 + u(),
      );
    }
  } else if (preset === 12) {
    r.soft = 0.25;
    const m1 = 520,
      m2 = 380,
      sep = 9,
      vrel = Math.sqrt((m1 + m2) / sep);
    put(
      a,
      0,
      1,
      [(-sep * m2) / (m1 + m2), 0, 0],
      [0, (vrel * m2) / (m1 + m2), 0],
      m1,
      0xffaa64,
      2.3,
      0,
      1,
      2,
    );
    put(
      a,
      1,
      2,
      [(sep * m1) / (m1 + m2), 0, 0],
      [0, (-vrel * m1) / (m1 + m2), 0],
      m2,
      0xffc48d,
      2.05,
      0,
      1,
      2,
    );
    for (let i = 2; i < n; i++) {
      const t = u() * tau,
        d = 3 + u() * 22,
        speed = Math.sqrt((m1 + m2) / d) * (0.72 + 0.2 * u());
      put(
        a,
        i,
        i + 1,
        [Math.cos(t) * d, Math.sin(t) * d * 0.35, (u() - 0.5) * 1.4],
        [-Math.sin(t) * speed, Math.cos(t) * speed * 0.35, 0],
        10 / n,
        u() < 0.6 ? 0xff8a3a : 0xffe0b0,
        0.03,
        0,
        0.8 + u(),
      );
    }
  } else if (preset === 13) {
    r.soft = 0.3;
    r.forge = 0;
    put(a, 0, 1, [0, 0, 0], [0, 0, 0], 900, 0xffaa64, 2, 0, 1, 2);
    // Earth-like planet on an inbound path, outside its tidal radius.
    put(a, 1, 2, [42, 14, 1], [-3.6, 2.4, 0.1], 0.72, 0x3a7bd5, 0.42, 0, 1, 6);
    // A star approaching from the other side.
    put(a, 2, 3, [-46, -19, -1], [2.6, -0.5, 0], 20, 0xffc47a, 1.15, 0, 1.4, 1);
    // A rocky planet following a wider arc.
    put(a, 3, 4, [16, -48, 3], [1.8, 3.2, -0.2], 0.04, 0xc1440e, 0.38, 0, 1, 7);
    for (let i = 4; i < n; i++) {
      const t = u() * tau,
        d = 4 + u() * 24,
        speed = Math.sqrt(900 / d) * (0.7 + 0.2 * u());
      put(
        a,
        i,
        i + 1,
        [Math.cos(t) * d, Math.sin(t) * d * 0.45, Math.sin(t) * d * 0.28 + (u() - 0.5) * 0.8],
        [-Math.sin(t) * speed, Math.cos(t) * speed * 0.45, Math.cos(t) * speed * 0.28],
        6 / n,
        u() < 0.6 ? 0xff8a3a : 0xffe0b0,
        0.03,
        0,
        0.55 + u() * 0.8,
      );
    }
  } else if (preset === 4) {
    r.soft = 0.001;
    r.limit = 0;
    // rotate the standard planar figure-eight initial state into the XY plane
    for (let i = 0; i < 3; i++) {
      const d = i - 1,
        f = i === 1 ? -2 : 1;
      if (chaos) {
        put(
          a,
          i,
          i + 1,
          [noise() * 1.4, noise() * 1.4, noise()],
          [noise(), noise(), noise()],
          0.5 + u(),
          palette[i],
          0.03,
          i,
          2,
        );
        continue;
      }
      put(
        a,
        i,
        i + 1,
        [d * 0.97000436, -d * 0.24308753, 0],
        [f * 0.466203685, f * 0.43236573, 0],
        1,
        palette[i],
        0.03,
        i,
        2,
      );
    }
  } else {
    const life = preset === 5 || preset === 9,
      bh = preset === 3,
      ring = preset === 8;
    if (life) {
      r.life = preset === 5 ? 9 : 2 + u() * 9;
      r.matrix = preset === 5 ? lifeMatrix() : r.matrix.map(() => u() * 2 - 1);
      r.G = 0;
      r.drag = preset === 5 ? 2 : 1 + u() * 2;
      r.bound = 2;
      r.size = 32;
      r.reach = Math.min(16, 4 * Math.cbrt(20000 / n));
      if (preset === 9) r.fy = noise();
    }
    if (bh) {
      r.soft = 0.55;
      r.drag = 0.005;
    }
    if (preset === 6) r.G = -1.3;
    if (preset === 7) r.soft = 2.6;
    if (preset === 2) r.G = 0.28;
    const scale = 4 + u() * 20;
    for (let i = 0; i < n; i++) {
      let t = u() * tau,
        x = Math.cos(t),
        y = Math.sin(t),
        z = 2 * u() - 1,
        b = Math.sqrt(1 - z * z),
        type = Math.floor(u() * 6);
      if (life) {
        let p: V =
          preset === 5
            ? [u() * 60 - 30, u() * 60 - 30, u() * 42 - 21]
            : [noise() * scale, noise() * scale, noise() * scale];
        put(
          a,
          i,
          i + 1,
          p,
          [noise(), noise(), noise()],
          0.5 + u(),
          palette[type],
          0.08,
          type,
          1,
        );
      } else if (ring || bh) {
        if (!i) {
          put(
            a,
            0,
            1,
            [0, 0, 0],
            [0, 0, 0],
            900,
            0xffaa64,
            bh ? 2 : 1,
            0,
            1,
            bh ? 2 : 1,
          );
          continue;
        }
        let d = ring
            ? 11 + Math.floor(4 * u()) * 6 + noise() * 1.6
            : 3.5 + 27 * u(),
          v = Math.sqrt(900 / d) * (ring ? 1 : 0.78 + 0.22 * u()),
          h = noise() * (ring ? 0.3 : 1);
        if (bh && u() < 0.58) {
          const arm = ((i % 3) * tau) / 3 + Math.log(d) * 2.55 + noise() * 0.64;
          x = Math.cos(arm);
          y = Math.sin(arm);
        }
        put(
          a,
          i,
          i + 1,
          [x * d, y * d * 0.55 + h, y * d * 0.835],
          [-y * v, x * v * 0.55, x * v * 0.835],
          15 / n,
          ring ? palette[Math.floor(d / 6)] : u() < 0.69 ? 0xff6421 : 0xffd79e,
          0.04,
          0,
          bh ? 0.25 + u() ** 4 * 1.7 : 1,
        );
      } else {
        let d =
            preset === 2 ? u() * 2 : Math.cbrt(u()) * (preset === 7 ? 32 : 19),
          v = preset === 2 ? 6 + u() * 15 : preset === 6 ? 0.5 : 0;
        put(
          a,
          i,
          i + 1,
          [x * b * d, y * b * d, z * d],
          [x * b * v + noise(), y * b * v + noise(), z * v + noise()],
          (preset === 7 ? 6000 : 900) / n,
          palette[type],
          0.04,
          type,
          0.45 + u(),
        );
      }
    }
  }
  if (preset !== SYSTEM && preset !== 4 && preset !== 5 && preset !== 13) r.forge = 0.55;
  return { data: a, r, tick: 0, preset, seed, next: n + 1, hits: 0 };
}
export function lifeMatrix() {
  return [
    0.5, 0.85, -0.2, 0.1, -0.5, 0, -0.8, 0.3, 0.5, -0.3, -0.6, 0.4, 0, 0.2, 0.9,
    -0.6, -0.3, 0.2, 0.1, -0.6, 0.9, 0.2, 0.1, 0.3, -0.8, -0.6, -0.7, -0.5, 0.6,
    -0.3, 0.5, 0, -0.2, 0.2, 0.7, 0.4,
  ];
}
