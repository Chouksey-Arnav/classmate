import { add, box, cross, hex, mult, norm, place, view } from './maths.js';

// A small renderer for one room. The soft light that bounces round the room was worked out beforehand and sits on every point
// of the meshes, once for the sun and once for the sky, so the time of day can change. Everything else is worked out live: the
// sun through the windows, shadows, light shining through paper, reflections in the floor and in steel, light shafts in the
// air, depth of field, glow and film grain.

// The room in metres (the same numbers as in the model): half width, back wall, and the windows on the right wall.
const ROOM = `const float W=5.,D0=-4.4,D1=6.4,TOP=3.5; const float PI=3.14159265;`;
const NOISE = `float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }`;
const WINDOWS = `float slot(float x,float a,float b,float s){ return smoothstep(a-s,a+s,x)*(1.-smoothstep(b-s,b+s,x)); }
float bar(float d,float w,float s){ float k=max(s,w); return 1.-min(1.,w/k)*exp(-d*d/(k*k)*1.4); }
float panes(vec2 q,float s){ float h=slot(q.y,.80,3.02,s)*bar(q.y-1.54,.020,s)*bar(q.y-2.28,.020,s), m=0.; for(int i=0;i<3;i++){ float z=q.x+2.55-2.5*float(i); m+=slot(z,-.92,.92,s)*bar(z,.024,s); } return h*m; }
float through(vec3 p,vec3 sun){ float t=(W-p.x)/sun.x; vec3 q=p+sun*t; return panes(q.zy,.004+.0065*t); }`;
const LIGHT = `uniform vec3 uEye,uSun,uSunCol,uSkyCol,uLampAt,uLampCol; uniform sampler2D uShade; varying vec3 vW,vN; varying vec4 vS;
float depthOf(vec2 p){ return dot(texture2D(uShade,p),vec4(1.,1./255.,1./65025.,1./16581375.)); }
float shade(float bias){ vec3 p=vS.xyz*.5+.5; if(p.x<.004||p.y<.004||p.x>.996||p.y>.996||p.z>1.) return 1.; float a=ign(gl_FragCoord.xy)*6.283,s=0.; mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
  float d=0.,n=0.; for(int i=0;i<6;i++){ float f=float(i); vec2 o=r*vec2(cos(f*2.39996),sin(f*2.39996))*sqrt((f+.5)/6.)*14./TEXELS; float z=depthOf(p.xy+o); if(z<p.z-bias){ d+=z; n+=1.; } } if(n<.5) return 1.; float wide=clamp((p.z-d/n)*SPAN*.011*TEXELS/REACH,1.1,11.);
  for(int i=0;i<12;i++){ float f=float(i); vec2 o=r*vec2(cos(f*2.39996),sin(f*2.39996))*sqrt((f+.5)/12.)*wide/TEXELS; s+=step(p.z-bias*(1.+wide*.35),depthOf(p.xy+o)); } return s/12.; }
// what a shiny thing at p sees in direction r: the nearest wall, the windows in it, the sun on the floor
vec3 around(vec3 p,vec3 r,float rough){ vec3 k=vec3(r.x>0.?W:-W,r.y>0.?TOP:0.,r.z>0.?D1:D0); vec3 t3=(k-p)/(r+vec3(equal(r,vec3(0.)))*1e-5); float t=min(t3.x,min(t3.y,t3.z)); vec3 h=p+r*t; float s=.01+rough*rough*t*1.3; vec3 amb=uSkyCol*.17+uSunCol*.030;
  if(t==t3.y) return r.y>0.?amb*.8:amb*vec3(.50,.33,.21)+uSunCol*vec3(.42,.26,.14)*.34*through(h,uSun)*(1.-rough*.5);
  vec3 c=amb*vec3(.75,.71,.65); if(t==t3.x&&r.x>0.) c=mix(c,uSkyCol*2.1+uSunCol*.30,panes(h.zy,s)); if(t==t3.z&&r.z<0.&&abs(h.x)<2.15&&h.y>1.02&&h.y<2.42) c*=.12; return c; }
float ggx(vec3 n,vec3 h,float a){ float d=max(dot(n,h),0.),a2=a*a,q=d*d*(a2-1.)+1.; return a2/(PI*q*q); }
vec3 glints(vec3 N,vec3 V,float rough,vec3 f0,float sh,float seen){ vec3 H=normalize(uSun+V); float nv=max(dot(N,V),.02),nl=max(dot(N,uSun),0.); vec3 F=f0+(1.-f0)*pow(1.-max(dot(V,H),0.),5.); float a=max(rough*rough,.012); vec3 s=uSunCol*F*min(ggx(N,H,a),40.)*nl/(4.*mix(nv*nl+.02,1.,.5))*sh;
  vec3 Fe=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.); return s+around(vW,reflect(-V,N),rough)*Fe*seen; }
vec3 lamp(vec3 N){ vec3 d=uLampAt-vW; float q=dot(d,d); return uLampCol*max(0.,dot(N,d)/sqrt(q)*.8+.2)/(q+.10); }`;
const HEAD = `precision highp float; ${ROOM} ${NOISE} ${WINDOWS} ${LIGHT} vec4 result(vec3 c){ return vec4(min(c,vec3(60.)),length(vW-uEye)); }`;

