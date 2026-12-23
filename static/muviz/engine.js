// The stage: draws the current world (two during a change), then light, lens and film.
import { GL, linear } from './gl.js';
import { BANDS } from './analyse.js';
import { ROWS, CURVES } from './listen.js';
import { WORLDS } from './worlds/index.js';

const POST = `#version 300 es
precision highp float;precision highp sampler2D;in vec2 uv;out vec4 o;uniform sampler2D uSrc,uB;uniform vec2 uPx,uRes;uniform float uT,uFirst,uAspect;uniform int uMode;uniform vec3 uTint;
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 x){vec2 i=floor(x),f=x-i;f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;
const FILM = `// Bright colours glow towards white the way light does, without turning grey or neon-flat.
vec3 film(vec3 x){x*=.92;float p=max(x.r,max(x.g,x.b));if(p<1e-5)return x;vec3 r=x/p;float q=1.-exp(-p*1.35);q=mix(q,q*q*(3.-2.*q),.35);float w=smoothstep(1.1,7.,p);r=mix(r,vec3(1.),w*.75);return r*q;}
`;
const DOWN = POST + `void main(){vec3 a=min(texture(uSrc,uv).rgb,vec3(24.)),s=vec3(0);float w=0.;
for(int i=0;i<4;i++){vec2 d=vec2(i%2==0?-1.:1.,i<2?-1.:1.)*uPx;vec3 c=min(texture(uSrc,uv+d).rgb,vec3(24.));float k=uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))):1.;s+=c*k;w+=k;}
float k=uFirst>.5?4./(1.+max(a.r,max(a.g,a.b))):4.;o=vec4((s+a*k)/(w+k),1.);}`;
const UP = POST + `void main(){vec3 s=vec3(0);vec2 d=uPx;s+=texture(uSrc,uv+vec2(-2.*d.x,0)).rgb+texture(uSrc,uv+vec2(2.*d.x,0)).rgb+texture(uSrc,uv+vec2(0,2.*d.y)).rgb+texture(uSrc,uv-vec2(0,2.*d.y)).rgb;
s+=2.*(texture(uSrc,uv+d).rgb+texture(uSrc,uv-d).rgb+texture(uSrc,uv+vec2(d.x,-d.y)).rgb+texture(uSrc,uv+vec2(-d.x,d.y)).rgb);o=vec4(s/12.*uT,1.);}`;
// Changes of world. 0 melt: the new picture surfaces through soft noise. 1 dive: fall through one into the other. 2 burst: the old one burns out into light.
const CHANGE = POST + `vec3 zoom(sampler2D s,float z,float spread){vec3 c=vec3(0);for(int i=0;i<8;i++){float k=z*(1.+spread*(float(i)+h21(gl_FragCoord.xy+uT))/8.);c+=textureLod(s,(uv-.5)/k+.5,0.).rgb;}return c/8.;}
void main(){float t=uT;vec3 a,b;
if(uMode==0){float n=n2(uv*vec2(uAspect,1.)*2.6)*.65+n2(uv*vec2(uAspect,1.)*8.)*.25;a=texture(uSrc,uv).rgb;b=texture(uB,uv).rgb;float l=clamp(dot(b,vec3(.3)),0.,1.);float k=smoothstep(-.25,.25,t*1.5-.25-(n*.8+.2*(1.-l)));o=vec4(mix(a,b,k),1.);}
else if(uMode==1){float e=t*t*(3.-2.*t);a=zoom(uSrc,1.+e*e*2.4,.55*e);b=zoom(uB,.55+.45*e+.0001,.5*(1.-e));float k=smoothstep(.3,.7,t);o=vec4(mix(a,b,k)*(1.+.6*sin(3.14159*t)),1.);}
else{b=zoom(uB,1.+.25*(1.-t)*(1.-t),.35*(1.-t)*(1.-t));a=texture(uSrc,uv).rgb;o=vec4(mix(a*2.,b,smoothstep(0.,.12,t)),1.);}}`;
// Fast music can turn a pulse into strobing. Each part of the picture counts its own flashes, and past about three a second the swing is softened there.
// Kept per part: last turning point and direction, slow brightness, recent flashes, gain.
const GUARD = POST + FILM + `uniform float uExpose,uDt,uLimit;void main(){vec4 e=texture(uB,uv);float L=dot(film(texture(uSrc,uv).rgb*uExpose),vec3(.2126,.7152,.0722));
if(e.x==0.){o=vec4(1.+L,L,0.,1.);return;}
float d=sign(e.x),x=abs(e.x)-1.,n=0.;for(int i=0;i<9;i++)n+=textureLod(uB,uv+vec2(i%3-1,i/3-1)*uPx*1.5,0.).z/9.;n*=exp(-uDt*1.43);bool up=L-x>=.08,dn=x-L>=.08;if((up&&d<0.)||(dn&&d>0.))n+=1.;
if(up){d=1.;x=L;}else if(dn){d=-1.;x=L;}else x=d>0.?max(x,L):min(x,L);
float s=mix(e.y,L,1.-exp(-uDt*2.5)),g=1./(1.+max(0.,n-uLimit)*2.5);o=vec4(d*(1.+x),s,n,clamp((s+(L-s)*g)/max(L,.002),.25,1.8));}`;
const LENS = POST + FILM + `uniform float uKick,uFlash,uExpose,uFringe,uGrain,uVig,uBloom,uSat,uZoom,uFade;uniform sampler2D uC;uniform vec3 uGlow;
void main(){vec2 c=uv-.5;float z=1.-uZoom;vec2 q=c*z+.5;float r2=dot(c*vec2(uAspect,1.),c*vec2(uAspect,1.));vec2 d=c*uFringe*(.25+r2*2.2);
vec3 s=vec3(texture(uSrc,q+d).r,texture(uSrc,q).g,texture(uSrc,q-d).b);vec3 b=texture(uB,q).rgb;
b*=.24;float bl=max(b.r,max(b.g,b.b));b*=smoothstep(.02,.55,bl);s=s+b*uBloom*6.5;s*=uExpose*(1.+uFlash*2.2);s+=uGlow*uFlash*.25*exp(-r2*5.);
float v=length(c*vec2(mix(1.,uAspect,.45),1.))*1.28;s*=mix(1.,smoothstep(1.25,.32,v),uVig);
float keep=0.;for(int i=0;i<9;i++)keep+=textureLod(uC,uv+vec2(i%3-1,i/3-1)*uPx*1.3,0.).w/9.;s=film(s)*keep;float l=dot(s,vec3(.2126,.7152,.0722));s=max(vec3(0.),mix(vec3(l),s,uSat));s+=uTint*.012*(1.-smoothstep(0.,.3,l));
s=pow(s,vec3(1./2.2));float g=h21(gl_FragCoord.xy+fract(uT*7.13)*311.)-.5;s+=g*uGrain*(1.-.6*l);s+=(h21(gl_FragCoord.xy*1.31+fract(uT*3.7)*97.)-.5)/255.;o=vec4(s*uFade,1.);}`;

export class Engine {
  constructor(gl, { pixels = 900000, calm = false } = {}) {
    this.g = new GL(gl); this.gl = gl; this.pixels = pixels; this.scale = 1; this.calm = calm; this.pal = new Float32Array(15); this.bloom = []; this.worlds = {}; this.post = {}; this.a = null; this.b = null; this.change = null; this.shown = 0;
    const g = this.g; for (const [k, s] of Object.entries({ down: DOWN, up: UP, change: CHANGE, guard: GUARD, lens: LENS })) this.post[k] = g.program(s);
    this.bandTex = g.texture(BANDS, ROWS, 'R8', 'RED', 'UNSIGNED_BYTE', null); this.nowTex = g.texture(BANDS, 1, g.float ? 'R16F' : 'R8', 'RED', g.float ? 'FLOAT' : 'UNSIGNED_BYTE', null); this.lineTex = g.texture(ROWS, CURVES.length, 'R32F', 'RED', 'FLOAT', null, { filter: 'NEAREST' });
    this.eye = [0, 1].map(() => { const t = g.target(32, 18); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return t; });
    this.resize(true);
  }
  world(id) { let w = this.worlds[id]; if (!w) { const def = WORLDS[id]; w = this.worlds[id] = def.make(this.g, this); w.id = id; } return w; }
  /** Start preparing a world ahead of time, so that no change of scene ever stutters. */
  warm(id) { const w = this.world(id); let ok = true; for (const p of w.programs) ok = this.g.ready(p) && ok; return ok; }
  usable(id) { return !this.world(id).programs.some(p => p.state < 0); }
  resize(force) {
    const g = this.g, W = this.gl.drawingBufferWidth, H = this.gl.drawingBufferHeight, k = Math.min(1, Math.sqrt(this.pixels * this.scale / (W * H))), w = Math.max(16, Math.round(W * k)), h = Math.max(16, Math.round(H * k));
    if (!force && w === this.w && h === this.h) return; this.w = w; this.h = h;
    [this.A, this.B, this.C, ...this.bloom].forEach(t => g.free(t)); this.A = g.target(w, h); this.B = g.target(w, h); this.C = g.target(w, h); this.bloom = []; let x = w, y = h; for (let i = 0; i < 6; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.bloom.push(g.target(x, y)); }
  }
  /** cue: { world, shot, seed, how: 'cut' | 'melt' | 'dive' | 'burst', secs } */
  show(cue) {
    cue = { ...cue, lin: Float32Array.from(cue.pal.flatMap(linear)) }; // every picture keeps its own colours, also while it leaves
    // A world that is still being prepared never leaves a black screen: the old picture stays until it is ready.
    if (this.a && cue.how === 'cut' && !this.world(cue.world).programs.every(p => this.g.ready(p))) cue = { ...cue, how: 'dive', secs: .6 };
    if (this.a && cue.how !== 'cut' && cue.secs > 0) { if (this.b) this.a = this.b; this.b = { ...cue, t: 0 }; this.change = { mode: { melt: 0, dive: 1, burst: 2 }[cue.how], t: 0, secs: cue.secs }; }
    else { this.a = { ...cue, t: 0 }; this.b = null; this.change = null; }
    this.world(cue.world);
  }
  uniforms(f, c) {
    const a = this.w / this.h;
    return { uRes: [this.w, this.h], uTime: f.t, uDt: f.dt, uFlow: f.flow, uLevel: f.level, uSlow: f.slow, uLow: f.low, uKick: f.kick, uSnare: f.snare, uHat: f.hat, uVoice: f.voice, uMelody: f.melody, uAir: f.air, uTension: f.tension, uBeat: f.beat, uBeatPhase: f.beatPhase, uBar: f.bar, uBarPhase: f.barPhase, uDrop: f.drop, uSinceDrop: Math.min(f.sinceDrop, 99), uEnergy: f.energy, uLife: c.life || 0, uShotT: c.t, uSeed: c.seed || 0, uFrac: this.frac || 0, uShot: { int: c.shot || 0 }, uPal: c.lin, uFit: a < 1 ? 0.92 / Math.sqrt(a) : 1 };
  }
  bindData() { const g = this.g; g.tex(0, 'uNoise', g.noise); g.tex(1, 'uBands', this.bandTex); g.tex(2, 'uLines', this.lineTex); g.tex(3, 'uNow', this.nowTex); }
  upload(ear) {
    const gl = this.gl; this.frac = ear.frac; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.bandTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BANDS, ROWS, gl.RED, gl.UNSIGNED_BYTE, ear.bands);
    gl.bindTexture(gl.TEXTURE_2D, this.lineTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROWS, CURVES.length, gl.RED, gl.FLOAT, ear.lines);
    gl.bindTexture(gl.TEXTURE_2D, this.nowTex); if (this.g.float) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BANDS, 1, gl.RED, gl.FLOAT, ear.now); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BANDS, 1, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(ear.now, x => Math.min(1, x) * 255));
  }
  /** Draw one frame. ear holds the music data, f the moment, fade 0..1 the curtain. */
  frame(ear, f, dt, fade = 1) {
    const g = this.g, gl = this.gl, P = this.post; if (!this.a) return false; g.add(false); this.upload(ear);
    { const to = (this.b || this.a).lin, k = 1 - Math.exp(-dt * 5); for (let i = 0; i < 15; i++) this.pal[i] += (to[i] - this.pal[i]) * k; }
    const wa = this.world(this.a.world), ra = wa.programs.every(p => g.ready(p)); this.a.t += dt; let out = this.A;
    const wb = this.b && this.world(this.b.world), rb = wb && wb.programs.every(p => g.ready(p));
    if (ra && wa.step) wa.step(f, dt, this.uniforms(f, this.a)); if (rb && wb !== wa && wb.step) wb.step(f, dt, this.uniforms(f, this.b));
    if (ra) wa.draw(this.A, f, this.uniforms(f, this.a), this.a); else { g.to(this.A); g.clear(); }
    if (rb && g.ready(P.change)) {
      this.b.t += dt; wb.draw(this.B, f, this.uniforms(f, this.b), this.b); const c = this.change; c.t = Math.min(1, c.t + dt / c.secs);
      g.add(false); g.use(P.change, { uT: c.t, uMode: { int: c.mode }, uAspect: this.w / this.h }); g.tex(0, 'uSrc', this.A); g.tex(1, 'uB', this.B); g.to(this.C); g.fill(); out = this.C;
      if (c.t >= 1) { this.a = this.b; this.b = null; this.change = null; }
    }
    g.add(false); if (!g.ready(P.down) || !g.ready(P.up) || !g.ready(P.lens) || !g.ready(P.guard)) { g.to(null); g.clear(); return false; }
    let src = out; g.use(P.down); this.bloom.forEach((t, i) => { g.to(t); g.set({ uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); g.tex(0, 'uSrc', src); g.fill(); src = t; });
    // The breath before a drop: light drains away just ahead of it, so the drop has somewhere to come from.
    const hold = f.toDrop < .32 && !this.calm ? 1 - .8 * Math.pow(1 - f.toDrop / .32, .6) : 1, calm = this.calm ? .3 : 1, look = wa.look || {}, expose = (look.expose || 1) * (.72 + .3 * f.slow + .12 * f.kick * calm) * hold, flash = Math.exp(-f.sinceDrop * 5) * .8 * calm;
    g.use(P.guard, { uPx: [1 / 32, 1 / 18], uExpose: expose * (1 + flash * 2.2), uDt: dt, uLimit: look.flashes || 3.1 }); g.tex(0, 'uSrc', this.bloom[4]); g.tex(1, 'uB', this.eye[0]); g.to(this.eye[1]); g.fill(); this.eye.reverse();
    g.use(P.up); g.add(true); for (let i = this.bloom.length - 1; i > 0; i--) { const a = this.bloom[i], b = this.bloom[i - 1]; g.to(b); g.set({ uPx: [1 / a.w, 1 / a.h], uT: .85 }); g.tex(0, 'uSrc', a); g.fill(); } g.add(false);
    g.use(P.lens, { uPx: [1 / 32, 1 / 18], uT: f.t % 97, uAspect: this.w / this.h, uZoom: (f.kick * .012 + Math.exp(-f.sinceDrop * 3) * .06 + f.tension * .07) * calm, uFringe: (.0016 + f.kick * .003 + Math.exp(-f.sinceDrop * 2.2) * .02 + f.tension * .006) * calm, uFlash: flash, uExpose: expose, uGrain: .035, uVig: .55 + f.tension * .3, uBloom: (look.bloom ?? .09) * (1 + f.drop * .5), uSat: 1.2 - f.tension * .4, uFade: fade, uGlow: Array.from(this.pal.slice(9, 12)), uTint: Array.from(this.pal.slice(3, 6)) });
    g.tex(0, 'uSrc', out); g.tex(1, 'uB', this.bloom[0]); g.tex(2, 'uC', this.eye[0]); g.to(null); g.fill(); this.shown++; return true;
  }
}
