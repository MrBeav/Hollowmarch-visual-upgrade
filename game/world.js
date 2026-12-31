// Dungeon generator: rooms and corridors, architecture merged into chunks, light baked on the CPU.
import * as THREE from 'three';
import { Field, PIECES, pieceGrid, shape, secrets, raise, shuffle, Traps } from './spaces.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surf, glow, U, TILE } from './materials.js';
export const N = 40, C = 3, CH = 5, LT = 8, G = N * LT;
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
import { tideworks, WORKS } from './tideworks.js';
import { chapel } from './chapel.js';
import { bellShrine } from './bell-shrine.js';
import { Vaults } from './vault.js';
export const THEMES = [
  { name: 'The Drowned Crypts', look: 1, wall: [.90, 1.03, .96], torch: [1, .66, .37], amb: [.061, .102, .092], wet: 1.08, fungus: 0x278e73, dens: .020 },
  { name: 'The Bone Galleries', look: 2, wall: [.86, .91, .98], torch: [1, .66, .39], amb: [.063, .075, .117], wet: .48, fungus: 0x567b89, dens: .013 },
  { name: 'The Cinder Throne', look: 3, wall: [.79, .68, .59], torch: [1, .48, .22], amb: [.106, .072, .061], wet: .24, fungus: 0xc04a18, dens: .016 } ];
const M4 = THREE.Matrix4, V3 = THREE.Vector3, cache = {};
// ---- geometry helpers -------------------------------------------------------
export function boxUV(g, s = 1 / 3) { // project texture along each triangle's main axis, in metres
  const raw = g.userData.raw; if (raw) return g; g = g.index ? g.toNonIndexed() : g; if (s === 'raw') return g; const p = g.attributes.position, uv = new Float32Array(p.count * 2), a = new V3(), b = new V3(), c = new V3(), n = new V3(); g.computeBoundingBox(); const e = g.boundingBox.getSize(new V3()), L = e.y > e.x * 1.2 && e.y > e.z * 1.2 ? 1 : e.z > e.x * 1.2 ? 2 : 0; // grain follows the longest side
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); n.subVectors(b, a).cross(c.clone().sub(a));
    const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z); [a, b, c].forEach((v, k) => { const q = (i + k) * 2; let A, B; if (y >= x && y >= z) [A, B] = L === 2 ? [v.z, v.x] : [v.x, v.z]; else if (x >= z) [A, B] = L === 1 ? [v.y, v.z] : [v.z, v.y]; else [A, B] = L === 1 ? [v.y, v.x] : [v.x, v.y]; uv[q] = A * s; uv[q + 1] = B * s; }); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); for (const k in g.attributes) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k); return g; }
export function bev(w, h, d, b = .02) { // box with chamfered edges, so torchlight catches them
  const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: 1 }); g.translate(0, 0, -d / 2 + b); return g; }
const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => g.applyMatrix4(new M4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? new V3(s, s, s) : s));
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
export { at, lathe };
const cyl = (r0, r1, h, s = 10) => new THREE.CylinderGeometry(r0, r1, h, s);
// wrap a texture round a turned shape: whole repeats around, and the same scale along the length, so nothing stretches
export function wrap(g, tile, n = 1) { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, u.getX(i) * n, p.getY(i) / tile); g.userData.raw = true; return g; }
// a real torch: a rough branch, oiled sacking bound round the head, an iron cage. Gripped at the origin, flame at y .37
export function torchParts(far = false) { const S = far ? 14 : 30, tor = (r, w) => new THREE.TorusGeometry(r, w, far ? 5 : 8, far ? 14 : 28), rows = far ? 9 : 22, o = [], cage = [], prof = [[0, -.155], [.0125, -.153], [.0165, -.14]]; for (let i = 0; i <= rows; i++) { const t = i / rows; prof.push([.0178 + .0034 * t + .0006 * Math.sin(t * 23), -.13 + t * .42]); }
  const h = new THREE.LatheGeometry(prof.map(q => new THREE.Vector2(...q)), S), P = h.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(z, x), k = 1 + .035 * Math.sin(a * 3 + y * 21) + .022 * Math.sin(a * 5 - y * 47) + .12 * Math.exp(-(((y - .15) / .012) ** 2)) * Math.max(0, Math.cos(a - 1.2)) ** 6 + .10 * Math.exp(-(((y + .08) / .010) ** 2)) * Math.max(0, Math.cos(a + 2)) ** 6; P.setXYZ(i, x * k, y, z * k); }
  const N0 = h.attributes.normal.clone(); h.computeVertexNormals(); const N = h.attributes.normal, r = prof.length; for (let j = 0; j < r; j++) { const a = j, b = S * r + j, v = new V3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)); if (v.lengthSq() < .01) v.set(N0.getX(a), N0.getY(a), N0.getZ(a)); v.normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); } o.push({ m: 'branch', g: wrap(h, .15) });
  o.push({ m: 'rag', g: wrap(lathe([[.02, .243], [.026, .247], [.0288, .256], [.0282, .264], [.0262, .270], [.0302, .277], [.0325, .288], [.0315, .297], [.029, .303], [.0325, .311], [.0335, .322], [.030, .332], [.026, .337]], far ? 16 : 30), .2) }, { m: 'char', g: wrap(lathe([[.027, .327], [.0315, .336], [.0305, .350], [.023, .363], [.010, .371], [0, .373]], far ? 12 : 24), .2) });
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283, c = new THREE.CatmullRomCurve3([[.022, .245], [.032, .28], [.0385, .33], [.0345, .385]].map(([q, y]) => new V3(Math.cos(a) * q, y, Math.sin(a) * q))); o.push({ m: 'iron', g: new THREE.TubeGeometry(c, far ? 5 : 12, .0030, far ? 4 : 6), s: 4 }); }
  o.push({ m: 'iron', g: at(tor(.0225, .0042), 0, .245, 0, 1.571), s: 4 }, { m: 'iron', g: at(tor(.0378, .0034), 0, .333, 0, 1.571), s: 4 }, { m: 'iron', g: at(new THREE.SphereGeometry(.0172, far ? 8 : 14, far ? 5 : 10), 0, -.153, 0, 0, 0, 0, new V3(1, .6, 1)), s: 4 }); return o; }
export function proto(parts) { // [{m:'wood',g}] -> one geometry per material
  const by = {}; for (const { m, g, s } of parts) (by[m] ||= []).push(boxUV(g, s ?? 1)); return Object.entries(by).map(([m, l]) => ({ m, g: mergeGeometries(l) })); }
function lumpy(r, d, seed, k = .3) { const g = new THREE.IcosahedronGeometry(r, d), p = g.attributes.position, v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + k * (Math.sin(v.x / r * 3.1 + seed) * Math.cos(v.y / r * 2.7 + seed * 2) + .5 * Math.sin(v.z / r * 5 + seed)); p.setXYZ(i, v.x * n, v.y * n * .75, v.z * n); } g.computeVertexNormals(); return g; }
export function skullGeo(r = .12) { const g = new THREE.SphereGeometry(r, 22, 18), p = g.attributes.position, v = new V3(), e = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).divideScalar(r); if (v.y < -.25) { v.x *= .74; v.z = v.z > 0 ? v.z * .95 : v.z * .6; } v.x *= .86; v.z *= 1.08;
    for (const s of [-1, 1]) { e.set(s * .36, -.08, .92); const d = v.distanceTo(e); v.z -= .55 * Math.exp(-d * d * 16); } e.set(0, -.42, .95); let d = v.distanceTo(e); v.z -= .3 * Math.exp(-d * d * 45); e.set(0, .2, 1); d = v.distanceTo(e); v.z += .07 * Math.exp(-d * d * 14);
    p.setXYZ(i, v.x * r, v.y * r, v.z * r); } g.computeVertexNormals(); return g; }
