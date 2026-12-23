import { shaderWorld } from './base.js';
// Bloom: an endless flower of light. A ring of petals opens on every beat, after temple floor drawings and stage mandalas.
export default {
  shots: 3, energy: [.35, 1], likes: { voice: .7, drums: .4, major: .7 },
  make: shaderWorld(`
// one petal along +x from .30 to 1.45, returned as colour and cover
float prof(float x){x=clamp(x,0.,1.);return pow(x,.62)*pow(1.-x,.72)*(1.+.25*x);}
vec4 petal(vec2 u,float W,float n,float lay,float z,float open){
  float x=(u.x-.30)/1.15;if(x<0.||x>1.02)return vec4(0);
  float k=W*(.86+.14*open)*1.9,w=k*prof(x),slope=(k*prof(x+.012)-k*prof(x-.012))/(.024*1.15);float y=u.y/max(w,1e-3);
  float d=(w-abs(u.y))/sqrt(1.+slope*slope);                                                  // true distance to the edge, also at the tip
  float m=smoothstep(0.,3./(uRes.y*z)*uFit,d);if(m<=0.)return vec4(0);
  vec3 A=hue(n*.11+uSeed),B=hue(n*.11+.26+uSeed+lay*.12);
  float round_=sqrt(max(0.,1.-y*y));float side=.5+.5*y*(u.y>0.?1.:1.);
  vec3 c=mix(A*.10,mix(A,B,x)*.95,pow(x,.8))*(.30+.85*round_);                               // deep at the heart, rich at the tip
  c+=mix(B,light,.5)*pow(x,5.)*.55*round_;                                                    // sunlit tip
  float veins=pow(.5+.5*sin(y*13.+x*3.*sign(y)),6.);c*=1.-.28*veins*(1.-x);
  c+=mix(spice,light,.6)*exp(-d*d*3200.)*(.35+1.5*uLow)*smoothstep(.05,.3,x);     // edge catches the bass
  float bp=fract(x*7.-uTime*.25);c+=light*smoothstep(.30,.12,length(vec2(bp-.5,u.y*7.*1.15)))*smoothstep(.2,.4,x)*smoothstep(.95,.8,x)*(.10+1.1*uHat);
  c+=mix(spice,light,.35)*exp(-y*y*60.)*x*(1.-x)*4.*(.06+1.1*uVoice);                        // the voice runs up the middle
  return vec4(c,m);
}
void ring(inout vec3 col,vec2 q,float n,float z,float shade,float open){
  float N=5.+floor(h11(n+uSeed*31.)*5.);if(mod(n,4.)<.5)N=12.;float a=atan(q.y,q.x)+n*.41+uTime*.04*(mod(n,2.)*2.-1.),r=length(q);if(r>1.6||r<.2)return;
  float k=TAU/N,W=tan(PI/N)*.98*.78;
  for(int l=0;l<2;l++){float o=float(l)*k*.5,ca=mod(a+o+k*.5,k)-k*.5;vec2 u=vec2(cos(ca),sin(ca))*r;if(l==0)u/=1.12;
    float sh=petal(u+vec2(-.035,.02),W*1.12,n,0.,z,open).a;col*=1.-.55*sh*(l==0?1.:.8);                   // soft shadow on what lies below
    vec4 g=petal(u,W,n,float(1-l),z,open);col=mix(col,g.rgb*shade*(l==0?.62:1.),g.a);}
}
vec3 world(vec2 p){
  if(uShot==1)p=(p+vec2(.85*cos(uTime*.1),.5*sin(uTime*.13)))*.85;if(uShot==2){p*=.58;}
  p*=rot(uFlow*.10);float r=length(p);
  vec3 col=mix(night,body,.5)*.3;float b=floor(uBeat)+mix(uBeatPhase,1.-pow(1.-uBeatPhase,2.2),.6);
  for(int i=9;i>=0;i--){float n=floor(b)-float(i),age=b-n;float z=.05*exp(age*.40);
    ring(col,p/z,n,z,(.55+.35*uSlow+.9*exp(-age*.9)*curve(2,-.02))*smoothstep(4.6,1.6,z),sat(age));}
  // heart of the flower
  float h=exp(-r*r*mix(90.,6.,uTension));col+=mix(spice,light,.55)*h*(1.1+1.8*uLow+3.*uTension)+tone*exp(-r*3.)*.22*(.5+uSlow);
  float l=dot(col,vec3(.3,.55,.15));col=max(vec3(0),mix(vec3(l),col,1.22));return col*(1.2+.5*uKick*exp(-r*1.5));
}`, { bloom: .09 })
};
