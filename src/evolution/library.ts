import { type Rules } from "../core";
import { click, $, popup, toast } from "../ui";
import { create } from "../presets";
import type { Engine } from "../engine";
export type Result = {
  score: number;
  seed: number;
  r: Rules;
  groups: number;
  change: number;
  motion: number;
  novelty: number;
};
export function library(e: Engine, reset: () => void) {
  let pool: Result[] = JSON.parse(localStorage.getItem("experiments") || "[]"),
    trial = 0;
  let worker: Worker | undefined;
  function render() {
    if (!$("results")) return;
    $("search").textContent = worker
      ? "停止探索 · " + trial + "/24"
      : "开始探索";
    $("results").innerHTML = pool
      .map(
        (a, i) =>
          '<div class="row"><strong>' +
          a.score.toFixed(1) +
          " 分</strong> " +
          a.groups +
          " 密集区 · 新颖度 " +
          a.novelty.toFixed(2) +
          ' <button id="result' +
          i +
          '">载入</button></div>',
      )
      .join("");
    pool.forEach((a, i) =>
      click("result" + i, () => {
        e.act(() => {
          let w = create(5, 240, a.seed);
          w.r = structuredClone(a.r);
          e.change(w);
          reset();
          e.play = true;
          $("pop").hidden = true;
          clickLife();
        });
      }),
    );
  }
  function clickLife() {
    $("life").click();
  }
  click("explore", () => {
    popup(
      "自动探索 · 实验库",
      '<p>每轮演化 24 组粒子生命规则。根据密度层次、团簇、分布熵、运动、稳定性、存活和新颖度评分，保留前 10 组。</p><button class="primary" id="search">开始探索</button><div id="results"></div>',
    );
    click("search", () => {
      if (worker) {
        worker.terminate();
        worker = undefined;
        render();
        return;
      }
      trial = 0;
      worker = new Worker(new URL("./worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }) => {
        pool = data.pool;
        trial = data.trial;
        localStorage.setItem("experiments", JSON.stringify(pool));
        if (trial === 24) {
          worker?.terminate();
          worker = undefined;
          toast("探索完成，实验已保存");
        }
        render();
      };
      worker.postMessage({ seed: Date.now(), pool });
      render();
    });
    render();
  });
}
