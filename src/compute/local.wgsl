struct Body {p:vec4f,v:vec4f,a:vec4f,info:vec4f,color:vec4f}
struct Cell {x:i32,y:i32,z:i32,head:i32}
@group(0) @binding(0) var<storage,read_write> particles:array<Body>;
@group(0) @binding(1) var<storage,read> u:array<f32>;
@group(0) @binding(2) var<storage,read_write> tally:array<atomic<u32>>;
@group(0) @binding(3) var<storage,read_write> links:array<i32>;
@group(0) @binding(4) var<storage,read_write> grid:array<Cell>;
@group(0) @binding(5) var<storage,read_write> info:array<f32>;

fn frozen(p:vec3f)->bool{
 for(var f=0u;f<u32(u[13]);f++){
  let k=32u+12u*f;
  if(u[k+8u]==3. && distance(p,vec3f(u[k],u[k+1u],u[k+2u]))<u[k+3u]){return true;}
 }
 return false;
}
fn hashCell(x:i32,y:i32,z:i32)->u32{
  let h=(u32(x)*73856093u) ^ (u32(y)*19349663u) ^ (u32(z)*83492791u);
  return h & u32(info[2]);
}
fn findSlot(x:i32,y:i32,z:i32,insert:bool)->i32{
  let mask=u32(info[2]);
  var i=hashCell(x,y,z);
  for(var n=0u;n<=mask;n++){
    let head=grid[i].head;
    if(head<0){
      if(!insert){return -1;}
      grid[i]=Cell(x,y,z, -1);
      return i32(i);
    }
    if(grid[i].x==x && grid[i].y==y && grid[i].z==z){return i32(i);}
    i=(i+1u)&mask;
  }
  return -1;
}
fn merge(i:u32,j:u32){
  let mass=particles[i].p.w+particles[j].p.w;
  particles[i].v=vec4f((particles[i].v.xyz*particles[i].p.w+particles[j].v.xyz*particles[j].p.w)/mass,particles[i].v.w);
  particles[i].p.w=mass;
  particles[i].info.x+=particles[j].info.x;
  particles[j].p.w=0.;
}
fn collidePair(i:u32,j:u32,x:f32,y:f32,z:f32,d0:f32){
  var dx=x; var dy=y; var dz=z; var d=d0;
  if(d==0.){dx=0.0001;d=0.0001;}
  let vx=particles[j].v.x-particles[i].v.x;
  let vy=particles[j].v.y-particles[i].v.y;
  let vz=particles[j].v.z-particles[i].v.z;
  if(u[19]==2. && vx*vx+vy*vy+vz*vz<=u[20]*u[20]){
    particles[i].v.w=pow(particles[i].v.w*particles[i].v.w*particles[i].v.w+particles[j].v.w*particles[j].v.w*particles[j].v.w,1./3.);
    merge(i,j);
    atomicAdd(&tally[1],1u);
    return;
  }
  let speed=(dx*vx+dy*vy+dz*vz)/d;
  let overlap=(particles[i].v.w+particles[j].v.w-d)/2.;
  let f=(min(0.,speed)*(1.+u[18]))/(1./particles[i].p.w+1./particles[j].p.w);
  for(var k=0u;k<3u;k++){
    let t=select(select(dz,dy,k==1u),dx,k==0u)/d;
    if(k==0u){
      particles[i].p.x-=t*overlap; particles[j].p.x+=t*overlap;
      particles[i].v.x+=f*t/particles[i].p.w; particles[j].v.x-=f*t/particles[j].p.w;
    }else if(k==1u){
      particles[i].p.y-=t*overlap; particles[j].p.y+=t*overlap;
      particles[i].v.y+=f*t/particles[i].p.w; particles[j].v.y-=f*t/particles[j].p.w;
    }else{
      particles[i].p.z-=t*overlap; particles[j].p.z+=t*overlap;
      particles[i].v.z+=f*t/particles[i].p.w; particles[j].v.z-=f*t/particles[j].p.w;
    }
  }
  atomicAdd(&tally[1],1u);
}
@compute @workgroup_size(1)
fn hash(){
  let n=arrayLength(&particles);
  if(atomicLoad(&tally[2])>1000000u){return;}
  var cell=max(0.001,u[23]);
  if(u[19]>0.){
    for(var i=0u;i<n;i++){cell=max(cell,particles[i].v.w*2.);}
  }
  info[0]=cell;
  let mask=u32(info[2]);
  for(var i=0u;i<=mask;i++){grid[i]=Cell(0,0,0,-1);}
  for(var i=0u;i<n;i++){
    links[i]=-1;
    if(particles[i].p.w<=0.){continue;}
    let p=particles[i].p.xyz;
    let cx=i32(floor(p.x/cell));
    let cy=i32(floor(p.y/cell));
    let cz=i32(floor(p.z/cell));
    let slot=findSlot(cx,cy,cz,true);
    if(slot>=0){
      links[i]=grid[u32(slot)].head;
      grid[u32(slot)].head=i32(i);
    }
  }
}
@compute @workgroup_size(1)
fn collide(){
  if(u[19]<=0.){return;}
  let n=arrayLength(&particles);
  let cell=info[0];
  for(var i=0u;i<n;i++){
    if(particles[i].p.w<=0. || particles[i].color.w==2. || frozen(particles[i].p.xyz)){continue;}
    let p=particles[i].p.xyz;
    let cx=i32(floor(p.x/cell));
    let cy=i32(floor(p.y/cell));
    let cz=i32(floor(p.z/cell));
    for(var oz=-1;oz<=1;oz++){
      for(var oy=-1;oy<=1;oy++){
        for(var ox=-1;ox<=1;ox++){
          let slot=findSlot(cx+ox,cy+oy,cz+oz,false);
          if(slot<0){continue;}
          var j=grid[u32(slot)].head;
          loop{
            if(j<=i32(i)){break;}
            let jj=u32(j);
            if(particles[jj].p.w>0. && particles[jj].color.w!=2. && !frozen(particles[jj].p.xyz)){
              let dx=particles[jj].p.x-particles[i].p.x;
              let dy=particles[jj].p.y-particles[i].p.y;
              let dz=particles[jj].p.z-particles[i].p.z;
              let sq=dx*dx+dy*dy+dz*dz;
              let rad=particles[i].v.w+particles[jj].v.w;
              if(sq<rad*rad){collidePair(i,jj,dx,dy,dz,sqrt(sq));}
            }
            j=links[jj];
          }
        }
      }
    }
  }
}
