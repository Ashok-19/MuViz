import { shaderWorld } from './base.js';
// Mercury: a lake of liquid metal seen very close. Each kick drops into it and rings outwards.
export default {
  shots: 4, energy: [.3, .95], likes: { low: .9, voice: .4, drums: .4 },
  make: shaderWorld(`
float H(vec2 q){
  float T=uFlow*.55+uTime*.05;vec2 w=vec2(N2(q*.7+T*.5),N2(q*.7+9.-T*.4))*2.-1.;q+=w*.85;
  float h=sin(q.x*1.6+T*1.7+w.y*2.)*.5+sin(q.y*2.1-T*1.3+w.x*2.4)*.42+sin((q.x+q.y)*1.2+T)*.4;
  h+=(N2(q*1.7+T)-.5)*.7;
  for(int i=0;i<4;i++){float n=floor(uBeat)-float(i),a=uBeat-n;vec2 c=(h22(vec2(n,uSeed*77.))-.5)*vec2(3.,1.7);float r=length(q-w*.85-c),e=r-a*1.5;h+=cos(e*9.)*exp(-e*e*6.)*exp(-a*.9)*.42*(.25+line(2,-a*.5+.05))*1.;}
  return h*(.55+.35*uLow);
}
vec3 env(vec3 r){ // a studio of soft lights in the song's colours
  float a=atan(r.x,r.z)/PI,y=r.y;vec3 c=mix(body*.35,mix(body,tone,.35)*.9,smoothstep(-.7,.9,y+.35*sin(a*5.+uTime*.07)));
  c+=tone*1.5*smoothstep(.16,.0,abs(y-.35-.25*sin(a*3.+uTime*.1))-.05);
  c+=spice*2.1*smoothstep(.12,.0,abs(a-.3+.1*sin(uTime*.13))-.05)*smoothstep(-.7,.4,y);
  c+=light*(2.3+uKick*2.2)*smoothstep(.09,.0,abs(y+.15-.35*sin(a*2.-uTime*.09))-.02);
  c+=mix(spice,light,.5)*uVoice*1.3*smoothstep(.5,0.,length(vec2(a+.35,y-.5)));return c;}
vec3 world(vec2 p){
  vec2 q=p*(uShot==1?.62:uShot==2?1.9:1.15);q*=rot(uSeed*6.+uTime*.02);if(uShot==3){float z=1./(1.35-p.y*.75);q=vec2(p.x*z*1.5,z*2.6+uFlow*.5);}q+=vec2(uFlow*.16,uTime*.03);
  float e=.0035*(uShot==2?2.:1.),h=H(q);vec3 n=normalize(vec3(h-H(q+vec2(e,0)),h-H(q+vec2(0,e)),e*1.55));
  vec3 v=normalize(vec3(p*.45,-1.6)),r=reflect(v,n);vec3 c=env(r);
  float f=1.-max(dot(n,-v),0.);float th=h*.6+f*2.2+uAir*.8;                // oil-thin colour over the metal
  vec3 film=hue(th*.55+uSeed);c*=mix(vec3(1.),film*1.9,.62);c+=film*pow(f,2.4)*(.45+.9*uSlow);
  c+=light*pow(max(dot(r,normalize(vec3(.4,.6,.7))),0.),60.)*(1.4+3.*uSnare);
  float gl=h21(floor(gl_FragCoord.xy*.5));c+=light*step(.995,gl)*uHat*pow(f,1.5)*3.;
  return c*(.55+.5*smoothstep(-1.,1.,h));
}`, { bloom: .1 })
};