const STILL_VS = `precision highp float; attribute vec4 aP; attribute vec4 aN; attribute vec3 aA,aB; uniform mat4 uVP,uSM,uM; uniform float uQ; varying vec3 vW,vN,vL,vA,vB; varying vec4 vS; varying float vK;
void main(){ vL=aP.xyz/uQ; vW=(uM*vec4(vL,1.)).xyz; vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*aN.xyz; vK=aP.w; vA=aA*aA*2.; vB=aB*aB*2.; vS=uSM*vec4(vW,1.); gl_Position=uVP*vec4(vW,1.); }`;
const STILL_FS = `${HEAD} varying vec3 vL,vA,vB; varying float vK; uniform vec3 uShell; uniform sampler2D uArt,uMirror; uniform vec4 uView; uniform float uDay,uMirrorOn,uLamps;
void main(){ vec3 N=normalize(vN),V=normalize(uEye-vW); float k=floor(vK+.5); if(uMirrorOn<.5&&k==5.) discard; vec3 c=vec3(.66,.63,.58),f0=vec3(.04); float rough=.85,metal=0.; vec3 more=vec3(0.);
  if(k<.5){ c=uShell; rough=.36+.08*vnoise(vL.xy*900.); N=normalize(N+(vec3(vnoise(vL.xy*700.),vnoise(vL.yz*700.),vnoise(vL.zx*700.))-.5)*.05); }
  else if(k<1.5){ metal=1.; f0=vec3(.70,.69,.67); rough=.25; }
  else if(k<2.5){ float g=vnoise(vec2(vL.x*9.+vnoise(vL.xz*vec2(3.,2.))*1.5,vL.z*1.6)),g2=vnoise(vec2(vL.x*190.,vL.z*7.)); c=mix(vec3(.66,.45,.26),vec3(.50,.31,.165),g*.6+g2*.35); rough=.30; if(vL.y<.7515) c*=vec3(.66,.58,.5); }
  else if(k<3.5){ c=vec3(.025); rough=.6; }
  else if(k<4.5){ c=vec3(.64,.61,.56); rough=.92; }
  else if(k<5.5){ // boards
    float w=.135,id=floor(vW.x/w),off=hash(vec2(id,3.))*7.; float row=floor((vW.z+off)/1.5); vec2 cell=vec2(id,row); float fx=fract(vW.x/w),fz=fract((vW.z+off)/1.5); float far=length(vW-uEye); float tone=hash(cell+.7); float g=vnoise(vec2(vW.x*46.+tone*90.,vW.z*2.6+tone*50.)),g2=vnoise(vec2(vW.x*210.,vW.z*9.));
    c=mix(vec3(.50,.315,.175),vec3(.35,.205,.108),tone*.7+.35*(g-.3)+.14*(g2-.5)); float gap=smoothstep(.0,.013+.002*far,fx)*smoothstep(1.,.987-.002*far,fx)*smoothstep(0.,.0012+.0004*far,fz); c*=mix(.38,1.,gap); rough=.26+.14*g; N=normalize(N+vec3(vnoise(vW.xz*vec2(38.,5.))-.5,0.,vnoise(vW.xz*vec2(30.,6.)+9.)-.5)*.022); }
  else if(k<6.5){ float n=vnoise(vW.xy*vec2(1.6,2.4)+3.)*.6+vnoise(vW.xy*vec2(9.,3.))*.4; c=vec3(.030,.052,.046)+vec3(.055,.06,.058)*n*n; rough=.62; vec2 q=(vW.xy-vec2(0.,1.74))/vec2(2.55,.75)+.5; if(q.x>.005&&q.x<.995&&q.y>.01&&q.y<.99){ vec2 o=vec2(1020.,300.)/vec2(2048.,1216.); float y=(912.+300.*(1.-q.y))/1216.; vec4 a=texture2D(uArt,vec2(q.x*o.x,y)),b=texture2D(uArt,vec2(1028./2048.+q.x*o.x,y)); float wipe=smoothstep(-.10,.10,uDay*1.3-.15-q.x+.12*(vnoise(vW.xy*6.)-.5)); vec4 w=mix(a,b,wipe); float on=w.a*mix(1.,smoothstep(.04,.16,abs(uDay*1.3-.15-q.x)),step(.01,uDay)*step(uDay,.99)); c=mix(c,pow(w.rgb,vec3(2.2))*.9,on); more=pow(w.rgb,vec3(2.2))*on*uSkyCol*.16; rough=mix(rough,.95,on); } }
  else if(k<7.5){ float g=vnoise(vec2((vW.x+vW.z)*3.,vW.y*60.)+vnoise(vW.xy*5.)); c=mix(vec3(.42,.25,.13),vec3(.28,.155,.075),g); rough=.42; }
  else if(k<8.5){ c=vec3(.60,.58,.55); rough=.6; f0=vec3(.02); if(N.y<-.6&&vW.y>2.8) more=vec3(1.,.88,.70)*uLamps; }
  else { c=vec3(.80,.79,.76); rough=.9; }
  float sun=dot(N,uSun)>0.?through(vW,uSun)*shade(.0011):0.; if(vW.x>W-.03) sun=0.; vec3 soft=vA*uSunCol+vB*uSkyCol; float seen=clamp(dot(vB,vec3(.33))*9.+.12,0.,1.);
  vec3 o=c*(1.-metal)*(uSunCol*max(dot(N,uSun),0.)*sun+soft+lamp(N)); vec3 g=glints(N,V,rough,f0,sun,metal>.5?mix(.35,1.,seen):seen);
  if(k==5.){ float nv=max(dot(N,V),0.); vec2 p=gl_FragCoord.xy*uView.zw+N.xz*vec2(.5,.9); vec3 m=vec3(0.); float a=ign(gl_FragCoord.xy)*6.28; for(int i=0;i<7;i++){ float f=float(i); float r=sqrt((f+.5)/7.)*.0085; m+=min(texture2D(uMirror,vec2(p.x+cos(a+f*2.4)*r*.55,min(p.y+sin(a+f*2.4)*r*1.9,gl_FragCoord.y*uView.w-.004))).rgb,vec3(4.)); } float fr=.045+.62*pow(1.-nv,4.); g=m/7.*fr*mix(.75,1.,seen); vec3 H=normalize(uSun+V); g+=uSunCol*min(ggx(N,H,.07),9.)*.05*sun; }
  gl_FragColor=result(o+g+more); }`;
