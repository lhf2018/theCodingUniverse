import { infall } from "./accretion";
import { imagesAt, lensGeometry } from "./renderer/optics";
import { LENS } from "./wonders";
import { drawTidal } from "./renderer/tidal";
import { createSky } from "./renderer/sky";
import { bodies, SYSTEM, bodySize, displayPosition } from "./system";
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
function drawOrbit(
  w: { data: Float32Array; r: { G: number } },
  c: { project: (x: number, y: number, z: number) => number[] },
  ctx: CanvasRenderingContext2D,
  i: number,
) {
  const a = w.data;
  let host = -1,
    best = 0;
  for (let j = 0; j < a.length; j += S) {
    if (j === i || a[j + 3] <= best) continue;
    best = a[j + 3];
    host = j;
  }
  if (host < 0 || w.r.G <= 0) return;
  let x = a[i] - a[host],
    y = a[i + 1] - a[host + 1],
    z = a[i + 2] - a[host + 2];
  let vx = a[i + 4] - a[host + 4],
    vy = a[i + 5] - a[host + 5],
    vz = a[i + 6] - a[host + 6];
  const mu = w.r.G * (a[host + 3] + a[i + 3]);
  ctx.save();
  ctx.strokeStyle = "#8fd7ffaa";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  let started = false;
  for (let s = 0; s < 180; s++) {
    const r = Math.hypot(x, y, z) || 1e-4;
    const acc = -mu / (r * r * r);
    vx += x * acc * 0.08;
    vy += y * acc * 0.08;
    vz += z * acc * 0.08;
    x += vx * 0.08;
    y += vy * 0.08;
    z += vz * 0.08;
    const [px, py, pz] = c.project(a[host] + x, a[host + 1] + y, a[host + 2] + z);
    if (pz < 0 || pz > 1) {
      started = false;
      continue;
    }
    if (!started) {
      ctx.moveTo(px, py);
      started = true;
    } else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}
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
  function screenSpan(p: [number, number, number], worldR: number) {
    const m = c.c.matrixWorld.elements;
    const [x, y] = c.project(...p);
    const [u, v] = c.project(
      p[0] + m[0] * worldR,
      p[1] + m[1] * worldR,
      p[2] + m[2] * worldR,
    );
    return Math.max(8, Math.hypot(u - x, v - y));
  }
  function arrow(x: number, y: number, u: number, v: number, color: string) {
    const d = Math.hypot(u - x, v - y) || 1;
    const nx = (u - x) / d,
      ny = (v - y) / d;
    line(x, y, u, v, color);
    line(u, v, u - nx * 8 - ny * 4, v - ny * 8 + nx * 4, color);
    line(u, v, u - nx * 8 + ny * 4, v - ny * 8 - nx * 4, color);
  }
  function glyph(
    p: [number, number, number],
    kind: string,
    k: number,
    r: number,
    axis: [number, number, number],
    ghost = false,
  ) {
    const [x, y, z] = c.project(...p);
    if (z < 0 || z > 1) return;
    const pull = k >= 0;
    const color = ghost ? "#9afaffcc" : pull ? "#7ce7ff" : "#ffb36a";
    const spin = performance.now() * 0.001;
    ctx.save();
    ctx.lineWidth = ghost ? 1.2 : 1.8;
    ctx.font = '12px "Microsoft YaHei"';
    ctx.shadowColor = "#020409";
    ctx.shadowBlur = 6;
    if (kind === "gravity") {
      const reach = Math.min(80, Math.max(10, Math.sqrt(Math.abs(k) / 2)));
      const R = Math.min(220, Math.max(36, screenSpan(p, reach)));
      ctx.fillStyle = pull ? "#4ec8ff18" : "#ff9a4a18";
      ctx.beginPath();
      ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fill();
      circle(x, y, R, color + "99");
      circle(x, y, R * 0.55, color + "66");
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + spin * (pull ? -0.35 : 0.35);
        const outer = R * (0.92 - 0.08 * Math.sin(spin * 3 + i));
        const inner = R * 0.28;
        const ox = x + Math.cos(ang) * outer,
          oy = y + Math.sin(ang) * outer;
        const ix = x + Math.cos(ang) * inner,
          iy = y + Math.sin(ang) * inner;
        if (pull) arrow(ox, oy, ix, iy, color);
        else arrow(ix, iy, ox, oy, color);
      }
      ctx.fillStyle = color;
      ctx.fillText(pull ? "吸引" : "排斥", x + 12, y - R - 8);
    } else if (kind === "vortex") {
      const R = Math.max(28, screenSpan(p, r));
      const dir = k >= 0 ? 1 : -1;
      circle(x, y, R, "#c4a6ff");
      circle(x, y, R * 0.62, "#c4a6ff88");
      const axisLen = Math.hypot(...axis) || 1;
      const ax: [number, number, number] = [
        axis[0] / axisLen,
        axis[1] / axisLen,
        axis[2] / axisLen,
      ];
      const seed: [number, number, number] =
        Math.abs(ax[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      let bx = ax[1] * seed[2] - ax[2] * seed[1],
        by = ax[2] * seed[0] - ax[0] * seed[2],
        bz = ax[0] * seed[1] - ax[1] * seed[0];
      const bl = Math.hypot(bx, by, bz) || 1;
      bx /= bl;
      by /= bl;
      bz /= bl;
      const cx = ax[1] * bz - ax[2] * by,
        cy = ax[2] * bx - ax[0] * bz,
        cz = ax[0] * by - ax[1] * bx;
      for (let ring = 0; ring < 2; ring++) {
        const rad = r * (ring ? 0.62 : 0.92);
        ctx.beginPath();
        ctx.strokeStyle = "#d7c4ff";
        for (let i = 0; i <= 18; i++) {
          const t = dir * (spin * 1.4 + ring + (i / 18) * Math.PI * 1.35);
          const [u, v] = c.project(
            p[0] + (bx * Math.cos(t) + cx * Math.sin(t)) * rad,
            p[1] + (by * Math.cos(t) + cy * Math.sin(t)) * rad,
            p[2] + (bz * Math.cos(t) + cz * Math.sin(t)) * rad,
          );
          if (i) ctx.lineTo(u, v);
          else ctx.moveTo(u, v);
        }
        ctx.stroke();
        const t = dir * (spin * 1.4 + ring + Math.PI * 1.35);
        const end: [number, number, number] = [
          p[0] + (bx * Math.cos(t) + cx * Math.sin(t)) * rad,
          p[1] + (by * Math.cos(t) + cy * Math.sin(t)) * rad,
          p[2] + (bz * Math.cos(t) + cz * Math.sin(t)) * rad,
        ];
        const prev: [number, number, number] = [
          p[0] +
            (bx * Math.cos(t - dir * 0.2) + cx * Math.sin(t - dir * 0.2)) * rad,
          p[1] +
            (by * Math.cos(t - dir * 0.2) + cy * Math.sin(t - dir * 0.2)) * rad,
          p[2] +
            (bz * Math.cos(t - dir * 0.2) + cz * Math.sin(t - dir * 0.2)) * rad,
        ];
        const [ex, ey] = c.project(...end);
        const [px, py] = c.project(...prev);
        arrow(px, py, ex, ey, "#efe6ff");
      }
      ctx.fillStyle = "#e4d6ff";
      ctx.fillText(dir > 0 ? "旋涡" : "反向旋涡", x + 12, y - R - 8);
    } else {
      const R = Math.max(16, screenSpan(p, r));
      circle(x, y, R, "#9ad7ff88");
      ctx.fillStyle = "#cfefff";
      ctx.fillText("冻结", x + 10, y - R - 6);
    }
    circle(x, y, 4, "#f4fbff");
    ctx.restore();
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
    for (let f of e.w.r.fields)
      glyph(f.p, f.kind, f.k, f.r, f.axis);
    if (layers.names && !clean && e.w.preset === SYSTEM) {
      ctx.save();
      ctx.font = '12px "Microsoft YaHei"';
      ctx.shadowColor = "#020409";
      ctx.shadowBlur = 4;
      for (let i = 0; i < Math.min(a.length, S * 32); i += S) {
        const k = a[i + 19],
          b = bodies[k - 3];
        if (!b) continue;
        const p = displayPosition(a, i),
          [x, y, z] = c.project(...p);
        const m = c.matrix.elements,
          depth = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
        const radius = (bodySize(k, a[i + 7]) * c.radius) / (depth * c.unit);
        if (
          depth <= 0 ||
          z > 1 ||
          z < 0 ||
          radius > 80 ||
          (bodies[k - 3]?.parent !== undefined && c.radius > 38)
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
    if (e.blackHole) drawTidal(e.w, c, ctx);
    for (let i = 0; i < a.length; i += S) {
      if (a[i + 19] !== 30 || a[i + 3] <= 0) continue;
      const [x, y, z] = c.project(a[i], a[i + 1], a[i + 2]);
      if (z < 0 || z > 1) continue;
      const pulse = 0.35 + 0.65 * Math.max(0, Math.sin(e.w.tick * 0.21 + a[i + 15]));
      const len = 18 + 46 * pulse;
      const ang = a[i + 15] * 0.7 + e.w.tick * 0.045;
      ctx.save();
      ctx.strokeStyle = `rgba(186,230,255,${0.25 + 0.55 * pulse})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(ang) * len, y - Math.sin(ang) * len);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
      ctx.restore();
    }
    if (t.ids.size === 1) {
      const i = t.selected()[0];
      if (i !== undefined) drawOrbit(e.w, c, ctx, i);
    }
    if (e.blackHole || t.ids.size)
      for (
        let i = 0;
        i < a.length;
        i += S
      ) {
        if (a[i + 19] !== 2 && !t.ids.has(a[i + 15])) continue;
        let [x, y] = c.project(...xyz(a, i));
        if (a[i + 19] === 2) {
          const m = c.matrix.elements,
            depth = m[3] * a[i] + m[7] * a[i + 1] + m[11] * a[i + 2] + m[15];
          if (depth <= 0) continue;
        }
        if (t.ids.has(a[i + 15]) && a[i + 19] < 3) {
          const lens=e.w.preset===LENS ? lensGeometry(c,e.w.r.lens) : undefined;
          for(const [px,py] of imagesAt(lens,x,y)) circle(px,py,8,"#66f3ff");
        }
      }
    if (!clean && t.mode && t.visible) {
      let [x, y] = t.mouse,
        [sx, sy] = t.start;
      if (t.mode === 8) {
        if (t.down) {
          ctx.strokeStyle = "#67ebff";
          ctx.strokeRect(sx, sy, x - sx, y - sy);
        }
      } else if (t.mode === 2 || t.mode === 5) {
        const kind = t.mode === 2 ? "gravity" : "vortex";
        const covered = e.w.r.fields.some((f) => {
          if (f.kind !== kind) return false;
          const [fx, fy] = c.project(...f.p);
          return Math.hypot(fx - x, fy - y) < 28;
        });
        if (!t.down && !covered) {
          const axis: [number, number, number] = [0, 0, 0];
          axis[t.cfg.axis] = 1;
          glyph(
            t.point(),
            kind,
            t.mode === 5 ? t.cfg.spin : t.cfg.k,
            t.cfg.swirl,
            axis,
            true,
          );
          ctx.fillStyle = "#baf3ff";
          ctx.fillText(
            t.mode === 2
              ? t.cfg.k >= 0
                ? "点击放置引力源"
                : "点击放置排斥源"
              : "点击放置旋涡",
            x + 14,
            y + 18,
          );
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
          t.mode === 1
            ? "画笔"
            : t.mode === 4
              ? "喷射"
              : t.mode === 7
                ? "冻结"
                : t.mode === 9
                  ? "删除"
                  : t.mode === 6
                    ? "超新星"
                    : t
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
