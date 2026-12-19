import { open } from "./session.mjs";
import assert from "node:assert/strict";
const { p, browser } = await open();
try {
  await p.waitForFunction(() => window.sim?.w.tick > 50);
  const test = await p.evaluate(async () => {
    const { create } = await import("/src/presets.ts");
    const { advance } = await import("/src/physics.ts");
    const { setup } = await import("/src/compute/backend.ts");
    const gpu = await setup(document.createElement("canvas"));
    const cases = [];
    for (const kind of ["gravity", "freeze", "vortex"]) {
      const a = create(1, 2),
        b = structuredClone(a);
      a.r.fields = b.r.fields = [
        {
          kind,
          p: [10, 0, 0],
          r: kind === "vortex" ? 32 : 3,
          k: 80,
          axis: [0, 0, 1],
        },
      ];
      advance(a, 20);
      gpu.reset();
      await gpu.run(b, 20);
      await gpu.sync(b);
      cases.push({
        kind,
        delta: Math.max(...b.data.map((v, i) => Math.abs(v - a.data[i]))),
        moved: b.data[1],
      });
    }
    return cases;
  });
  console.log(test);
  assert(test.every((r) => r.delta < 0.0001));
  assert.equal(test[1].moved, 0);
} finally {
  await browser.close();
}
