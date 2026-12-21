import { create, names } from "../src/presets";
import { advance } from "../src/physics";
import { put, S } from "../src/core";
import { disrupt, isDebris } from "../src/stellar";
import { displayPosition } from "../src/system";
import { WORM, WHITE, HALO } from "../src/wonders";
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
for (let i = 0; i < names.length; i++) {
  let u = create(i, 800);
  advance(u, 10);
  assert(u.data.every(Number.isFinite));
}
// Both directions preserve identity, mass and velocity across a mouth.
const crossing = create(WORM, 2);
for (let i = 0; i < 2; i++) {
  const side = i ? 1 : -1;
  put(crossing.data, i, i+1, [21.01*side,-7*side,0], [-6*side,0,0], 1, 0xffffff);
}
advance(crossing, 2);
assert.equal(crossing.transits, 2);
assert(crossing.data[0]>21 && crossing.data[S]<-21);
assert.equal(crossing.data[4],6);
assert.equal(crossing.data[S+4],-6);
assert.equal(crossing.data[S+15],2);
const fountain = create(WHITE, 128);
const replay = structuredClone(fountain);
advance(fountain, 720);
for(let i=0;i<24;i++)advance(replay,30);
assert(fountain.transits!>100);
assert.equal(fountain.data.length,128*S);
assert.deepEqual(fountain.data,replay.data);
const disk = create(HALO,2);
put(disk.data,1,2,[30,0,0],[0,5,0],.001,0xffffff);
const bare = structuredClone(disk);
bare.r.halo=0;
advance(disk,1);
advance(bare,1);
assert(disk.data[S+8]<2*bare.data[S+8]);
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

// The three-body scene can leave the particle count below the four tidal bodies.
const planet = create(13, 3);
assert.equal(planet.data.length, 4 * S);
assert.equal(disrupt(planet), 0);
put(planet.data, 1, 2, [10, 0, 0], [-2, 1, 0], 1, 0x3366ff, 0.5, 0, 1, 6);
planet.data[S + 12] = 2;
planet.r.fields.push({ kind: "freeze", p: [10, 0, 0], r: 1, k: 0, axis: [0, 0, 1] });
assert.equal(disrupt(planet), 0);
planet.r.fields = [];
planet.r.range = 5;
assert.equal(disrupt(planet), 0);
planet.r.range = 0;
assert.equal(disrupt(planet), 1);
let mass = 0, charge = 0, px = 0, py = 0, center = 0, pieces = 0;
for (let i = 0; i < planet.data.length; i += S) {
  const a = planet.data;
  if (!isDebris(a, i)) continue;
  pieces++;
  mass += a[i + 3];
  charge += a[i + 12];
  center += a[i] * a[i + 3];
  px += a[i + 4] * a[i + 3];
  py += a[i + 5] * a[i + 3];
  assert((a[i] - 10) * (a[i + 4] + 2) > 0);
}
assert.equal(pieces, 110);
assert(Math.abs(mass - 1) < 1e-6 && Math.abs(charge - 2) < 1e-6);
assert(Math.abs(px + 2) < 1e-6 && Math.abs(py - 1) < 1e-6);
assert(Math.abs(center - 10) < 1e-6);
planet.tick++;
planet.data.set([-10, 0, 0], 2 * S);
assert.equal(disrupt(planet), 1);
assert.deepEqual(planet.ruptures, [
  { tick: 0, position: [10, 0, 0] },
  { tick: 1, position: [-10, 0, 0] },
]);
assert.equal(new Set(planet.data.filter((_, i) => i % S === 15)).size, planet.data.length / S);

const solar = create(10, 24);
const moon = displayPosition(solar.data, 9 * S);
const shifted = new Float32Array(solar.data.length + S);
shifted.set(solar.data, S);
assert.deepEqual(displayPosition(shifted, 10 * S), moon);
shifted[4 * S + 3] = 0;
assert.deepEqual(displayPosition(shifted, 10 * S), [...shifted.slice(10 * S, 10 * S + 3)]);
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
