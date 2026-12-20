import { S } from "./core";

type Node = {
  mass: number;
  cx: number;
  cy: number;
  cz: number;
  x: number;
  y: number;
  z: number;
  size: number;
  kids: number[];
  body: number;
};

const pool: Node[] = [];
let used = 0;

function node(x: number, y: number, z: number, size: number): Node {
  let n = pool[used];
  if (!n) {
    n = {
      mass: 0,
      cx: 0,
      cy: 0,
      cz: 0,
      x,
      y,
      z,
      size,
      kids: [-1, -1, -1, -1, -1, -1, -1, -1],
      body: -1,
    };
    pool[used] = n;
  } else {
    n.mass = 0;
    n.cx = n.cy = n.cz = 0;
    n.x = x;
    n.y = y;
    n.z = z;
    n.size = size;
    n.kids.fill(-1);
    n.body = -1;
  }
  used++;
  return n;
}

function octant(n: Node, x: number, y: number, z: number) {
  return (x >= n.x + n.size * 0.5 ? 1 : 0) |
    (y >= n.y + n.size * 0.5 ? 2 : 0) |
    (z >= n.z + n.size * 0.5 ? 4 : 0);
}

function insert(root: number, a: Float32Array, i: number, depth: number) {
  const n = pool[root];
  const x = a[i],
    y = a[i + 1],
    z = a[i + 2],
    m = a[i + 3];
  const mass = n.mass + m;
  n.cx = (n.cx * n.mass + x * m) / mass;
  n.cy = (n.cy * n.mass + y * m) / mass;
  n.cz = (n.cz * n.mass + z * m) / mass;
  n.mass = mass;
  const leaf =
    n.kids[0] < 0 &&
    n.kids[1] < 0 &&
    n.kids[2] < 0 &&
    n.kids[3] < 0 &&
    n.kids[4] < 0 &&
    n.kids[5] < 0 &&
    n.kids[6] < 0 &&
    n.kids[7] < 0;
  if (n.body === -1 && leaf) {
    n.body = i;
    return;
  }
  if (n.body === -2 || depth > 16 || n.size < 1e-4) {
    n.body = -2;
    return;
  }
  if (n.body >= 0) {
    const old = n.body;
    n.body = -1;
    // The old body already contributed to this node; only push it downward.
    place(root, a, old, depth);
  }
  place(root, a, i, depth);
}

function place(root: number, a: Float32Array, i: number, depth: number) {
  const n = pool[root];
  const o = octant(n, a[i], a[i + 1], a[i + 2]);
  let kid = n.kids[o];
  if (kid < 0) {
    const h = n.size * 0.5;
    const child = node(
      n.x + (o & 1 ? h : 0),
      n.y + (o & 2 ? h : 0),
      n.z + (o & 4 ? h : 0),
      h,
    );
    kid = used - 1;
    n.kids[o] = kid;
  }
  insert(kid, a, i, depth + 1);
}

export function buildTree(a: Float32Array) {
  used = 0;
  let minx = Infinity,
    miny = Infinity,
    minz = Infinity,
    maxx = -Infinity,
    maxy = -Infinity,
    maxz = -Infinity;
  for (let i = 0; i < a.length; i += S) {
    if (a[i + 3] <= 0 || a[i + 19] === 2) continue;
    minx = Math.min(minx, a[i]);
    miny = Math.min(miny, a[i + 1]);
    minz = Math.min(minz, a[i + 2]);
    maxx = Math.max(maxx, a[i]);
    maxy = Math.max(maxy, a[i + 1]);
    maxz = Math.max(maxz, a[i + 2]);
  }
  if (!Number.isFinite(minx)) return -1;
  const size = Math.max(maxx - minx, maxy - miny, maxz - minz, 1) * 1.08;
  const root = 0;
  node(minx - size * 0.04, miny - size * 0.04, minz - size * 0.04, size);
  for (let i = 0; i < a.length; i += S)
    if (a[i + 3] > 0 && a[i + 19] !== 2) insert(root, a, i, 0);
  return root;
}

export function treeForce(
  root: number,
  a: Float32Array,
  i: number,
  G: number,
  soft: number,
  theta: number,
  range: number,
) {
  let ax = 0,
    ay = 0,
    az = 0;
  if (root < 0) return [ax, ay, az] as const;
  const stack = [root];
  const x = a[i],
    y = a[i + 1],
    z = a[i + 2];
  const soft2 = Math.max(1e-10, soft * soft);
  while (stack.length) {
    const n = pool[stack.pop()!];
    if (n.mass <= 0) continue;
    const dx = n.cx - x,
      dy = n.cy - y,
      dz = n.cz - z;
    const sq = dx * dx + dy * dy + dz * dz;
    if (range && sq > range * range && n.body !== i) continue;
    const open = n.body !== -2 && n.size * n.size > theta * theta * sq;
    if (!open && n.body !== i) {
      const d2 = sq + soft2;
      const f = (G * n.mass) / (d2 * Math.sqrt(d2));
      ax += dx * f;
      ay += dy * f;
      az += dz * f;
      continue;
    }
    if (n.body >= 0) {
      if (n.body === i || a[n.body + 3] <= 0) continue;
      const j = n.body;
      const jx = a[j] - x,
        jy = a[j + 1] - y,
        jz = a[j + 2] - z;
      const jq = jx * jx + jy * jy + jz * jz;
      if (range && jq > range * range) continue;
      const d2 = jq + soft2;
      const f = (G * a[j + 3]) / (d2 * Math.sqrt(d2));
      ax += jx * f;
      ay += jy * f;
      az += jz * f;
      continue;
    }
    for (let k = 0; k < 8; k++) if (n.kids[k] >= 0) stack.push(n.kids[k]);
  }
  return [ax, ay, az] as const;
}

export function thetaOf(samples = 64) {
  return samples >= 512 ? 0.34 : samples >= 256 ? 0.48 : 0.68;
}
