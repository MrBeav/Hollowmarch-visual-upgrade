// Swords. Five shapes, five makes. Origin is the middle of the grip, blade along +y, cutting edge toward +x.
import * as THREE from 'three';
import { surf, EXT } from './materials.js';
import { GEAR } from './assets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const V3 = THREE.Vector3, at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s) => g.applyMatrix4(new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), s || new V3(1, 1, 1)));
const flat = g => { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); return g; };
// sweep a cross-section along the blade. sec(t) -> list of [x, z] going round; every section has the same count
function sweep(ts, ys, sec, curve = () => 0) { const S = ts.map(sec), n = S[0].length, P = [], UVs = [], quad = (a, b, c, d, u) => { for (const [q, k] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) { P.push(...q); UVs.push(...u[k]); } };
  let per = 0; const pl = S[0].map((p, i) => { const q = S[0][(i + 1) % n], o = per; per += Math.hypot(q[0] - p[0], q[1] - p[1]); return o; });
  const pt = (i, k) => [S[i][k][0] + curve(ts[i]), ys[i], S[i][k][1]]; for (let i = 0; i < ts.length - 1; i++) for (let k = 0; k < n; k++) { const l = (k + 1) % n, u0 = pl[k] * 4, u1 = (l ? pl[l] : per) * 4; quad(pt(i, k), pt(i, l), pt(i + 1, l), pt(i + 1, k), [[u0, ys[i] * 4], [u1, ys[i] * 4], [u1, ys[i + 1] * 4], [u0, ys[i + 1] * 4]]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UVs, 2)); g.computeVertexNormals();
  // smooth along the length only: average each strip's normals with the next segment
  const N = g.attributes.normal, st = n * 6; for (let i = 0; i < ts.length - 2; i++) for (let k = 0; k < n; k++) { const a = i * st + k * 6, b = a + st, v = new V3(N.getX(a), N.getY(a), N.getZ(a)), w = new V3(N.getX(b), N.getY(b), N.getZ(b)); if (v.dot(w) < .5) continue; v.add(w).normalize(); for (const j of [2, 4, 5]) N.setXYZ(a + j, v.x, v.y, v.z); for (const j of [0, 1, 3]) N.setXYZ(b + j, v.x, v.y, v.z); }
  g.userData.raw = true; return g; }
const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
function blade({ L, y0, w, th, tip = .16, ful = 0, single = false, curve, nicks = 0, seed = 1 }) { // returns body, bevels and fuller as separate pieces
  const N = 64, ts = [...Array(N + 1)].map((_, i) => 1 - (1 - i / N) ** 1.25), ys = ts.map(t => y0 + t * L), r = i => { const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5; return s - Math.floor(s); }, nk = [...Array(nicks)].map((_, i) => [.12 + .8 * r(i), .003 + .006 * r(i + 40), r(i + 80) < .5 ? -1 : 1]);
  const nick = (t, s) => { let d = 0; for (const [p, k, q] of nk) if (q === s || single) d = Math.max(d, k * Math.max(0, 1 - Math.abs(t - p) * L / .007)); return d; };
  const H = t => { const e = ss(1, 1 - tip, t); return Math.max(.0006, w(t) * .5 * (e ** .75)); }, Z = t => Math.max(.0004, th * .5 * (1 - .45 * t) * (.25 + .75 * ss(1, 1 - tip * .8, t))), F = t => ful * (1 - ss(.52, .66, t));
  const bev = .42, body = [], c = curve;
  const half = (s) => { const X = t => H(t) * s, back = single && s < 0; return { out: t => X(t) - s * nick(t, s), in: t => back ? X(t) : X(t) * (1 - bev), back }; }; const R = half(1), Lf = half(-1);
  const fw = t => Math.min(H(t) * .42, .010) * (F(t) > 1e-4 ? 1 : .6), fd = t => Math.min(F(t), Z(t) * .72), cx = t => single ? -H(t) * .45 : 0;
  // flats with the hollow down the middle, both faces
  const face = (z) => sweepFace(ts, ys, t => { const a = Lf.in(t), b = R.in(t), m = cx(t), f = fw(t), q = Z(t); return [[a, q * z], [m - f, q * z], [m - f * .62, (q - fd(t)) * z], [m + f * .62, (q - fd(t)) * z], [m + f, q * z], [b, q * z]]; }, z, c); const flats = [face(1), face(-1)];
  const edge = []; for (const h of [R, Lf]) { const s = h === R ? 1 : -1; if (h.back) edge.push(sweepFace(ts, ys, t => [[h.in(t), Z(t)], [h.in(t), -Z(t)]], -1, c)); else for (const z of [1, -1]) edge.push(sweepFace(ts, ys, t => s * z > 0 ? [[h.in(t), Z(t) * z], [h.out(t), 0]] : [[h.out(t), 0], [h.in(t), Z(t) * z]], s * z > 0 ? 1 * z : z, c, s)); }
  return { flat: mergeGeometries(flats.map(f => f.side)), ful: mergeGeometries(flats.map(f => f.mid)), edge: mergeGeometries(edge.map(e => e.side)) }; }
