struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
@group(0) @binding(0) var<storage,read_write> particles:array<Body>;
@group(0) @binding(1) var<storage,read> u:array<f32>;
@group(0) @binding(2) var<storage,read_write> info:array<f32>;
fn frozen(p:vec3f)->bool{
 for(var f=0u;f<u32(u[13]);f++){
  let k=32u+12u*f;
  if(u[k+8u]==3. && distance(p,vec3f(u[k],u[k+1u],u[k+2u]))<u[k+3u]){return true;}
 }
 return false;
}
@compute @workgroup_size(128)
fn prepare(@builtin(global_invocation_id) gid:vec3u){
  let i=gid.x;
  if(i>=arrayLength(&particles) || info[2]<0.){return;}
  var b=particles[i];
  if(b.p.w<=0. || (u[13]>0. && frozen(b.p.xyz))){return;}
  let h=select(0.,1./240.,u[5]>.5);
  b.p=vec4f(b.p.xyz+h*b.v.xyz,b.p.w);
  particles[i]=b;
}
@compute @workgroup_size(1)
fn clock(){
  if(particles[0].p.w < -1e30 || u[0] < -1e30){return;}
  info[1]+=1.;
}
