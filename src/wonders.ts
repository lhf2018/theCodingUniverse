import { defaults, put, rng, S, type State, type V } from "./core";
import { BULGE } from "./stellar";

export const WORM = 14,
  WHITE = 15,
  LENS = 16,
  HALO = 17,
  WEB = 18,
  CLOUD = 19;
export const wonders = [
  {
    key: "wormhole",
    name: "双向虫洞",
    distance: 92,
    description: "两股星流穿过成对的空间入口。",
    tip: "科幻模型 · 青色和金色粒子从两端相向进入，穿越后保留速度。缩小入口，让一部分粒子从旁边掠过。",
  },
  {
    key: "whitehole",
    name: "白洞喷流",
    distance: 75,
    description: "白洞喷出物质，黑洞捕获后再次喷发。",
    tip: "科幻模型 · 左侧白洞持续喷发，右侧黑洞捕获的物质会从白洞重新出现。调节喷射角，看看有多少能被回收。",
  },
  {
    key: "lens",
    name: "引力透镜",
    distance: 78,
    description: "移动视角，让星系从双弧连成爱因斯坦环。",
    tip: "初始视角下，星系和前景透镜对齐。轻轻左右拖动让光环分裂，按 R 重新对齐。将透镜强度调到 0 查看原像。",
  },
  {
    key: "halo",
    name: "暗物质晕",
    distance: 108,
    description: "比较有无暗物质晕时的星盘转动。",
    tip: "星盘按含晕的圆轨道速度启动。关闭暗物质晕，观察外围恒星如何偏离原轨道。重启可恢复初态。",
  },
  {
    key: "web",
    name: "宇宙大尺度结构",
    distance: 119,
    description: "观察星系团、纤维与空洞逐渐显现。",
    tip: "示意模型 · 初始速度把稀疏物质带向纤维，再由引力聚集。运行约 6 秒后旋转视角，观察空洞与节点。",
  },
  {
    key: "nebula",
    name: "星云与恒星诞生",
    distance: 94,
    description: "彩色气体在密集区域凝聚成恒星。",
    tip: "冷气体团在引力下收缩。亮金色的光点是新生恒星。将成星阈值设为 0 可关闭成星。",
  },
];
export const isWonder = (p: number) => p >= WORM && p <= CLOUD;
export const usesOptics = (p: number) => p >= WORM && p <= LENS;
export const mouths: V[] = [
  [-15, 7, 0],
  [15, -7, 0],
];
export const source: V = [-17, 0, 0],
  sink: V = [17, 0, 0];
export const lensDepth = -32;
export const haloV2 = 18,
  haloCore2 = 36;
export const rCapture = 3.5;
export function validWonderRules(r: Partial<State["r"]>) {
  return (
    (r.throat === undefined || (r.throat >= 1 && r.throat <= 8)) &&
    (r.cone === undefined || (r.cone >= 5 && r.cone <= 70)) &&
    (r.lens === undefined || (r.lens >= 0 && r.lens <= 2)) &&
    (r.halo === undefined || (r.halo >= 0 && r.halo <= 2))
  );
}

// The white hole reuses captured particles, retaining their mass and identity.
function emit(a: Float32Array, i: number, angle: number, u: () => number) {
  const theta = u() * Math.PI * 2,
    spread = Math.sqrt(u()) * Math.tan((angle * Math.PI) / 180),
    y = spread * Math.cos(theta),
    z = spread * Math.sin(theta),
    vx = (3.1 + u() * 1.6) / Math.sqrt(1 + y * y + z * z);
  a.set([source[0] + 0.9, 0.9 * y, 0.9 * z], i);
  a.set([vx, y * vx, z * vx], i + 4);
  a[i + 14] = 0;
}

