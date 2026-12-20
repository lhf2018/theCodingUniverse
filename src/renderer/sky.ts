import * as T from "three";
import { rng } from "../core";
import type { Camera } from "./camera";

// Seeded visual background. It contributes neither particles nor gravitational mass.
const PAN_W = 2048,
  PAN_H = 1024,
  SKY_R = 40;

type Dir = [number, number, number];

function sph(u: () => number): Dir {
  const z = u() * 2 - 1,
    t = u() * Math.PI * 2,
    r = Math.sqrt(Math.max(0, 1 - z * z));
  return [r * Math.cos(t), z, r * Math.sin(t)];
}
function norm(d: Dir): Dir {
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
}
function mix(a: Dir, b: Dir, t: number): Dir {
  return norm([
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ]);
}
function ang(a: Dir, b: Dir) {
  return Math.acos(
    Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])),
  );
}
function dirOf(x: number, y: number): Dir {
  const lon = (x / PAN_W) * Math.PI * 2,
    lat = (0.5 - y / PAN_H) * Math.PI,
    c = Math.cos(lat);
  return [c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon)];
}
function offset(d: Dir, u: () => number, spread: number): Dir {
  return norm([
    d[0] + (u() - 0.5) * spread,
    d[1] + (u() - 0.5) * spread,
    d[2] + (u() - 0.5) * spread,
  ]);
}

function paintPanorama() {
  const u = rng(300),
    canvas = document.createElement("canvas");
  canvas.width = PAN_W;
  canvas.height = PAN_H;
  const ctx = canvas.getContext("2d")!;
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
  function fbm(x: number, y: number, oct = 6) {
    let v = 0,
      amp = 0.54,
      s = 1;
    for (let i = 0; i < oct; i++) {
      v += amp * noise(x * s, y * s);
      amp *= 0.55;
      s *= 2.11;
    }
    return v;
  }

  const mist = document.createElement("canvas");
  mist.width = PAN_W / 2;
  mist.height = PAN_H / 2;
  const m = mist.getContext("2d")!,
    image = m.createImageData(mist.width, mist.height);
  const pole: Dir = norm([0.28, 0.86, -0.42]);
  for (let y = 0; y < mist.height; y++)
    for (let x = 0; x < mist.width; x++) {
      const d = dirOf((x + 0.5) * 2, (y + 0.5) * 2),
        lat = Math.asin(d[0] * pole[0] + d[1] * pole[1] + d[2] * pole[2]),
        n = fbm(18 + d[0] * 3.4 + d[2] * 2.1, 9 + d[1] * 3.8 + d[2] * 1.6),
        dust = fbm(41 + d[2] * 5.2, 27 + d[0] * 4.4 + d[1] * 2.2, 5),
        band = Math.exp(-lat * lat * 18) * (0.55 + 0.45 * n),
        lane = Math.exp(-((lat + 0.035 * (dust - 0.5)) ** 2) * 90) * dust,
        glow = Math.pow(Math.max(n - 0.38, 0), 1.6) * band,
        haze = Math.pow(
          Math.max(fbm(7 + d[1] * 2.4, 3 + d[0] * 2.8, 4) - 0.52, 0),
          2,
        ),
        i = (y * mist.width + x) * 4;
      image.data[i] = 2 + glow * 78 + haze * 16 + band * 10 - lane * 16;
      image.data[i + 1] = 4 + glow * 92 + haze * 12 + band * 12 - lane * 14;
      image.data[i + 2] = 10 + glow * 118 + haze * 26 + band * 22 - lane * 10;
      image.data[i + 3] = 255;
    }
  m.putImageData(image, 0, 0);
  ctx.drawImage(mist, 0, 0, PAN_W, PAN_H);

  function stamp(
    d: Dir,
    rx: number,
    ry: number,
    color: string,
    rot = 0,
    alpha = 1,
  ) {
    const lon = Math.atan2(d[2], d[0]),
      x = ((lon / (Math.PI * 2) + 1) % 1) * PAN_W,
      y =
        (0.5 - Math.asin(Math.min(1, Math.max(-1, d[1]))) / Math.PI) * PAN_H,
      stretch =
        1 /
        Math.max(0.22, Math.cos(Math.asin(Math.min(1, Math.abs(d[1])))));
    const draw = (px: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(px, y);
      ctx.rotate(rot);
      ctx.scale(stretch, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(rx, ry));
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    draw(x);
    if (x < rx * stretch + 2) draw(x + PAN_W);
    else if (x > PAN_W - rx * stretch - 2) draw(x - PAN_W);
  }

  for (let i = 0; i < 16; i++) {
    const d = sph(u),
      lat = d[0] * pole[0] + d[1] * pole[1] + d[2] * pole[2];
    if (Math.abs(lat) > 0.3 && u() < 0.65) continue;
    const size = 16 + u() * 38,
      emit = u() < 0.55;
    stamp(
      d,
      size,
      size * (0.45 + u() * 0.5),
      emit ? "rgba(255,92,110,0.15)" : "rgba(90,150,255,0.13)",
      u() * Math.PI,
    );
    stamp(
      d,
      size * 0.42,
      size * 0.26,
      emit ? "rgba(255,170,140,0.16)" : "rgba(170,210,255,0.15)",
      u() * Math.PI,
    );
  }
  return canvas;
}

function pointsMaterial(
  fragment: string,
  extra: Record<string, T.IUniform> = {},
) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexColors: true,
    uniforms: { pixel: { value: 1 }, ...extra },
    vertexShader: `
      attribute float size; uniform float pixel; varying vec3 vColor;
      void main(){
        vColor=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=size*pixel;
      }`,
    fragmentShader: fragment,
  });
}

