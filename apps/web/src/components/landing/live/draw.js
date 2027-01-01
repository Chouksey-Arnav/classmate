import { add, box, cross, hex, mult, norm, place, view } from './maths.js';

// A small WebGL renderer: people (bent by bones), sets (light worked out beforehand and stored in a picture), loose
// things, glows and dust. One sun with soft shadows. Everything is drawn straight to the screen so the browser's own
// edge smoothing works and a laptop without a big graphics card keeps up.
const COMMON = `precision highp float;
uniform vec3 uEye, uKey, uKeyCol, uSky, uGround, uFog, uRim; uniform vec4 uFogAt; uniform sampler2D uShade; uniform float uShadeOn, uLift;
varying vec3 vW, vN; varying vec4 vS;
float depthOf(vec2 p){ vec4 c=texture2D(uShade,p); return dot(c,vec4(1.,1./255.,1./65025.,1./16581375.)); }
float noise(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float shade(float bias){ if(uShadeOn<.5) return 1.; vec3 p=vS.xyz/vS.w*.5+.5; if(p.x<.002||p.y<.002||p.x>.998||p.y>.998||p.z>1.) return 1.;
  float a=noise(gl_FragCoord.xy)*6.283, s=0.; mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
  for(int i=0;i<12;i++){ float f=float(i); float q=sqrt((f+.5)/12.)*3.2/TEXELS; vec2 o=r*vec2(cos(f*2.39996),sin(f*2.39996))*q; s+=step(p.z-bias,depthOf(p.xy+o)); } s/=12.;
  vec2 e=smoothstep(vec2(0.),vec2(.08),min(p.xy,1.-p.xy)); return mix(1.,s,min(e.x,e.y)); }
vec3 tone(vec3 c){ c*=uLift; c=(c*(2.51*c*.72+.06))/(c*(2.43*c*.72+.55)+.10); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
vec3 finish(vec3 c){ float d=length(vW-uEye); float f=1.-exp(-pow(max(0.,d-uFogAt.x)*uFogAt.y,1.5)); c=mix(c,uFog,clamp(f,0.,uFogAt.z)); c=tone(c); return c+(noise(gl_FragCoord.xy+7.)-.5)/160.; }
vec3 sky(vec3 d){ return mix(uGround,uSky,smoothstep(-.6,.7,d.y)); }
vec3 light(vec3 alb,vec3 N,float ao,float rough,float soft,vec3 under){ vec3 V=normalize(uEye-vW); float nl=dot(N,uKey), sh=shade(.0016+.002*(1.-max(nl,0.)));
  vec3 d=vec3(clamp((nl+soft)/(1.+soft),0.,1.)); d=pow(d,vec3(1.)-under*.45); d*=mix(vec3(1.),vec3(sh)+under*.25*(1.-sh),smoothstep(-.05,.25,nl)+.001);
  vec3 a=sky(N)*mix(ao,1.,.12)*(1.+under*.25*(1.-ao)); float fr=pow(1.-max(dot(N,V),0.),3.); vec3 H=normalize(uKey+V); float g=exp2(10.*(1.-rough)+1.); float sp=pow(max(dot(N,H),0.),g)*(g+8.)/40.*sh*step(0.,nl);
  return alb*(uKeyCol*d+a)+uKeyCol*sp*mix(.25,.03,rough)+sky(reflect(-V,N))*fr*mix(.55,.14,rough)*ao+uRim*fr*ao*(.35+.65*clamp(N.y*.5+.6,0.,1.)); }
`;
const SHADOW_FS = `precision highp float; void main(){ vec4 e=fract(gl_FragCoord.z*vec4(1.,255.,65025.,16581375.)); gl_FragColor=e-e.yzww*vec4(1./255.,1./255.,1./255.,0.); }`;
const BONES = `attribute vec4 aP; attribute vec4 aN; attribute vec4 aB, aW; uniform vec4 uB[63];
vec3 bend(vec4 q){ vec3 o=vec3(0.); for(int i=0;i<4;i++){ float b=i==0?aB.x:i==1?aB.y:i==2?aB.z:aB.w, w=i==0?aW.x:i==1?aW.y:i==2?aW.z:aW.w; int k=int(b+.5)*3; if(w>0.) o+=w*vec3(dot(uB[k],q),dot(uB[k+1],q),dot(uB[k+2],q)); } return o; }`;
const PERSON_VS = `precision highp float; ${BONES} uniform mat4 uVP,uSM,uM; uniform vec4 uPal[10]; varying vec3 vW,vN,vQ,vM; varying vec4 vS,vC; varying float vA;
void main(){ vec3 p=aP.xyz/20000.; vW=(uM*vec4(bend(vec4(p,1.)),1.)).xyz; vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*bend(vec4(aN.xyz,0.)); vQ=p; vA=aN.w*.5+.5; int m=int(aP.w+.5); vC=uPal[m]; vM=vec3(aP.w,0.,0.); vS=uSM*vec4(vW,1.); gl_Position=uVP*vec4(vW,1.); }`;
const PERSON_FS = `#extension GL_OES_standard_derivatives : enable
${COMMON} varying vec3 vQ,vM; varying vec4 vC; varying float vA; uniform vec4 uFace,uFace2; uniform vec3 uHair,uIris; uniform float uLash;
float cap(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,e=b-a; return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.)); }
float on(float d){ float w=fwidth(d)*.8+1e-6; return 1.-smoothstep(-w,w,d); }
void main(){ vec3 N=normalize(vN), c=vC.rgb; float k=vC.a, ao=vA*vA*.35+vA*.65, rough=.85, soft=.25; vec3 under=vec3(0.);
  if(vM.x<.5){ rough=.52; soft=.38; under=vec3(1.,.28,.12)*k; vec3 q=vQ-vec3(0.,1.325,.012); 
    if(q.z>.06&&q.y>-.16){ vec2 f=q.xy; float side=sign(f.x); vec2 g=vec2(abs(f.x),f.y); float blink=uFace.x, smile=uFace2.x, open=uFace2.y, brow=uFace2.z, worry=uFace2.w;
      float ck=exp(-dot((g-vec2(.088,-.050))/vec2(.030,.022),(g-vec2(.088,-.050))/vec2(.030,.022))); c=mix(c,c*vec3(1.25,.72,.62)+vec3(.05,0.,0.),ck*uFace.w*.55); c*=1.-.10*exp(-pow(length((f-vec2(0.,-.048))/vec2(.022,.010)),2.));
      // eyes
      vec2 e=g-vec2(.0585,-.004); float low=.0300*(1.-.28*max(smile,0.)), hi=.0240; float ry=(e.y>0.?hi:low)*max(1.-blink,.001); float d=(length(e/vec2(.0225,ry))-1.)*.0225; 
      float lid=abs(e.y+.010*blink-.006*(1.-blink*2.)*0.)-.0; vec3 white=vec3(.93,.92,.90)*mix(1.,.72,smoothstep(.2,1.,e.y/hi)); vec2 look=vec2(uFace.y*.0075*side,uFace.z*.0085); vec2 ir=e-look-vec2(-.0012,0.); float rI=length(ir); 
      vec3 eye=white; eye=mix(eye,uIris*(.55+.9*smoothstep(.016,-.006,ir.y+.006)),on(rI-.0172)); eye=mix(eye,vec3(.012,.010,.012),on(rI-.0098)); eye=mix(eye,vec3(.02),on(abs(rI-.0172)-.0009)*.6);
      vec2 hl=vec2(ir.x*side,ir.y)-vec2(-.0058,.0078); eye+=vec3(1.)*on(length(hl)-.0044)+vec3(.45)*on(length(vec2(ir.x*side,ir.y)-vec2(.0055,-.0070))-.0023);
      float open1=step(blink,.93); c=mix(c,eye,on(d)*open1); rough=mix(rough,.12,on(d)*open1);
      // upper lid line, thicker outside, which becomes the closed eye
      float ly=hi*(1.-blink)*sqrt(max(0.,1.-pow(e.x/.0228,2.)))-.010*blink*(1.-pow(e.x/.0228,2.)); float th=.0022+.0016*smoothstep(-.01,.022,e.x); float lidD=max(abs(e.y-ly)-th,abs(e.x)-.0232); c=mix(c,uHair*.35+vec3(.008),on(lidD)*.95);
      float la=min(cap(e,vec2(.0195,ly*0.+hi*.50*(1.-blink)-.004*blink),vec2(.0285,hi*.78*(1.-blink)-.003)),1.)-.0016; c=mix(c,uHair*.35+vec3(.008),on(la)*uLash);
      // brows
      vec2 b0=vec2(.033,.0475+brow*.014+worry*.013), b1=vec2(.060,.0545+brow*.016), b2=vec2(.084,.0465+brow*.010-worry*.007); float bd=min(cap(g,b0,b1)-.0050,cap(g,b1,b2)-.0040); c=mix(c,uHair*.8+vec3(.01),on(bd)*.95);
      // mouth
      vec2 m=f-vec2(0.,-.0880); float wd=.030+.010*max(smile,0.)-.008*open, cv=smile*9.5; float yy=cv*m.x*m.x-smile*.0045; float in1=1.-pow(clamp(abs(m.x)/wd,0.,1.),2.); float up=yy+open*.0055*in1, dn=yy-open*.0240*sqrt(in1); 
      float line=max(abs(m.y-yy)-.0023,abs(m.x)-wd); float md=max(max(m.y-up,dn-m.y),abs(m.x)-wd); vec3 lip=c*vec3(.46,.28,.27); float isOpen=smoothstep(.03,.12,open);
      vec3 inside=mix(vec3(.16,.022,.026),vec3(.72,.20,.19),smoothstep(.004,-.004,m.y-mix(dn,up,.36)-.0*m.x)); inside=mix(inside,vec3(.90,.88,.84),on(max(m.y-up,up-.0062-m.y))*step(abs(m.x),wd*.84)); c=mix(c,lip,on(line)*(1.-isOpen)); c=mix(c,lip,on(md-.0016)*isOpen); c=mix(c,inside,on(md)*isOpen);
      if(md<0.&&isOpen>.5) rough=.6; } }
  else if(k<.25){ rough=.6; soft=.15; vec3 V=normalize(uEye-vW); float s=pow(max(0.,1.-abs(dot(N,normalize(V+vec3(0.,.9,0.)))-.72)*3.2),3.); c+=c*s*1.0+uKeyCol*s*.006; }
  else if(k<.5){ rough=.3; soft=.05; }
  else { float fz=pow(1.-max(dot(N,normalize(uEye-vW)),0.),2.2); c+=c*fz*.55; float w=fract(sin(dot(floor(vQ*900.),vec3(12.9,78.2,37.7)))*43758.5); c*=.96+.08*w; }
  gl_FragColor=vec4(finish(light(c,N,ao,rough,soft,under)),1.); }`;
