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
uniform float lit,ringKind;
void main(){
 float d=length(localPoint);
 float dw=fwidth(d);
 float tone=.71+.13*sin(d*48.)+.06*sin(d*157.)*(1.-smoothstep(.008,.023,dw))+.08*sin(d*420.)*(1.-smoothstep(.003,.009,dw));
 float gap=smoothstep(.022,.034,abs(d-1.91))*(.42+.58*smoothstep(.006,.014,abs(d-2.19)))*smoothstep(.008,.016,abs(d-2.04));
 vec3 p=basis*localPoint;
 float forward=dot(p,lightDir);
 float shadow=forward<0.?smoothstep(.95,1.05,length(p-forward*lightDir)):1.;
 vec3 ice=mix(vec3(.42,.5,.55),vec3(.78,.86,.9),tone);
 vec3 dust=mix(vec3(.59,.44,.34),vec3(.99,.92,.79),tone);
 vec3 c=mix(dust,ice,step(1.5,ringKind))*(.18+lit*(.21+.61*shadow));
 float inner=ringKind>1.5?1.42:1.26;
 float outer=ringKind>1.5?1.78:2.32;
 float density=smoothstep(inner,inner+.18,d)*(1.-smoothstep(outer-.1,outer,d));
 density*=ringKind>1.5?.38:gap;
 gl_FragColor=vec4(c*tone,density*(.74+.2*tone)*(d>1.91?.75:1.));
}`;
const atmosphereShader = `
varying vec3 localPoint;
varying vec3 worldPoint;
uniform vec3 lightDir,air;
uniform float lit;
void main(){
 vec3 n=normalize(localPoint), V=normalize(cameraPosition-worldPoint);
 float rim=pow(1.-clamp(dot(n,V),0.,1.),2.2);
 float day=smoothstep(-.2,.35,dot(n,lightDir));
 gl_FragColor=vec4(air*(.08+.9*day)*lit,rim*(.18+.55*day)*lit);
}`;
function tailSprite() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createLinearGradient(64, 500, 64, 8);
  g.addColorStop(0, "rgba(210,235,255,0)");
  g.addColorStop(0.18, "rgba(170,210,255,0.08)");
  g.addColorStop(0.55, "rgba(220,240,255,0.28)");
  g.addColorStop(0.86, "rgba(255,255,255,0.5)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(64, 500);
  ctx.quadraticCurveTo(46, 280, 54, 24);
  ctx.quadraticCurveTo(64, 6, 74, 24);
  ctx.quadraticCurveTo(82, 280, 64, 500);
  ctx.fill();
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return new T.Sprite(
    new T.SpriteMaterial({
      map: texture,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
}
function sprite(inner: string, outer: string) {
  const size = 512,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!,
    g = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  for (const [pos, alpha] of [
    [0, 1],
    [0.12, 1],
    [0.16, 0.82],
    [0.2, 0.5],
    [0.28, 0.22],
    [0.42, 0.08],
    [0.7, 0.02],
    [1, 0],
  ] as const)
    g.addColorStop(pos, pos < 0.2 ? inner.replace("A", String(alpha)) : outer.replace("A", String(alpha)));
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
function axisFor(i: number) {
  if (i === 6) return new T.Vector3(0.24, 0.91, -0.34).normalize();
  if (i === 7) return new T.Vector3(0.97, 0.12, -0.18).normalize();
  return new T.Vector3(0.16, 1, -0.13).normalize();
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
  sphere = new T.SphereGeometry(1, 128, 80);

  objects = bodies.map((body, i) => {
    const uniforms = {
      kind: { value: i },
      base: { value: new T.Vector3() },
      lightDir: { value: new T.Vector3() },
      lit: { value: 1 },
      time: { value: 0 },
      spin: { value: body.spin ?? 0.2 },
      axis: { value: axisFor(i) },
      basis: { value: new T.Matrix3() },
      ringKind: { value: body.rings ?? 0 },
      air: { value: new T.Vector3() },
    };
    const mesh = new T.Mesh(
      this.sphere,
      new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: surface }),
    );
    if (body.rings) {
      const inner = body.rings > 1 ? 1.42 : 1.26,
        outer = body.rings > 1 ? 1.78 : 2.32;
      const ring = new T.Mesh(
        new T.RingGeometry(inner, outer, 256),
        new T.ShaderMaterial({
          uniforms,
          vertexShader,
          fragmentShader: ringShader,
          side: T.DoubleSide,
          transparent: true,
          depthWrite: false,
        }),
      );
      ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), uniforms.axis.value);
      ring.updateMatrix();
      uniforms.basis.value.setFromMatrix4(ring.matrix);
      mesh.add(ring);
    }
    if (i === 0) {
      const glow = sprite("rgba(255,220,140,A)", "rgba(255,128,37,A)");
      glow.scale.setScalar(13.5);
      mesh.add(glow);
      const corona = sprite("rgba(255,170,70,A)", "rgba(255,90,20,A)");
      corona.scale.setScalar(22);
      mesh.add(corona);
    }
    if (i === 3) {
      const clouds = new T.Mesh(
        this.sphere,
        new T.ShaderMaterial({
          uniforms,
          vertexShader,
          fragmentShader: `
