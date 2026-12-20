struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
struct Atom {mass:atomic<u32>,mx:atomic<u32>,my:atomic<u32>,mz:atomic<u32>,count:atomic<u32>,pad0:atomic<u32>,pad1:atomic<u32>,pad2:atomic<u32>}
struct Node {mass:f32,cx:f32,cy:f32,cz:f32,size:f32,head:i32,count:u32,pad:u32}
@group(0) @binding(0) var<storage,read> src:array<Body>;
@group(0) @binding(1) var<storage,read_write> atoms:array<Atom>;
@group(0) @binding(2) var<storage,read_write> nodes:array<Node>;
@group(0) @binding(3) var<storage,read_write> heads:array<atomic<i32>>;
@group(0) @binding(4) var<storage,read_write> links:array<i32>;
@group(0) @binding(5) var<storage,read_write> bounds:array<f32>;
@group(0) @binding(6) var<storage,read_write> scratch:array<atomic<u32>>;
@group(0) @binding(7) var<storage,read_write> sorted:array<Body>;
@group(0) @binding(8) var<storage,read_write> sortedId:array<u32>;
@group(0) @binding(9) var<storage,read_write> starts:array<u32>;
@group(0) @binding(10) var<storage,read_write> cursor:array<atomic<u32>>;
@group(0) @binding(11) var<storage,read_write> scan:array<u32>;
@group(0) @binding(12) var<storage,read_write> scanTmp:array<u32>;
@group(0) @binding(13) var<storage,read_write> partial:array<f32>;
@group(0) @binding(14) var<storage,read_write> blocks:array<u32>;

const DEPTH:u32=7u;
const LEAF0:u32=299593u;
const LEAVES:u32=2097152u;
const NODES:u32=2396745u;
const INTERNAL:u32=299593u;
const LIST_CAP:u32=262144u;
const SCALE:f32=1024.;
const MARK_BASE:u32=1u+LEAVES;
const LIST_A:u32=MARK_BASE+INTERNAL;
const LIST_B:u32=LIST_A+1u+LIST_CAP;
const LIVE_A:u32=LIST_B+1u+LIST_CAP;
const LIVE_B:u32=LIVE_A+1u+INTERNAL;
const PHASE:u32=LIVE_B+1u+INTERNAL;
const SCRATCH:u32=PHASE+1u;

