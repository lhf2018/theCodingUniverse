import { put, S, type State, type V } from "./core";

// Kind codes live in color.w. 0 is ordinary matter, 1 a star, 2 a black hole,
// 3–26 the solar-system bodies. Compact remnants use the next free codes.
export const GIANT = 27;
export const DWARF = 28;
export const NEUTRON = 29;
export const PULSAR = 30;

export const stellarNames: Record<number, string> = {
  1: "恒星",
  2: "黑洞",
  [GIANT]: "红巨星",
  [DWARF]: "白矮星",
  [NEUTRON]: "中子星",
  [PULSAR]: "脉冲星",
};

export function isStar(kind: number) {
  return kind === 1 || kind === GIANT;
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

export function rocheRadius(holeMass: number, holeR: number, starMass: number) {
  return holeR * 2.8 * Math.cbrt(Math.max(holeMass, 1) / Math.max(starMass, 0.4));
}

export function tideAccel(
  dx: number,
  dy: number,
  dz: number,
  holeMass: number,
  holeR: number,
  starMass: number,
  G: number,
): V {
  const dist = Math.hypot(dx, dy, dz) || 1e-6;
  const rt = rocheRadius(holeMass, holeR, starMass);
  if (dist > rt * 1.85) return [0, 0, 0];
  const q = Math.min(2.4, (rt / dist) ** 3);
  const k = (G * holeMass * 0.045 * q) / dist;
  return [(dx / dist) * k, (dy / dist) * k, (dz / dist) * k];
}

export function disrupt(w: State) {
  const a = w.data;
  const holes: number[] = [];
  for (let i = 0; i < a.length; i += S)
    if (a[i + 19] === 2 && a[i + 3] > 0) holes.push(i);
  if (!holes.length) return 0;
  const born: number[] = [];
  for (let i = 0; i < a.length; i += S) {
    if (!isStar(a[i + 19]) || a[i + 3] < 1) continue;
    for (const h of holes) {
      const dx = a[i] - a[h],
        dy = a[i + 1] - a[h + 1],
        dz = a[i + 2] - a[h + 2];
      const dist = Math.hypot(dx, dy, dz);
      const rt = rocheRadius(a[h + 3], a[h + 7], a[i + 3]);
      if (dist < a[h + 7] || dist > rt) continue;
      born.push(i);
      break;
    }
  }
  if (!born.length) return 0;
  const shards = 28;
  const next = new Float32Array(a.length + born.length * (shards - 1) * S);
  next.set(a);
  let slot = a.length / S;
  for (const i of born) {
    const mass = a[i + 3] / shards;
    const px = a[i],
      py = a[i + 1],
      pz = a[i + 2];
    let hx = 0,
      hy = 0,
      hz = 0,
      best = 1e9;
    for (const h of holes) {
      const d = Math.hypot(a[i] - a[h], a[i + 1] - a[h + 1], a[i + 2] - a[h + 2]);
      if (d < best) {
        best = d;
        hx = a[h] - px;
        hy = a[h + 1] - py;
        hz = a[h + 2] - pz;
      }
    }
    const inv = 1 / (best || 1);
    hx *= inv;
    hy *= inv;
    hz *= inv;
    const tx = -hy,
      ty = hx,
      tz = 0.15;
    for (let s = 0; s < shards; s++) {
      const u = (s / (shards - 1) - 0.5) * 2;
      const spread = 0.18 + Math.abs(u) * 0.55;
      const p: V = [
        px + hx * u * 1.6 + tx * spread * 0.35,
        py + hy * u * 1.6 + ty * spread * 0.35,
        pz + hz * u * 1.6 + tz * u * 0.4,
      ];
      const v: V = [
        a[i + 4] + hx * u * 0.8 + tx * 0.25,
        a[i + 5] + hy * u * 0.8 + ty * 0.25,
        a[i + 6] + hz * u * 0.8,
      ];
      const dest = s === 0 ? i : slot++ * S;
      put(
        next,
        dest / S,
        s === 0 ? a[i + 15] : w.next++,
        p,
        v,
        mass,
        s % 3 ? 0xffb15a : 0xffe1b0,
        0.05,
        0,
        1.3,
        0,
      );
    }
  }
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
