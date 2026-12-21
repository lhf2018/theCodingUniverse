import { SYSTEM, bodies } from "./system";
import { surfaces } from "./renderer/system";
import { holes } from "./renderer/holes";
import { library } from "./evolution/library";
import { storage } from "./storage";
import { timeline } from "./timeline";
import { analytics } from "./analytics";
import { editor } from "./rules/editor";
import "./style.css";
import { Engine } from "./engine";
import { Tools } from "./tools";
import { create, names, descriptions } from "./presets";
import {
  layout,
  click,
  icon,
  icons,
  $,
  num,
  bind,
  popup,
  toast,
  select,
} from "./ui";
import { overlay, layers } from "./overlay";
import { applyShare, applyShareCamera, readShare } from "./share";
import { showTour } from "./tour";
import { isWonder, WORM, wonders } from "./wonders";
import { wonderBar } from "./wonder-ui";
import { S, dt } from "./core";
layout();
const e = new Engine($("world")),
  t = new Tools(e);
const shared = readShare();
if (shared) applyShare(e, shared);
if (innerWidth < 900) document.body.classList.add("shut");
matchMedia("(max-width: 900px)").addEventListener("change", ({matches}) => {
  if (matches) document.body.classList.add("shut");
});
const draw = overlay(t),
  history = timeline(e),
  stats = analytics(e, t);
e.before = history.before;
e.edited = () => history.mark(true);
e.sampled = () => {
  stats();
  history.mark();
};
let playing = false,
  amount = isWonder(e.w.preset) ? (shared?.n ?? 20000) : e.w.data.length / S,
  seed = 41027;
