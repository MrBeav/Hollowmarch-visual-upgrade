// One surface shader for the whole game: packed textures, parallax depth, puddles,
// and light read from a baked grid, so a hundred torches cost the same as one.
import * as THREE from 'three';
import { CONTACT_LIMIT } from './actor-light.js';
const speck = () => { const d = new Uint8Array(65536); let s = 77; for (let i = 0; i < d.length; i++) { s = Math.imul(s ^ s >>> 15, s | 1); s ^= s + Math.imul(s ^ s >>> 7, s | 61); d[i] = Math.imul(s ^ i * 2654435761, 1597334677) >>> 24; } const t = new THREE.DataTexture(d, 256, 256, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
export const U = { uMill:{value:new THREE.Vector4(-100,-100,0,0)}, uFootWaves:{value:Array.from({length:4},()=>new THREE.Vector3(0,0,-100))}, uToll:{value:new THREE.Vector3(0,0,-100)}, uDraft:{value:new THREE.Vector4(0,0,0,-100)}, uNz:{value:speck()}, uL0:{value:null}, uL1:{value:null}, uL2:{value:null}, uGD:{value:null}, uLB:{value:1}, uGI:{value:1}, uTime:{value:0}, uWall:{value:new THREE.Color(1,1,1)}, uWet:{value:.5}, uGround:{value:null}, uGroundOn:{value:0}, uPom:{value:1}, uDet:{value:0}, uPsh:{value:0}, uActorFire:{value:new THREE.Vector3(1,.65,.36)}, uActorPower:{value:new THREE.Vector3()}, uContactCount:{value:0}, uContacts:{value:Array.from({length:CONTACT_LIMIT},()=>new THREE.Vector4())}, uT1:{value:new THREE.Vector4()}, uT2:{value:new THREE.Vector4()}, uT3:{value:new THREE.Vector4()} };
export const EXT = {}; // scanned materials and gear, filled in by assets.js
export let TEX = null; const live = new Set(); // swap textures under every material without rebuilding them
export const setTex = t => { const old = TEX; TEX = t; for (const m of live) { m.own.uA.value = t[m.tex].a; m.own.uB.value = t[m.tex].b; if (m.own.uDA) { m.own.uDA.value = t.carved.a; m.own.uDB.value = t.carved.b; } } if (old) for (const k in old) old[k].rt.dispose(); };
// how many times each scan repeats per unit of texture space (three metres on walls and floors, one on carved pieces)
export const TILE = { wall: 1.2, floor: 1, cobble: 1.25, vault: 1.5, drum: 1.35, carved: .5, wood: .6 };
const VH = `varying vec2 vT; varying vec3 vWP; uniform float uTile;
#ifdef BANNER_MOTION
 uniform float uTime; uniform vec4 uDraft; varying vec3 vBannerRest;
#endif
#ifdef ENEMY_FINISH
 varying vec3 vEnemyRest;
#endif
`;
export const WATER_WAVES = /* glsl */ ` uniform vec3 uFootWaves[4];
 // A step emits a narrow leading crest and a weaker train of ripples.
 vec2 surfaceWaves(vec2 pos) {
   vec2 slope=vec2(0.);
   for(int i=0;i<4;i++){
     float age=uTime-uFootWaves[i].z;
     if(age>=0. && age<1.65){
       vec2 v=pos-uFootWaves[i].xy;
       float r=max(length(v),.015), d=r-age*1.48;
       float falloff=(1.-smoothstep(.0,1.65,age))*(1.-smoothstep(.0,.42,abs(d)));
       slope+=v/r*cos(26.*d)*falloff*.23;
     }
   }
   return slope;
 }
`;
const FH = /* glsl */`varying vec2 vT; varying vec3 vWP;
#ifdef BANNER_MOTION
 varying vec3 vBannerRest;
#endif
#ifdef ENEMY_FINISH
 varying vec3 vEnemyRest; uniform float uEnemySeed; uniform vec3 uActorFire,uActorPower;
#endif
uniform sampler2D uA,uB,uL0,uL1,uL2,uGD; uniform float uLB,uGI,uTime,uWet,uPom,uDepth,uRust; uniform vec3 uWall, uToll; uniform vec4 uMill;
#ifdef WATER
${WATER_WAVES}
#endif
uniform float uDet,uPsh; uniform sampler2D uDA,uDB,uC; uniform float uFlip,uThemeLook; float gMet=0.; uniform vec4 uT1,uT2,uT3; vec2 gDx,gDy,gDet=vec2(0);
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
uniform sampler2D uNz; float nt(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uNz,(i+f+.5)/256.,0.).r;} // the same blotches as ns, from a small texture
mat3 cot(vec3 N,vec3 p,vec2 uv){vec3 a=dFdx(p),b=dFdy(p);vec2 c=dFdx(uv),d=dFdy(uv);vec3 q=cross(b,N),r=cross(N,a);vec3 T=q*c.x+r*d.x,B=q*c.y+r*d.y;float m=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));return mat3(T*m,B*m,N);}
#ifdef SKIN
 uniform sampler2D uWnd,uWid; uniform vec2 uCut[16]; uniform float uLost[8],uStump; varying vec4 vSk; float gBlood=0.,gBloodR=.2;
#endif
#ifdef BODY
 uniform vec4 uGash[10]; uniform float uDry[10]; varying vec3 vRs;
#endif
vec2 gUv; vec4 gA,gB; float gWater=0.,gOxide=0.,gContact=1.; mat3 gTB; vec4 gAmb;
#ifdef FLOOR_CONTACT
 uniform int uContactCount;uniform vec4 uContacts[${CONTACT_LIMIT}];
 float footOcclusion(vec3 p){
  float shade=0.;
  vec2 delta=p.xz-cameraPosition.xz;
  vec2 away=delta*inversesqrt(dot(delta,delta)+.1);
  float strength=1.-smoothstep(3.,8.,length(delta));
  for(int i=0;i<${CONTACT_LIMIT};i++){
   if(i>=uContactCount)break;
   vec4 f=uContacts[i];vec2 d=p.xz-f.xz;float h=abs(p.y-f.y);
   float radius=f.w*(1.+min(h,1.)*.65);
   float fall=1.-smoothstep(.025,.43,h);
   float q=dot(d,d)/max(radius*radius,.001);
   // Penumbra stretches away from the carried flame, softly detaching at toe-off.
   float along=dot(d,away)/radius;
   float across=max(0.,q-along*along);
   float pen=exp(-across*1.9-pow(abs(along-.83-h),2.)*.68)*strength;
   shade=max(shade,(exp(-q*3.3)+.42*pen)*fall);
  }
  return 1.-min(.66,shade*.52);
 }
#endif
#if defined(WORLD) || defined(ARCH_FINISH)
 uniform sampler2D uGround;uniform float uGroundOn;
 // Project along the actual surface, avoiding directional stretching of world-space dirt.
 float triGrain(vec3 p,vec3 n){
  vec3 b=abs(n);b*=b;b*=b;b/=max(dot(b,vec3(1.)),.0001);
  return nt(p.zy)*b.x+nt(p.xz)*b.y+nt(p.xy)*b.z;
 }
 float localFloor(vec3 p,vec3 n){
  if(uGroundOn<.5)return 0.;
  vec4 f=textureLod(uGround,(p.xz+n.xz*.38)*uGI,0.);
  return f.a>.25?f.g*14.-10.:0.;
 }
#endif
`;
const SURF = /* glsl */`

 #ifdef TORN
  { vec2 q=vT; vec3 tearPos=vWP;
  #ifdef BANNER_MOTION
   tearPos=vBannerRest;
  #endif
  float id=floor(tearPos.x*.7)+floor(tearPos.z*.7)*7., n1=ns(vec2(q.x*7.+id,q.y*2.6)),n2=ns(q*vec2(34.,22.)+id),n3=ns(vec2(q.x*90.,q.y*7.)+id), e=.03+.24*n1*n1+.05*n2+.05*n3; float ho=ns(q*vec2(5.,8.)+id*3.)+.16*n2; float sd=min(q.x,1.-q.x); if(q.y<e||ho>1.02||sd<.012*n3+.016*n2) discard; }
 #endif
 { vec3 N0=normalize(vNormal)*(gl_FrontFacing?1.:-1.); gTB=cot(N0,-vViewPosition,vT); gUv=vT; vec2 ddx=dFdx(vT)*uLB,ddy=dFdy(vT)*uLB;
 #ifdef POM
  float vd=length(vViewPosition), fade=(1.-smoothstep(7.,13.,vd))*uPom;
  if(fade>.01){ vec3 V=normalize(normalize(vViewPosition)*gTB); float nl=mix(mix(26.,40.,uPsh),mix(9.,13.,uPsh),clamp(abs(V.z),0.,1.))*mix(1.,.45,smoothstep(3.,12.,vd));
   vec2 dl=-V.xy/max(abs(V.z),.22)*uDepth*fade/nl; float st=1./nl,ly=0.,hp=0.,hc=1.-textureGrad(uA,gUv,ddx,ddy).a;
   for(int i=0;i<41;i++){ if(ly>=hc)break; hp=hc-ly; gUv+=dl; ly+=st; hc=1.-textureGrad(uA,gUv,ddx,ddy).a; }
   float af=ly-hc; gUv-=dl*clamp(af/max(af+hp,1e-4),0.,1.); }
 #endif
  gDx=ddx; gDy=ddy;
 #ifdef EXT
  vec3 rm=textureGrad(uC,gUv,ddx,ddy).rgb; vec2 en=textureGrad(uB,gUv,ddx,ddy).xy; en.y=.5+(en.y-.5)*uFlip; gA=vec4(textureGrad(uA,gUv,ddx,ddy).rgb,.6); gB=vec4(en,clamp(rm.g,.05,1.),rm.r); gMet=rm.b;
 #else
  gA=textureGrad(uA,gUv,ddx,ddy); gB=textureGrad(uB,gUv,ddx,ddy);
 #endif
 }
 #ifdef DET
  float dk=uDet*(1.-smoothstep(2.,6.,length(vViewPosition))); if(dk>.01){ vec2 du=gUv.yx*5.7+.37; vec4 dA=textureGrad(uDA,du,gDx.yx*5.7,gDy.yx*5.7); gDet=(textureGrad(uDB,du,gDx.yx*5.7,gDy.yx*5.7).yx*2.-1.)*dk*.55; gA.rgb*=mix(1.,.72+.42*dA.a,dk); }
 #endif
 vec3 alb=gA.rgb;
 #ifdef SKIN
 // Fine pore variation in the original UV space, faded before it can alias.
 { vec2 poreUv=vT*410.;float fade=1.-smoothstep(.35,1.25,max(fwidth(poreUv.x),fwidth(poreUv.y)));float pore=(nt(poreUv)-.5)*fade;
   alb*=1.+pore*.055;gB.b=clamp(gB.b+pore*.085,.12,1.);gDet+=vec2(pore*.024,-pore*.018); }
 { int wi=int(texture2D(uWid,vT).r*255./16.+.5); vec2 c=uCut[clamp(wi,0,15)]; int fi=int(vSk.x*8.+.5); float lost=uLost[clamp(fi,0,7)];
   if(c.x*step(1.,float(wi))+lost+uStump>.001){ vec3 w=textureGrad(uWnd,vT,gDx,gDy).rgb; float op=c.x*step(1.,float(wi)),core=smoothstep(.3,.72,w.b)*op,br=smoothstep(.02,.25,w.b)*op;
   vec2 e=vec2(1./2048.,0.); gDet+=-vec2(textureGrad(uWnd,vT+e,gDx,gDy).r-textureGrad(uWnd,vT-e,gDx,gDy).r,textureGrad(uWnd,vT+e.yx,gDx,gDy).r-textureGrad(uWnd,vT-e.yx,gDx,gDy).r)*2.2*op;
   float grain=ns(vT*900.)*.5+ns(vT*260.)*.5; gBlood=smoothstep(1.02-op,1.3-op,w.g+.25*grain*step(.02,w.g))*step(.01,op); gBloodR=mix(.2,.62,c.y);
   alb=mix(alb,alb*vec3(.66,.36,.44),br*.8*(1.-c.y*.4)); alb=mix(alb,mix(vec3(.17,.006,.005),vec3(.075,.018,.012),c.y),gBlood*(.94-.25*c.y*grain)); alb=mix(alb,mix(vec3(.30,.03,.025),vec3(.035,.004,.004),smoothstep(.45,.95,core)),core*.9);
   float nub=lost*smoothstep(.04,.35,vSk.y+.12*grain); float sk=uStump*smoothstep(.15,.85,vSk.z+.35*(grain-.5)); float raw=max(nub,sk);
   alb=mix(alb,mix(vec3(.20,.012,.010),vec3(.07,.006,.006),grain),raw*.95); gBlood=max(gBlood,raw); gB.b=mix(gB.b,gBloodR,gBlood*.95); } }
 #endif
 #ifdef BODY
 { float soak=0.,core=0.,dry=0.; for(int i=0;i<10;i++){ vec4 q=uGash[i]; if(q.w<.01)continue; vec3 d=vRs-q.xyz; if(dot(d,d)>.045)continue; float fi=float(i),a=fi*1.9+.35,n=ns(vRs.xy*170.+fi)*.5+ns(vRs.xy*46.+fi)*.5; vec2 p=vec2(d.x*cos(a)+d.y*sin(a),d.y*cos(a)-d.x*sin(a));
   float sl=length(vec2(p.x*.24,p.y+.004*sin(p.x*95.+fi)))+(n-.5)*.0045; core=max(core,smoothstep(.0085*q.w+.0015,.004*q.w,sl)); vec2 r=vec2(d.x*1.15,d.y>0.?d.y*1.5:d.y*.60); float s=smoothstep(.10*q.w+.018,.018,length(r)+(n-.5)*.055); if(s>soak){soak=s;dry=uDry[i];} }
   if(soak>.002){ float l=dot(alb,vec3(.33)); alb=mix(alb,mix(vec3(.13,.007,.006),vec3(.060,.018,.012),dry)*(.35+l*2.2),soak*.93); gB.b=mix(gB.b,mix(.36,.82,dry),soak*.8); alb=mix(alb,mix(vec3(.21,.018,.014),vec3(.035,.004,.004),smoothstep(.35,.95,core)),core); gB.b=mix(gB.b,mix(.2,.6,dry),core); gB.xy=mix(gB.xy,vec2(.5),core*.6); } }
 #endif
 #ifdef WORLD
  // Weathering follows the architecture: damp mortar, runoff on vertical faces,
  // mineral deposits on drying edges and moss in sheltered recesses.
  float mac=nt(vWP.xz*.31+vWP.y*.27)*.6+nt(vWP.zx*.93+vWP.y*.8)*.4;
  alb*=uWall*mix(.72,1.25,mac)*(vWP.y<-.4?exp((vWP.y+.4)*.42):1.);
  vec3 worldN=inverseTransformDirection(normalize(vNormal),viewMatrix);
  float up_=abs(worldN.y),wl=1.-smoothstep(.3,.7,up_),al=vWP.x+vWP.z;
  float weatherY=vWP.y;
  if(uDet>.5)weatherY-=localFloor(vWP,worldN);
  float jo=1.-smoothstep(.30,.62,gA.a), baseDamp=(1.-smoothstep(.0,1.1,weatherY+nt(vWP.xz*2.+vWP.y)*.5-.25))*wl*uWet;
  alb*=1.-baseDamp*mix(.24,.52,jo);
  float runoff=nt(vec2(al*1.9,vWP.y*.16+3.))*.72+nt(vec2(al*6.5,vWP.y*.5))*.28;
  float dr=smoothstep(.53,.77,runoff)*wl*uWet*smoothstep(-.3,1.4,weatherY);
  alb*=1.-.57*dr; gB.b=mix(gB.b,.31,dr*.82);
  // Distinct floor identities: wet algae and old flood tide lines, soot-blackened prison stone, ash at the throne.
  if(uThemeLook>.5 && uThemeLook<1.5){
   // Old lime wash exposed beneath mineral runs, broken up along mortar joints.
   float seam = smoothstep(.43,.80,nt(vec2(al*.45,weatherY*.81)+3.1)+.17*jo);
   float chalk = seam*wl*smoothstep(.7,2.1,weatherY)*(1.-smoothstep(3.8,5.6,weatherY));
   alb=mix(alb,alb*vec3(1.25,1.18,1.03)+vec3(.021,.019,.014),chalk*.82);
   gB.b=mix(gB.b,.87,chalk*.63);
   float tide=1.-smoothstep(.035,.18,abs(weatherY-.63-nt(vWP.xz*.38)*.21));
   float algae=smoothstep(.36,.72,nt(vWP.xz*2.1+vWP.y*.3))*wl*(1.-smoothstep(.12,1.52,weatherY));
   alb=mix(alb,alb*vec3(.58,.84,.59),algae*.66); alb=mix(alb,alb*vec3(1.27,1.30,1.08),tide*wl*.38);
   gB.b=mix(gB.b,.25,algae*.63);
  }else if(uThemeLook>1.5 && uThemeLook<2.5){
   float stain=smoothstep(.39,.80,runoff+jo*.11)*wl;
   alb*=mix(vec3(1.),vec3(.69,.70,.75),stain*.55);gB.b=mix(gB.b,.78,stain*.30);
  }else if(uThemeLook>2.5){
   float ash=smoothstep(.35,.77,nt(vWP.xz*.69+vWP.y*.27))*mix(.70,1.,wl);
   alb*=mix(vec3(1.),vec3(.57,.47,.40),ash*.55);gB.b=mix(gB.b,.85,ash*.4);
  }
  // Old cart tracks polish the high faces of the causeway. Silt remains in the joints.
  vec2 millXZ=abs(vWP.xz-uMill.xy);
  if(max(millXZ.x,millXZ.y)<13.5){
   float bank=min(millXZ.x,millXZ.y);
   float stone=up_*(1.-smoothstep(.08,.21,abs(vWP.y)));
   float track=(1.-smoothstep(.045,.19,abs(bank-.64+.043*(mac-.5))))*stone;
   float grit=smoothstep(.31,.76,nt(vWP.xz*11.3)+.26*jo);
   float silt=stone*smoothstep(.86,1.42,bank)*grit;
   alb=mix(alb,alb*vec3(.62,.59,.45)+vec3(.024,.016,.007),silt);
   alb*=1.+track*(.18-.32*jo);
   gB.b=mix(gB.b,.24,track*(1.-jo)*.84);
   gDet*=1.-track*.42;
   float scale=wl*(1.-smoothstep(.03,.36,abs(vWP.y-1.63-.14*mac)))*grit;
   alb+=scale*vec3(.080,.069,.048);
  }
  // Pale mineral residue appears where a damp streak meets dry stone, not across its wet core.
  float salt=smoothstep(.45,.58,runoff)*(1.-smoothstep(.60,.72,runoff))*wl*min(1.,uWet*1.4)*mix(.35,1.,jo);
  alb=mix(alb,alb*vec3(1.34,1.29,1.16)+vec3(.018,.016,.012),salt*.52);
  gB.b=mix(gB.b,.83,salt*.45);
  float g0=nt(vWP.xz*.55+vWP.y*.62+9.)*.6+nt(vWP.xz*3.1+vWP.y*3.3)*.28+nt(vWP.xz*13.+vWP.y*11.)*.12;
  float ms=smoothstep(.48,.68,g0+dr*.12+baseDamp*.08)*min(1.,uWet*1.15);
  float mo=ms*mix(.16,1.,jo)*mix(.63,1.,smoothstep(.35,.72,gB.a));
  float grain=nt(vWP.xz*24.+vWP.y*21.);
  vec3 mc=mix(vec3(.024,.035,.010),vec3(.093,.111,.037),clamp(grain*.8+gA.a*.2,0.,1.));
  alb=mix(alb,mc,mo*.88); gB.b=mix(gB.b,.94,mo); gB.a=mix(gB.a,1.,mo*.24);
  #ifdef DET
   // Ultra: fine mottling and visible micro-relief on close moss and mineral crust.
   float weatherDetail=uDet*(1.-smoothstep(3.,8.,length(vViewPosition)));
   if(weatherDetail>.01){
    float fleck=nt(vWP.xz*41.+vWP.y*37.+17.);
    alb*=mix(1.,mix(.72,1.32,fleck),weatherDetail*clamp(mo+salt*.7,0.,1.));
    gDet*=1.+weatherDetail*clamp(mo+salt*.5,0.,1.)*.35;
    // The scan remains the base. Add coherent pores, crystalline salt and damp mortar response.
    vec3 wp=vWP*47.;vec3 dp=fwidth(wp);
    float grainFade=1.-smoothstep(.48,1.5,max(dp.x,max(dp.y,dp.z)));
    float grains=(triGrain(wp,worldN)-.5)*grainFade;
    float crustPatch=triGrain(vWP*3.1+vec3(8.,2.,4.),worldN);
    float cavities=1.-smoothstep(.42,.92,gB.a);
    float pore=smoothstep(.52,.79,triGrain(vWP*17.+vec3(4.,12.,3.),worldN)+cavities*.18);
    float damp=clamp(max(baseDamp*.95,dr*.82)+ms*.20,0.,1.);
    float crust=salt*smoothstep(.34,.67,crustPatch);
    float exposed=(1.-clamp(mo,0.,1.))*weatherDetail;
    alb*=1.+exposed*(grains*.16-pore*.12);
    alb=mix(alb,alb*vec3(1.11,1.08,1.00)+vec3(.012,.011,.009),crust*weatherDetail*.28);
    gB.b=clamp(mix(gB.b,.40,damp*exposed*.56)+grains*.14*weatherDetail+crust*.09,.16,1.);
    gDet+=vec2(grains*.05,-grains*.036)*exposed;
    gB.a=clamp(gB.a-pore*exposed*.035,0.,1.);
   }
  #endif
 #endif
 #ifdef WET
  float wetField=nt(vWP.xz*.42+3.)*.75+nt(vWP.xz*1.7)*.25;
  float flooded=step(.5,uThemeLook)*(1.-step(1.5,uThemeLook));
  float pw=clamp(smoothstep(.5-flooded*.10,.72,wetField)*uWet,0.,1.); 
  if(uDet>.5){
    // Small pools collect in scan depressions; rough damp stone borders the waterline.
    float edgeNoise=(nt(vWP.xz*7.3+19.)-.5)*.095+(nt(vWP.xz*18.4)-.5)*.035;
    gWater=smoothstep(-.045,.12,pw*1.02-gA.a*.90+edgeNoise)*step(.015,pw);
  }else gWater=smoothstep(-.06,.1,pw*1.05-gA.a*.9)*step(.01,pw);
  // Preserve stone texture beneath the water film; exposed wet stone has softer reflections.
  alb*=mix(1.,.49,max(gWater,pw*.72)); gB.b=mix(gB.b,.26,max(pw*.95,uWet*.25)*(1.-gWater));
  #ifdef WATER
   vec2 wakeSlope = surfaceWaves(vWP.xz);
   float front = distance(vWP.xz,uToll.xy) - (uTime-uToll.z)*4.5;
   float wake = (1.-smoothstep(.0,2.4,abs(front)))*sin(front*10.);
   gWater=.94; vec3 waterColor=mix(vec3(.020,.026,.018),vec3(.012,.038,.031),flooded); alb=vec3(.13,.23,.20)*length(wakeSlope)+waterColor+vec3(.03,.19,.17)*max(0.,wake)+.02*smoothstep(.55,.8,ns(vWP.xz*1.3+uTime*.05));
  #endif
 #endif
 #ifdef ARCH_FINISH
  if(uDet>.5){
    vec3 an=inverseTransformDirection(normalize(vNormal),viewMatrix);
    float height=max(0.,vWP.y-localFloor(vWP,an));
    float damp=(1.-smoothstep(.12,1.65,height))*min(1.,uWet);
    float stain=triGrain(vWP*2.2+vec3(6.,8.,2.),an)*.64+triGrain(vWP*8.3,an)*.36;
    float cavity=1.-smoothstep(.30,.85,gB.a);
    vec3 q=vWP*65.;vec3 dq=fwidth(q);float fade=1.-smoothstep(.4,1.3,max(dq.x,max(dq.y,dq.z)));
    float fine=(triGrain(q,an)-.5)*fade;
    #ifdef ARCH_WOOD
      float rot=smoothstep(.45,.79,stain+damp*.18+cavity*.15);
      alb*=mix(vec3(1.),vec3(.60,.55,.46),rot*.53)*(1.+fine*.12);
      gB.b=clamp(mix(gB.b,.91,rot*.28)-damp*.07,.25,1.);
      gDet+=vec2(fine*.032,-fine*.018);
    #else
      float oxide=smoothstep(.44,.75,stain+cavity*.21+damp*.20);
      float rubbed=(1.-oxide)*smoothstep(.50,.92,gB.a);
      #ifdef ARCH_BRONZE
       vec3 patina=mix(alb*vec3(.55,.75,.58),vec3(.042,.101,.074),.27);
       alb=mix(alb,patina,oxide*.58);
      #else
       vec3 rust=mix(alb*vec3(.66,.40,.24),vec3(.095,.029,.011),.32);
       alb=mix(alb,rust,oxide*.63);
      #endif
      alb*=1.+rubbed*.08+fine*.12;
      gB.b=clamp(mix(gB.b,.86,oxide*.54)-rubbed*.11+fine*.10,.12,1.);
      gOxide=oxide*.72;
      gDet+=vec2(fine*.042,-fine*.031);
    #endif
  }
 #endif
 #ifdef ENEMY_FINISH
  // Bind-pose coordinates keep grime attached to the sculpt as it moves.
  { vec2 ep=vec2(vEnemyRest.x+vEnemyRest.z*.61,vEnemyRest.y-vEnemyRest.z*.37)+uEnemySeed*vec2(3.7,6.1);
    float ePatch=nt(ep*9.)*.68+nt(ep*22.+19.)*.32;
    float cavity=1.-smoothstep(.35,.83,gB.a);
    float worn=smoothstep(.58,.92,gB.a)*(1.-smoothstep(.45,.76,ePatch));
    vec2 fineUV=ep*91.;
    float fineFade=1.-smoothstep(.45,1.35,max(fwidth(fineUV.x),fwidth(fineUV.y)));
    float grain=(nt(fineUV)-.5)*fineFade;
    #ifdef ENEMY_ARMOR
     float oxide=smoothstep(.46,.80,ePatch+cavity*.20);
     alb*=mix(vec3(1.03,1.03,1.02),vec3(.76,.67,.58),oxide*.66);
     alb*=1.+worn*.11+grain*.10;
     gB.b=clamp(mix(gB.b,.83,oxide*.36)-worn*.10,.10,1.);
     gDet+=vec2(grain*.045,-grain*.026);
     if(uDet>.5){gB.b=clamp(gB.b-worn*.12+oxide*.065,.09,1.);gOxide=oxide*.29;}
    #elif defined(ENEMY_BONE)
     // Skull recesses are in rest space so the stain follows the moving face.
     vec3 face=vec3(abs(vEnemyRest.x),vEnemyRest.y,vEnemyRest.z);
     vec2 socket=(face.xy-vec2(.031,1.606))/vec2(.027,.024);
     float hollow=(1.-smoothstep(.52,1.61,length(socket)))*smoothstep(.01,.049,face.z);
     vec2 cheek=(face.xy-vec2(.046,1.572))/vec2(.026,.012);
     float ridge=(1.-smoothstep(.24,1.28,length(cheek)))*smoothstep(.035,.069,face.z);
     alb*=1.-hollow*.59+ridge*.18;
     gB.a*=1.-hollow*.38;
     float age=smoothstep(.36,.80,ePatch+cavity*.16);
     alb*=mix(vec3(1.),vec3(.80,.72,.59),age*.42)*(1.+grain*.07);
     gB.b=clamp(gB.b+age*.07-worn*.035,.2,1.);
    #elif defined(ENEMY_CLOTH)
     float dust=(1.-smoothstep(.22,1.3,vEnemyRest.y))*smoothstep(.27,.74,ePatch);
     alb=mix(alb,alb*vec3(1.22,1.15,1.02)+vec3(.018,.012,.006),dust*.45);
     alb*=1.-cavity*.10+grain*.10;
     gB.b=clamp(gB.b+dust*.13,.24,1.);
    #elif defined(ENEMY_CHITIN)
     float shell=smoothstep(.42,.78,ePatch)*(1.-cavity);
     alb*=mix(vec3(.90,.86,.82),vec3(1.07,1.02,.97),ePatch)*(1.+grain*.06);
     gB.b=clamp(gB.b-shell*.14,.16,1.);
     if(uDet>.5)gB.b=clamp(gB.b-shell*.09+grain*.08,.13,1.);
    #elif defined(ENEMY_GEAR)
     if(uDet>.5){float shine=worn*gMet;gB.b=clamp(gB.b-shine*.12+grain*.06,.09,1.);}
    #endif
  }
 #endif
 #ifdef CLEAN
  { float l=dot(alb,vec3(.33)); alb=vec3(mix(.55,.92,clamp(l*1.8,0.,1.))); gB.b=mix(.13,.36,gB.b); gB.xy=mix(vec2(.5),gB.xy,.55); gB.a=mix(1.,gB.a,.5); }
 #endif
 #ifdef BLADE_DETAIL
  // Directional grinding marks and subtle blade-length scuffs. Derivative fade
  // removes sub-pixel scratches instead of letting them shimmer in motion.
  { vec2 brushUV=vec2(vT.x*640.,vT.y*7.);
    float aa=1.-smoothstep(.35,1.25,fwidth(brushUV.x));
    float brush=(nt(brushUV)-.5)*aa;
    vec2 grindUV=vec2(vT.x*23.,vT.y*280.);
    float ga=1.-smoothstep(.35,1.25,fwidth(grindUV.y));
    float grind=(nt(grindUV+13.)-.5)*ga;
    alb*=clamp(1.+brush*.18+grind*.07,.84,1.16);
    gB.b=clamp(gB.b+brush*.15+grind*.10,.075,1.);
    gDet+=vec2(brush*.035,grind*.018);
  }
 #endif
 #ifdef GRIP_DETAIL
  { vec2 lu=vT*vec2(83.,95.);
    float fadeLeather=1.-smoothstep(.5,1.5,max(fwidth(lu.x),fwidth(lu.y)));
    float grainLeather=(nt(lu)-.5)*fadeLeather;
    alb*=1.+grainLeather*.18;
    gB.b=clamp(gB.b+grainLeather*.16,.25,1.);
  }
 #endif
 #ifdef PLAIN
  alb=vec3(1.); gB=vec4(.5,.5,uDepth,1.);
 #endif
 #ifdef EMBER
  totalEmissiveRadiance*=pow(1.-gA.a,3.)*9.*(.6+.6*ns(vWP.xy*9.+uTime*.7));
 #endif
 #ifdef FLOOR_CONTACT
  if(uDet>.5&&uContactCount>0)gContact=footOcclusion(vWP);
 #endif
 diffuseColor.rgb*=alb;`;
const LIGHT = /* glsl */`
 { vec3 gN=inverseTransformDirection(normalize(vNormal),viewMatrix); vec2 g=(vWP.xz+gN.xz*.32)*uGI; vec4 c0=texture2D(uL0,g),c1=texture2D(uL1,g); gAmb=texture2D(uL2,g);
  #ifdef VM
   reflectedLight.directDiffuse*=.055; reflectedLight.directSpecular*=.06;
  #else
   { float mx=max(reflectedLight.directDiffuse.r,max(reflectedLight.directDiffuse.g,reflectedLight.directDiffuse.b)); 
    #ifdef BODY
     reflectedLight.directDiffuse/=1.+mx*1.5; reflectedLight.directSpecular*=.22;
    #else
     reflectedLight.directDiffuse/=1.+mx*.45;
    #endif
   } // the eye adapts to stone right beside the flame
  #endif
  vec3 dP=c1.xyz-vWP; float d2=dot(dP,dP),dm=dot(c1.xz-vWP.xz,c1.xz-vWP.xz)+pow(c1.y-1.5,2.);
  float fl=.9+.13*ns(vec2(uTime*7.,floor(c1.x*.5)+floor(c1.z*.5)*17.))+.05*sin(uTime*19.+c1.x); fl=mix(fl,1.,smoothstep(5.,9.,c1.y)); // moonlight does not flicker
  vec3 col=c0.rgb*clamp((dm+.3)/(d2+.3),0.,3.5)*fl; float w=clamp(c0.a,0.,1.);
  #if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 3
   if(receiveShadow){ // the three nearest wall torches cast live shadows onto the baked light
    float tf=dot(gN,dP); // stone facing away from the torch is dark already
    #define TSH(I,T) { float mt=T.w*smoothstep(2.6,.5,distance(c1.xyz,T.xyz)); if(mt>.01&&tf>-.6){ PointLightShadow ps=pointLightShadows[I]; col*=mix(1.,getPointShadow(pointShadowMap[I],ps.shadowMapSize,ps.shadowIntensity,ps.shadowBias,ps.shadowRadius,vPointShadowCoord[I],ps.shadowCameraNear,ps.shadowCameraFar),mt*.92); } }
    TSH(1,uT1) TSH(2,uT2) TSH(3,uT3) }
  #endif
  #ifdef POM
   if(uPsh>.5 && gA.a<.97 && length(vViewPosition)<9.){ // stones shade each other
    vec3 Lt=normalize((viewMatrix*vec4(dP,0.)).xyz)*gTB; if(Lt.z>.03){ float sn=length(vViewPosition)<4.?9.:5.; vec2 sl=Lt.xy/max(Lt.z,.16)*uDepth*(1.-gA.a)/sn; float hh=gA.a,o=0.; for(int i=1;i<10;i++){ if(float(i)>sn)break; float q=hh+(1.-hh)*float(i)/sn; o=max(o,textureGrad(uA,gUv+sl*float(i),gDx,gDy).a-q-.015); } col*=1.-clamp(o*9.,0.,.8)*(1.-smoothstep(6.,9.,length(vViewPosition))); } }
  #endif
  IncidentLight bl; bl.color=col*w; bl.direction=normalize((viewMatrix*vec4(dP,0.)).xyz); bl.visible=true;
  RE_Direct(bl,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  #ifdef ENEMY_FINISH
   if(uDet>.5){
    // Real light directions illuminate the scan, rather than a camera-facing rim overlay.
    #if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 3
     if(receiveShadow){
      #define ACTOR_FIRE(I,T,PW) { vec3 delta=T.xyz-vWP;float dd=dot(delta,delta);if(T.w>.01&&PW>.01&&dd<81.){float secondary=smoothstep(1.2,3.5,distance(c1.xyz,T.xyz));PointLightShadow ps=pointLightShadows[I];float vis_=getPointShadow(pointShadowMap[I],ps.shadowMapSize,ps.shadowIntensity,ps.shadowBias,ps.shadowRadius,vPointShadowCoord[I],ps.shadowCameraNear,ps.shadowCameraFar);float limit=max(max(c0.r,c0.g),c0.b)*.35;float power=min(limit,PW*5./(dd+1.5))*T.w*secondary*(1.-smoothstep(36.,81.,dd));IncidentLight extra;extra.color=uActorFire*power*vis_;extra.direction=normalize((viewMatrix*vec4(delta,0.)).xyz);extra.visible=true;RE_Direct(extra,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);}}
      ACTOR_FIRE(1,uT1,uActorPower.x) ACTOR_FIRE(2,uT2,uActorPower.y) ACTOR_FIRE(3,uT3,uActorPower.z)
     }
    #endif
    float facing=dot(normal,bl.direction),edge=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),4.);
    float open_=smoothstep(.35,.95,gB.a);
    #ifdef ENEMY_BONE
     // Shallow warm scattering at thin, illuminated bone edges; deep cavities remain dark.
     float scatter=(1.-smoothstep(.0,.6,facing))*smoothstep(-.55,-.06,facing)*open_;
     reflectedLight.directDiffuse+=diffuseColor.rgb*bl.color*vec3(.12,.066,.035)*scatter*(.35+.65*edge);
    #elif defined(ENEMY_CLOTH)
     reflectedLight.directDiffuse+=diffuseColor.rgb*bl.color*edge*open_*max(facing,0.)*.075;
    #elif defined(ENEMY_CHITIN)
     reflectedLight.directSpecular+=bl.color*edge*open_*max(facing,0.)*.028;
    #endif
   }
  #endif
  #ifdef SKIN
   { float nl=dot(normal,normalize((viewMatrix*vec4(dP,0.)).xyz)); reflectedLight.directDiffuse+=diffuseColor.rgb*bl.color*vec3(.16,.035,.015)*smoothstep(-.35,.05,nl)*(1.-smoothstep(.05,.45,nl)); } // light bleeding through skin at the shadow line
  #endif
  float up=.88+.10*gN.y; float cor=mix(.35,1.,smoothstep(.1,.75,gAmb.a));
  vec2 gb=vWP.xz*uGI; vec3 dyn=textureLod(uGD,gb+gN.xz*1.1*uGI,0.).rgb*.62+textureLod(uGD,gb+gN.xz*2.6*uGI,0.).rgb*.38; // light your torch and spells have thrown off the walls
  #if defined(WORLD) || defined(ARCH_FINISH) || defined(ENEMY_FINISH)
   // Reflected skylight from each mill basin. Two differently moving wave fields
   // break up the highlights. The near-still water retains a faint blue bounce.
   vec2 basin=vWP.xz-uMill.xy;
   if(max(abs(basin.x),abs(basin.y))<13.5 && vWP.y<6.5){
    float flow=basin.x<0.?uMill.z:uMill.w;
    float lightMask=(1.-smoothstep(1.,6.5,vWP.y))*smoothstep(.4,3.,abs(basin.x));
    lightMask*=1.-smoothstep(8.,13.5,max(abs(basin.x),abs(basin.y)));
    vec2 st=vec2(basin.x+vWP.y*.64,basin.y-vWP.y*.87);
    float t=uTime*.32;
    float a=nt(st*2.5+vec2(t,-t*.54));
    float b=nt(st.yx*3.7+vec2(-t*.72,t*.25)+a*.66);
    float lace=1.-smoothstep(.012,.115,abs(a*.54+b*.46-.5));
    float facing=clamp(.54-.44*gN.y-.28*gN.x*sign(basin.x),.05,1.);
    vec3 bounce=vec3(.09,.39,.51)*facing*lightMask*(.21+flow*(.19+lace*.83));
    gAmb.rgb+=bounce;
   }
  #endif
  gAmb.rgb+=dyn*.9; irradiance+=(gAmb.rgb+col*(1.-w)*.45)*cor*up; }`;
// three.js works out every lamp for every pixel, even lamps that are off. Skip those
const BEGIN = THREE.ShaderChunk.lights_fragment_begin.replace(/(getPointLightInfo[\s\S]*?)(RE_Direct\( directLight)/, '$1if ( directLight.visible ) $2') + '\n';
export function surf(tex, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? 0xffffff, metalness: o.metal ?? 0, roughness: 1, side: o.side ?? THREE.FrontSide, vertexColors: !!o.vc, envMapIntensity: 1 });
  const d = m.defines; if (o.pom) d.POM = 1; if (o.world) d.WORLD = 1; if (o.wet || o.water) d.WET = 1; if (o.water) d.WATER = 1; if (o.vm) d.VM = 1; if (o.clean) d.CLEAN = 1; if (o.plain) d.PLAIN = 1; if (o.skin) d.SKIN = 1; if (o.torn) d.TORN = 1; if (o.body) d.BODY = 1; if (o.web) { d.WEB = 1; m.transparent = true; m.depthWrite = false; }
  if (o.bannerMotion) d.BANNER_MOTION = 1;
  if (o.contact) d.FLOOR_CONTACT = 1;
  if (o.archFinish) { d.ARCH_FINISH = 1; d[o.archFinish] = 1; }
  if (o.enemyFinish) { d.ENEMY_FINISH = 1; d[o.enemyFinish] = 1; }
  const x = EXT[tex]; if (x) d.EXT = 1;
  const own = { uA:{value:x ? x.c : TEX[tex].a}, uB:{value:x ? x.n : TEX[tex].b}, uC:{value:x?.r}, uFlip:{value:x?.flip ?? 1}, uTile:{value:x ? 1 : TILE[tex] ?? 1}, uDepth:{value:o.plain || o.pom || 0}, uRust:{value:o.metal && !o.clean && !o.plain ? 1 : 0} };
  if (o.world) own.uThemeLook = { value: o.themeLook || 0 };
  if (o.enemyFinish) own.uEnemySeed = { value: o.enemySeed ?? 0 };
  if (['wall', 'floor', 'cobble', 'carved', 'vault', 'drum'].includes(tex) && !o.vm) { d.DET = 1; own.uDA = { value: TEX.carved.a }; own.uDB = { value: TEX.carved.b }; } // grain of raw stone up close
  if (o.skin) Object.assign(own, o.skin); if (o.body) Object.assign(own, o.body);
  if (o.wall) own.uWall = { value: o.wall };
  if (o.glow) { m.emissive.set(o.glow); m.emissiveIntensity = o.glowI ?? 1; if (!o.soft) d.EMBER = 1; }
  const reg = { own, tex }; if (!x) live.add(reg); m.addEventListener('dispose', () => live.delete(reg));
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VH + (o.skin ? 'attribute vec4 aSk; varying vec4 vSk;' : '') + (o.body ? 'varying vec3 vRs;' : '')).replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef BANNER_MOTION
       // uv.y=1 at the fixed rail: motion increases toward the torn hem.
       vBannerRest=(modelMatrix*vec4(position,1.)).xyz;
       float clothT=clamp(1.-uv.y,0.,1.);float clothPhase=position.x*.67+position.z*.83;
       float clothWave=.025+.023*sin(uTime*1.45+clothPhase+clothT*5.+uv.x*3.5)+.014*sin(uTime*2.4-clothT*7.+clothPhase);
       float age=max(0.,uTime-uDraft.w);
       float gust=uDraft.z*exp(-age*2.5)*(1.-smoothstep(1.,5.,distance(position.xz,uDraft.xy)))*sin(age*8.-clothT*4.);
       vec2 outward=normal.xz/max(length(normal.xz),.01);
       transformed.xz+=outward*clothT*clothT*max(0.,clothWave+gust*.048);
       transformed.y+=clothT*clothT*.008*sin(uTime*1.8+clothPhase+uv.x*5.);
      #endif`).replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wp_=vec4(transformed,1.);
      #ifdef USE_INSTANCING
       wp_=instanceMatrix*wp_;
      #endif
      vWP=(modelMatrix*wp_).xyz; vT=uv*uTile; ${o.skin ? 'vSk=aSk;' : ''}${o.body ? 'vRs=position;' : ''}${o.enemyFinish ? 'vEnemyRest=position;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FH)
      .replace('#include <map_fragment>', SURF)
      .replace('#include <roughnessmap_fragment>', `float filmRoughness=mix(.20,.065,smoothstep(.12,.90,gWater)); float roughnessFactor=clamp(mix(gB.b,filmRoughness,gWater),.045,1.);`)
      .replace('#include <metalnessmap_fragment>', `
        #ifdef EXT
         float metalnessFactor=gMet*(1.-gOxide);
        #else
         float metalnessFactor=metalness*(uRust>.5?1.-smoothstep(.7,.88,gB.b):1.)*(1.-gOxide);
        #endif`)
      .replace('#include <normal_fragment_maps>', `vec3 tn=vec3((gB.xy*2.-1.),0.); tn.xy+=gDet; tn.xy*=1.-gWater;
        #ifdef WATER
         { vec2 q=vWP.xz*3.1; float t=uTime*.8; tn.xy=.055*vec2(ns(q+vec2(t,0.))-ns(q.yx*1.3-vec2(0.,t)),ns(q*1.2+vec2(3.,-t))-ns(q.yx+vec2(t*.7,9.))); float river=step(.5,uThemeLook)*(1.-step(1.5,uThemeLook)); tn.xy+=wakeSlope; tn.xy+=.11*wake*(vWP.xz-uToll.xy)/max(.01,distance(vWP.xz,uToll.xy)); tn.xy+=river*.009*vec2(sin(q.x*2.1+q.y*.9-t*2.),sin(q.y*2.3-q.x*.7+t*1.7)); }
        #endif
        // Clamp extreme micro-normal slopes before reconstructing the hemisphere.
        float tl=length(tn.xy);tn.xy*=min(1.,.985/max(tl,.0001));
        tn.z=sqrt(max(.025,1.-dot(tn.xy,tn.xy))); normal=normalize(gTB*tn);`)
      .replace('#include <lights_fragment_begin>', BEGIN + LIGHT)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        
        #ifdef VM
         radiance*=gAmb.rgb*1.3+vec3(.34,.25,.17);
         { vec3 rv=reflect(-geometryViewDir,normal); float g1=max(dot(rv,normalize(vec3(-.62,.30,.42))),0.),g2=max(dot(rv,normalize(vec3(-.35,.75,-.35))),0.); // what you hold also mirrors your own torch and its glow on the walls
          radiance+=vec3(1.,.60,.30)*(pow(g1,mix(26.,4.,material.roughness))*1.1+pow(g2,3.)*.20)+vec3(.12,.09,.07)*(.75+.6*rv.y); }
        #else
         radiance*=(gAmb.rgb*1.15+vec3(.05))*mix(1.,.05,gWater);
        #endif
        iblIrradiance*=0.;`)
      .replace('#include <aomap_fragment>', `float ao_=mix(gB.a,1.,gWater*.7); reflectedLight.indirectDiffuse*=ao_; reflectedLight.indirectSpecular*=ao_*ao_; reflectedLight.directDiffuse*=mix(1.,ao_,.55); reflectedLight.directSpecular*=ao_;\n        #ifdef FLOOR_CONTACT\n         reflectedLight.indirectDiffuse*=gContact; reflectedLight.indirectSpecular*=gContact; reflectedLight.directDiffuse*=mix(1.,gContact,.62); reflectedLight.directSpecular*=mix(1.,gContact,.45);\n        #endif`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor.a=1.;
        #ifdef WET
         gl_FragColor.a=1.-max(gWater,.0); // tells the reflection pass where the water is
        #endif
        #ifdef WEB
         { vec2 w=vT; float r=length(w),an=atan(w.y,max(w.x,1e-4))/1.5708*7.,sag=(r+.06*sin(fract(an)*3.1416))*10.;
          float px=max(fwidth(w.x),fwidth(w.y))+1e-5, dr=abs(fract(an+.5)-.5)*r*.2244, dg=abs(fract(sag)-.5)*.1, th=.0075; // strand distances, in web widths
          float l=max(1.-smoothstep(th*.5,th*.5+px*1.2,dr),(1.-smoothstep(th*.4,th*.4+px*1.2,dg))*step(.3,hs(floor(vec2(an+20.,sag)))+.4*(1.-r)))*step(r,.96)*min(1.,.35+th/px);
          l=max(l,.10*step(r,.9)*ns(w*9.)); if(l<.02)discard; gl_FragColor=vec4(gl_FragColor.rgb*3.2+gAmb.rgb*.25+vec3(.11,.105,.095),l*.85); }
        #endif`);
  };
  m.customProgramCacheKey = () => 'surf' + JSON.stringify(d);
  return m;
}
export const glow = (r, g, b) => { const m = new THREE.MeshBasicMaterial({ toneMapped: false }); m.color.setRGB(r, g, b, THREE.LinearSRGBColorSpace); return m; };
export function environment(renderer) { // small dark room with warm lamps: gives metal something to reflect
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10), new THREE.MeshBasicMaterial({ color: 0x2b2723, side: THREE.BackSide })));
  for (const [x, y, z, k] of [[-4, 1, 0, 14], [4, 1, 2, 10], [0, 1.4, -4.4, 18], [1, 2.7, 1, 3]]) { const m = new THREE.Mesh(new THREE.SphereGeometry(.55, 12, 8), glow(k, k * .8, k * .6)); m.position.set(x, y, z); s.add(m); }
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .02).texture; p.dispose(); return t;
}
