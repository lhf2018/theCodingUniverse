import * as T from "three";
import { S, type State } from "../core";
import { SYSTEM, bodies, bodySize, displayPosition } from "../system";
import type { Camera } from "./camera";
import surface from "./surface.glsl?raw";

const vertexShader = `
varying vec3 localPoint;
varying vec3 worldPoint;
void main(){
 localPoint=position;
 worldPoint=(modelMatrix*vec4(position,1.)).xyz;
 gl_Position=projectionMatrix*viewMatrix*vec4(worldPoint,1.);
}`;
const ringShader = `
varying vec3 localPoint;
uniform vec3 lightDir;
uniform mat3 basis;
uniform float lit;
void main(){
 float d=length(localPoint);
 float dw=fwidth(d);
 float tone=.71+.13*sin(d*48.)+.06*sin(d*157.)*(1.-smoothstep(.008,.023,dw))+.08*sin(d*420.)*(1.-smoothstep(.003,.009,dw));
 float gap=smoothstep(.018,.027,abs(d-1.91))*(.54+.46*smoothstep(.004,.011,abs(d-2.19)));
 vec3 p=basis*localPoint;
 float forward=dot(p,lightDir);
 float shadow=forward<0.?smoothstep(.95,1.05,length(p-forward*lightDir)):1.;
 vec3 c=mix(vec3(.59,.44,.34),vec3(.99,.92,.79),tone)*(.18+lit*(.21+.61*shadow));
 float density=smoothstep(1.26,1.53,d)*(1.-smoothstep(2.21,2.32,d))*gap;
 gl_FragColor=vec4(c*tone,density*(.74+.2*tone)*(d>1.91?.75:1.));
}`;
function sprite() {
  const size = 512,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!,
    g = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  for (const [pos, alpha] of [
    [0, 1],
    [0.145, 1],
    [0.163, 0.77],
    [0.18, 0.5],
    [0.24, 0.24],
    [0.38, 0.087],
    [0.7, 0.02],
    [1, 0],
  ])
    g.addColorStop(pos, "rgba(255,128,37," + alpha + ")");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return new T.Sprite(
    new T.SpriteMaterial({
      map: texture,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
}
class SystemView {
  canvas = document.createElement("canvas");
  scene = new T.Scene();
  renderer = new T.WebGLRenderer({
    canvas: this.canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  sphere = new T.SphereGeometry(1, 96, 64);

  ringAxis = new T.Vector3(0.24, 0.91, -0.34).normalize();
  objects = bodies.map((_, i) => {
    const uniforms = {
      kind: { value: i },
      base: { value: new T.Vector3() },
      lightDir: { value: new T.Vector3() },
      lit: { value: 1 },
      axis: {
        value:
          i === 6 ? this.ringAxis : new T.Vector3(0.16, 1, -0.13).normalize(),
      },
      basis: { value: new T.Matrix3() },
    };
    const mesh = new T.Mesh(
      this.sphere,
      new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: surface }),
    );
    if (i === 6) {
      const ring = new T.Mesh(
        new T.RingGeometry(1.26, 2.32, 256),
        new T.ShaderMaterial({
          uniforms,
          vertexShader,
          fragmentShader: ringShader,
          side: T.DoubleSide,
          transparent: true,
          depthWrite: false,
        }),
      );
      ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), this.ringAxis);
      ring.updateMatrix();
      uniforms.basis.value.setFromMatrix4(ring.matrix);
      mesh.add(ring);
    }
    if (i === 0) {
      const glow = sprite();
      glow.scale.setScalar(12);
      mesh.add(glow);
    }
    this.scene.add(mesh);
    return { mesh, uniforms };
  });
  constructor(compare: boolean) {
    this.canvas.className = "surfaces" + (compare ? " secondary" : "");
    if (compare) document.getElementById("space")!.append(this.canvas);
    else document.getElementById("overlay")!.before(this.canvas);
  }
  render(w: State, c: Camera) {
    const a = w.data;
    if (this.canvas.width !== c.w || this.canvas.height !== c.h)
      this.renderer.setSize(c.w, c.h, false);
    this.canvas.hidden = false;
    for (const obj of this.objects) obj.mesh.visible = false;
    for (let i = 0; i < Math.min(32 * S, a.length); i += S) {
      const k = a[i + 19] - 3,
        obj = this.objects[k];
      if (!obj) continue;
      obj.mesh.visible = true;
      obj.mesh.position.set(...displayPosition(a, i));
      obj.mesh.scale.setScalar(bodySize(k + 3, a[i + 7]));
      obj.uniforms.base.value.fromArray(a, i + 16);
      if (k === 0) obj.uniforms.base.value.multiplyScalar(a[i + 13]);
    }
    const star = this.objects[0].mesh;
    for (const { mesh, uniforms } of this.objects) {
      uniforms.lightDir.value
        .subVectors(star.position, mesh.position)
        .normalize();
      uniforms.lit.value = star.visible ? 1 : 0;
    }
    this.renderer.render(this.scene, c.c);
  }
}
export function surfaces(compare = false) {
  let view: SystemView | undefined;
  return (w: State | undefined, c: Camera) => {
    if (w?.preset === SYSTEM) {
      view ??= new SystemView(compare);
      view.render(w, c);
    } else if (view) view.canvas.hidden = true;
  };
}
