import { open } from "./session.mjs";
import assert from "node:assert/strict";
const { p, browser } = await open();
try {
  p.setDefaultTimeout(4000);
  await p.waitForFunction(() => window.sim?.w.tick > 60);
  await p.screenshot({ path: ".temp/ui.jpg", quality: 92 });
  await p.click("#advanced");
  await p.fill("#formula", "F = sin(");
  await p.click("#apply");
  assert.equal(await p.evaluate(() => sim.w.r.formula), "");
  console.log(await p.locator("#error").innerText());
  await p.fill("#formula", "F = -G*m1*m2/(r*r+epsilon)");
  await p.click("#apply");
  await p.waitForFunction(
    () => sim.backend.label === "CPU Worker" && sim.w.data[8] < 0,
  );
  console.log(await p.evaluate(() => [sim.w.data[8], sim.backend.label]));
  await p.click("#basic");
  for (let i = 0; i < 11; i++) {
    await p.click("#preset");
    await p.selectOption("#amount", "0");
    await p.click("#choose" + i);
    await p.waitForFunction(
      (i) =>
        sim.w.preset === i && sim.w.tick > 5 && sim.w.data.length / 20 <= 5000,
      i,
    );
    console.log(
      await p.evaluate(() => [
        sim.w.preset,
        sim.w.tick,
        sim.w.data.length / 20,
        sim.backend.label,
      ]),
    );
  }
} finally {
  await browser.close();
}
