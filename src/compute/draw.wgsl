struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
struct View{matrix:mat4x4f,screen:vec4f}
@group(0) @binding(0) var<storage,read> data:array<Body>;
@group(0) @binding(1) var<uniform> view:View;
@group(0) @binding(2) var<storage,read> holes:array<u32>;
struct Out{@builtin(position) p:vec4f,@location(0) uv:vec2f,@location(1) col:vec4f}
@vertex fn vs(@builtin(vertex_index) j:u32,@builtin(instance_index) i:u32)->Out{
 let b=data[i];
 let uv=vec2f(f32(j%2u),f32(j/2u))-.5;
 var p=view.matrix*vec4f(b.p.xyz,1);
 let star=b.color.w;
 if(star>=3.||b.p.w<=0.){return Out(vec4f(-2,-2,0,1),uv,vec4f(0));}
 let size=clamp(view.screen.z*100./p.w,.47,6.);
 let width=select(min(70.,(12.+b.info.y*5.)*size),min(670.,260.*size),star>0.);
 let heat=mix(vec3f(.02,.24,1),vec3f(1,.14,.01),min(1.,length(b.v.xyz)/12.));
 var col=mix(b.color.rgb,heat,max(view.screen.w,.15*min(1.,length(b.v.xyz)/19.)))*b.info.y;
 var pixel=uv*width;
 let nh=min(holes[0],16u);
 if(star==0.){
  for(var h=1u;h<=nh;h++){
    let hole=data[holes[h]];
    if(hole.p.w<=0. || hole.color.w!=2.){continue;}
    let delta=b.p.xyz-hole.p.xyz;
    let dist=length(delta);
    let close=clamp(1.-dist/max(16.,hole.v.w*12.),0.,1.);
    let relative=b.v.xyz-hole.v.xyz;
    let speed=length(relative);
    let hot=close*min(1.,speed*.073);
    col=mix(col,vec3f(1.,.43+.43*hot,.12+.5*hot)*b.info.y,hot*(1.-view.screen.w));
    let hp=view.matrix*vec4f(hole.p.xyz,1.);
    if(hp.w>0. && p.w>0.){
      let dv=(view.matrix*vec4f(relative,0.));
      let velocity=(dv.xy-dv.w*p.xy/p.w)*view.screen.xy*.5/p.w;
      let len=length(velocity);
      if(len>.001){
        let dir=velocity/len;
        let stretch=min(3.8,len*.024/max(1.,width))*close;
        pixel=dir*(pixel.x*(1.+stretch))+vec2f(-dir.y,dir.x)*pixel.y;
        col*=1.25/(1.+.45*stretch);
      }
      let offset=(p.xy/p.w-hp.xy/hp.w)*view.screen.xy*.5;
      let R=hole.v.w*view.screen.y*1.27/hp.w;
      let lens=select(.09,.64,p.w>hp.w)*R*R/(dot(offset,offset)+.72*R*R);
      pixel+=offset*lens;
    }
  }
 }
 return Out(vec4f(p.xy+pixel*2./view.screen.xy*p.w,p.zw),uv,vec4f(col,star));
}
@fragment fn fs(o:Out)->@location(0) vec4f{
 let d=dot(o.uv,o.uv);
 let core=.24*exp(-d*26.)+.75*exp(-d*230.)+5.*exp(-d*4200.);
 let f=.031*exp(-d*21.)+.28*exp(-d*300.)+1.35*exp(-d*1850.);
 return vec4f(o.col.rgb*select(f,core,o.col.w>0.),1.);
}
@group(0) @binding(2) var hdr:texture_2d<f32>;
@vertex fn quad(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
 return vec4f(f32(i%2u)*4.-1.,f32(i/2u)*4.-1.,0.,1.);
}
@fragment fn tone(@builtin(position) p:vec4f)->@location(0) vec4f{
 let a=textureLoad(hdr,vec2i(p.xy),0).rgb;
 let peak=max(a.x,max(a.y,a.z));
 let c=1.-exp(-1.55*(a+peak*.035));
 return vec4f(c,max(c.x,max(c.y,c.z)));
}
