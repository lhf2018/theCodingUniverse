import {
  createElement,
  Orbit,
  Atom,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Box,
  Activity,
  Cpu,
  FolderOpen,
  Camera,
  Maximize,
  Settings2,
  MousePointer2,
  Brush,
  Magnet,
  CircleDot,
  MoveUpRight,
  Sun,
  Snowflake,
  Scan,
  Trash2,
  Layers,
  Focus,
  RotateCcw,
  Play,
  Pause,
  StepForward,
  GitBranch,
  Plus,
  Bookmark,
  ChartNoAxesCombined,
  SlidersHorizontal,
  X,
  PanelRightClose,
  PanelRightOpen,
  ScanEye,
  Telescope,
  Orbit as Spin,
  CodeXml,
  HelpCircle,
  Expand,
  Shell,
  Waypoints,
  Video,
  Compass,
  Grid2x2,
  Eye,
  FileDown,
  Save,
} from "lucide";
export const icon = (i: Parameters<typeof createElement>[0]) =>
  createElement(i).outerHTML;
export const icons = {
  Orbit,
  Atom,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Box,
  Activity,
  Cpu,
  FolderOpen,
  Camera,
  Maximize,
  Settings2,
  MousePointer2,
  Brush,
  Magnet,
  CircleDot,
  MoveUpRight,
  Sun,
  Snowflake,
  Scan,
  Trash2,
  Layers,
  Focus,
  RotateCcw,
  Play,
  Pause,
  StepForward,
  GitBranch,
  Plus,
  Bookmark,
  ChartNoAxesCombined,
  SlidersHorizontal,
  X,
  PanelRightClose,
  PanelRightOpen,
  ScanEye,
  Telescope,
  Spin,
  CodeXml,
  HelpCircle,
  Expand,
  Shell,
  Waypoints,
  Video,
  Compass,
  Grid2x2,
  Eye,
  FileDown,
  Save,
};
export const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const click = (id: string, fn: () => void) => ($(id).onclick = fn);
export const btn = (id: string, t: string, i: keyof typeof icons, label = "") =>
  '<button id="' +
  id +
  '" title="' +
  t +
  '" aria-label="' +
  t +
  '">' +
  icon(icons[i]) +
  label +
  "</button>";
