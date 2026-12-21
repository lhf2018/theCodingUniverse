import { dt, put, S, type State, type V } from "./core";
import { starIndices } from "./system";

// Kind codes live in color.w. 0 is ordinary matter, 1 a star, 2 a black hole,
// 3–26 the solar-system bodies. Compact remnants use the next free codes.
export const GIANT = 27;
export const DWARF = 28;
export const NEUTRON = 29;
export const PULSAR = 30;
export const BULGE = 31;

export const stellarNames: Record<number, string> = {
  1: "恒星",
  2: "黑洞",
  [GIANT]: "红巨星",
  [DWARF]: "白矮星",
  [NEUTRON]: "中子星",
  [PULSAR]: "脉冲星",
  [BULGE]: "星系核球",
};

export function isStar(kind: number) {
  return kind === 1 || kind === GIANT;
}
// Stars, red giants and the solar-system bodies can be pulled apart by tides.
export function canTear(kind: number) {
  return isStar(kind) || (kind >= 3 && kind <= 26);
}
// Negative age marks a short-lived trail. The simulation advances it back to zero.
export const DEBRIS_AGE = -16;
export const FLASH_SECONDS = 1.2;
export function isDebris(a: Float32Array, i: number) {
  return a[i + 19] === 0 && a[i + 14] < 0 && a[i + 3] > 0;
}
export function isRemnant(kind: number) {
  return kind === DWARF || kind === NEUTRON || kind === PULSAR;
}
export function drawnAsParticle(kind: number) {
  return kind < 2 || kind >= GIANT;
}
export function stellarLabel(kind: number) {
  return stellarNames[kind] ?? "";
}

function paint(a: Float32Array, i: number, color: number, temp: number, radius: number) {
  a[i + 7] = radius;
  a[i + 13] = temp;
  a[i + 16] = ((color >> 16) & 255) / 255;
  a[i + 17] = ((color >> 8) & 255) / 255;
  a[i + 18] = (color & 255) / 255;
}

// Compressed lifetimes so a collision or binary can show the whole path
// within about half a minute of simulation time.
export function evolveStar(a: Float32Array, i: number) {
  const kind = a[i + 19],
    mass = a[i + 3],
    age = a[i + 14];
  if (mass <= 0 || (kind !== 1 && kind !== GIANT)) return;
  const heavy = mass >= 50,
    mid = mass >= 8;
  const giantAt = heavy ? 10 : mid ? 16 : 24;
  const endAt = heavy ? 20 : mid ? 30 : 40;
  if (kind === 1 && age >= giantAt && (mid || mass >= 2)) {
    a[i + 19] = GIANT;
    paint(a, i, 0xff6a32, 1.7, Math.max(a[i + 7] * 3.4, heavy ? 4.2 : 2.6));
  }
  if (a[i + 19] === GIANT && age >= endAt) {
    if (mid) return;
    if (heavy) {
      const spin = Math.hypot(a[i + 4], a[i + 5], a[i + 6]);
      a[i + 19] = spin > 0.35 || (a[i + 15] & 1) === 0 ? PULSAR : NEUTRON;
      paint(a, i, 0xd7f3ff, 3.4, 0.22);
    } else if (mid) {
      a[i + 19] = NEUTRON;
      paint(a, i, 0xc5e7ff, 3.1, 0.2);
    } else {
      a[i + 19] = DWARF;
      paint(a, i, 0xf4f7ff, 2.4, 0.28);
    }
  }
}

export function rocheRadius(
  holeMass: number,
  holeR: number,
  starMass: number,
  bodyR = 0,
  planet = false,
) {
  const scale = planet && bodyR > 0 ? bodyR : holeR;
  return scale * 2.8 * Math.cbrt(Math.max(holeMass, 1) / Math.max(starMass, planet ? 0.01 : 0.4));
}

export function tideAccel(
  dx: number,
  dy: number,
  dz: number,
  holeMass: number,
  holeR: number,
  starMass: number,
  G: number,
  bodyR = 0,
  planet = false,
): V {
  const dist = Math.hypot(dx, dy, dz) || 1e-6;
  const rt = rocheRadius(holeMass, holeR, starMass, bodyR, planet);
  if (dist > rt * 1.85) return [0, 0, 0];
  const q = Math.min(2.4, (rt / dist) ** 3);
  const k = (G * holeMass * 0.045 * q) / dist;
  return [(dx / dist) * k, (dy / dist) * k, (dz / dist) * k];
}

