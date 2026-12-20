import * as T from "three";
import { S, type State } from "../core";
import type { Camera } from "./camera";

const vertexShader = `
varying vec2 vUv;
void main(){
 vUv=uv;
 gl_Position=vec4(position.xy,0.,1.);
}`;

const fragmentShader = `
varying vec2 vUv;
uniform vec3 camPos;
uniform mat4 invViewProj;
uniform vec3 holePos[8];
uniform float holeR[8];
uniform int holeCount;
uniform float time;
uniform vec3 diskAxis;
uniform vec2 resolution;
float hash(vec2 p){
 return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
vec3 diskColor(float rad,float inner,float outer,float doppler,float redshift){
 float t=clamp((rad-inner)/(outer-inner),0.,1.);
 vec3 hot=mix(vec3(1.22,.86,.52),vec3(1.02,.38,.1),t);
 hot=mix(hot,vec3(.46,.09,.025),smoothstep(.62,1.,t));
 hot*=redshift;
 hot.r*=1.+.28*doppler;
 hot.b*=1.-.2*doppler;
 return hot*(.92+.42*max(doppler,0.));
}
float diskDensity(vec3 hit,float rad,float inner,float outer,float R,float lod){
 vec3 side=normalize(cross(diskAxis,abs(diskAxis.y)<.9?vec3(1.,0.,0.):vec3(0.,0.,1.)));
 vec2 uv=vec2(dot(hit,side),dot(hit,cross(diskAxis,side)));
 float ang=atan(uv.y,uv.x);
 float lodFade=smoothstep(14.,48.,lod);
 float scale=mix(.16,.04,lodFade);
 float n1=noise(uv*scale+vec2(time*.035,0.));
 float n2=noise(uv*scale*2.2-vec2(0.,time*.02));
 float arms=.5+.5*sin(ang*2.2+log(max(rad,R))*1.35-time*.9);
 float dens=.58+.18*n1+(.07*n2+.12*arms)*(1.-smoothstep(22.,78.,lod));
 dens*=smoothstep(inner,inner+R*1.05,rad);
 dens*=1.-smoothstep(outer-R*4.6,outer,rad);
 return dens;
}
bool hitDisk(vec3 pos,vec3 next,vec3 hp,vec3 vel,float R,float lod,inout vec3 glow,inout float trans){
 float z0=dot(pos-hp,diskAxis);
 float z1=dot(next-hp,diskAxis);
 if(z0*z1>=0.) return false;
 float u=z0/(z0-z1);
 vec3 hit=mix(pos,next,u)-hp;
 float rad=length(hit-diskAxis*dot(hit,diskAxis));
 float inner=R*1.8, outer=R*12.;
 if(rad<=inner || rad>=outer) return false;
 vec3 tang=normalize(cross(diskAxis,hit));
 float orbit=sqrt(max(.2,18./rad));
 float doppler=clamp(dot(tang,-vel)*orbit*.55,-.85,.85);
 float redshift=sqrt(max(.12,1.-R/max(rad,R*1.05)));
 float dens=diskDensity(hit,rad,inner,outer,R,lod);
 glow+=diskColor(rad,inner,outer,doppler,redshift)*dens*trans*.95;
 trans*=.42;
 return true;
}
void main(){
 vec2 ndc=vUv*2.-1.;
 vec4 far=invViewProj*vec4(ndc,1.,1.);
 far/=far.w;
 vec3 rd=normalize(far.xyz-camPos);
 vec3 ro=camPos;
 vec4 acc=vec4(0.);
 for(int h=0;h<8;h++){
  if(h>=holeCount) break;
  vec3 hp=holePos[h];
  float R=max(holeR[h],.08);
  vec3 oc=ro-hp;
  float dist=length(oc);
  float impact=length(cross(oc,rd));
  float bound=R*18.;
  if(impact>bound && dist>bound) continue;
  float lod=dist/R;
  vec3 glow=vec3(0.);
  float trans=1.;
  bool swallowed=false;
  float shadowR=R*2.6;
  float px=dist*.75/max(resolution.y,1.);
  if(lod>150.){
   float ring=exp(-pow((impact-shadowR)/max(px*2.4,.02),2.));
   glow+=vec3(1.2,.82,.46)*ring*.85;
   if(impact<shadowR){
    swallowed=true;
   }else{
    float denom=dot(rd,diskAxis);
    if(abs(denom)>0.0008){
     float t=dot(hp-ro,diskAxis)/denom;
     if(t>0.){
      vec3 hit=ro+rd*t-hp;
      float rad=length(hit-diskAxis*dot(hit,diskAxis));
      float inner=R*1.85, outer=R*12.;
      if(rad>inner && rad<outer && impact>shadowR*.96){
       vec3 tang=normalize(cross(diskAxis,hit));
       float doppler=clamp(dot(tang,-rd)*.62,-.75,.75);
       float dens=diskDensity(hit,rad,inner,outer,R,lod);
       glow+=diskColor(rad,inner,outer,doppler,1.)*dens;
      }
     }
    }
   }
  }else{
   float b=dot(oc,rd);
   float c=dot(oc,oc)-bound*bound;
   float disc=b*b-c;
   if(disc<0.) continue;
   float enter=max(0.,-b-sqrt(disc));
   vec3 pos=ro+rd*enter;
   vec3 vel=rd;
   vec3 L=cross(pos-hp,vel);
   float h2=dot(L,L);
   for(int i=0;i<112;i++){
    vec3 rel=pos-hp;
    float r2=dot(rel,rel);
    float r=sqrt(r2);
    if(r<R){swallowed=true;break;}
    if(r>bound*1.05 && dot(rel,vel)>0.) break;
    float stepSize=clamp(r*.068,.02,.58);
    vec3 accg=-1.5*R*h2*rel/(r2*r2*r+.0001);
    vel+=accg*stepSize;
    vel=normalize(vel);
    vec3 next=pos+vel*stepSize;
    hitDisk(pos,next,hp,vel,R,lod,glow,trans);
    if(impact>shadowR){
     float axis=abs(dot(normalize(rel),diskAxis));
     float jet=pow(axis,64.)*smoothstep(R*8.,R*3.1,r)*smoothstep(R*2.6,R*3.5,r);
     float jetFade=(1.-smoothstep(.28,.7,abs(dot(diskAxis,rd))))*(1.-smoothstep(10.,26.,lod));
     glow+=vec3(.42,.68,1.05)*jet*trans*jetFade*.22;
    }
    pos=next;
   }
   if(!swallowed){
    float ring=exp(-pow((impact-shadowR)/max(px*2.2,.015),2.));
    glow+=vec3(1.24,.86,.5)*ring*.7;
    float rear=exp(-pow((impact-shadowR*1.42)/max(px*3.4,.03),2.));
    float lift=abs(dot(normalize(cross(oc,rd)+vec3(.0001)),diskAxis));
    glow+=vec3(1.18,.72,.34)*rear*(.28+.72*lift)*(.35+.65*trans);
   }
  }
  if(swallowed){
   acc.rgb+=glow;
   acc.a=max(acc.a,1.);
  }else if(length(glow)>.01){
   acc.rgb+=glow;
   acc.a=max(acc.a,clamp(max(glow.r,max(glow.g,glow.b)),0.,1.));
  }
 }
 if(acc.a<.01 && length(acc.rgb)<.01) discard;
 gl_FragColor=vec4(acc.rgb,clamp(acc.a,0.,1.));
}`;

