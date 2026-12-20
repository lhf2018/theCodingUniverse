import { open } from "./session.mjs";
import assert from "node:assert/strict";

const { browser, p } = await open();
try {
  const workers = [];
  p.on("worker", w => workers.push(w.url()));
  await p.addInitScript(() => {
    window.labels = [];
    new MutationObserver(() => {
      const label = document.getElementById("backend")?.textContent;
      if (label && label !== window.labels.at(-1)) window.labels.push(label);
    }).observe(document, { subtree: true, childList: true });
  });
  await p.reload();
  await p.waitForFunction(() => window.sim?.w.tick > 20);
  const startup = await p.evaluate(() => ({
    labels: window.labels,
    renderer: sim.rendererName,
    adapter: sim.gpu?.adapter,
    backend: sim.backend.label,
  }));
  console.log(startup);
  assert.equal(startup.backend, "WebGPU");
  assert(!startup.labels.includes("CPU Worker"));
  assert.equal(workers.length, 0);
  for (const [id, backend] of [[5, "WebGPU"], [10, "WebGPU"], [0, "WebGPU"]]) {
    await p.click("#preset");
    await p.selectOption("#amount", "0");
    await p.click("#choose" + id);
    await p.waitForFunction(([id, label]) => sim.w.preset === id && sim.w.tick > 0 && sim.backend.label === label, [id, backend]);
    console.log(id, backend);
  }
  await p.goto((process.env.BASE || "http://localhost:5173/") + "?cpu");
  await p.waitForFunction(() => window.sim?.w.tick > 0);
  assert.equal(await p.locator("#backend").innerText(), "CPU Worker");
} finally {
  await browser.close();
}
