import { open } from "./session.mjs";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
const { p, browser } = await open("?system&dense");
const results = [];
try {
  p.setDefaultTimeout(10000);
  await p.waitForFunction(() => window.sim?.w.tick > 160);
  const info = await p.evaluate(() => [
    sim.rendererName,
    sim.gpu?.adapter,
    sim.profile,
    sim.w.data.length / 20,
  ]);
  assert.equal(info[3], 100000);
  console.log(info);
  await p.screenshot({ path: ".temp/dense.jpg", quality: 96 });
  await p.click("#monitor");
  for (let i = 0; i < 3; i++) {
    await p.selectOption("#quality", String(i));
    await p.waitForTimeout(1100);
    const r = await p.evaluate(async () => {
      const t0 = performance.now(),
        start = sim.w.tick;
      let frames = 0;
      while (performance.now() - t0 < 4200) {
        await new Promise(requestAnimationFrame);
        frames++;
      }
      let duration = (performance.now() - t0) / 1000;
      return {
        samples: sim.profile,
        backend: sim.backend.label,
        fps: +(frames / duration).toFixed(1),
        hz: +((sim.w.tick - start) / duration).toFixed(1),
        finite: sim.w.data.every(Number.isFinite),
      };
    });
    results.push(r);
    console.log(r);
    assert.equal(r.backend, "WebGPU");
    assert(r.finite);
  }
  await p.screenshot({ path: ".temp/device.jpg" });
  writeFileSync(
    ".temp/precision.json",
    JSON.stringify({ info, results }, null, 2),
  );
} finally {
  await browser.close();
}