function starField() {
  const u = rng(917),
    n = 12800,
    pos = new Float32Array(n * 3),
    col = new Float32Array(n * 3),
    size = new Float32Array(n),
    pole: Dir = norm([0.28, 0.86, -0.42]);
  const tones = [
    [0.62, 0.76, 1],
    [0.78, 0.86, 1],
    [0.93, 0.95, 1],
    [1, 0.95, 0.82],
    [1, 0.86, 0.62],
    [1, 0.7, 0.48],
  ];
  for (let i = 0; i < n; i++) {
    let d = sph(u);
    if (u() < 0.48) {
      const lat = (u() - 0.5) * 0.32,
        t = u() * Math.PI * 2,
        helper: Dir = Math.abs(pole[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0],
        x = norm([
          pole[1] * helper[2] - pole[2] * helper[1],
          pole[2] * helper[0] - pole[0] * helper[2],
          pole[0] * helper[1] - pole[1] * helper[0],
        ]),
        y = norm([
          pole[1] * x[2] - pole[2] * x[1],
          pole[2] * x[0] - pole[0] * x[2],
          pole[0] * x[1] - pole[1] * x[0],
        ]);
      d = norm([
        x[0] * Math.cos(t) + y[0] * Math.sin(t) + pole[0] * lat,
        x[1] * Math.cos(t) + y[1] * Math.sin(t) + pole[1] * lat,
        x[2] * Math.cos(t) + y[2] * Math.sin(t) + pole[2] * lat,
      ]);
    }
    const mag = u() ** 7,
      tone = tones[Math.min(5, Math.floor(u() ** 1.4 * 6))];
    pos[i * 3] = d[0] * SKY_R;
    pos[i * 3 + 1] = d[1] * SKY_R;
    pos[i * 3 + 2] = d[2] * SKY_R;
    col[i * 3] = tone[0];
    col[i * 3 + 1] = tone[1];
    col[i * 3 + 2] = tone[2];
    size[i] = 0.55 + mag * 3.1;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.BufferAttribute(col, 3));
  geo.setAttribute("size", new T.BufferAttribute(size, 1));
  return new T.Points(
    geo,
    pointsMaterial(`
      varying vec3 vColor;
      void main(){
        vec2 p=gl_PointCoord-0.5; float d=dot(p,p);
        float f=exp(-d*16.)+0.28*exp(-d*54.)+0.55*exp(-d*140.);
        gl_FragColor=vec4(vColor*f,f);
      }`),
  );
}

function cosmicWeb() {
  const u = rng(512),
    nodes: Dir[] = [];
  while (nodes.length < 48) {
    const p = sph(u);
    if (nodes.every((q) => ang(p, q) > 0.26)) nodes.push(p);
  }
  const edges: [number, number][] = [];
  for (let i = 0; i < nodes.length; i++) {
    const near = nodes
      .map((p, j) => [ang(nodes[i], p), j] as const)
      .filter((x) => x[1] !== i)
      .sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < 3; k++) {
      const j = near[k][1];
      if (i < j && near[k][0] < 0.92) edges.push([i, j]);
    }
  }

  const galaxies: { d: Dir; size: number; color: [number, number, number] }[] =
    [];
  const glow: Dir[] = [];
  for (const [i, j] of edges) {
    const a = nodes[i],
      b = nodes[j],
      steps = 18 + Math.floor(ang(a, b) * 42);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps,
        p = mix(a, b, t),
        q = offset(p, u, 0.018 + Math.sin(t * Math.PI) * 0.02);
      glow.push(q);
      const count = 2 + Math.floor(u() * 4);
      for (let k = 0; k < count; k++) {
        const warm = u() < 0.42;
        galaxies.push({
          d: offset(q, u, 0.028),
          size: 1.8 + u() ** 1.6 * 3.4,
          color: warm ? [1, 0.84, 0.64] : [0.74, 0.86, 1],
        });
      }
    }
  }
  for (const node of nodes) {
    const rich = 42 + Math.floor(u() * 48);
    glow.push(node);
    glow.push(node);
    for (let i = 0; i < rich; i++) {
      const warm = u() < 0.58;
      galaxies.push({
        d: offset(node, u, 0.055 + u() * 0.045),
        size: 2.1 + u() ** 1.4 * 4.2,
        color: warm ? [1, 0.82, 0.6] : [0.72, 0.84, 1],
      });
    }
  }
  for (let i = 0; i < 220; i++) {
    const warm = u() < 0.45;
    galaxies.push({
      d: sph(u),
      size: 1.2 + u() ** 2 * 2.4,
      color: warm ? [1, 0.84, 0.64] : [0.72, 0.84, 1],
    });
  }

  const group = new T.Group();
  const gN = galaxies.length,
    gPos = new Float32Array(gN * 3),
    gCol = new Float32Array(gN * 3),
    gSize = new Float32Array(gN);
  galaxies.forEach((g, i) => {
    gPos[i * 3] = g.d[0] * SKY_R * 0.985;
    gPos[i * 3 + 1] = g.d[1] * SKY_R * 0.985;
    gPos[i * 3 + 2] = g.d[2] * SKY_R * 0.985;
    gCol[i * 3] = g.color[0];
    gCol[i * 3 + 1] = g.color[1];
    gCol[i * 3 + 2] = g.color[2];
    gSize[i] = g.size;
  });
  const gGeo = new T.BufferGeometry();
  gGeo.setAttribute("position", new T.BufferAttribute(gPos, 3));
  gGeo.setAttribute("color", new T.BufferAttribute(gCol, 3));
  gGeo.setAttribute("size", new T.BufferAttribute(gSize, 1));
  group.add(
    new T.Points(
      gGeo,
      pointsMaterial(`
        varying vec3 vColor;
        void main(){
          vec2 p=gl_PointCoord-0.5; float d=dot(p,p);
          float disk=exp(-d*11.); float core=exp(-d*64.);
          float f=disk*0.78+core*1.15;
          gl_FragColor=vec4(vColor*f,f);
        }`),
    ),
  );

  const fN = glow.length,
    fPos = new Float32Array(fN * 3),
    fCol = new Float32Array(fN * 3),
    fSize = new Float32Array(fN);
  glow.forEach((d, i) => {
    fPos[i * 3] = d[0] * SKY_R * 0.99;
    fPos[i * 3 + 1] = d[1] * SKY_R * 0.99;
    fPos[i * 3 + 2] = d[2] * SKY_R * 0.99;
    fCol[i * 3] = 0.42;
    fCol[i * 3 + 1] = 0.55;
    fCol[i * 3 + 2] = 0.86;
    fSize[i] = 11;
  });
  const fGeo = new T.BufferGeometry();
  fGeo.setAttribute("position", new T.BufferAttribute(fPos, 3));
  fGeo.setAttribute("color", new T.BufferAttribute(fCol, 3));
  fGeo.setAttribute("size", new T.BufferAttribute(fSize, 1));
  group.add(
    new T.Points(
      fGeo,
      pointsMaterial(`
        varying vec3 vColor;
        void main(){
          vec2 p=gl_PointCoord-0.5; float d=dot(p,p);
          float f=exp(-d*6.2)*0.28;
          gl_FragColor=vec4(vColor*f,f);
        }`),
    ),
  );
  return group;
}

