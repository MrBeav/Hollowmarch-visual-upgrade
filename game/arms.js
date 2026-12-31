// The player's own arms: a skinned human arm, mirrored for the right side. The hand closes on whatever it holds,
// the elbow is solved from the shoulder, and cuts, lost fingers and a lost hand all live here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARM } from './assets.js';
import { surf } from './materials.js';
const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4, FING = ['thumb', 'index', 'middle', 'ring', 'little'], HANDCUTS = [0, 3, 6, 7, 9, 12]; // cuts that sit on the hand itself
const FINGER_FLEX={thumb:.18,index:.45,middle:.76,ring:.95,little:1.0};
const lerp = (a, b, t) => a + (b - a) * t, basis = (x, y) => { const z = new V3().crossVectors(x, y).normalize(); return new Q().setFromRotationMatrix(new M4().makeBasis(x, new V3().crossVectors(z, x), z)); };
function buffers(p, flip) {
  const o = ARM.o, b = ARM.b, F = (at, n) => new Float32Array(b.slice(o + at, o + at + n * 4)), g = new THREE.BufferGeometry(), pos = F(p.pos, p.nv * 3), nor = new Int16Array(b.slice(o + p.nor, o + p.nor + p.nv * 8)), idx = new Uint32Array(b.slice(o + p.idx, o + p.idx + p.ni * 4));
  if (flip) { for (let i = 0; i < pos.length; i += 3) pos[i] *= -1; for (let i = 0; i < nor.length; i += 4) nor[i] *= -1; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(F(p.uv, p.nv * 2), 2)); const u8 = at => new Uint8Array(b.slice(o + at, o + at + p.nv * 4)); g.setAttribute('skinIndex', new THREE.BufferAttribute(u8(p.si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(u8(p.sw), 4, true));
  g.setAttribute(p.name === 'fore' || p.name === 'hand' ? 'aSk' : 'color', new THREE.BufferAttribute(u8(p.col), 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g; }
export class Arm {
  constructor(side, cam) { // side: 1 right, -1 left. The file holds a left arm.
    const h = ARM.h, flip = side > 0, m = v => new V3(flip ? -v[0] : v[0], v[1], v[2]), ax = v => flip ? new V3(v[0], -v[1], -v[2]) : new V3(...v);
    this.side = side; this.cam = cam; this.group = new THREE.Group(); cam.add(this.group);
    this.u = { uWnd: { value: ARM.wound }, uWid: { value: ARM.id }, uCut: { value: Array.from({ length: 16 }, () => new THREE.Vector2()) }, uLost: { value: new Float32Array(8) }, uStump: { value: 0 } };
    const skin = surf('skin', { vm: 1, skin: this.u }), gore = surf('leather', { plain: .2, vm: 1, vc: 1 }), linen = surf('linen', { vm: 1, vc: 1, side: THREE.DoubleSide }), cord = surf('leather', { vm: 1, vc: 1 }), sleeve = surf('linen', { vm: 1, vc: 1, side: THREE.DoubleSide }); sleeve.color.setRGB(1.45, 1.36, 1.2);
    this.mats = { fore: skin, hand: skin, stump: gore, handcap: gore, bandage: linen, sleeve, cord };
    this.heads = h.heads.map(m); this.bones = h.bones.map(n => { const b = new THREE.Bone(); b.name = n; return b; }); this.b = Object.fromEntries(h.bones.map((n, i) => [n, this.bones[i]]));
    this.bones.forEach((b, i) => { const p = h.parents[i]; if (p < 0) { b.position.copy(this.heads[i]); this.group.add(b); } else { b.position.copy(this.heads[i]).sub(this.heads[p]); this.bones[p].add(b); } });
    this.group.updateMatrixWorld(true); const inv = this.bones.map((b, i) => new M4().makeTranslation(-this.heads[i].x, -this.heads[i].y, -this.heads[i].z)); this.sk = new THREE.Skeleton(this.bones, inv); this.m = {};
    for (const p of h.parts) { const x = new THREE.SkinnedMesh(buffers(p, flip), this.mats[p.name]); x.frustumCulled = false; x.receiveShadow = false; x.renderOrder = -20; this.group.add(x); x.bind(this.sk, new M4()); this.m[p.name] = x; }
    const [S, E, , W] = this.heads; this.l1 = S.distanceTo(E); this.l2 = E.distanceTo(W); this.S = S.clone(); this.dU = E.clone().sub(S).normalize(); this.dF = W.clone().sub(E).normalize(); this.nR = new V3().crossVectors(this.dU, this.dF).normalize(); this.qU = basis(this.dU, this.nR).invert(); this.qF = basis(this.dF, this.nR).invert();
    this.cuff=vambrace(); this.group.add(this.cuff); this.mount=new THREE.Quaternion().setFromUnitVectors(new V3(0,1,0),this.dF.clone().negate());
    this.axes = Object.fromEntries(FING.map(f => [f, ax(h.axes[f])])); this.nA = ax(h.n); this.aA = ax(h.a); this.a = m(h.a); this.n = m(h.n);
    this.grips = h.grips.map(g => ({ A: g.A, r: g.rad, c: m(g.c), d: m(g.d).normalize() })); this.pole = new V3(side * .55, -1, .25).normalize(); this.shoulder = new V3(side * .21, -.27, .10); this.elbow = new V3(side * .3, -.45, -.1); this.wrist = new V3();
    this.cuts = Array.from({ length: 14 }, () => ({ o: 0, to: 0, dry: 0 })); this.lost = new Set(); this.stage = 0; this.hold(.0135); this.squeeze = 0; this.show();
  }
  hold(r) { const [a, b] = this.grips, t = (r - a.r) / (b.r - a.r); this.gc = a.c.clone().lerp(b.c, t); this.gd = a.d.clone().lerp(b.d, t).normalize(); this.ga = this.a.clone().addScaledVector(this.gd, -this.a.dot(this.gd)).normalize(); this.qH = basis(this.gd, this.ga).invert(); this.A = Object.fromEntries(FING.map(f => [f, a.A[f].map((v, i) => lerp(v, b.A[f][i], t))])); this.pose(); }
  // a: extra curl, positive tightens
  pose(k = 0, flex = 0) { const q = new Q(); for (const f of FING) { const v = this.A[f], individual = FINGER_FLEX[f]; for (let i = 0; i < 3; i++) { const b = this.b[f + (i + 1)]; b.quaternion.setFromAxisAngle(this.axes[f], v[i] + k * (i ? .05 : .025) + flex*individual*(i===0?.017:.038)); if (!i) { b.quaternion.premultiply(q.setFromAxisAngle(f === 'thumb' ? this.aA : this.nA, v[3] || 0)); if (v[4]) b.quaternion.premultiply(q.setFromAxisAngle(this.nA, v[4])); } } } }
  // place the hand on a grip: G where the handle is, Y along it toward the thumb, X where the weapon would like its edge. Returns where the edge ended up.
  solve(G, Y, X) {
    const S = this.S2 ||= new V3(), T = new V3(), e = this.elbow, w = this.wrist, A = this.A2 ||= new V3(), H = this.H ||= new Q(), d = new V3(), n = new V3(), p = new V3(); 
    for (let k = 0; k < 3; k++) {
      A.copy(w.lengthSq() && k ? w : G).sub(e); A.addScaledVector(Y, -A.dot(Y)); if (A.lengthSq() < 1e-6) A.copy(X); A.normalize();
      if (X) { const s = T.crossVectors(A, X).dot(Y), c = A.dot(X); let t = Math.atan2(s, c); t = Math.max(-.7, Math.min(.7, t)); A.applyAxisAngle(Y, t); }
      H.copy(basis(Y, A)).multiply(this.qH); w.copy(this.gc).applyQuaternion(H).negate().add(G);
      S.copy(this.shoulder); d.copy(w).sub(S); let D = d.length(); const mx = (this.l1 + this.l2) * .985, mn = .16; if (D > mx) { S.addScaledVector(d, (D - mx) / D); D = mx; } else if (D < mn) { S.addScaledVector(d, -(mn - D) / Math.max(D, .01)); D = mn; } d.copy(w).sub(S).normalize();
      const x = (this.l1 ** 2 - this.l2 ** 2 + D * D) / (2 * D), r = Math.sqrt(Math.max(0, this.l1 ** 2 - x * x)); p.copy(this.pole).addScaledVector(d, -this.pole.dot(d)).normalize(); e.copy(S).addScaledVector(d, x).addScaledVector(p, r); }
    this.place(S, e, w, H); return A; }
  place(S, e, w, H) { const u = new V3().copy(e).sub(S).normalize(), f = new V3().copy(w).sub(e).normalize(), n = new V3().crossVectors(u, f); if (n.lengthSq() < 1e-8) n.copy(this.nR); n.normalize(); const Qu = basis(u, n).multiply(this.qU), Qf = basis(f, n).multiply(this.qF), B = this.b;
    // share the roll of the hand along the forearm, so the skin turns instead of pinching at the wrist
    const rel = Qf.clone().invert().multiply(H), t = 2 * Math.atan2(rel.x * this.dF.x + rel.y * this.dF.y + rel.z * this.dF.z, rel.w), tw = Math.atan2(Math.sin(t), Math.cos(t)), qa = new Q().setFromAxisAngle(this.dF, tw * .3), qb = new Q().setFromAxisAngle(this.dF, tw * .55);
    B.upper.position.copy(S); B.upper.quaternion.copy(Qu); const wf = Qf.clone().multiply(qa); B.fore.quaternion.copy(Qu).invert().multiply(wf); B.twist.quaternion.copy(qb); const wt = wf.multiply(qb); B.hand.quaternion.copy(wt).invert().multiply(H); this.tw = tw; this.qT = wt; this.cuff.position.copy(w); this.cuff.quaternion.copy(wt).multiply(this.mount); }
  // ---- injuries
  open(k) { const free = this.cuts.map((c, i) => i).filter(i => this.cuts[i].to < .1 && !(this.stage && HANDCUTS.includes(i))); const i = free.length ? free[Math.random() * Math.min(free.length, 6) | 0] : Math.random() * 14 | 0, c = this.cuts[i]; c.to = Math.min(1, Math.max(c.to, k) + (free.length ? 0 : .2)); c.dry = 0; if (!c.o) c.o = .25; return i; }
  mend(n) { const l = this.cuts.filter(c => c.to > 0).sort((a, b) => b.dry - a.dry).slice(0, n); for (const c of l) c.to = 0; }
  finger(f) { if (this.stage || this.lost.has(f)) return false; this.lost.add(f); this.show(); return true; }
  show() { const s = this.stage, M = this.m; this.cuff.visible=!s; M.hand.visible = !s; M.handcap.visible = false; M.stump.visible = s === 1; M.bandage.visible = s === 2; this.u.uStump.value = s === 1 ? 1 : 0; FING.forEach((f, i) => { const l = this.lost.has(f); this.u.uLost.value[i + 1] = l ? 1 : 0; this.b[f + 2].scale.setScalar(l ? .12 : 1); }); }
  step(dt) { this.cuts.forEach((c, i) => { c.o += (c.to - c.o) * (1 - Math.exp(-dt * (c.to > c.o ? 3.5 : 1.2))); if (c.to === 0 && c.o < .02) c.o = 0; c.dry = Math.min(1, c.dry + dt / 45); this.u.uCut.value[i + 1].set(c.o, c.dry); }); }
  dump() { return { c: this.cuts.map(c => [+c.to.toFixed(2), +c.dry.toFixed(2)]), f: [...this.lost], s: this.stage }; }
  load(d) { this.cuts.forEach((c, i) => { [c.to, c.dry] = d?.c?.[i] || [0, 0]; c.o = c.to; }); this.lost = new Set(d?.f || []); this.stage = d?.s ? 2 : 0; this.show(); this.step(0); }
  // the severed hand, frozen in its grip, as a loose object in world space
  cutoff() { const out = new THREE.Group(); this.sk.update(); for (const n of ['hand', 'handcap']) { const s = this.m[n], g = s.geometry.clone(), P = g.attributes.position, v = new V3(), b = new V3(), t = new V3(); const pos = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); s.applyBoneTransform(i, v); v.toArray(pos, i * 3); }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.deleteAttribute('normal'); g.computeVertexNormals(); const x = new THREE.Mesh(g, n === 'hand' ? (this.loose ||= surf('skin', { vm: 1, skin: { ...this.u, uStump: { value: 1 } } })) : (this.looseG ||= surf('leather', { plain: .2, vm: 1, vc: 1 }))); x.castShadow = true; out.add(x); }
    return out; }
}

// The cuff is rigid but inherits forearm twist. Batch the individual fittings.
let cuffTemplate;
function vambrace(){
  if(cuffTemplate)return cuffTemplate.clone();
  const root=new THREE.Group(), leather=[], steel=[], brass=[];
  const radius=y=>.034+y*.145;
  function band(bin,y,h,d){
    const points=[[0,-h],[d-.001,-h],[d,-h+.001],[d,h-.001],[d-.001,h],[0,h],[0,-h]];
    bin.push(new THREE.LatheGeometry(points.map(([r,t])=>new THREE.Vector2(radius(y+t)+r,y+t)),48));
  }
  band(leather,.089,.071,.003);
  for(const y of [.031,.145]){
    band(steel,y,.009,.005);
    for(const k of [-1,1])band(brass,y+k*.007,.0016,.006);
    for(let i=0;i<18;i++){
      const a=i*Math.PI/9;
      brass.push(new THREE.SphereGeometry(.003,10,6).translate(0,y,radius(y)+.005).rotateY(a));
    }
  }
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    const path=(k,t)=>new V3(Math.sin(a+k)*(radius(t)+.0034),t,Math.cos(a+k)*(radius(t)+.0034));
    for(const s of [-1,1]){
      const c=new THREE.CatmullRomCurve3([path(0,.042),path(s*.17,.073),path(s*.18,.103),path(0,.134)]);
      brass.push(new THREE.TubeGeometry(c,18,.0009,6));
    }
    steel.push(new THREE.OctahedronGeometry(.005,1).scale(1,6,.52).translate(0,.088,radius(.088)+.0035).rotateY(a));
  }
  for(const [parts,type,color] of [[leather,'leather',0x633b29],[steel,'steel',0x646f76],[brass,'steel',0xeab15b]]){
    const g=mergeGeometries(parts.map(p=>p.index?p.toNonIndexed():p));
    const mesh=new THREE.Mesh(g,surf(type,{vm:1,color,metal:type==='steel'?1:0}));
    mesh.frustumCulled=false;mesh.renderOrder=-20;root.add(mesh);
  }
  cuffTemplate=root;
  return root.clone();
}
