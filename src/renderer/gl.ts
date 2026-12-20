import * as T from "three";
import { S, type State } from "../core";
import type { Camera } from "./camera";
export class GL {
  renderer: T.WebGLRenderer;
  scene = new T.Scene();
  geo = new T.BufferGeometry();
  mat = new T.ShaderMaterial({
    transparent: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      lens: { value: Array.from({ length: 8 }, () => new T.Vector4(0, 0, 0, 0)) },
      lensCount: { value: 0 },
      scale: { value: 1 },
      heat: { value: 0 },
    },
    vertexShader: `
 uniform vec4 lens[8];
 uniform int lensCount;
 attribute vec4 col;attribute vec4 vel;attribute float mass;attribute float temp;
 uniform float scale,heat;varying vec3 tint;varying float size,star;
 void main(){
 vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
 star=col.w;
 if(star>=3.){gl_Position=vec4(-2.,-2.,0.,1.);gl_PointSize=0.;return;}
 size=clamp(scale*100./p.w,0.65,6.);
 for(int i=0;i<8;i++){
  if(i>=lensCount) break;
  vec2 diff=p.xy/p.w-lens[i].xy;diff.x*=lens[i].w;float d2=dot(diff,diff);p.xy+=vec2(diff.x/lens[i].w,diff.y)*p.w*lens[i].z*lens[i].z/(d2+lens[i].z*lens[i].z+.000001);
 }
 gl_Position=p;
 gl_PointSize=mass<=0.?0.:(star>0.?min(440.,190.*size):min(64.,(9.+temp*4.)*size));
 tint=mass<=0.?vec3(0.):mix(col.rgb,mix(vec3(.05,.3,1.),vec3(1.,.18,.02),min(1.,length(vel.xyz)/12.)),max(heat,.15*min(1.,length(vel.xyz)/19.)))*temp;
 }`,
    fragmentShader: `
 varying vec3 tint;varying float size,star;
 void main(){vec2 uv=gl_PointCoord-.5;float d=dot(uv,uv);
 float f=star>0.?(.28*exp(-d*27.)+.6*exp(-d*230.)+3.*exp(-d*3600.)):(.034*exp(-d*19.)+.34*exp(-d*200.)+1.15*exp(-d*1400.));
 gl_FragColor=vec4(tint*f,min(1.,f*8.));}`,
  });
  buf?: T.InterleavedBuffer;
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    const obj = new T.Points(this.geo, this.mat);
    obj.frustumCulled = false;
    this.scene.add(obj);
  }
  draw(w: State, cam: Camera, heat = 0) {
    let { data: a } = w,
      renderer = this.renderer;
    if (
      renderer.domElement.width !== cam.w ||
      renderer.domElement.height !== cam.h
    )
      renderer.setSize(cam.w, cam.h, false);
    if (!a.length) {
      renderer.clear();
      return;
    }
    if (!this.buf || this.buf.array.length !== a.length) {
      this.geo.dispose();
      this.buf = new T.InterleavedBuffer(a, S).setUsage(T.DynamicDrawUsage);
      for (let [name, n, i] of [
        ["position", 3, 0],
        ["mass", 1, 3],
        ["vel", 4, 4],
        ["temp", 1, 13],
        ["col", 4, 16],
      ] as const)
        this.geo.setAttribute(
          name,
          new T.InterleavedBufferAttribute(this.buf, n, i),
        );
    }
    this.buf.array = a;
    this.buf.needsUpdate = true;
    this.mat.uniforms.scale.value =
      (cam.h / 800) ** 0.5 * Math.min(2, ((20000 * S) / a.length) ** 0.27);
    this.mat.uniforms.heat.value = heat;
    const lenses = this.mat.uniforms.lens.value as T.Vector4[];
    let count = 0;
    for (let i = 0; i < a.length && count < 8; i += S)
        if (a[i + 19] === 2 && a[i + 3] > 0) {
          let [x, y] = cam.project(a[i], a[i + 1], a[i + 2]);
          lenses[count++].set(
            (2 * x) / cam.w - 1,
            1 - (2 * y) / cam.h,
            (2.8 * a[i + 7]) / cam.unit / cam.h,
            cam.w / cam.h,
          );
        }
    this.mat.uniforms.lensCount.value = count;
    renderer.render(this.scene, cam.c);
  }
}
