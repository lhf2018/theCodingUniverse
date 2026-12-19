import { open } from "./session.mjs";
import assert from "node:assert/strict";
const { p, browser } = await open("?blackhole", 1280, 800);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
p.setDefaultTimeout(12000);
try {
  const click = (id) => p.click("#" + id);
  const idle = () => p.waitForFunction(() => !sim.busy && !sim.actions.length);
  const data = () =>
    p.evaluate(() => ({
      tick: sim.w.tick,
      n: sim.w.data.length / 20,
      backend: sim.backend.label,
      captured: sim.w.captured ?? 0,
      mass: sim.w.data[3],
      fps: sim.fps,
      hz: sim.hz,
    }));
  await p.waitForFunction(() => window.sim?.w.tick > 85);
  const a = await data();
  await p.waitForFunction((t) => sim.w.tick >= t + 230, a.tick);
  await p.screenshot({ path: ".temp/accretion.jpg", quality: 93 });
  await click("play");
  await idle();
  const b = await data();
  console.log(a, b);
  assert.equal(b.backend, "WebGPU");
  assert(b.n < a.n && b.captured > a.captured && b.mass > a.mass);
  assert.equal(b.n + b.captured, 20000);
  assert(Math.abs(b.mass - (b.captured * 15) / 20000 - 900) < 0.01);
  await click("feed");
  await idle();
  assert.equal((await data()).n, b.n + 1200);
  await click("watch");
  await p.waitForTimeout(500);
  await click("fly");
  await p.waitForSelector("#pilot");
  const pos = () => p.evaluate(() => sim.cam.c.position.toArray());
  const before = await pos();
  await p.mouse.move(610, 320);
  await p.mouse.down();
  await p.mouse.move(700, 345, { steps: 5 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  const after = await pos();
  const diff = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  console.log("pivot", diff(before, after));
  assert(diff(before, after) < 0.02);
  await p.keyboard.down("w");
  await p.waitForTimeout(330);
  await p.keyboard.up("w");
  assert(diff(after, await pos()) > 1);
  await p.waitForTimeout(350);
  const oldY = (await pos())[1];
  await p.locator('[data-key="KeyE"]').hover();
  await p.mouse.down();
  await p.waitForTimeout(350);
  await p.screenshot({ path: ".temp/fly.jpg", quality: 92 });
  await p.mouse.up();
  assert((await pos())[1] > oldY + 1);
  await p.keyboard.press("r");
  assert(await p.evaluate(() => !sim.cam.free && !tool.follow));
  await click("preset");
  await click("choose0");
  await p.waitForFunction(() => sim.w.preset === 0 && sim.w.tick > 15);
  await click("t3");
  await p.mouse.click(555, 405);
  await p.waitForFunction(() => sim.w.data[19] === 2 && sim.w.tick > 180);
  console.log("placed", await data());
  assert.equal((await data()).backend, "WebGPU");
  await click("feed");
  await p.waitForFunction(() => sim.w.captured > 0);
  const fall = await p.evaluate(async () => {
    const { create } = await import("/src/presets.ts");
    const { advance } = await import("/src/physics.ts");
    const { setup } = await import("/src/compute/backend.ts");
    const gpu = await setup(document.createElement("canvas"));
    const a = create(3, 2);
    a.data.set([10, 0, 0, 1, 0, 0, 0], 20);
    a.r.samples = 64;
    const cpu = structuredClone(a);
    const out = [];
    for (let part = 0; part < 6; part++) {
      await gpu.run(a, 30);
      await gpu.sync(a);
      advance(cpu, 30);
      out.push([
        a.data[20] ?? 0,
        cpu.data[20] ?? 0,
        a.data[3],
        a.captured ?? 0,
      ]);
    }
    return out;
  });
  console.log("radius GPU / CPU, M, captured", fall);
  assert(
    fall[0][0] < 10 &&
      fall[0][0] > fall[1][0] &&
      fall[1][0] > fall[2][0] &&
      fall[2][0] > 2,
  );
  assert(fall.every((row) => Math.abs(row[0] - row[1]) < 0.001));
  assert.deepEqual(fall.at(-1), [0, 0, 901, 1]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
