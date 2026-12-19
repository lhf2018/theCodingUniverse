import { open } from "./session.mjs";
import { writeFileSync } from "node:fs";
let results = [];
for (let url of ["", "?cpu"]) {
  const { p, browser } = await open(url, 1440, 900);
  try {
    await p.waitForFunction(() => window.sim?.fps > 0);
    console.log(
      browser.version(),
      await p.evaluate(async () => {
        let a = (await navigator.gpu?.requestAdapter())?.info,
          g = document.createElement("canvas").getContext("webgl2");
        return [
          a?.vendor,
          a?.architecture,
          g.getParameter(
            g.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
          ),
        ];
      }),
    );
    for (const i of url ? [0, 1] : [0, 1, 2, 3, 4]) {
      await p.click("#preset");
      await p.selectOption("#amount", String(i));
      await p.click("#choose0");
      await p.waitForFunction(
        (i) =>
          sim.w.data.length / 20 ===
            [5000, 20000, 100000, 500000, 1000000][i] && sim.w.tick > 12,
        i,
      );
      await p.waitForTimeout(1200);
      const result = await p.evaluate(async () => {
        let begin = performance.now(),
          tick = sim.w.tick,
          frames = 0,
          ms = 0,
          render = 0;
        while (performance.now() - begin < 4500) {
          await new Promise(requestAnimationFrame);
          frames++;
          ms += sim.ms;
          render += sim.renderMs;
        }
        const secs = (performance.now() - begin) / 1000;
        return {
          backend: sim.backend.label,
          samples: sim.profile,
          n: sim.w.data.length / 20,
          fps: +(frames / secs).toFixed(1),
          hz: +((sim.w.tick - tick) / secs).toFixed(1),
          batchMs: +(ms / frames).toFixed(2),
          renderMs: +(render / frames).toFixed(2),
          finite: sim.w.data.every(Number.isFinite),
        };
      });
      results.push(result);
      console.log(JSON.stringify(result));
      writeFileSync(".temp/bench.json", JSON.stringify(results, null, 2));
    }
  } finally {
    await browser.close();
  }
}
