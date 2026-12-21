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
struct Node {mass:f32,cx:f32,cy:f32,cz:f32,size:f32,head:i32,count:u32,pad:u32}
@group(0) @binding(8) var<storage,read> nodes:array<Node>;
@group(0) @binding(9) var<storage,read> bounds:array<f32>;
@group(0) @binding(10) var<storage,read> sorted:array<Body>;
@group(0) @binding(11) var<storage,read> sortedId:array<u32>;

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
fn softened(delta:vec3f,mass:f32)->vec3f{
  let d2=dot(delta,delta)+max(1e-10,u[1]*u[1]);
  return delta*(mass*u[0]*inverseSqrt(d2)/d2);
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
fn childBase(index:u32)->u32{
  let depth=levelOf(index);
  var start=0u;
  var width=1u;
  for(var d=0u;d<depth;d++){start+=width; width*=8u;}
  return start+width+(index-start)*8u;
}
fn leafOf(p:vec3f)->u32{
  var origin=vec3f(bounds[0],bounds[1],bounds[2]);
  var size=max(bounds[3],1e-3);
  let q=clamp(p,origin,origin+vec3f(size*(1.-1e-6)));
  var index=0u;
  for(var d=0u;d<7u;d++){
    size*=.5;
    var oct=0u;
    if(q.x>=origin.x+size){oct+=1u; origin.x+=size;}
    if(q.y>=origin.y+size){oct+=2u; origin.y+=size;}
    if(q.z>=origin.z+size){oct+=4u; origin.z+=size;}
    index=childBase(index)+oct;
  }
  return index;
}
fn treeForce(i:u32,mid:vec3f,theta:f32)->vec3f{
  var acc=vec3f(0.);
  var stack:array<u32,128>;
  var sp=1u;
  stack[0]=0u;
  let own=leafOf(mid);
  loop{
    if(sp==0u){break;}
    sp--;
    let id=stack[sp];
    let node=nodes[id];
    if(node.mass<=0.){continue;}
    let delta=vec3f(node.cx,node.cy,node.cz)-mid;
    let sq=dot(delta,delta);
    let leaf=id>=299593u;
    let open=node.size*node.size>theta*theta*max(sq,1e-8);
    if(leaf && (open || id==own)){
      let start=u32(max(node.head,0));
      for(var k=0u;k<node.count;k++){
        let jj=sortedId[start+k];
        if(jj!=i){
          let other=sorted[start+k];
          let d=other.p.xyz-mid;
          if(other.p.w>0. && !(u[4]>0. && dot(d,d)>u[4]*u[4])){acc+=softened(d,other.p.w);}
        }
      }
      continue;
    }
    if(!open){
      if(!(u[4]>0. && sq>u[4]*u[4])){acc+=softened(delta,node.mass);}
      continue;
    }
    if(leaf){continue;}
    let base=childBase(id);
    for(var o=0u;o<8u;o++){
      let child=base+o;
      if(nodes[child].mass>0. && sp<128u){stack[sp]=child; sp++;}
    }
  }
  return acc;
}
fn evolve(b:ptr<function,Body>){
  let kind=(*b).color.w;
  let mass=(*b).p.w;
  let age=(*b).info.z;
  if(mass<=0. || (kind!=1. && kind!=27.)){return;}
  let heavy=mass>=50.;
  let mid=mass>=8.;
  let giantAt=select(select(24.,16.,mid),10.,heavy);
  let endAt=select(select(40.,30.,mid),20.,heavy);
  if(kind==1. && age>=giantAt && (mid || mass>=2.)){
    (*b).color=vec4f(1.,.416,.196,27.);
    (*b).info.y=1.7;
    (*b).v.w=max((*b).v.w*3.4,select(2.6,4.2,heavy));
  }
  if((*b).color.w==27. && age>=endAt){
    if(mid){return;}
    if(heavy){
      let spin=length((*b).v.xyz);
      let pulse=spin>.35 || (u32((*b).info.w)&1u)==0u;
      (*b).color=vec4f(.843,.953,1.,select(29.,30.,pulse));
      (*b).info.y=3.4;
      (*b).v.w=.22;
    }else if(mid){
      (*b).color=vec4f(.773,.906,1.,29.);
      (*b).info.y=3.1;
      (*b).v.w=.2;
    }else{
      (*b).color=vec4f(.957,.969,1.,28.);
      (*b).info.y=2.4;
      (*b).v.w=.28;
    }
  }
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
 let treeMode=u[28]>.5 && !allPairs && u[24]<=0. && u[2]==2. && u[0]!=0.;
 if(u[0]!=0. || u[24]>0.){
   if(allPairs){
     for(var j=0u;j<n;j++){pull(i,j,1.,mid,b,&acc);}
   }else if(treeMode){
     let theta=select(select(.68,.48,samples>=256u),.34,samples>=512u);
     acc+=treeForce(i,mid,theta);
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
 if(u[24]<=0. && u[0]>0.){
   let nh=atomicLoad(&tally[3]);
   for(var hix=0u;hix<nh;hix++){
     let hi=holes[hix];
     if(hi==i){continue;}
     let hole=src[hi];
     if(hole.p.w<=0.){continue;}
     let delta=hole.p.xyz-mid;
     let dist=length(delta);
     if(u[4]>0. && dist>u[4]){continue;}
     if(treeMode || b.color.w==2.){
       if(treeMode){acc+=softened(delta,hole.p.w);}
       if(b.color.w==2. && dist<28.){
         let k=.95*(b.p.w+hole.p.w)/(dist*dist+36.);
         if(dist>1e-6){acc+=delta/dist*k;}
         acc+=(hole.v.xyz-b.v.xyz)*.16;
       }
     }
     if(b.color.w==2.){continue;}
     let rs=0.18*hole.v.w;
     let inner=max(dist,rs+0.04);
     let extra=hole.p.w*u[0]*(1./((inner-rs)*(inner-rs))-1./max(dist*dist,1e-8));
     if(extra>0. && dist>1e-6){acc+=delta/dist*extra;}
     if(b.color.w==0.){
       let q=max(0.,1.-dist/max(16.,hole.v.w*12.));
       acc+=(hole.v.xyz-b.v.xyz)*u[15]*q*q;
     }
     if((b.color.w==1. || b.color.w==27. || (b.color.w>=3. && b.color.w<=26.)) && dist>1e-4){
       let planet=b.color.w>=3. && b.color.w<=26.;
       let scale=select(hole.v.w,b.v.w,planet && b.v.w>0.);
       let rt=scale*2.8*pow(max(hole.p.w,1.)/max(b.p.w,select(.4,.01,planet)),1./3.);
       if(dist<rt*1.85){
         let tq=min(2.4,pow(rt/dist,3.));
         acc+=delta/dist*(hole.p.w*u[0]*.045*tq/dist);
       }
       if((b.color.w==1. || b.color.w==27.) && dist<hole.v.w*14.){b.v.w=min(b.v.w*1.0008,select(3.2,6.,b.color.w==27.));}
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
 if(u[29]!=0. && b.info.x!=0.){
   let stride=select(1u,max(1u,(n+511u)/512u),n>2048u);
   for(var j=0u;j<n;j+=stride){
     if(j==i || src[j].p.w<=0. || src[j].info.x==0.){continue;}
     let delta=src[j].p.xyz-mid;
     let sq=dot(delta,delta);
     if(u[4]>0. && sq>u[4]*u[4]){continue;}
     let d2=sq+max(1e-10,u[1]*u[1]);
     acc+=delta*(-u[29]*b.info.x*src[j].info.x*f32(stride))/(d2*sqrt(d2));
   }
 }
 if(u[31]>0.){
   let ns=u32(u[14]);
   let sb=starBase();
   for(var s=0u;s<ns;s++){
     let j=u32(u[sb+s]);
     let pulsar=src[j];
     if(pulsar.color.w!=30. || j==i || pulsar.p.w<=0.){continue;}
     let delta=mid-pulsar.p.xyz;
     let dist=length(delta);
     if(dist<0.04 || dist>9.){continue;}
     var axis=pulsar.v.xyz;
     let spin=length(axis);
     axis=select(vec3f(0.,1.,0.),axis/spin,spin>=0.05);
     let along=dot(delta,axis);
     if(length(delta-axis*along)>0.28+0.16*abs(along)){continue;}
     acc+=axis*u[31]*7.*(1.-abs(along)/9.)*select(-1.,1.,along>=0.);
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
 // Cored logarithmic halo potential, core radius 6. Slot 30 holds v_flat².
 if(u[30]!=0.){acc-=mid*(u[0]*u[30]/(dot(mid,mid)+36.));}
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
  evolve(&b);
 }
 dst[i]=b;
}
