import { create } from "../src/presets";
import { advance } from "../src/physics";
import { put, S } from "../src/core";
import assert from "node:assert/strict";
let w = create(1, 2);
advance(w, 24000);
let radius = Math.hypot(...w.data.slice(0, 3));
console.log({ radius, tick: w.tick });
assert(Math.abs(radius - 10) < 0.02);
let m = create(1, 2);
m.r.collision = 2;
m.r.merge = 50;
m.data[20] = 10;
advance(m, 1);
assert.equal(m.data.length, 20);
assert.equal(m.data[3], 800);
let f = create(1, 2);
f.r.fields.push({ kind: "freeze", p: [10, 0, 0], r: 1, k: 0, axis: [0, 0, 1] });
advance(f, 20);
assert.equal(f.data[1], 0);
assert.notEqual(f.data[21], 0);
import { compile } from "../src/rules/math";
assert.throws(() => compile("window.alert(1)"));
assert.equal(compile("F = 1 + 3*2^2")(new Float64Array()), 13);
for (let i = 0; i < 13; i++) {
  let u = create(i, 800);
  advance(u, 10);
  assert(u.data.every(Number.isFinite));
}
let giant = create(11, 64);
assert.equal(giant.data[19], 27);
assert.equal(giant.data[39], 28);
assert.equal(giant.data[59], 29);
assert.equal(giant.data[79], 30);
giant.data[14] = 20;
advance(giant, 2);
assert(giant.data[19] === 2 || giant.data[19] === 29 || giant.data[19] === 30);
assert(giant.data.length > 64 * 20);
let tide = create(3, 8);
tide.data[39] = 1;
tide.data[23] = 24;
tide.data[20] = 6;
tide.data[21] = 0;
tide.data[22] = 0;
advance(tide, 2);
assert(tide.data.length > 8 * 20);
let q = create(1, 2);
q.r.formula = "F = -m1 * m2 / (r*r)";
advance(q, 1);
assert(q.data[8] > 0);
let brush = create(0, 2000);
const starsBefore = [...Array(brush.data.length / S)].filter(
  (_, i) => brush.data[i * S + 19] === 1,
).length;
const painted = brush.data.length / S;
const grown = new Float32Array((painted + 60) * S);
grown.set(brush.data);
for (let j = 0; j < 60; j++)
  put(
    grown,
    painted + j,
    9000 + j,
    [40, 18, 0],
    [0, 0, 0],
    0.06,
    0x44adff,
    0.05,
    1,
    1,
  );
brush.data = grown;
advance(brush, 240);
assert.equal(
  [...Array(brush.data.length / S)].filter((_, i) => brush.data[i * S + 19] === 1)
    .length,
  starsBefore,
);