function suspendExperiment(){
  const resumeTimeline=history.suspend();
  const {w,play,speed,cam}=e;
  const {yaw,pitch,radius,zoom,spin,free}=cam;
  const center=cam.center.clone(),target=cam.target.clone();
  const {follow,com}=t,ids=new Set(t.ids);
  const savedLayers={...layers}, scale=amount;
  return {
    name:names[w.preset],
    resume(){
      resumeTimeline();
      e.change(w);
      amount=scale;
      e.play=play;
      e.speed=speed;
      $("speed").innerHTML=speed+"× "+icon(icons.ChevronDown);
      Object.assign(cam,{yaw,pitch,radius,zoom,spin,free});
      cam.center.copy(center);cam.target.copy(target);
      $("orbit").classList.toggle("on",spin);
      Object.assign(layers,savedLayers);
      e.heat=+layers.heat;
      t.ids=ids;t.follow=follow;t.com=com;
    }
  }
}
let previous:ReturnType<typeof suspendExperiment>|undefined;
function leaveSystem(){
  $("pop").hidden=true;
  if(!previous){ start(0);return; }
  e.act(()=>{
    if(e.w.preset===SYSTEM)previous?.resume();
  });
}
click("backExperiment",leaveSystem);
function start(preset: number, chaos = false) {
  e.act(() => {
    const w = create(preset, amount, seed, chaos);
    if (innerWidth <= 900 && isWonder(preset)) document.body.classList.add("shut");
    w.r.samples = amount >= 500000 ? 64 : e.profile;
    if(preset===SYSTEM && e.w.preset!==SYSTEM)previous=suspendExperiment();
    e.change(w);
    history.clear();
    e.play = true;
    t.choose(0);
    t.ids.clear();
    t.reset();
  });
  $("pop").hidden = true;
}
const amounts = [5000, 20000, 100000, 500000, 1000000];
if (isWonder(e.w.preset) && !amounts.includes(amount)) amounts.push(amount);
const observations = wonderBar(e, start);
click("wonders", () => {
  popup("宇宙奇观", '<div class="gallery">'+wonders.map((w,i)=>
    '<button id="visit'+i+'" class="'+(e.w.preset===WORM+i?'on':'')+'"><img src="/wonders/'+w.key+'.jpg" alt=""><b>'+w.name+'</b><small>'+w.description+'</small></button>'
  ).join("")+'</div>');
  wonders.forEach((_,i)=>click("visit"+i,()=>start(WORM+i)));
});
click("preset", () => {
  popup(
    "实验预设",
    select(
      "模拟规模",
      "amount",
      amounts.map((x) => x.toLocaleString()),
      Math.max(0,amounts.indexOf(amount)),
    ) +
      num("随机种子", "seed", seed, 1, 4294967295) +
      "<hr>" +
      names
        .map(
          (name, i) =>
            (i===WORM?'<hr><h4>宇宙奇观</h4>':'')+'<button id="choose' +
            i +
            '">' +
            name +
            "</button> <small>" +
            descriptions[i] +
            "</small><br>",
        )
        .join(""),
  );
  bind("amount", (v) => (amount = amounts[v]));
  bind("seed", (v) => (seed = Math.round(v)));
  $("pop")
    .querySelector("section")!
    .insertAdjacentHTML(
      "beforeend",
      '<button id="chaos">三体 · 随机混沌</button>',
    );
  click("chaos", () => start(4, true));
  names.forEach((_, i) => click("choose" + i, () => start(i)));
});
click("play", () => (e.play = !e.play));
click("step", () => e.single());
click("restart", () => start(e.w.preset));
click("speed", () => {
  let speeds = [0.1, 0.5, 1, 2, 5, 10, 50];
  popup(
    "时间倍率",
    speeds
      .map((x) => '<button id="speed' + x + '">' + x + "×</button>")
      .join("") +
      num("自定义", "custom", e.speed, 0.01, 100) +
      "<small>每批最多 16 个物理步，实际倍率见性能监视。</small>",
  );
  function speed(v: number) {
    e.speed = v;
    $("speed").innerHTML = v + "× " + icon(icons.ChevronDown);
    $("pop").hidden = true;
  }
  speeds.forEach((v) => click("speed" + v, () => speed(v)));
  bind("custom", speed);
});
click("full", () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement
        .requestFullscreen()
        .catch(() => toast("当前窗口不支持全屏")),
);
click("monitor", () => {
  popup(
    "性能监视",
    '<p>WebGPU 适配器　<em id="device"></em></p><p>图形渲染器　<em id="graphics"></em></p><div id="perf"></div><hr>' +
      select(
        "引力精度",
        "quality",
        ["标准 · 开角较大", "高精度 · 开角适中", "极高精度 · 开角较小"],
        [64, 256, 512].indexOf(e.profile),
      ) +
      '<p>粒子较少时仍做精确两两计算。规模变大后改用 Barnes–Hut 树，提高精度会收紧开角。百万粒子建议先用标准档。</p><button id="dense">以 10 万粒子重启当前实验</button>',
  );
  $("device").textContent = e.gpu?.adapter || "未启用";
  $("graphics").textContent = e.rendererName || "浏览器未提供名称";
  bind("quality", (v) => {
    e.w.r.samples = [64, 256, 512][v];
  });
  $("dense").hidden = e.w.preset === 4;
  click("dense", () => {
    amount = 100000;
    start(e.w.preset);
  });
});
click("system", () => {
  if (e.w.preset !== SYSTEM) {
    start(SYSTEM);
    return;
  }
  popup(
    "天体导航",
    '<div class="systemActions"><button class="primary" id="leaveSystem">返回'+(previous?.name??names[0])+'</button><button id="overview">太阳系全景</button></div><div class="objects">' +
      bodies
        .map(
          (b, i) =>
            '<button id="object' +
            i +
            '"><i style="background:#' +
            b.color.toString(16) +
            '"></i>' +
            b.name +
            "<small>" +
            b.class +
            "</small></button>",
        )
        .join("") +
      '</div><p>天体表面采用放大显示，碰撞和引力使用模拟尺度。点击天体近看，R 回到全景。</p>',
  );
  click("leaveSystem",leaveSystem);
  click("overview", () => {
    t.choose(0);
    t.reset();
    t.ids.clear();
    $("pop").hidden = true;
  });
  bodies.forEach((b, j) =>
    click("object" + j, () => {
      const a = e.w.data;
      for (let i = 0; i < Math.min(a.length, 32 * S); i += S)
        if (a[i + 19] === 3 + j) {
          t.choose(0);
          t.ids.clear();
          t.ids.add(a[i + 15]);
          t.focus();
          $("pop").hidden = true;
          return;
        }
      toast("当前宇宙中该天体已移除");
    }),
  );
});
click("help", () =>
  popup(
    "操作指南",
    "<p>V 切换自由飞行，左拖转头，按住 W 前进、S 后退、A 左移、D 右移，Q 下降、E 上升。Shift 加速。右拖平移。</p><p>单击检查粒子，双击追踪，F 聚焦，R 复位。选择画笔后用 Alt + 滚轮调节深度。</p><p>引力工具放下吸引或排斥源。旋涡工具让圆圈里的粒子绕轴转动。</p><p>空格暂停或继续 · H 隐藏界面 · Esc 返回观察</p>",
  ),
);
const two = (x: number) => String(Math.floor(x)).padStart(2, "0");
e.frameHook = () => {
  observations.frame();
  const pending = e.backend === e.gpu ? (e.gpu?.pendingCaptures ?? 0) : 0;
  $("sink").hidden = !e.blackHole;
  if (e.blackHole) {
    let mass = 0,
      n = 0,
      primary = 0;
    for (let i = 0; i < e.w.data.length; i += S)
      if (e.w.data[i + 19] === 2 && e.w.data[i + 3] > 0) {
        if (!n) primary = e.w.data[i + 3];
        mass += e.w.data[i + 3];
        n++;
      }
    if (n) {
      $("massLive").textContent =
        n === 1
          ? "黑洞质量 " + primary.toFixed(3)
          : "黑洞合计 " + mass.toFixed(3);
      $("caught").textContent =
        "累计捕获 " + ((e.w.captured ?? 0) + pending).toLocaleString();
    }
  }
  t.frame();
  let small = document.body.matches(".shut,.clean");
  e.offset = history.split || small ? 0 : ($("rules").offsetWidth - 54) / 2;
  if (playing !== e.play) {
    playing = e.play;
    $("play").innerHTML = icon(playing ? icons.Pause : icons.Play);
    $("running").textContent = playing ? "运行中" : "已暂停";
    $("running").style.color = playing ? "" : "#ffc487";
  }
  const time = e.w.tick * dt;
  $("time").textContent =
    two(time / 3600) +
    ":" +
    two((time / 60) % 60) +
    ":" +
    two(time % 60) +
    "." +
    two((time * 100) % 100);
  $("count").textContent = (e.w.data.length / S - pending).toLocaleString(
    "en-US",
  );
  $("fps").textContent = "" + e.fps;
  $("backend").textContent = e.backend.label;
  $("rate").textContent = e.speed + "×";
  if ($("perf") && e.frames % 8 === 0)
    $("perf").innerHTML =
      "<p>" +
      (e.backend === e.cpu ? "CPU 模式 · " + e.reason + "<br>" : "") +
      e.algorithm +
      " · " +
      e.backend.label +
      "</p><p>渲染提交 " +
      e.renderMs.toFixed(2) +
      " ms · 物理批次 " +
      e.ms.toFixed(2) +
      " ms</p><p>" +
      e.hz +
      " Hz · 实际 " +
      (e.hz * dt).toFixed(2) +
      "× · 双缓冲 " +
      (e.w.data.byteLength / 5e5).toFixed(1) +
      " MB</p>";
};
const capture = storage(e, history.restore),
  surface = surfaces(),
  sink = holes();
