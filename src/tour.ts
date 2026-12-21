import { names } from "./presets";
import { wonders } from "./wonders";
import { $ } from "./ui";

const tours = [
  "先看两座星盘靠近时拉出的潮汐尾。可暂停后改引力常数，再用分支对照。",
  "两颗恒星绕共同质心转。选中其中一颗，可以看到预测轨道和周期。",
  "热云正在膨胀。把时间倍率调高，观察粒子如何散开。",
  "点追踪，再注入气体。吸积盘内侧更亮，气体会螺旋落入黑洞。",
  "三个天体走八字轨道。打开混沌初值后，轨道会很快分开。",
  "六种粒子按局部关系聚集。改粒子生命矩阵，结构会跟着变。",
  "这里的引力是排斥。粒子会离开原来的团块，而不是继续坍缩。",
  "低速云团会在自身引力下收缩。可打开密度热力看中心变密。",
  "多层薄环各自绕转。选中一颗粒子，细线是它接下来的轨道。",
  "这个宇宙由种子决定。换一个种子，质量和作用关系都会重来。",
  "打开天体导航，近看地球云层、土星环缝和靠近太阳的彗尾。",
  "对照红巨星、白矮星、中子星和脉冲星。脉冲星喷流会推开附近气体。",
  "两颗黑洞会逐渐靠近并合。靠近的恒星可能先被潮汐撕开。",
  "行星和恒星靠近黑洞时会被拉成椭球，随后撕成朝向黑洞和远离黑洞的两股碎片流。",
  ...wonders.map(w=>w.tip),
];

export function showTour(preset: number) {
  const key = "genesis-tour-" + preset;
  let el = document.getElementById("tour");
  if (sessionStorage.getItem(key)) {
    if(el) el.hidden=true;
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.id = "tour";
    el.className = "panel";
    document.body.append(el);
  }
  el.hidden = false;
  el.innerHTML =
    "<h3>" +
    names[preset] +
    '</h3><section><p>' +
    tours[preset] +
    '</p><button id="tourClose">知道了</button></section>';
  $("tourClose").onclick = () => {
    sessionStorage.setItem(key, "1");
    el!.hidden = true;
  };
}