// Both i and the entries in holes are float offsets. Use the same source for
// deformation and breakup, even when two holes have different masses.
export function tidalSource(w: State, i: number, holes: number[]) {
  const a = w.data;
  const kind = a[i + 19];
  if (w.r.G <= 0 || w.r.formula || !canTear(kind) || a[i + 3] <= 0 ||
      (isStar(kind) && a[i + 3] < 1)) return;
  if (w.r.fields.some(f => f.kind === "freeze" &&
      Math.hypot(a[i] - f.p[0], a[i+1] - f.p[1], a[i+2] - f.p[2]) < f.r)) return;
  let hole = -1, ratio = 2.1, distance = 0;
  for (const h of holes) {
    const d = Math.hypot(a[h] - a[i], a[h+1] - a[i+1], a[h+2] - a[i+2]);
    if (d < a[h + 7] || !d) return;
    if (w.r.range > 0 && d > w.r.range) continue;
    const rt = rocheRadius(a[h + 3], a[h + 7], a[i + 3], a[i + 7], !isStar(kind));
    if (d / rt < ratio) {
      ratio = d / rt;
      distance = d;
      hole = h;
    }
  }
  if (hole >= 0) return { hole, ratio, distance };
}

export function disruptions(w: State, stars = starIndices(w.data)) {
  const holes = stars
    .map(j => j * S)
    .filter(i => w.data[i + 19] === 2 && w.data[i + 3] > 0);
  const born: {i: number; hole: number; distance: number}[] = [];
  if (!holes.length) return born;
  for (const j of stars) {
    const i = j * S;
    const source = tidalSource(w, i, holes);
    if (source && source.ratio <= 1)
      born.push({ i, hole: source.hole, distance: source.distance });
  }
  return born;
}

export function disrupt(w: State, born = disruptions(w)) {
  if (!born.length) return 0;
  const a = w.data;
  w.ruptures = (w.ruptures ?? []).filter(e => (w.tick - e.tick) * dt < FLASH_SECONDS);
  const shards = 110;
  const next = new Float32Array(a.length + born.length * (shards - 1) * S);
  next.set(a);
  let slot = a.length / S;
  for (const { i, hole, distance: best } of born) {
    const px = a[i],
      py = a[i + 1],
      pz = a[i + 2];
    w.ruptures.push({tick: w.tick, position: [px, py, pz]});
    const hx = (a[hole] - px) / best,
      hy = (a[hole + 1] - py) / best,
      hz = (a[hole + 2] - pz) / best;
    // Tangential direction in the orbital plane, so the stream bends around the hole.
    let tx = a[i + 4] - a[hole + 4],
      ty = a[i + 5] - a[hole + 5],
      tz = a[i + 6] - a[hole + 6];
    const along = tx * hx + ty * hy + tz * hz;
    tx -= hx * along;
    ty -= hy * along;
    tz -= hz * along;
    let tl = Math.hypot(tx, ty, tz);
    if (tl < 1e-4) {
      tx = Math.abs(hz) < 0.9 ? -hy : hz;
      ty = Math.abs(hz) < 0.9 ? hx : 0;
      tz = Math.abs(hz) < 0.9 ? 0 : -hx;
      tl = Math.hypot(tx, ty, tz);
    }
    tx /= tl;
    ty /= tl;
    tz /= tl;
    let bx = hy * tz - hz * ty,
      by = hz * tx - hx * tz,
      bz = hx * ty - hy * tx;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    const planet = a[i + 19] >= 3 && a[i + 19] <= 26;
    const reach = Math.min(best * 0.65,
      Math.max(a[i + 7] * (planet ? 5 : 2.4), 1.8) + Math.min(best * 0.22, 5));
    const cr = Math.round(a[i + 16] * 255),
      cg = Math.round(a[i + 17] * 255),
      cb = Math.round(a[i + 18] * 255);
    const base = (cr << 16) | (cg << 8) | cb;
    // Equal and opposite pairs preserve both the centre of mass and momentum.
    // Keep the original ID close to the centre for cameras following the body.
    const pairs = Array.from({length: shards / 2}, (_, s) =>
      s % 11 === 0 ? 2.6 : s % 4 === 0 ? 1.35 : 0.75);
    const massSum = 2 * pairs.reduce((sum, v) => sum + v, 0);
    pairs.forEach((weight, s) => {
      const u = (2 * s + 1) / (shards - 1);
      const jitter = Math.sin(s * 12.9898 + a[i + 15]) * 0.5;
      const side = Math.cos(s * 78.233 + a[i + 15] * 0.37);
      const bend = u * u * reach * 0.28;
      const width = (0.3 + 0.65 * (1 - Math.abs(u))) * Math.max(a[i + 7], 0.35);
      const dx = hx * u * reach + tx * (bend + side * width) + bx * jitter * width,
        dy = hy * u * reach + ty * (bend + side * width) + by * jitter * width,
        dz = hz * u * reach + tz * (bend + side * width) + bz * jitter * width;
      const radial = u * (1.1 + Math.min(2.2, best * 0.04));
      const swirl = u * 0.55 + side * 0.12;
      const hot = planet
        ? s % 5 === 0
          ? 0xffc27a
          : s % 3 === 0
            ? 0xff8a4a
            : base
        : s % 3 === 0
          ? 0xfff0c8
          : s % 2
            ? 0xffb15a
            : 0xff7a32;
      const radius = s % 11 === 0 ? Math.max(0.07, Math.min(0.16, a[i + 7] * 0.12))
        : 0.035 + Math.abs(jitter) * 0.018;
      for (const sign of [1, -1]) {
        const original = s === 0 && sign === 1;
        const dest = original ? i : slot++ * S;
        put(next, dest / S, original ? a[i + 15] : w.next++,
          [px + sign * dx, py + sign * dy, pz + sign * dz],
          [a[i+4] + sign * (hx * radial + tx * swirl),
           a[i+5] + sign * (hy * radial + ty * swirl),
           a[i+6] + sign * (hz * radial + tz * swirl)],
          a[i+3] * weight / massSum, hot, radius, a[i+11], planet ? 1.15 : 1.55);
        next[dest + 12] = a[i+12] * weight / massSum;
        next[dest + 14] = DEBRIS_AGE;
      }
    });
  }
  w.ruptures = w.ruptures.slice(-32);
  w.data = next;
  return born.length;
}

