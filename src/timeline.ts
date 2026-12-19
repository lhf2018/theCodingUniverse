import { surfaces } from "./renderer/system";
import { S, dt, type State, type Rules } from "./core";
import { Engine } from "./engine";
import { CPU } from "./compute/backend";
import { GL } from "./renderer/gl";
import { Camera } from "./renderer/camera";
import { $, click, popup, toast, num, bind } from "./ui";
export function timeline(e: Engine) {
  const snapshots: State[] = [],
    branches: State[] = [],
    events: { tick: number; r: Rules }[] = [];
  let last = "",
    index = 0,
    base = 0,
    head = 0,
    scrub = false;
  const surface = surfaces(true);
  const other = new CPU(),
    replay = new CPU(),
    cam = new Camera(),
    canvas = document.createElement("canvas");
  canvas.id = "compare";
  canvas.hidden = true;
  $("space").append(canvas);
  const tag = document.createElement("div");
  tag.id = "difference";
  tag.hidden = true;
  document.body.append(tag);
  let split: State | undefined, renderer: GL | undefined;
  $("track").innerHTML =
    '<div id="marks"></div><input id="rewind" type="range" min="0" max="1" value="0" step="1" title="拖动恢复历史"><small id="ticks"></small>';
  const range = $<HTMLInputElement>("rewind");
  function mark(force = false) {
    if (
      e.w.tick < head &&
      snapshots.length &&
      snapshots.at(-1)!.tick > e.w.tick
    )
      return;
    if (!force && e.w.tick - (snapshots.at(-1)?.tick ?? -200) < 120) return;
    if (snapshots.at(-1)?.tick === e.w.tick) snapshots.pop();
    snapshots.push(structuredClone(e.w));
    while (
      snapshots.length > 1 &&
      (snapshots.length > 80 ||
        snapshots.reduce((s, w) => s + w.data.byteLength, 0) > 192e6)
    )
      snapshots.shift();
    base = snapshots[0].tick;
    while (events.length > 1 && events[1].tick <= base) events.shift();
  }
  let wasShut = false,
    oldZoom = 0;
  function stop() {
    if (split) {
      document.body.classList.toggle("shut", wasShut);
      e.cam.zoom = oldZoom;
    }
    e.compare = false;
    split = undefined;
    canvas.hidden = tag.hidden = true;
    $("world").style.width = "";
    $("space").classList.remove("split");
  }
  function clear() {
    snapshots.length = events.length = 0;
    last = "";
    head = e.w.tick;
    stop();
    mark(true);
  }
  // Keep a single suspended timeline while visiting the stellar system.
  // The old world and snapshots are detached, so particle buffers need no copy.
  function suspend() {
    stop();
    const saved = { snapshots: snapshots.splice(0), events: events.splice(0), last, base, head, index };
    return () => {
      stop();
      snapshots.splice(0,snapshots.length,...saved.snapshots);
      events.splice(0,events.length,...saved.events);
      ({last,base,head,index}=saved);
      scrub=false;
    };
  }
  function restore(w: State) {
    e.play = false;
    e.change(structuredClone(w));
    clear();
    $("pop").hidden = true;
  }
  function branch() {
    popup(
      "平行宇宙",
      "<p>复制当前完整状态，切换后各分支独立演化。</p>" +
        branches
          .map(
            (w, i) =>
              '<button id="br' +
              i +
              '" class="' +
              (index === i ? "on" : "") +
              '">宇宙 ' +
              String.fromCharCode(65 + i) +
              " · " +
              ((i === index ? e.w : w).tick * dt).toFixed(2) +
              "s</button>",
          )
          .join("") +
        '<br><button id="fork">从此刻创建分支</button><hr>' +
        num("对照组 G", "contrastG", e.w.r.G * 2, -10, 10) +
        '<button id="compareStart">同初态同步对照</button><button id="compareStop">退出对照</button><p>对照组使用相同相机与步数，显示共有样本的平均位置差。</p>',
    );
    branches.forEach((_, i) =>
      click("br" + i, () =>
        e.act(() => {
          branches[index] = structuredClone(e.w);
          index = i;
          restore(branches[i]);
        }, true),
      ),
    );
    click("fork", () =>
      e.act(() => {
        if (
          branches.length >= 8 ||
          branches.reduce((s, w) => s + w.data.byteLength, 0) +
            e.w.data.byteLength >
            256e6
        ) {
          toast("分支已达内存上限");
          return;
        }
        branches[index] = structuredClone(e.w);
        index = branches.push(structuredClone(e.w)) - 1;
        restore(e.w);
        toast("已创建宇宙 " + String.fromCharCode(65 + index));
      }, true),
    );
    click("compareStart", () =>
      e.act(() => {
        stop();
        e.compare = true;
        wasShut = document.body.classList.contains("shut");
        document.body.classList.add("shut");
        oldZoom = e.cam.zoom;
        e.cam.zoom *= Math.max(1, (2.9 * innerHeight) / innerWidth);
        split = structuredClone(e.w);
        split.r.G = Math.min(
          10,
          Math.max(-10, +$<HTMLInputElement>("contrastG").value),
        );
        canvas.hidden = tag.hidden = false;
        $("world").style.width = "50%";
        $("space").classList.add("split");
        renderer ??= new GL(canvas);
        $("pop").hidden = true;
      }, true),
    );
    click("compareStop", () => {
      stop();
      $("pop").hidden = true;
    });
  }
  branches.push(structuredClone(e.w));
  click("branch", branch);
  click("mark", () =>
    e.act(() => {
      mark(true);
      toast("已保存时间快照");
    }, true),
  );
  range.oninput = () => {
    scrub = true;
    e.play = false;
  };
  range.onchange = () => {
    const tick = +range.value;
    e.play = false;
    e.act(async () => {
      let point = snapshots.findLast((w) => w.tick <= tick);
      if (!point) {
        scrub = false;
        return;
      }
      let w = structuredClone(point);
      const run = async (end: number) => {
        while (w.tick < end) await replay.run(w, Math.min(end - w.tick, 32));
      };
      for (let event of events)
        if (event.tick >= point.tick && event.tick < tick) {
          await run(event.tick);
          w.r = structuredClone(event.r);
        }
      await run(tick);
      stop();
      e.change(w);
      e.play = false;
      scrub = false;
    }, true);
  };
  const before = (n: number) => {
    if (e.w.tick < head) {
      while (snapshots.length && snapshots.at(-1)!.tick > e.w.tick)
        snapshots.pop();
      while (events.length && events.at(-1)!.tick >= e.w.tick) events.pop();
      head = e.w.tick;
      last = "";
    }
    let str = JSON.stringify(e.w.r);
    if (last !== str) {
      events.push({ tick: e.w.tick, r: structuredClone(e.w.r) });
      last = str;
    }
    return split ? other.run(split, n) : Promise.resolve();
  };
  function frame() {
    head = Math.max(head, e.w.tick);
    if (!scrub) {
      range.min = String(base);
      range.max = String(Math.max(base + 1, head));
      range.value = String(e.w.tick);
      const p = (100 * (e.w.tick - base)) / Math.max(1, head - base);
      range.style.setProperty("--p", p + "%");
    }
    if (e.frames % 6 === 0) {
      $("marks").innerHTML = snapshots
        .map(
          (w) =>
            '<i style="left:' +
            (100 * (w.tick - base)) / Math.max(1, head - base) +
            '%"></i>',
        )
        .join("");
      $("ticks").innerHTML = Array.from(
        { length: 6 },
        (_, i) =>
          "<span>" +
          ((base + ((head - base) * i) / 5) * dt).toFixed(1) +
          "s</span>",
      ).join("");
    }
    if (!split) surface(undefined, cam);
    if (split && renderer) {
      const c = e.cam;
      cam.center.copy(c.center);
      cam.target.copy(c.center);
      cam.yaw = c.yaw;
      cam.pitch = c.pitch;
      cam.radius = cam.zoom = c.radius;
      cam.update(c.w, c.h, c.offset, 0);
      renderer.draw(split, cam, e.heat);
      surface(split, cam);
      const a = e.w.data,
        b = split.data;
      let sum = 0,
        m = 0;
      for (
        let i = 0;
        i < Math.min(a.length, b.length);
        i += S * Math.max(1, Math.ceil(a.length / S / 500))
      )
        if (a[i + 15] === b[i + 15]) {
          sum += Math.hypot(
            a[i] - b[i],
            a[i + 1] - b[i + 1],
            a[i + 2] - b[i + 2],
          );
          m++;
        }
      tag.textContent =
        "G " +
        e.w.r.G +
        "  /  G " +
        split.r.G +
        "    Δx ≈ " +
        (m ? (sum / m).toFixed(3) : "—");
    }
  }
  clear();
  return {
    suspend,
    clear,
    mark,
    frame,
    before,
    restore,
    get split() {
      return !!split;
    },
  };
}
