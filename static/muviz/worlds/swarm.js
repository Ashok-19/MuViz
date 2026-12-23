import { LIB } from '../gl.js';
// Swarm: a hundred thousand sparks that hold a shape, breathe with the bass, tighten as tension grows and burst on the drop.
const VERT = LIB + `
uniform float uCount,uForm,uFormB,uMorph;out vec3 vC;out float vS;
vec3 form(float k,vec3 h,float i){
  float a=h.x*TAU,b=h.y;
  if(k<.5){float y=1.-2.*(i+.5)/uCount,r=sqrt(1.-y*y),g=i*2.39996323;return vec3(cos(g)*r,y,sin(g)*r)*(1.25+.12*(h.z-.5));}                    // sphere
  if(k<1.5){float r=.25+2.5*sqrt(b),s=floor(h.z*3.)*TAU/3.+r*1.75+(h.x-.5)*(.9-.2*r);return vec3(cos(s)*r,(h22(vec2(i,3.)).x-.5)*.42*exp(-r*.7),sin(s)*r);} // galaxy
  if(k<2.5){float t=a*1.,q=3.,w=2.;float r=1.05+.42*cos(q*t);vec3 c=vec3(cos(w*t)*r,.55*sin(q*t),sin(w*t)*r)*1.25;return c+(h13(i+.7)-.5)*mix(.12,.5,h.z*h.z);}        // knot
  if(k<3.5){float x=(h.x-.5)*7.,z=(h.y-.5)*7.;float v=ahead(abs(h.x-.5)*1.8,-abs(z)*.35);return vec3(x,-.75+v*1.15+.18*sin(x*1.5+uFlow*2.)*cos(z*1.2),z);}   // field of sound
  float y=(h.y-.5)*5.2,s=y*1.7+step(.5,h.z)*PI;vec3 c=vec3(cos(s),0.,sin(s))*.85;if(h21(vec2(i,9.))<.25)c*=h.x*2.-1.;c.y=y;return c+(h13(i+.3)-.5)*.16;  // helix
}
void main(){
  float i=float(gl_VertexID);vec3 h=h13(i*.731+uSeed*0.+11.);vec3 p=mix(form(uForm,h,i),form(uFormB,h,i),smoothstep(0.,1.,sat(uMorph*1.6-h.z*.6)));
  float r0=length(p);vec3 dir=p/max(r0,.001);float fr=fract(h.x*7.+h.y*3.);float v=band(fr*.95);
  vec3 q=p*1.3+vec3(0.,uFlow*.35,0.);vec3 cu=vec3(n3(q+7.),n3(q.yzx+13.),n3(q.zxy+29.))*2.-1.;
  p+=cu*(.06+.20*uLow+.12*uSlow)*(.3+h.z);p+=dir*(.16*uKick+.55*pow(v,2.5)*step(.6,h.z));
  p*=1.-.34*uTension;p+=(h13(i+floor(uTime*30.))-.5)*.06*uTension;
  float bang=uSinceDrop<8.?(1.-exp(-uSinceDrop*3.2))*exp(-uSinceDrop*.75):0.;p+=normalize(dir+cu*.6)*bang*(.7+2.9*h.y*h.y);
  float ya=uFlow*.42+uSeed*6.;p.xz*=rot(ya);p.yz*=rot(uShot==1?1.05:.42+.22*sin(uTime*.12));
  float dist=uShot==2?1.15:uShot==1?2.9:3.3;p.z+=dist-.35*uEnergy;if(uShot==2)p.x+=.5;
  float asp=uRes.x/uRes.y,f=1.5/uFit;float z=p.z;
  float focus=dist-.4;float coc=abs(z-focus)/max(z,.2)*.013*(uShot==2?1.9:1.);float s=(.0030+.0052*pow(h.y,6.)+.004*v*v)/max(z,.25)*2.2;float full=s+coc;
  float px=full*uRes.y/uFit*1.1;gl_PointSize=clamp(px,1.,64.);float en=1.25*min(1.,s*s/(full*full))*min(1.,px*px)*.5+.02*step(4.,px);
  vec3 c=hue(fr*.22+r0*.24+uSeed+.03*uTime);c=mix(c*1.35,light,sat(pow(h.y,10.)*.8+.35*bang+.35*v*v*step(.6,h.z)));
  float tw=.6+.4*sin(uTime*(2.+5.*h.x)+h.y*50.);vC=c*en*(.55+.75*uSlow+1.5*v*v+.7*uKick+1.8*bang+1.3*uHat*step(.93,h.x))*tw;
  gl_Position=z<.12?vec4(2.,2.,2.,1.):vec4(p.x*f/z/asp,p.y*f/z,0.,1.);
}`;
const FRAG = `#version 300 es
precision highp float;in vec3 vC;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;o=vec4(vC*(1.-r)*(1.-r*.5)*1.9,1.);}`;
const BACK = LIB + `out vec4 o;void main(){vec2 p=(gl_FragCoord.xy*2.-uRes)/uRes.y*uFit;float n=fbm(p*.6+uSeed*7.+uTime*.01),m=fbm(p*1.2+n*2.-uFlow*.05);float r=length(p);
vec3 c=night*.7+mix(body,tone,n)*pow(m,2.2)*(.35+.5*uSlow)*1.1+spice*pow(n*m*2.,4.)*.35;c+=mix(tone,spice,.5)*exp(-r*r*1.4)*(.03+.16*uLow+.8*uTension)+light*exp(-r*r*18.)*uTension*2.;o=vec4(c,1.);}`;
export default {
  shots: 3, energy: [.1, 1], likes: { build: .9, drop: .8, voice: .3 },
  make: (g, E) => {
    const back = g.program(BACK), pts = g.program(FRAG, VERT); let form = null, from = 0, m = 1;
    return {
      programs: [back, pts], look: { bloom: .12 },
      draw(t, f, u, cue) {
        const want = cue.form ?? Math.floor((cue.seed || 0) * 97 + Math.floor(cue.t / 14)) % 5; if (form === null) { form = from = want; } if (want !== form) { from = form; form = want; m = 0; } m = Math.min(1, m + f.dt / 3.5);
        const gl = g.gl, n = Math.round(Math.min(120000, 40000 + u.uRes[0] * u.uRes[1] * .09)); g.add(false); g.to(t); g.use(back, u); E.bindData(); g.fill();
        g.use(pts, { ...u, uCount: n, uForm: from, uFormB: form, uMorph: m }); E.bindData(); g.add(true); gl.bindVertexArray(g.vao); gl.drawArrays(gl.POINTS, 0, n); g.add(false);
      }
    };
  }
};
