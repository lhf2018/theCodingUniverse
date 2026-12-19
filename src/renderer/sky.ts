import { rng } from "../core";
// Seeded, static background. It contributes neither particles nor gravitational mass.
export function skyLayer(canvas: HTMLCanvasElement, w: number, h: number) {
  const u = rng(300),
    ctx = canvas.getContext("2d")!;
  const field = Float32Array.from({ length: 65536 }, () => u());
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      idx = (i & 255) + ((j & 255) << 8);
    x -= i;
    y -= j;
    x = x * x * (3 - 2 * x);
    y = y * y * (3 - 2 * y);
    return (
      (field[idx] * (1 - x) + field[(idx + 1) & 65535] * x) * (1 - y) +
      (field[(idx + 256) & 65535] * (1 - x) + field[(idx + 257) & 65535] * x) *
        y
    );
  }
  const mist = document.createElement("canvas");
  mist.width = Math.ceil(w / 3);
  mist.height = Math.ceil(h / 3);
  const m = mist.getContext("2d")!,
    image = m.createImageData(mist.width, mist.height);
  for (let y = 0; y < mist.height; y++)
    for (let x = 0; x < mist.width; x++) {
      let v = 0,
        amp = 0.56,
        s = 1;
      for (let i = 0; i < 7; i++) {
        v += amp * noise(42 + (s * x) / 83, 16 + (s * y) / 83);
        amp *= 0.63;
        s *= 2.07;
      }
      const a = x / mist.width,
        b = y / mist.height,
        offset = b - 0.13 - a * 0.56 + 0.27 * (v - 0.66);
      const band = Math.exp(-offset * offset * 39),
        d = Math.pow(Math.max(v - 0.43, 0), 2) * band * 115;
      let i = (y * mist.width + x) * 4;
      image.data[i] = 2 + d * (0.31 + 0.4 * a);
      image.data[i + 1] = 4 + d * 0.61;
      image.data[i + 2] = 9 + d;
      image.data[i + 3] = 255;
    }
  m.putImageData(image, 0, 0);
  ctx.drawImage(mist, 0, 0, w, h);
  for (let i = 0; i < (w * h) / 185; i++) {
    const x = u() * w,
      y = u() * h,
      light = u() ** 8,
      r = 0.25 + light * 0.53;
    ctx.fillStyle =
      "rgba(" +
      (u() > 0.14 ? "191,218,254," : "254,211,153,") +
      (0.13 + light * 0.7) +
      ")";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (light > 0.978) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 6);
      glow.addColorStop(0, "#a5d7ff61");
      glow.addColorStop(1, "#6999ff00");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 6, y - 6, 12, 12);
    }
  }
}