// an open strip swept along the blade; the middle segment is the fuller
function sweepFace(ts, ys, sec, dir, curve = () => 0) { const S = ts.map(sec), n = S[0].length, mk = ks => { const P = [], T = []; for (const k of ks) for (let i = 0; i < ts.length - 1; i++) { const p = (j, q) => new V3(S[j][q][0] + curve(ts[j]), ys[j], S[j][q][1]), a = p(i, k), b = p(i, k + 1), c = p(i + 1, k + 1), d = p(i + 1, k), tri = dir > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]; for (const v of tri) { P.push(v.x, v.y, v.z); T.push(v.x * 4 + v.z * 4, v.y * 4); } }
    if (!P.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.computeVertexNormals(); const N = g.attributes.normal, m = ts.length - 1; ks.forEach((_, s) => { for (let i = 0; i < m - 1; i++) { const a = (s * m + i) * 6, b = a + 6, v = new V3(N.getX(a), N.getY(a), N.getZ(a)), w = new V3(N.getX(b), N.getY(b), N.getZ(b)); if (v.dot(w) < .6) continue; v.add(w).normalize(); const up = dir > 0 ? [2, 4, 5] : [1, 4, 5], lo = dir > 0 ? [0, 1, 3] : [0, 2, 3]; for (const j of up) N.setXYZ(a + j, v.x, v.y, v.z); for (const j of lo) N.setXYZ(b + j, v.x, v.y, v.z); } }); g.userData.raw = true; return g; };
  return n > 2 ? { side: mk([0, 4]), mid: mk([1, 2, 3]) } : { side: mk([0]) }; }
const lathe = (p, n = 28) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), n), oval = g => g.scale(1.12, 1, .86);
// bar with a square-ish section along a path, thicker or thinner along the way
function bar(path, r, n = 26, seg = 8) { const c = new THREE.CatmullRomCurve3(path.map(p => new V3(...p))), g = new THREE.TubeGeometry(c, n, 1, seg), P = g.attributes.position, v = new V3(), q = new V3(); for (let i = 0; i <= n; i++) { c.getPointAt(i / n, q); const [a, b] = r(i / n); for (let j = 0; j <= seg; j++) { const k = i * (seg + 1) + j; v.fromBufferAttribute(P, k).sub(q); v.multiplyScalar(a); v.z *= b / a; P.setXYZ(k, q.x + v.x, q.y + v.y, q.z + v.z); } }
  const caps = [0, 1].map(e => { c.getPointAt(e, q); const [a, b] = r(e); return at(new THREE.SphereGeometry(1, 10, 8), q.x, q.y, q.z, 0, 0, 0, new V3(a * .98, a * .98, b * .98)); }); return mergeGeometries([g, ...caps].map(flatN)); }
