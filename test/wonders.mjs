import { open } from "./session.mjs";
import assert from "node:assert/strict";

const { p, browser } = await open("?wormhole", 1280, 800);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
p.setDefaultTimeout(15000);
const visit = async (index) => {
  await p.click("#wonders");
  await p.click("#visit" + index);
  await p.waitForFunction(
    (n) => sim.w.preset === n && sim.w.tick > 4,
    14 + index,
  );
};
const settle = () => p.waitForFunction(() => !sim.busy && !sim.actions.length);
try {
  await p.waitForFunction(() => window.sim?.w.transits > 10);
  await p.click("#play");
  await settle();
  const saved = await p.evaluate(() => sim.w.transits);
  await p.click("#file");
  await p.click("#save");
  await settle();
  await p.click("#close");
  await p.click("#wonders");
  await p.waitForFunction(
    () =>
      [...document.querySelectorAll(".gallery img")].filter(
        (i) => i.naturalWidth > 0,
      ).length === 6,
  );
  await p.screenshot({ path: ".temp/wonder-gallery.jpg", quality: 92 });
  await p.click("#visit1");
  await p.waitForFunction(() => sim.w.preset === 15 && sim.w.transits > 0);
  await p.click("#file");
  await p.click("#read");
  await p.waitForFunction(() => sim.w.preset === 14 && !sim.play);
  assert.equal(await p.evaluate(() => sim.w.transits), saved);
  await visit(2);
  await p.click("#play");
  await settle();
  await p.click("#tourClose");
  await p.mouse.click(713, 400);
  assert.equal(await p.evaluate(() => tool.ids.size), 1);
  await p.keyboard.press("Escape");
  await p.click("#wonderAction");
  assert.equal(await p.evaluate(() => sim.w.r.lens), 0);
  await p.click("#defaults");
  await p.waitForFunction(
    () => document.querySelector("#wonderParam").value === "1",
  );
  await visit(3);
  await p.click("#wonderAction");
  assert.equal(await p.evaluate(() => sim.w.r.halo), 0);
  await p.click("#branch");
  await p.click("#compareStart");
  await p.waitForFunction(() => sim.compare && sim.w.tick > 35);
  await p.click("#branch");
  await p.click("#compareStop");
  await visit(4);
  await p.locator("#sliderdrag").press("Home");
  await p.waitForFunction(
    () => document.querySelector("#wonderParam").value === "0",
  );
  await visit(5);
  await p.waitForFunction(
    () => sim.w.data.some((v, i) => i % 20 === 19 && v === 1),
    null,
    { timeout: 30000 },
  );
  await p.click("#system");
  await p.waitForFunction(() => sim.w.preset === 10);
  assert(await p.locator("#wonderBar").isHidden());
  await p.click("#backExperiment");
  await p.waitForFunction(() => sim.w.preset === 19);
  await p.setViewportSize({ width: 390, height: 844 });
  await visit(0);
  assert(await p.locator("#rules").isHidden());
  assert(await p.locator("#wonderBar").isVisible());
  await p.screenshot({ path: ".temp/wonder-mobile.jpg", quality: 90 });
  await p.click("#wonders");
  await p.screenshot({ path: ".temp/gallery-mobile.jpg", quality: 90 });
  assert.deepEqual(errors, []);
  console.log(
    "Six wonders, save, selection, controls, split view and system return OK",
  );
} finally {
  await browser.close();
}