// a sheet of paper: it bends, and the sun shines through it
const PAGE_VS = `precision highp float; attribute vec3 aP,aN; attribute vec2 aT; uniform mat4 uVP,uSM,uM; uniform vec4 uBend; uniform vec2 uSize; varying vec3 vW,vN; varying vec4 vS; varying vec2 vT;
float lift(vec2 p){ float a=p.x*cos(uBend.z)+p.y*sin(uBend.z); return uBend.x*a*a*2.2+uBend.y*sin(a*9.+uBend.w)*.02+uBend.y*sin(p.y*13.+uBend.w*1.7+p.x*4.)*.006; }
void main(){ vec2 p=aP.xy*uSize; float e=.004,h=lift(p); vec3 n=normalize(vec3(h-lift(p+vec2(e,0.)),h-lift(p+vec2(0.,e)),e)); vW=(uM*vec4(p,h,1.)).xyz; vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*n; vT=aT; vS=uSM*vec4(vW,1.); gl_Position=uVP*vec4(vW,1.); }`;
const PAGE_FS = `${HEAD} varying vec2 vT; uniform sampler2D uArt; uniform vec4 uRect; uniform float uGlow,uFade; void main(){ vec3 V=normalize(uEye-vW),N=normalize(vN); bool back=dot(N,V)<0.; vec3 t=pow(texture2D(uArt,uRect.xy+vT*uRect.zw).rgb,vec3(2.2)); vec3 paper=vec3(.86,.83,.76); float mark=smoothstep(.22,.5,min(t.r,t.g)-t.b*1.25); vec3 c=back?mix(paper,t,.16):t*.97; if(back) N=-N;
  float nl=dot(N,uSun),sun=through(vW,uSun)*shade(.0022); vec3 o=c*uSunCol*max(nl,0.)*sun+mix(paper,t,.72)*vec3(1.,.80,.56)*uSunCol*max(-nl,0.)*.50*sun; vec3 amb=uSkyCol*(.10+.16*(N.x*.5+.5)+.05*N.y)+uSunCol*.035; o+=c*amb*1.75+c*lamp(N)+mix(paper,t,.7)*lamp(-N)*.45; o+=glints(N,V,.5,vec3(.035),sun,.6)*.6; o+=(back?.35:1.)*mark*vec3(1.,.50,.10)*uGlow+c*vec3(1.,.72,.42)*uFade; gl_FragColor=result(o); }`;