const SET_VS = `precision highp float; attribute vec4 aP; attribute vec2 aT; uniform mat4 uVP,uSM,uM; uniform float uSize; varying vec3 vW,vN; varying vec4 vS; varying vec2 vT; void main(){ vW=(uM*vec4(aP.xyz*uSize,1.)).xyz; vN=vec3(0.,1.,0.); vT=aT; vS=uSM*vec4(vW,1.); gl_Position=uVP*vec4(vW,1.); }`;
const SET_FS = `#extension GL_OES_standard_derivatives : enable
${COMMON} varying vec2 vT; uniform sampler2D uT; uniform vec3 uTint; uniform float uDark; void main(){ vec3 c=pow(texture2D(uT,vT).rgb,vec3(2.2))*2.; vec3 N=normalize(cross(dFdx(vW),dFdy(vW))); float s=mix(1.,shade(.0022),smoothstep(0.,.2,dot(N,uKey))); c*=mix(vec3(uDark)*vec3(.86,.94,1.08),vec3(1.),s); gl_FragColor=vec4(finish(c*uTint),1.); }`;
const THING_VS = `precision highp float; attribute vec3 aP; attribute vec3 aN; attribute vec2 aT; attribute float aA; uniform mat4 uVP,uSM,uM; uniform vec4 uCurl; uniform vec4 uRect; varying vec3 vW,vN; varying vec4 vS; varying vec2 vT,vU; varying float vA;
void main(){ vec3 p=aP,n=aN; if(uCurl.w>.5){ float a=p.y*uCurl.x+p.x*uCurl.y+uCurl.z, da=uCurl.x; float h=sin(a*2.6)*.10*(abs(uCurl.x)+abs(uCurl.y)); p.z+=h+uCurl.x*p.y*p.y*.55+uCurl.y*p.x*p.x*.45; n=normalize(vec3(-uCurl.y*p.x*.9-cos(a*2.6)*.26*uCurl.y,-uCurl.x*p.y*1.1-cos(a*2.6)*.26*uCurl.x,1.))*(aN.z<0.?-1.:1.); }
 vW=(uM*vec4(p,1.)).xyz; vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*n; vU=aT; vT=uRect.xy+aT*uRect.zw; vA=aA; vS=uSM*vec4(vW,1.); gl_Position=uVP*vec4(vW,1.); }`;
