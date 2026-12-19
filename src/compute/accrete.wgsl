// One group owns a single hole. Every lane processes a disjoint strided
// subset, then the group adds mass, linear momentum and charge once.
struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
@group(0) @binding(0) var<storage,read_write> particles:array<Body>;
@group(0) @binding(1) var<storage,read> u:array<f32>;
@group(0) @binding(2) var<storage,read_write> captured:atomic<u32>;
var<workgroup> sums:array<vec4f,256>;
var<workgroup> charges:array<f32,256>;
@compute @workgroup_size(256)
fn capture(@builtin(local_invocation_index) lane:u32) {
  let hole=particles[0];
  let h=select(0.,1./240.,u[5]>.5);
  let center=hole.p.xyz+h*hole.v.xyz;
  var momentum=vec4f(0.);
  var charge=0.;
  var count=0u;
  for(var i=lane+1u;i<arrayLength(&particles);i+=256u) {
    let b=particles[i];
    if(b.p.w>0. && distance(b.p.xyz+h*b.v.xyz,center)<hole.v.w) {
      momentum+=vec4f(b.v.xyz,1.)*b.p.w;
      charge+=b.info.x;
      count+=1u;
      particles[i].p.w=0.;
      particles[i].color.w=0.;
    }
  }
  if(count>0u){atomicAdd(&captured,count);}
  sums[lane]=momentum;
  charges[lane]=charge;
  workgroupBarrier();
  for(var width=128u;width>0u;width/=2u) {
    if(lane<width){
      sums[lane]+=sums[lane+width];
      charges[lane]+=charges[lane+width];
    }
    workgroupBarrier();
  }
  if(lane==0u && sums[0].w>0.){
    let mass=hole.p.w+sums[0].w;
    particles[0].p.w=mass;
    particles[0].v=vec4f((hole.v.xyz*hole.p.w+sums[0].xyz)/mass,hole.v.w);
    particles[0].info.x+=charges[0];
  }
}
