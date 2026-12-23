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
vec3 tint2(float n){return mod(n+1.,4.)<.5?mix(spice,light,.10)*1.1:hue(n*.045+uSeed+.12*sin(uTime*.05));}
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
      float near=smoothstep(.0,2.4,dist)*.7+.3,along=abs(g.x)>abs(g.y)?q.y:q.x;vec2 w=vec2(along*5.,q.z*3.);float gr=N2(w*.5+n*3.)*.55+N2(w*vec2(3.,.35)+7.)*.45; // brushed along the hall
      float o=L-abs(lz);vec3 li=tint2(n)*lamp(n,cz,spb)/(1.+lz*lz*9.)+tint2(n+sign(lz))*lamp(n+sign(lz),cz,spb)/(1.+o*o*9.);
      float px=.004+dist*.0035,j=smoothstep(0.,px*2.,abs(fract(along*2.4)-.5)-.008)*smoothstep(0.,px*2.,abs(fract(q.z/L*4.)-.5)-.008);
      float cell=h21(vec2(floor(along*2.4-.5),floor(q.z/L*4.-.5)));
      col+=thr*li*(.10+.9*gr*gr)*(.65+.7*cell)*mix(.25,1.,j)*exp(-dist*.05)*1.15*near;
      // thin runners of light in the seams, alive with the hi-hats and the notes of each lane
      float run=smoothstep(px*3.,0.,abs(fract(along*.8+.25)-.5)*1.25);float lane=ahead(h11(floor(along*.8+.25)+20.)*.9,max(0.,(q.z-cz)/L*spb));
      col+=thr*hue(cell*.2+n*.045+uSeed+.4)*run*(.05+1.5*lane*lane+.5*uHat*step(.5,fract(q.z*.5-uBeat*2.)))*exp(-dist*.07)*near;
      col+=thr*spice*uSnare*.07*gr*exp(-dist*.12);
      if(bounce==1)break;bounce=1;float fr=.14+.66*pow(1.-abs(dot(nr,rd)),3.);thr*=fr*mix(.45,1.,j)*(.6+.5*cell);
      nr=normalize(nr+vec3((N2(q.xz*4.)-.5)*.035,(N2(q.zx*3.)-.5)*.035,0.));ro=q-rd*.03;rd=reflect(rd,nr);T+=t;t=.02;continue;
    }
    t+=clamp(min(d*.65+.02,max(wall*.95,.012)),.012,L*.4);if(T+t>38.)break;
  }
  vec2 e=p-vec2(0.,uShot==1?.15:0.);col+=mix(tone,light,.4)*exp(-dot(e,e)*mix(30.,2.2,uTension))*(.05+.2*uSlow+2.2*uTension*uTension);
  return col;
}`, { bloom: .1, flashes: 2.7 })
};
