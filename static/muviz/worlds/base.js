import { LIB } from '../gl.js';
/** A world made of one full-screen shader. src defines vec3 world(vec2 p), with p.y in -1..1. */
export function shaderWorld(src, look) {
  return (g, E) => {
    const prog = g.program(LIB + `out vec4 o;` + src + `\nvoid main(){vec2 p=(gl_FragCoord.xy*2.-uRes)/uRes.y*uFit;vec3 c=world(p);o=vec4(clamp(c,0.,40.),1.);}`);
    return { programs: [prog], look, draw(t, f, u) { g.add(false); g.to(t); g.use(prog, u); E.bindData(); g.fill(); } };
  };
}