fn levelStart(d:u32)->u32{
  var n=1u;
  var s=0u;
  for(var i=0u;i<d;i++){s+=n; n*=8u;}
  return s;
}
fn childIndex(index:u32, depth:u32, oct:u32)->u32{
  let local=index-levelStart(depth);
  return levelStart(depth+1u)+local*8u+oct;
}
fn parentOf(index:u32)->u32{
  let depth=levelOf(index);
  let local=index-levelStart(depth);
  return levelStart(depth-1u)+local/8u;
}
fn levelOf(index:u32)->u32{
  if(index<1u){return 0u;}
  if(index<9u){return 1u;}
  if(index<73u){return 2u;}
  if(index<585u){return 3u;}
  if(index<4681u){return 4u;}
  if(index<37449u){return 5u;}
  if(index<299593u){return 6u;}
  return 7u;
}
fn leafOf(p:vec3f)->u32{
  var origin=vec3f(bounds[0],bounds[1],bounds[2]);
  var size=max(bounds[3],1e-3);
  let q=clamp(p,origin,origin+vec3f(size*(1.-1e-6)));
  var index=0u;
  for(var d=0u;d<DEPTH;d++){
    size*=.5;
    var oct=0u;
    if(q.x>=origin.x+size){oct+=1u; origin.x+=size;}
    if(q.y>=origin.y+size){oct+=2u; origin.y+=size;}
    if(q.z>=origin.z+size){oct+=4u; origin.z+=size;}
    index=childIndex(index,d,oct);
  }
  return index;
}
fn liveBase()->u32{
  return select(LIVE_A,LIVE_B,atomicLoad(&scratch[PHASE])==1u);
}
fn appendLive(index:u32){
  let base=liveBase();
  let k=atomicAdd(&scratch[base],1u);
  atomicStore(&scratch[base+1u+k],index);
}
fn clearLeaf(slot:u32){
  atomicStore(&atoms[slot].mass,0u);
  atomicStore(&atoms[slot].mx,0u);
  atomicStore(&atoms[slot].my,0u);
  atomicStore(&atoms[slot].mz,0u);
  atomicStore(&heads[slot],-1);
  atomicStore(&atoms[slot].count,0u);
  nodes[LEAF0+slot]=Node(0.,0.,0.,0.,0.,-1,0u,0u);
}
fn reduceNode(index:u32){
  let depth=levelOf(index);
  var mass=0.;
  var cx=0.; var cy=0.; var cz=0.;
  var kids=0u;
  for(var o=0u;o<8u;o++){
    let c=nodes[childIndex(index,depth,o)];
    if(c.mass<=0.){continue;}
    cx+=c.cx*c.mass; cy+=c.cy*c.mass; cz+=c.cz*c.mass;
    mass+=c.mass;
    kids+=1u;
  }
  var n=Node(0.,0.,0.,0.,bounds[3]/f32(1u<<depth),-1,kids,0u);
  if(mass>0.){
    n.mass=mass;
    n.cx=cx/mass; n.cy=cy/mass; n.cz=cz/mass;
  }
  nodes[index]=n;
}
fn collectParent(child:u32, dst:u32){
  if(child==0u){return;}
  let parent=parentOf(child);
  if(atomicExchange(&scratch[MARK_BASE+parent],1u)==0u){
    let k=atomicAdd(&scratch[dst],1u);
    atomicStore(&scratch[dst+1u+k],parent);
    appendLive(parent);
  }
}
var<workgroup> reduceMin:array<vec3f,128>;
var<workgroup> reduceMax:array<vec3f,128>;
@compute @workgroup_size(128)
fn measurePartial(@builtin(global_invocation_id) gid:vec3u,@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) wid:vec3u){
  var mn=vec3f(1e20);
  var mx=vec3f(-1e20);
  if(gid.x<arrayLength(&src)){
    let b=src[gid.x];
    if(b.p.w>0. && b.color.w!=2.){
      mn=b.p.xyz;
      mx=b.p.xyz;
    }
  }
  reduceMin[lane]=mn;
  reduceMax[lane]=mx;
  workgroupBarrier();
  for(var width=64u;width>0u;width/=2u){
    if(lane<width){
      reduceMin[lane]=min(reduceMin[lane],reduceMin[lane+width]);
      reduceMax[lane]=max(reduceMax[lane],reduceMax[lane+width]);
    }
    workgroupBarrier();
  }
  if(lane==0u){
    let o=wid.x*8u;
    partial[o]=reduceMin[0].x;
    partial[o+1u]=reduceMin[0].y;
    partial[o+2u]=reduceMin[0].z;
    partial[o+3u]=0.;
    partial[o+4u]=reduceMax[0].x;
    partial[o+5u]=reduceMax[0].y;
    partial[o+6u]=reduceMax[0].z;
    partial[o+7u]=0.;
  }
}
@compute @workgroup_size(1)
fn measure(){
  var mn=vec3f(1e20);
  var mx=vec3f(-1e20);
  let n=arrayLength(&partial)/8u;
  for(var i=0u;i<n;i++){
    let o=i*8u;
    mn=min(mn,vec3f(partial[o],partial[o+1u],partial[o+2u]));
    mx=max(mx,vec3f(partial[o+4u],partial[o+5u],partial[o+6u]));
  }
  if(mn.x>mx.x){mn=vec3f(-1.); mx=vec3f(1.);}
  let size=max(max(mx.x-mn.x,mx.y-mn.y),mx.z-mn.z)*1.12+1.;
  bounds[0]=mn.x-size*.05;
  bounds[1]=mn.y-size*.05;
  bounds[2]=mn.z-size*.05;
  bounds[3]=size;
}
@compute @workgroup_size(128)
fn clear(@builtin(global_invocation_id) gid:vec3u){
  let i=gid.x;
  if(i<LEAVES){clearLeaf(i);}
  if(i<NODES){nodes[i]=Node(0.,0.,0.,0.,0.,-1,0u,0u);}
  if(i<SCRATCH){atomicStore(&scratch[i],0u);}
}
@compute @workgroup_size(128)
fn clearUsed(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[0]);
  if(gid.x>=n){return;}
  clearLeaf(atomicLoad(&scratch[1u+gid.x]));
}
@compute @workgroup_size(128)
fn clearLive(@builtin(global_invocation_id) gid:vec3u){
  let base=liveBase();
  let n=atomicLoad(&scratch[base]);
  if(gid.x>=n){return;}
  let index=atomicLoad(&scratch[base+1u+gid.x]);
  nodes[index]=Node(0.,0.,0.,0.,0.,-1,0u,0u);
  atomicStore(&scratch[MARK_BASE+index],0u);
}
@compute @workgroup_size(1)
fn resetOcc(){
  atomicStore(&scratch[0],0u);
  atomicStore(&scratch[LIST_A],0u);
  atomicStore(&scratch[LIST_B],0u);
  let next=1u-atomicLoad(&scratch[PHASE]);
  atomicStore(&scratch[PHASE],next);
  atomicStore(&scratch[select(LIVE_A,LIVE_B,next==1u)],0u);
}
@compute @workgroup_size(128)
fn insert(@builtin(global_invocation_id) gid:vec3u){
  let i=gid.x;
  if(i>=arrayLength(&src)){return;}
  let b=src[i];
  if(b.p.w<=0. || b.color.w==2.){links[i]=-1; return;}
  let leaf=leafOf(b.p.xyz);
  let slot=leaf-LEAF0;
  let origin=vec3f(bounds[0],bounds[1],bounds[2]);
  let size=max(bounds[3],1e-3);
  let q=clamp((b.p.xyz-origin)/size,vec3f(0.),vec3f(1.));
  let m=u32(clamp(b.p.w*SCALE,0.,4e9));
  atomicAdd(&atoms[slot].mass,m);
  atomicAdd(&atoms[slot].mx,u32(clamp(f32(m)*q.x,0.,4e9)));
  atomicAdd(&atoms[slot].my,u32(clamp(f32(m)*q.y,0.,4e9)));
  atomicAdd(&atoms[slot].mz,u32(clamp(f32(m)*q.z,0.,4e9)));
  atomicAdd(&atoms[slot].count,1u);
  let prev=atomicExchange(&heads[slot],i32(i));
  links[i]=prev;
  if(prev<0){
    let k=atomicAdd(&scratch[0],1u);
    atomicStore(&scratch[1u+k],slot);
  }
}
@compute @workgroup_size(128)
fn leaves(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[0]);
  if(gid.x>=n){return;}
  let slot=atomicLoad(&scratch[1u+gid.x]);
  let mass=f32(atomicLoad(&atoms[slot].mass))/SCALE;
  let index=LEAF0+slot;
  var node=Node(0.,0.,0.,0.,bounds[3]/128.,atomicLoad(&heads[slot]),0u,0u);
  if(mass>0.){
    let origin=vec3f(bounds[0],bounds[1],bounds[2]);
    let size=max(bounds[3],1e-3);
    node.mass=mass;
    node.cx=origin.x+size*f32(atomicLoad(&atoms[slot].mx))/max(f32(atomicLoad(&atoms[slot].mass)),1.);
    node.cy=origin.y+size*f32(atomicLoad(&atoms[slot].my))/max(f32(atomicLoad(&atoms[slot].mass)),1.);
    node.cz=origin.z+size*f32(atomicLoad(&atoms[slot].mz))/max(f32(atomicLoad(&atoms[slot].mass)),1.);
  }
  nodes[index]=node;
}
@compute @workgroup_size(256)
fn prefixCount(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[0]);
  if(gid.x>=n){return;}
  let slot=atomicLoad(&scratch[1u+gid.x]);
  scan[gid.x]=atomicLoad(&atoms[slot].count);
}
var<workgroup> scanLocal:array<u32,256>;
@compute @workgroup_size(256)
fn prefixBlocks(@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) wid:vec3u){
  let n=atomicLoad(&scratch[0]);
  let i=wid.x*256u+lane;
  scanLocal[lane]=select(0u,scan[i],i<n);
  workgroupBarrier();
  for(var offset=1u;offset<256u;offset*=2u){
    var add=0u;
    if(lane>=offset){add=scanLocal[lane-offset];}
    workgroupBarrier();
    scanLocal[lane]+=add;
    workgroupBarrier();
  }
  if(i<n){scanTmp[i]=scanLocal[lane]-scan[i];}
  if(lane==255u){blocks[wid.x]=scanLocal[lane];}
}
@compute @workgroup_size(1)
fn prefixBlockScan(){
  let n=atomicLoad(&scratch[0]);
  let groups=(n+255u)/256u;
  var sum=0u;
  for(var i=0u;i<groups;i++){
    let total=blocks[i];
    blocks[i]=sum;
    sum+=total;
  }
}
@compute @workgroup_size(256)
fn prefixApply(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[0]);
  if(gid.x>=n){return;}
  let slot=atomicLoad(&scratch[1u+gid.x]);
  let start=scanTmp[gid.x]+blocks[gid.x/256u];
  starts[slot]=start;
  atomicStore(&cursor[slot],start);
}
@compute @workgroup_size(128)
fn scatter(@builtin(global_invocation_id) gid:vec3u){
  let i=gid.x;
  if(i>=arrayLength(&src)){return;}
  let b=src[i];
  if(b.p.w<=0. || b.color.w==2.){return;}
  let slot=leafOf(b.p.xyz)-LEAF0;
  let k=atomicAdd(&cursor[slot],1u);
  sorted[k]=b;
  sortedId[k]=i;
}
@compute @workgroup_size(128)
fn ranges(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[0]);
  if(gid.x>=n){return;}
  let slot=atomicLoad(&scratch[1u+gid.x]);
  var node=nodes[LEAF0+slot];
  node.head=i32(starts[slot]);
  node.count=atomicLoad(&atoms[slot].count);
  nodes[LEAF0+slot]=node;
}
@compute @workgroup_size(128)
fn collectLeaves(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[0]);
  if(gid.x>=n){return;}
  collectParent(LEAF0+atomicLoad(&scratch[1u+gid.x]),LIST_A);
}
@compute @workgroup_size(128)
fn collectA(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[LIST_A]);
  if(gid.x>=n){return;}
  collectParent(atomicLoad(&scratch[LIST_A+1u+gid.x]),LIST_B);
}
@compute @workgroup_size(128)
fn collectB(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[LIST_B]);
  if(gid.x>=n){return;}
  collectParent(atomicLoad(&scratch[LIST_B+1u+gid.x]),LIST_A);
}
@compute @workgroup_size(128)
fn reduceA(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[LIST_A]);
  if(gid.x>=n){return;}
  reduceNode(atomicLoad(&scratch[LIST_A+1u+gid.x]));
}
@compute @workgroup_size(128)
fn reduceB(@builtin(global_invocation_id) gid:vec3u){
  let n=atomicLoad(&scratch[LIST_B]);
  if(gid.x>=n){return;}
  reduceNode(atomicLoad(&scratch[LIST_B+1u+gid.x]));
}