// solid shiny things: the cards and the logo
const SOLID_VS = `precision highp float; attribute vec3 aP,aN; attribute vec2 aT; uniform mat4 uVP,uSM,uM; varying vec3 vW,vN,vL; varying vec4 vS; varying vec2 vT; void main(){ vL=aN; vW=(uM*vec4(aP,1.)).xyz; vN=normalize(mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*aN); vT=aT; vS=uSM*vec4(vW,1.); gl_Position=uVP*vec4(vW,1.); }`;
const SOLID_FS = `${HEAD} varying vec3 vL; varying vec2 vT; uniform sampler2D uArt; uniform vec4 uRect; uniform float uKind,uDraw,uGlow; uniform vec3 uCol; void main(){ vec3 V=normalize(uEye-vW),N=normalize(vN),c=uCol,more=vec3(0.); float rough=.10;
  if(uKind<.5){ if(vL.z>.9){ c=pow(texture2D(uArt,uRect.xy+vT*uRect.zw).rgb,vec3(2.2)); more=c*uGlow; } rough=.16; }
  else { if(vT.x>uDraw) discard; c=vT.y<.5?vec3(.80,.165,.045):vec3(.90,.87,.81); float tip=smoothstep(.06,0.,uDraw-vT.x)*step(uDraw,.999); more=vec3(1.,.52,.2)*tip*9.+c*uGlow; }
  float nl=max(dot(N,uSun),0.),sun=through(vW,uSun)*shade(.002); vec3 amb=uSkyCol*(.14+.17*(N.x*.5+.5)+.07*N.y)+uSunCol*.045; if(uKind>.5){ float wrap=clamp(dot(N,normalize(vec3(.62,.66,.42)))*.55+.45,0.,1.); amb=(uSkyCol*.30+uSunCol*.085)*(.10+1.25*wrap*wrap); vec3 R=reflect(-V,N); more+=(uSkyCol*.8+uSunCol*.14)*(smoothstep(.90,.985,dot(R,normalize(vec3(.45,.75,.48))))*.75+smoothstep(.93,.99,dot(R,normalize(vec3(-.75,.25,.6))))*.22); } vec3 o=c*(uSunCol*nl*sun+amb*1.25+lamp(N)*.10)+glints(N,V,rough,vec3(.045),sun,1.)+more; gl_FragColor=result(o); }`;