const THING_FS = `${COMMON} varying vec2 vT,vU; varying float vA; uniform sampler2D uT; uniform vec4 uCol; uniform vec4 uMat; uniform vec3 uGlow; void main(){ vec3 N=normalize(vN); if(uMat.w>.5&&!gl_FrontFacing) N=-N; vec3 c=uCol.rgb; if(uMat.y>.5){ vec4 t=texture2D(uT,vT); if(t.a<.02&&uMat.z<.5) discard; vec3 tc=pow(t.rgb,vec3(2.2)); c=uMat.z>.5?mix(c,tc,t.a):tc*c; }
 vec3 o=light(c,N,vA,uMat.x,.2,vec3(0.))+c*uGlow; gl_FragColor=vec4(finish(o),uCol.a); }`;
const GLOW_VS = `precision highp float; attribute vec2 aP; uniform mat4 uVP; uniform vec3 uAt,uR,uU; varying vec2 vP; void main(){ vP=aP; gl_Position=uVP*vec4(uAt+uR*aP.x+uU*aP.y,1.); }`;
const GLOW_FS = `precision highp float; varying vec2 vP; uniform vec4 uCol; uniform float uKind; void main(){ float d=length(vP), a=uKind<.5?pow(max(0.,1.-d),2.2):uKind<1.5?pow(max(0.,1.-d*d),2.):uKind<2.5?smoothstep(.035,.0,abs(d-.93)):pow(max(0.,1.-vP.x*vP.x),2.)*(vP.y*.5+.5)*smoothstep(1.,.7,vP.y); gl_FragColor=vec4(uCol.rgb*a*uCol.a,a*uCol.a*(uKind>.5&&uKind<1.5?1.:0.)); }`;
const DUST_VS = `precision highp float; attribute vec4 aP; uniform mat4 uVP; uniform vec4 uBox; uniform vec3 uMid,uEye2; uniform float uT,uPx; varying float vA; void main(){ vec3 p=fract(aP.xyz+vec3(sin(uT*.11+aP.w*40.)*.02,uT*uBox.w*(.5+aP.w),cos(uT*.09+aP.w*50.)*.02))-.5; p=uMid+p*uBox.xyz; gl_Position=uVP*vec4(p,1.); float d=length(p-uEye2); gl_PointSize=clamp(uPx*(.5+aP.w)/d,1.,40.*uPx/8.); vA=(.35+.65*abs(sin(uT*.7+aP.w*60.)))*smoothstep(.5,2.,d)*smoothstep(.5,.35,abs(p.y-uMid.y)/uBox.y); }`;
const DUST_FS = `precision highp float; varying float vA; uniform vec4 uCol; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(uCol.rgb*pow(max(0.,1.-d),1.8)*vA*uCol.a,0.); }`;
const BACK_VS = `attribute vec2 aP; varying vec2 vP; void main(){ vP=aP; gl_Position=vec4(aP,.99999,1.); }`;
const BACK_FS = `precision highp float; varying vec2 vP; uniform vec3 uA,uC,uR,uU,uF; uniform vec4 uSun; uniform vec3 uSunCol; uniform float uLift; float noise(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 tone(vec3 c){ c*=uLift; c=(c*(2.51*c*.72+.06))/(c*(2.43*c*.72+.55)+.10); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
void main(){ vec3 d=normalize(uF+uR*vP.x+uU*vP.y); vec3 c=mix(uA,uC,smoothstep(-.35,.55,d.y)); float s=max(0.,dot(d,normalize(uSun.xyz))); c+=uSunCol*(pow(s,uSun.w)+.35*pow(s,uSun.w*.12)); gl_FragColor=vec4(tone(c)+(noise(gl_FragCoord.xy)-.5)/120.,1.); }`;