e.after = () => {
  surface(e.w, e.cam);
  sink(e.w, e.cam);
  draw();
  history.frame();
  capture();
};
const render = editor(e);
e.failure = toast;
let lastPreset = -1;
e.update = () => {
  if (e.w.preset !== lastPreset) {
    if (lastPreset === SYSTEM || e.w.preset === SYSTEM || isWonder(lastPreset) || isWonder(e.w.preset))
      layers.grid = e.w.preset !== SYSTEM && !isWonder(e.w.preset);
    lastPreset = e.w.preset;
    showTour(e.w.preset);
  }
  seed = e.w.seed;
  observations.render();
  t.ids.clear();
  t.follow = t.com = false;
  t.choose(0);
  render();
  $("name").textContent = names[e.w.preset];
  $("system").innerHTML =
    icon(icons.Orbit) + (e.w.preset === SYSTEM ? "天体导航" : "太阳系");
  const inSystem=e.w.preset===SYSTEM;
  if(!inSystem)previous=undefined;
  $("backExperiment").hidden=!inSystem;
  $("backExperiment").innerHTML=icon(icons.ChevronLeft)+"返回"+(previous?.name??names[0]);
  $("system").classList.toggle("on", inSystem);
};
library(e, history.clear);
e.update();
$("backend").textContent = "初始化中";
$<HTMLButtonElement>("monitor").disabled = true;
e.init().then(() => {
  if (shared) applyShareCamera(e, shared);
  $("backend").textContent = e.backend.label;
  $<HTMLButtonElement>("monitor").disabled = false;
  if (import.meta.env.DEV) Object.assign(window, { sim: e, tool: t });
});
