import { open } from "./session.mjs";
import assert from "node:assert/strict";
const { p, browser } = await open(process.argv[2] || "");
const errors = [];
p.setDefaultTimeout(6500);
p.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
p.on("pageerror", (e) => errors.push(e.message));
try {
  await p.waitForFunction(() => window.sim?.w.tick > 100);
  let click = (id) => p.click("#" + id);
  const shot = async (name) =>
    p.screenshot({ path: ".temp/" + name + ".jpg", quality: 94 });
  await shot("galaxy");
  await click("monitor");
  console.log(await p.locator("#pop").innerText());
  await click("close");
  if (await p.evaluate(() => sim.w.preset !== 10)) await click("system");
  await p.waitForFunction(() => sim.w.preset === 10 && sim.w.tick > 120);
  await shot("overview");
  for (let i of [4, 2, 0, 3, 6]) {
    await click("system");
    await click("object" + i);
    await p.waitForTimeout(850);
    await shot("celestial" + i);
    console.log(
      await p.evaluate(() => [
        sim.w.tick,
        sim.fps,
        sim.hz,
        sim.backend.label,
        tool.follow,
        sim.cam.radius,
      ]),
    );
  }
  await click("center");
  await p.waitForTimeout(450);
  await click("play");
  await p.waitForFunction(() => !sim.busy && !sim.actions.length);
  assert(await p.evaluate(() => sim.w.data.every(Number.isFinite)));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