class HoleView {
  canvas = document.createElement("canvas");
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  renderer = new T.WebGLRenderer({
    canvas: this.canvas,
    antialias: false,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  uniforms = {
    camPos: { value: new T.Vector3() },
    invViewProj: { value: new T.Matrix4() },
    holePos: { value: Array.from({ length: 8 }, () => new T.Vector3()) },
    holeR: { value: new Float32Array(8) },
    holeCount: { value: 0 },
    time: { value: 0 },
    diskAxis: { value: new T.Vector3(0, -0.835, 0.55).normalize() },
    resolution: { value: new T.Vector2(1, 1) },
  };
  mesh = new T.Mesh(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    ),
    new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    }),
  );
  constructor() {
    this.canvas.className = "surfaces holes";
    document.getElementById("overlay")!.before(this.canvas);
    this.mesh.frustumCulled = false;
    this.mesh.geometry.setAttribute(
      "uv",
      new T.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2),
    );
    this.scene.add(this.mesh);
    this.renderer.setClearColor(0x000000, 0);
  }
  render(w: State, c: Camera) {
    const a = w.data;
    let count = 0;
    for (let i = 0; i < a.length && count < 8; i += S)
      if (a[i + 19] === 2 && a[i + 3] > 0) {
        this.uniforms.holePos.value[count].set(a[i], a[i + 1], a[i + 2]);
        this.uniforms.holeR.value[count] = a[i + 7];
        count++;
      }
    this.canvas.hidden = count === 0;
    if (!count) return;
    if (this.canvas.width !== c.w || this.canvas.height !== c.h)
      this.renderer.setSize(c.w, c.h, false);
    this.uniforms.resolution.value.set(c.w, c.h);
    this.uniforms.holeCount.value = count;
    this.uniforms.time.value = w.tick / 120;
    this.uniforms.camPos.value.copy(c.c.position);
    this.uniforms.invViewProj.value.copy(c.matrix).invert();
    this.renderer.render(this.scene, this.camera);
  }
}

export function holes() {
  let view: HoleView | undefined;
  return (w: State | undefined, c: Camera) => {
    if (!w) {
      if (view) view.canvas.hidden = true;
      return;
    }
    let n = 0;
    for (let i = 19; i < w.data.length; i += S) if (w.data[i] === 2) n++;
    if (n) {
      view ??= new HoleView();
      view.render(w, c);
    } else if (view) view.canvas.hidden = true;
  };
}
