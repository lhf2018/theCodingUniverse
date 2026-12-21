uniform sampler2D sky;
uniform vec2 viewport;
uniform vec3 a,b;
uniform float time;
uniform int mode;

float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 f=fract(p),i=floor(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
mat2 spin(float t){return mat2(cos(t),sin(t),-sin(t),cos(t));}
vec3 sampleSky(vec2 px){
  vec2 uv=px/viewport;
  if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec3(0.);
  return texture2D(sky,uv).rgb;
}
float stars(vec2 p){
  vec2 id=floor(p);
  float t=hash(id),d=length(fract(p)-.5);
  return smoothstep(.93,1.,t)*exp(-d*d*85.);
}
void portal(inout vec3 col,inout float alpha,vec3 nearEnd,vec3 farEnd,vec3 hue){
  if(nearEnd.z<.1)return;
  vec2 q=(gl_FragCoord.xy-nearEnd.xy)/nearEnd.z;
  float r=length(q);
  if(r>2.25)return;
  float edge=abs(r-1.), f=max(.008,1.2/nearEnd.z);
  vec2 dir=q/max(.001,r);
  vec2 flow=spin(time*.41+r*4.)*dir;
  float w=noise(7.*flow+time*.25)+.52*noise(23.*flow);
  if(r<1.){
    // The aperture looks into the other mouth's projected neighbourhood.
    vec2 uv=spin(.36*r*r)*q*(1.4+4.*r*r);
    vec3 remote=sampleSky(farEnd.xy+uv*farEnd.z);
    col=.72*remote+hue*(.07+.18*w*r*r)+vec3(.6,.8,1.)*stars(uv*12.);
    alpha=1.;
  }
  float fil=sin(135.*r+5.*w+time*2.)*.5+.5;
  col+=hue*((.1+.35*fil)*w*exp(-edge*6.)+.47*exp(-edge*19.));
  col+=(hue+.62)*exp(-edge/f)*(.85+w);
}
void fountain(inout vec3 col,inout float alpha,vec3 body,bool dark){
  if(body.z<.1)return;
  vec2 q=(gl_FragCoord.xy-body.xy)/body.z;
  float r=length(q);
  if(r>4.) return;
  vec2 dir=q/max(r,.001);
  vec2 p=spin(time*.32+(dark?1.:-1.)*r*1.1)*dir;
  float w=noise(p*11.)+.45*noise(p*32.+time*.28);
  if(!dark){
    float stream=noise(dir*23.+r-time*2.);
    col+=vec3(.2,.48,1.)*(.42+stream*.95)*exp(-r*1.1);
    col+=vec3(.55,.85,1.)*(.8+w)*exp(-abs(r-.86)*4.);
    col+=vec3(1.55,1.65,1.8)*exp(-r*r*1.7);
    col+=vec3(.34,.63,1.)*exp(-abs(q.y)*26.-abs(q.x)*.85);
  }else{
    vec2 disk=spin(-.2)*q;
    float d=length(disk*vec2(1.,3.4));
    float ring=abs(r-1.);
    float hot=(.45+w)*(.7+.26*sin(45.*d-4.*w))*exp(-abs(d-1.7)*1.08);
    if(r<1.){col=vec3(.002,.003,.012);alpha=1.;}
    col+=vec3(1.,.28,.06)*(.55*exp(-ring*6.)+hot);
    col+=vec3(1.,.81,.53)*1.6*exp(-ring*60.);
  }
}
void main(){
  vec2 px=gl_FragCoord.xy;
  float alpha=0.;
  if(mode==2 && a.z>.01){
    // Point-mass thin lens: beta = theta - theta_E² / theta.
    vec2 d=px-a.xy;
    px-=d*a.z*a.z/max(dot(d,d),.001);
  }
  vec3 col=sampleSky(px);
  if(mode==0){
    portal(col,alpha,a,b,vec3(.09,.75,1.));
    portal(col,alpha,b,a,vec3(1.,.38,.09));
  }else if(mode==1){
    fountain(col,alpha,a,false);
    fountain(col,alpha,b,true);
  }else if(a.z>.01){
    float r=length(gl_FragCoord.xy-a.xy)/a.z;
    if(r<.21){col=vec3(.002,.003,.008);alpha=1.;}
    col+=vec3(1.,.62,.28)*(.68*exp(-abs(r-.21)*260.)+.1*exp(-abs(r-.21)*26.));
  }
  gl_FragColor=vec4(col,max(alpha,max(col.r,max(col.g,col.b))));
}
