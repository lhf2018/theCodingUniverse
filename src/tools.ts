import { bodySize, bodies, SYSTEM, displayPosition } from "./system";
import { imagesAt, lensGeometry } from "./renderer/optics";
import { LENS } from "./wonders";
import { type V, type Field, S, clamp, put, palette, rng } from "./core";
import { stellarLabel } from "./stellar";
import type { Engine } from "./engine";
import { addGas } from "./accretion";
import { $, btn, tools, click, num, select, bind, toast } from "./ui";
export const xyz = (a: Float32Array, i: number): V => [
  a[i],
  a[i + 1],
  a[i + 2],
];
export function orbitNote(w: { data: Float32Array; r: { G: number } }, i: number) {
  const a = w.data;
  const speed = Math.hypot(a[i + 4], a[i + 5], a[i + 6]);
  let host = -1,
    best = 0;
  for (let j = 0; j < a.length; j += S) {
    if (j === i || a[j + 3] <= best) continue;
    best = a[j + 3];
    host = j;
  }
  if (host < 0 || w.r.G <= 0)
    return "<p class=\"hint\">速度 " + speed.toFixed(3) + " u/s</p>";
  const dx = a[i] - a[host],
    dy = a[i + 1] - a[host + 1],
    dz = a[i + 2] - a[host + 2];
  const dist = Math.hypot(dx, dy, dz) || 1e-6;
  const mu = w.r.G * (a[host + 3] + a[i + 3]);
  const vx = a[i + 4] - a[host + 4],
    vy = a[i + 5] - a[host + 5],
    vz = a[i + 6] - a[host + 6];
  const v2 = vx * vx + vy * vy + vz * vz;
  const energy = v2 / 2 - mu / dist;
  const period =
    energy < 0 ? (2 * Math.PI * Math.sqrt((-mu / (2 * energy)) ** 3 / mu)).toFixed(2) : "非束缚";
  return (
    "<p class=\"hint\">速度 " +
    speed.toFixed(3) +
    " u/s · 相对主天体周期 " +
    period +
    (period === "非束缚" ? "" : " s") +
    "。画面上的细线是预测轨道。</p>"
  );
}
export class Tools {
  cfg = {
    radius: 3,
    density: 60,
    mass: 0.06,
    temp: 1,
    type: 1,
    shape: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    k: 2400,
    spin: 28,
    captureRadius: 1.45,
    holeMass: 2400,
    axis: 2,
    swirl: 22,
    depth: 0,
    permanent: 1,
  };
  mode = 0;
  ids = new Set<number>();
  follow = false;
  com = false;
  down = false;
  start = [0, 0];
  mouse = [0, 0];
  field?: Field;
  last = 0;
  visible = false;
  extra = () => {};
  flight(active: boolean) {
    this.follow = this.com = false;
    if (active) this.choose(0);
    this.e.cam.setFree(active);
    $("orbit").classList.remove("on");
  }
  constructor(public e: Engine) {
    const cam = e.cam,
      root = e.root;
    tools.forEach((_, i) =>
      click("t" + i, () =>
        this.mode === i && i ? this.choose(0) : this.choose(i),
      ),
    );
    this.choose(0);
    click("fold", () => document.body.classList.toggle("fold"));
    click("collapse", () => document.body.classList.add("shut"));
    click("open", () => document.body.classList.remove("shut"));
    click("hide", () => document.body.classList.add("clean"));
    click("orbit", () => {
      if (cam.free) this.flight(false);
      $("orbit").classList.toggle("on", (cam.spin = !cam.spin));
    });
    click("fly", () => this.flight(!cam.free));
    click("leaveFlight", () => this.flight(false));
    for (const btn of document.querySelectorAll<HTMLButtonElement>(
      "[data-key]",
    )) {
      const key = btn.dataset.key!;
      btn.onpointerdown = (m) => {
        m.preventDefault();
        btn.setPointerCapture(m.pointerId);
        cam.held.add(key);
      };
      btn.onlostpointercapture =
        btn.onpointercancel =
        btn.onpointerup =
          () => cam.held.delete(key);
    }
    click("watch", () => {
      const i = e.w.data.findIndex((v, k) => k % S === 19 && v === 2) - 19;
      if (i < 0) return;
      this.choose(0);
      this.ids.clear();
      this.ids.add(e.w.data[i + 15]);
      this.focus();
      cam.zoom = e.w.data[i + 7] * 22;
    });
    click("feed", () =>
      e.act(() => {
        addGas(e.w);
        toast(e.play ? "已注入 1,200 个气体粒子" : "已注入物质，按空格继续");
      }, true),
    );
    click("center", () => this.reset());
    root.oncontextmenu = (m) => m.preventDefault();
    root.onwheel = (m) => {
      m.preventDefault();
      if (m.altKey && this.mode) {
        this.cfg.depth = clamp(this.cfg.depth + m.deltaY * 0.0005, -0.95, 3);
        if ($("depth"))
          $<HTMLInputElement>("depth").value = this.cfg.depth.toFixed(2);
      } else cam.wheel(m.deltaY);
    };
    root.onpointerdown = (m) => {
      root.setPointerCapture(m.pointerId);
      this.visible = true;
      this.start = this.mouse = [m.clientX, m.clientY];
      if (m.button !== 0) return;
      this.down = true;
      this.last = 0;
      this.apply();
    };
    root.onpointerleave = () => (this.visible = false);
    root.onpointermove = (m) => {
      this.visible = true;
      this.mouse = [m.clientX, m.clientY];
      if (m.buttons === 2 || (m.buttons === 1 && !this.mode)) {
        if (m.buttons === 2) this.follow = this.com = false;
        cam.drag(m.movementX, m.movementY, m.buttons === 2);
      }
      if (this.down && (this.mode === 2 || this.mode === 5) && this.field)
        this.field.p = this.point();
    };
    root.onpointerup = (m) => {
      if (m.button !== 0) return;
      const [x, y] = this.start,
        mode = this.mode;
      if (mode === 4)
        this.paint(this.point(this.start), this.velocity(), false);
      if (mode === 8 || (!mode && Math.hypot(x - m.clientX, y - m.clientY) < 4))
        this.pick(mode === 8);
      if (mode === 2 && !this.cfg.permanent)
        e.w.r.fields = e.w.r.fields.filter((f) => f !== this.field);
      this.down = false;
    };
    root.ondblclick = () => {
      if (!this.mode) {
        this.pick(false);
        this.focus();
      }
    };
    window.onkeydown = (m) => {
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(
          (m.target as HTMLElement).tagName,
        )
      )
        return;
      cam.keys.add(m.code);
      if (m.repeat) return;
      if (m.code === "Space") {
        m.preventDefault();
        e.play = !e.play;
      }
      if (m.code === "KeyV") this.flight(!cam.free);
      if (m.code === "KeyH") document.body.classList.toggle("clean");
      if (m.code === "KeyR") this.reset();
      if (m.code === "KeyF") this.focus();
      if (m.code === "Escape") {
        if (cam.free) this.flight(false);
        $("pop").hidden = true;
        this.choose(0);
        document.body.classList.remove("clean");
      }
    };
    window.onkeyup = (m) => cam.keys.delete(m.code);
    window.onblur = () => {
      cam.keys.clear();
      cam.held.clear();
      this.down = false;
    };
  }
  reset() {
    this.follow = this.com = false;
    this.e.resetCamera();
    $("orbit").classList.remove("on");
  }
  point(p = this.mouse) {
    return this.e.cam.point(p[0], p[1], this.cfg.depth);
  }
  velocity(): V {
    let a = this.point(this.start),
      b = this.point();
    return b.map((v, i) => v - a[i]) as V;
  }
  choose(mode: number) {
    if (mode && this.e.cam.free) this.flight(false);
    $("t" + this.mode).classList.remove("on");
    this.mode = mode;
    $("t" + mode).classList.add("on");
    this.down = false;
    this.e.root.style.cursor = mode ? "crosshair" : "grab";
    let c = this.cfg,
      el = $("tool");
    el.hidden = !mode;
    if (!mode) return;
    if (mode !== 0) {
      this.ids.clear();
      this.follow = false;
    }
    const paint = mode === 1 || mode === 4;
    const options: Record<string, string[]> = {
      shape: ["球形", "圆盘", "立方体", "螺旋", "环形", "射线"],
      type: ["红", "蓝", "绿", "黄", "紫", "青"],
      axis: ["X", "Y", "Z"],
      permanent: ["松开移除", "保留"],
    };
    let fields: string[] = [];
    const input = (
      key: keyof typeof c,
      name: string,
      min = -10000,
      max = 10000,
    ) => {
      fields.push(key);
      return options[key]
        ? select(name, key, options[key], c[key])
        : num(name, key, c[key], min, max);
    };
    el.innerHTML =
      "<h3>" +
      tools[mode] +
      btn("exit", "关闭", "X") +
      "</h3><section>" +
      (mode === 8
        ? "拖动框选屏幕内的粒子。"
        : input("depth", "深度 · Alt + 滚轮", -0.95, 3)) +
      (mode !== 8 && mode !== 2
        ? input(
            mode === 3 ? "captureRadius" : mode === 5 ? "swirl" : "radius",
            mode === 3 ? "捕获半径" : "作用半径",
            0.01,
            500,
          )
        : "") +
      (paint
        ? input("shape", "形状") +
          input("density", "每批数量", 1, 5000) +
          input("mass", "粒子质量", 0.0001) +
          input("temp", "温度", 0.01, 10) +
          input("type", "类型") +
          (mode === 1
            ? ["vx", "vy", "vz"].map((k) => input(k as "vx", k)).join("")
            : "<p>拖动决定初速度，松开喷射。</p>")
        : "") +
      (mode === 2 || mode === 3 || mode === 5
        ? input(
            mode === 3 ? "holeMass" : mode === 5 ? "spin" : "k",
            mode === 3 ? "黑洞质量" : "强度 ±",
            mode === 3 ? 1 : -1e5,
            1e5,
          )
        : "") +
      (mode === 2 ? input("permanent", "持续方式") : "") +
      (mode === 5 ? input("axis", "旋转轴") : "") +
      (mode === 1
        ? "<p class=\"hint\">按住拖动生成粒子。形状、数量、质量和初速度在下方设置。Alt + 滚轮改变放置深度。</p>"
        : "") +
      (mode === 4
        ? "<p class=\"hint\">按下确定起点，拖到终点后松开。拖动方向和距离决定喷出粒子的初速度。</p>"
        : "") +
      (mode === 2
        ? "<p class=\"hint\">点击星空放下一个引力源。正强度把周围粒子拉过来，负强度向外推开。距离越近，拉得越猛。按住拖动可移动位置。选「保留」后松手仍继续作用。</p>"
        : "") +
      (mode === 5
        ? "<p class=\"hint\">点击放下一个旋涡。只有圆圈里的粒子会绕所选轴转动，圆外不受影响。正强度按右手方向转，负强度反向。按住拖动可移动位置。</p>"
        : "") +
      (mode === 3
        ? "<p>点击星群旁放置。接近黑洞的气体会损失角动量，进入捕获半径才并入黑洞。可用上方「注入气体」补充物质。</p>" +
          num("吸积耗散 · 0 关闭", "loss", this.e.w.r.accretion ?? 0.28, 0, 2) +
          "<p>牛顿引力与视觉透镜近似。质量和半径用于新黑洞，耗散实时生效。</p>"
        : "") +
      (mode === 7
        ? "<p class=\"hint\">点击放下冻结区。圈内粒子停在原地，速度保持不变，但仍对外产生引力。</p>"
        : "") +
      (mode === 6
        ? "<p class=\"hint\">点击一颗天体，把它炸成 128 份向外飞散，附近粒子也会被推开。</p>"
        : "") +
      (mode === 9
        ? "<p class=\"hint\">点击后，作用半径球内的粒子会被删掉。可先调半径再点。</p>"
        : "") +
      ([2, 5, 7].includes(mode)
        ? '<button id="clearFields">清除全部固定场</button>'
        : "") +
      "</section>";
    click("exit", () => this.choose(0));
    if ($("loss")) bind("loss", (v) => (this.e.w.r.accretion = v));
    if ($("clearFields")) click("clearFields", () => (this.e.w.r.fields = []));
    for (let key of fields as (keyof typeof c)[])
      bind(key, (v) => (c[key] = v));
  }
  apply() {
    const c = this.cfg,
      e = this.e,
      p = this.point(),
      m = this.mode;
    this.last = performance.now();
    if (m === 1 || m === 3) this.paint(p, [c.vx, c.vy, c.vz], m === 3);
    if ([2, 5, 7].includes(m)) {
      let axis: V = [0, 0, 0];
      axis[c.axis] = 1;
      this.field = {
        kind: m === 2 ? "gravity" : m === 5 ? "vortex" : "freeze",
        p,
        axis,
        k: m === 5 ? c.spin : c.k,
        r: m === 5 ? c.swirl : c.radius,
      };
      e.w.r.fields.push(this.field);
      if (m === 2)
        toast(
          c.k >= 0
            ? "引力源已放下：周围粒子会被拉过来"
            : "引力源已放下：周围粒子会被推开",
        );
      if (m === 5)
        toast(
          "旋涡已放下：圆圈里的粒子会绕 " +
            "XYZ"[c.axis] +
            " 轴" +
            (c.spin >= 0 ? "转动" : "反向转动"),
        );
    }
    if (m === 9)
      e.act(() => {
        const a = e.w.data;
        this.ids.clear();
        for (let i = 0; i < a.length; i += S)
          if (
            Math.hypot(a[i] - p[0], a[i + 1] - p[1], a[i + 2] - p[2]) <=
            c.radius
          )
            this.ids.add(a[i + 15]);
        this.remove();
      }, true);
    if (m === 6) {
      this.pick(false);
      if (this.ids.size) e.act(() => this.nova(), true);
      else this.choose(6);
    }
  }
  paint(p: V, v: V, hole: boolean) {
    const c = { ...this.cfg },
      e = this.e;
    e.act(() => {
      let w = e.w,
        n = w.data.length / S,
        num = hole ? 1 : Math.floor(c.density),
        a = new Float32Array((n + num) * S),
        u = rng(w.seed + w.next);
      a.set(w.data, hole ? S : 0);
      for (let j = 0; j < num; j++) {
        let t = u() * Math.PI * 2,
          d = c.radius * Math.sqrt(u()),
          z = (2 * u() - 1) * c.radius;
        if (c.shape === 0)
          d = Math.sqrt(c.radius ** 2 - z * z) * Math.sqrt(u());
        if (c.shape === 3) t = (d / c.radius) * 14;
        if (c.shape === 4) d = c.radius;
        let x = d * Math.cos(t),
          y = d * Math.sin(t);
        if (c.shape === 2) {
          x = c.radius * (2 * u() - 1);
          y = c.radius * (2 * u() - 1);
        }
        if (c.shape === 5) x = y = 0;
        if (![0, 2, 5].includes(c.shape)) z *= 0.06;
        put(
          a,
          hole ? 0 : n + j,
          w.next++,
          hole ? p : [p[0] + x, p[1] + y, p[2] + z],
          hole ? [0, 0, 0] : v,
          hole ? c.holeMass : clamp(c.mass, w.r.low, w.r.high),
          hole ? 0xff9042 : palette[c.type],
          hole ? c.captureRadius : 0.05,
          c.type,
          c.temp,
          hole ? 2 : 0,
        );
      }
      w.data = a;
      if (hole) {
        e.countHoles();
        if (!e.play) toast("黑洞已放置 · 按空格继续");
        else if (w.r.G <= 0 || w.r.formula)
          toast("当前引力被关闭、反转或使用自定义公式");
      }
    }, true);
  }
  pick(box: boolean) {
    const lens=this.e.w.preset===LENS ? lensGeometry(this.e.cam,this.e.w.r.lens) : undefined;
    let a = this.e.w.data,
      [x, y] = this.mouse,
      [sx, sy] = this.start,
      best = 196,
      cam = this.e.cam;
    this.ids.clear();
    this.follow = this.com = false;
    for (let i = 0; i < a.length; i += S) {
      let [u, v, z] = cam.project(a[i], a[i + 1], a[i + 2]);
      if (z > 1 || z < -1) continue;
      if(lens){
        for(const [px,py] of imagesAt(lens,u,v)){
          if(box){
            if((px-sx)*(px-x)<=0 && (py-sy)*(py-y)<=0)this.ids.add(a[i+15]);
          }else{
            const d=(px-x)**2+(py-y)**2;
            if(d<best){best=d;this.ids.clear();this.ids.add(a[i+15]);}
          }
        }
        continue;
      }
      if (box) {
        if ((u - sx) * (u - x) <= 0 && (v - sy) * (v - y) <= 0)
          this.ids.add(a[i + 15]);
      } else {
        let d = ((u - x) ** 2 + (v - y) ** 2) / (a[i + 19] ? 4 : 1);
        if (a[i + 19] >= 3) {
          const m = cam.matrix.elements;
          const depth =
            m[3] * a[i] + m[7] * a[i + 1] + m[11] * a[i + 2] + m[15];
          const screenRadius =
            (bodySize(a[i + 19], a[i + 7]) * cam.radius) / (cam.unit * depth);
          if (depth > 0 && d * 4 <= screenRadius ** 2) d = z - 1;
        }
        if (d < best) {
          best = d;
          this.ids.clear();
          this.ids.add(a[i + 15]);
        }
      }
    }
    this.inspect();
  }
  selected() {
    let a = this.e.w.data,
      list: number[] = [];
    for (let i = 0; i < a.length; i += S)
      if (this.ids.has(a[i + 15])) list.push(i);
    return list;
  }
  focus() {
    if (!this.ids.size) return;
    if (this.e.cam.free) this.flight(false);
    this.follow = true;
    this.com = false;
    const a = this.e.w.data,
      i = this.selected()[0],
      kind = a[i + 19];
    const body = bodies[kind - 3];
    this.e.cam.zoom =
      kind >= 3
        ? bodySize(kind, a[i + 7]) *
          (body?.rings ? 8.8 : body?.parent !== undefined ? 14 : body?.ecc ? 10 : 6)
        : Math.min(this.e.cam.radius, 24);
  }
  inspect() {
    if (!this.ids.size) {
      $("tool").hidden = true;
      return;
    }
    let list = this.selected(),
      a = this.e.w.data,
      i = list[0];
    if (i === undefined) return;
    const keys = [
      "X",
      "Y",
      "Z",
      "质量",
      "Vx",
      "Vy",
      "Vz",
      "半径",
      "Ax",
      "Ay",
      "Az",
      "类型",
      "电荷",
      "温度",
      "年龄",
      "ID",
      "R",
      "G",
      "B",
      "天体",
    ];
    $("tool").hidden = false;
    $("tool").innerHTML =
      "<h3>" +
      (list.length === 1 && bodies[a[i + 19] - 3]
        ? bodies[a[i + 19] - 3].name + " · " + bodies[a[i + 19] - 3].class
        : list.length === 1 && stellarLabel(a[i + 19])
          ? stellarLabel(a[i + 19])
          : "已选 " + list.length + " 粒子") +
      btn("exit", "关闭", "X") +
      '</h3><section><button id="follow">追踪质心</button><button id="copy">复制</button><button id="del">删除</button>' +
      (list.length === 1 ? orbitNote(this.e.w, i) : "") +
      keys
        .map((k, j) =>
          [8, 9, 10, 14, 15, 19].includes(j)
            ? "<label>" +
              k +
              '<em id="read' +
              j +
              '">' +
              a[i + j].toFixed(3) +
              "</em></label>"
            : num(
                k,
                "prop" + j,
                +a[i + j].toPrecision(6),
                [3, 7].includes(j) ? 0.00001 : j >= 11 && j !== 12 ? 0 : -1e5,
                j === 11 ? 5 : j >= 16 ? 1 : 1e5,
              ),
        )
        .join("") +
      "</section>";
    click("exit", () => {
      this.ids.clear();
      this.follow = false;
      this.choose(0);
    });
    click("follow", () => this.focus());
    click("del", () => this.e.act(() => this.remove(), true));
    click("copy", () =>
      this.e.act(() => {
        let w = this.e.w,
          a = w.data,
          list = this.selected(),
          b = new Float32Array(a.length + S * list.length);
        b.set(a);
        list.forEach((i, j) => {
          let k = a.length + j * S;
          b.set(a.subarray(i, i + S), k);
          b[k] += 4;
          b[k + 15] = w.next++;
          if (b[k + 19] >= 3) b[k + 19] = 1;
        });
        w.data = b;
      }, true),
    );
    keys.forEach((_, j) => {
      if ($("prop" + j))
        bind("prop" + j, (v) =>
          this.e.act(() => {
            for (let k of this.selected())
              this.e.w.data[k + j] = j === 11 ? Math.round(v) : v;
          }, true),
        );
    });
  }
  remove() {
    let w = this.e.w,
      a = w.data,
      n = 0;
    for (let i = 0; i < a.length; i += S)
      if (!this.ids.has(a[i + 15])) {
        a.copyWithin(n, i, i + S);
        n += S;
      }
    w.data = a.slice(0, n);
    this.ids.clear();
    this.follow = false;
    this.e.countHoles();
    if (this.mode !== 9) this.choose(0);
  }
  nova() {
    const w = this.e.w,
      i = this.selected()[0];
    if (i === undefined) return;
    const a = w.data,
      b = new Float32Array(a.length + 127 * S);
    b.set(a);
    const p = xyz(a, i),
      v = xyz(a, i + 4),
      m = a[i + 3],
      R = this.cfg.radius;
    let energy = 0;
    for (let j = 0; j < a.length; j += S) {
      let d = Math.hypot(a[j] - p[0], a[j + 1] - p[1], a[j + 2] - p[2]);
      if (!d || d >= R) continue;
      for (let k = 0; k < 3; k++) {
        b[j + 4 + k] += (10 * (1 - d / R) * (a[j + k] - p[k])) / d;
        energy += 0.5 * b[j + 3] * (b[j + 4 + k] ** 2 - a[j + 4 + k] ** 2);
      }
    }
    for (let j = 0; j < 128; j++) {
      let z = (j + 0.5) / 64 - 1,
        t = j * 2.39996,
        d = Math.sqrt(1 - z * z),
        dir = [d * Math.cos(t), d * Math.sin(t), z];
      let vel = dir.map((s, k) => v[k] + s * 18) as V;
      put(
        b,
        j === 0 ? i / S : a.length / S + j - 1,
        w.next++,
        dir.map((s, k) => p[k] + s * 0.3) as V,
        vel,
        m / 128,
        0xffac44,
        0.06,
        0,
        2,
      );
      energy += (m / 256) * vel.reduce((s, x, k) => s + x * x - v[k] ** 2, 0);
    }
    w.data = b;
    this.ids.clear();
    this.choose(0);
    toast("爆发 · ΔK " + energy.toFixed(2));
  }
  frame() {
    let e = this.e,
      cam = e.cam,
      a = e.w.data;
    if (
      this.down &&
      (this.mode === 1 || this.mode === 9) &&
      performance.now() - this.last > 80 &&
      e.actions.length < 3
    )
      this.apply();
    $("pilot").hidden = !cam.free;
    $("fly").classList.toggle("on", cam.free);
    if (cam.free)
      for (const b of document.querySelectorAll<HTMLButtonElement>(
        "[data-key]",
      ))
        b.classList.toggle(
          "on",
          cam.held.has(b.dataset.key!) || cam.keys.has(b.dataset.key!),
        );
    if (cam.moving) {
      this.follow = this.com = false;
      cam.spin = false;
      $("orbit").classList.remove("on");
    }
    if (this.follow && this.ids.size === 1) {
      const i = this.selected()[0];
      if (i !== undefined && a[i + 19] === 2) {
        cam.target.set(a[i], a[i + 1], a[i + 2]);
        return;
      }
      if (i !== undefined && a[i + 19] >= 3) {
        cam.target.set(...displayPosition(a, i));
        return;
      }
    }
    if (this.com || this.follow) {
      let m = 0,
        x = 0,
        y = 0,
        z = 0;
      for (let i = 0; i < a.length; i += S)
        if (this.com || this.ids.has(a[i + 15])) {
          let t = a[i + 3];
          m += t;
          x += t * a[i];
          y += t * a[i + 1];
          z += t * a[i + 2];
        }
      if (m) {
        cam.target.set(x / m, y / m, z / m);
        if (
          this.follow &&
          e.w.preset === SYSTEM &&
          this.ids.size === 1 &&
          cam.center.distanceTo(cam.target) < Math.max(cam.radius * 0.12, 1)
        )
          cam.center.copy(cam.target);
      }
    }
  }
}
