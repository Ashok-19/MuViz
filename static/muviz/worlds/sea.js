import { shaderWorld } from './base.js';
// Sea: open water under one great light. The swell is the bass, the glitter is the cymbals, the glow in the clouds is the voice.
export default {
  shots: 4, energy: [0, .7], likes: { pace: -0.3, voice: .8, calm: .5 },
  make: shaderWorld(`
vec3 sun(){return normalize(vec3(uShot==1?.05:.34*sin(uSeed*20.+float(uShot)*2.),uShot==1?.30:.17,1.));}
vec3 heaven(vec3 rd,float disk){float h=max(rd.y,0.);vec3 s=sun();float d=max(dot(rd,s),0.);
  vec3 c=mix(mix(tone,spice,.55),mix(body,tone,.25)*.55,1.-exp(-h*4.));c=mix(c,night*1.2,smoothstep(.15,.9,h));c*=.55+.5*uSlow;
  float R=.030+.018*uEnergy;float ang=length(rd-s);float disc=smoothstep(R*4.+.004,R*4.-.004,ang);
  c+=mix(spice,light,.45)*(.42*exp(-ang*4.5)+.5*exp(-ang*13.))*(.6+.8*uLow);
  vec2 q=rd.xz/(h+.14);float cl=fbm(q*.55+vec2(uTime*.012,uFlow*.05));float cl2=fbm(q*1.3-cl*1.5+4.);float m=smoothstep(.36,.72,cl*.65+cl2*.45)*smoothstep(0.,.10,h);
  vec3 cc=mix(body*.5,mix(spice,light,.35),pow(d,5.)*.8+.12+.35*uVoice*cl2);
  float st=step(.9965,h21(floor(rd.xy*300.)))*smoothstep(.15,.5,h)*(.5+.8*uHat);
  c+=light*st*(1.-m);c=mix(c,mix(mix(spice,light,.6),light,sat((rd.y-s.y)/R*.12+.55))*(1.5+.5*uKick)*(.82+.25*n2(vec2(rd.x,rd.y)*46.)),disk*disc*(1.-.6*m));return mix(c,cc*(.45+.8*uSlow),m*.72);}
vec3 sky(vec3 r){return heaven(r,1.);}
float wave(vec2 p,int oct){float a=.17+.30*uLow*.8+.16*uEnergy,h=0.,f=.42,w=0.;float tm=uTime*.55+uFlow*.8;vec2 d=vec2(.35,1.);
  for(int i=0;i<oct;i++){d*=rot(1.13);vec2 q=p+.35*w*d;float s=dot(q,normalize(d))*f+tm*(.8+float(i)*.28);float v=exp(sin(s)-1.);w+=v*a*.6;h+=v*a;f*=1.72;a*=.56;}return h;}
vec3 world(vec2 p){
  vec3 ro=vec3(sin(uTime*.05)*3.,1.25,uFlow*2.6+uTime*.4),rd=normalize(vec3(p,1.5));
  if(uShot==0)rd.yz*=rot(-.05);if(uShot==1){ro.y=2.6;rd.yz*=rot(.06);}if(uShot==2){ro.y=.95;rd.xy*=rot(.09*sin(uTime*.3));rd.yz*=rot(-.12);}if(uShot==3){ro.y=5.;rd.yz*=rot(.30);}
  rd.xy*=rot(.02*sin(uTime*.37));vec3 s=sun();
  float top=.95;vec3 col;
  if(rd.y<-.0005||ro.y<top){
    float t0=rd.y<0.?max(0.,(ro.y-top)/-rd.y):0.,t1=rd.y<0.?(ro.y+.02)/-rd.y:60.;t1=min(t1,140.);float t=t0,dt=(t1-t0)/34.;bool hit=false;float lh=0.;
    for(int i=0;i<34;i++){vec3 q=ro+rd*t;float h=wave(q.xz,4);if(q.y<h){hit=true;float a=t-dt,b=t;for(int j=0;j<4;j++){float m=(a+b)*.5;vec3 r=ro+rd*m;if(r.y<wave(r.xz,5))b=m;else a=m;}t=b;break;}t+=dt;}
    if(!hit&&rd.y>=0.)return sky(rd);
    vec3 q=ro+rd*t;float e=.012+t*.004;float h=wave(q.xz,7);vec3 n=normalize(vec3(h-wave(q.xz+vec2(e,0),7),e*1.05,h-wave(q.xz+vec2(0,e),7)));n=normalize(mix(n,vec3(0,1,0),sat(t*.012)));
    float fr=.03+.97*pow(1.-max(dot(n,-rd),0.),5.);vec3 r=reflect(rd,n);r.y=abs(r.y)+.01;r=normalize(r);
    vec3 deep=mix(night*.7,body*.5,.35+.4*h);deep+=mix(tone,spice,.25)*.55*pow(sat(h*1.35-.12),2.)*(.35+max(dot(rd,s),0.)*.9)*(.5+.9*uLow);
    col=mix(deep,sky(r),fr);
    float sp=pow(max(dot(r,s),0.),190.);col+=light*sp*(1.6+2.*uHat);
    vec2 gq=q.xz*(16./(1.+t*.10));vec2 gi=floor(gq);vec2 gh=h22(gi+floor(uTime*8.)*3.);col+=light*smoothstep(.16,.0,length(fract(gq)-.3-gh*.4))*step(.80,gh.x)*pow(max(dot(r,s),0.),16.)*(1.2+5.*uHat)*smoothstep(1.5,5.,t);
    vec3 hz=heaven(normalize(vec3(rd.x,.012,rd.z)),0.);col=mix(col,hz,1.-exp(-pow(t*.013,2.)));
  }else col=sky(rd);
  return col;
}`, { bloom: .085 })
};
