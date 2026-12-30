// Frame pipeline: HDR scene (MSAA) -> half-res lit fog + contact shadow -> bloom chain -> film composite
import * as THREE from 'three';
import { U, WATER_WAVES } from './materials.js';
import { atmosphereField } from './atmosphere.js';
const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), V = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const mk = (f, u, d) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: 'varying vec2 vUv;\n' + f, uniforms: u, defines: d || {}, depthTest: false, depthWrite: false });
const GN = 160; // the bounce map covers the whole floor plan, one texel to 75 cm
const halton = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = i / b | 0; } return r; };
export class Post {
  constructor(r) {
    this.r = r; this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.c = new THREE.Camera();
    const u = v => ({ value: v }), nd = new Uint8Array(32768); let sd = 9; for (let i = 0; i < nd.length; i++) { sd = Math.imul(sd ^ sd >>> 15, sd | 1); sd ^= sd + Math.imul(sd ^ sd >>> 7, sd | 61); nd[i] = Math.imul(sd ^ i * 2654435761, 1597334677) >>> 24; } // drifting mist, looked up instead of worked out
    const tN = new THREE.Data3DTexture(nd, 32, 32, 32); tN.format = THREE.RedFormat; tN.minFilter = tN.magFilter = THREE.LinearFilter; tN.wrapS = tN.wrapT = tN.wrapR = THREE.RepeatWrapping; tN.unpackAlignment = 1; tN.needsUpdate = true;
    this.fx = { tN:u(tN), uTS:u(1 / 4096), uTC:u(new THREE.Vector3(1, .5, .2)), tD:u(null), uIP:u(new THREE.Matrix4()), uCW:u(new THREE.Matrix4()), uP:u(new THREE.Matrix4()), uPL:u(new THREE.Vector3()), uPC:u(new THREE.Vector3()), uRes:u(new THREE.Vector2()), uDens:u(.03), uFar:u(60), uL0:U.uL0, uL2:U.uL2, uGD:U.uGD, uGI:U.uGI, uTime:U.uTime, uFr:u(0), uS0:u(null), uS1:u(null), uS2:u(null), uS3:u(null), uW:{ value: [0, 1, 2].map(() => new THREE.Vector4(0, -99, 0, 0)) }, uM:{ value: [0, 1].map(() => new THREE.Vector4()) }, uMT:u(9), uMC:u(new THREE.Vector3(.42, .62, 1)) };
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; this.white = white; this.fx.uAtmos = u(white); this.fx.uAtmosOn = u(0); this.fx.uAtmosTint = u(new THREE.Vector3(1,1,1)); for (const k of ['uS0', 'uS1', 'uS2', 'uS3']) this.fx[k].value = white; this.fxs = ['uS0', 'uS1', 'uS2', 'uS3'];
    // light that bounces: every moving light shines on the floor plan, then spreads from open tile to open tile and comes back off the walls
    this.lights = Array.from({ length: 5 }, () => ({ p: new THREE.Vector4(0, -99, 0, 0), c: new THREE.Vector3() })); this.gt = 0; this.gu = { tO: u(null), tP: u(null), tS: u(null), uP: { value: this.lights.map(l => l.p) }, uC: { value: this.lights.map(l => l.c) }, uSz: u(120) };
    const O = `uniform sampler2D tO,tP,tS;uniform float uSz;float wl(vec2 p){return step(.5,textureLod(tO,p,0.).r);}`;
    this.shine = mk(O + `uniform vec4 uP[5];uniform vec3 uC[5];void main(){vec3 s=vec3(0);if(wl(vUv)<.5)for(int i=0;i<5;i++){vec3 c=uC[i];if(c.r+c.g+c.b<.01)continue;vec2 l=uP[i].xz/uSz,d=l-vUv;float m=length(d)*uSz;if(m>14.)continue;float v=1.;for(int k=1;k<20;k++)v*=1.-wl(vUv+d*float(k)/20.);float f=1.-pow(m/14.,2.);s+=c*v*f*f/(m*m+1.6);}gl_FragColor=vec4(s,1.);}`, this.gu);
    this.spread = mk(O + `void main(){const float t=1./${GN}.;vec3 me=textureLod(tP,vUv,0.).rgb,a=vec3(0);float n=0.;bool in_=wl(vUv)<.5;for(int i=0;i<4;i++){vec2 q=vUv+(i==0?vec2(t,0):i==1?vec2(-t,0):i==2?vec2(0,t):vec2(0,-t));if(wl(q)<.5){a+=textureLod(tP,q,0.).rgb;n+=1.;}else if(in_){a+=me*vec3(.84,.80,.75);n+=1.;}}
      gl_FragColor=vec4(in_?a/n*.985+textureLod(tS,vUv,0.).rgb*.05:n>0.?a/n:vec3(0),1.);}`, this.gu);
    const gr = () => new THREE.WebGLRenderTarget(GN, GN, { type: THREE.HalfFloatType, depthBuffer: false }); this.g = [gr(), gr(), gr()]; U.uGD.value = this.g[0].texture;
    this.vol = mk(/* glsl */`
      uniform sampler2D tD,uL0,uL2; uniform mat4 uIP,uCW,uP; uniform vec3 uPL,uPC; uniform vec2 uRes; uniform float uDens,uGI,uTime,uFar,uTS; uniform vec3 uTC;
      vec3 vp(vec2 u){vec4 p=uIP*vec4(vec3(u,textureLod(tD,u,0.).x)*2.-1.,1.);return p.xyz/p.w;}
      uniform highp sampler3D tN; uniform sampler2D uGD; uniform float uFr;
      #ifdef SHAFT
        #if SHAFT > 1
       uniform sampler2D uAtmos; uniform float uAtmosOn; uniform vec3 uAtmosTint;
      #endif
        #endif
      #ifdef SHAFT
       #include <packing>
       uniform sampler2D uS0; uniform vec4 uM[2]; uniform float uMT; uniform vec3 uMC;
       vec2 cuv(vec3 v,float ts){vec3 a=abs(v);float s=1./max(a.x,max(a.y,a.z));a*=s;v*=s*(1.-2.*ts);vec2 p=v.xy;float al=1.5*ts,ao=1.-al;if(a.z>=ao){if(v.z>0.)p.x=4.-v.x;}else if(a.x>=ao){float sx=sign(v.x);p.x=v.z*sx+2.*sx;}else if(a.y>=ao){float sy=sign(v.y);p.x=v.x+2.*sy+2.;p.y=v.z*sy-2.;}return vec2(.125,.25)*p+vec2(.375,.75);}
       float sh(sampler2D m,vec3 v,float ts,float n,float f){float l=length(v);if(l>f||l<n)return 1.;return step((l-n)/(f-n)-.008,unpackRGBAToDepth(textureLod(m,cuv(v/l,ts),0.)));}
       #if SHAFT > 1
        uniform sampler2D uS1,uS2,uS3; uniform vec4 uW[3];
       #endif
      #endif
      float n3(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);return textureLod(tN,(i+f+.5)/32.,0.).r;}
      void main(){vec3 P=vp(vUv);float L=min(length(P),uFar);vec2 q=mod(floor(gl_FragCoord.xy),4.);float j=fract((q.x+q.y*4.)*.4375+.03);
       j=fract(j+uFr*.618034);vec3 o=uCW[3].xyz,d=normalize((uCW*vec4(P,0.)).xyz);vec3 acc=vec3(0);float T=1.,st=L/float(STEPS);
       for(int i=0;i<STEPS;i++){
        float stepLen=st, sampleDist=(float(i)+j)*st;
        #ifdef SHAFT
        #if SHAFT > 1
         // A denser near-camera distribution keeps waist-high mist and close torch shafts resolved.
         float f0=float(i)/float(STEPS),f1=float(i+1)/float(STEPS);
         float d0=L*(.30*f0+.70*f0*f0),d1=L*(.30*f1+.70*f1*f1);
         stepLen=d1-d0;sampleDist=mix(d0,d1,j);
        #endif
        #endif
        vec3 p=o+d*sampleDist;vec2 g=p.xz*uGI;float dn=uDens*max(.35,1.35-.22*p.y)*(.45+1.1*n3(p*.55+vec3(uTime*.12,-uTime*.05,uTime*.07)));
        float smoke=0.;
        #ifdef SHAFT
         // Slow, broken banks of damp mist, strongest near the floor. Keep the same ray budget.
         float groundMist=(1.-smoothstep(.1,1.4,p.y))*(.35+.65*n3(p*vec3(.38,1.1,.38)+vec3(-uTime*.045,0.,uTime*.025)));
         dn+=uDens*.36*groundMist;
        #endif
        dn=max(dn,0.)*exp(min(p.y+.5,0.)*1.6);
        #ifdef SHAFT
        #if SHAFT > 1
         if(uAtmosOn>.5){
          vec4 field=textureLod(uAtmos,g,0.);float floorY=field.g*14.-10.,h=p.y-floorY;
          float broad=n3(p*vec3(.24,.62,.24)+vec3(uTime*.05,0.,-uTime*.032));
          float fine=n3(p*vec3(.81,1.8,.81)+vec3(-uTime*.04,uTime*.03,uTime*.026));
          float bank=(1.-smoothstep(.05,1.2+1.1*broad,h))*smoothstep(-.20,.10,h);
          smoke=field.b*smoothstep(.85,2.0,h)*(1.-smoothstep(3.8,6.0,h))*(.30+1.25*n3(p*vec3(.67,.32,.67)+vec3(uTime*.046,-uTime*.30,0.)));
          float veil=uDens*(.35+.65*broad)*(.72+.28*fine);
          dn=(veil*(.70+field.r*.8)+bank*uDens*field.r*2.2*(.38+.8*broad)+smoke*.045)*field.a;
         }
        #endif
        #endif
        vec3 c0=textureLod(uL0,g,0.).rgb,w=p-uPL;float mine=1.;
        #ifdef SHAFT
         mine=sh(uS0,w,uTS,.12,15.);
         #if SHAFT > 1
          #define WT(I,S) if(uW[I].w>.01){vec3 q=p-uW[I].xyz;float d2=dot(q,q);if(d2<64.){float s=sh(S,q,1./2048.,.25,15.),k=uW[I].w*(1.-smoothstep(9.,64.,d2));c0*=mix(1.,s,k*.85);c0+=uTC*s*k*4.5/(d2+.5);}}
          WT(0,uS1) WT(1,uS2) WT(2,uS3)
         #endif
        #endif
        vec3 c=c0*.13+textureLod(uL2,g,0.).rgb*.38+textureLod(uGD,g,0.).rgb*.13;float scatter=1.;
        #ifdef SHAFT
         // Forward scattering brightens visible shafts when the torch is ahead of the viewer.
         float mu=dot(-d,w*inversesqrt(max(dot(w,w),.01)));
         scatter=.8+.85*pow(clamp(mu*.5+.5,0.,1.),3.);
        #endif
        #ifdef SHAFT
        #if SHAFT > 1
         if(uAtmosOn>.5){
          c*=mix(vec3(1.),uAtmosTint,.26);
          // Smoke is lit by the existing baked sources, rather than glowing on its own.
          c*=1.+smoke*.15;
          scatter*=1.+.40*pow(clamp(mu,0.,1.),5.);
         }
        #endif
        #endif
        c+=uPC*mine*scatter/(dot(w,w)+1.2)*.135;
        #ifdef SHAFT
         for(int m=0;m<2;m++)if(uM[m].w>.01){vec2 q=p.xz-uM[m].xy;q-=vec2(.16,.10)*(uM[m].z-p.y);float r=max(abs(q.x),abs(q.y));float e=(1.-smoothstep(1.1,1.5,r+.3*(n3(vec3(q*3.1,uTime*.04))-.5)))*(.55+.9*n3(vec3(p.x*2.6,p.y*.35-uTime*.05,p.z*2.6)));c+=uMC*uM[m].w*e*smoothstep(-.4,.8,p.y);dn+=e*.05*uM[m].w;}
        #endif
        float a=exp(-dn*stepLen);acc+=T*(1.-a)*c;T*=a;}
       float ao=1.;
       #ifdef AO
        if(L<30.){vec3 N=normalize(cross(dFdx(P),dFdy(P)));float R=.55,s=0.;float sc=R*uP[1][1]*.5/-P.z;float ph=j*6.283;
         for(int i=0;i<10;i++){float a=ph+float(i)*2.39996,r=sqrt((float(i)+.5)/10.);vec2 u=vUv+vec2(cos(a)*uRes.y/uRes.x,sin(a))*r*min(sc,.25);vec3 v=vp(u)-P;float l=length(v)+1e-4;s+=max(0.,dot(v/l,N)-.12)*(1.-smoothstep(R*.3,R*1.6,l));}
         ao=clamp(1.-s/10.*2.1,0.,1.);
         #ifdef SHAFT
          #if SHAFT > 1
           // A second, tight hemisphere catches narrow armour gaps, ribs and joint contacts.
           float nearAO=0.,nr=.16,nscr=nr*uP[1][1]*.5/max(-P.z,.06);
           for(int k=0;k<8;k++){float a=ph+float(k)*2.39996+1.2,r=sqrt((float(k)+.5)/8.);
            vec2 u=clamp(vUv+vec2(cos(a)*uRes.y/uRes.x,sin(a))*r*min(nscr,.12),vec2(0.),vec2(1.));
            vec3 v=vp(u)-P;float len=length(v)+1e-4;
            nearAO+=max(0.,dot(v/len,N)-.10)*(1.-smoothstep(.035,.24,len))*smoothstep(.006,.022,len);}
           ao*=clamp(1.-nearAO/8.*1.55,.48,1.);
          #endif
         #endif
        }
       #endif
       gl_FragColor=vec4(acc,T);aoOut}`.replace('aoOut', 'gl_FragColor.a=floor(T*63.+.5)+ao*.98;'), this.fx, { STEPS: 20, AO: 1 });
    this.blur = mk(/* glsl */`uniform sampler2D t,tD;uniform vec2 px;uniform float uN,uF;float ld(vec2 u){float z=textureLod(tD,u,0.).x;return uN*uF/(uF-z*(uF-uN));}
      void main(){float d0=ld(vUv),W=0.,T=0.,A=0.;vec3 c=vec3(0);for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 u=vUv+(vec2(x,y)+.5)*px;vec4 s=textureLod(t,u,0.);float w=1./(.02+abs(ld(u)-d0)/d0*4.);W+=w;c+=s.rgb*w;T+=floor(s.a)/63.*w;A+=fract(s.a)/.98*w;}
      gl_FragColor=vec4(c/W,floor(T/W*63.+.5)+clamp(A/W,0.,1.)*.98);}`, { t:u(null), tD:u(null), px:u(new THREE.Vector2()), uN:u(.05), uF:u(60) });
    this.mix = mk(/* glsl */`uniform mat4 uIP,uP,uCW;uniform vec3 uUp;uniform float uTime,uFr;uniform sampler2D t,tF,tD;uniform vec2 px;uniform float uN,uF;float ld(float z){return uN*uF/(uF-z*(uF-uN));}
      #ifdef SSR
      uniform vec3 uToll;
      ${WATER_WAVES}
      vec3 vp(vec2 u){vec4 p=uIP*vec4(vec3(u,textureLod(tD,u,0.).x)*2.-1.,1.);return p.xyz/p.w;}
      vec3 mirror(vec3 c,float k){
       vec3 P=vp(vUv),V=normalize(P);vec3 wp=(uCW*vec4(P,1.)).xyz;
       // The ripple is fixed to the pool in world coordinates; it no longer follows the camera.
       vec2 q=wp.xz;
       float h1=sin(dot(q,vec2(8.1,5.4))-uTime*1.8),h2=cos(dot(q,vec2(-4.2,10.1))+uTime*1.25);
       vec2 slope=vec2(h1*.013+h2*.007,h1*.008-h2*.011);
       // Only the water plane responds to the player's steps and the bell.
       if(abs(wp.y+.26)<.035 && k>.8){
         vec2 delta=q-uToll.xy;
         float front=length(delta)-(uTime-uToll.z)*4.5;
         slope+=surfaceWaves(q)*.42+.06*sin(front*10.)*(1.-smoothstep(0.,2.4,abs(front)))*delta/max(.01,length(delta));
       }
       vec3 nw=normalize(vec3(slope.x,1.,slope.y));
       vec3 N=normalize(transpose(mat3(uCW))*nw);vec3 R=reflect(V,N);
       float fresnel=.024+.976*pow(1.-clamp(dot(-V,N),0.,1.),5.);
       float F=clamp(fresnel*1.25,0.,.92);
       P+=N*.035;
       float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFr*.618034),s=.12*(.8+.4*j),pr=0.;vec3 hit=vec3(0);float ok=0.;
       for(int i=0;i<34;i++){vec3 q=P+R*s;if(q.z>-.06)break;vec4 h=uP*vec4(q,1.);vec2 u=h.xy/h.w*.5+.5;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)break;float sz=vp(u).z,dz=sz-q.z;if(sz>-1.05)dz=-1.;
        if(dz>0.&&dz<.35+s*.18){float a=pr,b=s;for(int m=0;m<5;m++){float w=(a+b)*.5;vec3 g=P+R*w;vec4 e=uP*vec4(g,1.);vec2 v=e.xy/e.w*.5+.5;if(vp(v).z>g.z)b=w;else a=w;u=v;}
         vec2 e=smoothstep(vec2(0.),vec2(.12),u)*(1.-smoothstep(vec2(.88),vec2(1.),u));ok=e.x*e.y;
         // Wider reflections near damp pool edges; taps are depth-aware so they don't pull foreground objects into the reflection.
         vec2 ts=1./vec2(textureSize(t,0));float rad=mix(3.2,.65,smoothstep(.15,.86,k))*(1.+min(s*.035,.55));
         vec3 avg=textureLod(t,u,0.).rgb*4.;float sum=4.,z0=vp(u).z;
         for(int tap=0;tap<4;tap++){vec2 axis=tap==0?vec2(1.,0.):tap==1?vec2(-1.,0.):tap==2?vec2(0.,1.):vec2(0.,-1.);
          vec2 v=clamp(u+axis*ts*rad,vec2(0.),vec2(1.));float wt=1./(1.+abs(vp(v).z-z0)*10.);
          avg+=textureLod(t,v,0.).rgb*wt;sum+=wt;}
         hit=min(avg/sum,vec3(6.));ok*=1.-smoothstep(22.,42.,s);break;}pr=s;s*=1.17;s+=.05;}
       float weight=F*ok*k;return c*(1.-weight*.40)+hit*weight;}
      #endif
      void main(){vec4 c=textureLod(t,vUv,0.);
       #ifdef SSR
        if(c.a<.97&&c.a>=0.)c.rgb=mirror(c.rgb,1.-c.a);
       #endif
       float d0=ld(textureLod(tD,vUv,0.).x),W=0.,T=0.,A=0.;vec3 f=vec3(0);vec2 b=floor(vUv/px-.5);vec2 fr=vUv/px-.5-b;
       for(int y=0;y<2;y++)for(int x=0;x<2;x++){vec2 o=vec2(x,y),u=(b+o+.5)*px;vec4 s=textureLod(tF,u,0.);float w=(x==0?1.-fr.x:fr.x)*(y==0?1.-fr.y:fr.y)+.001;w/=.02+abs(ld(textureLod(tD,u,0.).x)-d0)/d0;W+=w;f+=s.rgb*w;T+=floor(s.a)/63.*w;A+=fract(s.a)/.98*w;}
       A=mix(A/W,1.,smoothstep(1.5,6.,dot(c.rgb,vec3(.33))));gl_FragColor=vec4(min(c.rgb*A*(T/W)+f/W,vec3(60.)),1.);}`, { t:u(null), tF:u(null), tD:u(null), px:u(new THREE.Vector2()), uN:u(.05), uF:u(60), uIP:this.fx.uIP, uP:this.fx.uP, uCW:this.fx.uCW, uUp:u(new THREE.Vector3()), uFootWaves:U.uFootWaves, uToll:U.uToll, uTime:U.uTime, uFr:this.fx.uFr });
    // smoother edges: each frame looks from a slightly different spot, and is blended with what the last frames saw there
    this.taa = mk(/* glsl */`uniform sampler2D t,tH,tD;uniform mat4 uIP,uRe;uniform vec2 px,uJ;uniform float uN,uF,uK;
      vec3 tY(vec3 c){c=c/(1.+max(c.r,max(c.g,c.b)));return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25)));}
      vec3 fY(vec3 y){vec3 c=vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z);return max(c,vec3(0.))/max(1.-max(c.r,max(c.g,c.b)),.012);}
      vec3 cat(vec2 u){vec2 p=u/px,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,a=(c-1.)*px,b=(c+w2/w)*px,d=(c+2.)*px;
       vec4 r=vec4(textureLod(tH,vec2(b.x,a.y),0.).rgb,1.)*w.x*w0.y+vec4(textureLod(tH,vec2(a.x,b.y),0.).rgb,1.)*w0.x*w.y+vec4(textureLod(tH,b,0.).rgb,1.)*w.x*w.y+vec4(textureLod(tH,vec2(d.x,b.y),0.).rgb,1.)*w3.x*w.y+vec4(textureLod(tH,vec2(b.x,d.y),0.).rgb,1.)*w.x*w3.y;return max(r.rgb/r.a,vec3(0.));}
      void main(){vec3 m=vec3(0),v=vec3(0),me=vec3(0),lo=vec3(9),hi=vec3(-9);float near=1.;vec2 nu=vUv;
       for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 u=vUv+vec2(x,y)*px;vec3 c=tY(textureLod(t,u,0.).rgb);m+=c;v+=c*c;lo=min(lo,c);hi=max(hi,c);if(x==0&&y==0)me=c;float z=textureLod(tD,u,0.).x;if(z<near){near=z;nu=u;}}
       if(uK>=1.){gl_FragColor=vec4(fY(me),1.);return;} m/=9.;v=sqrt(max(v/9.-m*m,vec3(0.)))*1.15;
       float d=uN*uF/(uF-near*(uF-uN));vec2 vel=vec2(0.);if(d>1.15){vec4 w=uIP*vec4(vec3(nu,near)*2.-1.,1.);vec4 q=uRe*vec4(w.xyz/w.w,1.);vel=(nu-uJ)-(q.xy/q.w*.5+.5);} // your own hands and sword move with you
       vec2 hu=vUv-vel;if(hu.x<0.||hu.y<0.||hu.x>1.||hu.y>1.){gl_FragColor=vec4(fY(me),1.);return;}
       vec3 h=tY(cat(hu)),a=max(m-v,lo),b=min(m+v,hi);vec3 e=h-m,k=abs(e/max(v,vec3(1e-4)));float s=max(k.x,max(k.y,k.z));if(s>1.)h=m+e/s;
       float mv=length(vel/px),al=mix(.075,.2,clamp(mv*.04,0.,1.));al=mix(al,.32,clamp(s-1.5,0.,1.)*.55);gl_FragColor=vec4(fY(mix(h,me,max(al,uK))),1.);}`, { t:u(null), tH:u(null), tD:u(null), uIP:this.fx.uIP, uRe:u(new THREE.Matrix4()), px:u(new THREE.Vector2()), uJ:u(new THREE.Vector2()), uN:u(.05), uF:u(60), uK:u(1) });
    this.smooth = false; this.cut = true; this.frame = 0; this.old = new THREE.Matrix4(); this.hi = 0;
    this.down = mk(/* glsl */`uniform sampler2D t;uniform vec2 px;uniform float k;void main(){vec3 c=vec3(0);float W=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 s=texture2D(t,vUv+vec2(x,y)*px).rgb;float w=(2.-abs(float(x)))*(2.-abs(float(y)));if(k>.5){w/=1.+dot(s,vec3(.33));s*=smoothstep(.7,2.4,dot(s,vec3(.33)));}c+=s*w;W+=w;}gl_FragColor=vec4(c/W,1.);}`, { t:u(null), px:u(new THREE.Vector2()), k:u(0) });
    this.up = mk(/* glsl */`uniform sampler2D t;uniform vec2 px;void main(){vec3 c=vec3(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)c+=texture2D(t,vUv+vec2(x,y)*px).rgb*(2.-abs(float(x)))*(2.-abs(float(y)));gl_FragColor=vec4(c/16.*.82,1.);}`, { t:u(null), px:u(new THREE.Vector2()) });
    this.up.blending = THREE.AdditiveBlending;
    this.fin = mk(/* glsl */`uniform sampler2D t,tB;uniform vec2 px;uniform float uTime,uHurt,uLow,uExp,uSharp,uFade;
      vec3 aces(vec3 x){x*=.72;mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081);return clamp(b*x,0.,1.);}
      vec3 tm(vec2 u){return aces((texture2D(t,u).rgb+texture2D(tB,u).rgb*.12)*uExp);}
      void main(){vec2 c=vUv-.5;float r=dot(c,c);vec3 o=tm(vUv);
       vec2 ca=c*r*.002*(1.+uHurt*9.);o.r=tm(vUv+ca).r;o.b=tm(vUv-ca).b;
       vec3 nb=(tm(vUv+vec2(px.x,0))+tm(vUv-vec2(px.x,0))+tm(vUv+vec2(0,px.y))+tm(vUv-vec2(0,px.y)))*.25;o=clamp(o+(o-nb)*uSharp,0.,1.);
       // Cool stone and warm firelight: a restrained grade with no crushed black offset.
       o*=1.-r*.43;float g=dot(o,vec3(.3,.6,.1));o=mix(vec3(g),o,.89);
       float shade=1.-smoothstep(.025,.32,g),warm=smoothstep(.0,.25,max(o.r-o.b,0.));
       o*=mix(vec3(1.),vec3(.87,1.01,1.14),shade*(1.-warm));
       o=mix(o,o*vec3(1.035,1.0,.95),warm*smoothstep(.08,.55,g));o=mix(o,g*vec3(1.05,.55,.5),uLow*.55);o+=vec3(.5,.02,.0)*(uHurt*.9+uLow*.18)*smoothstep(.08,.55,r);
       o=mix(12.92*o,1.055*pow(max(o,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,o));
       float n=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453);o=clamp(o+(n-.5)*.009,0.,1.);gl_FragColor=vec4(o*uFade,1.);}`,
      { t:u(null), tB:u(null), px:u(new THREE.Vector2()), uTime:U.uTime, uHurt:u(0), uLow:u(0), uExp:u(1), uSharp:u(.35), uFade:u(1) });
    this.rts = [];
  }
  size(w, h, msaa) {
    this.rts.forEach(t => { t.depthTexture?.dispose(); t.dispose(); }); this.rts = [];
    const rt = (a, b, o) => { const t = new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o }); this.rts.push(t); return t; };
    this.main = rt(w, h, { depthBuffer: true, samples: msaa }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.main.depthTexture.minFilter = this.main.depthTexture.magFilter = THREE.NearestFilter;
    const n = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; this.f0 = rt(w / 2, h / 2, n); this.f1 = rt(w / 2, h / 2, n); this.hdr = rt(w, h); this.hist = this.smooth ? [rt(w, h), rt(w, h)] : null; this.cut = true;
    this.b = []; for (let i = 1; i <= 6; i++) this.b.push(rt(w >> i, h >> i));
    this.w = w; this.h = h;
  }
  pass(m, t, clear = true) { this.q.material = m; this.r.setRenderTarget(t); const a = this.r.autoClear; this.r.autoClear = clear; this.r.render(this.s, this.c); this.r.autoClear = a; }
  floor(W, G) { const d = new Uint8Array(G * G); for (let i = 0; i < d.length; i++) d[i] = W.wallOcc[i] ? 255 : 0; this.gu.tO.value?.dispose(); const t = this.gu.tO.value = new THREE.DataTexture(d, G, G, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; this.gu.uSz.value = 1 / U.uGI.value;
    // Town cutscenes keep their existing atmosphere. Dispose the previous floor texture.
    if(this.fx.uAtmos.value!==this.white)this.fx.uAtmos.value.dispose();
    this.fx.uAtmos.value=this.white;this.fx.uAtmosOn.value=0;U.uGround.value=null;U.uGroundOn.value=0;
    if(W.F&&W.rooms&&W.isOpen){
      const {size,data}=atmosphereField(W,W.F.N,3), a=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
      a.minFilter=a.magFilter=THREE.LinearFilter;a.unpackAlignment=1;a.needsUpdate=true;
      this.fx.uAtmos.value=a;this.fx.uAtmosOn.value=1;U.uGround.value=a;U.uGroundOn.value=1;
      const tint=W.th.look===1?[.77,1.04,1.02]:W.th.look===2?[.84,.91,1.10]:[1.11,.91,.78];
      this.fx.uAtmosTint.value.set(...tint);
    }
    this.wipe = true; this.cut = true; }
  open(cx, cz, L, G) { const t = this.gu.tO.value; for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) t.image.data[(cz * L + j) * G + cx * L + i] = 0; t.needsUpdate = true; }
  bounce(dt) { const g = this.g, u = this.gu; if (!u.tO.value) return; if (this.wipe) { this.wipe = false; for (const t of g) { this.r.setRenderTarget(t); this.r.clear(); } this.gt = .5; } this.gt = Math.min(this.gt + dt, .5); if (this.gt < .016) return; this.pass(this.shine, g[2]); u.tS.value = g[2].texture; const n = Math.min(30, (this.gt / .016 | 0)) * 6; this.gt %= .016; for (let i = 0; i < n; i++) { u.tP.value = g[0].texture; this.pass(this.spread, g[1]); [g[0], g[1]] = [g[1], g[0]]; } U.uGD.value = g[0].texture; }
  render(scene, cam) {
    const r = this.r, D = this.main.depthTexture, e = cam.projectionMatrix.elements, fr = this.frame++, jx = this.smooth ? halton(fr % 8 + 1, 2) - .5 : 0, jy = this.smooth ? halton(fr % 8 + 1, 3) - .5 : 0; this.fx.uFr.value = this.smooth ? fr % 64 : 0;
    const now = M1.multiplyMatrices(cam.projectionMatrix, M2.copy(cam.matrixWorld).invert()); if (this.smooth) { e[8] -= jx * 2 / this.w; e[9] -= jy * 2 / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
    const sm = this.fx, tx = l => l?.shadow.map?.texture || this.white; if (this.lamps) { sm.uS0.value = tx(this.lamps[0]); sm.uTS.value = .5 / this.lamps[0].shadow.mapSize.x; for (let i = 0; i < 3; i++) sm[this.fxs[i + 1]].value = tx(this.lamps[i + 1]); }
    r.setRenderTarget(this.main); r.render(scene, cam); if (this.lamps && sm.uS0.value === this.white) sm.uS0.value = tx(this.lamps[0]);
    const f = this.fx; f.tD.value = D; f.uIP.value.copy(cam.projectionMatrixInverse); f.uCW.value.copy(cam.matrixWorld); f.uP.value.copy(cam.projectionMatrix); f.uRes.value.set(this.w, this.h);
    this.pass(this.vol, this.f0);
    let u = this.blur.uniforms; u.t.value = this.f0.texture; u.tD.value = D; u.px.value.set(1 / this.f0.width, 1 / this.f0.height); this.pass(this.blur, this.f1);
    u = this.mix.uniforms; u.uUp.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); u.t.value = this.main.texture; u.tF.value = this.f1.texture; u.tD.value = D; u.px.value.set(1 / this.f0.width, 1 / this.f0.height); this.pass(this.mix, this.hdr);
    let lit = this.hdr; if (this.smooth) { const T = this.taa.uniforms, h = this.hist, c = this.hi ^= 1; T.t.value = this.hdr.texture; T.tH.value = h[c ^ 1].texture; T.tD.value = D; T.px.value.set(1 / this.w, 1 / this.h); T.uJ.value.set(jx / this.w, jy / this.h); T.uRe.value.multiplyMatrices(this.old, cam.matrixWorld); T.uK.value = this.cut ? 1 : 0; this.pass(this.taa, h[c]); lit = h[c]; this.cut = false; e[8] += jx * 2 / this.w; e[9] += jy * 2 / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); } this.old.copy(now);
    let src = lit; for (let i = 0; i < 6; i++) { u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.k.value = i ? 0 : 1; this.pass(this.down, this.b[i]); src = this.b[i]; }
    for (let i = 5; i > 0; i--) { u = this.up.uniforms; u.t.value = this.b[i].texture; u.px.value.set(1 / this.b[i].width, 1 / this.b[i].height); this.pass(this.up, this.b[i - 1], false); }
    u = this.fin.uniforms; u.t.value = lit.texture; u.tB.value = this.b[0].texture; u.px.value.set(1 / this.w, 1 / this.h); this.pass(this.fin, null);
  }
}
