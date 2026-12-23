import { shaderWorld } from './base.js';
// Storm: skimming a sea of cloud between great towers. Kicks light the towers from inside, snares are lightning, the voice is the dawn.
export default {
  shots: 4, energy: [.05, .85], likes: { pace: -0.2, build: 1, voice: .4, calm: .4, low: .3 },
  make: shaderWorld(`
float top(vec2 x){float a=n2(x*.085+uSeed*30.),b=n2(x*.21+7.);float lane=x.x-2.*sin(x.y*.05);float clr=1.-exp(-lane*lane*.09);return -1.6+5.4*smoothstep(.44,.82,a*.7+b*.35)*(.8+.35*uLow)*clr+.7*b*clr;}
float dens(vec3 q,int oct){float v=0.,a=.5;vec3 x=q*vec3(.55,.62,.55)+vec3(0.,-uTime*.03,uTime*.02);for(int i=0;i<oct;i++){v+=a*n3(x);x=x*2.13+vec3(3.1,1.7,5.3);a*=.5;}
  return sat(((top(q.xz)-q.y)*.62+(v-.52)*3.4)*1.25);}
vec3 world(vec2 p){
  float z=uFlow*4.2+uTime*.5;vec3 ro=vec3(2.*sin(z*.05),1.15+.35*sin(uTime*.17),z),rd=normalize(vec3(p,1.15));
  if(uShot==0)rd.yz*=rot(.02);if(uShot==1){ro.y=3.6;rd.yz*=rot(.26);}if(uShot==2){ro.y=.85;rd.yz*=rot(-.22);rd.xy*=rot(.16*sin(uTime*.2));}if(uShot==3){rd.xz*=rot(.75*sin(uTime*.1+uSeed*6.));ro.y=2.;}
  rd.xy*=rot(.05*sin(uTime*.23));
  float b=floor(uBeat);vec3 k=h13(b+uSeed*50.),k2=h13(floor(uBeat*2.)+77.);
  vec3 l1=ro+vec3((k.x-.5)*11.,.2+k.y*1.6-ro.y*.5,7.+k.z*7.),l2=ro+vec3((k2.x-.5)*15.,.8+k2.y*2.2-ro.y*.5,9.+k2.z*9.);vec3 sd=normalize(vec3(.4*sin(uSeed*17.),.16,1.));
  float t=.3+.35*h21(gl_FragCoord.xy+fract(uTime)*37.);float T=1.;vec3 col=vec3(0);float tm=0.,wm=1e-4;
  for(int i=0;i<52;i++){
    vec3 q=ro+rd*t;float st=.14+t*.030;
    if(q.y>5.5&&rd.y>0.)break;
    float d=dens(q,4)*smoothstep(.35,2.2,t);
    if(d>.01){
      float o=dens(q+sd*.6,3)+dens(q+sd*1.6+vec3(0,.3,0),2)*.8;float sh=exp(-o*1.55),pw=1.-exp(-d*2.6);float hh=sat((q.y+1.)*.28);
      vec3 li=mix(night*1.1,mix(body,tone,.3)*.62,hh)*(.45+.45*uSlow);
      li+=mix(spice,light,.22)*sh*pw*(.75+.9*uVoice+.4*uSlow)*(.45+.75*pow(max(dot(rd,sd),0.),4.));
      vec3 a=q-l1,c=q-l2;li+=mix(tone,spice,.4)*uKick*5.5*exp(-uBeatPhase*.5)/(1.+dot(a,a)*.55);
      li+=light*uSnare*7./(1.+dot(c,c)*.8);li+=light*(uDrop*uDrop*1.4+uTension*uTension*.9)*sh*exp(-t*.08);
      float al=1.-exp(-d*st*3.6);col+=T*al*li;tm+=T*al*t;wm+=T*al;T*=1.-al;if(T<.02)break;}
    t+=st*(d>.01?1.:1.5+.03*t);if(t>46.)break;
  }
  float sun=max(dot(rd,sd),0.),h=max(rd.y,0.);vec3 bg=mix(mix(tone,spice,.55)*.75,night*.9,1.-exp(-h*3.2))*(.5+.45*uSlow)+mix(spice,light,.35)*(pow(sun,9.)*.40+pow(sun,220.)*2.2)*(.6+uVoice*.5+uTension*2.);
  bg+=light*smoothstep(.05,.0,abs(sun-.9994)-.0004)*0.;bg+=light*step(.9975,h21(floor(rd.xy*330.)))*smoothstep(.12,.4,h)*(.4+uHat);
  col+=T*bg;vec3 haze=mix(mix(tone,spice,.5)*.6,mix(spice,light,.3),pow(sun,5.)*.6)*(.5+.45*uSlow);
  return mix(col,haze,(1.-T)*(1.-exp(-pow(tm/wm*.026,2.))));
}`, { bloom: .1 })
};
