import { create } from "../src/presets";
import { advance } from "../src/physics";
import { SYSTEM, bodies } from "../src/system";
import { S } from "../src/core";
import assert from "node:assert/strict";
const w = create(SYSTEM, bodies.length);
let min = Infinity,
  max = 0;
for (let n = 0; n < 120; n++) {
  advance(w, 120);
  const d = Math.hypot(
    ...[0, 1, 2].map((k) => w.data[9 * S + k] - w.data[3 * S + k]),
  );
  min = Math.min(min, d);
  max = Math.max(max, d);
  assert(d > bodies[3].rad && d < 5);
}
console.log({ steps: w.tick, min, max });
