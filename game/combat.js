// What fighting leaves behind: cuts and scorches on stone, tumbling chips, blade trails, warning glints and shockwaves.
import * as THREE from 'three';
import { U, surf } from './materials.js';
const V3 = THREE.Vector3, UP = new V3(0, 1, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new V3(), _v = new V3(), Z = new V3(0, 0, 1);
const NS = `float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}float fb(vec2 p){return n(p)*.5+n(p*2.1+3.)*.3+n(p*4.3+7.)*.2;}`;
export const MARK = { cut: 0, scorch: 1, splat: 2, crack: 3, dust: 4 };
export class Decals { // multiply the stone underneath, so marks sit in the same light as the wall
  constructor(max = 220) { this.max = max; this.i = 0; const g = new THREE.PlaneGeometry(1, 1); this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); g.setAttribute('k', this.a);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uTime: U.uTime },
      vertexShader: `attribute vec3 k;varying vec2 v;varying vec3 d;void main(){v=uv-.5;d=k;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform float uTime;varying vec2 v;varying vec3 d;${NS}void main(){vec2 p=v*2.;float s=d.y*97.;vec3 c=vec3(1);float a=0.;
        if(d.x<.5){float y=p.y+(n(vec2(p.x*4.+s,s))-.5)*.16;float w=.13*(1.-p.x*p.x)*(.55+.9*n(vec2(p.x*13.+s,2.)));float e=abs(y)/max(w,.001);a=smoothstep(1.,.45,e);float rim=smoothstep(2.3,1.1,e)*(1.-a)*step(.35,n(p*17.+s));c=mix(vec3(1),vec3(.20,.17,.15),a)+rim*vec3(.75,.7,.62)*(1.-p.x*p.x);}
        else if(d.x<1.5){float r=length(p)+(fb(p*3.+s)-.5)*.6;a=smoothstep(.95,.1,r);c=mix(vec3(1),vec3(.07,.055,.05),a*.93);}
        else if(d.x<2.5){float r=length(p),t=atan(p.y,p.x);float l=.34+.42*pow(n(vec2(t*2.6+s,s)),2.)+.2*n(vec2(t*7.,s));a=smoothstep(l,l-.09,r);vec2 q=p*5.+s;a=max(a,smoothstep(.34,.2,length(fract(q)-.5)+h(floor(q))*.45)*smoothstep(1.,.6,r));c=mix(vec3(1),vec3(.34,.38,.16),a*.85);}
        else if(d.x<3.5){float r=length(p),t=atan(p.y,p.x);float w=(fb(p*3.+s)-.5)*.9;float ry=abs(fract((t+w)*1.75)-.5)*2.;a=smoothstep(.10+.05*r,.0,ry*r)*smoothstep(1.,.75,r+(n(vec2(floor((t+w)*1.75),s))*.5));float rg=abs(r-.36-w*.18);a=max(a,smoothstep(.03,.0,rg));a=max(a,smoothstep(.3,.0,r)*.7);c=mix(vec3(1),vec3(.07,.06,.055),a);}
        else{float r=length(p)+(fb(p*4.+s)-.5)*.7;a=smoothstep(.9,.2,r);c=mix(vec3(1),vec3(1.5,1.42,1.3),a*.5);}
        gl_FragColor=vec4(mix(vec3(1),c,d.z),1.);}` }), max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.count = 0; }
  add(kind, x, y, z, n, w, hgt, roll = Math.random() * 6.28, str = 1) { const i = this.i; this.i = (i + 1) % this.max; this.mesh.count = Math.max(this.mesh.count, i + 1); _q.setFromUnitVectors(Z, n).multiply(_q2.setFromAxisAngle(Z, roll)); this.mesh.setMatrixAt(i, _m.compose(_v.set(x, y, z).addScaledVector(n, .012), _q, _s.set(w, hgt, 1))); this.mesh.instanceMatrix.needsUpdate = true; this.a.setXYZ(i, kind, Math.random(), str); this.a.needsUpdate = true; }
  floor(kind, x, z, size, str) { this.add(kind, x, (this.fy?.(x, z) ?? 0) + .004, z, UP, size, size, undefined, str); }
  clear() { this.i = this.mesh.count = 0; } }