export function transit(w: State, a: Float32Array, i: number) {
  if (a[i + 19] || a[i + 3] <= 0) return;
  const x = a[i],
    y = a[i + 1],
    z = a[i + 2];
  if (w.preset === WHITE) {
    const d2 = (x - sink[0]) ** 2 + y * y + z * z;
    if (d2 < rCapture * rCapture || d2 > 100 ** 2) {
      if (d2 < rCapture * rCapture) w.transits = (w.transits ?? 0) + 1;
      emit(
        a,
        i,
        w.r.cone,
        rng(w.seed ^ Math.imul(a[i + 15], 2654435761) ^ w.tick),
      );
    }
    return;
  }
  const side = x < 0 ? 0 : 1,
    [cx, cy] = mouths[side],
    dx = x - cx,
    dy = y - cy,
    d2 = dx * dx + dy * dy + z * z;
  if (
    d2 < w.r.throat ** 2 &&
    dx * a[i + 4] + dy * a[i + 5] + z * a[i + 6] < 0
  ) {
    // Antipodal mapping places the outgoing particle just beyond the other rim.
    const k = (w.r.throat + 0.01) / Math.sqrt(d2);
    a.set([-cx - dx * k, -cy - dy * k, -z * k], i);
    w.transits = (w.transits ?? 0) + 1;
  } else if (Math.abs(x) > 48 && x * a[i + 4] > 0) {
    // Replenish both incident streams at the edges of the experiment.
    const dir = Math.sign(x);
    a[i] = -dir * 48;
    a[i + 1] = dir * 7 + (Math.abs(dy) % 4.5);
  }
}