export function longBone(len, r = .025) { return lathe([[0, 0], [r * 1.5, .008], [r * 1.9, len * .05], [r * 1.2, len * .13], [r * .85, len * .3], [r * .8, len * .6], [r * 1.15, len * .86], [r * 1.8, len * .95], [r * 1.3, len], [0, len]], 9); }
export function taper(pts, r0, r1 = .1, n = 18, s = 7) { const c = new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), g = new THREE.TubeGeometry(c, n, r0, s), p = g.attributes.position, v = new V3(); for (let i = 0; i <= n; i++) { const o = c.getPointAt(i / n), k = 1 - (1 - r1) * i / n; for (let j = 0; j <= s; j++) { const q = i * (s + 1) + j; v.fromBufferAttribute(p, q).sub(o).multiplyScalar(k * (1 + .12 * Math.sin(i * 2.1 + j))).add(o); p.setXYZ(q, v.x, v.y, v.z); } } g.computeVertexNormals(); return g; }
const P = {
  roots(r, h) { const o = []; for (let i = 0; i < 4 + r() * 4; i++) { let x = (r() - .5) * 1.9, y = h + .05, z = .02 + r() * .05; const p = [[x, y, z]], l = 3 + r() * 6 | 0; for (let k = 0; k < l; k++) { x += (r() - .5) * .34; y -= .2 + r() * .24; z = .03 + r() * .09; p.push([x, Math.max(.05, y), z]); if (k > 1 && r() < .35) o.push({ m: 'root', g: taper([[x, y, z], [x + (r() - .5) * .3, y - .2, .05], [x + (r() - .5) * .6, y - .45, .03]], .014, .1, 8, 5) }); } o.push({ m: 'root', g: taper(p, .025 + r() * .03, .15, 26, 7) }); } return o; },
  blocks(r) { const o = []; for (let i = 0; i < 5 + r() * 5; i++) { const w = .3 + r() * .4, d = r() * .9, a = r() * Math.PI, t = i > 3 && r() < .5 ? .3 : 0; o.push({ m: 'trim', g: at(bev(w, .3, .26, .025), Math.cos(a) * d, .13 + t, Math.sin(a) * d * .7 + .2, (r() - .5) * .5, r() * 6, (r() - .5) * .6) }); } o.push(...P.rubble(r)); return o; },
  fungus(r) { const o = []; for (let i = 0; i < 9; i++) { const a = r() * 6.3, d = r() * .32, h = .04 + r() * .13, w = .02 + r() * .05, x = Math.cos(a) * d, z = Math.sin(a) * d; o.push({ m: 'bone', g: taper([[x, 0, z], [x * 1.05, h * .6, z], [x * 1.12, h, z * 1.1]], .008 + w * .14, .7, 5, 6) }, { m: 'fungus', g: at(lathe([[w * .3, -.004], [w, 0], [w * .92, w * .32], [w * .5, w * .62], [0, w * .7]], 14), x * 1.12, h, z * 1.1, (r() - .5) * .4, 0, (r() - .5) * .4) }); } return o; },
  web() { return [{ m: 'web', s: 'raw', g: at(new THREE.PlaneGeometry(1.25, 1.25), .625, .625, 0) }]; },
  barrel() {
    // An inset sealed core, separate curved oak staves, coopered iron hoops and plank lid.
    const profile=[[.27,0],[.285,.03],[.335,.25],[.35,.45],[.335,.65],[.285,.87],[.27,.9]];
    const o=[{m:'wood',g:lathe([[0,0],...profile.map(([r,y])=>[r*.965,y]),[.246,.87],[0,.86]],32)}];
    const n=18;
    for(let i=0;i<n;i++){
      const angle=i*2*Math.PI/n, gap=.012, scale=1+.006*Math.sin(i*4.7);
      const p=profile.map(([r,y])=>new THREE.Vector2(r*scale,y));
      const g=new THREE.LatheGeometry(p,4,angle+gap/2,2*Math.PI/n-gap);
      o.push({m:'wood',g,s:1.8});
    }
    for(const [y,r] of [[.10,.309],[.28,.345],[.62,.345],[.80,.309]]){
      const R=r+.007, half=.030;
      o.push({m:'iron',s:3,g:lathe([[r-.006,y-half],[R-.004,y-half],[R,y-half+.008],[R,y+half-.008],[R-.004,y+half],[r-.006,y+half],[r-.006,y-half]],40)});
      for(let j=0;j<8;j++){
        const t=j*Math.PI/4+y*3;
        o.push({m:'iron',s:4,g:at(new THREE.SphereGeometry(.012,8,6),Math.cos(t)*R,y,Math.sin(t)*R,0,0,0,new V3(1,.72,1))});
      }
    }
    for(let i=-3;i<=3;i++){
      const x=i*.069, width=.065, z=Math.sqrt(Math.max(0,.252*.252-(Math.abs(x)+width*.5)**2));
      if(z>.02)o.push({m:'wood',s:1.5,g:at(bev(width,.024,z*2,.005),x,.871,0)});
    }
    o.push({m:'wood',g:at(new THREE.CylinderGeometry(.026,.024,.025,12),.08,.892,-.04),s:2});
    return o;
  },
  crate() {
    // Individual boards rather than one smooth box, with real seams, braces and forged nails.
    const o=[{m:'wood',g:at(bev(.64,.64,.64,.012),0,.40,0)}];
    for(let face=0;face<4;face++){
      const angle=face*Math.PI/2, sin=Math.sin(angle), cos=Math.cos(angle);
      const local=(g,x,y,z,rz=0)=>at(g,x*cos+z*sin,y,z*cos-x*sin,0,angle,rz);
      for(let i=0;i<5;i++){
        const x=(i-2)*.132;
        o.push({m:'wood',s:1.45,g:local(bev(.128,.64,.034,.005),x,.40,.349)});
      }
      for(const y of [.08,.72])o.push({m:'wood',g:local(bev(.76,.095,.05,.013),0,y,.371)});
      for(const x of [-.33,.33])o.push({m:'wood',g:local(bev(.085,.56,.048,.009),x,.40,.371)});
      const tilt=face%2?-.69:.69;
      o.push({m:'wood',g:local(bev(.70,.086,.041,.009),0,.40,.377,tilt)});
      for(const x of [-.32,.32])for(const y of [.08,.72])
        o.push({m:'iron',s:3,g:local(new THREE.SphereGeometry(.014,8,6),x,y,.397)});
    }
    for(let i=-2;i<=2;i++)o.push({m:'wood',s:1.4,g:at(bev(.128,.032,.65,.005),i*.132,.741,0)});
    for(const z of [-.27,.27])o.push({m:'wood',g:at(bev(.72,.025,.075,.007),0,.765,z)});
    for(const x of [-.30,.30])for(const z of [-.27,.27])o.push({m:'iron',s:3,g:at(new THREE.SphereGeometry(.011,8,6),x,.78,z)});
    return o;
  },
  frostUrn(){
    const parts=P.urn();
    for(const [h,r] of [[.21,.24],[.44,.26],[.68,.16]]){
      parts.push({m:'bronze',g:at(new THREE.TorusGeometry(r,.018,8,36),0,h,0,Math.PI/2)});
      parts.push({m:'jade',g:at(new THREE.TorusGeometry(r+.005,.007,6,36),0,h+.021,0,Math.PI/2)});
    }
    parts.push({m:'jade',g:at(new THREE.CylinderGeometry(.119,.119,.014,28),0,.69,0)});
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      parts.push({m:'jade',g:new THREE.OctahedronGeometry(.04).scale(.66,1.84,.36).translate(0,.343,.267).rotateY(a)});
    }
    return parts;
  },
  urn() {
    // Turned clay profile with a hollow mouth, pronounced foot and carved bands.
    const o=[{m:'clay',s:1.3,g:lathe([[0,0],[.132,0],[.157,.025],[.15,.055],[.173,.105],[.232,.20],[.267,.34],[.269,.38],[.248,.46],[.215,.52],[.136,.59],[.115,.63],[.12,.655],[.155,.681],[.162,.715],[.146,.731],[.112,.726],[.102,.702],[.092,.64],[.075,.52],[.03,.13],[0,.12]],36)}];
    for(const [y,r] of [[.073,.152],[.211,.235],[.244,.25],[.43,.258],[.654,.125]])
      o.push({m:'clay',s:1.8,g:at(new THREE.TorusGeometry(r,.006,6,36),0,y,0,Math.PI/2)});
    // Two small ceramic loop handles stay within the original prop footprint.
    for(const side of [-1,1]){
      const pts=[[side*.135,.59,0],[side*.24,.58,0],[side*.305,.51,0],[side*.302,.43,0],[side*.253,.39,0]].map(p=>new V3(...p));
      o.push({m:'clay',s:2,g:new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),18,.021,8)});
    }
    return o;
  },
  bones() { const o = [{ m: 'bone', g: at(skullGeo(.12), .1, .1, .12, .5, .7, .2) }]; [[0, .03, 0, 1.57, 0, .4], [.1, .05, -.1, 1.57, 0, 1.4], [-.2, .03, .1, 1.57, 0, 2.3], [-.1, .07, -.2, 1.45, 0, 3]].forEach(a => o.push({ m: 'bone', g: at(longBone(.42, .022), ...a) })); for (let i = 0; i < 4; i++) o.push({ m: 'bone', g: at(new THREE.TorusGeometry(.13, .011, 5, 10, 2.6), -.3 + i * .06, .02, .2, .2, .5, 0) }); return o; },
  rubble(r) { const o = []; for (let i = 0; i < 7; i++) { const s = .06 + r() * .17, a = r() * 6.3, d = r() * .6; o.push({ m: 'stone', s: .7, g: at(lumpy(s, 2, i * 3 + r() * 9, .16), Math.cos(a) * d, s * .45, Math.sin(a) * d, r() * 3, r() * 3, 0) }); } return o; },
  sconce() { const k = new V3(1.75, 1.3, 1.75), y0 = -.235, o = torchParts(true).map(p => ({ ...p, g: at(p.g, 0, y0, .3, 0, 0, 0, k) })); // the same torch as the one you carry, a little stouter, in a wall bracket
    o.push({ m: 'iron', g: at(bev(.13, .42, .03, .01), 0, -.14, .015), s: 2 }, { m: 'iron', g: at(bev(.02, .024, .26, .005), 0, -.10, .15), s: 2 }, { m: 'iron', g: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -.30, .03], [0, -.27, .12], [0, -.19, .2], [0, -.115, .24]].map(q => new V3(...q))), 8, .0105, 6), s: 2 });
    for (const y of [-.10, -.24]) o.push({ m: 'iron', g: at(new THREE.TorusGeometry(.043, .0085, 6, 16), 0, y, .3, 1.571), s: 2 }); o.push({ m: 'iron', g: at(bev(.018, .02, .05, .004), 0, -.24, .235), s: 2 }); for (const [x, y] of [[-.04, .03], [.04, .03], [-.04, -.31], [.04, -.31]]) o.push({ m: 'iron', g: at(new THREE.SphereGeometry(.012, 7, 4), x, y, .03, 0, 0, 0, new V3(1, 1, .6)), s: 2 }); return o; },
  altar() { const o = [{ m: 'trim', g: at(bev(2.4, .22, 1.5, .05), 0, .11, 0) }, { m: 'trim', g: at(bev(1.7, .7, .8, .04), 0, .55, 0) }, { m: 'trim', g: at(bev(2, .16, 1.05, .05), 0, .98, 0) }, { m: 'cloth', g: at(bev(.6, .02, 1.12, .008), 0, 1.075, 0) }, { m: 'cloth', g: at(bev(.6, .55, .02, .008), 0, .8, .55) }]; o.push(...P.candles(9, 1.08, .8, .3)); return o; },
  candles(n = 6, y = 0, w = .22, d = .22) { const o = []; for (let i = 0; i < n; i++) { const a = i * 2.4, r = Math.sqrt(i / n), x = Math.cos(a) * r * w, z = Math.sin(a) * r * d, h = .08 + ((i * 7) % 5) * .035; o.push({ m: 'wax', g: at(cyl(.022, .028, h, 8), x, y + h / 2, z) }, { m: 'cflame', g: at(new THREE.SphereGeometry(.012, 6, 6), x, y + h + .025, z, 0, 0, 0, new V3(1, 2.3, 1)) }); } return o; },
  banner(tall = 2.5) { const g = new THREE.PlaneGeometry(1.15, tall, 22, 26), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = (tall / 2 - p.getY(i)) / tall; p.setZ(i, .05 + .035 * Math.sin(x * 10 + t * 3) * (.25 + t) + .02 * Math.sin(x * 23 - t * 5) * t); p.setX(i, x * (1 - .05 * t)); } g.computeVertexNormals(); g.userData.raw = true; const o = [{ m: 'banner', g: at(g, 0, -tall / 2, 0).toNonIndexed() }, { m: 'wood', g: at(cyl(.026, .026, 1.42, 10), 0, .01, .05, 0, 0, 1.57) }]; o[0].g.userData.raw = true; for (const s of [-1, 1]) o.push({ m: 'iron', s: 3, g: at(new THREE.SphereGeometry(.042, 10, 8), s * .73, .01, .05) }); return o; },
  arch(h) { const s = new THREE.Shape(); s.moveTo(-1.5, 0); s.lineTo(1.5, 0); s.lineTo(1.5, h); s.lineTo(-1.5, h); s.closePath(); const p = new THREE.Path(), w = 1.12, y = h - 1.32; p.moveTo(-w, -.01); p.lineTo(-w, y); for (let i = 0; i <= 16; i++) { const a = Math.PI - i / 16 * Math.PI; p.lineTo(Math.cos(a) * w, y + Math.sin(a) * w * 1.03); } p.lineTo(w, -.01); p.closePath(); s.holes.push(p);
    s.holes.length = 0; const q = new THREE.Shape(); q.moveTo(-1.5, 0); q.lineTo(-w, 0); q.lineTo(-w, y); for (let i = 0; i <= 16; i++) { const a = Math.PI - i / 16 * Math.PI; q.lineTo(Math.cos(a) * w, y + Math.sin(a) * w * 1.03); } q.lineTo(w, 0); q.lineTo(1.5, 0); q.lineTo(1.5, h); q.lineTo(-1.5, h); q.closePath();
    const g = new THREE.ExtrudeGeometry(q, { depth: .5, bevelEnabled: true, bevelSize: .035, bevelThickness: .035, bevelSegments: 1 }); g.translate(0, 0, -.25); const o = [{ m: 'drum', g, s: 1 / 3 }, { m: 'trim', g: at(bev(.42, .5, .72, .05), 0, y + w * 1.03 + .08, 0) }, { m: 'trim', g: at(bev(.5, .26, .74, .04), -w - .17, .13, 0) }, { m: 'trim', g: at(bev(.5, .26, .74, .04), w + .17, .13, 0) }];
    // Individually cut arch stones sit outside the original clear opening.
    // Slightly recessed joints and chamfered faces catch grazing torchlight.
    const count = 13, inner = w + .025, outer = w + .145;
    for (let i = 0; i < count; i++) {
      const a = Math.PI * i / count + .017, b = Math.PI * (i + 1) / count - .017;
      const s = new THREE.Shape(), pt = (r, t) => [Math.cos(t) * r, y + Math.sin(t) * r * 1.03];
      s.moveTo(...pt(inner, a)); s.lineTo(...pt(outer, a)); s.lineTo(...pt(outer, b)); s.lineTo(...pt(inner, b)); s.closePath();
      const stone = new THREE.ExtrudeGeometry(s, { depth: .67, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 1, curveSegments: 1 });
      stone.translate(0, 0, -.335); o.push({ m: 'trim', g: stone, s: 1 / 3 });
    }
    if (y > .42) for (const side of [-1, 1]) {
      const n = Math.ceil((y - .22) / .36), dh = (y - .22) / n;
      for (let i = 0; i < n; i++) o.push({ m: 'trim', g: at(bev(.18, dh - .018, .67, .01), side * (w + .12), .22 + (i + .5) * dh, 0), s: 1 / 3 });
      o.push({ m: 'trim', g: at(bev(.26, .12, .70, .015), side * (w + .14), y, 0), s: 1 / 3 });
    }
    return o; },
  // Shallow wall reliefs, three original motifs for the three floor themes.
  memorial(theme) {
    const o = [{ m: 'trim', g: at(bev(.78, 1.10, .11, .035), 0, 0, .06) },
      { m: 'drum', g: at(bev(.62, .92, .055, .025), 0, 0, .117) },
      { m: 'trim', g: at(bev(.90, .085, .15, .018), 0, -.54, .065) },
      { m: 'trim', g: at(bev(.86, .08, .14, .015), 0, .55, .065) }];
    const ring = (r, t, x, y, z, m = 'trim') => o.push({ m, g: at(new THREE.TorusGeometry(r, t, 8, 36), x, y, z), s: 2 });
    ring(.245, .017, 0, .09, .153);
    if (theme === 0) {
      // The lamplighters' bell, carved in relief on old flood-marked stone.
      o.push({ m: 'trim', g: at(lathe([[0,0],[.14,0],[.135,.04],[.085,.095],[.07,.23],[.03,.275],[0,.29]], 24), 0, -.13, .166, 0, 0, 0, new V3(1,1,.18)) },
        { m: 'trim', g: at(new THREE.SphereGeometry(.035, 12, 8), 0, -.15, .171, 0,0,0,new V3(1,1,.3)) });
    } else if (theme === 1) {
      // Burial marker: a sculpted stone skull and crossed carved bones.
      o.push({ m: 'trim', g: at(skullGeo(.13), 0, .11, .165, 0, 0, 0, new V3(.83,.83,.25)) });
      for (const side of [-1,1]) o.push({ m: 'trim', g: at(longBone(.29,.018), side*.10, -.19, .168, 0,0,side*.65,new V3(1,1,.28)) });
    } else {
      // Warden's iron seal, with raised horns around a hammered central shield.
      o.push({ m: 'iron', s: 2, g: at(bev(.20,.25,.027,.012), 0,.02,.169,0,0,.785) });
      for (const side of [-1,1]) o.push({ m: 'iron', s: 3, g: taper([[side*.06,.05,.17],[side*.16,.13,.18],[side*.18,.25,.17],[side*.11,.30,.165]], .019, .12, 12, 7) });
    }
    for (const side of [-1,1]) for (const yy of [-.40,.40]) o.push({m:'iron',s:3,g:at(new THREE.SphereGeometry(.018,8,6),side*.27,yy,.146,0,0,0,new V3(1,1,.55))});
    return o;
  },
  // Small, weathered wall assemblages. Each stays within 35 cm of the masonry.
  storyVignette(kind) {
    const o=[], B=(m,x,y,z,ww,hh,dd,b=.01,rz=0)=>o.push({m,g:at(bev(ww,hh,dd,b),x,y,z,0,0,rz)}),
      T=(m,x,y,z,r,t=.012)=>o.push({m,g:at(new THREE.TorusGeometry(r,t,8,24),x,y,z),s:3});
    const shelf=(m='trim')=>{ B(m,0,0,.17,1.13,.105,.34,.022);for(const s of [-1,1])B('iron',s*.45,-.17,.09,.06,.25,.15,.01); };
    if(kind==='shrine'){
      shelf();B('trim',0,.48,.065,.86,.83,.11,.035);
      T('bronze',0,.57,.13,.25,.023);
      B('bronze',0,.57,.16,.06,.52,.04,.009,.785);B('bronze',0,.57,.16,.52,.06,.04,.009,.785);
      for(let i=0;i<7;i++){
        const x=(i-3)*.135,h=.06+(i*7%5)*.035;
        o.push({m:'wax',g:at(cyl(.024,.034,h,12),x,.06+h/2,.21)}, {m:'cflame',g:at(new THREE.SphereGeometry(.011,8,6),x,.075+h,.21,0,0,0,new V3(1,2.4,1))});
        o.push({m:'wax',g:at(new THREE.SphereGeometry(.04,9,7),x,.061,.21,0,0,0,new V3(1,.14,1.2))});
      }
    }else if(kind==='crypt'){
      shelf(); B('drum',0,.34,.064,1.02,.55,.11,.026);
      for(let i=-1;i<=1;i++){
        o.push({m:'bone',g:at(skullGeo(.115),i*.29,.18,.18,0,i*.23,0)});
        for(const s of [-1,1])o.push({m:'bone',g:at(longBone(.24,.016),i*.29+s*.06,.08,.21,0,0,s*.62)});
      }
      for(const x of [-.47,.47])B('trim',x,.35,.13,.085,.68,.12,.012);
    }else if(kind==='library'){
      shelf('wood'); B('wood',0,.35,.06,.92,.63,.10,.014);
      for(let i=0;i<6;i++){
        const x=(i-2.5)*.14,h=.24+(i*3%4)*.045;
        B(i%2?'leather':'cloth',x,.06+h*.5,.19,.10,h,.24,.012,(i-2.5)*.022);
        for(let j=0;j<2;j++)B('bronze',x,.10+j*.084,.315,.085,.012,.013,.003);
      }
      B('wood',.02,.52,.12,.68,.12,.10,.014,-.09);T('iron',.46,.58,.14,.07);
    }else if(kind==='boss'){
      // Blackened steel heraldry suspended from battered iron brackets.
      B('iron',0,.64,.10,1.03,.10,.18,.018);
      for(const s of [-1,1]){
        T('iron',s*.41,.54,.18,.065,.015);
        for(let i=0;i<11;i++)o.push({m:'iron',s:4,g:at(new THREE.TorusGeometry(.041,.010,6,14),s*.41,.46-i*.068,.17,0,i%2?Math.PI/2:0,0,new V3(.90,1.35,1))});
      }
      B('sealDark',0,.29,.10,.58,.70,.14,.05);B('bronze',0,.29,.19,.40,.49,.035,.025,.785);
      for(const s of [-1,1])o.push({m:'iron',s:3,g:taper([[s*.04,.26,.22],[s*.24,.43,.21],[s*.31,.66,.20]],.033,.12,14,8)});
    }else{
      // Abandoned supply station: oil flasks, a hanging key ring and coiled rope.
      shelf('wood');B('wood',0,.52,.065,1.05,.16,.10,.017);
      for(let i=0;i<3;i++){
        const x=-.31+i*.20, h=.22+(i%2)*.07;
        o.push({m:'clay',g:at(lathe([[0,0],[.065,0],[.079,.035],[.075,h*.7],[.031,h*.87],[.033,h],[.042,h],[.042,h+.02],[0,h+.02]],18),x,.06,.19)});
        B('leather',x,.06+h+.008,.19,.067,.025,.067,.01);
      }
      T('iron',.34,.44,.18,.07,.016);for(let i=0;i<3;i++){const x=.30+i*.045;B('iron',x,.29-i*.02,.19,.018,.19,.024,.004,i*.13);B('iron',x+.027,.21-i*.02,.19,.07,.025,.024,.004);}
      for(let i=0;i<4;i++)T('rag',.39,.20+i*.026,.20,.11-i*.012,.016);
    }
    return o;
  },
  // Wall fixtures fit entirely inside the existing narrow architectural trim.
  floodOutlet() {
    const o = [{m:'trim',g:at(bev(.65,.66,.09,.035),0,.33,.055)}, {m:'hole',g:at(new THREE.PlaneGeometry(.37,.39),0,.31,.106)}];
    for(let i=-2;i<=2;i++)o.push({m:'iron',s:3,g:at(bev(.026,.42,.035,.005),i*.075,.31,.13)});
    for(const y of [.14,.48])o.push({m:'iron',s:3,g:at(bev(.42,.034,.045,.006),0,y,.135)});
    for(const x of [-.25,.25])for(const y of [.12,.54])o.push({m:'bronze',g:at(new THREE.SphereGeometry(.018,8,6),x,y,.12,0,0,0,new V3(1,1,.5))});
    return o;
  },
  prisonIron() {
    const o=[{m:'iron',s:2,g:at(bev(.94,.19,.065,.014),0,0,.065)}];
    for(const x of [-.37,.37]) {
      o.push({m:'iron',s:2,g:at(bev(.18,.25,.045,.012),x,0,.10)}, {m:'iron',s:3,g:at(new THREE.TorusGeometry(.08,.017,7,18),x,-.07,.15)});
      for(let i=0;i<8;i++)o.push({m:'iron',s:4,g:at(new THREE.TorusGeometry(.033,.008,5,10),x+Math.sign(x)*i*.035,-.16-i*.065,.15,0,i%2?Math.PI/2:0,0,new V3(.9,1.4,1))});
    }
    for(let i=-1;i<=1;i++)o.push({m:'iron',s:3,g:at(new THREE.SphereGeometry(.025,8,6),i*.23,.015,.116,0,0,0,new V3(1,1,.6))});
    return o;
  },
  wardenPanel() {
    const o=[{m:'drum',g:at(bev(1.68,2.65,.13,.04),0,0,.08)}, {m:'trim',g:at(bev(1.83,.16,.21,.025),0,1.36,.11)}, {m:'trim',g:at(bev(1.78,.14,.20,.025),0,-1.35,.11)}];
    for(const s of [-1,1]){
      o.push({m:'trim',g:at(bev(.16,2.50,.15,.023),s*.78,0,.15)});
      o.push({m:'bronze',s:2,g:taper([[s*.16,.13,.22],[s*.48,.48,.22],[s*.52,.9,.22],[s*.29,1.07,.22]],.056,.08,20,9)});
      for(let i=0;i<5;i++)o.push({m:'bronze',g:at(bev(.20,.035,.025,.006),s*.43,-.50-i*.13,.163,0,0,s*.35)});
    }
    o.push({m:'bronze',g:at(new THREE.TorusGeometry(.54,.034,8,48),0,.23,.19)}, {m:'trim',g:at(skullGeo(.28),0,.24,.22,0,0,0,new V3(1,1,.32))});
    o.push({m:'bronze',g:at(bev(.28,.46,.055,.018),0,-.51,.18,0,0,Math.PI/4)});
    return o;
  },
  ritualInlay() {
    const o=[], ring=(r,w,mat)=>o.push({m:mat,g:at(new THREE.RingGeometry(r-w/2,r+w/2,120),0,.014,0,-Math.PI/2)});
    ring(4.9,.24,'sealDark');ring(4.88,.045,'seal');ring(4.67,.04,'seal');
    ring(3.65,.065,'seal');ring(1.42,.11,'sealDark');ring(1.36,.035,'seal');
    // Original geometric heraldry: radial keys, paired triangles and a central diamond.
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8,x=Math.cos(a)*4.27,z=Math.sin(a)*4.27;
      o.push({m:'seal',g:at(new THREE.PlaneGeometry(.05,.46),x,.016,z,-Math.PI/2,-a+Math.PI/2)});
      o.push({m:'seal',g:at(new THREE.RingGeometry(.12,.15,3),x,.017,z,-Math.PI/2,0,a)});
    }
    for(let i=0;i<4;i++){const a=i*Math.PI/2;
      o.push({m:'seal',g:at(new THREE.PlaneGeometry(.047,1.38),Math.sin(a)*2.55,.016,Math.cos(a)*2.55,-Math.PI/2,0,a)});
    }
    o.push({m:'seal',g:at(new THREE.RingGeometry(.65,.71,4),0,.018,0,-Math.PI/2)});
    return o;
  },
  gate() { const o = P.arch(3.4).map(x => x); for (let i = 0; i < 6; i++) o.push({ m: 'wood', g: at(bev(.355, 3.05, .12, .015), -.93 + i * .372, 1.52, -.12) }); for (const y of [.45, 1.3, 2.15]) o.push({ m: 'iron', g: at(bev(2.2, .13, .05, .012), 0, y, -.03) }); for (let i = 0; i < 18; i++) o.push({ m: 'iron', g: at(new THREE.SphereGeometry(.03, 8, 6), -.93 + (i % 6) * .372, [.45, 1.3, 2.15][i / 6 | 0], .0) }); o.push({ m: 'iron', g: at(new THREE.TorusGeometry(.13, .022, 8, 18), .28, 1.2, .03) }, { m: 'iron', g: at(new THREE.TorusGeometry(.13, .022, 8, 18), -.28, 1.2, .03) }); return o; },
  shelf(r) { const o = []; for (const s of [-1, 1]) o.push({ m: 'wood', g: at(bev(.08, 2.1, .42, .01), s * .72, 1.05, 0) }); for (let y = 0; y < 5; y++) o.push({ m: 'wood', g: at(bev(1.4, .05, .4, .01), 0, .1 + y * .48, 0) }); for (let y = 0; y < 4; y++) for (let x = -.6; x < .55;) { const w = .05 + r() * .07, h = .24 + r() * .13; if (r() < .8) o.push({ m: r() < .5 ? 'leather' : 'cloth', g: at(bev(w, h, .27, .008), x + w / 2, .13 + y * .48 + h / 2, .02, 0, 0, r() < .15 ? .2 : 0) }); else if (r() < .3) o.push({ m: 'bone', g: at(skullGeo(.1), x + .1, .21 + y * .48, .05) }), x += .15; x += w + .006; } return o; },
};
import { furniture } from './props.js';
Object.assign(P, furniture({ at, bev, lathe, skullGeo, longBone, lumpy }), { pillar: h => P.column(h) });
export { P as PROTO };
const beamMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uTime: U.uTime }, vertexShader: 'varying vec2 v;varying vec3 n,e;void main(){v=uv;vec4 p=modelViewMatrix*vec4(position,1.);e=-p.xyz;n=normalMatrix*normal;gl_Position=projectionMatrix*p;}', fragmentShader: 'uniform float uTime;varying vec2 v;varying vec3 n,e;void main(){float f=abs(dot(normalize(n),normalize(e)));float s=.75+.25*sin(v.x*50.+sin(uTime*.3+v.x*13.)*2.);gl_FragColor=vec4(vec3(.42,.62,1.)*pow(f,2.2)*.11*s*smoothstep(0.,.25,v.y),0.);}' });
// Individual candles share the same time uniform, but get different phases from their world positions.
function candleFlame() {
  const m=glow(9,4.6,1.5);
  m.onBeforeCompile=s=>{
    s.uniforms.uTime=U.uTime;
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uTime; varying float vCandleFlicker;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
      vec3 wpC=(modelMatrix*vec4(position,1.)).xyz;
      float cp=wpC.x*8.3+wpC.z*5.9;
      float a=sin(uTime*11.5+cp),b=sin(uTime*17.3+cp*1.7);
      transformed.x+=a*.0024;transformed.z+=b*.002;
      vCandleFlicker=.89+.12*a+.075*b;`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vCandleFlicker;')
      .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=vCandleFlicker;');
  };
  m.customProgramCacheKey=()=> 'hmCandleFlicker';return m;
}
export function buildMaterials(theme) {
  const w = new THREE.Color(...theme.wall), W = (t, o) => surf(t, { world: 1, wall: w, themeLook: theme.look || 0, ...o }); U.uWet.value = theme.wet;
  return { wall: W('wall', { pom: .034 }), floor: W('floor', { pom: .026, wet: 1, contact: 1 }), cobble: W('cobble', { pom: .034, wet: 1, contact: 1 }), ceil: W('vault', { pom: .02 }), rib: W('drum', {}), drum: W('drum', { pom: .012 }), trim: W('carved', {}), stone: W('carved', {}), wood: surf('wood', { archFinish: 'ARCH_WOOD' }), iron: surf('corroded', { color: 0xc8c0b8, archFinish: 'ARCH_IRON' }), bone: surf('bone', {}), branch: surf('branch', { color: 0xc99a72 }), rag: surf('hessian', { color: 0x5a4836 }), clay: surf('carved', { color: 0xc98a62 }), char: surf('carved', { color: 0x30241c, glow: 0xff4a10, glowI: .25 }),
    bronze: surf('corroded', { color: 0xc0a478, metal: .65, archFinish: 'ARCH_BRONZE' }), seal: surf('steel', { color: 0x9f7952, metal: .68, glow: 0xc4591d, glowI: .10, soft: 1 }), sealDark: W('carved', { color: 0x685043 }), wax: surf('bone', { color: 0xfff0d0, glow: 0xff9a40, glowI: .4 }), cloth: surf('linen', { color: 0x8a2f28 }), banner: surf('banner', { torn: 1, bannerMotion: 1, side: THREE.DoubleSide }), sigil: surf('steel', { color: 0xffb85a, metal: 1 }), leather: surf('leather'), gold: surf('steel', { color: 0xffb648, metal: 1 }), cflame: candleFlame(), root: surf('wood', { color: 0x9a8a78, archFinish: 'ARCH_WOOD' }), water: W('floor', { water: 1 }), blade: surf('steel', { metal: 1, color: 0xcfd4d8 }), hole: new THREE.MeshBasicMaterial({ color: 0x030202 }), sky: glow(.5, .78, 1.3), beam: beamMat(), web: surf('cloth', { color: 0xf4f0e8, web: 1, side: THREE.DoubleSide }), fungus: surf('bone', { color: 0xa8d8d0, glow: theme.fungus, glowI: 1.5, soft: 1 }) };
}
const shell = side => new THREE.MeshBasicMaterial({ colorWrite: false, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }); export const SHELL = [shell(THREE.FrontSide), shell(THREE.DoubleSide)];
export function solid3(l) { // positions only, shared corners welded
  let n = 0; for (const g of l) n += g.attributes.position.count; const ix = new Uint32Array(n); let cap = 1 << 15; while (cap < n * 2) cap <<= 1; const tab = new Int32Array(cap).fill(-1), out = new Float32Array(n * 3), key = new Int32Array(out.buffer); let c = 0, o = 0;
  for (const g of l) { const a = g.attributes.position.array, b = new Int32Array(a.buffer, a.byteOffset, a.length); for (let i = 0; i < a.length; i += 3) { const x = b[i], y = b[i + 1], z = b[i + 2]; let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)); h = (h ^ h >>> 15) & cap - 1; for (;;) { const t = tab[h]; if (t < 0) { tab[h] = c; key[c * 3] = x; key[c * 3 + 1] = y; key[c * 3 + 2] = z; ix[o++] = c++; break; } if (key[t * 3] === x && key[t * 3 + 1] === y && key[t * 3 + 2] === z) { ix[o++] = t; break; } h = h + 1 & cap - 1; } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out.slice(0, c * 3), 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.index.onUpload(freed); g.computeBoundingSphere(); return g; }
export function freed() { this.array = null; } // the graphics card has its own copy
// ---- generation ---------------------------------------------------------------
export function generate(seed, depth, planOnly = false) {
  const r = rng(seed * 7919 + depth * 104729), d2 = rng(seed * 31 + depth * 977), ri = (a, b) => a + (r() * (b - a + 1) | 0), th = THEMES[(depth - 1) % 3], boss = depth % 3 === 0;
  const H = new Float32Array(N * N), room = new Int8Array(N * N).fill(-1), rooms = [], id = (x, z) => z * N + x;
  const put = (w, d) => { for (let t = 0; t < 60; t++) { const x = ri(2, N - w - 3), z = ri(2, N - d - 3); if (rooms.every(o => x > o.x + o.w + 1 || o.x > x + w + 1 || z > o.z + o.d + 1 || o.z > z + d + 1)) { rooms.push({ x, z, w, d, cx: x + (w >> 1), cz: z + (d >> 1), h: w * d > 28 ? 6.4 : w * d > 18 ? 5.7 : 4.9, i: rooms.length }); return; } } };
  if (boss) { put(9, 9); rooms[0].h = 8.2; } { const bag = shuffle([...PIECES], r);
    // Keep the other two draws unique and their relative order stable.
    if (depth === 1) bag.unshift(...bag.splice(bag.findIndex(p => p.name === 'The Cistern'), 1));
    if (depth === 1) bag.splice(1,0,WORKS);
    for (let i = 0; i < (boss ? 2 : 3); i++) { const q = pieceGrid(bag[i], r), n = rooms.length; put(q.m[0].length, q.m.length); if (rooms.length > n) Object.assign(rooms[n], { piece: bag[i], grid: q, h: depth === 1 && i === 0 ? 10.8 : bag[i].h || 6.6, belfry: depth === 1 && i === 0 }); } } for (let i = 0; i < 40 && rooms.length < 12; i++) put(ri(3, 7), ri(3, 7));
  for (const o of rooms) for (let z = o.z; z < o.z + o.d; z++) for (let x = o.x; x < o.x + o.w; x++) { H[id(x, z)] = o.h; room[id(x, z)] = o.i; }
  const link = (a, b) => { let x = a.cx, z = a.cz; const f = r() < .5, dig = () => { if (!H[id(x, z)]) H[id(x, z)] = 3.4; }; const gx = () => { while (x !== b.cx) { x += Math.sign(b.cx - x); dig(); } }, gz = () => { while (z !== b.cz) { z += Math.sign(b.cz - z); dig(); } }; f ? (gx(), gz()) : (gz(), gx()); };
  const D = (a, b) => Math.abs(a.cx - b.cx) + Math.abs(a.cz - b.cz), inn = [rooms[0]], rest = rooms.slice(1);
  while (rest.length) { let B = [1e9]; for (const a of inn) for (const b of rest) { const d = D(a, b); if (d < B[0]) B = [d, a, b]; } link(B[1], B[2]); inn.push(B[2]); rest.splice(rest.indexOf(B[2]), 1); }
  for (let i = 0; i < 3; i++) { const a = rooms[ri(0, rooms.length - 1)], b = [...rooms].sort((p, q) => D(a, p) - D(a, q))[2]; if (b && a !== b) link(a, b); }
  const shut = new Set(), isOpen = (x, z) => x >= 0 && z >= 0 && x < N && z < N && H[id(x, z)] > 0, open = (x, z) => isOpen(x, z) && !shut.has(id(x, z)), F = new Field(N, open);
  const flow = (sx, sz) => { const d = new Int16Array(N * N).fill(-1), q = [id(sx, sz)]; d[q[0]] = 0; for (let k = 0; k < q.length; k++) { const c = q[k], x = c % N, z = c / N | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (open(x + a, z + b) && d[id(x + a, z + b)] < 0 && F.pass(x + a, z + b, x, z, true)) { d[id(x + a, z + b)] = d[c] + 1; q.push(id(x + a, z + b)); } } return d; };
  let start, exit; if (boss) { exit = rooms[0]; const f = flow(exit.cx, exit.cz); start = rooms.slice(1).filter(o => !o.piece).sort((a, b) => f[id(b.cx, b.cz)] - f[id(a.cx, a.cz)])[0]; } else { let f = flow(rooms[0].cx, rooms[0].cz); start = rooms.filter(o => !o.piece).sort((a, b) => f[id(b.cx, b.cz)] - f[id(a.cx, a.cz)])[0]; f = flow(start.cx, start.cz); exit = rooms.filter(o => !o.piece && o !== start).sort((a, b) => f[id(b.cx, b.cz)] - f[id(a.cx, a.cz)])[0]; }
  start.type = 'start'; exit.type = boss ? 'boss' : 'exit'; const free = shuffle(rooms.filter(o => !o.type && !o.piece), r), kinds = ['shrine', 'treasure', 'crypt', 'store', 'library', 'hall', 'crypt', 'store', 'hall', 'treasure']; free.forEach((o, i) => o.type = kinds[i % kinds.length]);
  const plan = { N, H, room, rooms, isOpen, id, r, depth }; shape(plan, F);
  for (const o of rooms) o.belfry = !!(o.belfry && o.type === 'set' && o.piece);
  const hid = secrets({ N, H, room, rooms, id, r, F }); for (const q of hid) shut.add(q.c);
  if (planOnly) return { H, room, rooms, start, exit, open, isOpen, id, F, shut, secrets: hid, boss, fixed: plan.fixed };
  // level ground with nothing special on it, checked a little way round the point
  const plain = (x, z, m = .7) => { for (const [a, b] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]]) { const X = (x + a) / C | 0, Z = (z + b) / C | 0; if (isOpen(X, Z) && (F.k[id(X, Z)] !== '.' || F.o[id(X, Z)] !== ' ')) return false; } return true; }, fy = (x, z) => F.at(x, z);
  // ---- build
  const mats = buildMaterials(th), group = new THREE.Group(), chunks = new Map(), solids = [], lights = [], flames = [], breakables = [], chests = [], spawns = [], tall = [], hung = [], drips = [], decor = [];
  const ck = (x, z) => { const k = (x / C / CH | 0) + ',' + (z / C / CH | 0); let c = chunks.get(k); if (!c) chunks.set(k, c = { b: {}, inst: {}, cx: x / C / CH | 0, cz: z / C / CH | 0, objs: [] }); return c; };
  const quad = (m, x, z, a, b, c, d, n, uv) => { const q = ck(x, z).b[m] ||= { p: [], n: [], u: [], g: [] }; for (const [v, t] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) { q.p.push(...v); q.n.push(...n); q.u.push(...uv[t]); } };
  const pc = {}, add = (parts, x, y, z, ry = 0, s = 1) => { const m = new M4().compose(new V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), ry), new V3(s, s, s)); for (const { m: k, g } of parts) (ck(x, z).b[k] ||= { p: [], n: [], u: [], g: [] }).g.push(g.clone().applyMatrix4(m)); };
  const pr = (k, ...a) => pc[k + a.filter(v => typeof v !== 'function')] ||= proto(P[k](...a)); const solid = (x, z, rad, tallv) => { solids.push({ x, z, r: rad }); if (tallv) tall.push([x, z, rad]); };
  // Keep cage and its chain together under a ceiling-mounted pivot. The collision map is untouched.
  const hangCage=(x,low,z,n,ry)=>{
    const len=n*.062+1.27, root=new THREE.Group(), body=new THREE.Group();
    root.position.set(x,low+len,z);body.rotation.y=ry;root.add(body);
    for(const {m,g} of pr('cage',n)){
      const mesh=new THREE.Mesh(g.clone().translate(0,-len,0),mats[m]);
      mesh.castShadow=mesh.receiveShadow=true;body.add(mesh);
    }
    ck(x,z).objs.push(root);decor.push({root,x,z,low,len,phase:x*.34+z*.57,ax:0,az:0,vx:0,vz:0});
  };
  const light = (x, y, z, k = 1, c = th.torch, rad = 12) => lights.push({ x, y, z, c, k, r: rad });
  const inst = (k, x, z, ry, s = 1) => { const c = ck(x, z); (c.inst[k] ||= []).push({ x, z, ry, s, k }); };
  const kitV = { ck, add, pr, proto, at, bev, quad, light, isOpen, shaft: shaftGeo }, vaults = new Vaults(kitV);
  const blocked = new Set(), dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const h = H[id(x, z)]; if (!h) continue; const tk = F.k[id(x, z)], flat = tk === '.', fl = tk === '1' ? .9 : tk === '2' ? 1.8 : 0, x0 = x * C, z0 = z * C, x1 = x0 + C, z1 = z0 + C, mx = x0 + 1.5, mz = z0 + 1.5, rm = room[id(x, z)], t = 1 / 3;
    const fm = rm < 0 ? 'cobble' : 'floor'; if (flat || tk === 'm') quad(fm, mx, mz, [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], [0, 1, 0], [[x0 * t, z1 * t], [x1 * t, z1 * t], [x1 * t, z0 * t], [x0 * t, z0 * t]]);
    if (rm < 0) vaults.passage(x, z, h);
    dirs.forEach(([dx, dz], k) => { const nh = isOpen(x + dx, z + dz) ? H[id(x + dx, z + dz)] : 0, sec = nh && (shut.has(id(x + dx, z + dz)) || shut.has(id(x, z))); if (nh >= h) return; const y0 = nh, wx = mx + dx * 1.5, wz = mz + dz * 1.5, tx = dz, tz = -dx; // wall faces inwards
      const a = [wx - tx * -1.5, y0, wz - tz * -1.5], b = [wx + tx * -1.5, y0, wz + tz * -1.5], c = [b[0], h, b[2]], d = [a[0], h, a[2]], ua = (dx ? a[2] : a[0]) * t, ub = (dx ? b[2] : b[0]) * t;
      const n = [-dx, 0, -dz], e1 = new V3(...b).sub(new V3(...a)), e2 = new V3(...c).sub(new V3(...a)), ok = e1.cross(e2).dot(new V3(...n)) > 0; const A = [a, b, c, d], UU = [[ua, y0 * t], [ub, y0 * t], [ub, h * t], [ua, h * t]]; if (!ok) { A.reverse(); UU.reverse(); } quad('wall', mx, mz, ...A, n, UU);
      const ry = Math.atan2(-dx, -dz); if (!nh) { 
        if (d2() < .13) add(proto(P.roots(d2, h)), mx + dx * 1.49, 0, mz + dz * 1.49, ry); const lvl = flat && F.o[id(x, z)] === ' '; if (d2() < .09 && lvl) { const q = [mx + dx * .95 + tx * (d2() - .5), mz + dz * .95 + tz * (d2() - .5)]; add(proto(P.blocks(d2)), q[0], 0, q[1], ry, .8); } else if (d2() < .1 && lvl) { const q = [mx + dx * 1.2 + tx * (d2() - .5) * 2, mz + dz * 1.2 + tz * (d2() - .5) * 2], f = new THREE.Color(th.fungus); add(proto(P.fungus(d2)), q[0], .0, q[1], d2() * 6, 1.3); light(q[0] - dx * .3, .4, q[1] - dz * .3, .11, [f.r * 1.4, f.g * 1.4, f.b * 1.4], 4.5); }
        if (flat || fl) add(pr('skirt'), mx + dx * 1.5, fl, mz + dz * 1.5, ry); }
      else if (!sec) { add(pr('arch', nh), wx + dx * .02, 0, wz + dz * .02, ry); for (const s of [-1, 1]) solids.push({ x: wx + tx * s * 1.32, z: wz + tz * s * 1.32, r: .24 }); } });
    if (rm < 0 && r() < .2 && flat && F.o[id(x, z)] === ' ') { add(proto(P.rubble(r)), mx + (r() - .5) * 2, 0, mz + (r() - .5) * 2, r() * 6, .8); }
    if (r() < .06 && !'bC'.includes(F.o[id(x, z)])) { const v = r(), low = 1.25 + v * 1.7; hung.push({ low, rm, x: mx + r() - .5, z: mz + r() - .5, h, ry: r() * 3 }); }
  }
  const walls = o => { const l = []; for (let x = o.x; x < o.x + o.w; x++) { if (!isOpen(x, o.z - 1)) l.push([x * C + 1.5, o.z * C, 0, 1]); if (!isOpen(x, o.z + o.d)) l.push([x * C + 1.5, (o.z + o.d) * C, 0, -1]); } for (let z = o.z; z < o.z + o.d; z++) { if (!isOpen(o.x - 1, z)) l.push([o.x * C, z * C + 1.5, 1, 0]); if (!isOpen(o.x + o.w, z)) l.push([(o.x + o.w) * C, z * C + 1.5, -1, 0]); } return l; };
  const torch = (x, y, z, nx, nz) => { add(pr('sconce'), x, y, z, Math.atan2(nx, nz)); flames.push([x + nx * .3, y + .42, z + nz * .3, 1]); light(x + nx * .55, y + .45, z + nz * .55, 1); };
  const furnish = o => { for (let z = o.z; z < o.z + o.d; z++) for (let x = o.x; x < o.x + o.w; x++) { const c = id(x, z), k = F.o[c], X = x * C + 1.5, Z = z * C + 1.5, y = F.at(X, Z); if (k === ' ') continue;
      if (k === 'o') { const hh = o.vy(X, Z) + .05 - y, g = pr('pillar', +hh.toFixed(2)); add(g, X, y, Z); solid(X, Z, .52, 1); }
      if (k === 'T') { add(pr('brazier'), X, y, Z); flames.push([X, y + 1.42, Z, 1.6]); light(X, y + 1.75, Z, 1.15); solid(X, Z, .42); }
      if (k === 'A') { add(pr('altar'), X, y, Z); for (const q of [-.8, 0, .8]) solid(X + q, Z, .6); light(X, y + 1.7, Z, .65, [.45, .7, 1], 10); o.altar = { x: X, z: Z }; }
      if (k === 'C') { chests.push({ x: X, z: Z, y, bell: o.belfry, ry: r() * 6 }); solid(X, Z, .45); add(pr('candles'), X + .95, y, Z + .5); light(X + .9, y + .5, Z + .5, .2, [1, .55, .22], 5); }
      if (k === 'S') { add(pr('tomb'), X, y, Z); for (const q of [-.8, 0, .8]) solid(X, Z + q, .52); }
      if (k === 'r') { add(proto(P.blocks(d2)), X, y, Z, d2() * 6, 1.1); solid(X, Z, .8); }
      if (k === 'i') { add(pr('candles'), X, y, Z); light(X, y + .5, Z, .22, [1, .55, .22], 5); }
      const kind = { a: 'archer', c: 'cultist', s: 'skeleton', B: depth > 1 ? 'brute' : 'skeleton', w: 'spider' }[k]; if (kind) spawns.push({ x: X, z: Z, kind, set: 1 }); } };
  let exitPos = null;
  // what stands against the walls and hangs from the vault, by the kind of room
  const FIT = { hall: ['cell', 'cell', 'shackles', 'logs', 'cell'], crypt: ['niche', 'niche', 'shackles', 'niche'], store: ['logs', 'cell', 'shackles'], treasure: ['cell', 'niche'], shrine: ['niche', 'niche'], start: ['cell', 'shackles', 'cell'], exit: ['cell', 'shackles', 'cell'], boss: ['cell', 'niche', 'cell', 'shackles', 'cell', 'niche', 'cell'], set: ['cell', 'shackles', 'niche'] };
  const dress = (o, w, near) => { let l = (FIT[o.type] || []).slice(), n = !l.length ? 0 : Math.min(l.length + (o.w * o.d > 30 ? 2 : 0), Math.ceil(w.length * .55)); for (let i = 0; i < n; i++) { const j = w.findIndex(e => solids.every(s => Math.hypot(s.x - e[0] - e[2] * .3, s.z - e[1] - e[3] * .3) > s.r + 1)); if (j < 0) break; const e = w.splice(j, 1)[0], k = l[i % l.length], p = near(e, 0); add(k === 'cell' ? pr('cell') : pr(k, d2, i % 3), p[0], Math.max(0, fy(...near(e, .4))), p[1], Math.atan2(e[2], e[3])); if (k === 'niche') { solids.push({ x: near(e, .15, .5)[0], z: near(e, .15, .5)[1], r: .4 }, { x: near(e, .15, -.5)[0], z: near(e, .15, -.5)[1], r: .4 }); if (d2() < .7) { const q = near(e, .5, .95); add(pr('candles', 5), q[0], 0, q[1]); light(q[0], .5, q[1], .16, [1, .55, .22], 5); } } if (k === 'logs') for (const s of [-.45, 0, .45]) { const q = near(e, .35, s); solids.push({ x: q[0], z: q[1], r: .38 }); } }
    const cages = { hall: 3, start: 1, exit: 2, store: 1, boss: 6, set: 2, treasure: 1 }[o.type] || 0; for (let i = 0, t = 0; i < cages && t < 30; t++) { const x = (o.x + .5 + d2() * (o.w - 1)) * C, z = (o.z + .5 + d2() * (o.d - 1)) * C, h = o.vy(x, z); if (h < 5 || !plain(x, z, .9) || o.columns.some(c => Math.hypot(c[0] - x, c[1] - z) < 1.1) || vaults.skies.some(c => Math.hypot(c[0] - x, c[1] - z) < 1.8)) continue; const low = Math.min(2.5 + d2() * 1.1, h - 2.1), m = Math.round((h - low - 1.27) / .062); hangCage(x,low,z,m,d2()*6); i++; }
    if (o.type === 'hall' && o.w * o.d >= 16) for (let t = 0; t < 24; t++) { const x = (o.x + .6 + d2() * (o.w - 1.2)) * C, z = (o.z + .6 + d2() * (o.d - 1.2)) * C; if (plain(x, z, 1.3) && solids.every(s => Math.hypot(s.x - x, s.z - z) > s.r + 1.9) && Math.max(Math.abs(x - o.cx * C - 1.5), Math.abs(z - o.cz * C - 1.5)) > 2) { const a = d2() * 6; add(pr('wheel'), x, 0, z, a); for (const s of [-.45, 0, .45]) solids.push({ x: x + Math.cos(a) * s, z: z - Math.sin(a) * s, r: .42 }); break; } } };
  for (const o of rooms) { let w = shuffle(walls(o), r); const X = o.cx * C + 1.5, Z = o.cz * C + 1.5, take = () => w.pop();
    o.mill = o.piece === WORKS;
    vaults.room(o, (x, z) => plain(x, z, .6) && [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([a, b]) => plain(x + a, z + b, .1)) && Math.max(Math.abs(x - X), Math.abs(z - Z)) > 1.2, d2); for (const [x, z] of o.columns) { add(pr('column', +o.spring.toFixed(2)), x, 0, z, 0); solid(x, z, .52, 1); }
    if (o.type === 'exit') { const b = w.findIndex(([x, z]) => Math.abs(x - X) < 2 || Math.abs(z - Z) < 2), e = w.splice(Math.max(0, b), 1)[0]; exitPos = { x: e[0] + e[2] * .7, z: e[1] + e[3] * .7, ry: Math.atan2(e[2], e[3]) }; add(pr('gate'), e[0] + e[2] * .22, 0, e[1] + e[3] * .22, exitPos.ry); for (const s of [-1, 1]) { const bx = e[0] + e[2] * 1.1 + e[3] * s * 1.95, bz = e[1] + e[3] * 1.1 + e[2] * s * 1.95; add(pr('brazier'), bx, 0, bz); flames.push([bx, 1.42, bz, 1.7]); light(bx, 1.75, bz, 1.2); solid(bx, bz, .42); } }
    if (o.type === 'boss') { add(pr('ritualInlay'),X,.0,Z); for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { const bx = X + a * 2.9, bz = Z + b * 2.9; add(pr('brazier'), bx, 0, bz, 0, 1.3); flames.push([bx, 1.85, bz, 2.4]); light(bx, 2.2, bz, 3, th.torch, 18); solid(bx, bz, .55); } }
    for (const [sx, sz, qx, qz] of [[1, 1, o.x, o.z], [-1, 1, o.x + o.w, o.z], [1, -1, o.x, o.z + o.d], [-1, -1, o.x + o.w, o.z + o.d]]) if (d2() < .75) { const m = new M4().makeBasis(new V3(sx, -.12, 0), new V3(0, -.12, sz), new V3(0, 1, 0)); m.setPosition(qx * C + sx * .02, o.spring - .1 - d2() * .4, qz * C + sz * .02); const c = proto(P.web())[0]; (ck(qx * C + sx, qz * C + sz).b.web ||= { p: [], n: [], u: [], g: [] }).g.push(c.g.applyMatrix4(m)); }
    const nT = Math.max(2, Math.round((o.w + o.d) * (o.type === 'boss' ? .3 : o.type === 'set' ? .5 : .36))); const used = []; for (let i = 0; i < w.length && used.length < nT; i++) { const e = w[i]; if (used.every(u => Math.hypot(u[0] - e[0], u[1] - e[1]) > 6.5)) { used.push(e); const q = Math.max(0, fy(e[0] + e[2] * .5, e[1] + e[3] * .5)); torch(e[0], Math.min(2.05 + q, o.h - 1.0), e[1], e[2], e[3]); } } w = w.filter(e => !used.includes(e)); const lofty = w.slice(); w = w.filter(e => plain(e[0] + e[2] * 1.2, e[1] + e[3] * 1.2));
    if (o.mill) {
      furnish(o);
      for(const side of [-1,1])breakables.push({x:X+side*3.86,z:Z+.76,k:'urn',frost:true,r:.34,ry:side*.24,s:1.15,alive:true});
      o.works=tideworks({add,at,bev,proto,pr,solid,mats,group,light,flames},X,Z);
      o.works.urns=breakables.filter(b=>b.frost);
      continue;
    }
    if (o.belfry) o.ledger = chapel({ add, at, bev, proto, pr, light, mats, solid }, X, Z);
    if (o.belfry) bellShrine({ add, at, bev, proto, light, pr, taper, random: rng(seed ^ 1931) }, X, Z);
    if (o.type === 'set' || o.shape) furnish(o); const bn = Math.min(3, w.length >> 2); for (let i = 0; i < bn && o.h > 4; i++) { const e = take(); if (e) add(pr('banner'), e[0] + e[2] * .05, Math.min(o.h - .7, 3.6), e[1] + e[3] * .05, Math.atan2(e[2], e[3])); }
    const near = (e, d, s = 0) => [e[0] + e[2] * d + e[3] * s, e[1] + e[3] * d + e[2] * s];
    if (o.type === 'crypt') for (let x = o.x + 1; x < o.x + o.w - 1; x += 2) for (let z = o.z + 1; z < o.z + o.d - 1; z += 2) { const px = x * C + 1.5, pz = z * C + 1.5; add(pr('tomb'), px, 0, pz, r() < .5 ? 0 : Math.PI); if ((x+z)%4===0) light(px,1.3,pz,.18,[1,.53,.23],4.5); for (const q of [-.8, 0, .8]) solid(px, pz + q, .52); if (r() < .6) { if (d2() < .5) { add(pr('candles'), px + .9, 0, pz - 1.1); light(px + .9, .5, pz - 1.1, .16, [1, .55, .22], 5); } else { add(pr('stand'), px + .95, 0, pz - 1.15, d2() * 6); light(px + .95, 1.6, pz - 1.15, .34, [1, .60, .28], 7); solid(px + .95, pz - 1.15, .16); } } }
    if (o.type === 'shrine') { add(pr('altar'), X, 0, Z); for (const q of [-.8, 0, .8]) solid(X + q, Z, .6); light(X, 1.7, Z, .65, [.45, .7, 1], 10); o.altar = { x: X, z: Z }; }
    if (o.type === 'library') { let k = 0; for (const e of w.slice()) { if (k++ > 6) break; add(proto(P.shelf(r)), ...(([a, b]) => [a, 0, b])(near(e, .28)), Math.atan2(e[2], e[3])); for (const s of [-.45, .45]) solid(...near(e, .28, s), .34); w.splice(w.indexOf(e), 1); } }
    if (o.type === 'treasure' || (o.type === 'boss')) { if (o.type === 'treasure') chests.push({ x: X, z: Z, ry: r() * 6 }), solid(X, Z, .45); add(pr('candles'), X + .9, 0, Z + .5); }
    dress(o, w, near);
    // Add reliefs only to unused wall faces; no new collision or layout randomness.
    // Keep the existing gameplay RNG untouched so saved floor seeds remain consistent.
    const drng = rng(seed * 13829 + depth * 7919 + o.cx * 137 + o.cz * 997);
    const memorialWalls = w.filter(e => plain(e[0]+e[2]*1.2,e[1]+e[3]*1.2) && solids.every(s => Math.hypot(s.x-e[0]-e[2]*.25,s.z-e[1]-e[3]*.25)>s.r+.55));
    const nMem = Math.min(memorialWalls.length, o.w*o.d >= 20 ? 2 : 1);
    for(let i=0;i<nMem;i++){
      const e=memorialWalls.splice(Math.floor(drng()*memorialWalls.length),1)[0];
      const y=Math.min(o.h-.65,1.78+drng()*.23);
      if(y>1.1) add(pr('memorial',(depth-1)%3),e[0]+e[2]*.012,y,e[1]+e[3]*.012,Math.atan2(e[2],e[3]));
    }
    // Art direction uses its own seeded stream and unused wall bays, never adding collisions.
    const storyWalls = memorialWalls.filter(e => plain(...near(e,.35),.12));
    const nStory = Math.min(Math.max(0,storyWalls.length-1), o.type === 'boss' ? 4 : Math.max(1,Math.floor((o.w+o.d)/5)));
    for(let i=0;i<nStory;i++){
      const e=storyWalls.splice(Math.floor(drng()*storyWalls.length),1)[0], a=Math.atan2(e[2],e[3]), q=near(e,.025), base=fy(...near(e,.35));
      if(o.type==='boss'){
        add(pr('wardenPanel'),q[0],Math.min(o.h-1.65,3.0),q[1],a);
        const t=near(e,1.0);light(t[0],2.7,t[1],.26,[1,.40,.15],6);
      }else if(o.type==='crypt'){
        // Reliquary candles mounted high on a narrow shelf, away from walkable space.
        add(pr('candles',4,.0,.25,.075),q[0]+e[2]*.13,1.20+base,q[1]+e[3]*.13,a);
        add(pr('memorial',1),q[0],2.10+base,q[1],a,.78);
        const shelf=proto([{m:'trim',g:at(bev(.68,.105,.30,.02),0,0,.14)}]);add(shelf,q[0],1.16+base,q[1],a);
        const t=near(e,.48);light(t[0],1.46+base,t[1],.10,[1,.56,.26],4);
      }else if(th.look===1 && base===0){
        add(pr('floodOutlet'),q[0],0,q[1],a);
        const t=near(e,.24,(drng()-.5)*.5);drips.push({x:t[0],z:t[1],y:Math.min(o.h-.55,3.25+drng()*.65),floor:0,period:1.8+drng()*2.7,phase:drng()*4});
      }else if(th.look===2 && o.h>3.8){
        add(pr('prisonIron'),q[0],2.72+base,q[1],a);
      }
    }
    // One readable, room-specific vignette on a remaining bare bay; does not add collision.
    // Check floor space and headroom; the ledge is above the player's walking surface.
    const vignetteWalls=storyWalls.filter(e=>plain(...near(e,.40),.20)&&solids.every(s=>Math.hypot(s.x-e[0]-e[2]*.4,s.z-e[1]-e[3]*.4)>s.r+.65));
    if(vignetteWalls.length){
      const e=vignetteWalls[Math.floor(drng()*vignetteWalls.length)],q=near(e,.018),base=fy(...near(e,.40));
      const kind=['boss','crypt','shrine','library'].includes(o.type)?o.type:'supply';
      const y=base+(kind==='boss'?2.28:1.18);
      if(y+.9<o.h&&base>=-.1){
        add(pr('storyVignette',kind),q[0],y,q[1],Math.atan2(e[2],e[3]));
        if(kind==='shrine'){const t=near(e,.48);light(t[0],y+.3,t[1],.18,[1,.56,.26],5);}
      }
    }
    const nb = { store: 11, start: 3, exit: 3, boss: 0 }[o.type] ?? 5; for (let i = 0; i < nb && w.length; i++) { const e = w[i % w.length], k = r() < .42 ? 'barrel' : r() < .5 ? 'crate' : 'urn', p = near(e, .55 + r() * .25, (r() - .5) * 1.7); if (plain(p[0], p[1], .5) && breakables.concat(solids).every(b => Math.hypot(b.x - p[0], b.z - p[1]) > .8)) { const b = { x: p[0], z: p[1], k, r: .38, ry: r() * 6, s: .9 + r() * .2, alive: true }; breakables.push(b); } }
    for (let i = 0; i < 2 + o.w * o.d / 14; i++) { const px = (o.x + .3 + r() * (o.w - .6)) * C, pz = (o.z + .3 + r() * (o.d - .6)) * C; if (plain(px, pz) && solids.every(s => Math.hypot(s.x - px, s.z - pz) > s.r + .5)) add(r() < .55 ? proto(P.rubble(r)) : pr('bones'), px, 0, pz, r() * 6, .8 + r() * .3); }
    if (o !== start && o.type !== 'boss') { const n = o.type === 'set' ? Math.min(2, depth) : Math.max(1, Math.round(o.w * o.d / 12.5 + depth * .35 + r() * .8)); for (let i = 0; i < Math.min(n, 7); i++) { for (let t = 0; t < 20; t++) { const px = (o.x + .4 + r() * (o.w - .8)) * C, pz = (o.z + .4 + r() * (o.d - .8)) * C; if (plain(px, pz, 1) && solids.every(s => Math.hypot(s.x - px, s.z - pz) > s.r + .6) && spawns.every(s => Math.hypot(s.x - px, s.z - pz) > 1.5)) { spawns.push({ x: px, z: pz, kind: (q => q < .17 ? 'spider' : q < .31 ? 'archer' : q < .47 ? 'cultist' : q < .47 + (depth > 1 ? .09 : .03) ? 'brute' : 'skeleton')(r()) }); break; } } } }
  }
  if (boss) spawns.push({ x: exit.cx * C + 1.5, z: exit.cz * C + 1.5, kind: 'boss' }); else { const f = flow(start.cx, start.cz), c = spawns.filter(s => s.kind === 'skeleton').sort((a, b) => f[id(b.x / C | 0, b.z / C | 0)] - f[id(a.x / C | 0, a.z / C | 0)]); const s = c[Math.min(c.length - 1, 2 + (r() * 3 | 0))] || spawns[0]; s.kind = 'keeper'; }
  // corridor torches
  let last = []; for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (open(x, z) && room[id(x, z)] < 0) { const e = dirs.find(([a, b]) => !isOpen(x + a, z + b)); if (e && F.o[id(x, z)] === ' ' && last.every(q => Math.hypot(q[0] - x, q[1] - z) > 4.2)) { last.push([x, z]); torch(x * C + 1.5 + e[0] * 1.5, 2.0, z * C + 1.5 + e[1] * 1.5, -e[0], -e[1]); } }
  // archers like a view: send some up to the galleries
  for (const q of spawns) if (q.kind === 'archer' && !q.set) { const o = rooms[room[id(q.x / C | 0, q.z / C | 0)]]; if (!o?.shape) continue; for (let z = o.z; z < o.z + o.d; z++) for (let x = o.x; x < o.x + o.w; x++) { const X = x * C + 1.5, Z = z * C + 1.5; if ('12'.includes(F.k[id(x, z)]) && spawns.every(s => Math.hypot(s.x - X, s.z - Z) > 1.6)) { q.x = X; q.z = Z; } } }
  // behind the false walls: a chest, candles, and whoever was walled in
  // The seventh fare. Local +Z faces the passage. Keep decorative randomness
  // separate so revisiting a saved seed never moves loot or monsters.
  for(const [index,s] of hid.entries()){
    const rand=rng(s.c*537+depth*199),yaw=Math.atan2(-s.a,-s.b),pi=Math.PI;
    const ossuary=(index+depth)%2===0;
    s.title=ossuary?'The Nameless Choir':'The Ferryman’s Toll';
    s.inscription=ossuary?'“Six names on the stone. At low tide I still hear seven voices.”':
      '“I counted six coins in the boat. The seventh was under my tongue.”';
    const pieces=[];
    const part=(m,g,...args)=>pieces.push({m,g:at(g,...args),s:.56});
    const block=(m,w,h,d,x,y,z,tilt=0)=>part(m,bev(w,h,d,Math.min(.028,w*.15,h*.15,d*.15)),x,y,z,0,0,tilt);
    const install=(x,z)=>{add(proto(pieces.splice(0)),x,0,z,yaw);};
    // Pitted threshold, iron dogs and paired bronze notches remain after breach.
    for(const side of [-1,1]){
      for(let j=0;j<6;j++){
        block(j%3?'wall':'trim',.21+rand()*.07,.4,.22,side*1.36,.21+j*.414,.05,side*(rand()-.5)*.04);
        if(j===2||j===4)block('bronze',.18,.046,.05,side*1.36,.21+j*.414,.174);
      }
      for(let j=0;j<8;j++)part('cobble',lumpy(.035+rand()*.06,0,j),side*(1.06+rand()*.36),.03,.19+rand()*.29);
    }
    block('trim',2.46,.15,.19,0,2.51,.045);
    for(let i=-3;i<=3;i++)block(i===0?'sigil':'bronze',.075,.075,.035,i*.19,2.51,.15,pi/4);
    install(s.px-s.a*.015,s.pz-s.b*.015);
    // Recessed memorial with a stone arch and a hammered bronze inscription.
    for(const side of [-1,1]){
      for(let j=0;j<4;j++)block(j===0?'trim':'drum',.32,.42,.32,side*1.22,.21+j*.43,.12);
      block('trim',.5,.15,.46,side*1.22,1.75,.12);
      block('stone',.5,.19,.52,side*1.22,.1,.15);
    }
    for(let i=0;i<15;i++){
      const t=pi*(i+.5)/15;
      block(i===7?'trim':i%2?'stone':'sealDark',.247,i===7?.43:.29,.33,1.2*Math.cos(t),1.78+1.2*Math.sin(t),.105,t-pi/2);
    }
    block('sealDark',1.89,1.49,.16,0,1.18,.08);
    block('bronze',1.63,.51,.065,0,1.05,.18);
    for(let j=0;j<4;j++)for(let i=0;i<23;i++){
      if(rand()<.18)continue;
      block('sealDark',.013,.038+rand()*.033,.009,(i-11)*.062,.906+j*.095,.215,(rand()-.5)*.84);
    }
    for(let i=0;i<7;i++){
      const t=pi*(i+1)/8;
      const x=.8*Math.cos(t),y=1.4+.77*Math.sin(t);
      part('bronze',new THREE.TorusGeometry(.142,.017,7,24),x,y,.21);
      if(ossuary)part('bone',skullGeo(.097),x,y,.245,0,.1*Math.sin(i),0);
      else part(i===3?'sigil':'seal',new THREE.CylinderGeometry(.115,.115,.04,24),x,y,.215,pi/2);
    }
    const x=s.cx+s.a*2.82,z=s.cz+s.b*2.82;
    install(x,z);
    s.plaque={x:x-s.a*.38,z:z-s.b*.38};
    for(const side of [-1,1]){
      const u=x+side*s.b*1.17-s.a*.59,v=z-side*s.a*1.17-s.b*.59;
      add(pr('candles'),u,0,v);
      light(u,.49,v,.53,ossuary?[.33,.65,1]:[1,.50,.17],4);
    }
  }
  for (const s of hid) { chests.push({ x: s.cx, z: s.cz, ry: Math.atan2(-s.a, -s.b), rich: 1 }); solids.push({ x: s.cx, z: s.cz, r: .45 }); add(pr('candles'), s.cx + 1, 0, s.cz + .8); add(pr('bones'), s.cx - 1.1, 0, s.cz - .9, d2() * 6); light(s.cx + .6, 1.0, s.cz + .5, .55, [1, .62, .28], 7); }
  for (const q of hung) { const o = rooms[q.rm]; if (o) q.h = o.vy(q.x, q.z); q.n = Math.max(6, (q.h - q.low) / .085 | 0); }
  const kit = { quad, add, proto, at, bev, d2, H, id, isOpen, N, mats, rooms, ck }; raise(kit, F);
  // meshes. Each chunk also gets one plain copy of everything solid in it: it casts all the shadows in one draw, and it is
  // drawn first, depth only, so the expensive stone shader never runs on a wall that another wall hides
  for (const c of chunks.values()) { c.g = new THREE.Group(); group.add(c.g); const cp = new V3((c.cx + .5) * CH * C, 0, (c.cz + .5) * CH * C); c.pos = cp;
    const cast = [[], []]; for (const k in c.b) { const q = c.b[k], l = q.g; if (q.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.u, 2)); l.push(g); }
      const g = l.length > 1 ? mergeGeometries(l) : l[0]; g.computeBoundingSphere(); if (!['floor', 'cobble', 'ceil', 'rib', 'banner', 'cflame', 'pane', 'sigil', 'seal', 'sealDark', 'web', 'fungus', 'water', 'sky', 'beam', 'hole'].includes(k)) cast[mats[k].side === THREE.DoubleSide ? 1 : 0].push(g); const m = new THREE.Mesh(g, mats[k]); m.receiveShadow = !['cflame', 'sky', 'beam', 'hole'].includes(k); m.matrixAutoUpdate = false; c.g.add(m); l.forEach(x => x !== g && x.dispose()); }
    cast.forEach((l, i) => { if (!l.length) return; const m = new THREE.Mesh(solid3(l), SHELL[i]); m.castShadow = true; m.matrixAutoUpdate = false; m.renderOrder = -10; c.g.add(m); });
    for (const m of c.g.children) for (const n in m.geometry.attributes) m.geometry.attributes[n].onUpload(freed); for(const o of c.objs)c.g.add(o); }
  const bmesh = {}; for (const b of breakables) { (bmesh[b.frost?'frostUrn':b.k] ||= []).push(b); } const insts = [];
  for (const k in bmesh) { const l = bmesh[k]; for (const { m, g } of pr(k)) { const im = new THREE.InstancedMesh(g, mats[m], l.length); im.castShadow = im.receiveShadow = true; im.userData.l = l; insts.push(im); l.forEach((b, i) => { b.m = new M4().compose(new V3(b.x, 0, b.z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), b.ry), new V3(b.s, b.s, b.s)); im.setMatrixAt(i, b.m); }); im.computeBoundingSphere(); group.add(im); } }
  const W = { works: rooms.find(o=>o.works)?.works, seed, depth, th, boss, H, room, rooms, start, exit, exitPos, open, id, flow, mats, group, chunks, solids, lights, flames, breakables, chests, spawns, tall, drips, decor, chains: hung, skies: vaults.skies, insts, F, isOpen, shut, secrets: hid, fy: (x, z) => F.at(x, z) };
  const bk = new Map(); for (const s of solids) { for (let z = (s.z - 1.2) / C | 0; z <= ((s.z + 1.2) / C | 0); z++) for (let x = (s.x - 1.2) / C | 0; x <= ((s.x + 1.2) / C | 0); x++) { const k = id(x, z); bk.has(k) ? bk.get(k).push(s) : bk.set(k, [s]); } } W.bk = bk;
  bake(W); W.traps = new Traps(W, F, kit); return W;
}
const shaftGeo = (top, s = 1.5) => { const g = new THREE.CylinderGeometry(s * .9, s * 1.4, top - .6, 28, 1, true).translate(0, (top - .6) / 2 + .6, 0); g.userData.raw = true; return g.toNonIndexed(); };
P.skirt = () => [{ m: 'trim', s: 1 / 3, g: at(bev(3.02, .3, .16, .04), 0, .13, .06) }];
P.stone = i => [{ m: 'trim', g: at(bev([.42, .55, .68, .8][i], .345, .2, .022), 0, 0, 0) }];
P.pilaster = h => [{ m: 'drum', g: at(bev(.62, h, .34, .05), 0, h / 2, .12), s: 1 / 3 }, { m: 'trim', g: at(bev(.82, .34, .52, .05), 0, .17, .16) }, { m: 'trim', g: at(bev(.72, .14, .44, .04), 0, .41, .14) }, { m: 'trim', g: at(bev(.72, .12, .44, .04), 0, h - .42, .14) }, { m: 'trim', g: at(bev(.8, .16, .52, .05), 0, h - .26, .16) }, { m: 'trim', g: at(bev(.92, .18, .62, .05), 0, h - .07, .18) }];
P.corbel = () => [{ m: 'trim', g: lathe([[0, -.75], [.06, -.72], [.12, -.6], [.14, -.5], [.24, -.3], [.27, -.22], [.36, -.1], [.38, .02], [.34, .06], [0, .08]], 20) }];
P.knot = () => [{ m: 'trim', g: lathe([[0, -.42], [.08, -.40], [.12, -.34], [.2, -.32], [.26, -.25], [.25, -.18], [.31, -.12], [.31, .05], [0, .06]], 20) }];
P.column = h => { const n = 1 / TILE.drum, shaft = lathe([[.47, .5], [.462, h * .5], [.45, h - .62]], 30); return [{ m: 'drum', g: wrap(shaft, 2.6 / 1, n) }, { m: 'trim', g: at(bev(1.34, .24, 1.34, .05), 0, .1, 0) }, { m: 'trim', g: lathe([[.66, .2], [.68, .24], [.67, .31], [.60, .35], [.58, .39], [.61, .43], [.59, .49], [.50, .53], [.46, .56]], 30) }, { m: 'trim', g: lathe([[.44, h - .72], [.50, h - .70], [.52, h - .65], [.49, h - .60], [.47, h - .57], [.52, h - .42], [.62, h - .26], [.67, h - .2], [.66, h - .15]], 30) }, { m: 'trim', g: at(bev(1.42, .2, 1.42, .05), 0, h - .07, 0) }]; };
P.beam = l => [{ m: 'wood', g: at(bev(.26, .32, l, .025), 0, 0, 0), s: .6 }];
// ---- light bake: soft-shadowed torchlight on a floor-plan grid -------------------
export function bake(W) {
  const occ = new Uint8Array(G * G), sc = LT / C; for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) occ[z * G + x] = W.open(x / LT | 0, z / LT | 0) ? 0 : 1; W.wallOcc = occ.slice();
  for (const [x, z, r] of W.tall) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const gx = (x * sc | 0) + i, gz = (z * sc | 0) + j; if (Math.hypot((gx + .5) / sc - x, (gz + .5) / sc - z) < r * .85) occ[gz * G + gx] = 1; } W.occ = occ;
  const L = new Float32Array(G * G * 3), Pm = new Float32Array(G * G * 4), dir = new Float32Array(G * G * 3), S = 5;
  const vis = (x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, n = Math.max(Math.abs(dx), Math.abs(dz)) * 1.4 | 0; for (let i = 1; i < n; i++) { const t = i / n; if (occ[(z0 + dz * t | 0) * G + (x0 + dx * t | 0)]) return 0; } return 1; };
  for (const l of W.lights) { const R = l.r * sc, lx = l.x * sc, lz = l.z * sc; for (let z = Math.max(0, lz - R | 0); z < Math.min(G, lz + R); z++) for (let x = Math.max(0, lx - R | 0); x < Math.min(G, lx + R); x++) { const o = z * G + x; if (W.wallOcc[o]) continue; const dx = (x + .5 - lx) / sc, dz = (z + .5 - lz) / sc, d2 = dx * dx + dz * dz + (l.y - 1.5) ** 2; if (d2 > l.r * l.r) continue;
    let v = 0; for (let s = 0; s < S; s++) { const a = s * 1.2566, q = .45; v += vis(x + .5, z + .5, lx + Math.cos(a) * q, lz + Math.sin(a) * q); } if (!v) continue; v /= S; const f = 1 - (d2 / (l.r * l.r)) ** 2, e = v * f * f * l.k * 46 / (d2 + .5), w = e * (l.c[0] + l.c[1] + l.c[2]); L[o * 3] += e * l.c[0]; L[o * 3 + 1] += e * l.c[1]; L[o * 3 + 2] += e * l.c[2];
    const w2 = w * w; Pm[o * 4] += l.x * w2; Pm[o * 4 + 1] += l.y * w2; Pm[o * 4 + 2] += l.z * w2; Pm[o * 4 + 3] += w2; const q = w / Math.sqrt(d2 + .01); dir[o * 3] += (l.x - (x + .5) / sc) * q; dir[o * 3 + 1] += (l.y - 1.5) * q; dir[o * 3 + 2] += (l.z - (z + .5) / sc) * q; } }
  if (W.moon) { const { d, c } = W.moon, fl = Math.hypot(d.x, d.z), m = c[0] + c[1] + c[2]; for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) { const o = z * G + x, px = (x + .5) / sc, pz = (z + .5) / sc; let v = 1; if (!W.wallOcc[o]) for (let t = .4; t < 9; t += .4) { const X = (px + d.x / fl * t) * sc | 0, Z = (pz + d.z / fl * t) * sc | 0; if (X < 0 || Z < 0 || X >= G || Z >= G) break; if (W.wallOcc[Z * G + X] && 1.2 + t * d.y / fl < 6.6) { v = 0; break; } } if (!v) continue;
    for (let k = 0; k < 3; k++) L[o * 3 + k] += c[k]; const w2 = m * m; Pm[o * 4] += (px + d.x * 24) * w2; Pm[o * 4 + 1] += (1 + d.y * 24) * w2; Pm[o * 4 + 2] += (pz + d.z * 24) * w2; Pm[o * 4 + 3] += w2; dir[o * 3] += d.x * m; dir[o * 3 + 1] += d.y * m; dir[o * 3 + 2] += d.z * m; } }
  const hf = THREE.DataUtils.toHalfFloat, a = new Uint16Array(G * G * 4), b = new Uint16Array(G * G * 4), c = new Uint16Array(G * G * 4);
  // bounce: diffuse the light through open space at a quarter of the resolution
  const q = G / 4, s4 = new Uint8Array(q * q); let A = new Float32Array(q * q * 3), B = new Float32Array(q * q * 3); for (let z = 0; z < q; z++) for (let x = 0; x < q; x++) { const o = (z * 4 + 2) * G + x * 4 + 2; s4[z * q + x] = W.wallOcc[o]; for (let k = 0; k < 3; k++) { let v = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) v += Math.min(L[((z * 4 + j) * G + x * 4 + i) * 3 + k], 20); A[(z * q + x) * 3 + k] = v / 16; } } const src = A.slice(), acc = new Float32Array(A.length);
  for (let it = 0; it < 26; it++) { for (let z = 1; z < q - 1; z++) for (let x = 1; x < q - 1; x++) { const o = z * q + x; if (s4[o]) continue; for (let k = 0; k < 3; k++) { let v = 0; for (const n of [o - 1, o + 1, o - q, o + q]) v += s4[n] ? A[o * 3 + k] * .8 : A[n * 3 + k]; B[o * 3 + k] = v / 4 * .97; } } [A, B] = [B, A]; for (let i = 0; i < acc.length; i++) acc[i] += A[i] / 26; }
  const samp = (x, z, k) => { x = (x + .5) / 4 - .5; z = (z + .5) / 4 - .5; const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j; let v = 0, w = 0; for (const [p, r, t] of [[0, 0, (1 - f) * (1 - g)], [1, 0, f * (1 - g)], [0, 1, (1 - f) * g], [1, 1, f * g]]) { const X = i + p, Z = j + r; if (X < 0 || Z < 0 || X >= q || Z >= q || s4[Z * q + X]) continue; v += acc[(Z * q + X) * 3 + k] * t; w += t; } return w > .01 ? v / w : 0; };
  const am = W.th.amb, fl = (i, o, n) => { for (let k = 0; k < 4; k++) { a[i * 4 + k] = a[n * 4 + k]; b[i * 4 + k] = b[n * 4 + k]; if (k < 3) c[i * 4 + k] = c[n * 4 + k]; } };
  for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) { const o = z * G + x, w = L[o * 3] + L[o * 3 + 1] + L[o * 3 + 2]; for (let k = 0; k < 3; k++) { a[o * 4 + k] = hf(L[o * 3 + k]); c[o * 4 + k] = hf(W.wallOcc[o] ? W.moon ? am[k] * 1.6 : 0 : am[k] * 1.6 + samp(x, z, k) * .24); } const pw = Pm[o * 4 + 3]; if (pw > 0) for (let k = 0; k < 3; k++) b[o * 4 + k] = hf(Pm[o * 4 + k] / pw); else { b[o * 4] = hf((x + .5) / sc); b[o * 4 + 1] = hf(2.4); b[o * 4 + 2] = hf((z + .5) / sc); }
    a[o * 4 + 3] = hf(w > 0 ? Math.hypot(dir[o * 3], dir[o * 3 + 1], dir[o * 3 + 2]) / w : 1); let op = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Z = z + j; if (X >= 0 && Z >= 0 && X < G && Z < G && !occ[Z * G + X]) op++; } c[o * 4 + 3] = hf(op / 25); }
  const done = W.wallOcc.slice(); for (let p = 0; p < 2; p++) { const pend = []; for (let z = 1; z < G - 1; z++) for (let x = 1; x < G - 1; x++) { const o = z * G + x; if (!done[o]) continue; for (const n of [o - 1, o + 1, o - G, o + G, o - G - 1, o - G + 1, o + G - 1, o + G + 1]) if (!done[n]) { fl(o, 0, n); pend.push(o); break; } } pend.forEach(o => done[o] = 0); }
  const T = d => { const t = new THREE.DataTexture(d, G, G, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }; W.lm = [T(a), T(b), T(c)]; W.lit = L;
}
// World-space cosmetic impulses: banners take the same local gust, cages swing around their top attachment.
export function disturbDecor(W,x,y,z,r,strength,dx=0,dz=0){
  if(!W || !(r>0))return 0;
  U.uDraft.value.set(x,z,Math.min(1.8,strength),U.uTime.value);
  let count=0;
  for(const q of W.decor||[]){
    const d=Math.hypot(q.x-x,Math.max(0,q.low-y,y-(q.low+q.len)),q.z-z);
    if(d>=r)continue;
    let a=dx,b=dz;if(Math.hypot(a,b)<.001){a=q.x-x;b=q.z-z;}
    const l=Math.hypot(a,b)||1,k=Math.min(.44,strength*.16)*(1-d/r);
    q.vx=Math.max(-.55,Math.min(.55,q.vx-b/l*k));q.vz=Math.max(-.55,Math.min(.55,q.vz+a/l*k));count++;
  }
  return count;
}
export function swayDecor(W,dt,time,eye,wind){
  if(!W?.decor || !(dt>0))return;
  const step=Math.min(dt,.05);
  for(const q of W.decor){
    const d=Math.hypot(q.x-eye.x,q.z-eye.z),near=!!wind&&d<2.5;
    const w=Math.sqrt(9.8/Math.max(1,q.len*.74)),a=Math.sin(time*.73+q.phase)*.018,b=Math.sin(time*.61+q.phase*1.7)*.022;
    const force=near?Math.max(0,1-d/2.5)*.018:0;
    q.vx+=( (a-q.ax)*w*w-(wind?.vz||0)*force )*step;
    q.vz+=( (b-q.az)*w*w+(wind?.vx||0)*force )*step;
    const drag=Math.exp(-step*.95);
    q.vx*=drag;q.vz*=drag;
    const ax=q.ax+q.vx*step,az=q.az+q.vz*step;
    q.ax=Math.max(-.14,Math.min(.14,ax));q.az=Math.max(-.14,Math.min(.14,az));
    if(ax!==q.ax)q.vx*= -.2;if(az!==q.az)q.vz*= -.2;
    q.root.rotation.x=q.ax;q.root.rotation.z=q.az;
  }
}
export function activate(W) { U.uDraft.value.set(0,0,0,-100); U.uL0.value = W.lm[0]; U.uL1.value = W.lm[1]; U.uL2.value = W.lm[2]; U.uGI.value = 1 / (N * C); }
export function emptyOut(W) { W.group.traverse(o => o.geometry?.dispose()); W.lm.forEach(t => t.dispose()); W.group.clear(); W.chunks.clear(); }
export function dispose(W) { Object.values(W.mats).forEach(m => m.dispose()); }
// chunk visibility: rays through the floor plan mark what can possibly be seen
export function cull(W, px, pz) { const seen = W.seen ||= new Uint8Array(N * N); seen.fill(0); for (let i = 0; i < 360; i++) { const a = i / 360 * Math.PI * 2, dx = Math.cos(a) * .7, dz = Math.sin(a) * .7; let x = px, z = pz; for (let s = 0; s < 75; s++) { x += dx; z += dz; const cx = x / C | 0, cz = z / C | 0; if (!W.open(cx, cz)) break; seen[cz * N + cx] = 1; } }
  const v = new Set(); for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) if (seen[z * N + x]) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v.add(((x + i) / CH | 0) + ',' + ((z + j) / CH | 0)); for (const [k, c] of W.chunks) c.g.visible = v.has(k); W.near = v; stock(W); }
// only the barrels, crates and urns near you are sent to the card
const NIL = new M4().makeScale(0, 0, 0);
export function stock(W, force) { for (const im of W.insts) { const l = im.userData.l, on = l.filter(b => b.alive && W.near.has((b.x / C / CH | 0) + ',' + (b.z / C / CH | 0))), s = on.map(b => l.indexOf(b)).join(); if (s === im.userData.s && !force) continue; im.userData.s = s; if (on.length) on.forEach((b, i) => im.setMatrixAt(i, b.m)); else im.setMatrixAt(0, NIL); im.count = Math.max(1, on.length); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); } }
export function los(W, x0, z0, x1, z1) { if (W.F?.any) { const a = W.fy(x0, z0) + 1.5, b = W.fy(x1, z1) + 1.5, q = Math.hypot(x1 - x0, z1 - z0) / .4 | 0; for (let i = 1; i < q; i++) if (W.fy(x0 + (x1 - x0) * i / q, z0 + (z1 - z0) * i / q) > a + (b - a) * i / q) return false; } const d = Math.hypot(x1 - x0, z1 - z0), n = d / .3 | 0; for (let i = 1; i < n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (W.occ[(z * LT / C | 0) * G + (x * LT / C | 0)]) return false; } return true; }
export function collide(W, p, r, y = 0, shy = false) { // circle against walls and ledges, then round obstacles. shy: also keeps clear of pits
  const F = W.F; for (let k = 0; k < 2; k++) { const cx = p.x / C | 0, cz = p.z / C | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = cx + i, Z = cz + j; if (!W.open(X, Z)) { nudge(p, r, X * C - .1, Z * C - .1, X * C + C + .1, Z * C + C + .1); continue; } if (!F.any) continue;
      for (const q of F.rects(X, Z)) { const [x0, z0, x1, z1, t] = q; if (p.x < x0 - r || p.x > x1 + r || p.z < z0 - r || p.z > z1 + r) continue; const e = .03, hx = Math.max(x0 + e, Math.min(p.x, x1 - e)), hz = Math.max(z0 + e, Math.min(p.z, z1 - e)), h = t ?? F.at(hx, hz); if (h > y + .5 || (shy && h < -1.5 && y > -.5)) nudge(p, h > y + .5 ? r * .8 : .16, x0, z0, x1, z1); } }
    for (const s of W.bk.get((p.z / C | 0) * N + (p.x / C | 0)) || []) push(p, r, s); } for (const b of W.breakables) if (b.alive && Math.abs(b.x - p.x) < 1.5 && Math.abs((b.y || 0) - y) < .8) push(p, r, b); }
function nudge(p, r, x0, z0, x1, z1) { const qx = Math.max(x0, Math.min(p.x, x1)), qz = Math.max(z0, Math.min(p.z, z1)), dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz); if (d < r && d > 1e-5) { p.x = qx + dx / d * r; p.z = qz + dz / d * r; } else if (d <= 1e-5) { const l = [p.x - x0, x1 - p.x, p.z - z0, z1 - p.z], m = l.indexOf(Math.min(...l)); if (l[m] < 1) { if (m === 0) p.x = x0 - r; else if (m === 1) p.x = x1 + r; else if (m === 2) p.z = z0 - r; else p.z = z1 + r; } } }
function push(p, r, s) { const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), m = r + s.r; if (d < m && d > 1e-5) { p.x = s.x + dx / d * m; p.z = s.z + dz / d * m; } }
