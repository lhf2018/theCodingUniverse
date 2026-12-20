import { open } from "./session.mjs";
import assert from "node:assert/strict";

const { p, browser } = await open();
try {
  p.setDefaultTimeout(12000);
  await p.waitForFunction(() => window.sim?.w.tick > 20);
  await p.click("#play");
  await p.waitForFunction(() => !sim.busy && !sim.actions.length);
  await p.click("#t3");
  await p.mouse.click(520, 380);
  await p.waitForFunction(() => sim.holes === 1);
  await p.mouse.click(700, 430);
  await p.waitForFunction(() => sim.holes >= 2);
  await p.waitForTimeout(400);
  const placed = await p.evaluate(() => ({
    backend: sim.backend.label,
    holes: sim.holes,
    reason: sim.reason,
    first: sim.w.data[19],
  }));
  console.log("placed", placed);
  assert.equal(placed.backend, "WebGPU");
  assert.equal(placed.reason, "");
  assert(placed.holes >= 2);
  await p.click("#monitor");
  const perf = await p.locator("#pop").innerText();
  console.log(perf);
  assert(!/多黑洞、非首位黑洞或局部冻结/.test(perf));
  await p.click("#close");
  await p.evaluate(() => {
    sim.w.r.collision = 1;
    sim.w.r.bound = 2;
    sim.w.r.formula = "F = sin(r*0.1) * 20";
    sim.w.r.life = 2;
  });
  await p.waitForTimeout(500);
  const kept = await p.evaluate(() => sim.backend.label);
  assert.equal(kept, "WebGPU");
} finally {
  await browser.close();
}
