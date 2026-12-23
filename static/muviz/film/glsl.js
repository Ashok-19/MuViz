// The shaders of the film. Everything is lit by the lamps of the place, and the lamps are played by the song.
export const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform mat4 uVP;uniform vec3 uCam,uR,uU,uF,uWay[3],uHero;uniform vec2 uRes,uLens;uniform float uT,uDt,uMirror,uLand,uFog,uFogH,uWet,uEnergy,uPeak,uDawn,uKick,uSnare,uVoice,uLevel,uLow,uFrame,uSince,uFrac,uSeed,uSky,uBeatN;
uniform int uGround;uniform vec3 uShadow,uHaze,uKey,uAccent,uSecond,uGlow,uWindow,uDawnC;
uniform sampler2D uNoise,uBands,uLines,uNow,uMap,uType,uMir;
#define PI 3.14159265
float sat(float x){return clamp(x,0.,1.);}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float n2(vec2 x){vec2 i=floor(x),f=x-i;f=f*f*(3.-2.*f);return textureLod(uNoise,(i+f+.5)/256.,0.).x;}
float n3(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 r=textureLod(uNoise,((i.xy+vec2(37.,239.)*i.z)+f.xy+.5)/256.,0.).yx;return mix(r.x,r.y,f.z);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return v;}
vec2 way(float z){return vec2(uWay[0].x*sin(z*uWay[0].y+uWay[0].z)+uWay[1].x*sin(z*uWay[1].y+uWay[1].z),uWay[2].x*sin(z*uWay[2].y+uWay[2].z));}
// From places along the road to places around the eye.
vec3 bend(vec3 p){vec2 w=way(p.z);return vec3(p.x+w.x,p.y+w.y,p.z)-uCam;}
vec2 sdF(vec3 n){return vec2(-n.z,n.x);}
float smn(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
vec4 land(float z){return textureLod(uMap,vec2(z/uLand,.5),0.);}
float line(int k,float s){float x=clamp(s,-3.9,8.6)*20.+80.+uFrac,i=floor(x);return mix(texelFetch(uLines,ivec2(int(i),k),0).x,texelFetch(uLines,ivec2(int(i)+1,k),0).x,x-i);}
float band(float x){return textureLod(uNow,vec2(sat(x)*.96+.02,.5),0.).x;}
// How a lamp plays its part. The hit starts where you are and runs ahead down the road.
float play(float chan,float seed,float d){int c=int(chan+.5);d=max(d,0.);if(c==1)return .5+2.1*line(2,-d/170.);if(c==2)return .4+2.4*line(3,-d/220.);if(c==3)return .3+1.7*line(5,-d/320.);if(c==4)return .25+2.2*pow(band(seed),1.4);if(c==5)return .4+1.3*line(0,-d/240.);return 1.;}
vec3 hue(float h){return h<.5?uKey:h<1.5?uAccent:h<2.5?uSecond:h<3.5?uGlow:h<4.5?uWindow:uHaze*4.;}
// Air: far things sink into the colour of the night, most of all near the ground.
vec3 air(vec3 d){float up=max(d.y,0.);vec3 c=mix(uHaze,uShadow,1.-exp(-up*4.5));c+=uDawnC*uDawn*(exp(-up*5.)*.55+.05)*(.35+.65*pow(sat(d.z*.5+.5),2.));return c;}
float thick(vec3 W){float L=length(W),y0=uCam.y-way(uCam.z).y,y1=y0+W.y,dy=y1-y0;float k=abs(dy)<.01?exp(-y0/uFogH):(exp(-min(y0,y1)/uFogH)-exp(-max(y0,y1)/uFogH))*uFogH/abs(dy);return 1.-exp(-L*uFog*(k*.85+.15));}
vec3 fogged(vec3 c,vec3 W){return mix(c,air(normalize(W)),thick(W));}
`;
const LIGHTS = `
#define NL 18
uniform vec4 uL[NL],uLC[NL];uniform int uNL;
vec3 lit(vec3 W,vec3 N,vec3 alb,float rough,float spec){vec3 V=-normalize(W),c=vec3(0);float a=rough*rough+.002,a2=a*a;for(int i=0;i<uNL;i++){vec3 l=uL[i].xyz-W;float d2=dot(l,l),w=uL[i].w;float k=1.-d2/(w*w);if(k<=0.)continue;l*=inversesqrt(d2);k=k*k/(1.+d2);float dn=uLC[i].w;k*=mix(1.,smoothstep(-.1,.75,l.y),dn);float nl=dot(N,l);vec3 H=normalize(l+V);float nh=sat(dot(N,H)),g=nh*nh*(a2-1.)+1.;c+=uLC[i].rgb*k*(alb*sat(nl*.85+.15)*.32+spec*min(a2/(PI*g*g),60.)*sat(nl)*.25);}
return c;}
`;
// Every solid thing.
export const SOLID_V = HEAD + `layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aU;layout(location=3)in vec4 iA;layout(location=4)in vec4 iB;layout(location=5)in vec4 iC;
out vec3 vW,vN,vU,vP,vO;flat out vec4 vC,vS;flat out float vZ;
void main(){int K=int(iB.w+.5);float c=cos(iA.w),s=sin(iA.w);vec3 p=aP,n=aN;
if(K==8){float r=h11(iC.x*91.7);p*=1.+.55*(n3(p*2.3+iC.x*57.)-.4)+.22*(n3(p*6.1+iC.x*31.)-.5);n=normalize(n+.0*r);}
if(K==20)p.y+=abs(p.x)*(.9*sin(uT*7.+iC.x*20.)*(1.-.4*abs(p.x))+.12);
if(K==23){float q=n3(p*2.6+iC.x*70.);p*=.72+.62*q;}
if(K==11||K==25||K==28){float w=p.y*p.y;p.xz+=w*.05*vec2(sin(uT*.9+iC.x*30.+p.y*3.),cos(uT*.7+iC.x*50.));}
vO=p;p*=iB.xyz;n=normalize(n/max(iB.xyz,vec3(1e-3)));p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);n=vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x);vec3 q=vec3(iA.x,iA.y,iA.z)+p;if(uMirror>.5){q.y=-q.y;n.y=-n.y;}
vP=q;vW=bend(q);vN=n;vU=aU;vC=iC;vS=vec4(iB.xyz,iB.w);vZ=iA.z;gl_Position=uVP*vec4(vW,1.);}`;
export const SOLID = HEAD + LIGHTS + `in vec3 vW,vN,vU,vP,vO;flat in vec4 vC,vS;flat in float vZ;out vec4 o;
// A room behind a window: walls, ceiling and back found by looking through the glass.
vec3 room(vec2 q,vec3 d,vec3 r,out float back){vec3 p=vec3(q,0.),id=1./max(abs(d),1e-4);vec3 b=vec3(d.x>0.?1.-p.x:p.x,d.y>0.?1.-p.y:p.y,1.3)*id;float t=min(b.x,min(b.y,b.z));p+=d*t;back=t==b.z?1.:0.;float f=t==b.y?(d.y>0.?1.25:.35):t==b.z?.8:.55;f*=.45+.55*smoothstep(1.35,0.,length(p-vec3(.5,.95,.6)));if(t==b.z){float furn=step(p.y,.22+.35*h21(vec2(floor(p.x*4.+r.x*9.),r.y*77.)));f*=mix(1.,.28,furn);}return vec3(f);}
vec3 facade(vec3 W,vec3 N,vec3 V,float dist){vec3 g=vO*vS.xyz;bool side=abs(N.x)>.5;float u=side?g.z:g.x,y=g.y,H=vS.y,seed=vC.x,row=vC.w;if(N.y>.5)return uShadow*.3;float U=u+(side?vS.z:vS.x)*.5,Wd=side?vS.z:vS.x;
float cw=mix(1.35,2.3,h11(seed*17.3)),ch=mix(3.,3.6,h11(seed*7.7));vec2 c=vec2(U/cw,(y-4.4)/ch),id=floor(c),q=fract(c);vec3 r=h33(vec3(id+floor(seed*997.),seed*91.+(side?0.:7.)));float style=h11(seed*29.);
vec2 m=style<.35?vec2(.09,.24):style<.75?vec2(.24,.2):vec2(.045,.33);float aa=.5*dist*.0016/cw*2.;vec2 e=smoothstep(m-aa,m+aa,q)*smoothstep(m-aa,m+aa,1.-q);float win=e.x*e.y*step(0.,c.y)*step(y,H-1.6)*step(.4,U)*step(U,Wd-.4);
float lc=dot(vN,vN);float pil=smoothstep(.12,.05,abs(fract(U/(cw*4.)+.5)-.5)*cw*4.-.25);vec3 wall=(1.+.5*pil)*mix(uShadow*1.4+vec3(.006),vec3(.035,.032,.034),.5)*(uGround==2?mix(vec3(3.4,2.4,1.9),vec3(1.9,2.8,2.9),h11(seed*83.)):vec3(1.))*(.55+.5*n2(vec2(U,y)*.7+seed*50.))*(1.-.35*smoothstep(.9,1.,q.y));
float lights=vC.z*(.5+.8*h11(seed*3.1+floor(id.y/3.)));float on=step(r.x,lights);// lit rooms
float eq=uPeak*step(.62,h11(seed*51.))*step(.25,r.z)*smoothstep(.06,-.02,(id.y+1.)*ch/H-band(fract(id.x*.173+seed))*.95);
vec3 t=mix(uWindow,r.z<.12?hue(floor(vC.y)):vec3(.62,.8,1.)*.6,step(.62,r.y)*.75);vec3 col=lit(W,N,wall,.75,.25);vec3 glass=uHaze*.12+lit(W,N,vec3(0),.18,1.2);float inwin=win;
if(win>.01){vec3 d=side?vec3(-V.z,-V.y,abs(V.x)):vec3(-V.x,-V.y,abs(V.z));float bk;vec3 rm=dist<130.?room(q,normalize(d/vec3(cw,ch,cw)),r,bk):vec3(.55);float curtain=step(.55,r.y)*.6;vec3 L=t*rm*(.10+.95*r.z*r.z*r.z)*mix(1.,.6+.4*n2(vec2(q.x*9.,r.x*90.)),curtain);
glass+=L*on+hue(vC.y)*eq*(.30+.35*uKick)*(.25+.75*rm.x);}
col=mix(col,glass,inwin);
// Street level: shopfronts that spill light onto the pavement.
if(row<.5){float s=floor(U/5.5),k=h11(s*3.7+seed*77.),x=fract(U/5.5);float px4=fract(x*4.);float shop=smoothstep(.04,.06,x)*smoothstep(.96,.94,x)*smoothstep(.5,.6,y)*smoothstep(3.1,3.0,y)*step(.5,k)*smoothstep(.02,.05,px4)*smoothstep(.98,.95,px4);vec3 sc=mix(uWindow,hue(floor(k*17.-floor(k*17./3.)*3.)),step(.6,fract(k*7.3))*.8);float in_=.08+.55*pow(n2(vec2(U*1.7,y*3.6)+seed*90.),2.)+.5*exp(-pow((y-2.75)*2.6,2.));col=mix(col,sc*in_*(.55+.4*uLevel),shop);float strip=smoothstep(3.62,3.66,y)*smoothstep(3.80,3.76,y)*step(.5,k);col+=sc*strip*1.5*play(k>.8?2.:3.,k,vZ-uCam.z);}
// Lines of light up the corners when the song is at its loudest: the beat climbs them.
float ed=min(U,Wd-U);float edge=smoothstep(.34,.2,ed)*uPeak*step(.35,h11(seed*13.))*smoothstep(4.,6.,y);col+=hue(vC.y)*edge*(.25+4.5*line(2,-y/150.-.02))*1.1;
float crown=smoothstep(H-.30,H-.27,y)*smoothstep(H-.13,H-.16,y)*step(.5,h11(seed*19.));col+=hue(vC.y)*crown*(.5+1.3*uVoice)*(.4+.6*uPeak);
return col;}
void main(){if(uMirror>.5&&vP.y>.02)discard;vec3 W=vW,V=-normalize(W);vec3 N=normalize(vN);float dist=length(W),flag=1.;int K=int(vS.w+.5),part=int(vU.x+.5);vec3 c=vec3(0);float dz=vZ-uCam.z;
if(K==1){vec3 M=N;if(uMirror>.5)M.y=-M.y;c=facade(W,N,V,dist);}
else if(K==2){c=part==1?hue(vC.y)*(1.6+7.*play(vC.w,vC.x,dz)):lit(W,N,vec3(.03),.5,.6)+uShadow*.15;}
else if(K==3){// the car
flag=vC.w>.5?0.:.5;float tail=vP.z<vZ?1.:0.;if(part==1){bool rear=(vO.z<0.);c=rear?uGlow*(2.6+7.*uVoice+3.*uKick)*(vC.w>.5?1.:.5):vec3(1.,.93,.82)*(vC.w>.5?3.:16.);}
else{vec3 R=reflect(-V,N);float fr=.04+.96*pow(1.-sat(dot(N,V)),5.);vec3 env=mix(uHaze*.8,uShadow*.5,smoothstep(0.,.5,R.y))*(R.y>0.?1.:.25);float st=n2(vec2(atan(R.x,max(R.y,.05))*5.,(R.z*8.+uCam.z*.35)));vec3 body=part==2?vec3(.004):part==3?vec3(.006):mix(vec3(.012,.012,.015),uAccent*.04,.35);
c=lit(W,N,body*2.,part==2?.12:part==3?.6:.22,part==3?.2:1.6)+env*fr*(part==3?.2:1.4)+uKey*fr*.5*pow(st,4.)*(1.-land(uCam.z).x*.5);c+=uGlow*.012*smoothstep(-1.6,-2.2,vO.z)*(1.+3.*uVoice);}}
else if(K==4){// neon words
bool up=vS.z>5.;float h=floor(mod(vS.z,10.));vec2 q=vU.yz;if(vS.z>5.&&vS.z<15.)q=vec2(1.-q.y,q.x);vec2 uv=mix(vC.xy,vC.zw,vec2(q.x,1.-q.y));float d=textureLod(uType,uv,0.).x-.5;float px=fwidth(d)+.002;float tube=exp(-abs(d)*34.)+.35*smoothstep(-px,px,d);float halo=exp(-max(-d,0.)*7.)*.22;vec2 b=min(vU.yz,1.-vU.yz)*vS.xy;float fr=smoothstep(.13,.09,abs(min(b.x,b.y)-.16));float on=play(up?3.:2.,vC.x,dz);float buzz=1.-.25*step(.93,h11(floor(uT*11.)+vC.x*70.));vec3 k=hue(h);
c=vec3(.006)+uShadow*.12+k*halo*on*.8+(k*2.6+vec3(.5)*tube)*tube*on*buzz*1.5+hue(mod(h+1.,3.))*fr*(.25+.8*on);}
else if(K==5){vec2 q=(vU.yz-vec2(.5,0.))*vec2(1.,1.);float r=vC.x,h=vC.y;vec2 a=vec2(abs(q.x)/r,q.y/h);if(vC.w>.5){vec2 gg=q*vS.xy;a/=1.-.16*(n2(gg*.45+vC.z*40.)-.35)-.07*(n2(gg*1.7)-.5);if(gg.y>8.+30.*exp(-gg.x*gg.x*.0012)*(.55+.7*n2(vec2(gg.x*.06+vC.z*50.,3.)))+3.*n2(vec2(gg.x*.4,8.)))discard;}if(a.y<1.02&&pow(a.x,3.)+pow(max(a.y,0.),3.)<1.)discard;float L3=pow(pow(a.x,3.)+pow(max(a.y,0.),3.),1./3.);vec2 g=q*vS.xy;float bl=n2(g*vec2(.35,.5)+9.)*.6+.4*n2(g*2.);c=lit(W,N,vec3(.045)*bl,.8,.2)+uShadow*.25*bl;float rim=smoothstep(1.13,1.10,L3)*smoothstep(1.03,1.05,L3)*(1.-vC.w);if(vC.w>.5){vec3 Nn=normalize(N+1.3*vec3(n2(g*.8)-.5,n2(g*.8+9.)-.5,0.)+.6*vec3(n2(g*3.)-.5,n2(g*3.+9.)-.5,0.));c=lit(W,Nn,vec3(.09)*(.4+bl),.6,.4)+uShadow*.22*bl*(.3+n2(g*1.3));vec3 amb=mix(uHaze,uShadow,.6);c+=amb*.16*bl*(.4+.9*sat(Nn.y+.5));if(uGround==5){float sn=.42+.58*smoothstep(.25,.75,fbm(g*vec2(.55,.16)+4.)*.8+.35*sat(Nn.x+.3));c=mix(c,(uMoonC*.9+uShadow*1.3+uSecond*.06*uVoice)*vec3(.42,.49,.6),sn*.85);}}c+=uAccent*rim*(1.2+3.*play(1.,0.,dz));}
else if(K==6){float a=vU.y*PI;vec2 g=vec2(vU.y*24.,vP.z*.5);vec2 tl=abs(fract(g*vec2(1.,1.))-.5);float gr=smoothstep(.5,.47,max(tl.x,tl.y));float dirt=.55+.6*n2(vec2(vP.z*.23,vU.y*9.))*n2(vec2(vP.z*2.,vU.y*30.));vec3 al=vec3(.34,.33,.32)*mix(.55,1.,gr)*dirt;vec3 N2=normalize(N+.03*(h33(vec3(floor(g+.5),1.))-.5));c=lit(W,N2,al,.28,.9)+uHaze*.03;float s=min(vU.y,1.-vU.y);float strip=smoothstep(.004,0.,abs(s-.085)-.004);c+=uKey*strip*(1.5+5.*play(3.,0.,dz));}
else if(K==7){c=hue(vC.y)*vC.z*(.5+3.6*play(vC.w,vC.x,dz));}
else if(K==9){float y=vO.y;if(part==1){float ribs=.8+.2*smoothstep(.25,.5,abs(fract(y*9.)-.5));float hot=exp(-dot(vec2(length(vO.xz)*.3,y+.15),vec2(length(vO.xz)*.3,y+.15))*5.);float face=pow(sat(dot(N,V)),.7);c=mix(hue(vC.y),uWindow,hot*.5)*(.35+2.4*hot*face+.35*face)*ribs*vC.z*play(vC.w,vC.x,dz);}else c=lit(W,N,vec3(.03),.7,.1);}
else if(K==8){vec3 g=vP*.6;float nn=fbm(vec2(g.x+g.z,g.y)*1.3+vC.x*40.);vec3 dN=normalize(N+.9*(vec3(n3(vP*1.7),n3(vP*1.7+9.),n3(vP*1.7+19.))-.5));float wetl=smoothstep(1.6,.2,abs(vP.y));c=lit(W,dN,vec3(.05,.048,.05)*(.4+nn),mix(.7,.25,wetl),.3+.7*wetl)+uShadow*.1*nn;c+=uMoon(N)*nn;}
else if(K==10||K==17){vec3 g=vP;float cr=n2(vec2(g.x+g.z,g.y)*2.3)*.5+.5*n2(vec2(g.x-g.z,g.y)*7.);float rl=smoothstep(.5,.40,abs(fract(g.y*.9)-.5));if(K==17){flag=0.;c=part==1?hue(vC.y)*(2.5+6.*uVoice):lit(W,N,part==3?vec3(.09,.05,.04):vec3(.10,.06,.04),.8,part==3?.03:.2)+uShadow*.12+(uMoonC*sat(dot(N,uMoonD)*.8+.2))*.5;}else c=lit(W,normalize(N+.35*(h33(floor(g*9.))-.5)),vec3(.13,.115,.10)*(.45+.7*cr)*mix(.6,1.,rl),.75,.2)+uShadow*.12*cr+(uMoonC*sat(dot(N,uMoonD)*.8+.2))*cr*.8;}
else if(K==12||K==18){// an arch of bulbs, each one switched by the song
bool sd=K==18;vec2 q=vec2(vU.y-.5,vU.z)*vS.xy;float R=sd?vS.x*.34:6.1,hh=sd?vS.y*.52:7.,hole=sd?max(abs(q.x)/R+pow(max(q.y-hh*.55,0.)/(hh*.45),1.6)*.9,abs(q.x)/R):pow(pow(abs(q.x)/R,2.6)+pow(max(q.y,0.)/hh,2.6),1./2.6);if(hole<1.)discard;if(sd){float top=vS.y*(.80+.17*pow(abs(cos(q.x/vS.x*3.1416)),.6))+.12*abs(sin(q.x*5.));if(q.y>top)discard;}else{float sc=.35*abs(sin(atan(q.x,q.y+2.)*13.));if(pow(abs(q.x)/(11.3+sc),2.4)+pow(max(q.y,0.)/(15.6+sc),2.)>1.)discard;}vec2 g=q*3.1,id=floor(g),f=fract(g)-.5;vec2 p=(id+.5)/3.1-vec2(0.,sd?hh:1.5);if(sd)p*=1.9;float r=length(p*vec2(1.,.92)),an=atan(p.x,p.y);int D=int(vC.x);float bt=uBeatN;float a;
if(D==0)a=sin(r*1.7-bt*1.57)*.5+.5*cos(an*12.);else if(D==1)a=cos(an*8.+sin(r*.9)*2.5+bt*.785)+.3*sin(r*2.2);else if(D==2)a=sin(r*2.4-bt*1.57+3.*cos(an*5.));else if(D==3)a=max(cos(r*2.1-bt*1.57),cos(an*16.)*step(8.,r));else a=sin(abs(p.x)*1.9+p.y*1.3-bt*1.57)*cos(abs(p.x)*.8-p.y*1.1);
float ring=exp(-pow((hole-1.05)*9.,2.));a=max(a,ring*2.);float on=smoothstep(-.1,.35,a)*(.16+vC.y);float sel=fract(r*.155+.16*sin(an*(D%2==0?6.:10.)+r*.4)+vC.z*.33);sel=sel<.42?0.:sel<.84?.4:.7;vec3 k=hue(ring>.5?0.:floor(sel*3.));float px=length(W)*.0022*3.1,b=exp(-dot(f,f)*mix(38.,5.,sat(px*1.4)));float pl=play(ring>.5?2.:1.,.3,dz);
c=vec3(.004)+uShadow*.10+k*b*on*(.5+2.6*pl)*mix(1.,.42,sat(px*1.4))+k*on*.03*pl;c+=lit(W,N,vec3(.012),.6,.1);}
else if(K==13){// people, dark against the light
vec2 q=vec2(vU.y-.5,vU.z)*vec2(1.15,1.9);float sd=vC.x,b=abs(sin(uBeatN*3.1416+sd*2.))*.10*vC.z*(.4+uKick);q.y-=b*.6;float d=length((q-vec2(0.,1.55))*vec2(1.18,1.))-.115;float wst=mix(.075,.145,sat((q.y-.85)/.45))+.03*fract(sd*3.);d=smn(d,max(abs(q.x)-wst-.045,abs(q.y-1.1)-.30),.09);if(fract(sd*17.)>.6)d=smn(d,max(abs(q.x)-.12-.13*sat((.95-q.y)/.8),abs(q.y-.5)-.46),.07);else{vec2 l=vec2(abs(q.x)-.085-.03*sat((.8-q.y)),q.y-sat((q.y-.06)/.8)*.8-.06);d=smn(d,length(l)-.068,.06);}float up=step(.35,fract(sd*7.3))*vC.z;for(int i=0;i<2;i++){float sg=i==0?1.:-1.;if(i==1&&fract(sd*13.)<.45)up=0.;vec2 A=vec2(sg*.2,1.27),B=up>.5?vec2(sg*(.30+.06*sin(uBeatN*3.14+sd*9.)),1.62+b):vec2(sg*.27,.95),C=up>.5?vec2(sg*(.24+.1*sin(uBeatN*3.14+sd*5.)),1.86+b):vec2(sg*.22,.72);vec2 u=q-A,v=B-A;d=smn(d,length(u-v*sat(dot(u,v)/dot(v,v)))-.038,.04);u=q-B;v=C-B;d=smn(d,length(u-v*sat(dot(u,v)/dot(v,v)))-.030,.03);}if(d>0.)discard;float rim=smoothstep(-.02,0.,d);c=uShadow*.05+rim*lit(W,normalize(vec3(sign(q.x)*.7,.6,.7)),vec3(.5),.5,.4)*.8;}
else if(K==14){// rock overhead
float a=vU.y*PI;vec3 g=vec3(vU.y*12.,vP.z*.5,vC.x);float e1=n3(vP*.7),e2=n3(vP*1.9+7.),e3=n3(vP*5.);vec3 Nn=normalize(N+1.5*(vec3(n3(vP*.9+3.),n3(vP*.9+13.),n3(vP*.9+23.))-.5)+.7*(vec3(n3(vP*2.7),n3(vP*2.7+9.),n3(vP*2.7+19.))-.5));c=lit(W,Nn,vec3(.16,.15,.15)*(.3+e1*.6+e3*.4),.42,.8)*(.45+e2)+uShadow*.05;float wl=exp(-abs(vP.y)*1.1);c+=uSecond*wl*(.03+.10*uLow)*(.4+n2(vec2(vP.z*1.5,uT*.7)))+uGlow*pow(sat(n3(vP*4.3)-.62)*2.6,4.)*.8*play(3.,0.,dz);}
else if(K==15){// cloth overhead, lit through
float st=step(.5,fract(vU.y*9.+floor(vP.z/3.)*.5));vec3 k=mix(uAccent,uKey,st);float fold=.6+.4*sin(vU.y*90.+n2(vec2(vP.z*.4,vU.y*7.))*9.);c=lit(W,N,k*.5*fold+.04,.8,.1)+k*.035*fold*play(3.,0.,dz);}
else if(K==16){// a wall of light tubes: the spectrum, standing up
vec3 g=vO*vS.xyz;float H=vS.y;c=lit(W,N,vec3(.05),.5,.6)+uShadow*.1;if(abs(N.x)>.5){float u=(g.z+vS.z*.5)/.62,i=floor(u),f=abs(fract(u)-.5);float b=band(fract(i/22.*.9+vC.x*.1));float y=(g.y-.8)/(H-2.2);float on=smoothstep(b*1.05+.03,b*1.05-.03,abs(y-.5)*2.);float t=smoothstep(.17,.11,f)*step(0.,y)*step(y,1.);c+=hue(mod(vC.y,3.))*t*(on*(1.1+2.*b)+.03)*vC.z;}}
else if(K==26){// a palace wall: marble, gold lines, and tall windows on the night
vec2 p=vec2((vU.y-.5)*vS.x,vU.z*vS.y);float H=vS.y,hw=vS.x*.27,top=H*.70;float d=p.y<top?abs(p.x)-hw:length(vec2(p.x,(p.y-top)*.9))-hw;d=max(d,1.-p.y);float frame=min(abs(d-.10),min(abs(d-.34)*1.6,min(abs(p.y-.55),abs(p.y-H*.93))));float gold=smoothstep(.09,.05,frame);vec2 b=abs(vec2(fract(p.x/hw*1.5+.5)-.5,fract(p.y*.45)-.5));float bar=smoothstep(.05,.03,min(b.x*hw/1.5,b.y/.45));vec3 al=vec3(.34,.28,.22)*(.8+.35*fbm(p*.5+vC.x*20.));vec3 Nn=normalize(N+.35*gold*vec3(sdF(N).x,.6,sdF(N).y)*sin(frame*60.));if(d<0.){vec3 sk=mix(uHaze,uShadow,sat(p.y/H))*3.4+uShadow*2.;sk+=uAccent*.10*smoothstep(H*.45,0.,p.y)*(.6+uVoice);c=sk*(1.-bar*.85)*(.8+.4*n2(p*.4));c+=lit(W,N,vec3(.01),.12,1.2);flag=.3;}else c=mix(lit(W,Nn,al,.45,.4)+al*uHaze*.8,lit(W,Nn,uKey*.35,.25,2.4)*mix(uKey,vec3(1.),.2)*1.7+uKey*uHaze*.8,gold)*1.9+al*uKey*(.3+.9*play(1.,0.,dz))*exp(-abs(p.y-2.6)*.5)*exp(-abs(abs(p.x)-vS.x*.5)*1.1)*1.6;}
else if(K==27){// coffered ceiling
vec2 g=abs(fract(vP.xz*.36)-.5);float r=max(g.x,g.y),rib=smoothstep(.36,.40,r);float ros=smoothstep(.12,.05,abs(length(fract(vP.xz*.36)-.5)-.16));c=lit(W,N,mix(uAccent*.05+vec3(.05,.04,.05),uKey*.34,max(rib,ros)),.4,.8)+mix(uShadow*.3,uKey*uHaze*.9,max(rib,ros));}
else if(K==29){// red lacquer
float b=n2(vec2(vP.x*3.+vP.z*3.,vP.y*.8));c=lit(W,N,vec3(.42,.035,.02)*(.7+.5*b),.3,.9)+vec3(.42,.035,.02)*(uShadow*1.2+uMoon(N)*3.);c*=mix(.25,1.,smoothstep(.0,.5,vP.y));}
else if(K==28){// a palm leaf, split along its ribs
float al28=1.,sp=fract(vU.x*24.),v1=vU.y;if(dist<34.&&v1>.18&&sp<.34*v1+.02)discard;if(abs(N.y)<.3)al28=.45;c=lit(W,N,al28*vec3(.030,.030,.018)*(.6+.8*(1.-v1)),.6,.25)+uShadow*.10+uHaze*(.03+.30*v1*step(.3,abs(N.y)))*sat(dot(normalize(W),uMoonD)*.5+.5)+uMoon(N)*.4;}
else if(K==25){// pine or roof under snow
float up=sat(vN.y*1.6-.1)*smoothstep(.2,.5,n2(vP.xz*2.+vP.y*3.)+vU.z*.35);vec3 al=mix(vec3(.020,.032,.034),vec3(.42,.50,.62),up);c=lit(W,N,al,.8,.1)+al*(uShadow*1.5+uMoonC*sat(dot(N,uMoonD)*.8+.35)*1.3+uSecond*.05*uVoice);}
else if(K==20){c=vec3(.003)+uShadow*.10;flag=.5;}
else if(K==21){// polished metal
vec3 g=vP;vec3 Nn=normalize(N+.10*(vec3(n3(g*3.),n3(g*3.+9.),n3(g*3.+19.))-.5));vec3 R=reflect(-V,Nn);float fr=.55+.45*pow(1.-sat(dot(Nn,V)),4.);float bnd=.35+.65*n2(vec2(atan(R.x,R.z)*3.,R.y*4.+uCam.z*.05));vec3 tint=mix(uKey,vec3(1.),.12);c=lit(W,Nn,tint*.42,.24,2.6)*mix(tint,vec3(1.),.2)*1.6+tint*fr*bnd*(uHaze*.9+uKey*.035*(1.+uKick));float gr=smoothstep(.5,.42,abs(fract(g.y*.5)-.5));c*=mix(.45,1.,gr);}
else if(K==22){// a tower that thinks: columns of light running down black glass
vec3 g=vO*vS.xyz;bool sdq=abs(N.x)>.5;float u=(sdq?g.z:g.x),y=g.y,seed=vC.x;vec2 cs=vec2(.42,.30),q=vec2(u/cs.x+50.,y/cs.y),id=floor(q),f=fract(q);float col=h11(id.x*3.1+seed*77.+(sdq?9.:0.));float sp=(3.+16.*col)*(uT*(.5+col))+uBeatN*4.*step(.6,col);float run=fract((id.y+floor(sp))/(18.+40.*h11(id.x*7.7)));float on=pow(run,5.)*step(.34,col)+step(.975,h21(id+floor(uT*6.)))*.6;on*=(.35+1.5*uVoice+.8*uKick*step(.7,col));float ch=step(.18,f.x)*step(f.x,.82)*step(.16,f.y)*step(f.y,.84)*step(.35,h21(floor(vec2(q.x*3.,q.y*4.))+id+floor(sp)));float aa=sat(1.6-dist*.012);vec3 k=mix(hue(vC.y),vec3(1.),pow(run,40.)*.6);c=vec3(.004)+uShadow*.10+lit(W,N,vec3(.008),.14,1.4)+uHaze*.5*pow(1.-sat(dot(N,V)),4.)+k*on*mix(.42,ch,aa)*1.7;float ed=min(u+(sdq?vS.z:vS.x)*.5,(sdq?vS.z:vS.x)*.5-u);c+=hue(vC.y)*smoothstep(.16,.08,ed)*(.12+2.8*line(2,-y/120.))*(.3+uPeak);if(N.y>.5)c=uShadow*.08;}
else if(K==23){// a cloud of blossom
float h=n3(vP*7.+vC.x*30.),h2=n3(vP*17.);float edge=1.-sat(dot(N,V));if(h2*.6+h*.5<edge*edge*.95)discard;vec3 al=mix(uAccent*vec3(.9,.8,1.25),vec3(.95,.74,.98),.35+.4*h)*(.40+.80*h2);c=lit(W,normalize(N+.8*(h33(floor(vP*9.))-.5)),al*.62,.8,.1)+al*(uShadow*.8+uMoonC*sat(dot(N,uMoonD)*.7+.3)*1.1)+al*.05*uVoice;}
else if(K==24){// heavy cloth
float u=vU.y*vS.x,y=vU.z;float fo=sin(u*5.2+.9*sin(u*1.7)+.5*y);vec3 Nn=normalize(N+vec3(sdF(N).x,0.,sdF(N).y)*fo*1.1);vec3 al=uAccent*.42*(.30+.65*(fo*.5+.5));c=lit(W,Nn,al,.6,.35)+al*uHaze*.8;c+=uKey*smoothstep(.012,.005,abs(y-.03))*.03*(1.+2.*play(1.,0.,dz));c+=al*uKey*(.35+1.1*play(1.,0.,dz))*exp(-y*vS.y*.42)*(.35+.65*pow(.5+.5*cos(u*1.256),2.))*2.2;if(y>.93-.05*abs(sin(u*.8)))c*=.55;}
else if(K==19){// the song's sign, standing free
vec2 uv=mix(vC.xy,vC.zw,vec2(vU.y,1.-vU.z));float d=textureLod(uType,uv,0.).x-.5;if(d<-.16)discard;float tube=exp(-abs(d-.02)*20.);vec3 k=hue(vS.z);c=(k*2.6+tube*vec3(.5))*tube*(.7+2.6*play(1.,0.,dz))+k*.10;}
else if(K==11){float b=n2(vec2(vU.y*8.,vP.y*3.));c=lit(W,N,vec3(.05,.045,.04)*(.5+b),.8,.15)+uShadow*.05+uMoon(N)*.6;}
else {vec3 al=vec3(.05)*(.6+.5*n2(vP.xz*.8+vP.y));c=lit(W,N,al,mix(.75,.35,vC.y>.8?1.:0.),.3+vC.y*.5)+uShadow*.12;}
c=fogged(c,W);o=vec4(c,flag);}`.replace(/uMoon\(N\)/g, '(uMoonC*sat(dot(N,uMoonD)*.8+.2))').replace('in vec3 vW', 'uniform vec3 uMoonC,uMoonD;in vec3 vW');

// The ground: wet road through a city, or open water.
export const GROUND_V = HEAD + `out vec3 vW;uniform vec2 uGrid;void main(){int n=int(uGrid.x),m=int(uGrid.y);int q=gl_VertexID/6,k=gl_VertexID%6;ivec2 c=ivec2(q%n,q/n)+ivec2(k==1||k==2||k==4?1:0,k==2||k==4||k==5?1:0);float u=float(c.x)/float(n)*2.-1.,v=float(c.y)/float(m);vec3 p=vec3(sign(u)*(pow(abs(u),2.6)*700.),0.,uCam.z-12.+900.*pow(v,2.4));vW=bend(p);gl_Position=uVP*vec4(vW,1.);}`;
export const GROUND = HEAD + LIGHTS + `uniform vec3 uMoonC,uMoonD;in vec3 vW;out vec4 o;
vec3 mirror(vec2 uv,vec2 off,float rough){float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFrame*5.588,vec2(.06711056,.00583715))));vec3 s=vec3(0);float w=0.;for(int i=0;i<6;i++){float k=(float(i)+j)/6.*2.-1.;vec2 q=uv+off*(1.+.5*k)+vec2(0.,k*rough*.16);float g=1.-.6*abs(k);q=clamp(q,vec2(.002),vec2(.998));s+=min(textureLod(uMir,q,rough*4.5).rgb,vec3(14.))*g;w+=g;}return s/w;}
vec2 ripple(vec2 p,float t){// rings from falling rain
vec2 i=floor(p),f=fract(p)-.5,d=vec2(0);float r=h21(i),k=fract(t*(.7+.6*r)+r*7.);vec2 c=(vec2(h21(i+3.1),h21(i+7.7))-.5)*.5;vec2 v=f-c;float l=length(v),x=(l-k*.45)*30.;d=v/max(l,.01)*sin(x)*exp(-x*x*.12)*(1.-k);return d;}
void main(){vec3 W=vW;float z=W.z+uCam.z;vec2 w=way(z);float x=W.x+uCam.x-w.x,dist=length(W);vec3 V=-normalize(W);vec4 A=land(z);vec2 uv=gl_FragCoord.xy/uRes;float tun=A.x,open=A.y;vec3 c;float fl=1.;
bool sea=uGround==1||(uGround==0&&abs(x)>9.2&&open>.5)||(uGround==4&&x>7.4+1.3*sin(z*.11)+1.1*sin(uT*.55+z*.03));
if(sea){float t=uT,d=1./(1.+dist*.02);vec2 p=vec2(x,z);vec2 g=vec2(0);float a=1.;mat2 R=mat2(.8,.6,-.6,.8);vec2 q=p*.35;for(int i=0;i<5;i++){float e=.12;float n0=n2(q+t*.35),nx=n2(q+vec2(e,0.)+t*.35),nz=n2(q+vec2(0.,e)+t*.35);g+=vec2(nx-n0,nz-n0)/e*a;q=R*q*2.07+vec2(t*.13,-t*.2);a*=.52;}
float amp=(.045+.05*uLow*uEnergy);vec3 N=normalize(vec3(-g.x*amp*1.6,1.,-g.y*amp));float F=.02+.98*pow(1.-sat(dot(N,V)),5.);vec3 m=mirror(uv,vec2(N.x*.55,N.z*.55)*mix(1.,.35,sat(dist/120.))*vec2(uRes.y/uRes.x,1.),.05+.22*sat(dist/160.));
vec3 deep=uShadow*.10+uSecond*.0025;c=deep*(1.-F)+m*F*.96+lit(W,N,uShadow*.35,.16,1.);vec3 Hh=normalize(V+uMoonD);float sp=pow(sat(dot(normalize(vec3(-g.x*amp*4.,1.,-g.y*amp*4.)),Hh)),420.);c+=uMoonC*sp*30.;float crest=uGround==0?0.:uGround==4?smoothstep(.72,.9,sin((x-7.)*.55-uT*.9+2.*n2(vec2(z*.12,uT*.1)))*.5+.5)*exp(-(x-7.)*.045)*5.:smoothstep(.62,.9,n2(p*vec2(.22,.5)+vec2(0.,-t*.6)))*n2(p*5.);c+=(uHaze*.5+uMoonC*.5)*crest*.06*(1.+uEnergy*2.);
if(uGround==1){vec2 hv=vec2(x-uHero.x,z-uHero.z);float wake=exp(-abs(abs(hv.x)-(-hv.y)*.28)*1.6)*step(hv.y,0.)*exp(hv.y*.05);c+=(uHaze*.6+uGlow*.12)*wake*.35*n2(p*3.);}}
else{float ax=abs(x);vec2 p=vec2(x,z);float road=smoothstep(8.1,8.,ax),wr=1.-tun;float big=n2(p*vec2(.16,.07)+3.),sm=n2(p*.55),fine=n2(p*9.);float pud=smoothstep(.40,.66,big*.7+sm*.38)*mix(.75,1.,uWet)*mix(1.,.6,tun);float rough=mix(.42+.12*fine,.015,pud);
vec3 al=vec3(.034,.033,.036)*(.65+.5*fine+.3*n2(p*38.));al*=1.-.18*exp(-pow((fract((x+16.)/3.6)-.5)*7.,2.)*.3);
float aaz=.02+dist*.004,aax=.02+dist*.0012;float city=uGround==0?1.:0.;float dash=smoothstep(aaz,-aaz,abs(fract(z/9.)-.5)*9.-1.6);float ln=0.;for(int i=-1;i<=1;i++){float lx=float(i)*3.7;float a=smoothstep(.09+aax,.09-aax,abs(x-lx));ln+=i==0?smoothstep(.07+aax,.07-aax,abs(abs(x)-.16)):a*dash;}ln+=smoothstep(.1+aax,.1-aax,abs(ax-7.6));ln*=.55+.45*smoothstep(.25,.6,sm+fine*.4);ln*=city;al=mix(al,vec3(.62,.6,.55),sat(ln)*.85);if(uGround==2){vec2 b=p*vec2(1.15,.8);b.x+=.5*mod(floor(b.y),2.);vec2 t=abs(fract(b)-.5);float gr=smoothstep(.5,.455,max(t.x,t.y));al=vec3(.075,.07,.068)*(.5+.6*h21(floor(b)))*gr;rough=mix(.5,rough,gr);pud*=.85;}if(uGround==3){float lf=n2(p*4.)*.6+.4*n2(p*11.);float path=smoothstep(3.4,1.6,ax+1.6*sm);al=mix(vec3(.022,.034,.016),vec3(.05,.042,.034),path)*(.35+1.1*lf);rough=.8;pud*=.8*path;}if(uGround==4){float w4=smoothstep(4.6,7.5,x+1.2*sm);rough=mix(.75,.06,w4);pud=mix(pud*.35,1.,w4);al=mix(vec3(.17,.125,.09),vec3(.06,.05,.045),w4)*(.55+.5*fine+.35*n2(p*3.));}if(uGround==5){float ice=smoothstep(.42,.58,n2(p*vec2(.10,.05)+7.)+.35*(1.-sat(ax/7.))-.1);pud=ice*.9;rough=mix(.9,.05,ice);al=mix(vec3(.42,.49,.60)*(.75+.35*n2(p*1.3)+.12*fine),vec3(.03,.05,.07),ice);}if(uGround==6){vec2 b=abs(fract(p*.5)-.5);float jt=smoothstep(.5,.488,max(b.x,b.y)),ck=mod(floor(p.x*.5)+floor(p.y*.5),2.);float vein=smoothstep(.06,0.,abs(fbm(p*.9+ck*9.)-.47))*.6;al=mix(vec3(.02,.016,.016),vec3(.26,.22,.18),ck)*(1.-vein*.5)*jt;pud=1.;rough=.03;}if(uGround==7){pud=1.;rough=.02;al=vec3(.004);}
if(road<.5&&uGround==0){vec2 t=abs(fract(p*vec2(1.1,1.1))-.5);al=vec3(.055,.053,.055)*(.6+.5*n2(floor(p*1.1)*7.3))*smoothstep(.5,.46,max(t.x,t.y));rough=.35;}
vec3 N=vec3(0,1,0);N.xz+=(vec2(n2(p*13.),n2(p*13.+50.))-.5)*mix(.09,.008,pud);vec2 rp=(ripple(p*2.1,uT*1.3)+ripple(p*3.3+7.,uT*1.1))*uWet*wr*exp(-dist*.035)*.35;N.xz+=rp*pud;N=normalize(N);
vec3 m=mirror(uv,vec2(N.x*.5*uRes.y/uRes.x,N.z*.5),rough*mix(.55,1.,sat(dist/40.)));float F=mix(.03,.055,pud)+mix(.45,.95,pud)*pow(1.-sat(dot(N,V)),5.);
if(uGround>=6)F=.16+.84*pow(1.-sat(dot(N,V)),4.);c=lit(W,N,al,mix(.5,.2,pud),mix(.35,.8,pud))+al*(uShadow*.8+uHaze*.4)+m*F*mix(1.,1.35,pud);if(uGround==5)c+=al*(uMoonC*1.0+uShadow*1.1+uSecond*.05*uVoice);if(uGround==7){vec2 b=abs(fract(p*vec2(.25,.125))-.5);float gl=smoothstep(.485-dist*.0004,.497,max(b.x,b.y));c+=uKey*gl*(.10+.9*uLow*exp(-ax*.05)+1.4*exp(-abs(fract(z*.0125-uBeatN*.5)-.5)*30.)*uKick)*exp(-dist*.012);}
// shopfronts spill onto the pavement
float shop=exp(-pow((ax-12.5)*.33,2.))*A.w;c+=al*uWindow*shop*2.2*n2(vec2(z*.13,sign(x)*9.));
// catseyes
float ce=smoothstep(.14,.0,length(vec2((ax-7.6)*1.,(fract(z/9.)-.5)*9.*.4)))*exp(-dist*.012);c+=city*mix(uKey,vec3(1),.3)*ce*1.6*(.4+uKick);
// the car's own light and shadow
if(uHero.y>.5){vec2 h=vec2(x-uHero.x,z-uHero.z);float sh=smoothstep(1.35,.6,length(max(abs(h)-vec2(.55,1.7),0.))*1.1+.2);c*=1.-.82*sh;c+=(al*3.+.006)*uGlow*(.6+2.*uVoice+.6*uKick)*exp(-dot(h-vec2(0.,-3.1),h-vec2(0.,-3.1))*.3)*.8;vec2 b=h-vec2(0.,3.);float beam=smoothstep(0.,2.,b.y)*exp(-pow(b.x/(1.+b.y*.24),2.)*1.4)*exp(-b.y*.06);c+=al*vec3(1.,.92,.8)*beam*7.;}
}
c=fogged(c,W);o=vec4(c,fl);}`;

export const SKY_V = `#version 300 es
out vec2 q;void main(){vec2 a=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));q=a*2.-1.;gl_Position=vec4(q,.99999,1.);}`;
export const SKY = HEAD + `uniform vec3 uMoonC,uMoonD;uniform float uMoonR,uBurst,uStars,uCloud,uAurora;in vec2 q;out vec4 o;
void main(){vec3 d=normalize(uR*q.x*uLens.x+uU*q.y*uLens.y+uF);if(uMirror>.5)d.y=-d.y;vec3 c=air(d);float up=max(d.y,.0);
vec2 p=d.xz/(up+.16)*1.1+vec2(uT*.012,uCam.z*.0006);float n=fbm(p*1.3),m=fbm(p*2.6+n*1.4+9.);float cl=smoothstep(.36,.78,n*.55+m*.5)*smoothstep(.0,.10,d.y);cl*=uCloud;
vec3 under=mix(uHaze*1.3,uKey*.05,.25)+uAccent*.05*uPeak*(1.+uKick)+uDawnC*uDawn*.5*exp(-up*2.);c=mix(c,under*(.45+.9*(1.-m))*exp(-up*1.5)+uShadow*.35,cl*.8);
float mo=dot(d,uMoonD);float disc=smoothstep(cos(uMoonR),cos(uMoonR*.965),mo);float face=.45+1.1*smoothstep(.3,.62,fbm(d.xy*3.2/uMoonR+4.));c+=uMoonC*(disc*face*(1.-cl*.65)*4.6+exp(-acos(clamp(mo,-1.,1.))*5.)*.35+exp(-acos(clamp(mo,-1.,1.))*16.)*.7*(1.-cl*.3));
vec3 g=floor(d*190.),f=h33(g);float st=smoothstep(.55,.0,length(fract(d*190.)-.3-f*.4))*step(.985,f.x)*uStars;c+=vec3(.8,.9,1.)*st*(1.-cl)*smoothstep(.05,.35,d.y)*(1.-uDawn)*.5*(.6+.6*sin(uT*3.*f.y+f.z*40.))*(1.-disc);
if(uAurora>.01){// northern lights: curtains the voice pulls across the sky
vec3 au=vec3(0);for(int i=0;i<3;i++){float fi=float(i);vec2 a=d.xz/(up+.22);float wv=a.y*.9+fi*1.7+.9*sin(a.x*.7+uT*.11+fi*2.)+.35*sin(a.x*2.3-uT*.17);float w=abs(fract(wv*.22)-.5);float ray=.55+.45*n2(vec2(a.x*9.+wv*2.,uT*.35+fi*9.));float cur=exp(-w*mix(16.,9.,uVoice))*ray*smoothstep(.03,.22,d.y)*exp(-up*1.1);au+=mix(uSecond,uAccent,smoothstep(.25,.75,up*1.3+.15*fi))*cur*(.55-.12*fi);}c+=au*uAurora*(.22+.85*uVoice+.25*uLevel+.3*uPeak);}
if(uSky>.9){float az=atan(d.x,d.z);float rg=.035+.075*fbm(vec2(az*3.1+uSeed,1.))+.03*n2(vec2(az*17.,3.));if(uSky>2.5)rg*=.25;if(uSky<1.5)rg*=.6;float mt=smoothstep(rg+.004,rg-.004,d.y);vec3 mc=mix(uHaze,uShadow,.45)*.55;if(uSky>1.5&&uSky<2.5)mc+=(uMoonC+uShadow)*.35*smoothstep(.4,.7,n2(vec2(az*40.,d.y*60.)))*smoothstep(rg*.35,rg,d.y);c=mix(c,mix(mc,uHaze,.35),mt*step(0.,d.y));}
o=vec4(c,1.);}`;

// Lamps seen from afar: a soft disc of light, bigger in thick air.
export const GLOW_V = HEAD + `layout(location=3)in vec4 iA;layout(location=4)in vec4 iB;out vec2 q;out vec3 vC;void main(){int k=gl_VertexID%6;q=vec2(k==1||k==2||k==4?1.:-1.,k==2||k==4||k==5?1.:-1.);vec3 p=iA.xyz;if(uMirror>.5)p.y=-p.y;vec3 W=bend(p);float D=length(W),r=iA.w*(1.6+D*.022);vC=hue(iB.x)*play(iB.y,iB.z,p.z-uCam.z)*iB.w*(1.-thick(W)*.75)*smoothstep(1.,6.,D);W+=(uR*q.x+uU*q.y)*r;W-=normalize(W)*.4;gl_Position=uVP*vec4(W,1.);if(vC.r+vC.g+vC.b<.002)gl_Position=vec4(2.,2.,2.,1.);}`;
export const GLOW = `#version 300 es
precision highp float;in vec2 q;in vec3 vC;out vec4 o;void main(){float r=dot(q,q);if(r>1.)discard;float k=1.-r;o=vec4(vC*(k*k*.10+pow(k,24.)*2.2),0.);}`;
// Shafts of light.
export const BEAM_V = HEAD + `layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=3)in vec4 iA;layout(location=4)in vec4 iB;layout(location=5)in vec4 iC;out vec3 vW,vN,vC;out float vY;
void main(){float s=iC.z*6.28,a=sin(uT*.23*(.6+iC.z)+s)*.5+iB.w,b=cos(uT*.19*(.6+iC.z)+s*2.)*.45-.25;vec3 p=aP*iB.xyz,n=normalize(aN);vec3 up=normalize(vec3(sin(a),cos(a)*cos(b),sin(b)));if(iB.y<0.){up=vec3(0,1,0);}vec3 x=normalize(cross(up,vec3(0,0,1))),z=cross(x,up);p=x*p.x+up*p.y+z*p.z;vN=x*n.x+z*n.z;vec3 q=iA.xyz+p;if(uMirror>.5){q.y=-q.y;vN.y=-vN.y;}vW=bend(q);vY=aP.y;float gate=iB.y<0.?1.:land(iA.z-70.).z;vC=hue(iC.x)*play(iC.y,iC.z,(iA.z-uCam.z)*.6)*gate;gl_Position=uVP*vec4(vW,1.);}`;
export const BEAM = HEAD + `in vec3 vW,vN,vC;in float vY;out vec4 o;void main(){float f=abs(dot(normalize(vN),normalize(vW)));vec3 d=normalize(vW);float k=pow(f,3.)*pow(1.-vY,1.6)*(.65+.5*n3(vec3(vW.xy+uCam.xy,vW.z+uCam.z)*.08-vec3(0,uT*.2,0)));o=vec4(vC*k*.16*(1.-thick(vW)*.5),0.);}`;
// Free-standing words in the air: the title, and the lyrics when you want them.
// Words are part of the place. Each place has its own way of holding them, and in all of them a word grows heavier
// the harder it is sung: uStyle 0 neon, 1 risen from the water, 2 bulbs on a string, 3 petals and fireflies, 4 a wall of light,
// 5 northern lights, 6 gold, 7 a follow-spot, 8 handwriting, 9 code.
export const WORDS_V = HEAD + `uniform vec4 uAt,uSize,uRect;uniform int uStyle;uniform float uAge;out vec2 q;out vec3 vW;out float vL;void main(){int cell=gl_VertexID/6,k=gl_VertexID%6;vec2 c=vec2(float(cell%40),float(cell/40));q=(c+vec2(k==1||k==2||k==4?1.:0.,k==2||k==4||k==5?1.:0.))/vec2(40.,2.);if(uStyle==5)q.y*=2.6;float u=q.x-.5,W=uSize.x;vec3 p=vec3(uAt.x+u*W,uAt.y+q.y*uSize.y,uAt.z);vL=1.;
if(uStyle==1)p.y+=(sin(p.x*1.3+uT*1.6)*.5+sin(p.x*.7-uT*1.1)*.5)*uSize.y*.07;
if(uStyle==2){float sag=1.-4.*u*u;p.y-=sag*uSize.y*.45-uSize.y*.2;p.z+=sin(uT*1.7+u*5.)*uSize.y*.18;p.y+=abs(sin(uBeatN*3.14159))*uSize.y*.06;}
if(uStyle==6){float a=.38*sin(uT*.55+uAge)*exp(-uAge*.12)+.75*exp(-uAge*2.4);p.x=uAt.x+u*W*cos(a);p.z+=u*W*sin(a);vL=a;}
if(uStyle==3||uStyle==5)p.y+=sin(u*4.+uT*.8)*uSize.y*.05;
if(uMirror>.5)p.y=-p.y;vec2 w=way(uAt.z);vW=vec3(p.x+w.x,p.y+w.y,p.z)-uCam;gl_Position=uVP*vec4(vW,1.);}`;
export const WORDS = HEAD + `uniform vec4 uAt,uSize,uRect;uniform vec3 uInk,uRim;uniform float uShow,uSung,uAge,uOut;uniform int uStyle;uniform sampler2D uText;in vec2 q;in vec3 vW;in float vL;out vec4 o;
float at(vec2 k){k=clamp(k,0.,1.);return textureLod(uText,mix(uRect.xy,uRect.zw,vec2(k.x,1.-k.y)),0.).x-.5;}
void main(){vec2 k=q;float asp=uSize.x/uSize.y;vec2 g=vec2(k.x*asp,k.y);float s=smoothstep(uSung+.03,uSung-.03,k.x),head=exp(-abs(k.x-uSung)*asp*.9)*step(-.05,uSung)*step(uSung,1.04),force=uVoice*(.35+head);
if(uStyle==1){float low=smoothstep(.62,.0,k.y);k.x+=sin(k.y*46.-uT*4.)*.026/asp*low*(1.+uVoice)+(n2(vec2(k.y*24.,uT*2.))-.5)*.10*uOut;}
if(uStyle==9){float un=smoothstep(-.02,.10,k.x-uSung);vec2 cs=vec2(.5,1.);float id=floor(g.x/.42);float r=h21(vec2(id,floor(uT*18.)));k.x+=(floor(r*9.)-4.)*.42/asp*un*.999;k.y+=(step(.86,h21(vec2(floor(k.y*14.),floor(uT*12.))))-.0)*.05*(un+uOut);}
float d=at(k),px=min(fwidth(d)*.8,.075)+.001;vec3 c;float a;float w=d+.085*force+px*.35;
if(uStyle==0){// a tube of gas behind a dark street: it stutters on, and buzzes where the voice is
float on=mix(.10,1.,s)*(.85+.15*sin(uT*61.+k.x*9.)*head)*(uAge<.35?step(.35,h11(floor(uT*22.)+3.)):1.);float tube=exp(-abs(w-.045)*34.),core=exp(-abs(w-.045)*90.);c=(uRim*tube*2.4+uInk*core*1.8)*on+uRim*exp(-max(-w,0.)*7.)*smoothstep(-.5,-.2,w)*.16*on+uInk*.05*smoothstep(-px,px,d);a=max(tube*.4,smoothstep(-.42,-.05,d)*.5);}
else if(uStyle==1){// moonlight in the shape of words, breaking up near the surface
float fill=smoothstep(-px,px,w),cut=smoothstep(.02,.22,k.y+.10*sin(k.y*60.-uT*5.)-.06);c=uInk*fill*(.20+1.5*s)*mix(.45,1.,cut)+uRim*exp(-abs(w)*22.)*(.15+.8*s)+uRim*exp(-max(-w,0.)*8.)*smoothstep(-.5,-.2,w)*.12*s;c*=mix(1.,cut,.55);a=max(fill*.85*cut,smoothstep(-.45,-.02,d)*.55);}
else if(uStyle==2){// bulbs
vec2 b=g*13.;vec2 f=fract(b)-.5;float bulb=smoothstep(.36,.18,length(f))+.35*exp(-dot(f,f)*9.),m=smoothstep(-.02,.05,at((floor(b)+.5)/13./vec2(asp,1.))+.085*force);float run=.65+.35*step(.5,fract((floor(b.x)+floor(b.y))*.25-uT*3.));vec3 k3=mix(uRim,uInk*1.3,step(.5,fract(floor(b.x/6.)*.5)));float rim=smoothstep(.10,.02,abs(w+.10));c=k3*bulb*m*(.16+2.1*s*mix(1.,run,.5+.5*head))+uRim*rim*(.10+.30*s)+uInk*.22*smoothstep(-px,px,w)*s;a=smoothstep(-.45,-.08,d)*.80;}
else if(uStyle==3){// petals and sparks that find each other, and let go again
float t0=max(1.-uAge*1.3,0.)+uOut*1.2+(1.-smoothstep(-.10,.02,uSung-k.x))*.0;vec2 pt=g*20.;vec2 ip=floor(pt);vec2 of=(vec2(h21(ip),h21(ip+7.))-.5);vec2 f=fract(pt)-.5-of*.35;float r=h21(ip+3.);float m=smoothstep(-.03,.04,at((ip+.5)/20./vec2(asp,1.)));float pet=smoothstep(.55,.25,length(f*vec2(1.,1.35)))*m*smoothstep(t0-.1,t0+.15,r+.12);float fill=smoothstep(-px,px,w)*smoothstep(t0,t0+.5,n2(g*7.)+.25);c=uInk*fill*(.26+1.1*s)+mix(uRim,uInk,r)*pet*(.12+.7*s)*(.7+.6*sin(uT*5.*r+r*40.))+uRim*exp(-max(-w,0.)*9.)*smoothstep(-.5,-.2,w)*.13*(.3+s)*(1.-t0);a=max(fill*.6,smoothstep(-.4,-.05,d)*.38*(1.-sat(t0)));}
else if(uStyle==4){// solid light, sliced by the bass
float sl=step(.12,fract(k.y*22.));float gl=(h21(vec2(floor(k.y*9.),floor(uT*24.)))-.5)*.03*(uKick+3.*uOut);w=at(k+vec2(gl,0.))+.085*force;float fill=smoothstep(-px,px,w);c=uInk*fill*sl*(.5+1.1*exp(-uAge*3.)+.6*uKick)+uRim*exp(-abs(w)*26.)*1.3+uRim*exp(-max(-w,0.)*7.)*smoothstep(-.5,-.2,w)*.14;a=max(fill*.85,smoothstep(-.42,-.05,d)*.45);}
else if(uStyle==5){// thin letters, and the light that rises from them
float fill=smoothstep(-px,px,w+.02)*step(k.y,1.);float cur=0.;float ji=n2(gl_FragCoord.xy*.71)*.07;for(int i=1;i<=26;i++){float fi=float(i);vec2 kk=vec2(k.x+.006*sin(k.y*5.+uT*1.4+k.x*18.),k.y-fi*.066-ji);if(kk.y<0.)break;if(kk.y<1.)cur+=smoothstep(-.06,.05,at(kk))*exp(-fi*.115)*.40;}float ray=.45+.55*n2(vec2(g.x*13.,uT*.7));vec3 au=mix(uSecond,uAccent,sat(k.y*.42-.1));c=uInk*fill*(.35+1.35*s)+au*cur*ray*(.05+.62*s*(.4+1.1*uVoice))*exp(-k.y*.5);a=max(fill*.6,k.y<1.?smoothstep(-.4,-.05,d)*.32:0.);}
else if(uStyle==6||uStyle==7){// raised metal
float e=.004;vec2 n=vec2(at(k+vec2(e/asp,0.)*4.)-at(k-vec2(e/asp,0.)*4.),at(k+vec2(0.,e)*4.)-at(k-vec2(0.,e)*4.))*9.*smoothstep(.22,.0,w);float fill=smoothstep(-px,px,w);float sw=k.x*asp*.35-uT*.55+vL*3.+n.x*.8+n.y*.5;float gl=pow(.5+.5*sin(sw*3.),18.)*1.7+.35+.45*max(0.,n.y)+.3*max(0.,-n.x);if(uStyle==6){c=uKey*fill*gl*(.16+1.25*s)+uInk*fill*pow(.5+.5*sin(sw*3.),60.)*1.6*s+uKey*exp(-max(-w,0.)*9.)*smoothstep(-.5,-.2,w)*.10*s;}else{// the lamp finds each word as it is sung
vec2 cp=vec2((clamp(uSung,.0,1.)-.5)*1.02+.5,.5);vec2 dd=(k-cp)*vec2(asp,1.);float r=1.15+.35*uVoice;float disc=smoothstep(r,r*.72,length(dd*vec2(1.,.9)));disc*=smoothstep(0.,.10,q.x)*smoothstep(1.,.90,q.x)*smoothstep(0.,.22,q.y)*smoothstep(1.,.78,q.y);float seen=max(smoothstep(r,r*.72,abs(dd.x)),s*.32);c=mix(uInk,uKey,.25)*fill*(.10+.9*n.y*.2+.03)*.4+uInk*fill*seen*(1.15+.4*n.y)+uAccent*disc*.05*(1.-fill)+uRim*exp(-abs(w)*26.)*seen*.45;a=max(fill*.8,max(disc*.16,smoothstep(-.4,-.05,d)*.4));}if(uStyle==6)a=max(fill*.85,smoothstep(-.42,-.05,d)*.45);}
else if(uStyle==8){// written by hand, one stroke at a time
float pen=smoothstep(uSung+.05,uSung-.01,k.x+.03*(k.y-.5));float fill=smoothstep(-px,px,w+.01);float wet=exp(-abs(k.x-uSung)*asp*1.6);c=uInk*fill*pen*(1.+.9*wet)+uRim*exp(-abs(w)*20.)*pen*(1.-fill)*(.10+.7*wet)+uInk*wet*exp(-dot(vec2((k.x-uSung)*asp,k.y-.45-.2*sin(uT*17.)),vec2((k.x-uSung)*asp,k.y-.45-.2*sin(uT*17.)))*30.)*2.*step(uSung,1.02);a=max(fill*.9,smoothstep(-.46,-.02,d)*.60)*pen;}
else{// code
float fill=smoothstep(-px,px,w);float sc=.62+.38*step(.35,fract(k.y*16.));float cur=smoothstep(.30/asp,.20/asp,abs(k.x-uSung-.25/asp))*step(.22,k.y)*step(k.y,.82)*step(uSung,1.02)*step(.0,uSung);c=mix(uRim*.55,uInk,s)*fill*sc*(.28+1.35*s+1.2*head)+uRim*cur*1.6+uRim*exp(-max(-w,0.)*9.)*smoothstep(-.5,-.2,w)*.13*(.2+s);a=max(max(fill,cur)*.8,smoothstep(-.42,-.05,d)*.55);}
c*=uShow;a*=min(1.,uShow);o=vec4(c*(1.-thick(vW)*.55),a);}`;
// Small things in the air: rain, sparks, fireflies, petals. Each has a fixed home in the world and the world is tiled with them.
export const BITS_V = HEAD + `uniform int uKind;uniform float uAmount;out vec2 q;out vec4 vC;flat out float vR;void main(){int i=gl_VertexID/6,k=gl_VertexID%6;q=vec2(k==1||k==2||k==4?1.:-1.,k==2||k==4||k==5?1.:-1.);vec3 r=h33(vec3(float(i)*.731+.1,float(i)*1.37,uSeed)),B=uKind==0?vec3(26.,16.,34.):vec3(50.,18.,80.);vec3 p=r*B;float t=uT;
vec3 drift=uKind==0?vec3(1.2,-19.-r.x*5.,0.)*t:uKind==1?vec3(sin(t*.5+r.x*40.)*1.5,sin(t*.7+r.y*40.)*1.,0.)+vec3(0,t*.15,0):uKind==4?vec3(sin(t*.7+r.x*40.)*1.1-t*.8,-t*(1.+.9*r.y),cos(t*.6+r.z*30.)*.8):uKind==2?vec3(sin(t*1.1+r.x*40.)*1.2,-t*(.9+r.y),cos(t+r.z*30.)):vec3(sin(t+r.x*40.)*.8+t*.4,t*(1.2+2.4*r.y),0.);p+=drift;vec3 cam=vec3(uCam.x-way(uCam.z).x,uCam.y-way(uCam.z).y,uCam.z);vec3 o=vec3(cam.x-B.x*.5,uKind==0?cam.y-5.:-.2,cam.z-1.);p=mod(p-o,B)+o;vec3 W=bend(p);float D=length(W);vR=r.z;
float alive=step(r.x*.999,uAmount)*(1.-land(p.z).x);float f=smoothstep(B.z,B.z*.6,W.z)*smoothstep(.3,1.6,D);
if(uKind==0){vec3 v=vec3(1.2,-20.,0.);vec3 a=W-v*.011,b=W+v*.011;b.z-=.0;vec3 s=normalize(cross(b-a,W))*(.004+D*.0007);vec3 P=mix(a,b,q.y*.5+.5)+s*q.x;vC=vec4((uKey*.5+uHaze*2.+uAccent*.3*uPeak)*.10*f*alive*(.5+uKick*.6),0.);gl_Position=uVP*vec4(P,1.);}
else{float sz=uKind==4?.028+.035*r.z:uKind==1?.05+.05*r.z:uKind==2?.10+.08*r.z:.018+.03*r.z;float pulse=uKind==1?pow(.5+.5*sin(t*(.8+r.x*1.6)+r.y*60.),3.)*(.4+1.4*uVoice)+.05+uKick*.4*step(.7,r.y):uKind==3?.6+1.2*uKick:1.;float c=cos(t*2.*(r.x-.5)+r.y*6.),s=sin(t*2.*(r.x-.5)+r.y*6.);vec2 e=mat2(c,-s,s,c)*(q*(uKind==2?vec2(1.,.6*abs(sin(t*3.*r.z+r.x*9.))+.15):vec2(1.)));vC=vec4((uKind==4?(vec3(.5,.56,.66)*(.5+uShadow*3.)+uSecond*.12*uVoice):uKind==2?mix(uAccent,uKey,step(.6,r.z))*.5:uKind==1?mix(uGlow,uKey,r.z)*3.4:mix(uKey,uAccent,r.z)*4.)*pulse*f*alive*(1.-thick(W)),float(uKind));gl_Position=uVP*vec4(W+(uR*e.x+uU*e.y)*sz*(uKind==1?1.8:1.),1.);}
if(alive<.5)gl_Position=vec4(2.,2.,2.,1.);}`;
export const BITS = `#version 300 es
precision highp float;in vec2 q;in vec4 vC;flat in float vR;out vec4 o;void main(){if(vC.w<.5){o=vec4(vC.rgb*(1.-q.x*q.x)*(1.-q.y*q.y),0.);return;}float r=dot(q,q);if(r>1.)discard;o=vec4(vC.rgb*(vC.w>1.5&&vC.w<2.5?smoothstep(1.,.7,r):pow(1.-r,2.)+pow(1.-r,12.)*2.),0.);}`;
// Fireworks: every spark thrown from one point, slowed by the air, pulled down.
export const BURST_V = HEAD + `uniform vec4 uAt;uniform vec3 uInk,uRim;uniform float uAge;out vec2 q;out vec3 vC;void main(){int i=gl_VertexID/6,k=gl_VertexID%6;q=vec2(k==1||k==2||k==4?1.:-1.,k==2||k==4||k==5?1.:-1.);float fi=float(i);vec3 r=h33(vec3(fi*.73,fi*1.91,uAt.w*77.));float a=r.x*6.283,z=r.y*2.-1.;vec3 d=vec3(cos(a)*sqrt(1.-z*z),z,sin(a)*sqrt(1.-z*z));float v=uSizeR*(.82+.18*r.z),t=uAge;vec3 p=uAt.xyz+d*v*(1.-exp(-t*2.6))+vec3(0,-1.6*t*t,0);vec3 p0=uAt.xyz+d*v*(1.-exp(-max(t-.13,0.)*2.6))+vec3(0,-1.6*max(t-.13,0.)*max(t-.13,0.),0);if(uMirror>.5){p.y=-p.y;p0.y=-p0.y;}vec3 A=bend(p),B=bend(p0);vec3 ax=A-B;float D=length(A);ax/=max(length(ax),1e-3);vec3 s=normalize(cross(ax,A))*(.10+D*.0017);float f=exp(-t*1.5)*(1.-.5*step(.5,fract(t*9.+r.z*7.))*smoothstep(.8,1.5,t));vC=mix(uInk,uRim,smoothstep(.0,.9,t)*.9)*f*(9.+5.*exp(-t*9.))*smoothstep(0.,.06,t);gl_Position=uVP*vec4(mix(B,A,q.y*.5+.5)+s*q.x+ax*q.y*.1,1.);}`.replace('uniform vec4 uAt;', 'uniform vec4 uAt;uniform float uSizeR;');
export const BURST = `#version 300 es
precision highp float;in vec2 q;in vec3 vC;out vec4 o;void main(){o=vec4(vC*(1.-q.x*q.x)*(.3+.7*(q.y*.5+.5)),0.);}`;

// ── Light in the air, camera, film ──
const QUAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;in vec2 uv;out vec4 o;uniform sampler2D uSrc,uB,uC,uDepth;uniform vec2 uPx,uRes,uLens;uniform vec3 uR,uU,uF;uniform float uT,uDt,uFrame,uAspect;
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p+uFrame*5.588238,vec2(.06711056,.00583715))));}
const float NEAR=.2,FAR=1600.;float away(float z){return 2.*NEAR*FAR/(FAR+NEAR-(z*2.-1.)*(FAR-NEAR));}vec3 ray(vec2 p){p=p*2.-1.;return uR*p.x*uLens.x+uU*p.y*uLens.y+uF;}
`;
// How much light each lamp leaves in the mist between you and what you see.
export const HAZE = QUAD + `
#define NL 18
uniform vec4 uL[NL],uLC[NL];uniform int uNL;uniform float uThick;void main(){float w=away(textureLod(uDepth,uv,0.).x);vec3 r=ray(uv);float l=length(r),t=min(w*l,240.);vec3 d=r/l,c=vec3(0);for(int i=0;i<uNL;i++){vec3 q=-uL[i].xyz;float b=dot(d,q),h=sqrt(max(dot(q,q)-b*b,.12));float k=(atan((t+b)/h)-atan(b/h))/h;float lo=max(-b,0.);vec3 near=d*min(lo,t)+q;float dn=mix(1.,smoothstep(.9,-.6,near.y/max(length(near),.1)),uLC[i].w*.8);float R=uL[i].w;c+=uLC[i].rgb*k*dn*smoothstep(R*1.6,R*.4,h);}o=vec4(c*uThick,1.);}`;
export const JOIN = QUAD + `void main(){o=texture(uSrc,uv);vec3 s=vec3(0);float d=away(textureLod(uDepth,uv,0.).x),w=0.;for(int i=0;i<4;i++){vec2 q=uv+(vec2(i&1,i>>1)*2.-1.+(ign(gl_FragCoord.xy)-.5))*uPx;float e=away(textureLod(uDepth,q,0.).x),k=1./(.02+abs(e-d)/d);s+=texture(uB,q).rgb*k;w+=k;}o.rgb+=s/w;if(!(o.r+o.g+o.b<4e3))o.rgb=vec3(0);}`;
// Steady the picture over time, following every point back to where it was.
const PREV = `uniform mat4 uPVP;uniform vec3 uMove;vec2 before(vec2 p,float a){if(a<.25)return p;vec3 W=ray(p)*away(textureLod(uDepth,p,0.).x)+uMove;vec4 c=uPVP*vec4(W,1.);return c.w<.05?p:c.xy/c.w*.5+.5;}
`;
export const STEADY = QUAD + PREV + `vec3 T(vec3 c){return c/(1.+max(c.r,max(c.g,c.b)));}vec3 I(vec3 c){return c/max(1.-max(c.r,max(c.g,c.b)),.002);}uniform float uKeep;void main(){vec4 s=texture(uSrc,uv);vec3 c=T(s.rgb),a=c,b=c,m=vec3(0);for(int i=0;i<9;i++){vec3 q=T(texture(uSrc,uv+vec2(i%3-1,i/3-1)*uPx).rgb);a=min(a,q);b=max(b,q);m+=q;}m/=9.;vec2 p=before(uv,s.a);vec3 h=T(texture(uB,p).rgb);a=mix(m,a,1.1);b=mix(m,b,1.1);h=clamp(h,a,b);float k=uKeep;if(p!=clamp(p,0.,1.)||(s.a>.25&&s.a<.75))k=0.;o=vec4(I(mix(c,h,k)),s.a);}`;
// An open shutter: what moves fast across the eye becomes a streak.
export const SHUTTER = QUAD + PREV + `uniform float uOpen;void main(){vec4 s=texture(uSrc,uv);vec2 v=(uv-before(uv,s.a))*uOpen;float l=length(v);v*=min(1.,.09/max(l,1e-5));if(l<.0008){o=s;return;}float j=ign(gl_FragCoord.xy)-.5;vec3 c=vec3(0);float w=0.;for(int i=0;i<11;i++){vec2 q=uv+v*((float(i)+j)/10.-.5);vec4 t=texture(uSrc,q);float k=t.a<.25&&s.a>.25?.0:1.;c+=min(t.rgb,vec3(40.))*k;w+=k;}o=vec4(c/max(w,1.),s.a);}`;
const FILM = `
// Filmic response: deep but open shadows, colours that keep their hue as they get bright and only the hottest light turns white.
vec3 film(vec3 x){float p=max(x.r,max(x.g,x.b));if(p<1e-6)return vec3(0);vec3 r=x/p;float a=p*1.05,q=a*(2.51*a+.03)/(a*(2.43*a+.59)+.14);float w=1.-1./(1.+.10*max(p-.55,0.));r=mix(r,vec3(1),w);vec3 per=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14);return clamp(mix(r*q,per,.35),0.,1.);}
`;
export const DOWN = QUAD + `uniform float uFirst;void main(){vec3 a=min(texture(uSrc,uv).rgb,vec3(50.)),s=vec3(0);if(!(a.r+a.g+a.b<200.))a=vec3(0);float w=0.;for(int i=0;i<4;i++){vec2 d=(vec2(i&1,i>>1)*2.-1.)*uPx;vec3 c=min(texture(uSrc,uv+d).rgb,vec3(50.));if(!(c.r+c.g+c.b<200.))c=vec3(0);float k=uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))):1.;s+=c*k;w+=k;}float k=uFirst>.5?4./(1.+max(a.r,max(a.g,a.b))):4.;o=vec4((s+a*k)/(w+k),1.);}`;
export const UP = QUAD + `void main(){vec2 d=uPx;vec3 s=texture(uSrc,uv+vec2(-2.*d.x,0)).rgb+texture(uSrc,uv+vec2(2.*d.x,0)).rgb+texture(uSrc,uv+vec2(0,2.*d.y)).rgb+texture(uSrc,uv-vec2(0,2.*d.y)).rgb+2.*(texture(uSrc,uv+d).rgb+texture(uSrc,uv-d).rgb+texture(uSrc,uv+vec2(d.x,-d.y)).rgb+texture(uSrc,uv+vec2(-d.x,d.y)).rgb);o=vec4(s/12.*uT,1.);}`;
// Fast music can turn a pulse into strobing. Each part of the picture counts its own flashes, and past about three a second the swing is softened there.
export const GUARD = QUAD + FILM + `uniform float uExpose,uLimit;void main(){vec4 e=texture(uB,uv);float L=dot(film(texture(uSrc,uv).rgb*uExpose),vec3(.2126,.7152,.0722));L=L<1e4?pow(max(L,0.),.8):0.;if(!(e.x>0.&&e.x<9.)){o=vec4(1.+L,L,0.,1.);return;}
float d=sign(e.x),x=abs(e.x)-1.,n=0.;for(int i=0;i<9;i++)n+=textureLod(uB,uv+vec2(i%3-1,i/3-1)*uPx*1.5,0.).z/9.;n*=exp(-uDt*1.43);bool up=L-x>=.07,dn=x-L>=.07;if((up&&d<0.)||(dn&&d>0.))n+=1.;if(up){d=1.;x=L;}else if(dn){d=-1.;x=L;}else x=d>0.?max(x,L):min(x,L);
float s=mix(e.y,L,1.-exp(-uDt*2.5)),g=1./(1.+max(0.,n-uLimit)*2.5);o=vec4(d*(1.+x),s,n,clamp((s+(L-s)*g)/max(L,.002),.25,1.8));}`;
export const LENS = QUAD + FILM + `uniform float uExpose,uBloom,uFringe,uGrain,uFade,uSat,uVig;uniform vec3 uShade,uTint;void main(){vec2 c=uv-.5;float r2=dot(c*vec2(uAspect,1.),c*vec2(uAspect,1.));vec2 d=c*uFringe*r2;vec3 s=vec3(texture(uSrc,uv+d).r,texture(uSrc,uv).g,texture(uSrc,uv-d).b);if(!(s.r+s.g+s.b<1e4))s=vec3(0);vec3 b=texture(uB,uv).rgb;s=mix(s,b,uBloom);
float keep=0.;for(int i=0;i<9;i++)keep+=textureLod(uC,uv+vec2(i%3-1,i/3-1)*uPx*1.3,0.).w/9.;s*=uExpose*mix(1.,smoothstep(1.15,.25,length(c*vec2(mix(1.,uAspect,.4),1.))),uVig);s=film(s*keep);s=mix(s,s*s*(3.-2.*s),.45);float l=dot(s,vec3(.2126,.7152,.0722));s=max(vec3(0),mix(vec3(l),s,uSat));
// split tone: the shadows lean to the colour of the night, the lights to the colour of the lamps
s+=uShade*(1.-smoothstep(0.,.16,l))*.022;s*=mix(vec3(1),uTint,.18*smoothstep(.2,.8,l));s=pow(s,vec3(1./2.2));float g=h21(gl_FragCoord.xy+fract(uT*7.13)*311.)+h21(gl_FragCoord.xy+fract(uT*3.71)*173.)-1.;s+=g*uGrain*(1.-.65*l);o=vec4(s*uFade,1.);}`;