const FLAT_FS = `precision highp float; uniform float uKind,uDraw; varying vec2 vT; void main(){ if(uKind>.5&&vT.x>uDraw) discard; vec4 e=fract(gl_FragCoord.z*vec4(1.,255.,65025.,16581375.)); gl_FragColor=e-e.yzww*vec4(1./255.,1./255.,1./255.,0.); }`;
const DUST_VS = `precision highp float; ${ROOM} ${WINDOWS} attribute vec4 aP; uniform mat4 uVP; uniform vec3 uSun,uEye; uniform float uT,uPx; varying float vA; void main(){ vec3 p=fract(aP.xyz+vec3(sin(uT*.05+aP.w*40.)*.03,-uT*.004*(.4+aP.w),cos(uT*.045+aP.w*50.)*.03)); p=vec3(-3.6,.05,-3.4)+p*vec3(8.2,3.1,7.6); gl_Position=uVP*vec4(p,1.); float d=length(p-uEye); gl_PointSize=clamp(uPx*(.35+aP.w*aP.w)/d+uPx*.10*abs(d-3.2)/d,1.,uPx*.16); vA=through(p,uSun)*(.3+.7*abs(sin(uT*.5+aP.w*60.)))*smoothstep(.35,1.1,d)*min(1.,3.2/d); }`;
const DUST_FS = `precision highp float; varying float vA; uniform vec3 uSunCol; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(uSunCol*vA*.16*smoothstep(1.,.3,d),0.); }`;
// ---------- what happens to the finished picture
const FULL_VS = `attribute vec2 aP; varying vec2 vP; void main(){ vP=aP*.5+.5; gl_Position=vec4(aP,0.,1.); }`;
const FULL = `precision highp float; varying vec2 vP; uniform sampler2D uA,uB,uC,uD; uniform vec4 uPix;`;
const RAYS_FS = `${FULL} ${ROOM} ${NOISE} ${WINDOWS} uniform sampler2D uShade; uniform vec3 uEye,uR,uU,uF,uSun; uniform vec2 uSlide; uniform mat4 uSM; uniform float uT; float depthOf(vec2 p){ return dot(texture2D(uShade,p),vec4(1.,1./255.,1./65025.,1./16581375.)); }
void main(){ vec3 d=normalize(uF+uR*(vP.x*2.-1.+uSlide.x)+uU*(vP.y*2.-1.+uSlide.y)); float far=min(texture2D(uA,vP).a,9.),st=far/20.,a=0.; vec3 p=uEye+d*st*ign(gl_FragCoord.xy); for(int i=0;i<20;i++){ float l=p.x<W-.02?through(p,uSun):0.; if(l>.01){ vec3 q=(uSM*vec4(p,1.)).xyz*.5+.5; if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.) l*=step(q.z-.002,depthOf(q.xy)); a+=l*st*(.75+.5*vnoise(p.xy*1.3+vec2(uT*.05,p.z*1.1))); } p+=d*st; } float g=dot(d,uSun); a*=.55+1.5*pow(max(g*.5+.5,0.),5.); gl_FragColor=vec4(vec3(a),far); }`;
const SOFTEN_FS = `${FULL} void main(){ float s=0.,n=0.,z=texture2D(uA,vP).a; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec4 c=texture2D(uA,vP+vec2(float(x),float(y))*uPix.zw); float w=1./(1.+abs(c.a-z)*6.); s+=c.r*w; n+=w; } gl_FragColor=vec4(vec3(s/n),1.); }`;
const LENS = `uniform vec3 uLens; float circle(float d){ return clamp(abs(1./uLens.x-1./d)*uLens.y,0.,uLens.z); }`;
const SHRINK_FS = `${FULL} ${LENS} void main(){ vec4 s=vec4(0.); float n=0.; for(int i=0;i<4;i++){ vec2 o=vec2(i==1||i==3?.5:-.5,i>1?.5:-.5); vec4 c=texture2D(uA,vP+o*uPix.zw*.5); float w=.02+circle(c.a); s+=vec4(c.rgb/(1.+max(c.r,max(c.g,c.b))*.12),c.a)*w; n+=w; } s/=n; s.rgb/=1.-min(max(s.r,max(s.g,s.b))*.12,.9); gl_FragColor=vec4(s.rgb,s.a); }`;
const BLUR_FS = `${FULL} ${LENS} ${NOISE} void main(){ vec4 me=texture2D(uA,vP); float mine=circle(me.a); vec3 s=me.rgb; float n=1.,a0=ign(gl_FragCoord.xy)*1.2; for(int i=0;i<36;i++){ float f=float(i),r=sqrt((f+.5)/36.)*uLens.z; float a=f*2.39996+a0*.35; vec4 c=texture2D(uA,vP+vec2(cos(a),sin(a))*r*uPix.zw); float k=circle(c.a); if(c.a>me.a) k=min(k,mine*1.6); float w=smoothstep(r-1.2,r+.4,k)*smoothstep(1.5,3.5,k); s+=c.rgb*w; n+=w; } gl_FragColor=vec4(s/n,mine); }`;
const DOWN_FS = `${FULL} uniform float uCut; void main(){ vec3 s=vec3(0.); for(int y=0;y<2;y++) for(int x=0;x<2;x++) s+=texture2D(uA,vP+(vec2(float(x),float(y))*2.-1.)*uPix.zw).rgb; s*=.25; if(uCut>0.){ float m=max(s.r,max(s.g,s.b)); s*=smoothstep(uCut*.6,uCut*2.2,m); s=min(s,vec3(12.)); } gl_FragColor=vec4(s,1.); }`;
const UP_FS = `${FULL} uniform float uCut; void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.); s+=w*texture2D(uA,vP+vec2(float(x),float(y))*uPix.zw).rgb; } gl_FragColor=vec4(s/16.*uCut,1.); }`;
const FINISH_FS = `${FULL} ${LENS} ${NOISE} uniform sampler2D uE; uniform vec3 uSunCol,uTint; uniform vec4 uGrade; uniform float uT; vec3 film(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec2 q=vP-.5; float edge=dot(q,q); vec2 ca=q*edge*.0045; vec4 a=texture2D(uA,vP); vec3 c=vec3(texture2D(uA,vP+ca).r,a.g,texture2D(uA,vP-ca).b); vec4 b=texture2D(uB,vP); { float r=b.a*.62; vec4 t=b; for(int i=0;i<8;i++){ float g=float(i)*.7854+.3; t+=texture2D(uB,vP+vec2(cos(g),sin(g))*r*(i/2*2==i?1.:.55)*uPix.zw); } b.rgb=t.rgb/9.; } c=mix(c,b.rgb,smoothstep(.35,1.3,max(circle(a.a),b.a*.9))); c+=texture2D(uC,vP).r*uSunCol*uTint*uGrade.w; c+=texture2D(uD,vP).rgb*uGrade.y; c*=uGrade.x*(1.-edge*uGrade.z); c=film(c); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.10); c=pow(c,vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.22); c+=(hash(gl_FragCoord.xy+fract(uT)*61.)-.5)*.022*(1.1-l); gl_FragColor=vec4(c,dot(c,vec3(.3,.59,.11))); }`;
const EDGES_FS = `${FULL} void main(){ vec2 e=uPix.zw; vec4 m=texture2D(uA,vP); float a=texture2D(uA,vP+vec2(-.5,-.5)*e).a,b=texture2D(uA,vP+vec2(.5,-.5)*e).a,c=texture2D(uA,vP+vec2(-.5,.5)*e).a,d=texture2D(uA,vP+vec2(.5,.5)*e).a; float lo=min(m.a,min(min(a,b),min(c,d))),hi=max(m.a,max(max(a,b),max(c,d))); if(hi-lo<max(.035,hi*.09)){ gl_FragColor=vec4(m.rgb,1.); return; }
  vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=1./(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03,.008)); g=clamp(g*r,-7.,7.)*e; vec3 x=.5*(texture2D(uA,vP-g/6.).rgb+texture2D(uA,vP+g/6.).rgb),y=x*.5+.25*(texture2D(uA,vP-g*.5).rgb+texture2D(uA,vP+g*.5).rgb); float l=dot(y,vec3(.3,.59,.11)); gl_FragColor=vec4(l<lo||l>hi?x:y,1.); }`;

