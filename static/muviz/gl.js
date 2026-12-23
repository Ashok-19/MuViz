// A small WebGL2 toolkit: programs, float targets and the shared shader vocabulary every world is written in.
export const FULL = `#version 300 es
out vec2 uv;void main(){vec2 q=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=q;gl_Position=vec4(q*2.-1.,0.,1.);}`;

export const UNIFORMS = `
uniform vec2 uRes;uniform float uTime,uDt,uFlow,uLevel,uSlow,uLow,uKick,uSnare,uHat,uVoice,uMelody,uAir,uTension,uBeat,uBeatPhase,uBar,uBarPhase,uDrop,uSinceDrop,uEnergy,uLife,uShotT,uSeed,uFrac,uFit;
uniform int uShot;uniform vec3 uPal[5];
uniform sampler2D uNoise,uBands,uLines,uNow;`;

export const LIB = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
${UNIFORMS}
#define PI 3.14159265
#define TAU 6.2831853
#define night uPal[0]
#define body uPal[1]
#define tone uPal[2]
#define spice uPal[3]
#define light uPal[4]
float sat(float x){return clamp(x,0.,1.);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 h13(float p){vec3 q=fract(vec3(p)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
float n2(vec2 x){vec2 i=floor(x),f=x-i;f=f*f*f*(f*(f*6.-15.)+10.);return textureLod(uNoise,(i+f+.5)/256.,0.).x;}
// Same noise with exact blending, for anything whose slope is visible: GPUs only filter textures to 1/256 of a texel.
float N2(vec2 x){vec2 i=floor(x),f=x-i;f=f*f*f*(f*(f*6.-15.)+10.);ivec2 a=ivec2(i)&255,b=(a+1)&255;return mix(mix(texelFetch(uNoise,a,0).x,texelFetch(uNoise,ivec2(b.x,a.y),0).x,f.x),mix(texelFetch(uNoise,ivec2(a.x,b.y),0).x,texelFetch(uNoise,b,0).x,f.x),f.y);}
float n3(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 u=(i.xy+vec2(37.,239.)*i.z)+f.xy;vec2 r=textureLod(uNoise,(u+.5)/256.,0.).yx;return mix(r.x,r.y,f.z);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*n2(p);p=m*p+3.1;a*=.5;}return v;}
float fbm3(vec3 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n3(p);p=p*2.03+vec3(3.1,1.7,5.3);a*=.5;}return v;}
// Five colours as one ramp, dark to light.
vec3 pal(float t){t=sat(t)*4.;return t<1.?mix(uPal[0],uPal[1],t):t<2.?mix(uPal[1],uPal[2],t-1.):t<3.?mix(uPal[2],uPal[3],t-2.):mix(uPal[3],uPal[4],t-3.);}
// Only the colourful middle of the ramp, going round without a seam.
vec3 hue(float t){t=fract(t)*3.;return t<1.?mix(uPal[1],uPal[2],smoothstep(0.,1.,t)):t<2.?mix(uPal[2],uPal[3],smoothstep(0.,1.,t-1.)):mix(uPal[3],uPal[1],smoothstep(0.,1.,t-2.));}
float band(float x){return textureLod(uNow,vec2(sat(x)*.96+.02,.5),0.).x;}
// The spectrum s seconds from now: negative is the past, positive is what is about to be heard.
float ahead(float x,float s){return textureLod(uBands,vec2(sat(x)*.96+.02,(clamp(s,-3.9,8.6)*20.+80.5+uFrac)/256.),0.).x*1.2;}
float curve(int k,float s){return texelFetch(uLines,ivec2(int(clamp(s,-3.9,8.6)*20.+80.+uFrac),k),0).x;}
float line(int k,float s){float x=clamp(s,-3.9,8.6)*20.+80.+uFrac,i=floor(x);return mix(texelFetch(uLines,ivec2(int(i),k),0).x,texelFetch(uLines,ivec2(int(i)+1,k),0).x,x-i);}
`;

export function linear(hex) { const v = parseInt(hex.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255].map(c => { c /= 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }); }

export class GL {
  constructor(gl, full = FULL) {
    this.full = full;
    this.gl = gl; this.float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    this.par = gl.getExtension('KHR_parallel_shader_compile'); this.vao = gl.createVertexArray(); this.vs = {}; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.noise = this.makeNoise(); this.errors = [];
  }
  shader(type, src) { const g = this.gl, s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); return s; }
  // Compiling starts now and finishes in the background; ready() says when it can be used.
  program(frag, vert = this.full, feedback) {
    const g = this.gl, p = g.createProgram(), v = this.vs[vert] || (this.vs[vert] = this.shader(g.VERTEX_SHADER, vert)), f = this.shader(g.FRAGMENT_SHADER, frag);
    g.attachShader(p, v); g.attachShader(p, f); if (feedback) g.transformFeedbackVaryings(p, feedback, g.INTERLEAVED_ATTRIBS); g.linkProgram(p); return { p, v, f, u: {}, state: 0 };
  }
  ready(o, wait) {
    if (o.state) return o.state > 0; const g = this.gl;
    if (!wait && this.par && !g.getProgramParameter(o.p, this.par.COMPLETION_STATUS_KHR)) return false;
    if (!g.getProgramParameter(o.p, g.LINK_STATUS)) { const e = g.getShaderInfoLog(o.f) || g.getShaderInfoLog(o.v) || g.getProgramInfoLog(o.p) || 'link failed'; this.errors.push(e); console.error('MuViz shader:', e); o.state = -1; return false; }
    o.state = 1; return true;
  }
  use(o, vals) { this.gl.useProgram(o.p); this.cur = o; if (vals) this.set(vals); }
  loc(n) { const o = this.cur; return n in o.u ? o.u[n] : (o.u[n] = this.gl.getUniformLocation(o.p, n)); }
  set(vals) {
    const g = this.gl; for (const n in vals) {
      const l = this.loc(n), v = vals[n]; if (!l) continue;
      if (typeof v === 'number') g.uniform1f(l, v); else if (v.int !== undefined) g.uniform1i(l, v.int); else if (v.v4) g.uniform4fv(l, v.v4); else if (v.v3) g.uniform3fv(l, v.v3); else if (v.length === 16) g.uniformMatrix4fv(l, false, v); else if (v.length === 2) g.uniform2fv(l, v); else if (v.length === 3) g.uniform3fv(l, v); else if (v.length === 4) g.uniform4fv(l, v); else if (v.length === 15) g.uniform3fv(l, v);
    }
  }
  tex(unit, name, t) { const g = this.gl, l = this.loc(name); if (!l) return; g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, t.tex || t); g.uniform1i(l, unit); }
  texture(w, h, internal, format, type, data, { filter = 'LINEAR', wrap = 'CLAMP_TO_EDGE' } = {}) {
    const g = this.gl, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g[internal], w, h, 0, g[format], g[type], data);
    for (const k of ['MIN', 'MAG']) g.texParameteri(g.TEXTURE_2D, g[`TEXTURE_${k}_FILTER`], g[filter]); for (const k of ['S', 'T']) g.texParameteri(g.TEXTURE_2D, g[`TEXTURE_WRAP_${k}`], g[wrap]); return t;
  }
  target(w, h, opt) {
    const g = this.gl; w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    const tex = this.float ? this.texture(w, h, 'RGBA16F', 'RGBA', 'HALF_FLOAT', null, opt) : this.texture(w, h, 'RGBA8', 'RGBA', 'UNSIGNED_BYTE', null, opt), fb = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT); return { tex, fb, w, h };
  }
  free(t) { if (!t) return; this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fb); }
  to(t) { const g = this.gl; g.bindFramebuffer(g.FRAMEBUFFER, t ? t.fb : null); g.viewport(0, 0, t ? t.w : g.drawingBufferWidth, t ? t.h : g.drawingBufferHeight); }
  clear() { const g = this.gl; g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT); }
  fill() { const g = this.gl; g.bindVertexArray(this.vao); g.drawArrays(g.TRIANGLES, 0, 3); }
  add(on) { const g = this.gl; if (on) { g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); } else g.disable(g.BLEND); }
  // One 256 px tile whose second channel is the first shifted by (37, 239): two depth slices of 3D noise in one read.
  makeNoise() {
    let s = 1234567; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, a = new Uint8Array(65536).map(() => r() * 256), d = new Uint8Array(65536 * 4);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4; d[i] = a[y * 256 + x]; d[i + 1] = a[((y + 256 - 239) & 255) * 256 + ((x + 256 - 37) & 255)]; d[i + 2] = r() * 256; d[i + 3] = r() * 256; }
    // channel order: .y = slice z, .x = slice z+1 when sampled at z
    return this.texture(256, 256, 'RGBA8', 'RGBA', 'UNSIGNED_BYTE', d, { wrap: 'REPEAT' });
  }
}
