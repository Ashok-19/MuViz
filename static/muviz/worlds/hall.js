import { shaderWorld } from './base.js';
// Hall: a passage of light with polished walls. One arch per beat: you pass through an arch exactly as each beat lands,
// and the glow far down the hall is the music that is still to come.
export default {
  shots: 4, energy: [.45, 1], likes: { pace: 0.7, drums: 1, low: .5 },
  make: shaderWorld(`
#define L 2.6
float shape(vec2 q,float n){ // signed: negative inside the passage
  float k=mod(floor(uSeed*9.),4.);
  if(k==0.){q.y+=.1;vec2 d=abs(q)-vec2(1.0,.62);return length(max(d,0.))+min(max(d.x,d.y),0.)-.45;}
  if(k==1.)return length(q)-1.25;
  if(k==2.){q*=rot(.07*n+.1*sin(uTime*.1));q=abs(q);return max(q.x*.866+q.y*.5,q.y)-1.18;}
  q.y+=.3;q.x=abs(q.x);return max(q.x*.866+q.y*.5,-q.y-.35)-.95;
}
float lamp(float n,float cz,float spb){float s=((n+.5)*L-cz)/L*spb;float e=.04+.85*pow(ahead(h11(n)*.5,s),1.5)+1.2*curve(2,s)*step(0.,s)+.3*curve(0,s);return e+uKick*1.2*exp(-max(s,0.)*2.4);}
vec3 tint(float n){return mod(n+1.,4.)<.5?mix(spice,light,.35)*1.4:hue(n*.045+uSeed+.12*sin(uTime*.05));}
vec3 world(vec2 p){
  float b=floor(uBeat)+mix(uBeatPhase,1.-pow(1.-uBeatPhase,2.4),.55);float cz=b*L,spb=.55;
  vec3 ro=vec3(.25*sin(uTime*.31),-.12+.12*sin(uTime*.23),cz-.4);vec3 rd=normalize(vec3(p,1.05-.2*uDrop));
  if(uShot==1){ro.y=-.62;rd.yz*=rot(-.16);}
  if(uShot==2){rd.xz*=rot(.5*sin(uTime*.2+uSeed*6.));ro.x*=1.6;}
  if(uShot==3){rd.xy*=rot(uFlow*.22);rd.z*=.72;rd=normalize(rd);}
  rd.xy*=rot(.06*sin(uTime*.4));
  vec3 col=vec3(0),thr=vec3(1);float t=.02+.1*h21(gl_FragCoord.xy+fract(uTime)*61.),T=0.;int bounce=0;
  for(int i=0;i<72;i++){
    vec3 q=ro+rd*t;float n=floor(q.z/L),lz=q.z-(n+.5)*L,sd=shape(q.xy,n);
    float d=length(vec2(sd,lz)),dist=T+t;vec3 c=tint(n)*lamp(n,cz,spb);
    col+=thr*c*(2.6/(1.+d*d*700.)+.010/(d*d+.03))*exp(-dist*.04)*.40*(.45+.55*smoothstep(0.,1.6,dist));
    float wall=.20-sd;
    if(wall<.012){
      // polished stone: joints, grain and the light of the two nearest arches
      vec2 e=vec2(.01,0);vec2 g=normalize(vec2(shape(q.xy+e.xy,n)-shape(q.xy-e.xy,n),shape(q.xy+e.yx,n)-shape(q.xy-e.yx,n)));vec3 nr=vec3(-g,0.);
      float near=smoothstep(.0,2.4,dist)*.75+.25;float along=abs(g.x)>abs(g.y)?q.y:q.x;float gr=fbm(vec2(along*2.2,q.z*.8)+n*3.);
      float l0=1./(1.+lz*lz*3.2),l1=1./(1.+pow(L-abs(lz),2.)*3.2);vec3 li=c*l0+tint(n+sign(lz))*lamp(n+sign(lz),cz,spb)*l1;
      float rib=smoothstep(.0,.05,abs(fract(along*1.6)-.5)-.02)*smoothstep(.0,.04,abs(fract(q.z/L*4.)-.5)-.02);
      col+=thr*li*(.22+.75*gr*gr)*mix(.35,1.,rib)*exp(-dist*.05)*.8*near;
      col+=thr*spice*uSnare*.10*gr*exp(-dist*.12);
      if(bounce==1)break;bounce=1;float fr=.10+.62*pow(1.-abs(dot(nr,rd)),3.);thr*=fr*mix(.45,1.,rib);
      nr=normalize(nr+vec3((n2(q.xz*7.)-.5)*.05,(n2(q.zx*5.)-.5)*.05,0.));ro=q-rd*.03;rd=reflect(rd,nr);T+=t;t=.02;continue;
    }
    t+=clamp(min(d*.65+.02,max(wall*.95,.012)),.012,L*.4);if(T+t>38.)break;
  }
  vec2 e=p-vec2(0.,uShot==1?.15:0.);col+=mix(tone,light,.4)*exp(-dot(e,e)*mix(30.,2.2,uTension))*(.05+.2*uSlow+2.2*uTension*uTension);
  return col;
}`, { bloom: .1 })
};
