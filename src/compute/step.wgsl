struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
struct Cell {x:i32,y:i32,z:i32,head:i32}
@group(0) @binding(0) var<storage,read> src:array<Body>;
@group(0) @binding(1) var<storage,read_write> dst:array<Body>;
@group(0) @binding(2) var<storage,read> u:array<f32>;
@group(0) @binding(3) var<storage,read> links:array<i32>;
@group(0) @binding(4) var<storage,read> grid:array<Cell>;
@group(0) @binding(5) var<storage,read> holes:array<u32>;
@group(0) @binding(6) var<storage,read_write> tally:array<atomic<u32>>;
@group(0) @binding(7) var<storage,read> info:array<f32>;

fn frozen(p:vec3f)->bool{
 for(var f=0u;f<u32(u[13]);f++){
  let k=32u+12u*f;
  if(u[k+8u]==3. && distance(p,vec3f(u[k],u[k+1u],u[k+2u]))<u[k+3u]){return true;}
 }
 return false;
}
fn starBase()->u32{return 32u+12u*u32(u[13]);}
fn matrixBase()->u32{return starBase()+u32(u[14]);}
fn formulaBase()->u32{return matrixBase()+36u;}
fn hashCell(x:i32,y:i32,z:i32)->u32{
  let h=(u32(x)*73856093u) ^ (u32(y)*19349663u) ^ (u32(z)*83492791u);
  return h & u32(info[2]);
}
fn findSlot(x:i32,y:i32,z:i32)->i32{
  let mask=u32(info[2]);
  var i=hashCell(x,y,z);
  for(var n=0u;n<=mask;n++){
    if(grid[i].head<0){return -1;}
    if(grid[i].x==x && grid[i].y==y && grid[i].z==z){return i32(i);}
    i=(i+1u)&mask;
  }
  return -1;
}
fn finite(x:f32)->bool{return x==x && abs(x)<1e30;}
fn evalFormula(d:f32,delta:vec3f,b:Body,other:Body)->f32{
  var stack:array<f32,80>;
  var sp=0;
  var vars:array<f32,16>;
  vars[0]=d; vars[1]=delta.x; vars[2]=delta.y; vars[3]=delta.z;
  vars[4]=b.p.w; vars[5]=other.p.w; vars[6]=b.info.x; vars[7]=other.info.x;
  vars[8]=info[1]/120.; vars[9]=length(b.v.xyz); vars[10]=b.a.w; vars[11]=other.a.w;
  vars[12]=u[0]; vars[13]=u[1]; vars[14]=u[26]; vars[15]=u[27];
  let base=formulaBase();
  let n=u32(u[24]);
  for(var pc=0u;pc<n;pc+=2u){
    let op=u32(u[base+pc]);
    let arg=u[base+pc+1u];
    if(op==0u){stack[sp]=vars[u32(arg)]; sp++;}
    else if(op==1u){stack[sp]=arg; sp++;}
    else if(op==7u){stack[sp-1]=-stack[sp-1];}
    else if(op>=8u && op<=14u){
      let a=stack[sp-1];
      if(op==8u){stack[sp-1]=sin(a);}
      else if(op==9u){stack[sp-1]=cos(a);}
      else if(op==10u){stack[sp-1]=tan(a);}
      else if(op==11u){stack[sp-1]=abs(a);}
      else if(op==12u){stack[sp-1]=sqrt(a);}
      else if(op==13u){stack[sp-1]=exp(a);}
      else {stack[sp-1]=log(a);}
    }else if(op==18u){
      let hi=stack[sp-1];
      let lo=stack[sp-2];
      let x=stack[sp-3];
      sp-=2;
      stack[sp-1]=clamp(x,lo,hi);
    }else{
      let rhs=stack[sp-1];
      let lhs=stack[sp-2];
      sp--;
      if(op==2u){stack[sp-1]=lhs+rhs;}
      else if(op==3u){stack[sp-1]=lhs-rhs;}
      else if(op==4u){stack[sp-1]=lhs*rhs;}
      else if(op==5u){stack[sp-1]=lhs/rhs;}
      else if(op==6u || op==15u){stack[sp-1]=pow(lhs,rhs);}
      else if(op==16u){stack[sp-1]=min(lhs,rhs);}
      else {stack[sp-1]=max(lhs,rhs);}
    }
  }
  return stack[0];
}
fn pull(i:u32,j:u32,weight:f32,mid:vec3f,b:Body,acc:ptr<function,vec3f>){
  if(j==i){return;}
  let other=src[j];
  if(other.p.w<=0.){return;}
  let d=other.p.xyz-mid;
  let d2=dot(d,d);
  if(u[4]>0. && d2>u[4]*u[4]){return;}
  var f:f32;
  if(u[24]>0.){
    let dist=sqrt(d2);
    f=evalFormula(dist,d,b,other)/(b.p.w*max(1e-8,dist));
    if(!finite(f)){atomicStore(&tally[2],1u);}
  }else{
    let s=d2+max(1e-10,u[1]*u[1]);
    f=inverseSqrt(s)/s;
    if(u[2]!=2.){f=pow(s,-.5*(1.+u[2]));}
    f*=other.p.w*u[0];
  }
  f*=weight;
  *acc+=d*f;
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
 let mid=b.p.xyz;
 let samples=u32(u[12]);
 let allPairs=n<=samples*8u;
 if(u[0]!=0. || u[24]>0.){
   if(allPairs){
     for(var j=0u;j<n;j++){pull(i,j,1.,mid,b,&acc);}
   }else{
     let k=u32(u[10]);
     for(var j=0u;j<k;j++){pull(i,j,1.,mid,b,&acc);}
     let ns=u32(u[14]);
     let sb=starBase();
     for(var s=0u;s<ns;s++){
       let j=u32(u[sb+s]);
       if(j>=k){pull(i,j,1.,mid,b,&acc);}
     }
     let count=min(samples,n-k);
     if(count>0u){
       let weight=f32(n-k)/f32(count);
       for(var s=0u;s<count;s++){
         let index=min(n-1u,k+u32((f32(s)+.5)*weight));
         if(src[index].color.w==0.){pull(i,index,weight,mid,b,&acc);}
       }
     }
   }
 }
 if(u[24]<=0. && u[0]>0. && b.color.w==0.){
   let nh=atomicLoad(&tally[3]);
   for(var hix=0u;hix<nh;hix++){
     let hole=src[holes[hix]];
     if(hole.p.w<=0.){continue;}
     let delta=hole.p.xyz-mid;
     let q=max(0.,1.-length(delta)/max(16.,hole.v.w*12.));
     if(u[4]<=0. || length(delta)<=u[4]){
       acc+=(hole.v.xyz-b.v.xyz)*u[15]*q*q;
     }
   }
 }
 if(u[21]!=0. || u[22]!=0.){
   let cell=info[0];
   let cx=i32(floor(mid.x/cell));
   let cy=i32(floor(mid.y/cell));
   let cz=i32(floor(mid.z/cell));
   for(var oz=-1;oz<=1;oz++){
     for(var oy=-1;oy<=1;oy++){
       for(var ox=-1;ox<=1;ox++){
         let slot=findSlot(cx+ox,cy+oy,cz+oz);
         if(slot<0){continue;}
         var j=grid[u32(slot)].head;
         loop{
           if(j<0){break;}
           let jj=u32(j);
           if(jj!=i && src[jj].p.w>0.){
             var dx=src[jj].p.x-mid.x;
             var dy=src[jj].p.y-mid.y;
             var dz=src[jj].p.z-mid.z;
             var sq=dx*dx+dy*dy+dz*dz;
             if(sq<u[23]*u[23]){
               if(sq==0.){
                 dx=select(-0.001,0.001,jj>i);
                 sq=1e-6;
               }
               let dist=sqrt(sq);
               let q=dist/u[23];
               var f:f32;
               if(q<0.22){f=-(u[22]+2.*u[21])*(1.-q/0.22);}
               else{
                 let t1=u32(b.a.w); let t2=u32(src[jj].a.w);
                 f=u[21]*u[matrixBase()+t1*6u+t2]*(1.-abs(2.*q-1.22)/0.78);
               }
               acc+=vec3f(dx,dy,dz)*(f/dist);
             }
           }
           j=links[jj];
         }
       }
     }
   }
 }
 for(var field=0u;field<u32(u[13]);field++){
  let o=32u+12u*field;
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
 var v=(b.v.xyz+acc*dt)*exp(-u[3]*dt);
 if(u[9]>0. && length(v)>u[9]){v=normalize(v)*u[9];}
 var x=mid*(1.+u[11]*dt)+v*(dt-h);
 let l=u[17];
 let bound=u[16];
 if(bound==2. || bound==3. || bound==4.){
   for(var axis=0u;axis<3u;axis++){
     var pos=x[axis];
     var vel=v[axis];
     if(abs(pos)>l){
       if(bound==2.){pos=sign(pos)*l; vel*=-u[18];}
       if(bound==3.){pos-=2.*l*floor((pos+l)/(2.*l));}
       if(bound==4.){b.p.w=0.;}
     }
     x[axis]=pos; v[axis]=vel;
   }
 }
 if(bound==1.){
   let dist=length(x);
   if(dist>l){
     let outward=dot(x,v)/dist;
     v-=((1.+u[18])*max(outward,0.)*x)/dist;
     x*=l/dist;
   }
 }
 if(all(abs(x)<vec3f(1e14)) && all(abs(acc)<vec3f(1e20))){
  b.p=vec4f(x,b.p.w);b.v=vec4f(v,b.v.w);b.a=vec4f(acc,b.a.w);b.info.z+=dt;
 }
 dst[i]=b;
}
