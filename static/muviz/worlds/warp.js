import { shaderWorld } from './base.js';
// Warp: light speed. Streaks stretch with the energy of the song; the nebula behind them bends to the melody.
export default {
  shots: 3, energy: [.8, 1], likes: { pace: 1.1, drums: .8, low: .4, drop: 1 },
  make: shaderWorld(`
vec3 world(vec2 p){
  if(uShot==1){p*=rot(.3*sin(uSeed*20.));p+=vec2(1.7,.55);p*=.8;}if(uShot==2)p=vec2(p.x,p.y+.45)*.55;
  float r=length(p)+1e-4,a=atan(p.y,p.x);a+=.25*sin(uTime*.1)+uFlow*.05+(uShot==2?.8/(r+.4):0.);float d=1./r;
  float sp=uFlow*2.4;vec3 col=vec3(0);
  // nebula walls in log-polar space, seamless in angle
  vec2 c=vec2(cos(a),sin(a));float lz=log(r);vec3 q=vec3(c*1.7,lz*1.5-sp*.35);float f1=fbm3(q+vec3(0,0,3.)),f2=fbm3(q*1.9+f1*2.2+uMelody);
  float m=smoothstep(.38,.8,f2);col+=mix(body*.55,mix(tone,spice,f1),m)*m*(.2+.8*uSlow)*smoothstep(.02,.6,r)*1.25;
  col+=spice*pow(f1*f2*2.2,3.)*(.3+uLow)*.8;
  for(int i=0;i<4;i++){float fi=float(i),N=46.+fi*34.;float s=(a/TAU+.5)*N,id=floor(s);vec3 h=h13(id+fi*131.+floor(uSeed*50.));float x=abs(fract(s)-.5)/N*TAU*r;
    float z=fract(h.x+sp*(.10+.13*h.y)*.55);float rr=.045*exp(z*4.4);float len=rr*(.10+.55*uSlow+.5*uDrop+.8*uTension);
    float w=(.0014+.0042*z)*(1.+uKick*.8);float g=smoothstep(w*1.8,0.,x)*smoothstep(0.,len*.15,r-rr)*smoothstep(len,0.,r-rr);
    float v=band(h.z);col+=mix(hue(h.z+uSeed),light,.35)*g*(.5+3.2*v*v+1.3*uHat*h.y)*smoothstep(0.,.12,z)*2.;}
  for(int i=0;i<4;i++){float ag=uBeat-(floor(uBeat)-float(i));float R=.05*exp(ag*1.25);float k=line(2,-ag*.55+.06);col+=mix(tone,light,.4)*exp(-pow((r-R)/(R*.05+.004),2.))*k*.75;} // each kick is a ring thrown at you
  col+=light*exp(-r*r*mix(160.,8.,uTension))*(.6+1.8*uKick+4.*uTension)+mix(tone,spice,.5)*exp(-r*4.2)*(.15+.6*uLow);
  return col;
}`, { bloom: .13 })
};
