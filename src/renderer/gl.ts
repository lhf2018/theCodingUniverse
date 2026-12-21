import * as T from "three";
import { S, type State } from "../core";
import type { Camera } from "./camera";
import { CLOUD, usesOptics } from "../wonders";
import { Optics } from "./optics";
export class GL {
  private optics?: Optics;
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
      cover: { value: Array.from({ length: 24 }, () => new T.Vector4(0, 0, 0, 0)) },
      coverCount: { value: 0 },
      scale: { value: 1 },
      heat: { value: 0 },
      cloud: { value: false },
    },
    vertexShader: `
 uniform bool cloud;
 uniform vec4 lens[8];
 uniform int lensCount;
 uniform vec4 cover[24];
 uniform int coverCount;
 attribute vec4 col;attribute vec4 vel;attribute float mass;attribute float temp;attribute float age;
 uniform float scale,heat;varying vec3 tint;varying float size,star;
 void main(){
 vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
 star=col.w;
 if(star==0. && age<0.) star=-1.;
 if((star>=2. && star<27.)||mass<=0.){gl_Position=vec4(-2.,-2.,0.,1.);gl_PointSize=0.;return;}
 for(int i=0;i<24;i++){
  if(i>=coverCount) break;
  if(p.w>cover[i].w){
   vec2 diff=p.xy/p.w-cover[i].xy; diff.x*=lensCount>0?lens[0].w:1.6;
   if(dot(diff,diff)<cover[i].z*cover[i].z){gl_Position=vec4(-2.,-2.,0.,1.);gl_PointSize=0.;return;}
  }
 }
 size=clamp(scale*100./p.w,0.65,6.);
 float glow=star==27.?1.5:(star==28.?0.65:((star==29.||star==30.)?0.5:1.));
 float glowR=clamp(sqrt(max(vel.w,0.04)),0.42,1.);
 for(int i=0;i<8;i++){
  if(i>=lensCount || star<0.) break;
  vec2 diff=p.xy/p.w-lens[i].xy;diff.x*=lens[i].w;float d2=dot(diff,diff);float R=lens[i].z;p.xy+=vec2(diff.x/lens[i].w,diff.y)*p.w*(.16*R*R/(d2+.38*R*R)+.62*R*R/(d2+.72*R*R));
 }
 gl_Position=p;
 gl_PointSize=mass<=0.?0.:(star>0.?min(420.,170.*size*glow*glowR):min(64.,(9.+temp*4.)*size));
 if(star<0.) gl_PointSize=clamp(vel.w*size*12.,4.,24.);
 if(cloud && star==0.){star=-2.;gl_PointSize=clamp(39.*size,8.,95.);}
 tint=mass<=0.?vec3(0.):mix(col.rgb,mix(vec3(.05,.3,1.),vec3(1.,.18,.02),min(1.,length(vel.xyz)/12.)),max(heat,.15*min(1.,length(vel.xyz)/19.)))*temp;
 }`,
    fragmentShader: `
 varying vec3 tint;varying float size,star;
 void main(){vec2 uv=gl_PointCoord-.5;float d=dot(uv,uv);
 float f=star>0.?(.2*exp(-d*18.)+.58*exp(-d*150.)+1.3*exp(-d*820.)+4.2*exp(-d*4200.)):(.026*exp(-d*16.)+.28*exp(-d*180.)+.95*exp(-d*980.)+1.4*exp(-d*2100.));
 if(star<0.) f=.42*exp(-d*16.)+1.25*exp(-d*150.);
 if(star < -1.5) f=.016*exp(-d*22.)+.56*exp(-d*2700.);
 if(star==27.) f=.3*exp(-d*8.)+.7*exp(-d*64.)+1.1*exp(-d*380.);
 if(star==28.) f=.34*exp(-d*26.)+1.05*exp(-d*220.)+2.2*exp(-d*1600.);
 if(star==29.||star==30.) f=.22*exp(-d*36.)+1.3*exp(-d*340.)+3.2*exp(-d*2400.);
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
        ["age", 1, 14],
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
    this.mat.uniforms.cloud.value = w.preset===CLOUD;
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
    const covers = this.mat.uniforms.cover.value as T.Vector4[];
    let hidden = 0;
    for (let i = 0; i < a.length && hidden < 8; i += S)
      if (a[i + 19] === 2 && a[i + 3] > 0) {
        const [x, y] = cam.project(a[i], a[i + 1], a[i + 2]);
        const depth =
          cam.matrix.elements[3] * a[i] +
          cam.matrix.elements[7] * a[i + 1] +
          cam.matrix.elements[11] * a[i + 2] +
          cam.matrix.elements[15];
        covers[hidden++].set(
          (2 * x) / cam.w - 1,
          1 - (2 * y) / cam.h,
          (2.7 * a[i + 7]) / cam.unit / cam.h,
          depth,
        );
      }
    if (w.preset === 10 || w.preset === 13)
      for (let i = 0; i < (w.preset === 10 ? Math.min(a.length, 32 * S) : a.length) && hidden < 24; i += S)
        if (a[i + 19] >= 3 && a[i + 19] <= 26 && a[i + 3] > 0) {
          const [x, y] = cam.project(a[i], a[i + 1], a[i + 2]);
          const depth =
            cam.matrix.elements[3] * a[i] +
            cam.matrix.elements[7] * a[i + 1] +
            cam.matrix.elements[11] * a[i + 2] +
            cam.matrix.elements[15];
          covers[hidden++].set(
            (2 * x) / cam.w - 1,
            1 - (2 * y) / cam.h,
            (2.2 * a[i + 7]) / cam.unit / cam.h,
            depth,
          );
        }
    this.mat.uniforms.coverCount.value = hidden;
    if(usesOptics(w.preset)) (this.optics??=new Optics()).draw(renderer,this.scene,cam,w);
    else renderer.render(this.scene, cam.c);
  }
}