function spriteTexture(
  paint: (ctx: CanvasRenderingContext2D, size: number) => void,
) {
  const size = 160,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!, size);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function addSprite(
  group: T.Group,
  d: Dir,
  scale: number,
  map: T.Texture,
  radius = 0.96,
) {
  const obj = new T.Sprite(
    new T.SpriteMaterial({
      map,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  obj.position.set(d[0] * SKY_R * radius, d[1] * SKY_R * radius, d[2] * SKY_R * radius);
  obj.scale.setScalar(scale);
  group.add(obj);
}

function nearbyGalaxies() {
  const u = rng(2201),
    group = new T.Group();
  for (let i = 0; i < 9; i++) {
    const spiral = u() < 0.62,
      tilt = 0.22 + u() * 0.7,
      rot = u() * Math.PI,
      warm = u() < 0.4;
    const map = spriteTexture((ctx, s) => {
      const c = s / 2;
      ctx.translate(c, c);
      ctx.rotate(rot);
      ctx.scale(1, tilt);
      const disk = ctx.createRadialGradient(0, 0, 0, 0, 0, 62);
      disk.addColorStop(
        0,
        warm ? "rgba(255,226,186,0.85)" : "rgba(196,220,255,0.8)",
      );
      disk.addColorStop(
        0.35,
        warm ? "rgba(255,176,110,0.28)" : "rgba(110,160,255,0.26)",
      );
      disk.addColorStop(1, "rgba(20,30,60,0)");
      ctx.fillStyle = disk;
      ctx.beginPath();
      ctx.arc(0, 0, 62, 0, Math.PI * 2);
      ctx.fill();
      if (spiral) {
        ctx.strokeStyle = warm
          ? "rgba(255,210,160,0.45)"
          : "rgba(170,206,255,0.48)";
        ctx.lineWidth = 3.2;
        for (let arm = 0; arm < 2; arm++) {
          ctx.beginPath();
          for (let k = 0; k < 28; k++) {
            const t = k / 27,
              a = arm * Math.PI + t * 4.1,
              r = 6 + t * 50;
            const x = Math.cos(a) * r,
              y = Math.sin(a) * r;
            if (k) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
          }
          ctx.stroke();
        }
      }
      const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 14);
      core.addColorStop(0, "rgba(255,248,230,0.95)");
      core.addColorStop(1, "rgba(255,220,170,0)");
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
    });
    addSprite(group, sph(u), 2.4 + u() * 2.2, map, 0.97);
  }
  return group;
}

function compactSources() {
  const u = rng(1409),
    group = new T.Group();
  for (let i = 0; i < 16; i++) {
    const pulse = u() < 0.4;
    const map = spriteTexture((ctx, s) => {
      const c = s / 2,
        g = ctx.createRadialGradient(c, c, 0, c, c, c);
      g.addColorStop(0, "rgba(236,248,255,1)");
      g.addColorStop(0.07, "rgba(160,214,255,0.9)");
      g.addColorStop(0.24, "rgba(70,140,255,0.2)");
      g.addColorStop(1, "rgba(20,40,90,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = "rgba(200,234,255,0.62)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(c, 10);
      ctx.lineTo(c, s - 10);
      ctx.moveTo(10, c);
      ctx.lineTo(s - 10, c);
      ctx.stroke();
      if (pulse) {
        ctx.strokeStyle = "rgba(150,214,255,0.32)";
        ctx.beginPath();
        ctx.moveTo(c - 12, c);
        ctx.lineTo(22, 28);
        ctx.moveTo(c + 12, c);
        ctx.lineTo(s - 22, s - 28);
        ctx.stroke();
      }
    });
    addSprite(group, sph(u), 1.45 + u() * 0.5, map);
  }
  for (let i = 0; i < 9; i++) {
    const jet = u() < 0.75,
      tilt = u() * Math.PI;
    const map = spriteTexture((ctx, s) => {
      const c = s / 2;
      ctx.translate(c, c);
      ctx.rotate(tilt);
      if (jet) {
        const beam = ctx.createLinearGradient(0, -c, 0, c);
        beam.addColorStop(0, "rgba(120,170,255,0)");
        beam.addColorStop(0.4, "rgba(170,210,255,0.38)");
        beam.addColorStop(0.5, "rgba(236,244,255,0.78)");
        beam.addColorStop(0.6, "rgba(170,210,255,0.38)");
        beam.addColorStop(1, "rgba(120,170,255,0)");
        ctx.fillStyle = beam;
        ctx.fillRect(-2.4, -c, 4.8, s);
      }
      const host = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
      host.addColorStop(0, "rgba(255,230,210,0.3)");
      host.addColorStop(1, "rgba(255,180,140,0)");
      ctx.fillStyle = host;
      ctx.beginPath();
      ctx.ellipse(0, 0, 28, 17, 0.35, 0, Math.PI * 2);
      ctx.fill();
      const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 18);
      core.addColorStop(0, "rgba(255,255,255,1)");
      core.addColorStop(0.16, "rgba(196,222,255,0.92)");
      core.addColorStop(0.48, "rgba(90,140,255,0.24)");
      core.addColorStop(1, "rgba(40,60,140,0)");
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
    });
    addSprite(group, sph(u), 2.3 + u() * 1.1, map);
  }
  return group;
}

export function createSky(canvas: HTMLCanvasElement) {
  canvas.style.pointerEvents = "none";
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x020409, 1);
  const scene = new T.Scene();
  const map = new T.CanvasTexture(paintPanorama());
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  scene.add(
    new T.Mesh(
      new T.SphereGeometry(SKY_R, 64, 40),
      new T.MeshBasicMaterial({ map, side: T.BackSide, depthWrite: false }),
    ),
  );
  const layers = [starField(), cosmicWeb(), nearbyGalaxies(), compactSources()];
  layers.forEach((layer) => scene.add(layer));
  const cam = new T.PerspectiveCamera(43, 1, 0.1, 80);
  cam.matrixAutoUpdate = false;
  const materials: T.ShaderMaterial[] = [];
  scene.traverse((obj) => {
    const mat = (obj as T.Points).material;
    if (mat instanceof T.ShaderMaterial) materials.push(mat);
  });
  return {
    resize(w: number, h: number) {
      canvas.width = w;
      canvas.height = h;
      renderer.setSize(w, h, false);
    },
    draw(view: Camera) {
      cam.projectionMatrix.copy(view.c.projectionMatrix);
      cam.projectionMatrixInverse.copy(view.c.projectionMatrixInverse);
      cam.matrixWorld.makeRotationFromQuaternion(view.c.quaternion);
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      const pixel = Math.max(1, view.h / 900);
      for (const mat of materials) mat.uniforms.pixel.value = pixel;
      renderer.render(scene, cam);
    },
  };
}
