import { open } from "./session.mjs";
import assert from "node:assert/strict";

const { p, browser } = await open();
try {
  await p.waitForFunction(() => window.sim?.gpu && window.sim.w.tick > 5);
  const result = await p.evaluate(async () => {
    const { create } = await import("/src/presets.ts");
    const { advance } = await import("/src/physics.ts");
    const { CPU, setup } = await import("/src/compute/backend.ts");
    const { put, S } = await import("/src/core.ts");
    const gpu = await setup(document.createElement("canvas"));
    if (!gpu) return { skip: true };
    const delta = (a, b) =>
      Math.max(...a.data.map((v, i) => Math.abs(v - (b.data[i] ?? 0))), 0);
    async function compare(label, make, steps = 12, tol = 0.02) {
      const cpu = make();
      const gpuState = structuredClone(cpu);
      gpu.reset();
      await gpu.run(gpuState, steps);
      await gpu.sync(gpuState);
      advance(cpu, steps);
      return {
        label,
        n: gpuState.data.length / S,
        cpuN: cpu.data.length / S,
        captured: gpuState.captured ?? 0,
        cpuCaptured: cpu.captured ?? 0,
        delta: delta(gpuState, cpu),
        ok:
          gpuState.data.length === cpu.data.length &&
          (gpuState.captured ?? 0) === (cpu.captured ?? 0) &&
          delta(gpuState, cpu) < tol,
      };
    }
    const cases = [];
    cases.push(await compare("dark-halo", () => create(17, 48), 20, 0.002));
    cases.push(
      await compare("holes-not-first", () => {
        const w = create(1, 8);
        const a = new Float32Array(w.data.length + S);
        a.set(w.data);
        put(a, 8, 99, [0, 0, 0], [0, 0, 0], 900, 0xffaa64, 1.2, 0, 1, 2);
        w.data = a;
        w.next = 100;
        return w;
      }),
    );
    cases.push(
      await compare("hole-capture", () => {
        const w = create(3, 8);
        w.data[20] = 0.2;
        w.data[21] = 0;
        w.data[22] = 0;
        return w;
      }, 2, 0.001),
    );
    cases.push(
      await compare("two-holes", () => {
        const w = create(3, 64);
        const a = new Float32Array(w.data.length + S);
        a.set(w.data, S);
        put(a, 0, 100, [18, 0, 0], [0, 0, 0], 400, 0xffaa64, 1.1, 0, 1, 2);
        w.data = a;
        w.next = 101;
        return w;
      }, 20, 0.05),
    );
    cases.push(
      await compare("two-hole-capture", () => {
        const w = create(3, 6);
        const a = new Float32Array(w.data.length + S);
        a.set(w.data, S);
        put(a, 0, 100, [18, 0, 0], [0, 0, 0], 400, 0xffaa64, 1.1, 0, 1, 2);
        a[40] = 0.2;
        a[41] = 0;
        a[42] = 0;
        a[60] = 18.2;
        a[61] = 0;
        a[62] = 0;
        w.data = a;
        w.next = 101;
        return w;
      }, 2, 0.001),
    );
    cases.push(
      await compare("hole-freeze", () => {
        const w = create(3, 32);
        w.r.fields.push({
          kind: "freeze",
          p: [6, 0, 0],
          r: 2,
          k: 0,
          axis: [0, 0, 1],
        });
        return w;
      }),
    );
    cases.push(
      await compare("freeze-not-captured", () => {
        const w = create(3, 8);
        w.data[20] = 0.2;
        w.data[21] = 0;
        w.data[22] = 0;
        w.r.fields.push({
          kind: "freeze",
          p: [0.2, 0, 0],
          r: 0.5,
          k: 0,
          axis: [0, 0, 1],
        });
        return w;
      }, 4, 0.001),
    );
    for (const bound of [1, 2, 3, 4]) {
      cases.push(
        await compare("bound-" + bound, () => {
          const w = create(1, 6);
          w.r.bound = bound;
          w.r.size = 12;
          w.data[4] = 8;
          return w;
        }),
      );
    }
    cases.push(
      await compare("collision-bounce", () => {
        const w = create(1, 2);
        w.r.collision = 1;
        w.r.G = 0;
        w.data[0] = -0.02;
        w.data[20] = 0.02;
        w.data[7] = 0.05;
        w.data[27] = 0.05;
        return w;
      }, 4, 0.05),
    );
    cases.push(
      await compare("collision-merge", () => {
        const w = create(1, 2);
        w.r.collision = 2;
        w.r.merge = 50;
        w.r.G = 0;
        w.data[0] = 0;
        w.data[20] = 0.04;
        w.data[7] = 0.05;
        w.data[27] = 0.05;
        return w;
      }, 1, 0.001),
    );
    if (cases.at(-1).n !== 1) throw Error("merge did not compact");
    cases.push(
      await compare("life", () => {
        const w = create(5, 48);
        return w;
      }, 8, 0.08),
    );
    cases.push(
      await compare("formula-gravity", () => {
        const w = create(1, 4);
        w.r.formula = "F = G * m1 * m2 * r / pow(r*r + epsilon*epsilon, 1.5)";
        return w;
      }, 10, 0.03),
    );
    cases.push(
      await compare("formula-sin", () => {
        const w = create(1, 4);
        w.r.formula = "F = sin(r*0.1) * 20";
        w.r.G = 0;
        return w;
      }, 10, 0.05),
    );
    cases.push(
      await compare("fields-40", () => {
        const w = create(1, 4);
        for (let i = 0; i < 40; i++)
          w.r.fields.push({
            kind: "gravity",
            p: [i - 20, 0, 0],
            r: 2,
            k: 4,
            axis: [0, 0, 1],
          });
        return w;
      }, 8, 0.03),
    );
    // Both planets would be inside the capture sphere before the end of
    // their respective four-step batches. No explicit sync between batches.
    for (const backend of [new CPU(), gpu]) {
      const w = create(13, 4);
      w.data = w.data.slice(0, 3 * S);
      put(w.data, 1, 2, [3.3, 0, 0], [-90, 0, 0], 1, 0x3399ff, 0.1, 0, 1, 6);
      put(w.data, 2, 3, [-6.6, 0, 0], [90, 0, 0], 1, 0xff5522, 0.1, 0, 1, 7);
      const next = w.next;
      backend.reset();
      await backend.run(w, 4);
      if (w.next !== next + 109 || w.ruptures?.length !== 1)
        throw Error(`${backend.label}: first tidal crossing missed`);
      await backend.run(w, 4);
      if (w.next !== next + 218 || w.ruptures?.length !== 2)
        throw Error(`${backend.label}: second tidal crossing missed`);
      await backend.sync(w);
      const ids = w.data.filter((_, i) => i % S === 15);
      cases.push({
        label: `tidal-crossings-${backend.label}`,
        ticks: w.ruptures.map(e => e.tick),
        ok: new Set(ids).size === ids.length && w.data.every(Number.isFinite) &&
          w.captured + ids.length === 3 + 218,
      });
    }
    return { cases };
  });
  console.log(result);
  if (result.skip) throw Error("WebGPU unavailable");
  for (const c of result.cases) {
    assert(c.ok, JSON.stringify(c));
  }
  const capture = result.cases.find((c) => c.label === "hole-capture");
  assert(capture.captured > 0 && capture.n < 8);
  const both = result.cases.find((c) => c.label === "two-hole-capture");
  assert(both.captured >= 2);
  const frozen = result.cases.find((c) => c.label === "freeze-not-captured");
  assert.equal(frozen.captured, 0);
} finally {
  await browser.close();
}
