struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
struct View{matrix:mat4x4f,screen:vec4f,cloud:f32}
@group(0) @binding(0) var<storage,read> data:array<Body>;
@group(0) @binding(1) var<uniform> view:View;
@group(0) @binding(2) var<storage,read> holes:array<u32>;
struct Out{@builtin(position) p:vec4f,@location(0) uv:vec2f,@location(1) col:vec4f}
@vertex fn vs(@builtin(vertex_index) j:u32,@builtin(instance_index) i:u32)->Out{
 let b=data[i];
 let uv=vec2f(f32(j%2u),f32(j/2u))-.5;
 var p=view.matrix*vec4f(b.p.xyz,1);
 let star=b.color.w;
 if((star>=2. && star<27.)||b.p.w<=0.){return Out(vec4f(-2,-2,0,1),uv,vec4f(0));}
 let size=clamp(view.screen.z*100./p.w,.47,6.);
 var glow=select(1.,1.15,star>0.);
 if(star==27.){glow=1.55;}
 if(star==28.){glow=.62;}
 if(star==29. || star==30.){glow=.48;}
 let glowR=clamp(sqrt(max(b.v.w,.04)),.42,1.);
 var width=select(min(70.,(12.+b.info.y*5.)*size),min(520.,210.*size*glow*glowR),star>0.);
 let debris=star==0. && b.info.z<0.;
 let gas=view.cloud>0. && star==0. && !debris;
 if(gas){width=clamp(39.*size,8.,95.);}
 if(debris){width=min(width,clamp(b.v.w*view.screen.y*2.4/max(p.w,.01),4.,24.));}
 let heat=mix(vec3f(.02,.24,1),vec3f(1,.14,.01),min(1.,length(b.v.xyz)/12.));
 var col=mix(b.color.rgb,heat,select(max(view.screen.w,.15*min(1.,length(b.v.xyz)/19.)),0.,star>=27.))*b.info.y;
 var pixel=uv*width;
 var stretchAxis=vec2f(0.);
 var stretchAmount=0.;
 if(star==1. || star==27.){
  for(var h=1u;h<=min(holes[0],16u);h++){
   let hole=data[holes[h]];
   if(hole.p.w<=0. || hole.color.w!=2.){continue;}
   let delta=hole.p.xyz-b.p.xyz;
   let dist=length(delta);
   let rt=hole.v.w*2.8*pow(max(hole.p.w,1.)/max(b.p.w,.4),1./3.);
   let amount=clamp((rt*2.1-dist)/(rt*1.1),0.,1.);
   if(amount>stretchAmount){
    let hp=view.matrix*vec4f(hole.p.xyz,1.);
    if(hp.w>0. && p.w>0.){
     let dir=(hp.xy/hp.w-p.xy/p.w)*view.screen.xy;
     if(length(dir)>.001){
      stretchAxis=normalize(dir);
      stretchAmount=amount;
     }
    }
   }
  }
 }
 if(debris){
  let vp=view.matrix*vec4f(b.p.xyz+b.v.xyz*.08,1.);
  if(vp.w>0. && p.w>0.){
   let dir=(vp.xy/vp.w-p.xy/p.w)*view.screen.xy;
   if(length(dir)>.001){
    stretchAxis=normalize(dir);
    stretchAmount=clamp(length(b.v.xyz)*.045,.15,.55);
   }
  }
 }
 let nh=min(holes[0],16u);
 let planetBase=1u+nh;
 let np=select(0u,min(holes[planetBase],32u),arrayLength(&holes)>planetBase);
 for(var pi=0u;pi<np;pi++){
  let body=data[holes[planetBase+1u+pi]];
  if(body.p.w<=0. || body.color.w<3. || body.color.w>26.){continue;}
  let bp=view.matrix*vec4f(body.p.xyz,1.);
  if(bp.w<=0. || p.w<=bp.w){continue;}
  let offset=(p.xy/p.w-bp.xy/bp.w)*view.screen.xy*.5;
  let radius=body.v.w*view.screen.y*1.15/bp.w;
  if(length(offset)<radius){return Out(vec4f(-2.,-2.,0.,1.),uv,vec4f(0.));}
 }
 for(var h=1u;h<=nh;h++){
  let hole=data[holes[h]];
  if(hole.p.w<=0. || hole.color.w!=2.){continue;}
  let hp=view.matrix*vec4f(hole.p.xyz,1.);
  if(hp.w>0. && p.w>hp.w){
   let offset=(p.xy/p.w-hp.xy/hp.w)*view.screen.xy*.5;
   let shadow=hole.v.w*view.screen.y*1.35/hp.w;
   if(length(offset)<shadow){return Out(vec4f(-2.,-2.,0.,1.),uv,vec4f(0.));}
  }
 }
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
    if(!debris && hp.w>0. && p.w>0.){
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
      let impact=length(offset);
      let photon=max(R*1.48,.001);
      let bend=select(.11,.78,p.w>hp.w)*R*R/(impact*impact+.38*R*R);
      let ring=exp(-pow((impact-photon)/max(.18*R,.001),2.));
      pixel+=offset*bend;
      col+=vec3f(1.,.72,.38)*ring*.55*(1.-view.screen.w);
    }
  }
 }
 if(stretchAmount>0.){
  let along=1.+stretchAmount*(select(1.7,1.15,star==0.));
  let side=vec2f(-stretchAxis.y,stretchAxis.x);
  let across=select(1./sqrt(along),1.,star==0.);
  pixel=stretchAxis*(dot(pixel,stretchAxis)*along)+side*(dot(pixel,side)*across);
 }
 if(debris){col*=1.05;}
 return Out(vec4f(p.xy+pixel*2./view.screen.xy*p.w,p.zw),uv,vec4f(col,select(select(star,-1.,debris),-2.,gas)));
}
@fragment fn fs(o:Out)->@location(0) vec4f{
 let d=dot(o.uv,o.uv);
 if(o.col.w < -1.5){return vec4f(o.col.rgb*(.012*exp(-d*22.)+.48*exp(-d*2700.)),1.);}
 if(o.col.w<0.){
  let streak=exp(-d*16.);
  let core=exp(-d*150.);
  return vec4f(o.col.rgb*(streak*.42+core*1.25),1.);
 }
 var core=.18*exp(-d*18.)+.62*exp(-d*160.)+1.4*exp(-d*900.)+6.2*exp(-d*5200.);
 if(o.col.w==27.){core=.28*exp(-d*8.)+.7*exp(-d*70.)+1.2*exp(-d*420.);}
 if(o.col.w==28.){core=.35*exp(-d*28.)+1.1*exp(-d*240.)+2.4*exp(-d*1800.);}
 if(o.col.w==29. || o.col.w==30.){core=.2*exp(-d*40.)+1.4*exp(-d*380.)+3.6*exp(-d*2600.);}
 let f=.024*exp(-d*16.)+.22*exp(-d*220.)+.9*exp(-d*1100.)+1.6*exp(-d*2400.);
 return vec4f(o.col.rgb*select(f,core,o.col.w>0.),1.);
}
@group(0) @binding(2) var hdr:texture_2d<f32>;
@vertex fn quad(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
 return vec4f(f32(i%2u)*4.-1.,f32(i/2u)*4.-1.,0.,1.);
}
@fragment fn tone(@builtin(position) p:vec4f)->@location(0) vec4f{
 let dim=vec2i(textureDimensions(hdr));
 let px=vec2i(p.xy);
 let a=textureLoad(hdr,px,0).rgb;
 var bloom=vec3f(0.);
 let taps=array<vec2i,8>(vec2i(2,0),vec2i(-2,0),vec2i(0,2),vec2i(0,-2),vec2i(3,3),vec2i(-3,3),vec2i(3,-3),vec2i(-3,-3));
 for(var i=0;i<8;i++){
  let q=clamp(px+taps[i],vec2i(0),dim-vec2i(1));
  let s=textureLoad(hdr,q,0).rgb;
  bloom+=max(s-vec3f(.55),vec3f(0.));
 }
 let lit=a+bloom*.045;
 let peak=max(lit.x,max(lit.y,lit.z));
 let c=1.-exp(-1.55*(lit+peak*.035));
 return vec4f(c,max(c.x,max(c.y,c.z)));
}