const ONE = place([0, 0, 0]);

export function makeRenderer(gl, { people, sets = {}, art, ui, shadow = 1024 }) {
  gl.getExtension('OES_standard_derivatives'); gl.getExtension('OES_element_index_uint');
  const build = (v, f) => {
    const p = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f.replace(/TEXELS/g, shadow.toFixed(1))]]) { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader'); gl.attachShader(p, o); }
    for (let i = 0; i < 4; i++) gl.bindAttribLocation(p, i, [['aP', 'aN', 'aB', 'aW'], ['aP', 'aT', '_a', '_b'], ['aP', 'aN', 'aT', 'aA']][v.includes('aB') ? 0 : v.includes('aA;') ? 2 : 1][i]);
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } return { p, u };
  };
  const person = build(PERSON_VS, PERSON_FS), personS = build(PERSON_VS.replace('uniform vec4 uPal[10];', 'vec4 uPal(int i){return vec4(0.);}').replace('uPal[m]', 'vec4(0.)'), SHADOW_FS), set = build(SET_VS, SET_FS), thing = build(THING_VS, THING_FS), thingS = build(THING_VS, SHADOW_FS), glow = build(GLOW_VS, GLOW_FS), dust = build(DUST_VS, DUST_FS), back = build(BACK_VS, BACK_FS);
  const buf = (data, kind = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };
  const pic = (src, clampIt = true, mip = true) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (src.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (clampIt) for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); const e = mip && gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t;
  };
  const bodies = {}; for (const [k, [at, nv, it, ni]] of Object.entries(people.meta.people)) bodies[k] = { v: buf(new Uint8Array(people.data, at, nv * 20)), i: buf(new Uint8Array(people.data, it, ni * 2), gl.ELEMENT_ARRAY_BUFFER), n: ni };
  const rooms = {}, room = (k, s) => { rooms[k] = { v: buf(new Uint8Array(s.data, 0, s.meta.nv * 12)), i: buf(new Uint8Array(s.data, s.meta.nv * 12, s.meta.ni * 2), gl.ELEMENT_ARRAY_BUFFER), n: s.meta.ni, size: s.meta.size, t: pic(s.pic) }; }; for (const k of Object.keys(sets)) room(k, sets[k]);
  const atlas = art ? pic(art) : pic({ data: new Uint8Array([255, 255, 255, 255]), width: 1, height: 1 }, true, false);
  const screens = ui ? pic(ui) : atlas, quad = buf(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1])), N_DUST = 700, motes = buf(Float32Array.from({ length: N_DUST * 4 }, (_, i) => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5; return x - Math.floor(x); }));
  const shapes = {}; const shape = (name, { v, i }) => { shapes[name] = { v: buf(new Float32Array(v)), i: buf(new Uint16Array(i), gl.ELEMENT_ARRAY_BUFFER), n: i.length }; };
  const maps = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, shadow, shadow, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); const f = gl.createFramebuffer(), d = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, shadow, shadow); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); return { t, f }; });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const attr = (n, list) => { for (let i = 0; i < 4; i++) if (i < n) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, ...list[i]); } else gl.disableVertexAttribArray(i); };
  const bindBody = (b) => { gl.bindBuffer(gl.ARRAY_BUFFER, b.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i); attr(4, [[4, gl.SHORT, false, 20, 0], [4, gl.BYTE, true, 20, 8], [4, gl.UNSIGNED_BYTE, false, 20, 12], [4, gl.UNSIGNED_BYTE, true, 20, 16]]); };
  const bindShape = (b) => { gl.bindBuffer(gl.ARRAY_BUFFER, b.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i); attr(4, [[3, gl.FLOAT, false, 36, 0], [3, gl.FLOAT, false, 36, 12], [2, gl.FLOAT, false, 36, 24], [1, gl.FLOAT, false, 36, 32]]); };
  const shared = (p, s, cam) => { const L = s.light, u = p.u; gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniformMatrix4fv(u.uSM, false, s.sm); gl.uniform3fv(u.uEye, cam.pos); gl.uniform3fv(u.uKey, L.key); gl.uniform3fv(u.uKeyCol, L.keyCol); gl.uniform3fv(u.uSky, L.sky); gl.uniform3fv(u.uGround, L.ground); gl.uniform3fv(u.uRim, L.rim || [0, 0, 0]); gl.uniform3fv(u.uFog, L.fog || [0, 0, 0]); gl.uniform4fv(u.uFogAt, L.fogAt || [1e3, 0, 0, 0]); gl.uniform1f(u.uLift, L.lift || 1); gl.uniform1f(u.uShadeOn, L.noShadow ? 0 : 1); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, maps[s.slot].t); gl.uniform1i(u.uShade, 1); gl.activeTexture(gl.TEXTURE0); };
  const things = (p, list, plain) => { gl.uniform1i(p.u.uT, 0); gl.bindTexture(gl.TEXTURE_2D, atlas); let last, on = atlas; for (const o of list) { const b = shapes[o.shape]; if (!b) continue; if (b !== last) { bindShape(b); last = b; } gl.uniformMatrix4fv(p.u.uM, false, o.m); gl.uniform4fv(p.u.uCurl, o.curl ? [...o.curl, 1] : [0, 0, 0, 0]); if (!plain) { const c = o.col || [1, 1, 1]; gl.uniform4f(p.u.uCol, c[0], c[1], c[2], o.alpha ?? 1); gl.uniform4f(p.u.uMat, o.rough ?? 0.7, o.art ? 1 : 0, o.over ? 1 : 0, o.two ? 1 : 0); const t = o.art?.ui ? screens : atlas; if (o.art && t !== on) { gl.bindTexture(gl.TEXTURE_2D, t); on = t; } gl.uniform4fv(p.u.uRect, o.art?.ui || o.art || [0, 0, 1, 1]); gl.uniform3fv(p.u.uGlow, o.glow ? (o.glow.length ? o.glow : [o.glow, o.glow, o.glow]) : [0, 0, 0]); } gl.drawElements(gl.TRIANGLES, b.n, gl.UNSIGNED_SHORT, 0); } };

  return {
    shape, room, has: (name) => !!rooms[name],
    // a smaller piece of a room that is already loaded, cut to a box: [x0, x1, y0, y1, z0, z1]. whole drops what sticks out instead of trimming it
    piece(name, from, { data, meta }, cut, whole) {
      const p = new Int16Array(data.slice(0, meta.nv * 12)), i = new Uint16Array(data, meta.nv * 12, meta.ni), k = 32767 / meta.size, yes = [], out_ = (v, a) => (p[v * 6 + a] < cut[a * 2] * k ? -1 : p[v * 6 + a] > cut[a * 2 + 1] * k ? 1 : 0);
      for (let t = 0; t < i.length; t += 3) { const v = [i[t], i[t + 1], i[t + 2]]; if ([0, 1, 2].every((a) => { const o = v.map((q) => out_(q, a)); return whole ? o.every((q) => !q) : Math.abs(o[0] + o[1] + o[2]) < 3; })) yes.push(...v); }
      for (let v = 0; v < meta.nv; v++) for (let a = 0; a < 3; a++) p[v * 6 + a] = Math.max(cut[a * 2] * k, Math.min(cut[a * 2 + 1] * k, p[v * 6 + a]));
      rooms[name] = { ...rooms[from], v: buf(p), i: buf(new Uint16Array(yes), gl.ELEMENT_ARRAY_BUFFER), n: yes.length };
    },
    // first, each world's shadows; do this before anything goes on screen
    shadows(s, slot) {
      const L = s.light, r = L.reach || 2.2, mid = L.mid || [0, 0.8, 0], eye = add(mid, L.key, r * 2.5), z = norm(L.key), x = norm(cross([0, 1, 0.01], z)), y = cross(z, x); s.slot = slot; s.sm = mult(box(r, r, 0.1, r * 5), view(eye, [x, y, z])); if (L.noShadow) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, maps[slot].f); gl.viewport(0, 0, shadow, shadow); gl.clearColor(1, 1, 1, 1); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE);
      gl.useProgram(personS.p); gl.uniformMatrix4fv(personS.u.uVP, false, s.sm); for (const q of s.people || []) { bindBody(bodies[q.mesh]); gl.uniformMatrix4fv(personS.u.uM, false, q.m || ONE); gl.uniform4fv(personS.u.uB, q.skin); gl.drawElements(gl.TRIANGLES, bodies[q.mesh].n, gl.UNSIGNED_SHORT, 0); }
      gl.useProgram(thingS.p); gl.uniformMatrix4fv(thingS.u.uVP, false, s.sm); things(thingS, (s.things || []).filter((o) => !o.noShadow && (o.alpha ?? 1) > 0.5), true); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    // a doorway into another world: mark its shape, then forget how far away everything behind it was
    door(shapeName, m, cam) {
      gl.enable(gl.STENCIL_TEST); gl.stencilMask(255); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT); gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.colorMask(false, false, false, false); gl.depthMask(false); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.useProgram(thingS.p); gl.uniformMatrix4fv(thingS.u.uVP, false, cam.vp); things(thingS, [{ shape: shapeName, m }], true);
      gl.stencilFunc(gl.EQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.depthMask(true); gl.depthFunc(gl.ALWAYS); gl.useProgram(back.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); attr(1, [[2, gl.FLOAT, false, 0, 0]]); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthFunc(gl.LEQUAL); gl.colorMask(true, true, true, true);
    },
    // what still covers the doorway while it opens, like the face of the clock
    cover(s, cam, list) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.depthFunc(gl.ALWAYS); gl.useProgram(thing.p); shared(thing, s, cam); things(thing, list); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); },
    shut() { gl.disable(gl.STENCIL_TEST); },
    draw(s, cam, { px = 1 } = {}) {
      const L = s.light; gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE);
      if (s.back) { gl.useProgram(back.p); const u = back.u, B = s.back, f = Math.tan(cam.fov / 2); gl.depthMask(false); gl.bindBuffer(gl.ARRAY_BUFFER, quad); attr(1, [[2, gl.FLOAT, false, 0, 0]]); gl.uniform3fv(u.uA, B.low); gl.uniform3fv(u.uC, B.high); gl.uniform3fv(u.uR, cam.R[0].map((v) => v * f * cam.aspect)); gl.uniform3fv(u.uU, cam.R[1].map((v) => v * f)); gl.uniform3fv(u.uF, cam.R[2].map((v) => -v)); gl.uniform4fv(u.uSun, B.sun || [0, 1, 0, 9]); gl.uniform3fv(u.uSunCol, B.sunCol || [0, 0, 0]); gl.uniform1f(u.uLift, L.lift || 1); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true); }
      for (const q of s.sets || []) { const r = rooms[q.name]; if (!r) continue; gl.useProgram(set.p); shared(set, s, cam); gl.uniformMatrix4fv(set.u.uM, false, q.m || ONE); gl.uniform1f(set.u.uSize, r.size); gl.uniform3fv(set.u.uTint, q.tint || [1, 1, 1]); gl.uniform1f(set.u.uDark, q.dark ?? 0.62); gl.uniform1i(set.u.uT, 0); gl.bindTexture(gl.TEXTURE_2D, r.t); gl.bindBuffer(gl.ARRAY_BUFFER, r.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.i); attr(2, [[4, gl.SHORT, true, 12, 0], [2, gl.UNSIGNED_SHORT, true, 12, 8]]); gl.drawElements(gl.TRIANGLES, r.n, gl.UNSIGNED_SHORT, 0); }
      if (s.people?.length) { gl.useProgram(person.p); shared(person, s, cam); const u = person.u; gl.enable(gl.CULL_FACE); for (const q of s.people) { bindBody(bodies[q.mesh]); const f = q.now.face; gl.uniformMatrix4fv(u.uM, false, q.m || ONE); gl.uniform4fv(u.uB, q.skin); gl.uniform4fv(u.uPal, q.paint.pal); gl.uniform3fv(u.uHair, q.paint.brow); gl.uniform3fv(u.uIris, q.paint.iris); gl.uniform1f(u.uLash, q.paint.lash); gl.uniform4f(u.uFace, f.blink, f.gx, f.gy, f.blush); gl.uniform4f(u.uFace2, f.smile, f.open, f.brow, f.worry); gl.drawElements(gl.TRIANGLES, bodies[q.mesh].n, gl.UNSIGNED_SHORT, 0); } gl.disable(gl.CULL_FACE); }
      if (s.things?.length) { gl.useProgram(thing.p); shared(thing, s, cam); things(thing, s.things.filter((o) => !o.alpha || o.alpha >= 1 )); const clear = s.things.filter((o) => o.alpha > 0 && o.alpha < 1); if (clear.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); things(thing, clear); gl.depthMask(true); } }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      if (s.glows?.length) { gl.useProgram(glow.p); gl.uniformMatrix4fv(glow.u.uVP, false, cam.vp); gl.bindBuffer(gl.ARRAY_BUFFER, quad); attr(1, [[2, gl.FLOAT, false, 0, 0]]); for (const g of s.glows) { const R = g.R || cam.R, [a, b] = g.size.length ? g.size : [g.size, g.size]; gl.uniform3fv(glow.u.uAt, g.at); gl.uniform3fv(glow.u.uR, R[0].map((v) => v * a)); gl.uniform3fv(glow.u.uU, R[1].map((v) => v * b)); gl.uniform4f(glow.u.uCol, ...g.col, g.alpha ?? 1); gl.uniform1f(glow.u.uKind, g.kind || 0); gl.drawArrays(gl.TRIANGLES, 0, 6); } }
      if (s.dust) { const d = s.dust; gl.useProgram(dust.p); gl.uniformMatrix4fv(dust.u.uVP, false, cam.vp); gl.bindBuffer(gl.ARRAY_BUFFER, motes); attr(1, [[4, gl.FLOAT, false, 0, 0]]); gl.uniform4f(dust.u.uBox, ...d.box, d.rise ?? 0.01); gl.uniform3fv(dust.u.uMid, d.mid); gl.uniform3fv(dust.u.uEye2, cam.pos); gl.uniform1f(dust.u.uT, d.t); gl.uniform1f(dust.u.uPx, (d.px || 7) * px); gl.uniform4f(dust.u.uCol, ...d.col, d.alpha ?? 1); gl.drawArrays(gl.POINTS, 0, Math.min(N_DUST, d.n || N_DUST)); }
      gl.depthMask(true); gl.disable(gl.BLEND);
    },
  };
}

