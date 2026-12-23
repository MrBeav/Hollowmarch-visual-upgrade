// Flames, embers, dust and hit particles. All motion is done on the graphics card or in one pooled draw.
import * as THREE from 'three';
import { U } from './materials.js';
const NS = `float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}float fb(vec2 p){return n(p)*.5+n(p*2.1+3.)*.3+n(p*4.3+7.)*.2;}`;
export class Flames {
  constructor(max = 140) { const q = new THREE.PlaneGeometry(1, 1), g = this.g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('f', this.a); this.uc = { value: new THREE.Color(1, .5, .2) }; this.handPos={value:new THREE.Vector3(0,-100,0)};this.handWind={value:new THREE.Vector3()};
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, c: this.uc, uHandPos:this.handPos,uHandWind:this.handWind }, vertexShader: `attribute vec4 f;uniform vec3 uHandPos,uHandWind;varying vec2 v;varying float s;void main(){v=uv;s=f.x*3.1+f.z*7.7;vec4 m=viewMatrix*vec4(f.xyz,1.);vec3 up=normalize((viewMatrix*vec4(0,1,0,0)).xyz);vec3 side=cross(up,-m.xyz);vec3 r=dot(side,side)>.00001?normalize(side):vec3(1.,0.,0.);m.xyz+=(r*position.x*.48+up*(position.y+.36)*.78)*f.w;float held=1.-step(.025,distance(f.xyz,uHandPos));m.xyz+=(viewMatrix*vec4(uHandWind,0.)).xyz*held*uv.y*uv.y;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `uniform float uTime;uniform vec3 c;varying vec2 v;varying float s;${NS}void main(){vec2 p=v-vec2(.5,0.);float t=uTime*1.7+s;
      // Rising turbulent ribbons split and rejoin as the flame stretches upward.
      float y=p.y,breath=.94+.10*sin(t*2.3)+.06*sin(t*4.9);
      float bend=(fb(vec2(s+y*2.8,y*2.2-t*1.45))-.5)*.57*y;
      float width=.255*pow(max(0.,1.-y),.75)*smoothstep(-.04,.17,y)*breath;
      float e=fb(vec2((p.x+bend)*7.+s,y*4.7-t*2.8));
      float d=1.-abs(p.x+bend)/max(width,.001);
      float split=sin(y*12.-t*3.4+s)*.105*y;
      float tongue1=1.-abs(p.x+bend+split)/max(width*.48,.001);
      float tongue2=1.-abs(p.x+bend-split*.75+.05*y)/max(width*.40,.001);
      float body=smoothstep(0.,.73,d)*smoothstep(y*.75-.20,y*.75+.28,e+.13);
      float tips=max(smoothstep(0.,.85,tongue1),smoothstep(0.,.85,tongue2))*smoothstep(.30,.60,y);
      float outer=clamp(max(body,tips*.69)*(1.-smoothstep(.83,1.,y)),0.,1.);
      float core=pow(clamp(body,0.,1.),1.8)*(1.-smoothstep(.36,.88,y));
      vec3 mantle=c*c*outer*(3.8+2.0*e);
      vec3 hot=mix(c,vec3(1.,.87,.62),.58)*core*15.5;
      vec3 blue=vec3(.10,.22,.75)*body*(1.-smoothstep(.035,.15,y))*.65;
      gl_FragColor=vec4(mantle+hot+blue,1.);}` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; }
  set(list, color) { this.handPos.value.set(0,-100,0);this.handWind.value.set(0,0,0);list.forEach((f, i) => this.a.setXYZW(i, ...f)); this.g.instanceCount = list.length; this.a.needsUpdate = true; this.uc.value.setRGB(...color); }
}
export class Dust {
  constructor(n=900) {
    const p=new Float32Array(n*3);for(let i=0;i<p.length;i++)p[i]=Math.random();
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));
    this.mesh=new THREE.Points(g,new THREE.ShaderMaterial({transparent:true,depthWrite:false,
      blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
      uniforms:{uTime:U.uTime,uL0:U.uL0,uL2:U.uL2,uGI:U.uGI,uPL:{value:new THREE.Vector3()},uH:{value:900},uE:{value:0},uMood:{value:0}},
      vertexShader:`uniform float uTime,uGI,uH,uE,uMood;uniform sampler2D uL0,uL2;uniform vec3 uPL;varying vec3 c;varying float shapeKind,twinkle;
      void main(){
       vec3 b=vec3(14.,4.5,14.);float damp=step(.5,uMood)*(1.-step(1.5,uMood));
       float ember=uE*step(.86,position.x),phase=position.z*67.+position.y*31.;
       float rise=ember*.56+damp*.035-.055;
       vec3 q=position*b+vec3(sin(uTime*.21+position.y*40.)*.56+uTime*.045,uTime*rise+sin(uTime*.38+phase)*.15,cos(uTime*.17+position.x*50.)*.56);
       q=mod(q-cameraPosition+b*.5,b)-b*.5+cameraPosition;
       vec3 w=q-uPL;c=texture2D(uL0,q.xz*uGI).rgb*.055+texture2D(uL2,q.xz*uGI).rgb*.1+vec3(1.,.55,.30)*.42/(dot(w,w)+.6);
       c*=mix(vec3(1.),vec3(.72,1.08,.91),damp*.4);
       vec4 m=viewMatrix*vec4(q,1.);float d=-m.z;
       float fade=smoothstep(.3,1.2,d)*(1.-smoothstep(4.,7.5,d));twinkle=.78+.22*sin(uTime*(1.3+position.y)+phase);
       c*=fade*(.35+position.z)*twinkle;
       c+=ember*vec3(3.8,.9,.13)*fade*(.5+.5*twinkle);
       shapeKind=ember+step(.5,position.y)*.3;gl_Position=projectionMatrix*m;
       gl_PointSize=clamp(uH*(.006+.005*position.x+.004*ember)/max(.2,d),1.,9.);
      }`,fragmentShader:`varying vec3 c;varying float shapeKind,twinkle;void main(){vec2 p=gl_PointCoord-.5;float r=length(p*vec2(1.,mix(1.,1.35,step(.2,shapeKind))));float soft=1.-smoothstep(.08,.5,r);float core=1.-smoothstep(.03,.23,r);gl_FragColor=vec4(c*(soft*.68+core*.32*twinkle),0.);}`}));
    this.mesh.frustumCulled=false;
  }
}
export class Sparks { constructor(n = 1100) { this.n = n; this.i = 0; this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.v = new Float32Array(n * 3); this.l = new Float32Array(n * 2); this.gr = new Float32Array(n); const g = new THREE.BufferGeometry(); g.setAttribute('position', this.pa = new THREE.BufferAttribute(this.p, 3)); g.setAttribute('c', this.ca = new THREE.BufferAttribute(this.c, 4)); this.u = { uH: { value: 900 } };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.u, vertexShader: `attribute vec4 c;uniform float uH;varying vec4 k;void main(){k=c;vec4 m=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(uH*abs(c.w)/max(.2,-m.z),0.,220.);if(c.w==0.)gl_Position=vec4(2.,2.,2.,1.);}`, fragmentShader: `varying vec4 k;void main(){float r=length(gl_PointCoord-.5),a=smoothstep(.5,.0,r);if(k.w<0.)gl_FragColor=vec4(k.rgb*a*.5,a*.34);else gl_FragColor=vec4(k.rgb*a,0.);}` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; }
  add(x, y, z, vx, vy, vz, r, g, b, size, life, grav = 9) { const i = this.i = (this.i + 1) % this.n; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([r, g, b, size], i * 4); this.l[i * 2] = this.l[i * 2 + 1] = life; this.gr[i] = grav; }
  burst(p, n, sp, col, size, life, grav, dir) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, u = Math.random() * 2 - 1, s = sp * (.3 + Math.random()), q = Math.sqrt(1 - u * u); this.add(p.x, p.y, p.z, Math.cos(a) * q * s + (dir?.x || 0) * sp, u * s + sp * .4, Math.sin(a) * q * s + (dir?.z || 0) * sp, ...col, size * (.5 + Math.random()), life * (.5 + Math.random()), grav); } }
  step(dt) { for (let i = 0; i < this.n; i++) { if (this.l[i * 2] <= 0) continue; const o = i * 3, k = this.l[i * 2] -= dt; if (k <= 0) { this.c[i * 4 + 3] = 0; continue; } this.v[o + 1] -= this.gr[i] * dt; for (let j = 0; j < 3; j++) this.p[o + j] += this.v[o + j] * dt; if (this.p[o + 1] < .03) { this.p[o + 1] = .03; this.v[o + 1] *= -.4; this.v[o] *= .7; this.v[o + 2] *= .7; } const f = Math.min(1, dt * 2.2); if (k < this.l[i * 2 + 1] * .6) for (let j = 0; j < 3; j++) this.c[i * 4 + j] *= 1 - f * 1.4; } this.pa.needsUpdate = this.ca.needsUpdate = true; }
}
// Short-lived, world-space visual effects. None participate in hit detection.
// Custom additive blend preserves the scene alpha used by the reflection pass.
const FX_BLEND = {transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor};
const FX_COL = {metal:[3.8,2.15,.8],bone:[.8,.65,.44],stone:[.95,.69,.42],shell:[.6,.8,.4],parry:[3.4,3.1,2.2],fire:[3.8,1.05,.16],frost:[.37,1.6,3.5],dust:[.45,.32,.22],boss:[2.7,.65,.13]};
const FX_QUAD = `uniform float ground;varying vec2 v;void main(){v=uv*2.-1.;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);if(ground>.5)gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);else{p.xy+=position.xy*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*p;}}`;
const FX_PULSE = `uniform vec3 c;uniform float age,ground,seed;varying vec2 v;${NS}
void main(){float t=clamp(age,0.,1.),r=length(v),a=atan(v.y,v.x),fade=pow(1.-t,1.7),k;
 if(ground>.5){float radius=.15+.76*t;float wobble=(n(v*9.+seed)-.5)*.07;float d=(r-radius+wobble)/(.10+.035*t);float ring=exp(-d*d);float grit=fb(v*12.+seed+t*2.);k=ring*(.28+grit*.5)+exp(-((r-radius+.12)/.19)*((r-radius+.12)/.19))*.16*grit;}
 else {float core=exp(-r*r*31.)*pow(1.-t,3.);float rays=pow(max(0.,cos(a*5.+seed+r*4.)),9.)*exp(-r*4.5);float d=(r-(.18+t*.56))/.115;float rim=exp(-d*d)*.19;k=core*1.7+rays*.55+rim;}
 gl_FragColor=vec4(c*k*fade*(1.-smoothstep(.80,1.,r)),0.);
}`;
export class CombatFX {
  constructor(n=20, max=320) {
    this.group=new THREE.Group(); this.pulses=[]; this.streaks=[]; this.max=max; this.rng=87231;
    const q=new THREE.PlaneGeometry(1,1);
    for(let i=0;i<n;i++){const u={c:{value:new THREE.Color()},age:{value:1},ground:{value:0},seed:{value:0}};
      const m=new THREE.Mesh(q,new THREE.ShaderMaterial({...FX_BLEND,side:THREE.DoubleSide,uniforms:u,vertexShader:FX_QUAD,fragmentShader:FX_PULSE}));
      m.visible=false;m.frustumCulled=false;m.renderOrder=7;this.group.add(m);this.pulses.push({m,u,t:1,life:0});}
    const g=new THREE.BufferGeometry();
    this.pos=new THREE.BufferAttribute(new Float32Array(max*6),3).setUsage(THREE.DynamicDrawUsage);
    this.light=new THREE.BufferAttribute(new Float32Array(max*6),3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position',this.pos);g.setAttribute('aLight',this.light);g.setDrawRange(0,0);
    this.lines=new THREE.LineSegments(g,new THREE.ShaderMaterial({...FX_BLEND,vertexShader:`attribute vec3 aLight;varying vec3 vLight;void main(){vLight=aLight;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec3 vLight;void main(){gl_FragColor=vec4(vLight,0.);}`}));
    this.lines.frustumCulled=false;this.lines.renderOrder=8;this.group.add(this.lines);
  }
  rand(){this.rng=(Math.imul(this.rng,1664525)+1013904223)>>>0;return this.rng/4294967296;}
  pulse(p,kind,radius,life,ground=false){const s=this.pulses.find(s=>s.t>=s.life)||this.pulses.reduce((a,b)=>a.t/a.life>b.t/b.life?a:b);
    s.t=0;s.life=life;s.m.position.copy(p);s.m.rotation.x=ground?-Math.PI/2:0;s.m.scale.setScalar(radius*2);s.u.c.value.setRGB(...FX_COL[kind]);s.u.age.value=0;s.u.ground.value=ground?1:0;s.u.seed.value=this.rand()*18;s.m.visible=true; }
  line(p,v,kind,life,grav,len){if(this.streaks.length>=this.max)this.streaks.shift();this.streaks.push({p:p.clone(),v:v.clone(),c:FX_COL[kind],t:0,life,grav,len});}
  impact(p,dir,kind='metal',power=1){
    this.pulse(p,kind,.22*power,.16+.05*power);
    const n=new THREE.Vector3(dir?.x||0,dir?.y||0,dir?.z||0);if(n.lengthSq()<.001)n.set(0,1,0);n.normalize();
    const metallic=kind==='metal'||kind==='parry',count=Math.round((metallic?17:9)*power);
    for(let i=0;i<count;i++){const v=new THREE.Vector3(this.rand()-.5,this.rand()-.28,this.rand()-.5).multiplyScalar(metallic?4.8:2.8).addScaledVector(n,1.8+this.rand()*2.3).multiplyScalar(power);this.line(p,v,kind,.16+this.rand()*.30,metallic?7:9,.035+this.rand()*.035);}
  }
  ground(p,radius,kind='dust',life=.65){this.pulse(p,kind,radius,life,true);}
  wake(p,v,kind){const drift=v.clone().multiplyScalar(.045);this.line(p,drift,kind,.16,0,.15); }
  step(dt){
    for(const s of this.pulses){if(s.t>=s.life){s.m.visible=false;continue;}s.t+=dt;s.u.age.value=Math.min(1,s.t/s.life);s.m.visible=s.t<s.life;}
    this.streaks=this.streaks.filter(s=>(s.t+=dt)<s.life);let i=0;
    for(const s of this.streaks){s.v.y-=s.grav*dt;s.p.addScaledVector(s.v,dt);const f=(1-s.t/s.life)**2, k=i++*2,tail=s.len*(.65+.35*f);this.pos.setXYZ(k,s.p.x,s.p.y,s.p.z);this.pos.setXYZ(k+1,s.p.x-s.v.x*tail,s.p.y-s.v.y*tail,s.p.z-s.v.z*tail);this.light.setXYZ(k,s.c[0]*f,s.c[1]*f,s.c[2]*f);this.light.setXYZ(k+1,0,0,0);}
    this.lines.geometry.setDrawRange(0,i*2);this.pos.needsUpdate=this.light.needsUpdate=true;
  }
  clear(){this.streaks.length=0;for(const s of this.pulses){s.t=s.life;s.m.visible=false;}this.lines.geometry.setDrawRange(0,0);}
}
const haloMaterials=new Map(),haloGeo=new THREE.PlaneGeometry(1,1);
export function spellHalo(m,mine){
  let mat=haloMaterials.get(mine);if(!mat){mat=new THREE.ShaderMaterial({...FX_BLEND,uniforms:{uTime:U.uTime,c:{value:new THREE.Color(...FX_COL[mine?'fire':'frost'])}},vertexShader:`varying vec2 v;void main(){v=uv*2.-1.;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);p.xy+=position.xy*.58;gl_Position=projectionMatrix*p;}`,fragmentShader:`uniform float uTime;uniform vec3 c;varying vec2 v;${NS}void main(){float r=length(v),a=atan(v.y,v.x),t=uTime*3.;float turbulence=fb(v*6.+vec2(t,-t));float d=(r-.34-(turbulence-.5)*.19)/.11;float rim=exp(-d*d);float spiral=pow(.5+.5*cos(a*3.+r*16.-t*2.),5.)*exp(-r*3.);gl_FragColor=vec4(c*(exp(-r*r*12.)*.8+rim*.22+spiral*.22)*(1.-smoothstep(.7,1.,r)),0.);}`});haloMaterials.set(mine,mat);}
  const o=new THREE.Mesh(haloGeo,mat);o.renderOrder=7;o.frustumCulled=false;m.add(o);return o;
}
// Synthesised sound: no audio files to download
export class Sound {
  constructor() { this.vol = .7; }
  start() { if (this.x) { this.x.resume(); return; } try { const x = this.x = new AudioContext(), m = this.m = x.createGain(); m.gain.value = this.vol; const c = x.createDynamicsCompressor(); m.connect(c).connect(x.destination); const L = x.sampleRate * 2.6 | 0, ir = x.createBuffer(2, L, x.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / L) ** 3.2; } const r = this.r = x.createConvolver(); r.buffer = ir; const rg = x.createGain(); rg.gain.value = .32; r.connect(rg).connect(m); const nb = this.nb = x.createBuffer(1, x.sampleRate * 2, x.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (f, q, g) => { const s = x.createBufferSource(); s.buffer = nb; s.loop = true; const b = x.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const a = x.createGain(); a.gain.value = g; s.connect(b).connect(a).connect(m); s.start(); const l = x.createOscillator(), lg = x.createGain(); l.frequency.value = .05 + Math.random() * .08; lg.gain.value = g * .6; l.connect(lg).connect(a.gain); l.start(); }; loop(110, 1.2, .16); loop(420, 5, .035); for (const [f, g] of [[41.2, .07], [61.9, .035], [82.6, .014]]) { const o = x.createOscillator(), a = x.createGain(); o.type = 'triangle'; o.frequency.value = f; a.gain.value = g; o.connect(a).connect(r); o.start(); } } catch { this.x = null; } }
  set(v) { this.vol = v; if (this.m) this.m.gain.value = v; }
  noise(f0, f1, t, g, q = 1, type = 'bandpass', pan = 0, delay = 0) { const x = this.x; if (!x) return; const T = x.currentTime + delay, s = x.createBufferSource(); s.buffer = this.nb; const b = x.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, T); b.frequency.exponentialRampToValueAtTime(f1, T + t); const a = x.createGain(); a.gain.setValueAtTime(0, T); a.gain.linearRampToValueAtTime(g, T + Math.min(.012, t * .2)); a.gain.exponentialRampToValueAtTime(.0005, T + t); const p = x.createStereoPanner(); p.pan.value = pan; s.connect(b).connect(a).connect(p); p.connect(this.m); p.connect(this.r); s.start(T, Math.random()); s.stop(T + t + .05); }
  tone(f0, f1, t, g, type = 'sine', pan = 0, delay = 0) { const x = this.x; if (!x) return; const T = x.currentTime + delay, o = x.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, T); o.frequency.exponentialRampToValueAtTime(f1, T + t); const a = x.createGain(); a.gain.setValueAtTime(0, T); a.gain.linearRampToValueAtTime(g, T + .006); a.gain.exponentialRampToValueAtTime(.0005, T + t); const p = x.createStereoPanner(); p.pan.value = pan; o.connect(a).connect(p); p.connect(this.m); p.connect(this.r); o.start(T); o.stop(T + t + .05); }
  play(n, pan = 0, g = 1) { const N = (...a) => this.noise(...a), T = (...a) => this.tone(...a), r = .9 + Math.random() * .2; ({
    cork: () => { N(900 * r, 2600, .05, .25 * g, 3, 'bandpass', pan, .5); T(420, 900, .05, .12 * g, 'sine', pan, .5); }, step: () => { N(240 * r, 90, .11, .22 * g, .8, 'lowpass', pan); N(1900 * r, 900, .05, .03 * g, 1, 'bandpass', pan); }, swing: () => N(500 * r, 2100, .2, .2 * g, 1.4, 'bandpass', pan), heavy: () => N(260, 1300, .32, .32 * g, 1.2, 'bandpass', pan),
    hit: () => { N(1500 * r, 300, .13, .5 * g, .8, 'bandpass', pan); T(170 * r, 60, .15, .4 * g, 'triangle', pan); for (let i = 0; i < 3; i++) N(2400 * r, 1500, .04, .22 * g, 6, 'bandpass', pan, .03 + i * .035); }, block: () => { for (const f of [820, 1370, 2210, 3380]) T(f * r, f * .98, .45, .07 * g, 'square', pan); N(4000, 1500, .1, .3 * g, .7, 'bandpass', pan); }, parry: () => { for (const f of [1200, 1900, 2850, 4200]) T(f, f * .99, .9, .08, 'triangle', pan); N(5000, 2500, .12, .3); },
    die: () => { for (let i = 0; i < 9; i++) N((1300 + Math.random() * 1700), 700, .05, .28 * g, 7, 'bandpass', pan, i * .055 + Math.random() * .04); T(120, 40, .4, .3 * g, 'triangle', pan); }, hurt: () => { T(150 * r, 70, .22, .5, 'sawtooth'); N(500, 120, .2, .5, .7, 'lowpass'); }, fire: () => { N(300, 1600, .45, .35 * g, .8, 'bandpass', pan); T(90, 210, .35, .2 * g, 'sawtooth', pan); }, boom: () => { N(900, 60, .75, .8 * g, .5, 'lowpass', pan); T(95, 28, .6, .6 * g, 'sine', pan); },
    bell: () => { for (const [k, a, t] of [[.5, .20, 7], [1, .26, 5.5], [1.19, .16, 4.4], [1.5, .12, 3.6], [2, .16, 3], [2.67, .07, 1.9], [3.01, .06, 1.4], [4.1, .04, .8]]) { T(98 * k, 98 * k * .998, t, a * g, 'sine', pan); T(98.7 * k, 98.6 * k, t * .9, a * .5 * g, 'sine', pan); } N(1400, 500, .09, .25 * g, 1.2, 'bandpass', pan); }, rumble: () => { N(70, 38, 7.5, 1.3 * g, .6, 'lowpass', pan); N(150, 60, 6, .5 * g, .8, 'lowpass', pan, .5); T(34, 26, 7, .5 * g, 'sine', pan); for (let i = 0; i < 14; i++) N(260 + Math.random() * 500, 120, .3 + Math.random() * .4, .4 * g, 1, 'lowpass', (Math.random() - .5) * 1.2, .4 + Math.random() * 6); }, snuff: () => { N(1800, 200, .5, .3 * g, .7, 'lowpass', pan); T(120, 40, .5, .2 * g, 'sine', pan); }, knock: () => { N(310 * r, 120, .16, .6 * g, 1.6, 'lowpass', pan); T(105 * r, 62, .13, .28 * g, 'triangle', pan); N(900 * r, 500, .05, .16 * g, 3, 'bandpass', pan); }, chain: () => { for (let i = 0; i < 6; i++) { const f = 2300 + Math.random() * 2600; T(f, f * .98, .13, .022 * g, 'triangle', pan, i * .045 + Math.random() * .03); } N(5200, 3000, .16, .07 * g, 3, 'bandpass', pan); },
    smash: () => { N(900 * r, 250, .22, .6 * g, .7, 'bandpass', pan); for (let i = 0; i < 5; i++) N(700 + Math.random() * 1600, 400, .06, .24 * g, 4, 'bandpass', pan, .04 + i * .05); }, gold: () => { for (let i = 0; i < 3; i++) T(2300 + i * 540 * r, 2200 + i * 500, .22, .05, 'triangle', 0, i * .055); }, drink: () => { for (let i = 0; i < 3; i++) T(260 + i * 50, 420 + i * 60, .1, .14, 'sine', 0, i * .13); }, level: () => [220, 277, 330, 440, 554].forEach((f, i) => T(f, f, 1.5, .1, 'triangle', 0, i * .11)), gate: () => { N(140, 60, 1.6, .7, 1, 'lowpass'); T(58, 40, 1.4, .3, 'sawtooth'); }, warn: () => { T(1500, 1420, .5, .11 * g, 'triangle', pan); T(2250, 2100, .4, .06 * g, 'triangle', pan); }, growl: () => { T(85 * r, 48, .7, .2 * g, 'sawtooth', pan); N(320, 140, .6, .22 * g, 3, 'bandpass', pan); }, key: () => [660, 990, 1320].forEach((f, i) => T(f, f, .9, .09, 'triangle', 0, i * .1)) })[n]?.(); }
}
