import { preview } from "./math";
import { $, bind, click, num, select, toast } from "../ui";
import { palette, rng, type Rules } from "../core";
import { create, lifeMatrix } from "../presets";
import type { Engine } from "../engine";
export function editor(e: Engine) {
  let mode = "basic";
  for (let id of ["basic", "advanced", "life"])
    click(id, () => {
      mode = id;
      render();
    });
  click("defaults", () => {
    e.w.r = { ...create(e.w.preset, 64, e.w.seed).r, samples: e.profile };
    render();
  });
  function render() {
    let r = e.w.r;
    const el = $("editor");
    for (let id of ["basic", "advanced", "life"])
      $(id).classList.toggle("on", id === mode);
    if (mode === "basic") {
      const sliders: [keyof Rules, string, number, number, number][] = [
        ["G", "引力常数  G", -3, 5, 0.01],
        ["power", "距离指数  n", 0, 4, 0.01],
        ["drag", "空间阻尼", 0, 3, 0.001],
        ["soft", "软化半径  ε", 0, 5, 0.01],
        ["elastic", "碰撞弹性", 0, 1, 0.01],
      ];
      const extra: [keyof Rules, string, number, number][] = [
        ["range", "作用距离 · 0 无限", 0, 1e4],
        ["limit", "速度上限 · 0 关闭", 0, 1e5],
        ["merge", "合并速度阈值", 0, 1e4],
        ["size", "边界半径 / 半宽", 0.01, 1e4],
        ["expand", "膨胀率", -10, 10],
        ["low", "画笔质量下限", 0.0001, 1e5],
        ["high", "画笔质量上限", 0.0001, 1e5],
        ["fx", "外场 X", -1e4, 1e4],
        ["fy", "外场 Y", -1e4, 1e4],
        ["fz", "外场 Z", -1e4, 1e4],
        ["repel", "近距排斥", 0, 1000],
        ["reach", "短程半径", 0.01, 1e3],
        ["coulomb", "库仑力 · 0 关闭", 0, 40],
        ["forge", "气体成星 · 0 关闭", 0, 4],
        ["jets", "脉冲星喷流 · 0 关闭", 0, 4],
      ];
      el.innerHTML =
        (r.formula ? "<p>已启用自定义力，G 与 ε 由公式引用。</p>" : "") +
        sliders
          .map(
            ([k, label, l, h, s]) =>
              num(label, k, r[k] as number, l, h) +
              '<input type="range" id="slider' +
              k +
              '" value="' +
              r[k] +
              '" min="' +
              l +
              '" max="' +
              h +
              '" step="' +
              s +
              '">',
          )
          .join("") +
        select("积分方法", "int", ["Leapfrog", "半隐式欧拉"], +!r.verlet) +
        select(
          "空间边界",
          "bound",
          ["无限空间", "球形", "盒状反弹", "周期性", "吸收"],
          r.bound,
        ) +
        '<details><summary>更多物理参数</summary><p>拖动绘制单位质量的分段力曲线，横轴 0 – 20，纵轴 ±1。</p><svg id="freeCurve" viewBox="0 0 240 90"></svg><button id="setCurve">应用绘制曲线</button><button id="clearCurve">恢复引力</button>' +
        select("碰撞", "collision", ["关闭", "反弹", "低速合并"], r.collision) +
        extra.map(([k, l, m, x]) => num(l, k, r[k] as number, m, x)).join("") +
        "<small>关闭限速或减小软化会增强近距散射，可能导致能量发散。</small></details>";
      const path = $("freeCurve"),
        values = [1, 0.5, 0.1, 0.05, 0];
      function plot() {
        path.innerHTML =
          '<path stroke="#3c4b66" d="M0 45 H240"/><polyline stroke="#62dcec" fill="none" points="' +
          values.map((v, i) => [i * 60, 45 - v * 42].join(",")).join(" ") +
          '"/>' +
          values
            .map(
              (v, i) =>
                '<circle cx="' +
                i * 60 +
                '" cy="' +
                (45 - v * 42) +
                '" r="4" fill="#62dcec"/>',
            )
            .join("");
      }
      const paint = (m: PointerEvent) => {
        if (
          !m.buttons ||
          m.clientX < path.getBoundingClientRect().left ||
          m.clientX > path.getBoundingClientRect().right
        )
          return;
        let box = path.getBoundingClientRect();
        values[Math.round(((m.clientX - box.x) / box.width) * 4)] = +Math.max(
          -1,
          Math.min(1, (0.5 - (m.clientY - box.y) / box.height) * 2),
        ).toFixed(3);
        plot();
      };
      path.onpointerdown = path.onpointermove = paint;
      plot();
      click("setCurve", () => {
        let expr =
          "F = m1*m2*(" +
          values[0] +
          values
            .slice(1)
            .map(
              (v, i) =>
                " + (" +
                (v - values[i]).toFixed(3) +
                ")*clamp((r-" +
                i * 5 +
                ")/5,0,1)",
            )
            .join("") +
          ")";
        preview(r, expr);
        r.formula = expr;
        toast("已应用分段力曲线");
      });
      click("clearCurve", () => {
        r.formula = "";
        render();
      });
      bind("int", (v) => (r.verlet = !v));
      bind("bound", (v) => (r.bound = v));
      bind("collision", (v) => (r.collision = v));
      for (let [k] of extra)
        bind(k, (v) => {
          Object.assign(r, { [k]: v });
          if (k === "coulomb" && v > 0) {
            let charged = false;
            for (let i = 12; i < e.w.data.length; i += 20)
              if (e.w.data[i]) charged = true;
            if (!charged)
              for (let i = 0; i < e.w.data.length; i += 20)
                e.w.data[i + 12] = e.w.data[i + 11] % 2 ? 0.8 : -0.8;
          }
        });
      for (let [k, , l, h, s] of sliders) {
        let a = $<HTMLInputElement>("slider" + k),
          b = $<HTMLInputElement>(k);
        function set(v: number) {
          a.value = "" + v;
          b.value = v.toFixed(s === 0.001 ? 3 : 2);
          Object.assign(r, { [k]: v });
          a.style.setProperty("--p", ((v - l) / (h - l)) * 100 + "%");
        }
        set(+a.value);
        a.oninput = () => set(+a.value);
        bind(k, set);
      }
    } else if (mode === "advanced") {
      el.innerHTML =
        '<p>径向力 F · 正值吸引，负值排斥</p><textarea id="formula" spellcheck="false"></textarea>' +
        num("常数 A", "constantA", r.A) +
        num("常数 B", "constantB", r.B) +
        '<svg id="curve" viewBox="0 0 240 90"></svg><small>单位质量 · 距离 0.1 – 19.9</small><p id="error"></p><button class="primary" id="apply">编译并应用</button><button id="disable">恢复引力</button><details><summary>变量与函数</summary>r, dx, dy, dz, m1, m2, q1, q2, time, speed, type1, type2, G, epsilon, A, B<br>sin cos tan abs sqrt pow exp log min max clamp</details>';
      const input = $<HTMLTextAreaElement>("formula");
      input.value = r.formula || "F = G * m1 * m2 / (r*r + epsilon)";
      function check() {
        try {
          let points = preview(r, input.value.trim()),
            scale = Math.max(1e-8, ...points.map(Math.abs));
          $("curve").innerHTML =
            '<path stroke="#385161" d="M0 45 H240"/><polyline fill="none" stroke="#62dcec" points="' +
            points
              .map((v, i) => i * 2.4 + "," + (45 - (v * 40) / scale))
              .join(" ") +
            '"/>';
          $("error").textContent = "";
          return true;
        } catch (err) {
          $("error").textContent = String(err);
          return false;
        }
      }
      bind("constantA", (v) => {
        r.A = v;
        check();
      });
      bind("constantB", (v) => {
        r.B = v;
        check();
      });
      input.oninput = check;
      check();
      click("apply", () => {
        if (check()) {
          r.formula = input.value.trim();
          toast("新规则已应用");
        }
      });
      click("disable", () => {
        r.formula = "";
        render();
      });
    } else {
      let dot = (i: number) =>
        '<i style="background:#' + palette[i].toString(16) + '"></i>';
      el.innerHTML =
        '<p>行受列作用 · 蓝色吸引，橙色排斥。非对称关系可能破坏动量守恒。</p><div class="matrix"><span></span>' +
        palette.map((_, i) => dot(i)).join("") +
        r.matrix
          .map(
            (v, i) =>
              (i % 6 ? "" : dot(i / 6)) +
              '<button id="m' +
              i +
              '" style="background:rgba(' +
              (v > 0 ? "54,189,242," : "255,122,60,") +
              (Math.abs(v) * 0.65 + 0.06) +
              ')">' +
              v.toFixed(1).replace(/^(-?)0\./, "$1.") +
              "</button>",
          )
          .join("") +
        "</div>" +
        num("作用强度", "strength", r.life, 0, 100) +
        num("作用半径", "reach", r.reach, 0.01, 100) +
        num("随机种子", "matrixSeed", e.w.seed, 0, 4294967295) +
        '<button id="random">随机矩阵</button><button id="saveMatrix">收藏</button><button id="loadMatrix">载入收藏</button><button id="enable">启用短程作用</button><p>点击格子编辑关系。通过顶部预设切换六色粒子宇宙。</p>';
      bind("strength", (v) => (r.life = v));
      bind("reach", (v) => (r.reach = v));
      bind("matrixSeed", (v) => (e.w.seed = Math.round(v)));
      r.matrix.forEach((_, i) =>
        click("m" + i, () => {
          const b = $("m" + i);
          b.innerHTML =
            '<input type="number" min="-1" max="1" step=".1" value="' +
            r.matrix[i] +
            '">';
          let x = b.querySelector("input")!;
          x.select();
          b.onclick = null;
          x.onblur = () => {
            r.matrix[i] = Math.min(1, Math.max(-1, +x.value));
            render();
          };
          x.onkeydown = (m) => {
            if (m.key === "Enter") x.blur();
          };
        }),
      );
      click("enable", () => {
        if (!r.matrix.some(Boolean)) r.matrix = lifeMatrix();
        r.life = 6;
        r.drag = 2;
        r.G = 0;
        r.formula = "";
        render();
      });
      click("random", () => {
        const u = rng(++e.w.seed);
        r.matrix = r.matrix.map(() => +(u() * 2 - 1).toFixed(1));
        render();
      });
      click("saveMatrix", () => {
        localStorage.setItem("matrix", JSON.stringify(r.matrix));
        toast("已收藏当前矩阵");
      });
      click("loadMatrix", () => {
        let v = localStorage.getItem("matrix");
        if (v) r.matrix = JSON.parse(v);
        else toast("还没有收藏");
        render();
      });
    }
  }
  return render;
}