varying vec3 localPoint;
uniform float time,spin,lit;
uniform vec3 lightDir;
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){vec3 c=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(c),hash(c+vec3(1,0,0)),f.x),mix(hash(c+vec3(0,1,0)),hash(c+vec3(1,1,0)),f.x),f.y),mix(mix(hash(c+vec3(0,0,1)),hash(c+vec3(1,0,1)),f.x),mix(hash(c+vec3(0,1,1)),hash(c+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){
 vec3 n=normalize(localPoint);
 float a=time*spin*1.15; float c=cos(a),s=sin(a);
 vec3 p=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z)*3.4;
 float cloud=noise(p)+.5*noise(p*2.1)+.25*noise(p*4.3);
 float cover=smoothstep(.78,1.12,cloud);
 float day=smoothstep(-.15,.3,dot(n,lightDir));
 gl_FragColor=vec4(vec3(.96,.98,1.)*lit*(.25+.75*day),cover*.82*lit);
}`,
          transparent: true,
          depthWrite: false,
        }),
      );
      clouds.scale.setScalar(1.018);
      mesh.add(clouds);
    }
    if (i === 2 || i === 3 || i === 13 || i === 20) {
      uniforms.air.value.set(
        i === 3 ? 0.19 : i === 13 ? 0.55 : 0.9,
        i === 3 ? 0.57 : i === 13 ? 0.75 : 0.72,
        i === 3 ? 1 : i === 13 ? 1 : 0.38,
      );
      const shell = new T.Mesh(
        this.sphere,
        new T.ShaderMaterial({
          uniforms,
          vertexShader,
          fragmentShader: atmosphereShader,
          transparent: true,
          depthWrite: false,
          side: T.BackSide,
        }),
      );
      shell.scale.setScalar(i === 3 ? 1.045 : 1.06);
      mesh.add(shell);
    }
    this.scene.add(mesh);
    let tail: T.Sprite | undefined;
    if (body.ecc) {
      tail = tailSprite();
      tail.scale.set(0.22, 1.45, 1);
      tail.renderOrder = 2;
      this.scene.add(tail);
    }
    return { mesh, uniforms, tail };
  });
  sun = new T.Vector3();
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
    for (const obj of this.objects) {
      obj.mesh.visible = false;
      if (obj.tail) obj.tail.visible = false;
    }
    for (let i = 0; i < Math.min(32 * S, a.length); i += S) {
      const k = a[i + 19] - 3,
        obj = this.objects[k];
      if (!obj) continue;
      obj.mesh.visible = true;
      obj.mesh.position.set(...displayPosition(a, i));
      obj.mesh.scale.setScalar(bodySize(k + 3, a[i + 7]));
      obj.uniforms.base.value.fromArray(a, i + 16);
      obj.uniforms.time.value = w.tick / 120;
      if (k === 0) {
        obj.uniforms.base.value.multiplyScalar(a[i + 13]);
        this.sun.copy(obj.mesh.position);
      }
      if (obj.tail) {
        const away = obj.mesh.position.clone().sub(this.sun).normalize();
        const size = Math.max(obj.mesh.scale.x, 0.04);
        const dist = Math.max(obj.mesh.position.distanceTo(this.sun), 1);
        const grow = Math.min(3.4, Math.max(0.7, 16 / dist));
        obj.tail.visible = true;
        obj.tail.scale.set(size * 0.95 * grow, size * 3.4 * grow, 1);
        obj.tail.position
          .copy(obj.mesh.position)
          .addScaledVector(away, size * 1.85 * grow);
        const head = c.project(
          obj.mesh.position.x,
          obj.mesh.position.y,
          obj.mesh.position.z,
        );
        const tip = c.project(
          obj.mesh.position.x + away.x,
          obj.mesh.position.y + away.y,
          obj.mesh.position.z + away.z,
        );
        obj.tail.material.rotation = Math.atan2(tip[0] - head[0], head[1] - tip[1]);
      }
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