const flatN = g => { g = g.index ? g.toNonIndexed() : g; return g; };
function grip(len, r = .0128, turns = 15) {
  // A real overlapping spiral of leather, with a narrow recessed seam in each turn.
  const g = new THREE.CylinderGeometry(1,1,len,40,Math.max(112,turns*12)),P=g.attributes.position;
  for(let i=0;i<P.count;i++){
    const x=P.getX(i),y=P.getY(i),z=P.getZ(i),a=Math.atan2(z,x),k=y/len+.5;
    const turn=k*turns+a/(2*Math.PI), seam=turn-Math.floor(turn);
    const overlap=ss(0,.11,seam)*(1-ss(.77,1,seam));
    const worn=.00016*Math.sin(a*9+turn*2.7)*Math.sin(a*4-turn*5.3);
    const q=r*(1+.09*Math.sin(k*Math.PI))+.0010*overlap+worn;
    const l=Math.hypot(x,z)||1;
    if(l>.01){P.setX(i,x/l*q*1.1*Math.min(1,l));P.setZ(i,z/l*q*.9*Math.min(1,l));}
  }
  g.computeVertexNormals();
  // The cylinder's unwrap preserves leather grain round the grip instead of
  // projecting it independently over each triangle.
  g.userData.raw=true;
  return g;
}
const wire = (len, r, turns, w = .0007) => { const p = []; for (let i = 0; i <= turns * 14; i++) { const k = i / (turns * 14), a = k * turns * 6.283; p.push(new V3(Math.cos(a) * r * 1.12, (k - .5) * len, Math.sin(a) * r * .92)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), turns * 16, w, 5); };
// small angular marks cut down the fuller
function runes(y0, y1, x, z, n, seed) { const o = []; for (let i = 0; i < n; i++) { const y = y0 + (y1 - y0) * (i + .5) / n, h = (y1 - y0) / n * .62, r = k => { const s = Math.sin(i * 91.7 + k * 47.3 + seed) * 9999; return s - Math.floor(s); }; for (const s of [1, -1]) { const ln = (ax, ay, bx, by) => { const l = Math.hypot(bx - ax, by - ay); o.push(at(new THREE.BoxGeometry(.0014, l, .0005), x + (ax + bx) / 2 * s, y + (ay + by) / 2, z * s, 0, 0, -Math.atan2((bx - ax) * s, by - ay))); }; ln(0, -h / 2, 0, h / 2); const w = .0056; ln(0, h * (.5 - r(1) * .3), w, h * (.2 - r(1) * .3)); if (r(2) > .35) ln(0, -h * (.1 + r(2) * .2), w * (r(3) > .5 ? 1 : -1), h * (.12 - r(3) * .3)); if (r(4) > .55) ln(-w * .8, h * .3, 0, h * .05); } } return mergeGeometries(o.map(flatN)); }
export const SHAPES = ['Longsword', 'Falchion', 'War Blade', 'Estoc', 'Bastard Sword'], MAKES = ['Notched', 'Grave-cold', 'Oathbound', 'Cinder-wrought', 'Royal'];
// what each shape is: reach for the trail, grip thickness and geometry
export function swordGeo(shape, make, seed = 1) { const o = [], a = (m, g) => { const q = g.userData.raw; g = flatN(g); if (q) g.userData.raw = true; o.push({ m, g }); }, plain = make === 0, rich = make >= 2; let tip = 0, gy = .052;
  const put = (B, k = {}) => { a('blade', B.flat); a('fuller', B.ful); a('edge', B.edge); }, nk = plain ? 9 : 0;
  if (shape === 0) { const L = .80, y0 = gy + .008; put(blade({ L, y0, w: t => .050 - .016 * t, th: .0052, tip: .15, ful: .0014, nicks: nk, seed })); tip = y0 + L; if (make === 1 || make === 4) a('rune', runes(y0 + .05, y0 + .40, 0, .0017, 11, seed));
    a('guard', bar([[-.098, gy + .012, 0], [-.05, gy + .002, 0], [0, gy, 0], [.05, gy + .002, 0], [.098, gy + .012, 0]], t => { const e = Math.abs(t - .5) * 2; return [.0062 + .0035 * e ** 4, .0072 + .003 * e ** 4]; })); a('guard', at(new THREE.BoxGeometry(.036, .02, .018), 0, gy, 0)); a('grip', grip(.098)); if (rich || make === 1) a('wire', wire(.09, .0146, 9)); for (const y of [-.049, .043]) a('trim', oval(at(new THREE.TorusGeometry(.0138, .0022, 8, 28), 0, y, 0, 1.571)));
    a('pommel', at(lathe([[0, -.009], [.016, -.009], [.0215, -.006], [.0235, 0], [.0215, .006], [.016, .009], [0, .009]], 36), 0, -.075, 0, 1.571)); a('trim', at(new THREE.TorusGeometry(.0145, .0018, 8, 32), 0, -.075, .0092)); a('trim', at(new THREE.TorusGeometry(.0145, .0018, 8, 32), 0, -.075, -.0092)); a('gem', at(new THREE.SphereGeometry(.0105, 18, 12), 0, -.075, .0075, 0, 0, 0, new V3(1, 1, .5))); a('gem', at(new THREE.SphereGeometry(.0105, 18, 12), 0, -.075, -.0075, 0, 0, 0, new V3(1, 1, .5))); a('pommel', at(new THREE.CylinderGeometry(.009, .012, .012, 16), 0, -.052, 0)); }
  if (shape === 1) { const L = .70, y0 = gy + .006; put(blade({ L, y0, w: t => .044 + .036 * ss(.15, .82, t), th: .0058, tip: .17, ful: .0011, single: true, curve: t => -.045 * t * t + .010 * t, nicks: nk, seed })); tip = y0 + L * .97; if (make === 1 || make === 4) a('rune', runes(y0 + .05, y0 + .32, -.012, .0022, 9, seed));
    a('guard', bar([[-.070, gy + .03, 0], [-.052, gy + .010, 0], [0, gy, 0], [.052, gy - .008, 0], [.074, gy - .03, 0]], t => [.0065 + .004 * Math.abs(t - .5) * 2, .008])); a('guard', at(new THREE.BoxGeometry(.044, .018, .02), 0, gy, 0)); for (const s of [1, -1]) a('guard', at(new THREE.CylinderGeometry(.013, .017, .004, 20), 0, gy + .004, s * .0095, 1.571)); a('grip', grip(.10, .0132, 9)); if (rich) a('wire', wire(.092, .015, 6)); a('trim', oval(at(new THREE.TorusGeometry(.0145, .0025, 8, 28), 0, .044, 0, 1.571)));
    a('pommel', bar([[-.004, -.05, 0], [-.002, -.062, 0], [.008, -.074, 0], [.026, -.078, 0]], t => [.0135 - .005 * t, .0125 - .004 * t], 20, 12)); a('gem', at(new THREE.SphereGeometry(.0068, 14, 10), .006, -.069, .011)); a('gem', at(new THREE.SphereGeometry(.0068, 14, 10), .006, -.069, -.011)); }
  if (shape === 2) { const L = .74, y0 = gy + .012; put(blade({ L, y0, w: t => .062 - .012 * ss(0, .3, t) + .040 * ss(.3, .74, t), th: .0076, tip: .24, ful: .0019, nicks: nk + (plain ? 4 : 0), seed })); tip = y0 + L; if (make === 1 || make === 4) a('rune', runes(y0 + .06, y0 + .38, 0, .0021, 9, seed));
    const q = new THREE.Shape(); q.moveTo(-.066, -.012); q.lineTo(-.075, .004); q.lineTo(-.06, .016); q.lineTo(-.03, .012); q.lineTo(0, .034); q.lineTo(.03, .012); q.lineTo(.06, .016); q.lineTo(.075, .004); q.lineTo(.066, -.012); q.lineTo(0, -.008); a('guard', at(new THREE.ExtrudeGeometry(q, { depth: .016, bevelEnabled: true, bevelSize: .0025, bevelThickness: .003, bevelSegments: 3 }), 0, gy, -.008)); for (const s of [1, -1]) for (const x of [-.045, .045]) a('trim', at(new THREE.SphereGeometry(.0055, 14, 10), x, gy + .002, s * .0105, 0, 0, 0, new V3(1, 1, .6)));
    a('gem', at(new THREE.OctahedronGeometry(.009, 1), 0, gy + .008, .0105, 0, 0, 0, new V3(.8, 1.3, .6))); a('gem', at(new THREE.OctahedronGeometry(.009, 1), 0, gy + .008, -.0105, 0, 0, 0, new V3(.8, 1.3, .6))); a('grip', grip(.108, .0138, 7)); for (const y of [-.054, .044, -.005]) a('trim', oval(at(new THREE.TorusGeometry(.0152, .0026, 8, 28), 0, y, 0, 1.571))); a('pommel', at(new THREE.TorusGeometry(.0165, .0058, 12, 32), 0, -.078, 0)); a('pommel', at(new THREE.CylinderGeometry(.0115, .0135, .014, 18), 0, -.058, 0)); }
  if (shape === 3) { for (const p of GEAR.estoc) { const g = p.g.clone().scale(.74, .74, .74); g.translate(0, -.045, 0); g.userData.raw = true; a('scan', g); } tip = .91; if (make === 1 || make === 4) a('rune', runes(.14, .42, 0, .0042, 9, seed)); }
  if (shape === 4) { const L = .93, y0 = gy + .010; put(blade({ L, y0, w: t => .054 - .024 * t, th: .0062, tip: .13, ful: .0017, nicks: nk, seed })); tip = y0 + L; if (make === 1 || make === 4) a('rune', runes(y0 + .09, y0 + .5, 0, .0018, 13, seed));
    a('guard', bar([[-.118, gy + .026, 0], [-.07, gy + .004, 0], [0, gy, 0], [.07, gy + .004, 0], [.118, gy + .026, 0]], t => { const e = Math.abs(t - .5) * 2; return [.0066 + .001 * e, .0078 - .001 * e]; }, 34)); for (const s of [1, -1]) { a('trim', at(new THREE.SphereGeometry(.0105, 16, 12), s * .119, gy + .027, 0)); a('guard', at(new THREE.TorusGeometry(.021, .0034, 10, 30, 3.1416), 0, gy - .002, s * .004, 1.571, 0, 0)); } a('guard', at(new THREE.BoxGeometry(.04, .024, .02), 0, gy, 0)); a('grip', at(grip(.17, .0130, 21), 0, -.036, 0)); a('trim', oval(at(new THREE.TorusGeometry(.0148, .0026, 8, 28), 0, -.04, 0, 1.571))); if (rich || make === 1) a('wire', at(wire(.075, .0147, 8), 0, .004, 0));
    a('pommel', oval(at(lathe([[0, .030], [.0105, .030], [.012, .022], [.0165, .006], [.0195, -.006], [.0185, -.014], [.012, -.020], [.006, -.022], [.005, -.027], [0, -.028]], 30), 0, -.148, 0))); a('gem', at(new THREE.SphereGeometry(.0068, 14, 10), 0, -.153, .0155)); a('gem', at(new THREE.SphereGeometry(.0068, 14, 10), 0, -.153, -.0155)); }
  // Paired swept quillons frame the stone on both sides of the tang.
  if(shape!==3){
    const span=[.094,.068,.071,0,.109][shape];
    for(const face of [-1,1]){
      const z=face*.014;
      a('gilt',at(new THREE.TorusGeometry(.013,.0024,8,36),0,gy,z));
      a('jewel',at(new THREE.OctahedronGeometry(.0118,1),0,gy,z,0,0,0,new V3(1,1,.62)));
      for(const side of [-1,1]){
        const x=span*side, rise=shape===1?-.027*side:shape===4?.026:.011;
        a('gilt',bar([[0,gy+.012,z],[x*.32,gy+.024,z*.68],[x*.72,gy+rise+.016,z*.52],[x,gy+rise,0]],
          t=>[.002+.002*t,.002+.003*t],24,10));
        a('gilt',bar([[side*.013,gy,z],[x*.44,gy+rise*.4,z*.72],[x,gy+rise,0]],()=>[.0016,.0016]));
        if(shape===0||shape===4){
          const h=shape===4?.0035:.003;
          a('gilt',bar([[side*.017,gy+.015,z*.69],[side*.014,gy+.045,face*h],[side*.012,gy+.105,face*h],[side*.006,gy+.158,face*h*.84]],
            t=>[.0016-.0012*t,.001],28));
        }
      }
    }
  }
  // Small forged collars and peened rivets make the guard-to-blade connection
  // read as assembled metalwork. Keep the scanned estoc untouched.
  if(shape!==3){
    const widths=[.034,.040,.044,0,.036], cw=widths[shape];
    const top=shape===2?gy+.019:gy+.010;
    for(const side of [-1,1]){
      a('trim',at(new THREE.BoxGeometry(cw,.0035,.0015),0,top,side*.0105));
      for(const x of [-cw*.29,cw*.29])
        a('guard',at(new THREE.SphereGeometry(.0027,12,8),x,top-.004,side*.0107,0,0,0,new V3(1,1,.43)));
    }
  }
  if (make === 2 && shape !== 3) { for (const s of [1, -1]) a('cloth', ribbon(s, gy)); a('seal', at(lathe([[0, .003], [.008, .003], [.0105, .001], [.011, -.001], [0, -.002]], 18), .012, gy - .008, .012, 1.571)); }
  return { parts: o, tip, base: gy + .02, grip: shape === 3 ? .0165 : .0135 }; }
