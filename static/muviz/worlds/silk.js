import { LIB, UNIFORMS } from '../gl.js';
// Silk: hundreds of luminous threads hanging in space. The voice travels along them as a wave, high notes ride high.
const COLS = 240, ROWS = 132;
const VERT = LIB.replace('precision highp float;', 'precision highp float;') + `
out vec3 vC;out float vE;
vec3 at(float u,float v){ // u along the thread, v across the sheet, both -1..1
  float s=-abs(u-.25*sin(uSeed*9.))*3.;float vo=line(5,s),me=line(6,s),lo=line(1,s);
  float x=u*8.5,z=v*3.6;float T=uFlow*.5+uTime*.06;
  float n=N2(vec2(x*.33+T,v*1.1+T*.4+uSeed*40.))*2.-1.,m=N2(vec2(x*.8-T*1.2,v*2.4-T*.3))*2.-1.;
  float y=n*1.5+m*.42;
  float sheet=exp(-pow((v-(me-.5)*1.3)*1.7,2.));
  y+=sheet*vo*.62*sin(x*4.-uFlow*7.+v*3.)*exp(-u*u*2.4)+sheet*vo*(me-.35)*1.1;
  y+=lo*.34*sin(x*1.4-uFlow*2.4)*(.4+.6*cos(v*2.));
  float twist=(.55*sin(x*.35+T)+.5*sin(uTime*.07+uSeed*6.));vec2 yz=rot(twist)*vec2(y,z);
  return vec3(x,yz.x,yz.y);
}
void main(){
  int c=gl_VertexID/2,e=gl_VertexID%2;float u=float(c)/${COLS - 1}.*2.-1.,v=(float(gl_InstanceID)+.5)/${ROWS}.*2.-1.;
  vec3 a=at(u,v),b=at(u+.012,v);float ang=uShot==0?.35*sin(uTime*.1):uShot==1?.95+.1*sin(uTime*.11):-.5;
  vec3 cam=uShot==1?vec3(-1.6,.35,-2.1):uShot==2?vec3(1.2,-.9,-1.75):vec3(.4*sin(uTime*.13),.35,-2.7);
  a-=cam;b-=cam;a.xz*=rot(ang);b.xz*=rot(ang);if(uShot==2){a.yz*=rot(.35);b.yz*=rot(.35);}
  float asp=uRes.x/uRes.y,f=1.25/uFit;float w=max(a.z,.02),wb=max(b.z,.02);vec2 pa=a.xy*f/w,pb=b.xy*f/wb;vec2 d=normalize(pb-pa+1e-5),n=vec2(-d.y,d.x);
  float blur=abs(w-2.9-.6*sin(uTime*.1))*.0042/max(w,.5)*2.4;float wid=max(.0021*2.6/w,1.05/uRes.y)+blur;
  pa+=n*(float(e)*2.-1.)*wid*2.;vE=float(e)*2.-1.;
  float s=-abs(u)*3.;float vo=line(5,s),k=line(2,s);float bv=ahead(abs(v)*.95,s);
  vec3 col=hue(v*.33+.12*u+uSeed+.04*uTime*.3);float me=line(6,s);float on=exp(-pow((v-(me-.5)*1.3)*2.6,2.));
  col=col*(.14+.30*uSlow+1.2*bv*bv)+mix(col,light,.55)*on*vo*1.7+col*k*.35;
  float fade=smoothstep(.1,.55,w)*smoothstep(9.,2.,w)*smoothstep(1.,.8,abs(u));
  float sp=step(.985,h21(vec2(floor(u*110.+uTime*2.),float(gl_InstanceID))));col+=light*sp*uHat*2.2;
  vC=col*fade*(max(.0021*2.6/w,1.05/uRes.y)/wid);gl_Position=vec4(pa.x/asp,pa.y,0.,a.z<.05?-1.:1.);if(a.z<.05)gl_Position=vec4(2.,2.,2.,1.);
}`;
const FRAG = `#version 300 es
precision highp float;in vec3 vC;in float vE;out vec4 o;void main(){float g=exp(-vE*vE*4.5);o=vec4(vC*g*1.15,1.);}`;
const BACK = LIB + `out vec4 o;void main(){vec2 p=(gl_FragCoord.xy*2.-uRes)/uRes.y*uFit;float n=fbm(p*.7+vec2(uFlow*.06,uTime*.02)+uSeed*9.),m=fbm(p*1.1-n*1.6+uTime*.015);
vec3 c=mix(night*.8,body*.42,smoothstep(.25,.8,n))+mix(tone,spice,m)*pow(m,2.6)*(.22+.5*uSlow+.35*uVoice);c+=mix(spice,light,.3)*exp(-dot(p-vec2(.6*sin(uTime*.07),.2),p-vec2(.6*sin(uTime*.07),.2))*1.6)*(.05+.22*uLow+uTension*.6);o=vec4(c,1.);}`;
void UNIFORMS;
export default {
  shots: 3, energy: [0, .75], likes: { pace: -0.4, voice: 1, calm: .6 },
  make: (g, E) => {
    const back = g.program(BACK), silk = g.program(FRAG, VERT);
    return { programs: [back, silk], look: { bloom: .1, expose: .82 }, draw(t, f, u) { const gl = g.gl; g.add(false); g.to(t); g.use(back, u); E.bindData(); g.fill(); g.use(silk, u); E.bindData(); g.add(true); gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, COLS * 2, ROWS); g.add(false); } };
  }
};
