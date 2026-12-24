// The shaders. One set draws every world: what makes worlds differ is the forms, the light, the matter and the camera they are given.
export const FULL = `#version 300 es
out vec2 uv;void main(){vec2 q=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=q;gl_Position=vec4(q*2.-1.,0.,1.);}`;
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DShadow;
uniform mat4 uVP,uSVP;uniform vec3 uCam,uR,uU,uF,uSunD,uSunC,uZen,uHor,uGnd,uCloudC,uC1,uC2,uGlow,uGlow2,uInk;
uniform vec4 uSky,uSky2,uMat1,uMat2,uFogP,uMat3;uniform vec2 uRes,uLens;uniform float uT,uKick,uSnare,uVoice,uLevel,uLow,uFrac,uFrame,uStory,uOrtho,uShadowOn,uFlat,uMirrorY,uMel;
uniform sampler2D uNoise,uLines,uBands;
#define TAU 6.2831853
float sat(float x){return clamp(x,0.,1.);}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h13(float p){vec3 q=fract(vec3(p)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
float n2(vec2 x){vec2 i=floor(x),f=x-i;f=f*f*(3.-2.*f);return textureLod(uNoise,(i+f+.5)/256.,0.).x;}
float n3(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 u=(i.xy+vec2(37.,239.)*i.z)+f.xy;vec2 r=textureLod(uNoise,(u+.5)/256.,0.).yx;return mix(r.x,r.y,f.z);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return v;}
// The song's own curves, s seconds from now: the past travels outwards as waves, the future waits ahead.
float line(int k,float s){float x=clamp(s,-3.9,8.6)*20.+80.+uFrac,i=floor(x);return mix(texelFetch(uLines,ivec2(int(i),k),0).x,texelFetch(uLines,ivec2(int(i)+1,k),0).x,x-i);}
float heard(float x,float s){return textureLod(uBands,vec2(sat(x)*.96+.02,(clamp(s,-3.9,8.6)*20.+80.5+uFrac)/256.),0.).x*1.2;}
vec3 turn(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
// uSky: exponent of the gradient, sun size, sun glow, clouds. uSky2: stars, bands, studio lights, cloud stretch.
vec3 sky(vec3 d,float b){float y=d.y;vec3 c=mix(uHor,uZen,pow(sat(y),mix(uSky.x,1.,b*.5)));c=mix(c,uGnd,smoothstep(0.,-.5-b*.4,y));float s=max(dot(d,uSunD),0.);
c+=uSunC*uSky.z*(.035*pow(s,mix(6.,3.,b))+.12*pow(s,mix(60.,10.,b)));
if(b<.6){float e=max(0.,1.-b*1.7);if(uSky.w>.01&&y>-.02){vec2 p=d.xz/(y+.22)*vec2(1.,uSky2.w);float n=fbm(p*1.6+uT*.012);n=smoothstep(.42,.8,n)*smoothstep(-.02,.2,y);c=mix(c,uCloudC*(.55+.9*n)+uSunC*pow(s,9.)*.25,n*uSky.w*e);}
if(uSky2.y>.01){float k=y*uSky2.y*22.;c=mix(c,mix(uHor,uGlow,.6),e*.75*smoothstep(.5-.02,.5+.02,abs(fract(k)-.5)*2.)*step(0.,y));}
if(uSky2.x>.01&&y>0.){vec3 q=d*170.;vec3 i=floor(q);float r=h21(i.xy+i.z*71.);c+=uSky2.x*e*step(.9965,r)*smoothstep(.55,.0,length(fract(q)-.5))*(.6+.6*sin(uT*2.+r*900.))*mix(vec3(1),uGlow,.3)*2.*sat(y*4.);}
float disc=smoothstep(cos(uSky.y),cos(uSky.y*.965),dot(d,uSunD));c=mix(c,uSunC*1.4,disc*e*step(.001,uSky.y));}
return c;}
// Long soft lamps, as in a photographer's studio. Only polished things see them: they are what makes such things readable.
vec3 studio(vec3 d,float b){float a=atan(d.z,d.x);float k=smoothstep(.45-b*.5,.8+b*.4,sin(a*2.+1.))*smoothstep(-.25,.2,d.y)*smoothstep(1.,.55,d.y)+smoothstep(.75-b*.4,.95,d.y)*.8;return uSky2.z*(uSunC*.5+uCloudC*.6)*k;}
vec3 fogged(vec3 c,vec3 v,float dist){float h=max(0.,uCam.y+v.y*dist*.5+uFogP.w);float f=1.-exp(-dist*uFogP.x*mix(1.,exp(-h*uFogP.y),step(.001,uFogP.y)));vec3 a=mix(sky(vec3(v.x,max(v.y,.0)*.6+.02,v.z),.8),uHor,.35);return mix(c,a,sat(f)*uFogP.z);}
`;
const SHADE = `
uniform sampler2DShadow uShadow;uniform sampler2D uMir;
uniform float uNudge,uAmb;uniform vec3 uKickD,uKickC;
float shade(vec3 w,float nl){if(uShadowOn<.5)return 1.;vec4 q=uSVP*vec4(w,1.);vec3 p=q.xyz*.5+.5;if(any(lessThan(p,vec3(.01)))||any(greaterThan(p,vec3(.99))))return 1.;p.z-=.0016+.004*(1.-nl);float a=h21(gl_FragCoord.xy+uFrame)*6.283,s=0.;vec2 r=vec2(cos(a),sin(a))*1.6/1024.;s+=texture(uShadow,vec3(p.xy+r,p.z));s+=texture(uShadow,vec3(p.xy-r,p.z));s+=texture(uShadow,vec3(p.xy+vec2(-r.y,r.x)*.6,p.z));s+=texture(uShadow,vec3(p.xy+vec2(r.y,-r.x)*.6,p.z));return s*.25;}
// uMat1: metal, gloss, skin, facet. uMat2: veins, contour lines, rainbow, grain. uMat3: scale of pattern, rim light, two-tone, wetness.
vec3 matter(vec3 w,vec3 p,vec3 N,float ao,float thin,float ord,vec4 ip,vec3 V,float dist){vec3 N0=N;
if(uMat1.w>.01){vec3 f=cross(dFdx(w),dFdy(w));f=normalize(f+1e-9);if(dot(f,N)<0.)f=-f;N=normalize(mix(N,f,uMat1.w));}
float q=uMat3.x,gn=0.;if(uMat2.w>.01){vec3 g=(p.xyz*.77+p.yzx*.49-p.zxy*.41)*q*7.;float e=.3;gn=n3(g)-.5;vec3 d=vec3(n3(g+vec3(e,0,0)),n3(g+vec3(0,e,0)),n3(g+vec3(0,0,e)))-.5-gn;float gf=smoothstep(60.,8.,dist);N=normalize(N-(d-N*dot(d,N))*uMat2.w*2.2*gf);}
if(dot(N,V)<0.)N=normalize(N-V*dot(N,V)*1.02);
vec3 L=uSunD;float nl=dot(N,L),nv=sat(dot(N,V)),sh=shade(w+N0*uNudge*(1.6-sat(nl)),sat(nl));float hue=ip.y;vec3 base=mix(uC1,uC2,sat(hue+uMat3.z*(ao-.6)*1.3));base*=1.+gn*uMat2.w*1.4;
float wrap=uMat1.z*.45,dif=sat((nl+wrap)/(1.+wrap))*mix(sh,1.,uMat1.z*.25);
if(uFlat>.01){float st=floor((dif*.85+ao*.25)*3.)/3.;dif=mix(dif,st,uFlat);}
vec3 amb=sky(N*vec3(1.,.9,1.),1.)*ao*ao*uAmb;float kd=sat(dot(N,uKickD)*.95+.05);if(uFlat>.01)kd=mix(kd,floor(kd*2.+.4)*.5,uFlat);vec3 c=base*(uSunC*dif+amb*mix(1.,1.15,uFlat)+uKickC*kd*kd*ao);
float vary=dot(fwidth(N),vec3(1));float rough=sqrt(sat(pow(mix(.75,.08,uMat1.y),2.)+min(.35,vary*vary*.5)));vec3 R=reflect(-V,N),H=normalize(L+V);float fr=pow(1.-nv,5.);vec3 F0=mix(vec3(.045),base*1.25+.08,uMat1.x);
if(uMat1.x+uMat1.y>.02&&uFlat<.9){vec3 env=(sky(R,rough)*(.55+.65*sh)*(uAmb>.7?.4:1.)+studio(R,rough))*mix(ao*ao,1.,.25);float a=rough*rough,nh=sat(dot(N,H)),dd=nh*nh*(a*a-1.)+1.,D=a*a/(3.14*dd*dd+1e-5);vec3 F=F0+(1.-F0)*fr*mix(.35,1.,uMat1.y);vec3 HK=normalize(uKickD+V);float nk=sat(dot(N,HK)),dk=nk*nk*(a*a-1.)+1.;vec3 sp=env*F+uKickC*F*min(a*a/(3.14*dk*dk+1e-5)*.3,14.)*sat(dot(N,uKickD))+uSunC*F*min(D*.25,18.)*sat(nl)*sh;c=mix(c*(1.-uMat1.x),c*(1.-uMat1.x)+sp,sat(uMat1.y+uMat1.x));}
if(uMat1.z>.01){float t=(1.-thin);c+=mix(base,uGlow,.35)*uSunC*uMat1.z*(pow(sat(dot(-V,L)),4.)*.9+.25*sat(-nl))*(.12+t);}
if(uMat2.z>.01){vec3 ir=.5+.5*cos(TAU*(nv*1.6+gn*.4+ord*.6+vec3(0.,.33,.67))+uT*.1);ir=mix(vec3(dot(ir,vec3(.33))),ir,.75);c+=ir*mix(uGlow,vec3(1),.5)*uMat2.z*ao*(.05+.95*pow(1.-nv,1.7))*(.25+.6*dot(uSunC,vec3(.33))+.4*length(uHor));}
c+=(uSunC*.35+uHor)*uMat3.y*pow(1.-nv,4.)*ao*sat(.5-dot(N,V)*0.+.5*dot(-V,L))*.9;
float wave=line(2,-(ord*.9+length(p)*.25));
if(uMat2.x>.01){vec3 g=p*q*2.2;float v=abs(n3(g+n3(g*2.1)*.6)-.5);float th=.018+.05*wave;float k=smoothstep(th+fwidth(v)*1.2,th*.3,v);c+=mix(uGlow,uGlow2,sat(n3(g*.5)*2.-.6))*k*uMat2.x*(.25+3.2*wave+1.5*uVoice*uVoice);c*=1.-.0*k;}
if(uMat2.y>.01){float z=mix(p.y,n3(p*1.7)*1.4,step(.5,fract(uMat3.x*7.)))*q*13.;float f=fwidth(z)+1e-4,k=smoothstep(f*1.4,f*.4,abs(fract(z)-.5))*smoothstep(1.3,.5,f);c=mix(c,uInk,k*uMat2.y);}
c+=mix(uGlow,uGlow2,step(.8,fract(ip.z*7.3)))*ip.x*(.25+.75*pow(1.-nv,1.3)+.25*ao);
return c;}
`;
export const SOLID_V = HEAD + `layout(location=0)in vec4 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aE;layout(location=3)in vec4 iA;layout(location=4)in vec4 iQ;layout(location=5)in vec4 iP;uniform float uDepthOnly,uWave;uniform vec4 uSway;out vec3 vW,vP,vN;out vec4 vE,vI;
void main(){vec3 p=aP.xyz*1.2,n=aN.xyz;vE=aE;vI=iP;vP=p;
if(uWave>.001){float a=sin(p.x*2.3+uT*1.7+iP.z*9.)*.5+sin(p.y*3.1-uT*1.3+p.x*1.1)*.5+sin(p.x*5.7+p.y*2.+uT*2.6)*.22;p.z+=a*uWave*(.35+.65*aE.z);n=normalize(n+vec3(-cos(p.x*2.3+uT*1.7+iP.z*9.)*1.1,-cos(p.y*3.1-uT*1.3)*1.2,0.)*uWave*1.4);}
vec3 w=turn(iQ,p*iA.w)+iA.xyz;n=turn(iQ,n);
w.xz+=uSway.xy*sin(uT*uSway.z+iP.z*6.28+w.y*.4)*max(0.,p.y+1.)*iA.w*.5;
if(uMirrorY>.5)w.y=-w.y,n.y=-n.y;vW=w;vN=n;gl_Position=(uDepthOnly>.5?uSVP:uVP)*vec4(w-(uDepthOnly>.5?vec3(0):uCam),1.);}`;
export const SOLID = HEAD + SHADE + `in vec3 vW,vP,vN;in vec4 vE,vI;out vec4 o;uniform float uDissolve;void main(){if(uMirrorY>.5&&vW.y>0.02)discard;float g=0.;if(uDissolve>.001){float n=n3(vP*4.)*.7+n3(vP*11.)*.3;if(n<uDissolve)discard;g=smoothstep(.08,.0,n-uDissolve);}vec3 d=vW-uCam;float l=length(d);vec3 V=-d/l;if(uOrtho>.5)V=-uF;vec3 N=normalize(vN);vec3 c=matter(vec3(vW.x,uMirrorY>.5?-vW.y:vW.y,vW.z),vP,uMirrorY>.5?N*vec3(1,1,1):N,vE.x,vE.y,vE.z,vI,V,l);c+=uGlow*g*3.;o=vec4(min(fogged(c,-V,l),vec3(40.)),l);}`;
export const DEPTH = `#version 300 es
precision lowp float;out vec4 o;void main(){o=vec4(1);}`;
/** The same form as a cloud of points: it can breathe, scatter, and gather again. */
export const DUST_V = HEAD + `layout(location=0)in vec4 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aE;layout(location=3)in vec4 iA;layout(location=4)in vec4 iQ;layout(location=5)in vec4 iP;uniform vec4 uDust;uniform float uCount;out vec4 vC;
void main(){float id=float(gl_VertexID)+iP.z*977.;vec3 r=h13(id),p=aP.xyz*1.2,n=aN.xyz;float rad=length(p),wv=line(2,-rad*.45),vo=line(5,-rad*.7);
p+=(r-.5)*uDust.w;p+=n*(.10*wv*r.x+.05*vo*r.y);
// uDust: size, scatter, swirl
vec3 q=p*1.6+r*.4;vec3 fl=vec3(n3(q+vec3(0.,uT*.11,0.)),n3(q+vec3(31.,0.,uT*.13)),n3(q+vec3(uT*.09,57.,0.)))-.5;p+=fl*uDust.z*(.4+1.2*r.z);float sc=uDust.y*pow(r.x,1.6);p+=normalize(p+fl*1.2+1e-4)*sc*(1.+2.*r.y)+vec3(0.,sc*.6*r.z,0.);
vec3 w=turn(iQ,p*iA.w)+iA.xyz,N=turn(iQ,n);vec3 d=w-uCam;float l=length(d);gl_Position=uVP*vec4(d,1.);float s=uDust.x*iA.w*(.35+1.3*r.y*r.y)*uRes.y/(uLens.y*mix(gl_Position.w,1.,uOrtho))*.5;float face=.5+.5*dot(N,uSunD);vec3 c=mix(uC1,uC2,sat(iP.y+uMat3.z*(r.z-.5)))*(uSunC*face*face+sky(N,1.)*.5)*(.3+.7*aE.x);c+=mix(uGlow,uGlow2,step(.75,r.x))*(iP.x*.6+pow(r.z,14.)*(.8+4.*uVoice)+2.2*wv*pow(r.y,5.));c*=3.4;float a=min(1.,s);gl_PointSize=clamp(s,1.,uRes.y*.05);vC=vec4(fogged(c,d/l,l),a);if(aE.x<0.)gl_Position=vec4(2.,2.,2.,1.);}`;
export const DUST = `#version 300 es
precision highp float;in vec4 vC;out vec4 o;uniform float uAdd;void main(){vec2 q=gl_PointCoord-.5;float a=smoothstep(.5,.15,length(q))*vC.a;o=vec4(vC.rgb*a,a*uAdd);}`;
/** Ground: still water, polished floor, dunes, hills, or the terraces of a map. */
export const GROUND_V = HEAD + `uniform sampler2D uLand;uniform vec4 uGr;out vec3 vW,vN;void main(){int n=int(uGr.x),c=gl_VertexID/6,k=gl_VertexID%6;ivec2 g=ivec2(c%n,c/n)+ivec2((k==1||k==2||k==4)?1:0,(k==2||k==4||k==5)?1:0);vec2 a=vec2(g)/float(n)*2.-1.;float m=max(abs(a.x),abs(a.y));a*=mix(.25,1.,m*m);vec2 w=a*uGr.y;vec2 u=w/uGr.z*.5+.5;float h=textureLod(uLand,u,0.).x;float e=1./128.;vec3 nn=normalize(vec3(textureLod(uLand,u-vec2(e,0),0.).x-textureLod(uLand,u+vec2(e,0),0.).x,4.*uGr.z/128.,textureLod(uLand,u-vec2(0,e),0.).x-textureLod(uLand,u+vec2(0,e),0.).x));vW=vec3(w.x,h,w.y);vN=nn;gl_Position=uVP*vec4(vW-uCam,1.);}`;
export const GROUND = HEAD + SHADE + `in vec3 vW,vN;out vec4 o;uniform vec4 uGr2;uniform float uWater;uniform vec3 uGc;void main(){vec3 d=vW-uCam;float l=length(d);vec3 V=-d/l,N=normalize(vN),c;if(uOrtho>.5)V=-uF;
// uGr2: mirror, ripple, tiles, pattern scale
float r=length(vW.xz),ring=line(2,-r*.14)-line(2,-r*.14-.06);if(uGr2.x>.01){vec2 q=vW.xz*uGr2.w;float e=.2;vec2 g=vec2(n2(q+vec2(uT*.4,e))-n2(q+vec2(uT*.4,-e)),n2(q+vec2(e,-uT*.3))-n2(q-vec2(e,uT*.3)));g+=.5*(vec2(n2(q*3.1+uT*.9+e),n2(q*3.1-uT*.8))-.5);vec3 M=normalize(vec3(g.x*uGr2.y+vW.x/max(r,1.)*ring*uGr2.y*2.,1.,g.y*uGr2.y+vW.z/max(r,1.)*ring*uGr2.y*2.));N=normalize(mix(N,M,.9));
vec2 s=gl_FragCoord.xy/uRes+N.xz*vec2(.35,.55)*(.4+.6*sat(6./l));vec3 mir=textureLod(uMir,clamp(vec2(s.x,s.y),.002,.998),0.).rgb;float fr=mix(.12,1.,pow(1.-sat(dot(N,V)),mix(4.,1.4,uGr2.x)));vec3 deep=uGc*(uSunC*sat(N.y)*.35*shade(vW,1.)+sky(vec3(0,1,0),1.)*.5);c=mix(deep,mir,sat(fr*uGr2.x));vec3 H=normalize(uSunD+V);c+=uSunC*pow(sat(dot(N,H)),220.)*3.*uGr2.x;}
else{float sh=shade(vW,sat(N.y));float gn=n2(vW.xz*uGr2.w*2.)*.6+n2(vW.xz*uGr2.w*7.)*.4-.5;vec3 b=uGc*(1.+gn*.5*uMat2.w+.0);if(uGr2.z>.01){vec2 t=abs(fract(vW.xz*uGr2.w*.5)-.5);float f=fwidth(vW.x*uGr2.w*.5)+fwidth(vW.z*uGr2.w*.5)+.001;b=mix(b,uInk,uGr2.z*smoothstep(.5-.012-f,.5-.012+f*.3,max(t.x,t.y))*smoothstep(.6,.1,f));}
float dif=sat(dot(N,uSunD))*sh;if(uFlat>.01)dif=mix(dif,floor(dif*2.6+.3)/2.6,uFlat);c=b*(uSunC*dif+sky(N,1.)*.85);if(uMat2.y>.01){float z=vW.y*uMat3.x*2.4,f=fwidth(z)+1e-4;c=mix(c,uInk,smoothstep(f*1.5,f*.4,abs(fract(z)-.5))*uMat2.y*smoothstep(1.,.3,f));}
c+=uSunC*uMat3.w*pow(1.-sat(dot(N,V)),4.)*.35;}
c+=uGlow*max(0.,ring)*uGr2.y*1.6*smoothstep(60.,4.,r);o=vec4(min(fogged(c,-V,l),vec3(40.)),l);}`;
export const SKY_V = `#version 300 es
out vec2 q;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.;q=p;gl_Position=vec4(p,.999999,1.);}`;
export const SKY = HEAD + `in vec2 q;out vec4 o;void main(){vec3 d=normalize(uR*q.x*uLens.x+uU*q.y*uLens.y+uF);if(uOrtho>.5){vec2 k=q*.5;o=vec4(mix(uHor,uZen,sat(.5+k.y+(n2(gl_FragCoord.xy*.02)-.5)*.0)),400.);return;}if(uMirrorY>.5)d.y=-d.y;vec3 c=sky(d,0.);if(uFogP.x>0.)c=mix(c,mix(sky(vec3(d.x,.02,d.z),.8),uHor,.35),uFogP.z*exp(-max(d.y,0.)*mix(14.,3.,sat(uFogP.x*22.))));o=vec4(c,400.);}`;
/** The sound itself as a landscape of lines: rows, rings or a globe of them, each one a moment that has just passed. */
export const RIDGE_V = HEAD + `uniform vec4 uRd,uRd2;out float vT,vE,vS;flat out float vR;void main(){int rows=int(uRd.x),cols=int(uRd.y),row=gl_InstanceID,k=gl_VertexID;float x=float(k>>1)/float(cols-1),top=float(k&1),r=float(row)/float(rows-1);vR=r;vT=top;vS=x;float s=-r*3.8;float mid=1.-pow(abs(x*2.-1.),2.2);float fx=uRd2.w>.5?abs(x*2.-1.):x;float a=heard(fx,s);a=a*a*.8+.35*a;a*=mix(1.,mid,uRd2.z);a+=(n2(vec2(x*40.,r*31.))-.5)*.05*mid;a=max(0.,a)*uRd.w;float hh=a;vec3 p;float line=uRd2.x>0.?uRd2.x:.0;
if(uRd.z<.5){p=vec3((x-.5)*3.6,hh,(r-.25)*3.4);if(uRd2.y<.5)p.y=top<.5?-.6:hh;else p.y=hh+(top-.5)*line;}
else if(uRd.z<1.5){float t=x*TAU,R=.35+r*1.9+(uRd2.y<.5?(top<.5?-.0:0.):0.);float w=hh*.5;R+=w+(top-.5)*line*(uRd2.y<.5?.0:1.);if(uRd2.y<.5&&top<.5)R-=.12+w;p=vec3(cos(t)*R,hh*.35*(1.-r),sin(t)*R);}
else{float t=x*TAU,v=(r-.5)*3.05;float R=cos(v)*(1.+hh*.55);R+=(uRd2.y<.5&&top<.5)?-.2:(top-.5)*line;p=vec3(cos(t)*R,sin(v)*(1.+hh*.2),sin(t)*R);}
vE=a;vec3 w=p-uCam;if(uRd2.y<.5)w+=uF*.004;gl_Position=uVP*vec4(w,1.);}`;
export const RIDGE = HEAD + `uniform vec4 uRd,uRd2;in float vT,vE,vS;flat in float vR;out vec4 o;void main(){float fade=1.-.6*vR;if(uRd2.y<.5){o=vec4(mix(uHor,uC1,.0),3.);return;}vec3 c=mix(uInk,uGlow,sat(vE*1.4-.1))*(.5+1.2*vE+.8*uKick*exp(-vR*6.));o=vec4(mix(uHor,c,fade),3.);}`;
/** Weather and dust: rain, snow, sparks, petals, ash or drifting motes, from one set of numbers. */
export const PART_V = HEAD + `uniform vec4 uPa,uPb,uPc;out vec2 q;out vec4 vC;flat out float vS;void main(){int id=gl_VertexID/6,k=gl_VertexID%6;q=vec2((k==1||k==2||k==4)?1.:-1.,(k==2||k==4||k==5)?1.:-1.);vec3 r=h13(float(id)+.5),B=vec3(uPc.x,uPc.x*.7,uPc.x);
// uPa: speed x, y, z, turbulence. uPb: size, stretch, glow, softness.
vec3 v=uPa.xyz*(.6+.8*r.z);vec3 p=r*B+v*uT;p+=uPa.w*(vec3(n3(r*40.+vec3(uT*.23,0.,0.)),n3(r*40.+vec3(9.,uT*.21,0.)),n3(r*40.+vec3(0.,5.,uT*.25)))-.5)*3.;p=mod(p-uCam+B*.5,B)-B*.5;float z=dot(p,uF);vec4 c=uVP*vec4(p,1.);float s=uPb.x*(.4+1.2*r.y*r.y);vec3 a=normalize(cross(uF,v+vec3(1e-3))),b=normalize(v+vec3(0.,1e-3,0.));vec3 rr=uR,uu=uU;if(uPb.y>1.05){rr=a;uu=b;}else{float t=uT*(r.x*3.-1.5)+r.y*6.;rr=uR*cos(t)+uU*sin(t);uu=uU*cos(t)-uR*sin(t);if(uPc.y>.5)rr*=.3+.7*abs(sin(uT*(1.+r.z*2.)+r.x*9.));}
vec3 w=p+rr*q.x*s+uu*q.y*s*uPb.y;gl_Position=uVP*vec4(w,1.);float px=s/max(z,.01)*uRes.y/uLens.y*.5;float al=min(1.,px*1.2)*smoothstep(.25,1.2,z)*smoothstep(B.x*.5,B.x*.3,z);float tw=.55+.45*sin(uT*(2.+r.x*5.)+r.y*40.);vec3 col=mix(mix(uCloudC,uInk,uPc.z)*(.35+dot(uHor,vec3(.33))),mix(uGlow,uGlow2,step(.7,r.x)),uPb.z)*(1.+uPb.z*(tw*1.5+3.*uKick*r.z));vC=vec4(col,al*uPc.w);vS=step(.5,uPc.y);if(z<.2)gl_Position=vec4(2.,2.,2.,1.);}`;
export const PART = `#version 300 es
precision highp float;in vec2 q;in vec4 vC;flat in float vS;out vec4 o;uniform vec4 uPb;uniform float uAdd;void main(){float r=length(vS>.5?q*vec2(1.+.6*q.y,1.):q);float a=smoothstep(1.,uPb.w,r)*vC.a;o=vec4(vC.rgb*a,a*uAdd);}`;

const QUAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;in vec2 uv;out vec4 o;uniform sampler2D uSrc,uB,uC;uniform vec2 uPx;uniform float uT,uDt,uFrame,uAspect;
float sat(float x){return clamp(x,0.,1.);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
`;
const FILM = `
vec3 film(vec3 x){float p=max(x.r,max(x.g,x.b));if(p<1e-6)return vec3(0);vec3 r=x/p;float a=p*1.05,q=a*(2.51*a+.03)/(a*(2.43*a+.59)+.14);float w=1.-1./(1.+.10*max(p-.55,0.));r=mix(r,vec3(1),w);vec3 per=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14);return clamp(mix(r*q,per,.35),0.,1.);}
`;
/** Sunbeams: how much of the way to what you see is lit. A quarter of the size, because light in mist is soft. */
export const SHAFT = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uSrc;uniform sampler2DShadow uShadow;uniform float uShaft;void main(){float w=min(texture(uSrc,uv).a,uFogP.w>9e3?1.:60.);vec2 q=uv*2.-1.;vec3 d=normalize(uR*q.x*uLens.x+uU*q.y*uLens.y+uF);float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFrame*5.588,vec2(.0671,.00584)))),s=0.;const int N=14;float len=min(w,uMat3.w+26.);for(int i=0;i<N;i++){float t=(float(i)+j)/float(N)*len;vec4 p=uSVP*vec4(uCam+d*t,1.);vec3 k=p.xyz*.5+.5;float in1=step(max(abs(p.x),abs(p.y)),.98);s+=mix(.6,texture(uShadow,vec3(k.xy,k.z-.002)),in1);}s/=float(N);float g=dot(d,uSunD);float ph=.10+.90*pow(sat(.5+.5*g),6.);o=vec4(uSunC*s*(1.-exp(-len*.07))*uShaft*ph,1.);}`;
/** Depth of field: what is not in focus melts into discs of light. */
export const BLUR = QUAD + `uniform vec4 uFocus;float coc(float z){return clamp((z-uFocus.x)/max(z,.2)*uFocus.y,-uFocus.z,uFocus.z);}void main(){vec4 a=texture(uSrc,uv);float c0=coc(a.a);vec3 s=min(a.rgb,vec3(12.));float w=1.,j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.28;float R=max(abs(c0),uFocus.z*.55);for(int i=1;i<22;i++){float r=sqrt(float(i)/22.)*R,t=float(i)*2.39996+j;vec4 b=textureLod(uSrc,uv+vec2(cos(t)/uAspect,sin(t))*r,0.);float c=coc(b.a);float k=(b.a>a.a?min(abs(c),abs(c0)*1.5+.0004):abs(c))>=r*.92?1.:.0;vec3 q=min(b.rgb,vec3(12.));k*=1.+max(q.r,max(q.g,q.b))*.5;s+=q*k;w+=k;}o=vec4(s/w,abs(c0));}`;
/** Everything that adds up: scene, soft focus and beams. */
export const JOIN = QUAD + `uniform sampler2D uD;uniform vec4 uFocus,uFrameP;uniform float uBeams;
// uFrameP: kind (0 plain, 1 mirrored, 2 kaleidoscope, 3 strips), count, angle, amount
vec2 place(vec2 u){if(uFrameP.x<.5)return u;vec2 c=(u-.5)*vec2(uAspect,1.);if(uFrameP.x<1.5){float s=sin(uFrameP.z),k=cos(uFrameP.z);c=mat2(k,-s,s,k)*c;c.x=abs(c.x)-.18*uAspect*(1.-uFrameP.w)*.0;c=mat2(k,s,-s,k)*c;}else if(uFrameP.x<2.5){float n=uFrameP.y,a=atan(c.y,c.x)+uFrameP.z,s=6.2831853/n,r=length(c);a=abs(mod(a,s)-s*.5)+uFrameP.w;c=vec2(cos(a),sin(a))*r;c.x-=.12;}else{float n=uFrameP.y,i=floor(u.x*n);c.x+=(h21(vec2(i,3.))-.5)*uFrameP.w*uAspect*.35;c.y+=(h21(vec2(i,9.))-.5)*uFrameP.w*.5;}
c/=vec2(uAspect,1.);u=c+.5;return 1.-abs(1.-abs(u));}
void main(){vec2 uv=place(gl_FragCoord.xy/vec2(textureSize(uSrc,0)));vec4 a=texture(uSrc,uv);vec3 c=a.rgb;if(!(c.r+c.g+c.b<1e4))c=vec3(0);if(uFocus.y>0.){vec4 b=texture(uB,uv);float k=clamp((a.a-uFocus.x)/max(a.a,.2)*uFocus.y,-uFocus.z,uFocus.z);c=mix(c,b.rgb,smoothstep(.0014,.0045,max(abs(k),b.a*.35)));}if(uBeams>0.){vec3 s=vec3(0);for(int i=0;i<4;i++)s+=texture(uD,uv+(vec2(i&1,i>>1)*2.-1.)*uPx).rgb;c+=s*.25;}o=vec4(c,a.a);}`;
export const DOWN = QUAD + `uniform float uFirst;void main(){vec3 a=min(texture(uSrc,uv).rgb,vec3(50.)),s=vec3(0);if(!(a.r+a.g+a.b<200.))a=vec3(0);float w=0.;for(int i=0;i<4;i++){vec2 d=(vec2(i&1,i>>1)*2.-1.)*uPx;vec3 c=min(texture(uSrc,uv+d).rgb,vec3(50.));if(!(c.r+c.g+c.b<200.))c=vec3(0);float k=uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))):1.;s+=c*k;w+=k;}float k=uFirst>.5?4./(1.+max(a.r,max(a.g,a.b))):4.;o=vec4((s+a*k)/(w+k),1.);}`;
export const UP = QUAD + `uniform float uGain;void main(){vec2 d=uPx;vec3 s=texture(uSrc,uv+vec2(-2.*d.x,0)).rgb+texture(uSrc,uv+vec2(2.*d.x,0)).rgb+texture(uSrc,uv+vec2(0,2.*d.y)).rgb+texture(uSrc,uv-vec2(0,2.*d.y)).rgb+2.*(texture(uSrc,uv+d).rgb+texture(uSrc,uv-d).rgb+texture(uSrc,uv+vec2(d.x,-d.y)).rgb+texture(uSrc,uv+vec2(-d.x,d.y)).rgb);o=vec4(s/12.*uGain,1.);}`;
// Fast music can turn a pulse into strobing. Each part of the picture counts its own flashes, and past about three a second the swing is softened there.
/** How bright the scene is on average, and how bright its brightest things are, followed slowly, the way an eye gets used to a room. */
export const METER = QUAD + `uniform float uRate,uGoal;void main(){float s=0.,m=0.,n=0.;for(int j=0;j<5;j++)for(int i=0;i<8;i++){float l=dot(texture(uSrc,(vec2(i,j)+.5)/vec2(8.,5.)).rgb,vec3(.2126,.7152,.0722));l=l<1e4?max(l,0.):.1;s+=log(l+.004);m+=l*l*l;n+=l*l;}s=exp(s/40.);m/=max(n,1e-6);float g=clamp(min(pow(uGoal/s,.62),max(.40,uGoal*1.25)/max(m,.01)),.2,3.2),p=texture(uB,vec2(.5)).x;o=vec4(p>0.&&p<9.?mix(p,g,uRate):g,0,0,1);}`;
export const GUARD = QUAD + FILM + `uniform sampler2D uD;uniform float uExpose,uLimit;void main(){vec4 e=texture(uB,uv);float L=dot(film(texture(uSrc,uv).rgb*uExpose*texture(uD,vec2(.5)).x),vec3(.2126,.7152,.0722));L=L<1e4?pow(max(L,0.),.8):0.;if(!(e.x!=0.&&abs(e.x)<9.)){o=vec4(1.+L,L,0.,1.);return;}
float d=sign(e.x),x=abs(e.x)-1.,n=0.;for(int i=0;i<9;i++)n+=textureLod(uB,uv+vec2(i%3-1,i/3-1)*uPx*1.5,0.).z/9.;n*=exp(-uDt*1.43);bool up=L-x>=.07,dn=x-L>=.07;if((up&&d<0.)||(dn&&d>0.))n+=1.;if(up){d=1.;x=L;}else if(dn){d=-1.;x=L;}else x=d>0.?max(x,L):min(x,L);
float s=mix(e.y,L,1.-exp(-uDt*2.5)),g=1./(1.+max(0.,n-uLimit)*2.5);o=vec4(d*(1.+x),s,n,clamp((s+(L-s)*g)/max(L,.002),.25,1.8));}`;
/** The last step. How the picture is framed, how one scene becomes the next, and what it is printed on. */
export const LENS = QUAD + FILM + `uniform sampler2D uOld,uMeter;uniform float uExpose,uOldX,uFade,uBloom;uniform vec4 uCut,uLook,uLook2;uniform vec3 uShade,uTint,uPaper,uLine;
float n2(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return n2(p)*.55+n2(p*2.1+7.)*.28+n2(p*4.3+3.)*.17;}
vec3 look(sampler2D t,vec2 u,float x){vec2 d=(u-.5)*uLook.w*dot(u-.5,u-.5);vec3 s=vec3(texture(t,u+d).r,texture(t,u).g,texture(t,u-d).b);if(!(s.r+s.g+s.b<1e4))s=vec3(0);return s*x;}
void main(){float X=uExpose*texture(uMeter,vec2(.5)).x;vec3 s=look(uSrc,uv,X);s=mix(s,texture(uB,uv).rgb*X,uBloom);
// uCut: how far through a change of scene (1 = done), its kind, its direction, its grain
if(uCut.x<1.){float k=uCut.x,a;vec2 c=(uv-.5)*vec2(uAspect,1.);float n=fbm(uv*vec2(uAspect,1.)*uCut.w+uCut.z*7.);vec2 z=(uv-.5)*(1.-.10*k)+.5;vec3 q=look(uOld,z,uOldX);float lum=dot(film(q),vec3(.3,.6,.1));
if(uCut.y<.5)a=smoothstep(0.,1.,k);
else if(uCut.y<1.5)a=smoothstep(-.12,.0,k*1.25-.12-(n*.75+.25*length(c)));
else if(uCut.y<2.5){float e=dot(c,vec2(cos(uCut.z),sin(uCut.z)))/uAspect+.5;a=smoothstep(-.35,.0,k*1.5-.2-e*.9-.25*(n-.5));}
else if(uCut.y<3.5)a=smoothstep(-.2,.15,k*1.3-.15-lum);
else if(uCut.y<4.5){float r=length(c);a=smoothstep(.02,-.02,r-k*k*1.25);}
else a=step(h21(vec2(floor(uv.y*uCut.w*4.),floor(uCut.z*9.))),k*1.05);
s=mix(q,s,a);if(uCut.y>.5&&uCut.y<1.5)s+=uTint*exp(-abs(k*1.25-.12-(n*.75+.25*length(c)))*30.)*.8*(1.-k)*X;}
float keep=0.;for(int i=0;i<9;i++)keep+=textureLod(uC,uv+vec2(i%3-1,i/3-1)*vec2(1./24.,1./14.),0.).w/9.;
s*=keep*mix(1.,smoothstep(1.2,.25,length((uv-.5)*vec2(mix(1.,uAspect,.5),1.1))),uLook.y);
s=film(s);s=mix(s,s*s*(3.-2.*s),uLook.x);float l=dot(s,vec3(.2126,.7152,.0722));s=max(vec3(0),mix(vec3(l),s,uLook.z));s+=uShade*(1.-smoothstep(0.,.2,l))*.03;s=pow(s,vec3(1./2.2));
// uLook2: paper, halftone, hatching, grain
if(uLook2.x+uLook2.y+uLook2.z>.01){float g=dot(s,vec3(.3,.59,.11));vec2 p=gl_FragCoord.xy*uPx.y*900.;
if(uLook2.x>.01){float f=fbm(p*.012)*.6+n2(p*.33)*.25+n2(p*vec2(.05,.9))*.15;s*=mix(1.,.86+.24*f,uLook2.x);s=mix(s,s*mix(vec3(1),uPaper,.5),uLook2.x);}
bool dk=dot(uPaper,vec3(1))<1.;if(uLook2.y>.01){mat2 r=mat2(.8,-.6,.6,.8);vec2 q=r*p/9.;vec2 f=fract(q)-.5;float d=length(f)*1.25,t=dk?sqrt(g)*1.05:sqrt(1.-g);float k=smoothstep(t+.12,t-.12,d);s=mix(s,dk?mix(s*.12,min(vec3(1),s*1.7+.05),k):mix(uPaper,mix(uLine,s*.8,.45),k),uLook2.y);}
if(uLook2.z>.01){float w=fbm(p*.02)*1.6,k=0.;for(int i=0;i<3;i++){float a=.7+float(i)*1.05;float e=abs(fract((p.x*cos(a)+p.y*sin(a))/6.5+w)-.5)*2.;float t=(dk?max(0.,g-.08)*1.25:1.-g)*1.9-float(i)*.52;k=max(k,smoothstep(t+.15,t-.15,e)*step(0.03,t));}s=mix(s,dk?mix(s*.22,min(vec3(1),s*1.5+.06),k):mix(uPaper,mix(uLine,s*.8,.35),k),uLook2.z);}}
float g=h21(gl_FragCoord.xy+fract(uT*7.13)*311.)+h21(gl_FragCoord.xy+fract(uT*3.71)*173.)-1.;s+=g*uLook2.w*(1.-.6*l);o=vec4(s*uFade,1.);}`;

// ── Ink: colour poured into moving water. Nothing here is drawn; it is stirred. ──
const INK = QUAD + `uniform sampler2D uVel,uPrs,uDye,uMask;uniform vec2 uTex;`;
export const INK_MOVE = INK + `uniform float uKeep,uScale;void main(){vec2 v=texture(uVel,uv).xy;vec2 p=uv-v*uDt*vec2(1./uAspect,1.);vec4 c=texture(uSrc,p);o=c/(1.+(uKeep+uScale*dot(c.rgb,c.rgb)*.35)*uDt);if(!(abs(o.x)+abs(o.y)+abs(o.z)<1e4))o=vec4(0);}`;
export const INK_PUSH = INK + `uniform vec4 uTouch[8];uniform vec4 uPour[8];uniform int uN;uniform vec4 uForce;uniform float uIsDye;void main(){vec4 c=texture(uSrc,uv);vec2 q=uv*vec2(uAspect,1.);for(int i=0;i<uN;i++){vec2 d=q-uTouch[i].xy*vec2(uAspect,1.);float r=uTouch[i].w;float k=exp(-dot(d,d)/(r*r));if(uIsDye>.5)c.rgb+=uPour[i].rgb*k*uTouch[i].z;else{c.xy+=uPour[i].xy*k;float l=length(d);c.xy+=d/(l+1e-4)*uPour[i].z*k*step(1e-4,l)+vec2(-d.y,d.x)/(l+1e-4)*uPour[i].w*k;}}
if(uIsDye<.5){float t=dot(texture(uDye,uv).rgb,vec3(.33));c.xy+=uForce.xy*t*uDt;
float n=1.6;vec2 p=q*n;float a=sin(p.x*3.1+uT*.21)*cos(p.y*2.7-uT*.17)+sin(p.y*4.3+uT*.13+p.x)*.5;float e=.02;vec2 p2=p+vec2(e,0),p3=p+vec2(0,e);float ax=sin(p2.x*3.1+uT*.21)*cos(p2.y*2.7-uT*.17)+sin(p2.y*4.3+uT*.13+p2.x)*.5,ay=sin(p3.x*3.1+uT*.21)*cos(p3.y*2.7-uT*.17)+sin(p3.y*4.3+uT*.13+p3.x)*.5;c.xy+=vec2(ay-a,-(ax-a))/e*uForce.z*uDt;
vec2 L=vec2(uTex.x,0),B=vec2(0,uTex.y);float cu=texture(uSrc,uv+L).y-texture(uSrc,uv-L).y-texture(uSrc,uv+B).x+texture(uSrc,uv-B).x;float cl=abs(texture(uSrc,uv-L*2.).y-textureLod(uSrc,uv,0.).y-texture(uSrc,uv-L-B).x+texture(uSrc,uv-L+B).x),cr=abs(textureLod(uSrc,uv+L*2.,0.).y-textureLod(uSrc,uv,0.).y-texture(uSrc,uv+L-B).x+texture(uSrc,uv+L+B).x);float cb=abs(texture(uSrc,uv+L-B).y-texture(uSrc,uv-L-B).y-textureLod(uSrc,uv-B*2.,0.).x+textureLod(uSrc,uv,0.).x),ct=abs(texture(uSrc,uv+L+B).y-texture(uSrc,uv-L+B).y-textureLod(uSrc,uv,0.).x+textureLod(uSrc,uv+B*2.,0.).x);vec2 g=vec2(ct-cb,cl-cr);g/=length(g)+1e-3;c.xy+=g*cu*uForce.w*uDt;c.xy=clamp(c.xy,-3.,3.);vec2 ed=smoothstep(vec2(0),vec2(.03),uv)*smoothstep(vec2(1),vec2(.97),uv);c.xy*=ed.x*ed.y;}
else{c.rgb=min(c.rgb,vec3(6.));}o=c;}`;
export const INK_DIV = INK + `void main(){vec2 L=vec2(uTex.x,0),B=vec2(0,uTex.y);o=vec4(.5*(texture(uVel,uv+L).x-texture(uVel,uv-L).x+texture(uVel,uv+B).y-texture(uVel,uv-B).y),0,0,1);}`;
export const INK_PRS = INK + `void main(){vec2 L=vec2(uTex.x,0),B=vec2(0,uTex.y);o=vec4((texture(uPrs,uv+L).x+texture(uPrs,uv-L).x+texture(uPrs,uv+B).x+texture(uPrs,uv-B).x-texture(uSrc,uv).x)*.25,0,0,1);}`;
export const INK_FREE = INK + `void main(){vec2 L=vec2(uTex.x,0),B=vec2(0,uTex.y);vec2 v=texture(uVel,uv).xy-.5*vec2(texture(uPrs,uv+L).x-texture(uPrs,uv-L).x,texture(uPrs,uv+B).x-texture(uPrs,uv-B).x);o=vec4(v,0,1);}`;
/** A form's shadow pressed into the water, so that shapes bleed out of it. */
export const INK_PRESS = INK + `uniform vec3 uDyeC;uniform float uAmount;void main(){float m=texture(uMask,uv).a;float e=m-textureLod(uMask,uv+vec2(.004,.004),0.).a;m=m<390.?1.:0.;vec3 l=texture(uMask,uv).rgb;float s=dot(l,vec3(.33));o=vec4(texture(uDye,uv).rgb+uDyeC*m*uAmount*(.25+1.4*smoothstep(.05,.7,s)),1.);}`;
/** uIk: light ground (1) or dark (0), relief, shine, contour. */
export const INK_SHOW = INK + `uniform vec4 uIk;uniform vec3 uA,uBk,uCc,uDd,uHi;void main(){vec2 u=(uv-.5)*.90+.5;vec3 d=texture(uDye,u).rgb;vec2 e=uTex*1.5;float h0=dot(d,vec3(1)),hx=dot(texture(uDye,u+vec2(e.x,0)).rgb-texture(uDye,u-vec2(e.x,0)).rgb,vec3(1)),hy=dot(texture(uDye,u+vec2(0,e.y)).rgb-texture(uDye,u-vec2(0,e.y)).rgb,vec3(1));vec3 n=normalize(vec3(-hx,-hy,.32/max(uIk.y,.02)));
vec3 k1=-log(max(uA,vec3(.004))),k2=-log(max(uBk,vec3(.004))),k3=-log(max(uCc,vec3(.004)));vec3 paper=uDd*exp(-(k1*d.r+k2*d.g+k3*d.b)*1.15);float edge=smoothstep(.02,.22,length(vec2(hx,hy)))*exp(-h0*.7);paper*=1.-.45*edge;
vec3 t=d/(.9+h0);float th=h0/(1.+h0);vec3 mixd=(uA*t.r+uBk*t.g+uCc*t.b)/(t.r+t.g+t.b+.02);float gl=length(vec2(hx,hy));vec3 neon=uDd+mixd*(.10*smoothstep(0.,.1,h0)+1.1*th*th+1.5*smoothstep(.02,.35,gl)*th)+uHi*pow(th,6.)*.6;
vec3 c=mix(neon,paper,uIk.x);vec3 L=normalize(vec3(-.45,.65,.6));float df=dot(n,L)-L.z;c*=1.+df*uIk.y*1.25;float sp=pow(sat(dot(n,normalize(L+vec3(0,0,1)))),46.);c+=uHi*sp*uIk.z*smoothstep(.05,.5,h0);vec3 r=reflect(vec3(0,0,-1),n);float en=.5+.5*r.y;c=mix(c,(mix(uDd,uHi,en*en)+uHi*pow(sat(r.y*.5+.5+.3*r.x),14.)*2.)*mix(vec3(1),c+.2,.5),uIk.z*.55*smoothstep(.15,.9,h0));
if(uIk.w>.01){float z=log(1.+h0)*7.,f=fwidth(z)+1e-4;c=mix(c,uHi*mix(1.4,.1,uIk.x),smoothstep(f*1.6,f*.4,abs(fract(z)-.5))*uIk.w*mix(.3,.7,uIk.x)*smoothstep(1.2,.3,f)*smoothstep(.02,.1,h0));}o=vec4(max(c,vec3(0)),8.);}`;

// ── Words, as things in the world: letters with a front, sides and weight, in the same light as everything else. ──
export const WORDS_V = HEAD + `uniform vec3 uWp,uWx,uWy,uWn;uniform vec4 uHand,uHand2,uWave2;uniform float uSlices,uDepthOnly;out vec2 q;out vec3 vW;flat out float vS;void main(){int c=gl_VertexID/6,k=gl_VertexID%6;q=vec2((float(c)+((k==1||k==2||k==4)?1.:0.))/12.,(k==2||k==4||k==5)?1.:0.);float s=uSlices>1.?float(gl_InstanceID)/(uSlices-1.):1.;vS=s;vec2 p=q*2.-1.;p.x+=p.y*uHand.x;vec3 w=uWp+uWx*p.x+uWy*p.y-uWn*(1.-s);float a=sin(p.x*uWave2.y+uT*2.1+uWave2.z)*uWave2.x*(1.+uVoice);w+=uWy*a+uWn*a*1.5;if(uMirrorY>.5)w.y=-w.y;vW=w;gl_Position=(uDepthOnly>.5?uSVP:uVP)*vec4(w-(uDepthOnly>.5?vec3(0):uCam),1.);}`;
/** uHand: slant, weight, roughness, its fineness. uHand2: slices, hollow, dots, eaten away. uState: shown, sung, fresh, strength. */
export const WORDS = HEAD + SHADE + `uniform sampler2D uText;uniform vec4 uRect,uHand,uHand2,uState,uWave2;uniform vec3 uWx,uWy,uWn,uFace,uSide,uHalo;uniform float uAsp,uDepthOnly,uFar;in vec2 q;in vec3 vW;flat in float vS;out vec4 o;
float at(vec2 k){if(k.x<0.||k.x>1.||k.y<0.||k.y>1.)return -.5;return textureLod(uText,mix(uRect.xy,uRect.zw,vec2(k.x,1.-k.y)),0.).x-.5;}
void main(){vec2 k=q,g=q*vec2(uAsp,1.);float sd=uWave2.z;if(uHand2.x>.5){float b=floor(q.y*uHand2.x);k.x+=(h21(vec2(b,sd))-.5)*(.018+.09*uKick+uState.z*.22+uWave2.w)*.6;}else k+=(vec2(n2(g*9.+sd),n2(g*9.+sd+40.))-.5)*uWave2.w*vec2(1./uAsp,1.);
if(uHand2.z>.5){vec2 c=(floor(g*uHand2.z)+.5)/uHand2.z;k=mix(k,c/vec2(uAsp,1.),.999);}
float fd=0.,d=at(k)+uHand.y;if(uHand.z>.001)d+=(n2(g*uHand.w+sd)+.5*n2(g*uHand.w*2.3)-.75)*uHand.z;if(uHand2.w>.001){float n=n2(g*7.+sd)*.6+n2(g*19.)*.4;d-=smoothstep(n-.25,n+.12,uHand2.w)*.6;}
if(uHand2.z>.5){vec2 f=fract(g*uHand2.z)-.5;fd=smoothstep(-.01,.03,d)*.42;d=min(d,(.46+.25*uState.z-length(f))*.35);}float fil=fd;if(uHand2.y>.001){fil=smoothstep(-.02,.02,d)*.6;d=uHand2.y-abs(d-uHand2.y*.2);}
bool front=vS>.999;float px=fwidth(d)*.75+.0015;if(uDepthOnly>.5||!front){if(d<(front?0.:.012*(1.-vS)))discard;}if(uDepthOnly>.5){o=vec4(1);return;}
float e=.012;vec2 gr=vec2(at(k+vec2(e/uAsp,0))-at(k-vec2(e/uAsp,0)),at(k+vec2(0,e))-at(k-vec2(0,e)));vec3 Nn=normalize(uWn),out2=-(normalize(uWx)*gr.x+normalize(uWy)*gr.y);out2/=length(out2)+1e-4;vec3 dv=vW-uCam;float l=length(dv);vec3 V=uOrtho>.5?-uF:-dv/l;vec3 N=front?normalize(Nn+out2*smoothstep(.075,.0,d)*.9):normalize(out2+Nn*.15);if(dot(Nn,V)<0.)N=-N;
vec4 ip=vec4(uState.z*.5,front?0.:1.,sd,.5);vec3 c;if(front){float a=smoothstep(-px,px,d)*uState.x;vec3 m=matter(vW,vec3(g-.5,0.)*1.4,N,.95,.6,q.x,ip,V,l);float sun=.72+.28*sat(dot(N,uSunD)*.6+.55);vec3 f=uFace*sun*(1.+.5*uState.z*uVoice);c=mix(m,f,uState.w);c=mix(c*(uHand2.y>.001?.6:.32),c,uState.y);float h=max(smoothstep(-.42,.0,d)*.72,fil*1.6)*uState.x*(1.-a);o=vec4(c*a+uHalo*h,0.);float A=max(a,h);o=vec4(o.rgb,A);if(A<.004)discard;}else{c=matter(vW,vec3(g-.5,vS)*1.4,N,.35+.5*vS,.6,q.x,ip,V,l)*uSide;c=mix(c*.4,c,uState.y);o=vec4(min(c,vec3(30.))*uState.x,uState.x);}}`;
