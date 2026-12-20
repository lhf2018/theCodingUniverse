// Collect every live hole, then capture in index order so two holes
// cannot claim the same particle and hole-hole mergers match the CPU.
struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
@group(0) @binding(0) var<storage,read_write> particles:array<Body>;
@group(0) @binding(1) var<storage,read> u:array<f32>;
@group(0) @binding(2) var<storage,read_write> tally:array<atomic<u32>>;
@group(0) @binding(3) var<storage,read_write> holes:array<u32>;
var<workgroup> sums:array<vec4f,256>;
var<workgroup> charges:array<f32,256>;
var<workgroup> holeCount:u32;

fn frozen(p:vec3f)->bool{
 for(var f=0u;f<u32(u[13]);f++){
  let k=32u+12u*f;
  if(u[k+8u]==3. && distance(p,vec3f(u[k],u[k+1u],u[k+2u]))<u[k+3u]){return true;}
 }
 return false;
}
@compute @workgroup_size(256)
fn capture(@builtin(local_invocation_index) lane:u32) {
  let n=arrayLength(&particles);
  if(lane==0u){atomicStore(&tally[3],0u);}
  workgroupBarrier();
  storageBarrier();
  for(var i=lane;i<n;i+=256u){
    if(particles[i].color.w==2. && particles[i].p.w>0.){
      let slot=atomicAdd(&tally[3],1u);
      holes[slot]=i;
    }
  }
  storageBarrier();
  workgroupBarrier();
  if(lane==0u){
    let nh=atomicLoad(&tally[3]);
    for(var a=1u;a<nh;a++){
      let v=holes[a];
      var b=a;
      loop{
        if(b==0u || holes[b-1u]<=v){break;}
        holes[b]=holes[b-1u];
        b--;
      }
      holes[b]=v;
    }
  }
  workgroupBarrier();
  storageBarrier();
  if(lane==0u){holeCount=atomicLoad(&tally[3]);}
  let nh=workgroupUniformLoad(&holeCount);
  for(var h=0u;h<nh;h++){
    let hi=holes[h];
    let hole=particles[hi];
    let live=hole.p.w>0. && hole.color.w==2. && !frozen(hole.p.xyz);
    var momentum=vec4f(0.);
    var charge=0.;
    var count=0u;
    if(live){
      for(var i=lane;i<n;i+=256u){
        if(i==hi){continue;}
        let b=particles[i];
        if(b.p.w>0. && !frozen(b.p.xyz) && distance(b.p.xyz,hole.p.xyz)<hole.v.w){
          momentum+=vec4f(b.v.xyz,1.)*b.p.w;
          charge+=b.info.x;
          count+=1u;
          particles[i].p.w=0.;
          particles[i].color.w=0.;
        }
      }
    }
    if(count>0u){atomicAdd(&tally[0],count);}
    sums[lane]=momentum;
    charges[lane]=charge;
    workgroupBarrier();
    storageBarrier();
    for(var width=128u;width>0u;width/=2u){
      if(lane<width){
        sums[lane]+=sums[lane+width];
        charges[lane]+=charges[lane+width];
      }
      workgroupBarrier();
    }
    if(lane==0u && live && sums[0].w>0.){
      let mass=hole.p.w+sums[0].w;
      particles[hi].p.w=mass;
      particles[hi].v=vec4f((hole.v.xyz*hole.p.w+sums[0].xyz)/mass,hole.v.w);
      particles[hi].info.x+=charges[0];
    }
    workgroupBarrier();
    storageBarrier();
  }
}
