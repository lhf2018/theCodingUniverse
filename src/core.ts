// position/mass, velocity/radius, acceleration/type, charge/temperature/age/id, RGB/kind
export const S = 20,
  dt = 1 / 120;
export type V = [number, number, number];
export type Field = { kind: string; p: V; r: number; k: number; axis: V };
export function defaults() {
  return {
    G: 1,
    power: 2,
    soft: 1.4,
    drag: 0,
    range: 0,
    repel: 0,
    life: 0,
    reach: 6,
    expand: 0,
    fx: 0,
    fy: 0,
    fz: 0,
    bound: 0,
    size: 60,
    elastic: 0.85,
    collision: 0,
    merge: 2,
    limit: 100,
    verlet: true,
    formula: "",
    A: 1,
    B: 1,
    coulomb: 0,
    forge: 0,
    jets: 1,
    throat: 6,
    cone: 34,
    lens: 1,
    halo: 1,
    low: 0.001,
    high: 100000,
    matrix: Array(36).fill(0) as number[],
    fields: [] as Field[],
  };
}
export type Rules = ReturnType<typeof defaults> & {
  samples?: number;
  accretion?: number;
};
export type State = {
  data: Float32Array;
  r: Rules;
  tick: number;
  preset: number;
  seed: number;
  next: number;
  hits: number;
  captured?: number;
  transits?: number;
  ruptures?: { tick: number; position: V }[];
};
export function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export const palette = [
  0xff524d, 0x44adff, 0x41e78f, 0xffd34e, 0xb279ff, 0x4bf6ff,
];
export function put(
  a: Float32Array,
  i: number,
  id: number,
  p: V,
  v: V,
  m: number,
  color: number,
  r = 0.045,
  type = 0,
  temp = 1,
  kind = 0,
) {
  a.set(
    [
      ...p,
      m,
      ...v,
      r,
      0,
      0,
      0,
      type,
      0,
      temp,
      0,
      id,
      (color >> 16) / 255,
      ((color >> 8) & 255) / 255,
      (color & 255) / 255,
      kind,
    ],
    i * S,
  );
}
export function clamp(x: number, l: number, h: number) {
  return Math.min(h, Math.max(l, x));
}
export interface Backend {
  label: string;
  run(w: State, n: number): Promise<void>;
  sync(w: State): Promise<void>;
  reset(): void;
}
export function compact(w: State) {
  let pos = 0;
  for (let i = 0; i < w.data.length; i += S)
    if (w.data[i + 3] > 0) {
      if (pos !== i) w.data.copyWithin(pos, i, i + S);
      pos += S;
    }
  const removed = (w.data.length - pos) / S;
  if (removed) w.data = w.data.slice(0, pos);
  return removed;
}