export class Chips { // solid shards with weight: they bounce, settle and stay a while
  constructor(max = 260) { this.max = max; this.i = 0; const g = new THREE.TetrahedronGeometry(1, 0); g.scale(1, .42, .62); g.computeVertexNormals(); const lump = new THREE.IcosahedronGeometry(.8, 0), L = lump.attributes.position; for (let i = 0; i < L.count; i++) { const k = 1 + .32 * Math.sin(L.getX(i) * 7 + L.getY(i) * 11) * Math.cos(L.getZ(i) * 9); L.setXYZ(i, L.getX(i) * k, L.getY(i) * k * .72, L.getZ(i) * k * .86); } lump.computeVertexNormals(); const mk = (t, o) => { const m = new THREE.InstancedMesh(t === 'carved' ? lump : g, surf(t, o), max); m.frustumCulled = false; m.receiveShadow = true; for (let i = 0; i < max; i++) m.setMatrixAt(i, _m.makeScale(0, 0, 0)); return m; };
    this.m = { bone: mk('bone', { color: 0xd8c8a8 }), stone: mk('carved', { color: 0xa39c92 }), wood: mk('wood', {}), iron: mk('steel', { metal: 1 }) }; this.group = new THREE.Group(); this.group.add(...Object.values(this.m)); this.d = Array.from({ length: max }, () => ({ l: 0 })); }
  burst(kind, x, y, z, n, sp, size, dir) { for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) % this.max, o = this.d[i]; if (o.k) { this.m[o.k].setMatrixAt(i, _m.makeScale(0, 0, 0)); this.m[o.k].instanceMatrix.needsUpdate = true; } const a = Math.random() * 6.28; Object.assign(o, { k: kind, l: 9 + Math.random() * 5, p: new V3(x, y, z), v: new V3(Math.cos(a) * sp * Math.random() + (dir?.x || 0) * sp, sp * (.25 + Math.random() * .8), Math.sin(a) * sp * Math.random() + (dir?.z || 0) * sp), q: new THREE.Quaternion().random(), w: new V3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(34), s: size * (.35 + Math.random()), still: false }); } }
  step(dt) { const dirty = new Set(); for (let i = 0; i < this.max; i++) { const o = this.d[i]; if (!(o.l > 0)) continue; o.l -= dt; if (o.still && o.l > .5) continue; if (!o.still) { o.v.y -= 9.8 * dt; o.p.addScaledVector(o.v, dt); const w = o.w.length(); if (w > .1) o.q.premultiply(_q.setFromAxisAngle(_v.copy(o.w).divideScalar(w), w * dt)); const fl = (this.fy?.(o.p.x, o.p.z) ?? 0) + o.s * .35; if (o.p.y < fl && o.p.y > fl - .6) { o.p.y = fl; o.v.y = Math.abs(o.v.y) * .36; o.v.x *= .6; o.v.z *= .6; o.w.multiplyScalar(.45); if (o.v.length() < .35) o.still = true; } } const s = o.s * Math.min(1, Math.max(0, o.l * 2)); this.m[o.k].setMatrixAt(i, _m.compose(o.p, o.q, _s.set(s, s, s))); dirty.add(o.k); if (o.l <= 0) o.k = null; } for (const k of dirty) if (k) this.m[k].instanceMatrix.needsUpdate = true; } }
