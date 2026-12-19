import { open } from "./session.mjs";
import assert from "node:assert/strict";
const { browser, p } = await open();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
p.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
p.setDefaultTimeout(8000);
const click = (id) => p.click("#" + id);
const state = () =>
  p.evaluate(() => [
    sim.w.tick,
    ...sim.w.data.slice(0, 60),
    sim.w.data.reduce((s, v, i) => s + v * (i + 1), 0),
  ]);
const wait = () =>
  p.waitForFunction(() => !sim.actions.length && (!sim.busy || sim.play));
try {
  await p.waitForFunction(() => window.sim?.w.tick > 160);
  await p.screenshot({ path: ".temp/main.jpg", quality: 95 });
  await click("play");
  await wait();
  let initial = await state();
  await p.waitForTimeout(450);
  assert.deepEqual(await state(), initial);
  await click("mark");
  await wait();
  await click("file");
  await click("save");
  await wait();
  await click("close");
  await click("step");
  await wait();
  assert.equal((await state())[0], initial[0] + 1);
  await click("play");
  await p.waitForFunction((t) => sim.w.tick > t + 160, initial[0]);
  await click("play");
  await wait();
  await p.locator("#rewind").evaluate((el, t) => {
    el.value = t;
    el.dispatchEvent(new Event("change"));
  }, initial[0]);
  await wait();
  assert.deepEqual(await state(), initial);
  console.log("rewind ok");
  await click("step");
  await wait();
  await click("file");
  await click("read");
  await p.waitForSelector("#pop", { state: "hidden" });
  await wait();
  assert.deepEqual(await state(), initial);
  console.log("save ok");
  await click("branch");
  await click("fork");
  await wait();
  await p.fill("#G", "-1");
  await p.press("#G", "Tab");
  await click("step");
  await wait();
  assert.equal(await p.evaluate(() => sim.w.r.G), -1);
  await click("branch");
  await click("br0");
  await wait();
  assert.equal(await p.evaluate(() => sim.w.r.G), 1);
  assert.deepEqual(await state(), initial);
  await click("branch");
  await click("compareStart");
  await wait();
  await click("play");
  await p.waitForTimeout(1300);
  console.log(await p.locator("#difference").innerText());
  assert(!/≈ 0\.000$/.test(await p.locator("#difference").innerText()));
  await p.screenshot({ path: ".temp/split.jpg" });
  await click("branch");
  await click("compareStop");
  await p.mouse.move(600, 450);
  await p.mouse.down();
  await p.mouse.move(740, 430, { steps: 6 });
  await p.mouse.up();
  await p.mouse.wheel(0, 240);
  await p.mouse.down({ button: "right" });
  await p.mouse.move(795, 500);
  await p.mouse.up({ button: "right" });
  await p.waitForTimeout(300);
  assert(
    await p.evaluate(
      () =>
        Math.abs(sim.cam.yaw) > 0.4 &&
        sim.cam.radius > 130 &&
        sim.cam.center.length() > 1,
    ),
  );
  let download = p.waitForEvent("download");
  await click("shot");
  await (await download).saveAs(".temp/capture.png");
  console.log("camera and screenshot ok");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
