varying vec3 localPoint;
varying vec3 worldPoint;
varying vec3 worldNormal;
uniform vec3 lightDir,base,axis,diskDir;
uniform float kind,lit,time,spin,strain;
float hash(vec3 p){
 p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float noise3(vec3 p){
 vec3 cell=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 vec3 d=vec3(1,0,0);
 return mix(mix(mix(hash(cell),hash(cell+d.xyy),f.x),mix(hash(cell+d.yxy),hash(cell+d.xxy),f.x),f.y),
 mix(mix(hash(cell+d.yyx),hash(cell+d.xyx),f.x),mix(hash(cell+d.yxx),hash(cell+1.),f.x),f.y),f.z);
}
float fbm(vec3 x){
 float v=0.,a=.54;
 for(int i=0;i<6;i++){
 v+=a*noise3(x);
 x=mat3(.8,-.6,0.,.48,.64,.6,-.36,-.48,.8)*x*2.09+11.41;
 a*=.48;
 }
 return v;
}
float crater(vec3 p){
 float c=0.;
 for(int i=0;i<4;i++){
  vec3 q=p*(2.4+float(i)*1.7)+float(i)*3.1;
  float n=noise3(q);
  c+=smoothstep(.62,.78,n)*(1.-smoothstep(.78,.9,n))*(.55-.1*float(i));
 }
 return c;
}
vec3 rotateY(vec3 p,float a){
 float c=cos(a),s=sin(a);
 return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
}
void main(){
 vec3 n=normalize(localPoint), V=normalize(cameraPosition-worldPoint);
 vec3 N=normalize(worldNormal);
 float mu=clamp(dot(N,V),0.,1.);
 float rim=pow(1.-mu,3.);
 vec3 spun=rotateY(n,time*spin);
 vec3 p=spun*4.;
 float h=fbm(p+kind*8.);
 float fine=fbm(p*5.);
 float pits=crater(spun*7.+kind);
 if(kind==0.){
  float flame=fbm(p*2.+3.*h)+.45*(fine-.5)+.21*(noise3(p*48.)-.5);
  float gran=fbm(p*9.+time*.07);
  vec3 fire=mix(vec3(.94,.26,.02),vec3(1.12,.98,.65),smoothstep(.13,.72,flame));
  fire=mix(fire,vec3(1.2,.86,.42),smoothstep(.45,.8,gran)*.35);
  float limb=pow(mu,.45);
  fire*=.55+.45*limb;
  fire=mix(fire,vec3(1.,.48,.09),rim*.75);
  fire+=vec3(1.,.55,.18)*pow(rim,1.4)*.35;
  gl_FragColor=vec4(fire*base/vec3(1.,.675,.267),1.);return;
 }
 float incidence=dot(N,lightDir);
 float day=smoothstep(-.12,.28,incidence);
 float direct=pow(max(0.,incidence),.65);
 vec3 albedo=base,air=base;
 float glint=0.,night=0.;
 float rocky=0.;
 if(kind==2.){
  float cloud=fbm(p*1.55+vec3(2.4*fine,n.y*1.1,1.6*h)+time*.03);
  albedo=mix(vec3(.72,.52,.22),vec3(.96,.86,.58),smoothstep(.28,.74,cloud));
  air=vec3(.92,.78,.42);
 }else if(kind==3.){
  float land=smoothstep(.54,.56,h);
  vec3 sea=mix(vec3(.012,.07,.22),vec3(.03,.55,.7),smoothstep(.39,.58,h));
  vec3 ground=mix(vec3(.08,.24,.14),vec3(.78,.61,.36),smoothstep(.38,.69,fine+abs(n.y)*.07));
  albedo=mix(sea,ground,land);
  albedo=mix(albedo,vec3(.84,.93,1.),smoothstep(.85,.97,abs(n.y)+.17*(fine-.4)));
  float cloud=fbm(p*1.7+vec3(3.*fine,n.y*1.4,2.*h)+vec3(time*.04,0.,time*.02));
  float cover=smoothstep(.46,.68,cloud)*.94;
  albedo=mix(albedo,vec3(.98),cover);
  glint=pow(max(0.,dot(reflect(-lightDir,N),V)),55.)*(1.-land)*(1.-cover);
  night=(1.-day)*land*(1.-cover)*smoothstep(.68,.86,fine)*.55;
  air=vec3(.28,.64,1.);
 }else if(kind==4.){
  albedo=mix(vec3(.42,.16,.08),vec3(.78,.38,.16),smoothstep(.32,.72,h));
  albedo=mix(albedo,vec3(.55,.22,.1),pits*.45);
  albedo=mix(albedo,vec3(.86,.9,.94),smoothstep(.82,.96,abs(n.y)+.12*(fine-.45)));
  air=vec3(.72,.38,.22);
 }else if(kind==5.||kind==6.||kind==7.||kind==8.){
  float lat=dot(n,axis);
  float shift=(h-.5)*.06+(fine-.5)*.033;
  float f=lat+shift;
  float stripe=.5+.22*sin(f*21.)+.12*sin(f*63.)+.045*cos(f*215.)+.1*sin(11.*f+1.8)+.1*fine;
  if(kind==7.||kind==8.) stripe=.5+.1*sin(f*14.)+.05*sin(f*41.)+.06*fine;
  albedo=mix(base*vec3(.54,.45,.39),mix(base,vec3(1.),.45),smoothstep(.18,.86,stripe));
  if(kind==5.){
   float spot=length(vec2((spun.x-.23)*.54,lat+.25+shift));
   if(spun.z>0.)albedo=mix(albedo,vec3(.75,.26,.1),1.-smoothstep(.07,.14,spot));
   float oval=length(vec2((spun.x+.41)*.7,lat-.18));
   albedo=mix(albedo,vec3(.92,.86,.74), (1.-smoothstep(.04,.09,oval))*.35);
  }
  if(kind==6.){
   float t=-lat/(dot(lightDir,axis)+.0001);
   float rad=length(n+t*lightDir);
   if(t>0.&&rad>1.26&&rad<2.32)direct*=.37;
  }
  if(kind==8.){
   float storm=length(vec2((spun.x+.18)*.8,lat+.12));
   albedo=mix(albedo,vec3(.08,.16,.38),1.-smoothstep(.08,.16,storm));
  }
 }else if(kind==20.){
  float haze=fbm(p*1.4+time*.02);
  albedo=mix(vec3(.55,.32,.12),vec3(.86,.62,.28),smoothstep(.3,.75,haze));
  air=vec3(.78,.52,.22);
 }else if(kind==16.){
  albedo=mix(vec3(.72,.62,.18),vec3(.95,.86,.32),h);
  albedo=mix(albedo,vec3(.55,.18,.08),smoothstep(.62,.82,fine));
  albedo=mix(albedo,vec3(.2,.08,.04),pits*.4);
  night=smoothstep(.7,.9,fine)*.25;
 }else if(kind==17.||kind==21.||kind==22.||kind==23.){
  albedo=mix(vec3(.62,.7,.78),vec3(.9,.93,.96),h);
  albedo=mix(albedo,vec3(.45,.55,.62),smoothstep(.55,.8,fine)*.35);
  float crack=smoothstep(.48,.52,abs(fine-.5)+.15*h);
  if(kind==17.) albedo=mix(albedo,vec3(.55,.32,.22), (1.-crack)*.45);
  air=vec3(.7,.82,.95);
 }else if(kind==13.){
  albedo=mix(vec3(.55,.62,.7),vec3(.9,.95,1.),h);
  air=vec3(.6,.78,1.);
 }else{
  rocky=1.;
  albedo=base*(.42+.9*h+.45*(fine-.45));
  albedo*=1.-pits*.55;
  albedo+=smoothstep(.58,.72,fine)*.12;
  if(kind==1.||kind==9.||kind==10.||kind==14.||kind==15.||kind==18.||kind==19.)
   albedo=mix(albedo,albedo*vec3(.85,.82,.78),pits);
  if(kind==11.||kind==12.)
   albedo=mix(albedo,vec3(.78,.7,.62),smoothstep(.4,.75,h));
  if(kind==11.)
   albedo=mix(albedo,vec3(.72,.28,.22),smoothstep(.58,.8,fbm(p*1.3+2.))* .55);
 }
 float atmosphere=kind>=2.&&kind<=8.? (kind==4.? .4 : 1.) : (kind==13.||kind==20.? .7 : .15);
 vec3 bumped=normalize(N+rocky*.18*vec3(fine-.5,h-.5,pits-.3));
 float shade=mix(direct,pow(max(0.,dot(bumped,lightDir)),.65),rocky);
 vec3 c=albedo*(.093+lit*(.12*day+shade))+.6*glint*lit;
 c+=air*atmosphere*lit*(.055+.81*day)*pow(1.-mu,2.4);
 c+=vec3(1.,.78,.42)*night*lit;
 c+=vec3(.025,.044,.079)*rim;
 if(kind==3.) c+=air*pow(1.-mu,2.6)*lit*.62;
 if(strain>0.){
  float nearSide=max(0.,dot(N,diskDir));
  float stress=strain*strain;
  float tip=smoothstep(.42,1.,abs(n.x));
  float heating=stress*(.25+.65*tip+.35*nearSide);
  c*=1.-.35*stress;
  c+=vec3(1.,.40,.12)*(.36*strain*nearSide+.65*heating*(rim+.26));
  // Gas giants shed their atmospheres; only solid crusts develop faults.
  if(kind<5. || kind>8.){
   vec3 q=n*3.6+kind;
   float fault=abs(noise3(q+1.45*noise3(q*2.2)+.28*noise3(q*5.))-0.5);
   float open=smoothstep(.18,.85,stress*(.65+.52*tip)+.32*(h-.5));
   float width=.009+.055*open;
   float seam=1.-smoothstep(width*.35,width+.025,fault);
   c+=open*(vec3(.87,.14,.015)*exp(-fault*10.)+vec3(1.,.60,.19)*seam);
   float erosion=smoothstep(.62,1.,stress)*(.15+.85*tip);
   if(erosion>.0 && fault<.16*erosion && fine>.53-.17*erosion) discard;
  }
 }
 gl_FragColor=vec4(c,1.);
}
