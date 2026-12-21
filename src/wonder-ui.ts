import { S, dt } from "./core";
import type { Engine } from "./engine";
import { $, click, icon, icons } from "./ui";
import { isWonder, WORM, WHITE, LENS, HALO, WEB, CLOUD } from "./wonders";

export function wonderBar(e: Engine, start: (preset: number) => void) {
  const bar = $("wonderBar");
  let last = -1,
    syncControl = () => {};
  function frame() {
    const { preset, tick, r, data: a, transits } = e.w;
    if (!isWonder(preset)) return;
    syncControl();
    if (last >= 0 && tick >= last && tick - last < 20) return;
    last = tick;
    const metric = $("wonderMetric");
    if (preset === WORM || preset === WHITE) {
      metric.textContent =
        (preset === WORM ? "已穿越 " : "已回收 ") +
        (transits ?? 0).toLocaleString();
    } else if (preset === LENS) {
      metric.textContent = r.lens === 0 ? "原像" : "薄透镜";
    } else if (preset === WEB) {
      metric.textContent = "演化 " + (tick * dt).toFixed(1) + " s";
    } else if (preset === HALO) {
      let sum = 0,
        n = 0;
      for (
        let i = 0;
        i < a.length;
        i += S * Math.max(1, Math.floor(a.length / S / 3000))
      ) {
        if (a[i] ** 2 + a[i + 1] ** 2 + a[i + 2] ** 2 > 22 ** 2) {
          sum += Math.hypot(a[i + 4], a[i + 5], a[i + 6]);
          n++;
        }
      }
      metric.textContent = "外圈均速 " + (n ? (sum / n).toFixed(2) : "—");
    } else {
      let stars = 0;
      for (let i = 19; i < a.length; i += S) if (a[i] === 1) stars++;
      metric.textContent = "恒星 " + stars;
    }
  }
  function render() {
    const p = e.w.preset;
    bar.hidden = !isWonder(p);
    $("wonders").classList.toggle("on", !bar.hidden);
    if (bar.hidden) return;
    const [key, label, min, max, step] = (
      [
        ["throat", "洞口半径", 1, 8, 0.1],
        ["cone", "喷射半角", 5, 70, 1],
        ["lens", "透镜强度", 0, 2, 0.01],
        ["halo", "暗物质晕", 0, 2, 0.01],
        ["drag", "空间阻尼", 0, 3, 0.01],
        ["forge", "成星阈值", 0, 4, 0.1],
      ] as const
    )[p - WORM];
    bar.innerHTML =
      '<strong id="wonderMetric"></strong><label>' +
      label +
      '<input type="range" id="wonderParam" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '"><output id="wonderValue"></output></label><button id="wonderAction"></button>';
    const slider = $<HTMLInputElement>("wonderParam");
    let previous = NaN;
    syncControl = () => {
      const v = e.w.r[key];
      if (v === previous) return;
      previous = v;
      slider.value = String(v);
      slider.style.setProperty("--p", (100 * (v - min)) / (max - min) + "%");
      $("wonderValue").textContent = key === "cone" ? v + "°" : v.toFixed(2);
      last = -1;
      const action = $("wonderAction");
      if (p === HALO || p === LENS)
        action.textContent = v === 0 ? "开启" : "关闭";
      else action.innerHTML = icon(icons.RotateCcw) + "重启";
    };
    slider.oninput = () => {
      e.w.r[key] = +slider.value;
      if (p === WEB || p === CLOUD) {
        const input = $<HTMLInputElement>(key);
        if (input) input.value = slider.value;
        const range = $<HTMLInputElement>("slider" + key);
        if (range) {
          range.value = slider.value;
          range.oninput?.(new Event("input"));
        }
      }
      frame();
    };
    click("wonderAction", () => {
      if (p === HALO || p === LENS) {
        slider.value = e.w.r[key] ? "0" : "1";
        slider.dispatchEvent(new Event("input"));
      } else start(p);
    });
    frame();
  }
  return { frame, render };
}
