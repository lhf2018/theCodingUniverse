import { open } from "./session.mjs";
import assert from "node:assert/strict";
let { p, browser } = await open();
let errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
try {
  await p.waitForFunction(() => window.sim?.w.tick > 100);
  await p.evaluate(() => (sim.speed = 5));
  let cdp = await p.context().newCDPSession(p);
  for (let i = 0; i <= 4; i++) {
    if (i) await p.waitForTimeout(10000);
    await cdp.send("HeapProfiler.collectGarbage");
    let mem = await cdp.send("Runtime.getHeapUsage");
    let metrics = await p.evaluate(() => [
      sim.w.tick,
      sim.fps,
      sim.w.data.every(Number.isFinite),
      document.getElementsByTagName("*").length,
    ]);
    console.log(
      JSON.stringify([
        i * 10,
        metrics,
        Math.round(mem.usedSize / 1e6),
        Math.round(mem.backingStorageSize / 1e6),
      ]),
    );
    assert(metrics[2]);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
