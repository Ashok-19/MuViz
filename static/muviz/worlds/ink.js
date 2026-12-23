import { LIB, FULL } from '../gl.js';
// Ink: a real fluid. The melody paints with a moving brush, kicks push from below, and the paint keeps flowing after the note ends.
const H = LIB + 'in vec2 uv;out vec4 o;uniform sampler2D uV,uP,uD;uniform vec2 uPx;uniform float uK,uFade;';
const ADVECT = H + `void main(){vec2 v=texture(uV,uv).xy;vec2 c=uv-uDt*v*vec2(uRes.y/uRes.x,1.);o=texture(uD,c)*uFade;}`;
const CURL = H + `void main(){float l=texture(uV,uv-vec2(uPx.x,0)).y,r=texture(uV,uv+vec2(uPx.x,0)).y,b=texture(uV,uv-vec2(0,uPx.y)).x,t=texture(uV,uv+vec2(0,uPx.y)).x;o=vec4(.5*(r-l-t+b),0,0,1);}`;
const FORCE = H + `uniform vec4 uS[5];uniform vec2 uF[5];void main(){vec2 v=texture(uV,uv).xy;float l=abs(texture(uP,uv-vec2(uPx.x,0)).x),r=abs(texture(uP,uv+vec2(uPx.x,0)).x),b=abs(texture(uP,uv-vec2(0,uPx.y)).x),t=abs(texture(uP,uv+vec2(0,uPx.y)).x),c=texture(uP,uv).x;
vec2 f=vec2(t-b,l-r);f/=length(f)+1e-4;v+=f*c*(9.+16.*uSlow)*uDt;vec2 q=vec2(uv.x*uRes.x/uRes.y,uv.y);for(int i=0;i<5;i++){vec2 d=q-uS[i].xy;v+=uF[i]*exp(-dot(d,d)/uS[i].z);}
v+=(vec2(n2(q*2.3+uTime*.1),n2(q*2.3+40.-uTime*.1))-.5)*uDt*.55;vec2 e=smoothstep(vec2(0.),vec2(.03),uv)*smoothstep(vec2(0.),vec2(.03),1.-uv);o=vec4(clamp(v,-3.,3.)*e.x*e.y,0,1);}`;
const DIV = H + `void main(){float l=texture(uV,uv-vec2(uPx.x,0)).x,r=texture(uV,uv+vec2(uPx.x,0)).x,b=texture(uV,uv-vec2(0,uPx.y)).y,t=texture(uV,uv+vec2(0,uPx.y)).y;o=vec4(.5*(r-l+t-b),0,0,1);}`;
const PRESS = H + `void main(){float l=texture(uP,uv-vec2(uPx.x,0)).x,r=texture(uP,uv+vec2(uPx.x,0)).x,b=texture(uP,uv-vec2(0,uPx.y)).x,t=texture(uP,uv+vec2(0,uPx.y)).x;o=vec4((l+r+b+t-texture(uD,uv).x)*.25,0,0,1);}`;
const GRAD = H + `void main(){float l=texture(uP,uv-vec2(uPx.x,0)).x,r=texture(uP,uv+vec2(uPx.x,0)).x,b=texture(uP,uv-vec2(0,uPx.y)).x,t=texture(uP,uv+vec2(0,uPx.y)).x;o=vec4((texture(uV,uv).xy-.5*vec2(r-l,t-b))*uFade,0,1);}`;
const DYE = H + `uniform vec4 uS[5];uniform vec4 uC[5];void main(){vec4 d=texture(uD,uv);vec2 q=vec2(uv.x*uRes.x/uRes.y,uv.y);for(int i=0;i<5;i++){vec2 e=q-uS[i].xy;float g=exp(-dot(e,e)/uS[i].w)*uC[i].w;d=mix(d,vec4(uC[i].xyz,1.),clamp(g,0.,1.));}o=d;}`;
const FILL = H + `void main(){vec2 p=(uv*2.-1.)*vec2(uRes.x/uRes.y,1.);float n=fbm(p*.9+uSeed*20.),m=fbm(p*1.7+n*3.);o=vec4(mix(mix(night,body,smoothstep(.2,.6,n)),mix(tone,spice,smoothstep(.5,.75,n)),smoothstep(.42,.6,m))*(.5+m*.8),1.);}`;
const SHOW = H + `void main(){vec2 c=(uv-.5)*.9+.5;if(uShot==1)c=(uv-.5)*.55+.5+.1*vec2(sin(uTime*.11),cos(uTime*.09));if(uShot==2)c=(uv-.5)*rot(0.)*.78+.5;vec4 d=texture(uD,c);vec2 e=1.2/vec2(textureSize(uD,0));
float h=dot(d.rgb,vec3(.4))+d.a*.5,hx=dot(texture(uD,c+vec2(e.x,0)).rgb,vec3(.4))+texture(uD,c+vec2(e.x,0)).a*.5,hy=dot(texture(uD,c+vec2(0,e.y)).rgb,vec3(.4))+texture(uD,c+vec2(0,e.y)).a*.5;
vec3 n=normalize(vec3(h-hx,h-hy,.10));vec2 p=(uv*2.-1.)*vec2(uRes.x/uRes.y,1.);vec3 L=normalize(vec3(.5*sin(uTime*.2),.7,.75));float df=max(dot(n,L),0.),sp=pow(max(dot(reflect(vec3(0,0,-1),n),L),0.),34.);
float m=fbm(p*.8+uTime*.02+uFlow*.05);vec3 bg=mix(night*.7,body*.5,m)*(.35+.5*uSlow);vec3 col=mix(bg,d.rgb*(.30+.95*df),smoothstep(.02,.35,d.a));
col+=light*sp*smoothstep(.05,.5,d.a)*(.35+.9*uHat+.4*uSnare);col+=d.rgb*d.rgb*(uKick*.9+uDrop*.8);col+=mix(tone,light,.5)*uTension*uTension*exp(-dot(p,p))*1.4;o=vec4(col,1.);}`;
export default {
  shots: 3, energy: [0, .9], likes: { pace: -0.3, calm: .5, voice: 1.3, major: .3 },
  make: (g, E) => {
    const P = { advect: ADVECT, curl: CURL, force: FORCE, div: DIV, press: PRESS, grad: GRAD, dye: DYE, fill: FILL, show: SHOW }, prog = {}; for (const k in P) prog[k] = g.program(P[k], FULL);
    let v, v2, p, p2, dv, cu, d, d2, asp = 0, brush = [.5, .5], last = [.5, .5], pal = null, primed = 0;
    const setup = a => {
      if (Math.abs(a - asp) < .02) return; [v, v2, p, p2, dv, cu, d, d2].forEach(t => g.free(t)); asp = a; const sz = (n) => a >= 1 ? [Math.round(n * a), n] : [n, Math.round(n / a)]; const s = sz(120), q = sz(420);
      v = g.target(...s); v2 = g.target(...s); p = g.target(...s); p2 = g.target(...s); dv = g.target(...s); cu = g.target(...s); d = g.target(...q); d2 = g.target(...q); primed = 0;
    };
    const pass = (pr, to, vals, tex) => { g.to(to); g.use(pr, vals); E.bindData(); let i = 4; for (const k in tex) g.tex(i++, k, tex[k]); g.fill(); };
    const step = (f, dt, u) => {
      setup(u.uRes[0] / u.uRes[1]); dt = Math.min(dt, .034); if (dt <= 0) return; g.add(false); const px = [1 / v.w, 1 / v.h], base = { ...u, uDt: dt, uPx: px }, a = asp; pal = u.uPal;
      const col = i => Array.from(pal.slice(i * 3, i * 3 + 3)), mixc = (x, y, t) => x.map((c, i) => c + (y[i] - c) * t);
      // The voice's brush: height follows the melody, sideways it wanders.
      const T = f.t, tx = a * (.5 + .36 * Math.sin(T * .43 + u.uSeed * 9) + .1 * Math.sin(T * 1.3)), ty = .16 + .68 * f.melody + .05 * Math.sin(T * 2.1); const k = 1 - Math.exp(-dt * 7); brush = [brush[0] + (tx - brush[0]) * k, brush[1] + (ty - brush[1]) * k];
      const bv = [(brush[0] - last[0]) / dt, (brush[1] - last[1]) / dt]; last = brush.slice(); const b = Math.floor(f.beat), rnd = n => { const x = Math.sin(n * 127.1 + u.uSeed * 311) * 43758.5; return x - Math.floor(x); }, ph = Math.floor(f.beat / 2);
      const kx = a * (.12 + .76 * rnd(b)), ky = .1 + .5 * rnd(b + 9), ang = rnd(b + 5) * 2.4 + .37, kp = f.kick * f.kick * dt * 9, sn = f.snare * dt * 7, sx = a * rnd(b + 40), sy = .35 + .6 * rnd(b + 41);
      const orb = T * .37 + u.uSeed * 6, ox = a * (.5 + .33 * Math.cos(orb)), oy = .5 + .3 * Math.sin(orb * 1.3), burst = Math.exp(-f.sinceDrop * 4) * dt * 26;
      const S = [brush[0], brush[1], .0035 + .004 * f.voice, .0012 + .0022 * f.voice, kx, ky, .012, .0045 + .006 * f.kick, sx, sy, .006, .0016, ox, oy, .02, .0035 + .003 * f.slow, a * .5, .5, .06 + burst * .1, .02];
      const F = [bv[0] * .22 * (.25 + f.voice), bv[1] * .22 * (.25 + f.voice), Math.cos(ang) * kp, Math.sin(ang) * kp, -Math.cos(ang) * sn, -Math.abs(Math.sin(ang * 3)) * sn, -Math.sin(orb) * dt * (1.2 + 3 * f.slow), Math.cos(orb * 1.3) * dt * (1.2 + 3 * f.slow), burst * Math.cos(T * 9), burst * Math.sin(T * 9)];
      const C = [...mixc(col(3), col(4), .1 + .3 * f.melody), f.voice * dt * 16, ...[col(1), col(2), col(0), col(3), col(1).map(x => x * .5), col(2)][((ph % 6) + 6) % 6], f.kick * dt * 13, ...mixc(col(3), col(4), .35), f.snare * dt * 9, ...mixc(col(2), col(1), .5 + .5 * Math.sin(T * .5)), (.15 + f.slow) * dt * 5, ...col(3).map(x => x * 1.5), burst * .5];
      const arr = (pr, vals) => { g.use(pr); const gl = g.gl; for (const n in vals) { const l = g.loc(n + '[0]'); if (l) (n === 'uF' ? gl.uniform2fv(l, vals[n]) : gl.uniform4fv(l, vals[n])); } };
      pass(prog.advect, v2, { ...base, uFade: Math.exp(-dt * .32) }, { uV: v, uD: v }); [v, v2] = [v2, v]; pass(prog.curl, cu, base, { uV: v });
      arr(prog.force, { uS: S, uF: F }); pass(prog.force, v2, base, { uV: v, uP: cu }); [v, v2] = [v2, v]; pass(prog.div, dv, base, { uV: v });
      for (let i = 0; i < 14; i++) { pass(prog.press, p2, base, { uP: p, uD: dv }); [p, p2] = [p2, p]; } pass(prog.grad, v2, { ...base, uFade: 1 }, { uV: v, uP: p }); [v, v2] = [v2, v];
      pass(prog.advect, d2, { ...base, uFade: Math.exp(-dt * (.03 + .05 * f.slow)) }, { uV: v, uD: d }); [d, d2] = [d2, d]; arr(prog.dye, { uS: S, uC: C }); pass(prog.dye, d2, base, { uD: d }); [d, d2] = [d2, d];
    };
    return { programs: Object.values(prog), look: { bloom: .08 }, step(f, dt, u) { if (!primed) { setup(u.uRes[0] / u.uRes[1]); primed = 1; pass(prog.fill, d, u, {}); for (let i = 0; i < 50; i++) step({ ...f, t: f.t - (50 - i) / 30, beat: f.beat - (50 - i) / 18, kick: i % 14 < 3 ? .8 : .1, voice: .7, melody: .5 + .4 * Math.sin(i * .2), slow: Math.max(.5, f.slow), sinceDrop: 99 }, 1 / 30, u); } step(f, dt, u); }, draw(t, f, u) { setup(u.uRes[0] / u.uRes[1]); g.add(false); pass(prog.show, t, u, { uD: d, uV: v }); } };
  }
};