export function burst(w: State) {
  const a = w.data;
  const dying: number[] = [];
  for (let i = 0; i < a.length; i += S) {
    if (a[i + 19] !== GIANT || a[i + 3] < 8) continue;
    const endAt = a[i + 3] >= 50 ? 20 : 30;
    if (a[i + 14] >= endAt) dying.push(i);
  }
  if (!dying.length) return 0;
  const chosen = dying.slice(0, 2);
  const shards = 24;
  const next = new Float32Array(a.length + chosen.length * shards * S);
  next.set(a);
  let slot = a.length / S;
  for (const i of chosen) {
    const mass = a[i + 3];
    const remnant = mass * 0.34;
    const px = a[i],
      py = a[i + 1],
      pz = a[i + 2];
    const vx = a[i + 4],
      vy = a[i + 5],
      vz = a[i + 6];
    const hole = mass >= 50;
    const spin = Math.hypot(vx, vy, vz);
    const kind = hole ? 2 : spin > 0.35 || (a[i + 15] & 1) === 0 ? PULSAR : NEUTRON;
    put(
      next,
      i / S,
      a[i + 15],
      [px, py, pz],
      [vx, vy, vz],
      remnant,
      hole ? 0xff9042 : 0xd7f3ff,
      hole ? 1.15 : 0.22,
      0,
      hole ? 0.2 : 3.3,
      kind,
    );
    const eject = (mass - remnant) / shards;
    for (let s = 0; s < shards; s++) {
      const z = (s + 0.5) / (shards / 2) - 1;
      const t = s * 2.39996;
      const d = Math.sqrt(Math.max(0, 1 - z * z));
      const dir: V = [d * Math.cos(t), d * Math.sin(t), z];
      put(
        next,
        slot++,
        w.next++,
        [px + dir[0] * 0.35, py + dir[1] * 0.35, pz + dir[2] * 0.35],
        [vx + dir[0] * 14, vy + dir[1] * 14, vz + dir[2] * 14],
        eject,
        s % 2 ? 0xffb15a : 0xffe1b0,
        0.05,
        0,
        2.2,
        0,
      );
    }
    for (let j = 0; j < a.length; j += S) {
      if (j === i || a[j + 3] <= 0) continue;
      const dx = a[j] - px,
        dy = a[j + 1] - py,
        dz = a[j + 2] - pz;
      const dist = Math.hypot(dx, dy, dz);
      if (!dist || dist > 8) continue;
      const kick = (6 * (1 - dist / 8)) / dist;
      next[j + 4] += dx * kick;
      next[j + 5] += dy * kick;
      next[j + 6] += dz * kick;
    }
  }
  w.data = next;
  return chosen.length;
}

