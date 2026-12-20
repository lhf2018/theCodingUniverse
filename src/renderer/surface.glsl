varying vec3 localPoint;
varying vec3 worldPoint;
uniform vec3 lightDir,base,axis;
uniform float kind,lit;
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
void main(){
 vec3 n=normalize(localPoint), V=normalize(cameraPosition-worldPoint);
 float mu=clamp(dot(n,V),0.,1.);
 float rim=pow(1.-mu,3.);
 vec3 p=n*4.;
 float h=fbm(p+kind*8.);
 float fine=fbm(p*5.);
 if(kind==0.){
 float flame=fbm(p*2.+3.*h)+.45*(fine-.5)+.21*(noise3(p*48.)-.5);
 vec3 fire=mix(vec3(.94,.26,.02),vec3(1.12,.98,.65),smoothstep(.13,.72,flame));
 fire=mix(fire,vec3(1.,.48,.09),rim*.75);
 gl_FragColor=vec4(fire*base/vec3(1.,.675,.267),1.);return;
 }
 float incidence=dot(n,lightDir);
 float day=smoothstep(-.12,.28,incidence);
 float direct=pow(max(0.,incidence),.65);
 vec3 albedo=base,air=base;
 float glint=0.;
 if(kind==2.){
 float cloud=fbm(p*1.55+vec3(2.4*fine,n.y*1.1,1.6*h));
 albedo=mix(vec3(.72,.52,.22),vec3(.96,.86,.58),smoothstep(.28,.74,cloud));
 air=vec3(.92,.78,.42);
 }else if(kind==3.){
 // continents, shallow ocean shelves, ice caps and a second cloud layer
 float land=smoothstep(.54,.56,h);
 vec3 sea=mix(vec3(.015,.085,.24),vec3(.03,.55,.7),smoothstep(.39,.58,h));
 vec3 ground=mix(vec3(.08,.24,.14),vec3(.78,.61,.36),smoothstep(.38,.69,fine+abs(n.y)*.07));
 albedo=mix(sea,ground,land);
 albedo=mix(albedo,vec3(.84,.93,1.),smoothstep(.85,.97,abs(n.y)+.17*(fine-.4)));
 float cloud=fbm(p*1.7+vec3(3.*fine,n.y*1.4,2.*h));
 albedo=mix(albedo,vec3(.98),smoothstep(.46,.68,cloud)*.94);
 glint=pow(max(0.,dot(reflect(-lightDir,n),V)),55.)*(1.-land);
 air=vec3(.19,.57,1.);
 }else if(kind==4.){
 albedo=mix(vec3(.42,.16,.08),vec3(.78,.38,.16),smoothstep(.32,.72,h));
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
 float spot=length(vec2((n.x-.23)*.54,lat+.25+shift));
 if(n.z>0.)albedo=mix(albedo,vec3(.75,.26,.1),1.-smoothstep(.07,.14,spot));
 }
 if(kind==6.){
 // Shadow where a ray towards the star intersects the ring annulus.
 float t=-lat/(dot(lightDir,axis)+.0001);
 float rad=length(n+t*lightDir);
 if(t>0.&&rad>1.26&&rad<2.32)direct*=.37;
 }
 }else{
 albedo=base*(.46+.95*h+.5*(fine-.45));
 albedo+=smoothstep(.58,.72,fine)*.2;
 }
 float atmosphere=kind>=2.&&kind<=8.? (kind==4.? .4 : 1.) : .15;
 vec3 c=albedo*(.093+lit*(.12*day+direct))+.6*glint*lit;
 c+=air*atmosphere*lit*(.055+.81*day)*pow(1.-mu,2.4);
 c+=vec3(.025,.044,.079)*rim;
 gl_FragColor=vec4(c,1.);
}
