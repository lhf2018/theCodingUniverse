import { majorCount } from "./system";
import { HALO, usesOptics } from "./wonders";
import { S, type State } from "./core";
import type { Engine } from "./engine";
import { $, click, popup } from "./ui";
import type { Tools } from "./tools";
import { layers } from "./overlay";
const fmt = (n: number) =>
  Number.isFinite(n)
    ? Math.abs(n) >= 1e6
      ? n.toExponential(2)
      : n.toLocaleString("en-US", { maximumFractionDigits: 2 })
    : "不可用";
export function measure(w: State) {
  let a = w.data,
    r = w.r,
    n = a.length / S,
    mass = 0,
    K = 0,
    x = 0,
    y = 0,
    z = 0,
    max = 0,
    avg = 0,
    R = 0;
  let types = [0, 0, 0, 0, 0, 0],
    cells = new Map<number, number>();
  for (let start = 0; start < a.length; start += 256 * S) {
    let M = 0,
      T = 0;
    for (let i = start; i < Math.min(start + 256 * S, a.length); i += S) {
      const m = a[i + 3],
        v2 = a[i + 4] ** 2 + a[i + 5] ** 2 + a[i + 6] ** 2;
      M += m;
      T += v2 * m * 0.5;
      max = Math.max(max, v2);
      avg += Math.sqrt(v2);
      types[a[i + 11]]++;
      x += m * a[i];
      y += m * a[i + 1];
      z += m * a[i + 2];
      R = Math.max(R, a[i] ** 2 + a[i + 1] ** 2 + a[i + 2] ** 2);
      if ((i / S) % Math.ceil(n / 20000) === 0) {
        const cell =
          Math.floor(a[i] / 4) +
          Math.floor(a[i + 1] / 4) * 1000 +
          Math.floor(a[i + 2] / 4) * 1e6;
        cells.set(cell, (cells.get(cell) || 0) + 1);
      }
    }
    mass += M;
    K += T;
  }
  let groups = 0;
  for (let [id, count] of cells)
    if (
      count >= 5 &&
      [1, -1, 1000, -1000, 1e6, -1e6].every(
        (d) => count > (cells.get(id + d) || 0),
      )
    )
      groups++;
  let lx = 0,
    ly = 0,
    lz = 0;
  const cx = x / (mass || 1),
    cy = y / (mass || 1),
    cz = z / (mass || 1);
  for (let i = 0; i < a.length; i += S) {
    const m = a[i + 3];
    const rx = a[i] - cx,
      ry = a[i + 1] - cy,
      rz = a[i + 2] - cz;
    lx += m * (ry * a[i + 6] - rz * a[i + 5]);
    ly += m * (rz * a[i + 4] - rx * a[i + 6]);
    lz += m * (rx * a[i + 5] - ry * a[i + 4]);
  }
  const L = Math.hypot(lx, ly, lz);
  let potential = 0;
  if (
    usesOptics(w.preset) || (w.preset===HALO && r.halo) ||
    r.power !== 2 ||
    r.formula ||
    r.bound ||
    r.range ||
    r.repel ||
    r.life ||
    r.fields.length ||
    r.fx ||
    r.fy ||
    r.fz ||
    r.expand ||
    r.drag ||
    r.collision
  )
    potential = NaN;
  else {
    let sources: number[] = [],
      weights: number[] = [],
      stride = Math.max(1, Math.ceil(n / 512));
    for (let i = 0; i < a.length; i += S)
      if (a[i + 19] > 0 || (i / S) % stride === 0) {
        sources.push(i);
        weights.push(a[i + 19] ? 1 : stride);
      }
    for (let p = 0; p < sources.length; p++)
      for (let j = 0; j < p; j++) {
        let l = sources[p],
          k = sources[j];
        potential -=
          (r.G * weights[p] * weights[j] * a[l + 3] * a[k + 3]) /
          Math.sqrt(
            (a[l] - a[k]) ** 2 +
              (a[l + 1] - a[k + 1]) ** 2 +
              (a[l + 2] - a[k + 2]) ** 2 +
              r.soft ** 2 +
              1e-10,
          );
      }
  }
  return {
    mass,
    K,
    avg: avg / (n || 1),
    max: Math.sqrt(max),
    center: [x, y, z].map((v) => v / (mass || 1)),
    density: n / (4.18879 * R ** 1.5),
    types,
    groups,
    potential,
    L,
  };
}
export function analytics(e: Engine, t: Tools) {
  const history: number[] = [];
  const spin: number[] = [];
  const row = (s: string, v: string) =>
    '<div class="row">' + s + "<em>" + v + "</em></div>";
  click("detail", () => {
    popup("科学观测", '<div id="detailBody"></div>');
    sample();
  });
  let last = -1;
  function sample() {
    const w = e.w,
      s = measure(w),
      n = w.data.length / S,
      approx = n > 512 ? "≈ " : "";
    if (w.tick < last) {
      history.length = 0;
      spin.length = 0;
    }
    if (last !== w.tick) {
      history.push(s.K);
      spin.push(s.L);
    }
    if (history.length > 80) history.shift();
    if (spin.length > 80) spin.shift();
    last = w.tick;
    const curve = (list: number[]) => {
      const lo = Math.min(...list),
        hi = Math.max(...list);
      return list
        .map((v, i) =>
          [
            (i * 250) / Math.max(1, list.length - 1),
            45 - (40 * (v - lo)) / (hi - lo || 1),
          ].join(","),
        )
        .join(" ");
    };
    let pts = curve(history);
    const turns = curve(spin);
    $("readings").innerHTML =
      row("总质量", fmt(s.mass)) +
      row("平均速度", fmt(s.avg) + " u/s") +
      row("总动能", fmt(s.K)) +
      '<svg viewBox="0 0 250 52" preserveAspectRatio="none"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#31e6fb" stop-opacity=".24"/><stop offset="100%" stop-color="#31e6fb" stop-opacity="0"/></linearGradient></defs><polygon fill="url(#g)" points="0,52 ' +
      pts +
      ' 250,52"/><polyline fill="none" stroke-width="1.4" stroke="#62dcec" points="' +
      pts +
      '"/></svg><svg viewBox="0 0 250 52" preserveAspectRatio="none"><polyline fill="none" stroke-width="1.4" stroke="#f0b36a" points="' +
      turns +
      '"/></svg><small>上图动能，下图角动量</small>';
    if ($("detailBody"))
      $("detailBody").innerHTML =
        row("模拟粒子", fmt(n)) +
        row("总质量", fmt(s.mass)) +
        row("动能", fmt(s.K)) +
        row("引力势能", approx + fmt(s.potential)) +
        row("总能量", approx + fmt(s.potential + s.K)) +
        row("角动量", fmt(s.L)) +
        row("质心", s.center.map(fmt).join(", ")) +
        row("平均 / 最大速度", fmt(s.avg) + " / " + fmt(s.max)) +
        row("包围球密度", s.density.toPrecision(3)) +
        row("局部密度峰 · 估算", fmt(s.groups)) +
        row("碰撞 / 捕获", fmt(w.hits)) +
        "<p>六类占比　" +
        s.types.map((v) => Math.round((100 * v) / (n || 1)) + "%").join(" · ") +
        "</p><p>近似势能在大规模时使用 Barnes–Hut。非标准引力或有耗散时不报告势能与总能量。</p>";
    if (t.ids.size && $("prop0")) {
      let i = t.selected()[0];
      if (i !== undefined)
        for (let j = 0; j < S; j++) {
          const f = $<HTMLInputElement>("prop" + j);
          if (f && f !== document.activeElement)
            f.value = "" + Number(w.data[i + j].toPrecision(6));
          else if ($("read" + j))
            $("read" + j).textContent = w.data[i + j].toFixed(3);
        }
    }
  }
  return sample;
}
export function diagnostic(e: Engine) {
  let paths = new Map<number, number[][]>(),
    last = -1;
  let field = document.createElement("canvas"),
    prev = -1;
  return (ctx: CanvasRenderingContext2D) => {
    const cam = e.cam,
      w = e.w,
      a = w.data,
      n = a.length / S;
    if (w.tick < last) paths.clear();
    const point = (p: number[]) => cam.project(p[0], p[1], p[2]);
    if (layers.trail) {
      if (w.tick !== last) {
        if (paths.size > 400) paths.clear();
        for (
          let i = 0;
          i < a.length;
          i += S * Math.max(1, Math.ceil(n / 160))
        ) {
          let list = paths.get(a[i + 15]) || [];
          list.push([a[i], a[i + 1], a[i + 2]]);
          if (list.length > 50) list.shift();
          paths.set(a[i + 15], list);
        }
      }
      ctx.strokeStyle = "#86cfff66";
      ctx.beginPath();
      for (let list of paths.values())
        list.forEach((p, i) => {
          let [x, y] = point(p);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
      ctx.stroke();
    } else paths.clear();
    last = w.tick;
    if (layers.centroid) {
      let x = 0,
        y = 0,
        z = 0,
        mass = 0;
      for (let i = 0; i < a.length; i += S) {
        let m = a[i + 3];
        mass += m;
        x += a[i] * m;
        y += a[i + 1] * m;
        z += a[i + 2] * m;
      }
      if (mass) {
        let [u, v] = cam.project(x / mass, y / mass, z / mass);
        ctx.fillStyle = "#7efacc";
        ctx.fillText("⊕ 质心", u, v);
      }
    }
    if (layers.force || layers.density) {
      const bins = new Map<number, number>();
      for (
        let i = 0;
        i < a.length;
        i += S * Math.max(1, Math.ceil(n / (layers.density ? 8000 : 160)))
      ) {
        let [x, y] = cam.project(a[i], a[i + 1], a[i + 2]);
        if (layers.density) {
          let k = Math.floor(x / 15) + Math.floor(y / 15) * 1e4;
          bins.set(k, (bins.get(k) || 0) + 1);
        }
        if (layers.force && (i / S) % Math.max(1, Math.ceil(n / 240)) === 0) {
          let [u, v] = cam.project(
            a[i] + a[i + 8],
            a[i + 1] + a[i + 9],
            a[i + 2] + a[i + 10],
          );
          arrow(ctx, x, y, u - x, v - y);
        }
      }
      for (let [k, v] of bins) {
        ctx.fillStyle = "hsla(" + Math.max(0, 235 - v * 9) + ",95%,55%,.45)";
        ctx.fillRect((k % 1e4) * 15, Math.floor(k / 1e4) * 15, 14, 14);
      }
    }
    if (layers.tree) {
      const divide = (
        x: number,
        y: number,
        z: number,
        r: number,
        indices: number[],
        depth: number,
      ) => {
        if (!indices.length) return;
        const edges = Array.from({ length: 8 }, (_, k) =>
          cam.project(
            x + (k & 1 ? r : -r),
            y + (k & 2 ? r : -r),
            z + (k & 4 ? r : -r),
          ),
        );
        for (let j = 0; j < 8; j++)
          for (let step of [1, 2, 4])
            if (!(j & step)) {
              ctx.moveTo(edges[j][0], edges[j][1]);
              ctx.lineTo(edges[j + step][0], edges[j + step][1]);
            }
        if (indices.length < 20 || depth === 0) return;
        const groups = Array.from({ length: 8 }, () => [] as number[]);
        for (let i of indices)
          groups[+(a[i] > x) + 2 * +(a[i + 1] > y) + 4 * +(a[i + 2] > z)].push(
            i,
          );
        r /= 2;
        groups.forEach((g, k) =>
          divide(
            x + (k & 1 ? r : -r),
            y + (k & 2 ? r : -r),
            z + (k & 4 ? r : -r),
            r,
            g,
            depth - 1,
          ),
        );
      };
      ctx.strokeStyle = "#789ecc42";
      ctx.beginPath();
      divide(
        0,
        0,
        0,
        48,
        Array.from({ length: Math.min(4096, n) }, (_, i) => i * S),
        3,
      );
      ctx.stroke();
    }
    if (layers.gravity || layers.potential) {
      if (performance.now() - prev > 150) {
        prev = performance.now();
        field.width = cam.w;
        field.height = cam.h;
        let g = field.getContext("2d")!,
          gap = layers.potential ? 12 : 60;
        let above: number[] = [],
          stride = Math.max(1, Math.ceil(n / 64)),
          start = majorCount(a);
        for (let y = 0; y < cam.h; y += gap) {
          let prevP = 0;
          for (let x = 0; x < cam.w; x += gap) {
            const [X, Y, Z] = cam.point(x, y);
            let ax = 0,
              ay = 0,
              az = 0,
              pot = 0;
            for (
              let j = 0;
              j < a.length;
              j += (j < start * S ? 1 : stride) * S
            ) {
              let dx = a[j] - X,
                dy = a[j + 1] - Y,
                dz = a[j + 2] - Z,
                d2 = dx * dx + dy * dy + dz * dz + w.r.soft ** 2 + 0.0001;
              let p =
                (w.r.G * a[j + 3] * (a[j + 19] ? 1 : stride)) / Math.sqrt(d2);
              ax += (p * dx) / d2;
              ay += (p * dy) / d2;
              az += (p * dz) / d2;
              pot += p;
            }
            if (layers.gravity && x % 60 === 0 && y % 60 === 0) {
              let [u, v] = cam.project(X + ax, Y + ay, Z + az);
              arrow(g, x, y, u - x, v - y);
            }
            let level = Math.floor(Math.log(1 + Math.abs(pot)) * 8);
            if (layers.potential) {
              g.fillStyle = "#ffd48c88";
              if ((x && prevP !== level) || (y && above[x] !== level))
                g.fillRect(x, y, 3, 3);
            }
            above[x] = level;
            prevP = level;
          }
        }
      }
      ctx.drawImage(field, 0, 0);
    }
  };
}
function arrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  v: number,
) {
  if (Math.hypot(u, v) < 0.001) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(v, u));
  ctx.strokeStyle = "#71e3ff99";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(17, 0);
  ctx.lineTo(13, -3);
  ctx.moveTo(17, 0);
  ctx.lineTo(13, 3);
  ctx.stroke();
  ctx.restore();
}
