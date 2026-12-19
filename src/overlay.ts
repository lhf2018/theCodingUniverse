import { infall } from "./accretion";
import { createSky } from "./renderer/sky";
import { bodies, SYSTEM, bodySize } from "./system";
import { diagnostic } from "./analytics";
import { S } from "./core";
import { $, popup, click } from "./ui";
import { Tools, xyz } from "./tools";
export const layers = {
  grid: true,
  axes: true,
  scale: true,
  heat: false,
  density: false,
  trail: false,
  centroid: false,
  gravity: false,
  force: false,
  tree: false,
  potential: false,
  names: true,
  infall: true,
};
const labels = [
  "参考网格",
  "坐标轴",
  "比例尺",
  "速度热力",
  "密度热力",
  "运动轨迹",
  "质心",
  "引力矢量",
  "合力方向",
  "八叉树分区",
  "等势线",
  "天体名称",
  "黑洞吸积轨迹",
];
export function overlay(t: Tools) {
  const diag = diagnostic(t.e),
    drawInfall = infall();
  const e = t.e,
    c = e.cam,
    el = $<HTMLCanvasElement>("overlay"),
    ctx = el.getContext("2d")!;
  let skyCanvas = document.createElement("canvas");
  skyCanvas.style = "position:absolute;inset:0;pointer-events:none";
  $("space").prepend(skyCanvas);
  const sky = createSky(skyCanvas);
  click("layers", () => {
    popup(
      "观测图层",
      Object.keys(layers)
        .map(
          (k, i) =>
            "<label>" +
            labels[i] +
            '<input type="checkbox" id="l' +
            k +
            '" ' +
            (layers[k as keyof typeof layers] ? "checked" : "") +
            "></label>",
        )
        .join("") + '<button id="lock">锁定 / 解除全局质心</button>',
    );
    for (let k of Object.keys(layers) as (keyof typeof layers)[])
      $("l" + k).onchange = () => {
        layers[k] = !layers[k];
        e.heat = +layers.heat;
      };
    click("lock", () => {
      if (c.free) t.flight(false);
      t.com = !t.com;
      t.follow = false;
      $("pop").hidden = true;
    });
  });
  function line(x: number, y: number, u: number, v: number, color: string) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.stroke();
  }
  function circle(x: number, y: number, r: number, color: string) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  return () => {
    let a = e.w.data,
      w = c.w,
      h = c.h;
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
      sky.resize(w, h);
    }
    sky.draw(c);
    ctx.clearRect(0, 0, w, h);
    const unit = 10 ** Math.floor(Math.log10(c.unit * 150)),
      gap = unit / c.unit;
    if (layers.grid) {
      const color = "#567ba21a";
      for (let i = -15; i <= 15; i++) {
        const pt = (x: number, z: number) =>
          c.project(
            x * unit,
            c.center.y - 2.45 * unit - z * unit * 0.05,
            z * unit,
          );
        for (let [a, b] of [
          [pt(i, -16), pt(i, 4)],
          [pt(-18, i), pt(18, i)],
        ])
          if (a[2] < 1 && b[2] < 1) line(a[0], a[1], b[0], b[1], color);
      }
    }
    diag(ctx);
    const clean = document.body.classList.contains("clean");
    if (!clean) {
      let x = 112,
        y = h - 143;
      ctx.font = "11px Consolas";
      if (layers.axes) {
        const colors = ["#ff8882", "#7be3b5", "#67adff"];
        for (let i = 0; i < 3; i++) {
          const m = c.c.matrixWorldInverse.elements,
            u = 32 * m[4 * i] + (i === 2 ? -12 : 0),
            v = -32 * m[4 * i + 1] + (i === 2 ? 12 : 0);
          ctx.fillStyle = colors[i];
          line(x, y, x + u, y + v, colors[i]);
          ctx.fillText("XYZ"[i], x + u * 1.37 - 3, y + v * 1.37 + 4);
        }
      }
      if (layers.scale) {
        let l = gap < 40 ? gap * 5 : gap,
          r = gap < 40 ? unit * 5 : unit;
        ctx.fillStyle = "#94aac2";
        ctx.fillText(r + " u", 184, y + 12);
        for (let i = 0; i <= 10; i++)
          line(
            184 + (l * i) / 10,
            y + 25,
            184 + (l * i) / 10,
            y + 25 - (i % 5 ? 3 : 7),
            "#7793ab",
          );
        line(184, y + 25, 184 + l, y + 25, "#7793ab");
      }
    }
    for (let f of e.w.r.fields) {
      let [x, y] = c.project(...f.p);
      circle(x, y, f.kind === "gravity" ? 10 : f.r / c.unit, "#67ccff77");
      circle(x, y, 3, "#92eaff");
    }
    if (layers.names && !clean && e.w.preset === SYSTEM) {
      ctx.save();
      ctx.font = '12px "Microsoft YaHei"';
      ctx.shadowColor = "#020409";
      ctx.shadowBlur = 4;
      for (let i = 0; i < Math.min(a.length, S * 32); i += S) {
        const k = a[i + 19],
          b = bodies[k - 3];
        if (!b) continue;
        const [x, y, z] = c.project(...xyz(a, i));
        const m = c.matrix.elements,
          depth = m[3] * a[i] + m[7] * a[i + 1] + m[11] * a[i + 2] + m[15];
        const radius = (bodySize(k, a[i + 7]) * c.radius) / (depth * c.unit);
        if (
          depth <= 0 ||
          z > 1 ||
          z < 0 ||
          radius > 80 ||
          ((k === 9 || k === 10) && c.radius > 38)
        )
          continue;
        const off = radius + 9;
        line(x + off, y - off, x + off + 10, y - off - 10, "#a0cfea70");
        ctx.fillStyle = t.ids.has(a[i + 15]) ? "#8af2ff" : "#c0d1e6";
        ctx.fillText(b.name, x + off + 14, y - off - 7);
      }
      ctx.restore();
    }
    if (e.blackHole && layers.infall) drawInfall(e.w, c, ctx);
    if (e.blackHole || t.ids.size)
      for (
        let i = 0;
        i < (e.holes === 1 && a[19] === 2 && !t.ids.size ? S : a.length);
        i += S
      ) {
        if (a[i + 19] !== 2 && !t.ids.has(a[i + 15])) continue;
        let [x, y] = c.project(...xyz(a, i));
        if (a[i + 19] === 2) {
          const m = c.matrix.elements,
            depth = m[3] * a[i] + m[7] * a[i + 1] + m[11] * a[i + 2] + m[15];
          if (depth <= 0) continue;
          const r = (a[i + 7] * c.radius) / (depth * c.unit);
          ctx.save();
          ctx.shadowColor = "#ff8e38";
          ctx.shadowBlur = Math.min(r * 0.4, 34);
          ctx.lineWidth = Math.min(4, Math.max(1, r * 0.05));
          circle(x, y, r * 1.06, "#ffaf62cb");
          ctx.fillStyle = "#000003";
          circle(x, y, r, "#ffe1ab");
          ctx.fill();
          ctx.restore();
        }
        if (t.ids.has(a[i + 15]) && a[i + 19] < 3) circle(x, y, 8, "#66f3ff");
      }
    if (!clean && t.mode && t.visible) {
      let [x, y] = t.mouse,
        [sx, sy] = t.start;
      if (t.mode === 8) {
        if (t.down) {
          ctx.strokeStyle = "#67ebff";
          ctx.strokeRect(sx, sy, x - sx, y - sy);
        }
      } else {
        circle(
          x,
          y,
          (t.mode === 3 ? t.cfg.captureRadius : t.cfg.radius) /
            (c.unit * (1 + t.cfg.depth)),
          "#80dbf6",
        );
        line(x - 5, y, x + 5, y, "#9afaff");
        line(x, y - 5, x, y + 5, "#9afaff");
        ctx.fillStyle = "#baf3ff";
        ctx.fillText(
          t
            .point()
            .map((x) => x.toFixed(1))
            .join("  "),
          x + 10,
          y - 12,
        );
        if (t.down && t.mode === 4) {
          line(sx, sy, x, y, "#7cefff");
          ctx.fillText(
            "v = " + Math.hypot(...t.velocity()).toFixed(2),
            x + 12,
            y + 17,
          );
        }
      }
    }
  };
}
