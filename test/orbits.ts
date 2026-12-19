import { create } from "../src/presets";
import { advance } from "../src/physics";
import { SYSTEM, bodies } from "../src/system";
import { S } from "../src/core";
import assert from "node:assert/strict";
const w = create(SYSTEM, bodies.length),
  min = [Infinity, Infinity],
  max = [0, 0];
for (let n = 0; n < 120; n++) {
  advance(w, 120);
  for (let j = 0; j < 2; j++) {
    const d = Math.hypot(
      ...[0, 1, 2].map(
        (k) => w.data[(6 + j) * S + k] - w.data[(3 + j) * S + k],
      ),
    );
    min[j] = Math.min(min[j], d);
    max[j] = Math.max(max[j], d);
    assert(d > bodies[3 + j].rad && d < 5);
  }
}
console.log({ steps: w.tick, min, max });
