import { defaults, type Rules } from "./core";
import { create, names } from "./presets";
import type { Engine } from "./engine";
import { validWonderRules } from "./wonders";

export type Share = {
  preset: number;
  n: number;
  seed: number;
  rules: Partial<Rules>;
  yaw: number;
  pitch: number;
  radius: number;
};

const keys = [
  "G",
  "power",
  "soft",
  "drag",
  "coulomb",
  "forge",
  "jets",
  "accretion",
  "throat",
  "cone",
  "lens",
  "halo",
] as const;

export function readShare(): Share | undefined {
  const raw = location.hash.replace(/^#/, "");
  if (!raw.includes("p=")) return;
  const q = new URLSearchParams(raw);
  const preset = Number(q.get("p"));
  const n = Number(q.get("n") || 20000);
  const seed = Number(q.get("s") || 41027);
  if (!Number.isInteger(preset) || !names[preset] || !Number.isFinite(n) || !Number.isFinite(seed))
    return;
  const rules: Partial<Rules> = {};
  for (const key of keys) {
    const value = q.get(key);
    if (value !== null && Number.isFinite(+value))
      (rules as Record<string, number>)[key] = +value;
  }
  if (!validWonderRules(rules)) return;
  return {
    preset,
    n: Math.max(3, Math.min(1000000, Math.round(n))),
    seed: Math.round(seed) >>> 0,
    rules,
    yaw: Number(q.get("yaw") || 0),
    pitch: Number(q.get("pitch") || 0),
    radius: Number(q.get("r") || 0),
  };
}

export function shareURL(e: Engine) {
  const q = new URLSearchParams();
  q.set("p", String(e.w.preset));
  q.set("n", String(e.w.data.length / 20));
  q.set("s", String(e.w.seed));
  for (const key of keys) {
    const value = e.w.r[key];
    if (typeof value === "number") q.set(key, String(value));
  }
  q.set("yaw", e.cam.yaw.toFixed(3));
  q.set("pitch", e.cam.pitch.toFixed(3));
  q.set("r", e.cam.radius.toFixed(2));
  return location.origin + location.pathname + location.search + "#" + q.toString();
}

export function applyShare(e: Engine, share: Share) {
  const w = create(share.preset, share.n, share.seed);
  w.r = { ...w.r, ...share.rules, matrix: w.r.matrix, fields: w.r.fields };
  e.change(w);
}

export function applyShareCamera(e: Engine, share: Share) {
  if (share.radius > 0) {
    e.cam.yaw = share.yaw;
    e.cam.pitch = share.pitch;
    e.cam.radius = e.cam.zoom = share.radius;
  }
}

export function fillRules(r: Rules) {
  return { ...defaults(), ...r, matrix: r.matrix, fields: r.fields };
}
