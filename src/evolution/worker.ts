import { S, rng, type Rules } from "../core";
import { create } from "../presets";
import { advance } from "../physics";
import type { Result } from "./library";
self.onmessage = ({ data }) => {
  let pool: Result[] = data.pool,
    seed = data.seed;
  const u = rng(seed);
  for (let trial = 0; trial < 24; trial++) {
    const id = Math.floor(u() * 1e9),
      w = create(5, 240, id),
      r = w.r;
    const parent = () => pool[Math.floor(u() * pool.length)]?.r;
    const a = parent(),
      b = parent();
    function gene(
      a: number | undefined,
      b: number | undefined,
      min: number,
      max: number,
    ) {
      const v = u() < 0.5 ? a : b;
      return v === undefined || u() < 0.17
        ? min + u() * (max - min)
        : Math.max(min, Math.min(max, v + (u() - 0.5) * 0.26 * (max - min)));
    }
    r.matrix = r.matrix.map((_, i) => gene(a?.matrix[i], b?.matrix[i], -1, 1));
    r.life = gene(a?.life, b?.life, 4, 22);
    r.drag = gene(a?.drag, b?.drag, 0.6, 3);
    r.reach = gene(a?.reach, b?.reach, 9, 18);
    let previous = 0,
      change = 0,
      active = 0,
      diversity = 0,
      motion = 0,
      groups = 0,
      complexity = 0;
    try {
      for (let t = 0; t < 5; t++) {
        advance(w, 60);
        let cells = new Map<number, number>(),
          v = 0;
        for (let j = 0; j < w.data.length; j += S) {
          let x = w.data[j],
            y = w.data[j + 1],
            z = w.data[j + 2];
          if (!Number.isFinite(x + y + z) || Math.hypot(x, y, z) > 80)
            throw Error();
          let k =
            Math.floor(x / 9) * 10000 +
            Math.floor(y / 9) * 100 +
            Math.floor(z / 9);
          cells.set(k, (cells.get(k) || 0) + 1);
          v += Math.hypot(w.data[j + 4], w.data[j + 5], w.data[j + 6]);
        }
        if (cells.size < 4 || v < 3) throw Error();
        const counts = Array.from(cells.values());
        groups = counts.filter((x) => x >= 4).length;
        complexity += new Set(counts).size / 5;
        change += t ? Math.abs(groups - previous) : 0;
        previous = groups;
        diversity +=
          -counts.reduce((s, n) => s + (n / 240) * Math.log(n / 240), 0) / 5;
        motion += Math.min(1, v / 1500) / 5;
        active++;
      }
      const novelty = Math.min(
        1,
        ...pool.map((p) =>
          Math.sqrt(
            p.r.matrix.reduce((s, v, i) => s + (v - r.matrix[i]) ** 2, 0) / 36,
          ),
        ),
      );
      let score =
        complexity * 3 +
        groups * 0.6 +
        diversity * 3 +
        motion * 14 +
        active * 2 +
        10 / (1 + change * 0.1) +
        novelty * 20;
      if (novelty > 0.22 && Number.isFinite(score)) {
        pool.push({ score, seed: id, r, groups, change, motion, novelty });
        pool.sort((a, b) => b.score - a.score);
        pool.length = Math.min(pool.length, 10);
      }
    } catch {
      /* reject unstable candidates */
    }
    self.postMessage({ pool, trial: trial + 1 });
  }
};