// A seeded network of short filaments. Only the initial velocities encode
// its shape. Drag damps the converging flow, then self-gravity takes over.
function cosmicWeb(a: Float32Array, u: () => number) {
  const nodes: V[] = Array.from({ length: 72 }, () => [
    (u() - 0.5) * 78,
    (u() - 0.5) * 53,
    (u() - 0.5) * 32,
  ]);
  const edges: [V, V][] = [];
  for (const p of nodes) {
    const dist = (q: V) =>
      (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    for (const q of nodes
      .slice()
      .sort((b, c) => dist(b) - dist(c))
      .slice(1, 5))
      if (!edges.some(([x, y]) => x === q && y === p)) edges.push([p, q]);
  }
  const n = a.length / S;
  for (let j = 0; j < n; j++) {
    const [p, q] = edges[Math.floor(u() * edges.length)],
      t = u() ** 1.65,
      offset: V = [(u() - 0.5) * 18, (u() - 0.5) * 18, (u() - 0.5) * 18],
      pos = p.map(
        (x, k) => x + (q[k] - x) * t + offset[k] + (u() - 0.5) * 0.65,
      ) as V;
    put(
      a,
      j,
      j + 1,
      pos,
      offset.map((v) => -v * 0.62) as V,
      430 / n,
      t < 0.08 ? 0xffc889 : u() < 0.4 ? 0x9674ff : 0x54afff,
      0.03,
      0,
      0.38 + u() ** 5 * 1.7,
    );
  }
}

export function makeWonder(preset: number, n: number, seed: number): State {
  if (usesOptics(preset)) n = Math.min(n, preset === LENS ? 12000 : 5000);
  const a = new Float32Array(n * S),
    r = defaults(),
    u = rng(seed),
    noise = () => u() + u() + u() - 1.5;
  if (usesOptics(preset)) r.G = 0;
  if (preset === WEB) {
    r.drag = 0.62;
    r.soft = 0.85;
    cosmicWeb(a, u);
  } else if (preset === CLOUD) {
    r.drag = 0.12;
    r.soft = 1.25;
    r.forge = 1.4;
    const knots = Array.from({ length: 48 }, (_, j) => {
      const t = (j / 48) * Math.PI * 2,
        d = 13 + noise() * 10;
      return [
        d * Math.cos(t) * 1.35,
        d * Math.sin(t) * 0.72 + 7 * Math.cos(t),
        noise() * 13,
        2 + u() * 9,
      ];
    });
    for (let i = 0; i < n; i++) {
      const [cx, cy, cz, s] = knots[Math.floor(u() * knots.length)],
        x = cx + noise() * s,
        y = cy + noise() * s,
        z = cz + noise() * s,
        band = Math.sin(x * 0.15 + y * 0.23 + z * 0.18) + noise() * 0.35;
      put(
        a,
        i,
        i + 1,
        [x, y, z],
        [-y * 0.08 + noise() * 0.45, x * 0.08 + noise() * 0.45, noise() * 0.6],
        600 / n,
        band > 0.4 ? 0x36dfff : band < -0.3 ? 0xff4778 : 0x9c63ff,
        0.035,
        0,
        0.24 + u() ** 4 * 0.74,
      );
    }
  } else
    for (let i = 0; i < n; i++) {
      const theta = u() * Math.PI * 2;
      if (preset === WORM) {
        const sign = i % 2 ? 1 : -1,
          incoming = u() < 0.5,
          side = incoming ? -sign : sign,
          dx = 6 + u() * 42,
          spread = 1 + (dx - 6) * 0.025;
        put(
          a,
          i,
          i + 1,
          [
            side * (15 + dx * 0.78),
            -side * 7 + (incoming ? 2.5 : -2.5) + noise() * spread,
            noise() * 2,
          ],
          [sign * (7 + u() * 6), 0, 0],
          1 / n,
          sign > 0 ? 0x36ddff : 0xff8840,
          0.03,
          0,
          0.3 + u() ** 3,
        );
      } else if (preset === WHITE) {
        put(
          a,
          i,
          i + 1,
          source,
          [0, 0, 0],
          1 / n,
          u() < 0.5 ? 0x77bfff : 0xffe8c7,
          0.03,
          0,
          0.35 + u() ** 4,
        );
        const j = i * S;
        emit(a, j, r.cone, u);
        // Uniformly sample time along the infall, including the fast final arc.
        let x = a[j] - sink[0],
          y = a[j + 1],
          z = a[j + 2],
          vx = a[j + 4],
          vy = a[j + 5],
          vz = a[j + 6];
        for (let k = 1; k <= 128; k++) {
          const d2 = x * x + y * y + z * z;
          if (d2 < rCapture * rCapture) break;
          if (u() * k < 1) {
            a.set([x + sink[0], y, z], j);
            a.set([vx, vy, vz], j + 4);
          }
          const f = (1400 * 0.05) / (1 + d2) ** 1.5;
          vx -= x * f;
          vy -= y * f;
          vz -= z * f;
          x += vx * 0.05;
          y += vy * 0.05;
          z += vz * 0.05;
        }
      } else {
        const halo = preset === HALO;
        if (halo && !i) {
          put(
            a,
            0,
            1,
            [0, 0, 0],
            [0, 0, 0],
            260,
            0xffd997,
            0.75,
            0,
            1.2,
            BULGE,
          );
          continue;
        }
        const d = 0.12 + u() ** 1.24 * (halo ? 33 : 24),
          angle =
            u() < 0.3
              ? theta
              : (i % 2) * Math.PI + Math.log(d + 2) * 3.75 + noise() * 0.46,
          c = Math.cos(angle),
          s = Math.sin(angle),
          tilt = halo ? 0.63 : 0.28,
          cos = Math.cos(tilt),
          sin = Math.sin(tilt),
          h = noise() * (0.85 + 2 * Math.exp(-d / 3)),
          v =
            d *
            Math.sqrt(
              halo
                ? 260 / (d * d + r.soft ** 2) ** 1.5 +
                    haloV2 / (d * d + haloCore2)
                : 420 / (d * d + 4) ** 1.5,
            );
        put(
          a,
          i,
          i + 1,
          [
            d * c,
            d * s * cos - h * sin,
            d * s * sin + h * cos + (halo ? 0 : lensDepth),
          ],
          [-v * s, v * c * cos, v * c * sin],
          (halo ? 8 : 1) / n,
          d < 3
            ? 0xffc184
            : u() < 0.2
              ? 0xff9f74
              : u() < 0.5
                ? 0x589fff
                : 0x989aff,
          0.03,
          0,
          0.36 + u() ** 5 * 1.8,
        );
      }
    }
  return {
    data: a,
    r,
    tick: 0,
    preset,
    seed,
    next: n + 1,
    hits: 0,
    transits: 0,
  };
}