const look = (skin, top, top2, leg, shoe, sole, hair, lace, metal, more) => {
  const kind = [more.warm ?? 0.8, 1, 1, 1, 0.8, 0.8, more.cloth ? 1 : 0.1, 0.9, 0.4, 0.5], pal = new Float32Array(40);
  [skin, top, top2, leg, shoe, sole, hair, lace, metal, skin].forEach((h, i) => pal.set([...hex(h), kind[i]], i * 4)); return { pal, brow: hex(more.brow || hair), iris: hex(more.iris), lash: more.lash ? 0.9 : 0 };
};
export const LOOKS = {
  arnav: look('#b97c56', '#dd5a33', '#c64c28', '#2c3340', '#f4f1ea', '#fbfaf6', '#1d1614', '#fff4ea', '#30343a', { iris: '#3a2016', warm: 0.7 }),
  maya: look('#f0bf9c', '#f0c25a', '#e2ac3e', '#54708e', '#5b4a3f', '#f4efe4', '#3a211a', '#ffffff', '#2b3a52', { iris: '#5a3a1e', lash: 1 }),
  leo: look('#f6cdb0', '#5f8a72', '#f4f1e8', '#3e4650', '#d9573a', '#fbfaf6', '#a8542a', '#ffffff', '#24282e', { iris: '#3c6a52', brow: '#8a4422' }),
  noor: look('#d59f76', '#8c86b8', '#7d77aa', '#39414f', '#f4f1ea', '#fbfaf6', '#3f6f78', '#ffffff', '#30343a', { iris: '#3b2414', cloth: true, lash: 1, brow: '#2a1a14' }),
};