function ribbon(s, gy) { const N = 18, P = [], T = [], pt = (i, k) => { const t = i / N; return [.018 + .012 * Math.sin(t * 5 + s) + s * .004 + k * .011 * (1 - .2 * t), gy - .01 - t * (.15 + s * .03), .013 + .01 * Math.sin(t * 7 + s * 2) + t * .012 + k * .004 * Math.sin(t * 9)]; }; for (let i = 0; i < N; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { P.push(...pt(i + b, a)); T.push(a * .1, (i + b) * .06); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.computeVertexNormals(); g.userData.raw = true; return g; }
const cache = {};
function mats(make, vm) { const key = make + (vm ? 'v' : ''); if (cache[key]) return cache[key]; const o = vm ? { vm: 1 } : {}, st = (c, k = {}) => surf('steel', { metal: 1, color: c, ...k, ...o }), D = { side: THREE.DoubleSide }, gem = (c, e, i) => surf('steel', { plain: .07, metal: .6, color: c, glow: e, glowI: i, soft: 1, ...o }), pol = (c, k = {}) => st(c, { clean: 1, ...k }), glow = (r, g, b) => { const m = new THREE.MeshBasicMaterial({ toneMapped: false }); m.color.setRGB(r, g, b, THREE.LinearSRGBColorSpace); return m; }, lea = c => surf('leather', { color: c, ...o });
  const tint = c => { const m = surf('g_antique_estoc', { ...o }); m.color.set(c); return m; }, scan = Object.keys(EXT).find(k => k.includes('estoc')), sc = c => { const m = surf(scan, { ...o }); m.color.set(c); return m; };
  const M = [
    { blade: surf('corroded', { color: 0xe6d8c8, ...o, ...D }), fuller: surf('rust', { color: 0x8a7462, ...o, ...D }), edge: st(0x9a948c, D), guard: surf('corroded', o), pommel: surf('corroded', o), trim: surf('rust', o), grip: lea(0x6e5a48), wire: surf('rust', o), gem: surf('corroded', o), rune: st(0x888888), scan: sc(0x9c8a78) },
    { blade: pol(0xa9c6d6, D), fuller: pol(0x49606e, D), edge: pol(0xe6f6ff, D), guard: pol(0x5c6c78), pommel: pol(0x5c6c78), trim: pol(0xb8d4e2), grip: lea(0x34424e), wire: pol(0xb8d4e2), gem: gem(0x0a3040, 0x2fd0ff, 1.5), rune: glow(.25, 1.5, 2.4), scan: sc(0x9cc4dc) },
    { blade: pol(0xd8d4cc, D), fuller: pol(0xffc05a, D), edge: pol(0xffffff, D), guard: pol(0xe0a040), pommel: pol(0xe0a040), trim: pol(0xffc860), grip: lea(0x8a3a26), wire: pol(0xffc860), gem: gem(0x06103a, 0x1838c0, .35), rune: pol(0xffc860), scan: sc(0xffdca0), cloth: surf('linen', { color: 0xa02418, ...o, ...D }), seal: surf('steel', { plain: .32, color: 0x8a0c0a, ...o }) },
    { blade: surf('carved', { color: 0x4a403c, ...o, ...D }), fuller: surf('carved', { color: 0x181210, glow: 0xff5a10, glowI: 1.5, ...o, ...D }), edge: st(0x8a6a58, { ...D, glow: 0xff3a08, glowI: .03, soft: 1 }), guard: st(0x3a3434), pommel: st(0x3a3434), trim: surf('corroded', o), grip: lea(0x2a2220), wire: st(0xc06a30), gem: gem(0x401004, 0xff4a08, 1.6), rune: glow(3, .7, .1), scan: sc(0x5c4a44) },
    { blade: pol(0xf2f2f4, D), fuller: pol(0xffc24a, D), edge: pol(0xffffff, D), guard: pol(0xffb93c), pommel: pol(0xffb93c), trim: pol(0xffe09a), grip: lea(0x2c3a7a), wire: pol(0xffd070), gem: gem(0x7a0412, 0xb0061c, .14), rune: pol(0x2a2622), scan: sc(0xffe6b8) }];
  // Only weapon materials opt into the directional steel and leather microfinish.
  // Leave the scanned estoc's supplied maps and glowing cinder fuller intact.
  for(const k of ['blade','edge','fuller'])if(make!==3||k==='edge')M[make][k].defines.BLADE_DETAIL=1;
  M[make].gilt=pol(make===3?0xb05a32:0xe6ad59);
  M[make].jewel=make===0?gem(0x083a38,0x26cdb9,.55):M[make].gem;
  M[make].grip.defines.GRIP_DETAIL=1;
  return cache[key] = M[make]; }
export function parse(name) { let s = SHAPES.findIndex(n => name.endsWith(n)), m = MAKES.findIndex(n => name.startsWith(n)); return [s < 0 ? 0 : s, m < 0 ? 0 : m]; }
const forged = {}; // each sword is built once and shared by every copy of it
function forge(name) { if (forged[name]) return forged[name]; const [s, m] = parse(name), seed = [...name].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) % 97, { parts, tip, base, grip: gr } = swordGeo(s, m, seed), by = {}, geo = {}; for (const p of parts) (by[p.m] ||= []).push(p);
  for (const k in by) { const gs = by[k].map(p => { const q = p.g; for (const n in q.attributes) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n); if (!p.g.userData.raw && k !== 'gem' && k !== 'rune' && k !== 'seal') tri(q); return q; }); geo[k] = mergeGeometries(gs); } return forged[name] = { geo, info: { grip: gr, tip, base, shape: s, make: m } }; }
export function sword(name, vm = false) { const { geo, info } = forge(name), M = mats(info.make, vm), g = new THREE.Group(); for (const k in geo) { const x = new THREE.Mesh(geo[k], M[k] || M.trim); x.castShadow = !vm; x.receiveShadow = false; if (vm) { x.frustumCulled = false; x.renderOrder = -20; } g.add(x); } g.userData = { ...info }; return g; }
// texture coordinates from position, so every fitting has the same grain size
function tri(g) { const P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, k = 5; for (let i = 0; i < P.count; i += 3) { const a = Math.abs(N.getX(i)), b = Math.abs(N.getY(i)), c = Math.abs(N.getZ(i)); for (let j = i; j < i + 3; j++) { const x = P.getX(j) * k, y = P.getY(j) * k, z = P.getZ(j) * k; if (a > b && a > c) T.setXY(j, z, y); else if (b > c) T.setXY(j, x, z); else T.setXY(j, x, y); } } }