export function num(
  label: string,
  id: string,
  val: number,
  min = -1e5,
  max = 1e5,
  step = "any",
) {
  return (
    "<label>" +
    label +
    '<input type="number" id="' +
    id +
    '" value="' +
    val +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '"></label>'
  );
}
export function select(label: string, id: string, opts: string[], v = 0) {
  return (
    "<label>" +
    label +
    '<select id="' +
    id +
    '">' +
    opts
      .map(
        (s, i) =>
          '<option value="' +
          i +
          '" ' +
          (v === i ? "selected" : "") +
          ">" +
          s +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
export function bind(id: string, fn: (v: number) => void) {
  let el = $<HTMLInputElement>(id);
  el.onchange = () => {
    let v = Math.max(
      +(el.min || -Infinity),
      Math.min(+(el.max || Infinity), +el.value || 0),
    );
    el.value = String(v);
    fn(v);
  };
}
let timer = 0;
export function toast(s: string) {
  $("notice").textContent = s;
  $("notice").hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => ($("notice").hidden = true), 3000);
}
export function popup(title: string, body: string) {
  $("pop").innerHTML =
    "<h3>" +
    title +
    btn("close", "关闭", "X") +
    "</h3><section>" +
    body +
    "</section>";
  $("pop").hidden = false;
  click("close", () => ($("pop").hidden = true));
}
export const tools = [
  "观察",
  "画笔",
  "引力",
  "黑洞",
  "喷射",
  "旋涡",
  "超新星",
  "冻结",
  "框选",
  "删除",
];
export function layout() {
  document.body.innerHTML = `
 <div id="space"><main id="world"></main><canvas id="overlay"></canvas></div>
 <header>
 <div class="logo"><svg viewBox="0 0 42 42"><g transform="rotate(-38 21 21)" fill="none" stroke="currentColor" stroke-width="2"><circle cx="21" cy="21" r="14"/><ellipse cx="21" cy="21" rx="23" ry="7"/><circle cx="21" cy="21" r="4" fill="currentColor"/></g></svg>GENESIS</div>
 <button id="preset"><span id="name">星系碰撞</span>${icon(ChevronDown)}</button>
 ${btn("wonders","宇宙奇观","Shell","宇宙奇观")}
 <div class="tele"><b id="running">运行中</b><span title="模拟时间">${icon(Clock3)}<em id="time"></em></span><span title="模拟粒子">${icon(Atom)}<em id="count"></em></span><span>${icon(Activity)}<em id="fps"></em> FPS</span><button id="monitor">${icon(Cpu)}<em id="backend"></em></button><em id="rate"></em></div>
 <div class="right">${btn("explore", "自动探索", "Telescope")}${btn("file", "存档与分享", "FolderOpen")}${btn("shot", "保存截图", "Camera")}${btn("full", "全屏", "Maximize")}${btn("help", "操作指南", "HelpCircle")}</div>
 </header>
 <nav class="panel">${(["MousePointer2", "Brush", "Magnet", "CircleDot", "MoveUpRight", "Shell", "Sun", "Snowflake", "Scan", "Trash2"] as const).map((ic, i) => btn("t" + i, tools[i], ic, tools[i])).join("")}${btn("fold", "收起工具", "ChevronLeft")}</nav>
 <div id="tool" class="panel" hidden></div>
 <aside>
 <div class="panel" id="rules"><h3>${icon(SlidersHorizontal)}物理规律${btn("defaults", "重置规则", "RotateCcw")}${btn("collapse", "折叠面板", "PanelRightClose")}</h3>
 <div id="tabs"><button id="basic" class="on">基础参数</button><button id="advanced">公式编辑</button><button id="life">粒子生命</button></div>
 <section id="editor"></section></div>
 <div class="panel" id="stats"><h3>${icon(Activity)}实时观测${btn("detail", "科学数据", "Expand")}</h3><section id="readings"></section></div>
 </aside>
 ${btn("open", "展开面板", "PanelRightOpen")}
 <div id="wonderBar" class="panel" hidden></div>
 <div id="sink" class="panel" hidden><strong id="massLive"></strong><span id="caught"></span><button id="watch">追踪</button><button id="feed">注入气体</button></div>
 <div id="pilot" class="panel" hidden>
 <div class="row"><strong>自由飞行</strong><button id="leaveFlight">退出 · V</button></div>
 <div class="pad">${["Q 下降", "W 前进", "E 上升", "A 左移", "S 后退", "D 右移"].map((x) => '<button data-key="Key' + x[0] + '">' + x + "</button>").join("")}</div>
 <small>按住键或按钮移动 · Shift 加速<br>左拖转头 · 滚轮前后 · R 复位</small></div>
 <div id="view" class="panel">${btn("fly", "自由飞行 V · WASD 移动，Q/E 升降", "Compass", "自由飞行")}<button id="backExperiment" hidden></button><button id="system" title="太阳系与天体导航"></button>${btn("layers", "观测图层", "Layers")}${btn("orbit", "自动环绕", "Spin")}${btn("center", "重置视角 R", "Focus")}${btn("hide", "隐藏界面 H", "Eye")}</div>
 <footer class="panel"><div class="transport">${btn("restart", "重新开始", "RotateCcw")}${btn("play", "暂停或继续", "Pause")}${btn("step", "单步", "StepForward")}<button id="speed">1× ${icon(ChevronDown)}</button></div><div id="track"></div><div class="transport">${btn("mark", "创建快照", "Bookmark", "快照")}${btn("branch", "宇宙分支", "GitBranch", "分支")}</div></footer>
 <div id="pop" class="panel" hidden></div><div id="notice" hidden></div>
 `;
}
