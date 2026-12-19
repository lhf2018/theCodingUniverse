struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
@group(0) @binding(0) var<storage,read> src:array<Body>;
@group(0) @binding(1) var<storage,read_write> dst:array<Body>;
@group(0) @binding(2) var<storage,read> u:array<f32>;

fn frozen(p:vec3f)->bool{
 for(var f=0u;f<u32(u[13]);f++){
  let k=16u+12u*f;
  if(u[k+8u]==3. && distance(p,vec3f(u[k],u[k+1u],u[k+2u]))<u[k+3u]){return true;}
 }
 return false;
}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) gid:vec3u){
 let i=gid.x;
 let n=arrayLength(&src);
 if(i>=n){return;}
 var b=src[i];
 if(b.p.w<=0.){dst[i]=b;return;}
 if(u[13]>0. && frozen(b.p.xyz)){dst[i]=b;return;}
 var acc=vec3f(u[6],u[7],u[8]);
 let dt=1./120.;
 let h=select(0.,dt*.5,u[5]>.5);
 let mid=b.p.xyz+h*b.v.xyz;
 let samples=u32(u[12]);
 let allPairs=n<=samples*8u;
 let k=select(u32(u[10]),n,allPairs);
 let count=select(k+min(samples,n-k),n,allPairs);
 for(var j=0u;j<count;j++){
 var index=j;
 var weight=1.;
 if(j>=k){
 weight=f32(n-k)/f32(count-k);
 index=min(n-1u,k+u32((f32(j-k)+.5)*weight));
 }
 if(index==i){continue;}
 let other=src[index].p;
 var drift=h;
 if(u[13]>0. && frozen(other.xyz)){drift=0.;}
 let d=other.xyz+drift*src[index].v.xyz-mid;
 let d2=dot(d,d);
 if(u[4]>0. && d2>u[4]*u[4]){continue;}
 let s=d2+max(1e-10,u[1]*u[1]);
 var f=inverseSqrt(s)/s;
 if(u[2]!=2.){ f=pow(s,-.5*(1.+u[2])); }
 acc+=d*(f*other.w*weight*u[0]);
 }
 for(var field=0u;field<u32(u[13]);field++){
 let o=16u+12u*field;
 let delta=mid-vec3f(u[o],u[o+1u],u[o+2u]);
 let radius=u[o+3u];
 let axis=vec3f(u[o+4u],u[o+5u],u[o+6u]);
 let strength=u[o+7u];
 let kind=u[o+8u];
 if(kind==1.){
   let soft=dot(delta,delta)+max(.001,u[1]*u[1]);
   acc-=delta*strength*inverseSqrt(soft)/soft;
 }else if(kind==2. && length(delta)<radius){
   acc+=cross(axis,delta)*strength*(1.-length(delta)/radius)/radius;
 }
 }
 // Dissipative gas approximation: transfer angular momentum out of the
 // orbit near the hole. The attractive acceleration still comes from G.
 if(u[14]>0. && i!=0u && b.color.w==0. && u[0]>0.){
    let hole=src[0];
    let delta=hole.p.xyz+h*hole.v.xyz-mid;
    let q=max(0.,1.-length(delta)/max(16.,hole.v.w*12.));
    if(u[4]<=0. || length(delta)<=u[4]){
      acc+=(hole.v.xyz-b.v.xyz)*u[15]*q*q;
    }
 }
 var v=(b.v.xyz+acc*dt)*exp(-u[3]*dt);
 if(u[9]>0. && length(v)>u[9]){v=normalize(v)*u[9];}
 let x=mid*(1.+u[11]*dt)+v*(dt-h);
 if(all(abs(x)<vec3f(1e14)) && all(abs(acc)<vec3f(1e20))){
 b.p=vec4f(x,b.p.w);b.v=vec4f(v,b.v.w);b.a=vec4f(acc,b.a.w);b.info.z+=dt;
 }
 dst[i]=b;
}