export class Trail { // tapered, layered ribbon swept by the actual blade
  constructor(n = 20, count = 1) {
    this.n = n; this.tracks = Array.from({length: count}, () => ({key: null, pts: []}));
    const g = this.g = new THREE.BufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(n * count * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.a = new THREE.BufferAttribute(new Float32Array(n * count * 4), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.p); g.setAttribute('a', this.a); const ix = [];
    for (let j = 0; j < count; j++) for (let i = 0; i < n - 1; i++) { const k = (j*n+i)*2; ix.push(k,k+1,k+2,k+1,k+3,k+2); } g.setIndex(ix);
    this.c = { value: new THREE.Color(.47, .42, .34) };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { c: this.c }, vertexShader: `attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`, fragmentShader: `uniform vec3 c;varying vec2 v;void main(){float life=clamp(v.x,0.,1.);float y=clamp(v.y,0.,1.);float edge=(y-.90)*13.;float rim=exp(-edge*edge);float silk=pow(y,1.5)*(1.-smoothstep(.94,1.,y));gl_FragColor=vec4(c*life*life*(silk*.42+rim*.85),0.);}` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }
  add(b, t, key = 0, strength = 1) {
    let tr = this.tracks.find(a => a.key === key);
    if (!tr) { tr = this.tracks.find(a => !a.pts.length); if (!tr) return; tr.key = key; }
    const prev = tr.pts[0]; if (prev && (prev.l < .38 || prev.t.distanceToSquared(t) > 16)) tr.pts.length = 0;
    else if (prev && prev.t.distanceToSquared(t) < .00004 && prev.b.distanceToSquared(b) < .00004) return;
    tr.pts.unshift({b:b.clone(),t:t.clone(),l:1,strength}); if (tr.pts.length > this.n) tr.pts.pop();
  }
  step(dt, rate = 7) {
    let any = false;
    for (const [j,tr] of this.tracks.entries()) {
      const pts = tr.pts; for (const p of pts) p.l -= dt*rate; while (pts.length && pts.at(-1).l <= 0) pts.pop();
      any ||= pts.length > 1;
      for (let i = 0; i < this.n; i++) {
        const k = (j*this.n+i)*2, p = pts[Math.min(i,pts.length-1)], l = i < pts.length ? Math.max(0,p.l)*p.strength : 0;
        if (p) { this.p.setXYZ(k,p.b.x,p.b.y,p.b.z); this.p.setXYZ(k+1,p.t.x,p.t.y,p.t.z); }
        this.a.setXY(k,l,0); this.a.setXY(k+1,l,1);
      }
      if (!pts.length) tr.key = null;
    }
    this.mesh.visible = any; this.p.needsUpdate = this.a.needsUpdate = true;
  }
  clear() { for (const tr of this.tracks) {tr.key=null;tr.pts.length=0;} this.step(0); }
}
export class Glints { // star flash on a weapon just before it falls. Pale: block it. Red: get out of the way
  constructor(n = 6) { this.l = []; this.group = new THREE.Group(); const g = new THREE.PlaneGeometry(1, 1); for (let i = 0; i < n; i++) { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { c: { value: new THREE.Color() }, t: { value: 0 } }, vertexShader: `uniform float t;varying vec2 v;void main(){v=uv-.5;vec4 p=modelViewMatrix*vec4(0,0,0,1.);p.xy+=position.xy*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*p;}`, fragmentShader: `uniform vec3 c;uniform float t;varying vec2 v;void main(){vec2 p=v*2.;float k=sin(clamp(t,0.,1.)*3.1416);float s=exp(-abs(p.x)*5.)*exp(-abs(p.y)*46.)+exp(-abs(p.y)*7.)*exp(-abs(p.x)*46.);float g=exp(-dot(p,p)*60.)*.8;gl_FragColor=vec4(c*k*(s*2.2+g)*smoothstep(1.,.6,length(p)),1.);}` })); m.visible = false; m.renderOrder = 9; m.frustumCulled = false; this.group.add(m); this.l.push({ m, t: 9 }); } }
  fire(bone, off, red, size = 1) { const s = this.l.find(o => o.t > 1) || this.l[0]; s.t = 0; s.bone = bone; s.off = off; s.m.scale.setScalar((red ? .85 : .5) * size); s.m.material.uniforms.c.value.setRGB(...(red ? [9, .7, .15] : [4, 3.4, 2.4])); }
  step(dt) { for (const s of this.l) { if (s.t > 1) { s.m.visible = false; continue; } s.t += dt * 3.4; s.m.visible = s.t < 1; s.m.material.uniforms.t.value = s.t; s.m.position.copy(s.off); s.bone.localToWorld(s.m.position); } } }
export class Waves { // ring of fire racing across the floor: dodge through it
  constructor(n = 5) { this.group = new THREE.Group(); this.l = []; for (let i = 0; i < n; i++) { const g = new THREE.CylinderGeometry(1, 1, 1, 96, 1, true); g.translate(0, .5, 0); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uTime: U.uTime, f: { value: 1 } }, vertexShader: `varying vec2 v;varying float r;void main(){v=uv;r=length(modelMatrix[0].xyz);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `uniform float uTime,f;varying vec2 v;varying float r;${NS}void main(){float x=v.x*r*5.;float e=fb(vec2(x,v.y*2.2-uTime*3.6));float k=smoothstep(v.y*.9,v.y*.9+.35,e+.12)*(1.-smoothstep(.5,1.,v.y));float floorRim=exp(-v.y*19.)*(.5+.5*fb(vec2(x*1.8,uTime*2.)));float tongue=pow(k,3.);gl_FragColor=vec4((vec3(1.,.16,.02)*k*3.+vec3(1.,.60,.20)*tongue*8.+vec3(2.4,.65,.13)*floorRim)*f,0.);}` })); m.visible = false; m.frustumCulled = false; m.renderOrder = 5; this.group.add(m); this.l.push({ m, on: false }); } }
  fire(x, z, dmg, max = 11, sp = 8.5) { const w = this.l.find(o => !o.on) || this.l[0]; Object.assign(w, { on: true, x, z, r: .8, dmg, max, sp, hit: false }); }
  step(dt, P, open, hit) { for (const w of this.l) { if (!w.on) { w.m.visible = false; continue; } const a = w.r; w.r += w.sp * dt; const d = Math.hypot(P.x - w.x, P.z - w.z); if (!w.hit && d >= a - .2 && d <= w.r + .2) { w.hit = true; hit(w); } const f = Math.min(1, (w.max - w.r) / 2.5); if (f <= 0) { w.on = false; w.m.visible = false; continue; } w.m.visible = true; w.m.position.set(w.x, .02, w.z); w.m.scale.set(w.r, .75 * f + .1, w.r); w.m.material.uniforms.f.value = f; } }
  clear() { this.l.forEach(w => w.on = false); } }
