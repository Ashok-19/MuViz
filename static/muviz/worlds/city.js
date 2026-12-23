import { shaderWorld } from './base.js';
// City: every tower is one note range of the song. Its height is that sound, now near you and in a few seconds at the horizon.
export default {
  shots: 4, energy: [.4, 1], likes: { pace: 0.3, low: 1, drums: .7 },
  make: shaderWorld(`
float tall(vec2 id,float cz){float r=h21(id+uSeed*91.),lane=smoothstep(.4,3.2,abs(id.x+.5));float s=max(0.,(id.y-cz))*.2;
  float v=ahead(r*r*.9,s);float base=.25+1.3*h21(id*1.7+3.)*lane;return (base+pow(v,1.3)*(1.2+3.4*r*lane))*mix(.05,1.,lane)*(.45+.55*lane);}
vec3 sky(vec3 rd){float h=max(rd.y,0.);vec3 c=mix(mix(tone,spice,.35)*.55,night*.7,1.-exp(-h*7.));c+=mix(spice,light,.4)*exp(-dot(rd.xy-vec2(0.,.06),rd.xy-vec2(0.,.06))*mix(60.,16.,max(uSlow,uTension)))*(.30+.6*uLow+uTension*1.6);
  float an=length(rd-normalize(vec3(0.,.085,1.)));c=mix(c,mix(spice,light,.6)*1.7,smoothstep(.092+.02*uLow,.088+.02*uLow,an)*step(0.,rd.y)*(.35+.65*step(.32,fract(rd.y*46.-.2)+step(.09,rd.y))));
  float cl=fbm(vec2(rd.x/(h+.12),1./(h+.12))*.8+uTime*.03);return c*(.55+.7*cl);}
vec3 world(vec2 p){
  float cz=uFlow*4.4;vec3 ro=vec3(0.,1.15+.25*sin(uTime*.2),cz),rd=normalize(vec3(p,1.3));
  if(uShot==0){rd.yz*=rot(-.02);}
  if(uShot==1){ro.y=5.2;rd.yz*=rot(.42);}                          // helicopter
  if(uShot==2){ro.y=.5;rd.yz*=rot(-.2);rd.xy*=rot(.14*sin(uTime*.25));} // street
  if(uShot==3){ro.y=3.4;ro.x=1.;rd.yz*=rot(.2);rd.xz*=rot(.65*sin(uTime*.11+uSeed*6.));}
  rd.xy*=rot(.03*sin(uTime*.5));
  vec3 col=vec3(0),thr=vec3(1);float fogA=0.;
  for(int bounce=0;bounce<2;bounce++){
    vec2 id=floor(ro.xz),st=sign(rd.xz),inv=1./max(abs(rd.xz),vec2(1e-4)),side=((id+max(st,0.))-ro.xz)*st*inv;side=abs(side);
    float t=0.;vec3 nrm=vec3(0);float hit=0.,h=0.;vec2 ax=vec2(0);
    for(int i=0;i<(bounce==0?64:26);i++){
      h=tall(id,cz);float tn=min(side.x,side.y);float y0=ro.y+rd.y*t,y1=ro.y+rd.y*tn;
      if(y0<h&&i>0){hit=1.;nrm=vec3(-st.x*ax.x,0.,-st.y*ax.y);break;}
      if(min(y0,y1)<h&&rd.y<0.){t=(h-ro.y)/rd.y;hit=1.;nrm=vec3(0,1,0);break;}
      t=tn;if(side.x<side.y){side.x+=inv.x;id.x+=st.x;ax=vec2(1,0);}else{side.y+=inv.y;id.y+=st.y;ax=vec2(0,1);}
      if(t>46.||(rd.y>0.&&ro.y+rd.y*t>6.))break;
    }
    vec3 bg=sky(rd);if(hit<.5){col+=thr*bg;break;}
    vec3 q=ro+rd*t;float fog=1.-exp(-t*t*.0011-t*.006);float r=h21(id+uSeed*91.);vec2 f=fract(q.xz);vec3 c=hue(r*.8+uSeed);float v=ahead(r*r*.9,max(0.,id.y-cz)*.2);
    vec3 em=vec3(0);
    if(nrm.y>.5){vec2 e=min(f,1.-f);float ed=min(e.x,e.y);em=c*(smoothstep(.09,.02,ed)*(.35+3.2*v*v)+.25*v*v);}
    else{float u=ax.x>.5?f.y:f.x;float ed=min(u,1.-u),top=h-q.y;float fl=floor(q.y*13.),wi=smoothstep(.3,.4,fract(q.y*13.))*smoothstep(.2,.3,fract(u*10.))*step(1.-(.16+.45*uSlow),h21(vec2(fl+floor(u*10.)*7.,r*91.+floor(uBeat*.25))));wi*=smoothstep(26.,8.,t);
      em=c*(smoothstep(.05,.0,ed)*(.18+1.4*v*v)*exp(-top*.7)+smoothstep(.10,.0,top)*(.5+3.4*v*v)+.55*exp(-top*2.2)*v)+mix(spice,light,.5)*wi*(.16+.35*v)*(1.-fog);}
    em+=c*uKick*.5*exp(-t*.16)*(nrm.y>.5?.35:exp(-q.y*1.3));
    float fr=.10+.6*pow(1.-abs(dot(nrm,rd)),4.);
    col+=thr*mix(body*.02+em,bg,fog);thr*=fr*(1.-fog);if(max(thr.x,thr.y)<.03)break;
    ro=q+nrm*.002;rd=reflect(rd,nrm);if(nrm.y<.5)rd.y+=.02;rd=normalize(rd);
  }
  return col;
}`, { bloom: .1 })
};
