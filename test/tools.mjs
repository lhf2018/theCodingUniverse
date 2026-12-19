import { open } from "./session.mjs";
import assert from "node:assert/strict";
const { browser, p } = await open();
try {
  await p.waitForFunction(() => window.sim?.w.tick > 10, null, {
    timeout: 6000,
  });
  await p.click("#play");
  await p.waitForTimeout(200);
  let tick = await p.evaluate(() => sim.w.tick);
  await p.click("#step");
  await p.waitForTimeout(120);
  assert.equal(await p.evaluate(() => sim.w.tick), tick + 1);
  await p.click("#t1");
  await p.mouse.click(720, 480);
  await p.waitForTimeout(200);
  console.log(
    await p.evaluate(() => [
      sim.w.data.length / 20,
      Array.from(sim.w.data.slice(-20, -16)),
      sim.cam.point(720, 480),
    ]),
  );
  assert.equal(await p.evaluate(() => sim.w.data.length), 20060 * 20);
  await p.click("#t2");
  await p.mouse.move(670, 390);
  await p.mouse.down();
  await p.mouse.move(780, 470);
  await p.mouse.up();
  await p.waitForTimeout(250);
  assert(
    await p.evaluate(
      () =>
        Math.hypot(
          ...sim.cam.point(780, 470).map((x, i) => x - sim.w.r.fields[0].p[i]),
        ) < 0.01,
    ),
  );
  await p.click("#t0");
  await p.mouse.dblclick(720, 480);
  await p.waitForTimeout(300);
  console.log(await p.evaluate(() => [sim.cam.radius, sim.backend.label]));
} finally {
  await browser.close();
}