export function forge(w: State) {
  const gain = w.r.forge ?? 0;
  if (gain <= 0) return 0;
  const a = w.data;
  const n = a.length / S;
  const cell = 1.8;
  const key = (x: number, y: number, z: number) =>
    x + 4096 * y + 16777216 * z;
  let table = 1024;
  while (table < Math.max(1024, n * 2)) table *= 2;
  const mask = table - 1;
  const heads = new Int32Array(table).fill(-1);
  const tails = new Int32Array(table).fill(-1);
  const keys = new Int32Array(table);
  const next = new Int32Array(n).fill(-1);
  const used = new Uint8Array(n);
  const cand = new Uint8Array(n);
  const locate = (id: number) => {
    let slot = (id ^ (id >>> 16)) & mask;
    for (let step = 0; step <= mask; step++) {
      if (heads[slot] < 0 || keys[slot] === id) return slot;
      slot = (slot + 1) & mask;
    }
    return -1;
  };
  for (let p = 0, i = 0; i < a.length; i += S, p++) {
    if (a[i + 19] !== 0 || a[i + 3] <= 0 || a[i + 13] > 1.15 || a[i + 14] < 0.8)
      continue;
    cand[p] = 1;
    const id = key(
      Math.floor(a[i] / cell),
      Math.floor(a[i + 1] / cell),
      Math.floor(a[i + 2] / cell),
    );
    const slot = locate(id);
    if (slot < 0) continue;
    if (heads[slot] < 0) {
      heads[slot] = tails[slot] = p;
      keys[slot] = id;
    } else {
      next[tails[slot]] = p;
      tails[slot] = p;
    }
  }
  const group = new Int32Array(n);
  const nearby = new Map<number, Int32Array>();
  const cellX = new Int32Array(n);
  const cellY = new Int32Array(n);
  const cellZ = new Int32Array(n);
  for (let p = 0, i = 0; i < a.length; i += S, p++) {
    if (!cand[p]) continue;
    cellX[p] = Math.floor(a[i] / cell);
    cellY[p] = Math.floor(a[i + 1] / cell);
    cellZ[p] = Math.floor(a[i + 2] / cell);
  }
  let made = 0;
  for (let p = 0; p < n && made < 2; p++) {
    if (!cand[p] || used[p]) continue;
    const i = p * S;
    const cx = cellX[p],
      cy = cellY[p],
      cz = cellZ[p];
    const cellKey = key(cx, cy, cz);
    let neighbors = nearby.get(cellKey);
    if (!neighbors) {
      const collected: number[] = [];
      for (let oz = -1; oz <= 1; oz++)
        for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) {
            const slot = locate(key(cx + ox, cy + oy, cz + oz));
            let q = slot < 0 ? -1 : heads[slot];
            while (q >= 0) {
              collected.push(q);
              q = next[q];
            }
          }
      neighbors = Int32Array.from(collected);
      nearby.set(cellKey, neighbors);
    }
    if (neighbors.length < 18) continue;
    let glen = 0;
    let mass = 0,
      vx = 0,
      vy = 0,
      vz = 0;
    const reach = cell * cell;
    for (let k = 0; k < neighbors.length; k++) {
      const q = neighbors[k];
      if (used[q]) continue;
      const j = q * S;
      const dx = a[j] - a[i],
        dy = a[j + 1] - a[i + 1],
        dz = a[j + 2] - a[i + 2];
      if (dx * dx + dy * dy + dz * dz <= reach) {
        group[glen++] = j;
        mass += a[j + 3];
        vx += a[j + 4] * a[j + 3];
        vy += a[j + 5] * a[j + 3];
        vz += a[j + 6] * a[j + 3];
      }
    }
    if (glen < 18 || mass < 8 * gain) continue;
    const speed = Math.hypot(vx, vy, vz) / mass;
    if (speed > 3.2) continue;
    for (let g = 0; g < glen; g++) used[group[g] / S] = 1;
    const star = group[0];
    for (let g = 1; g < glen; g++) a[group[g] + 3] = 0;
    a[star + 3] = mass;
    a[star + 4] = vx / mass;
    a[star + 5] = vy / mass;
    a[star + 6] = vz / mass;
    a[star + 7] = Math.max(0.18, Math.cbrt(mass) * 0.12);
    a[star + 13] = 1.8;
    a[star + 16] = 1;
    a[star + 17] = 0.86;
    a[star + 18] = 0.55;
    a[star + 19] = 1;
    made++;
  }
  if (made) {
    let live = 0;
    for (let i = 0; i < a.length; i += S)
      if (a[i + 3] > 0) {
        if (live !== i) a.copyWithin(live, i, i + S);
        live += S;
      }
    if (live !== a.length) w.data = a.slice(0, live);
  }
  return made;
}

export function inspire(
  dx: number,
  dy: number,
  dz: number,
  m1: number,
  m2: number,
  vx = 0,
  vy = 0,
  vz = 0,
): V {
  const dist = Math.hypot(dx, dy, dz) || 1e-6;
  if (dist > 28) return [0, 0, 0];
  const k = (0.95 * (m1 + m2)) / (dist * dist + 36);
  const damp = 0.16;
  return [
    (dx / dist) * k + vx * damp,
    (dy / dist) * k + vy * damp,
    (dz / dist) * k + vz * damp,
  ];
}