const REACH = 4.6, SPAN = 16;

export function makeRenderer(gl, { room, pages, cards, small }) {
  const { meta, data } = room, size = small ? 1024 : 2048; gl.getExtension('OES_element_index_uint');
  const half = gl.getExtension('OES_texture_half_float'), HF = half && gl.getExtension('EXT_color_buffer_half_float') && gl.getExtension('OES_texture_half_float_linear') ? half.HALF_FLOAT_OES : gl.getExtension('OES_texture_float') && gl.getExtension('OES_texture_float_linear') ? gl.FLOAT : 0; gl.getExtension('WEBGL_color_buffer_float'); if (!HF) throw new Error('no deep color');
  const NAMES = ['aP', 'aN', 'aT', 'aA', 'aB'];
  const build = (v, f) => {
    const p = gl.createProgram(), fix = (s) => s.replace(/TEXELS/g, size.toFixed(1)).replace(/REACH/g, (REACH * 2).toFixed(2)).replace(/SPAN/g, SPAN.toFixed(1));
    for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(k); gl.shaderSource(o, fix(s)); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader'); gl.attachShader(p, o); }
    NAMES.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = [gl.getUniformLocation(p, a.name), a.type]; } return { p, u };
  };
  const P = { still: build(STILL_VS, STILL_FS), page: build(PAGE_VS, PAGE_FS), solid: build(SOLID_VS, SOLID_FS), stillS: build(STILL_VS.replace('void main(){', 'varying vec2 vT; void main(){ vT=vec2(0.);'), FLAT_FS), pageS: build(PAGE_VS, FLAT_FS), solidS: build(SOLID_VS, FLAT_FS), dust: build(DUST_VS, DUST_FS), rays: build(FULL_VS, RAYS_FS), soften: build(FULL_VS, SOFTEN_FS), shrink: build(FULL_VS, SHRINK_FS), blur: build(FULL_VS, BLUR_FS), down: build(FULL_VS, DOWN_FS), up: build(FULL_VS, UP_FS), finish: build(FULL_VS, FINISH_FS), edges: build(FULL_VS, EDGES_FS) };
  // sets any of a program's inputs by name; a picture takes the slot after the last one
  let now = null, slot = 0; const pick = (p) => { now = p; slot = 0; gl.useProgram(p.p); };
  const set = (o) => { for (const k in o) { const q = now.u[k], v = o[k]; if (!q) continue; const [at, type] = q; if (type === gl.FLOAT) gl.uniform1f(at, v); else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v); else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, v); else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, v); else { gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(at, slot++); } } };
  const buf = (d, kind = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, d, gl.STATIC_DRAW); return b; };
  const attr = (list) => { for (let i = 0; i < 5; i++) { const a = list[i]; if (a) { gl.bindBuffer(gl.ARRAY_BUFFER, a[0]); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, ...a.slice(1)); } else gl.disableVertexAttribArray(i); } };
  const pic = (src) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (src.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); const both = (src.width & (src.width - 1)) === 0 && (src.height & (src.height - 1)) === 0; if (both) gl.generateMipmap(gl.TEXTURE_2D); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, both ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); const e = both && gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; };
  const target = (w, h, type, depth, near) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, type, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); let r = null; if (depth) { r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, r); } if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('target'); return { t, f, w, h, drop() { gl.deleteTexture(t); gl.deleteFramebuffer(f); if (r) gl.deleteRenderbuffer(r); } }; };
  const into = (T, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, T ? T.f : null); gl.viewport(0, 0, T ? T.w : w, T ? T.h : h); };

  const bytes = (at, n) => new Uint8Array(data, at, n), still = {};
  for (const k of ['room', 'desk']) { const m = meta[k]; still[k] = { q: m.q, n: m.i[1], wide: m.wide, p: buf(bytes(m.p[0], m.p[1] * 2)), v: buf(bytes(m.n[0], m.n[1])), i: buf(bytes(m.i[0], m.i[1] * (m.wide ? 4 : 2)), gl.ELEMENT_ARRAY_BUFFER), light: m.light.map(([at, n]) => buf(bytes(at, n))) }; }
  const shapes = {}, shape = (name, { v, i }) => { shapes[name] = { v: buf(new Float32Array(v)), i: buf(new Uint16Array(i), gl.ELEMENT_ARRAY_BUFFER), n: i.length }; };
  const art = pic(pages), cardArt = pic(cards), quad = buf(new Float32Array([-1, -1, 3, -1, -1, 3])), N = small ? 500 : 1100, motes = buf(Float32Array.from({ length: N * 4 }, (_, i) => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5; return x - Math.floor(x); }));
  const shadowMap = target(size, size, gl.UNSIGNED_BYTE, true, true); let T = null;
  const resize = (w, h) => { if (T && T.w === w && T.h === h) return; if (T) T.all.forEach((t) => t.drop()); const a = Math.ceil(w / 2), b = Math.ceil(h / 2), main = target(w, h, HF, true), mirror = target(a, b, HF, true), rays = target(a, b, HF), rays2 = target(a, b, HF), halfT = target(a, b, HF), blur = target(a, b, HF), done = target(w, h, gl.UNSIGNED_BYTE), glow = []; let x = a, y = b; for (let i = 0; i < 6; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); glow.push(target(x, y, HF)); } T = { w, h, main, mirror, rays, rays2, half: halfT, blur, done, glow, all: [main, mirror, rays, rays2, halfT, blur, done, ...glow] }; };
  const pass = (p, to, o, w, h) => { into(to, w, h); pick(P[p]); const W = to ? to.w : w, H = to ? to.h : h; set({ uPix: [W, H, 1 / W, 1 / H], ...o }); attr([[quad, 2, gl.FLOAT, false, 0, 0]]); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  const FLOAT = (b) => [[b.v, 3, gl.FLOAT, false, 32, 0], [b.v, 3, gl.FLOAT, false, 32, 12], [b.v, 2, gl.FLOAT, false, 32, 24]];
  const ONE = place([0, 0, 0]), SHELL = [hex('#5d6f78'), hex('#66786f'), hex('#6d7480')], MINE = [0.86, 0.26, 0.075];
  const world = (S, base, plain) => {
    const st = (name, m, light, shell) => { const b = still[name]; attr([[b.p, 4, gl.SHORT, false, 8, 0], [b.v, 4, gl.BYTE, true, 4, 0], null, [b.light[light], 3, gl.UNSIGNED_BYTE, true, 6, 0], [b.light[light], 3, gl.UNSIGNED_BYTE, true, 6, 3]]); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i); set({ uM: m, uQ: b.q, uShell: shell || [1, 1, 1] }); gl.drawElements(gl.TRIANGLES, b.n, b.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0); };
    pick(plain ? P.stillS : P.still); set({ ...base, uArt: cardArt }); if (!plain) st('room', ONE, 0); S.seats.forEach((m, i) => st('desk', m, i, meta.seats[i][3] ? MINE : SHELL[i % 3]));
    pick(plain ? P.pageS : P.page); set({ ...base, uArt: art, uKind: 0 }); let b = shapes.sheet; attr(FLOAT(b)); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i); for (const o of S.pages) { set({ uM: o.m, uBend: o.bend, uSize: o.size, uRect: o.rect, uGlow: o.glow, uFade: o.fade }); gl.drawElements(gl.TRIANGLES, b.n, gl.UNSIGNED_SHORT, 0); }
    pick(plain ? P.solidS : P.solid); set({ ...base, uArt: cardArt }); for (const o of S.solids) { b = shapes[o.shape]; attr(FLOAT(b)); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i); set({ uM: o.m, uKind: o.kind || 0, uRect: o.rect || [0, 0, 1, 1], uDraw: o.draw ?? 1, uGlow: o.glow || 0, uCol: o.col || [0.9, 0.87, 0.81] }); gl.drawElements(gl.TRIANGLES, b.n, gl.UNSIGNED_SHORT, 0); }
  };
  const sunAt = meta.sun;
  return {
    shape, seats: meta.seats,
    /** Draws one moment. S holds the light and everything that moves, cam the camera. */
    draw(S, cam, w, h) {
      resize(w, h); const L = S.light, mid = [0.1, 1.1, 0.2], z = sunAt, x = norm(cross([0, 1, 0], z)), y = cross(z, x), sm = mult(box(REACH, REACH, 0.1, SPAN), view(add(mid, z, SPAN / 2), [x, y, z])); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      into(shadowMap); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); world(S, { uVP: sm, uSM: sm }, true);
      const base = { uSM: sm, uSun: sunAt, uSunCol: L.sun, uSkyCol: L.sky, uLampAt: L.lampAt, uLampCol: L.lamp, uDay: S.day, uLamps: L.lamps || 0 }, out = L.out;
      const flat = (T2, vp, eye, mirror) => { into(T2); gl.clearColor(out[0], out[1], out[2], 40); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); world(S, { ...base, uVP: vp, uEye: eye, uShade: shadowMap.t, uMirrorOn: mirror ? 1 : 0, uView: [T2.w, T2.h, 1 / T2.w, 1 / T2.h], ...(mirror ? { uMirror: T.mirror.t } : {}) }, false); };
      // the floor is polished, so first draw the room upside down
      const flip = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); flat(T.mirror, mult(cam.vp, flip), [cam.pos[0], -cam.pos[1], cam.pos[2]], false); flat(T.main, cam.vp, cam.pos, true);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false); pick(P.dust); set({ uVP: cam.vp, uSun: sunAt, uEye: cam.pos, uT: S.t, uPx: h / 30, uSunCol: L.sun }); attr([[motes, 4, gl.FLOAT, false, 0, 0]]); gl.drawArrays(gl.POINTS, 0, N); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      const f = Math.tan(cam.fov / 2), most = (h / 2) * 0.020, lensIs = [cam.focus, cam.open * h, most];
      pass('rays', T.rays, { uA: T.main.t, uShade: shadowMap.t, uEye: cam.pos, uR: cam.R[0].map((v) => v * f * cam.aspect), uU: cam.R[1].map((v) => v * f), uF: cam.R[2].map((v) => -v), uSlide: [-cam.slide[0], -cam.slide[1]], uSun: sunAt, uSM: sm, uT: S.t }); pass('soften', T.rays2, { uA: T.rays.t });
      pass('shrink', T.half, { uA: T.main.t, uLens: lensIs }); pass('blur', T.blur, { uA: T.half.t, uLens: lensIs });
      let from = T.half; T.glow.forEach((g, i) => { pass('down', g, { uA: from.t, uCut: i ? 0 : 1.5 }); from = g; });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = T.glow.length - 1; i > 0; i--) pass('up', T.glow[i - 1], { uA: T.glow[i].t, uCut: 0.85 }); gl.disable(gl.BLEND);
      pass('finish', T.done, { uA: T.main.t, uB: T.blur.t, uC: T.rays2.t, uD: T.glow[0].t, uLens: lensIs, uSunCol: L.sun, uTint: L.air || [1, 0.9, 0.78], uGrade: [L.lift, L.bloom, L.corner, L.shafts], uT: S.t }); pass('edges', null, { uA: T.done.t }, w, h);
    },
  };
}
