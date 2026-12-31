// Enemies: built bone by bone, one skinned draw per material, animated in code.
import * as THREE from 'three';
import { acting, reach } from './idle.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surf, glow, EXT, U } from './materials.js';
import { GEAR, FOE as HIGH, LOW } from './assets.js';
const gear = (n, s = 1) => GEAR[n].map(p => ({ m: p.m, g: p.g.clone().scale(s, s, s) }));
import { torchParts, boxUV, bev, at, lathe, taper, skullGeo, longBone } from './world.js';
const V3 = THREE.Vector3; let AM; const protoCache = {};
const mats = () => AM ||= { x_bone: surf('x_bone'), x_spider: surf('x_spider'), bristle: surf('cloth', { color: 0x5a4030, side: 2 }), habit: surf('hessian', { color: 0x3d3a40, side: 2 }), shroud: surf('hessian', { color: 0x4c4a4c, side: 2 }), kilt: surf('linen', { color: 0x37302d, side: 2 }), bone: surf('bone'), dark: surf('bone', { color: 0x9a8468 }), iron: surf('corroded', { color: 0xd8d0c8 }), rust: surf('rust'), dread: surf('steel', { metal: 1, color: 0x8a8a92 }), steel: surf('steel', { metal: 1 }), black: surf('steel', { metal: 1, color: 0xc4c0bc }), cloth: surf('linen', { color: 0x40302a, side: 2 }), robe: surf('hessian', { color: 0x6a5c60, side: 2 }), leather: surf('leather', { color: 0x8f8276 }), gold: surf('steel', { color: 0xffb648, metal: 1 }),
  ...Object.fromEntries(Object.keys(EXT).filter(k => k.startsWith('g_')).map(k => [k, surf(k)])),
  eye: glow(7, 1.3, .05), eyeSpi: glow(3.2, .28, .06), eyeKey: glow(6, 3, .15), eyeCold: glow(.5, 3, 7), wood: surf('wood'), chitin: surf('carved', { color: 0x5a463c }), hair: surf('cloth', { color: 0x3a2c24 }), mark: surf('carved', { color: 0xb0301c }), void: new THREE.MeshBasicMaterial({ color: 0x020202 }) };
export { mats as actorMats };
// Bounded, deterministic finishes shared across enemies and both LODs.
// Keep the sculpted meshes, scanned maps, eye colours and base actor materials intact.
const enemyFinishes = {
  x_bone: ['x_bone', 'BONE'], bone: ['bone', 'BONE'], dark: ['bone', 'BONE'],
  iron: ['corroded', 'ARMOR'], rust: ['rust', 'ARMOR'], dread: ['steel', 'ARMOR'],
  steel: ['steel', 'ARMOR'], black: ['steel', 'ARMOR'], gold: ['steel', 'ARMOR'],
  habit: ['hessian', 'CLOTH'], shroud: ['hessian', 'CLOTH'], kilt: ['linen', 'CLOTH'],
  cloth: ['linen', 'CLOTH'], robe: ['hessian', 'CLOTH'], leather: ['leather', 'CLOTH'],
  x_spider: ['x_spider', 'CHITIN'], chitin: ['carved', 'CHITIN'], bristle: ['cloth', 'CLOTH'], wood: ['wood', 'GEAR']
};
const enemyPalettes = [
  [1, 1, 1], [1.06, .98, .89], [.90, .96, 1.04], [.91, .85, .79],
  [.94, .97, 1.04] // Orrun: cold, aged plate against warmer torchlight
];
const enemyMaterialCache = enemyPalettes.map(() => new Map());
function enemyMaterial(key, variant, M) {
  const def = enemyFinishes[key] || (key.startsWith('g_') && EXT[key] ? [key, 'GEAR'] : null); if (!def) return M[key];
  const cache = enemyMaterialCache[variant]; if (cache.has(key)) return cache.get(key);
  const base = M[key], rgb = enemyPalettes[variant], color = base.color.clone();
  if (def[1] !== 'GEAR' && key !== 'bristle') { color.r *= rgb[0]; color.g *= rgb[1]; color.b *= rgb[2]; }
  const mat = surf(def[0], { color, side: base.side, metal: base.metalness,
    enemyFinish: 'ENEMY_' + def[1], enemySeed: variant + 1 });
  cache.set(key, mat); return mat;
}
// bones: name -> [parent, x, y, z] in model space
const HB = { hips: [null, 0, .95, 0], chest: ['hips', 0, 1.12, 0], head: ['chest', 0, 1.58, .02], uR: ['chest', -.21, 1.46, 0], lR: ['uR', -.23, 1.17, 0], uL: ['chest', .21, 1.46, 0], lL: ['uL', .23, 1.17, 0], tR: ['hips', -.1, .92, 0], sR: ['tR', -.11, .49, .01], tL: ['hips', .1, .92, 0], sL: ['tL', .11, .49, .01], wpn: ['lR', -.24, .87, .04], shd: ['lL', .25, .98, .05] };
// CB hips: [null, 0, .9, 0], chest: ['hips', 0, 1.1, 0], head: ['chest', 0, 1.55, 0], uR: ['chest', -.2, 1.42, 0], lR: ['uR', -.22, 1.14, .02], uL: ['chest', .2, 1.42, 0], lL: ['uL', .22, 1.14, .02] };
const seg = (a, b, r) => { const d = new V3(...b).sub(new V3(...a)), l = d.length(), g = longBone(l, r); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); g.translate(...a); return g; };
const tube = (pts, r, n = 10, s = 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), n, r, s);
function horn(s) { const c = new THREE.CatmullRomCurve3([[.1, .1, 0], [.22, .17, -.05], [.31, .1, -.1], [.32, -.04, -.06], [.27, -.12, .05], [.24, -.08, .14]].map(p => new V3(p[0] * s, p[1], p[2]))), g = new THREE.TubeGeometry(c, 30, .05, 10), p = g.attributes.position, v = new V3(); for (let i = 0; i <= 30; i++) { const o = c.getPointAt(i / 30), k = (1 - i / 32) * (1 + .1 * Math.sin(i * 2.4)); for (let j = 0; j <= 10; j++) { const q = i * 11 + j; v.fromBufferAttribute(p, q).sub(o).multiplyScalar(k).add(o); p.setXYZ(q, v.x, v.y, v.z); } } g.computeVertexNormals(); return g; }
function humanoid({ armor, helm, horns, weapon = 'sword', shield, hood, rags, eye = 'eye' }) {
  const o = [], a = (b, m, g) => o.push({ b, m, g });
  // skull
  a('head', 'bone', at(skullGeo(.112), 0, 1.685, .02)); a('head', 'bone', at(bev(.12, .035, .11, .012), 0, 1.585, .055)); for (let i = 0; i < 7; i++) { const t = (i - 3) * .3; a('head', 'bone', at(bev(.013, .026, .012, .003), Math.sin(t) * .062, 1.622, .04 + Math.cos(t) * .078)); a('head', 'bone', at(bev(.012, .02, .011, .003), Math.sin(t) * .058, 1.604, .037 + Math.cos(t) * .075)); }
  for (const s of [-1, 1]) { a('head', 'void', at(new THREE.SphereGeometry(.029, 14, 10), s * .040, 1.674, .088, 0, 0, s * .35, new V3(1.08, .78, .9))); a('head', eye, at(new THREE.SphereGeometry(.0072, 8, 6), s * .037, 1.673, .113)); a('head', 'bone', at(new THREE.CapsuleGeometry(.0125, .05, 4, 10), s * .041, 1.703, .099, 0, s * .45, 1.571 + s * .34)); a('head', 'bone', at(new THREE.CapsuleGeometry(.0105, .035, 4, 8), s * .058, 1.645, .082, 0, s * .7, 1.571 - s * .25)); }
  a('head', 'void', at(new THREE.ConeGeometry(.013, .032, 3), 0, 1.638, .102));
  // spine, ribs, pelvis
  for (let i = 0; i < 9; i++) a(i < 3 ? 'hips' : 'chest', 'dark', at(bev(.052 - i * .0015, .034, .055, .01), 0, 1.0 + i * .062, -.055 + Math.sin(i * .5) * .014)); a('head', 'dark', at(bev(.04, .09, .04, .01), 0, 1.57, -.01));
  for (let i = 0; i < 6; i++) { const y = 1.45 - i * .052, w = [.1, .13, .148, .152, .142, .12][i], d = .1; for (const s of [-1, 1]) a('chest', 'bone', tube([[0, y + .03, -.06], [s * w * .8, y + .025, -.075], [s * w, y - .01, .01], [s * w * .7, y - .045, d], [s * .022, y - .05, d + .02]], .0095, 12)); }
  a('chest', 'bone', at(bev(.04, .27, .018, .007), 0, 1.31, .122)); for (const s of [-1, 1]) { a('chest', 'bone', tube([[0, 1.475, .1], [s * .1, 1.5, .08], [s * .21, 1.48, 0]], .012)); a('chest', 'bone', at(bev(.1, .13, .02, .009), s * .11, 1.39, -.095, 0, 0, s * .2)); a('hips', 'bone', at(new THREE.TorusGeometry(.075, .024, 7, 14, 4.6), s * .072, .97, 0, .3, s * .6, s * .8)); }
  // limbs
  for (const [R, s] of [['R', -1], ['L', 1]]) { a('u' + R, 'bone', seg([s * .21, 1.46, 0], [s * .23, 1.18, 0], .017)); a('l' + R, 'bone', seg([s * .222, 1.17, 0], [s * .232, .91, .03], .0115)); a('l' + R, 'bone', seg([s * .245, 1.17, 0], [s * .252, .91, .03], .010)); a('l' + R, 'bone', at(bev(.07, .06, .035, .01), s * .242, .885, .035)); for (let f = 0; f < 4; f++) a('l' + R, 'bone', tube([[s * (.215 + f * .018), .865, .035], [s * (.213 + f * .019), .82, .055], [s * (.215 + f * .018), .805, .025]], .0075, 5, 5));
    a('t' + R, 'bone', seg([s * .1, .93, 0], [s * .11, .51, .01], .022)); a('s' + R, 'bone', seg([s * .108, .49, .01], [s * .11, .08, -.01], .017)); a('s' + R, 'dark', seg([s * .135, .46, 0], [s * .13, .09, -.015], .009)); a('s' + R, 'bone', at(new THREE.SphereGeometry(.03, 8, 6), s * .11, .495, .035)); a('s' + R, 'bone', at(bev(.07, .05, .1, .015), s * .115, .035, -.01)); for (let f = 0; f < 4; f++) a('s' + R, 'bone', at(bev(.015, .02, .11, .005), s * (.09 + f * .017), .018, .085, 0, s * (f - 1.5) * .09)); }
  // torn kilt and belt
  const k = new THREE.CylinderGeometry(.15, .235, .42, 26, 7, true), p = k.attributes.position; for (let i = 0; i < p.count; i++) { const an = Math.atan2(p.getZ(i), p.getX(i)), t = (.21 - p.getY(i)) / .42, f = 1 + .13 * Math.sin(an * 9) * t; p.setXYZ(i, p.getX(i) * f, p.getY(i) - (t > .98 ? .09 * Math.sin(an * 7) + .07 * Math.sin(an * 17) : 0), p.getZ(i) * f * .8); } k.computeVertexNormals(); a('hips', 'cloth', at(k, 0, .80, 0)); a('hips', 'leather', at(new THREE.TorusGeometry(.152, .021, 6, 24), 0, 1.0, 0, 1.57, 0, 0, new V3(1, .8, 1.3))); a('hips', 'iron', at(bev(.075, .06, .02, .008), 0, 1.0, .135));
  const bare = o.length;
  if (helm) { a('head', 'iron', at(new THREE.SphereGeometry(.134, 22, 10, 0, 6.3, 0, 1.55), 0, 1.70, .01, -.08, 0, 0, new V3(.95, 1.05, 1.1))); a('head', 'iron', at(new THREE.TorusGeometry(.131, .012, 6, 26), 0, 1.702, .01, 1.49, 0, 0, new V3(.95, 1.1, 1))); a('head', 'iron', at(bev(.024, .12, .014, .005), 0, 1.665, .149)); a('head', 'iron', at(bev(.02, .05, .3, .006), 0, 1.835, .0)); }
  if (armor) { const m = 'black', c = lathe([[.155, 1.08], [.18, 1.12], [.215, 1.28], [.205, 1.4], [.14, 1.49], [.1, 1.52]], 26); a('chest', m, at(c, 0, 0, .01, 0, 0, 0, new V3(1.02, 1, .82))); a('chest', m, at(bev(.03, .34, .03, .01), 0, 1.29, .178)); for (const [R, s] of [['R', -1], ['L', 1]]) { for (let i = 0; i < 3; i++) a('u' + R, m, at(new THREE.SphereGeometry(.118 - i * .012, 16, 8, 0, 6.3, 0, 1.45), s * (.235 + i * .008), 1.44 - i * .055, 0, 0, 0, s * -.5)); a('u' + R, 'iron', at(new THREE.ConeGeometry(.022, .1, 8), s * .32, 1.56, 0, 0, 0, s * -.6)); a('l' + R, m, lathe([[.045, .93], [.058, 1.0], [.066, 1.12], [.055, 1.14]], 12).translate(s * .238, 0, .012)); a('s' + R, m, lathe([[.05, .1], [.062, .26], [.075, .4], [.062, .49]], 14).translate(s * .117, 0, 0)); a('t' + R, m, at(bev(.15, .24, .02, .01), s * .1, .8, .12, -.12)); }
    for (let i = 0; i < 3; i++) a('hips', m, at(lathe([[.16 + i * .02, 0], [.185 + i * .02, -.075]], 22), 0, 1.06 - i * .055, 0, 0, 0, 0, new V3(1, 1, .82))); }
  if (horns) { for (const s of [-1, 1]) { const g = horn(s); if (s < 0 && g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; g.computeVertexNormals(); } a('head', 'dark', at(g, 0, 1.60, 0, -.15, 0, 0, 1.55)); }
    a('head', 'black', at(new THREE.SphereGeometry(.128, 24, 12, 0, 6.3, 0, 1.35), 0, 1.70, .008, -.12, 0, 0, new V3(.95, 1.02, 1.08))); a('head', 'iron', at(bev(.03, .2, .03, .008), 0, 1.75, .12, -.5)); for (const s of [-1, 1]) { a('head', 'black', at(bev(.03, .15, .1, .01), s * .098, 1.62, .06, 0, 0, s * .12)); for (let i = 0; i < 3; i++) a('chest', 'iron', at(new THREE.ConeGeometry(.026, .16, 8), s * (.17 + i * .07), 1.56 - i * .03, -.02, -.1, 0, s * (-.2 - i * .3))); a('u' + (s < 0 ? 'R' : 'L'), 'black', at(new THREE.SphereGeometry(.16, 20, 10, 0, 6.3, 0, 1.4), s * .27, 1.42, 0, 0, 0, s * -.55)); }
    const cp = new THREE.PlaneGeometry(.62, 1.25, 16, 18), q = cp.attributes.position; for (let i = 0; i < q.count; i++) { const t = .5 - q.getY(i) / 1.25, x = q.getX(i); q.setXYZ(i, x * (.75 + t * .5), q.getY(i) - (t > .98 ? Math.abs(Math.sin(x * 23)) * .16 : 0), -.05 - t * .12 + .035 * Math.sin(x * 26) * t); } cp.computeVertexNormals(); a('chest', 'cloth', at(cp, 0, .88, -.14)); }
  if (hood) { a('head', 'cloth', at(hoodGeo(), 0, 1.675, .012, 0, 0, 0, .98)); a('chest', 'cloth', foldGeo([[.27, 1.26], [.25, 1.36], [.17, 1.47], [.09, 1.55]], 48, .12)); }
  if (rags || hood) { a('chest', 'leather', tube([[-.17, 1.47, .05], [-.05, 1.36, .15], [.09, 1.22, .15], [.17, 1.08, .02], [.1, 1.12, -.12], [-.08, 1.36, -.12], [-.17, 1.47, -.03]], .014, 40, 6)); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) a('l' + (s < 0 ? 'R' : 'L'), 'leather', at(new THREE.TorusGeometry(.027 - i * .001, .0085, 5, 14), s * (.236 + i * .001), 1.1 - i * .026, .006 + i * .003, 1.45, .2 * (i % 2), 0)); a('hips', 'leather', at(bev(.09, .1, .05, .015), .14, .93, .09, 0, .6)); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) a('s' + (s < 0 ? 'R' : 'L'), 'cloth', at(new THREE.TorusGeometry(.036, .011, 5, 14), s * .12, .3 - i * .034, 0, 1.45, .15 * (i % 2), 0)); }
  if (rags === true) { a('chest', 'iron', at(new THREE.SphereGeometry(.105, 18, 9, 0, 6.3, 0, 1.4), -.225, 1.435, 0, 0, 0, .5)); a('chest', 'iron', at(new THREE.SphereGeometry(.092, 18, 9, 0, 6.3, 0, 1.4), -.25, 1.385, 0, 0, 0, .6)); }
  const W = [-.24, .845, .04];
  if (weapon === 'bow') { a('shd', 'wood', taper([[.24, .99, -.56], [.24, .93, -.42], [.24, .84, -.18], [.24, .83, .04], [.24, .84, .26], [.24, .93, .5], [.24, .99, .64]], .017, .75, 30, 7)); a('shd', 'leather', at(new THREE.CylinderGeometry(.021, .021, .13, 10), .24, .83, .04, 1.571)); a('shd', 'bone', at(new THREE.CylinderGeometry(.002, .002, 1.2, 4), .24, .99, .04, 1.571)); a('chest', 'leather', at(new THREE.CylinderGeometry(.055, .045, .42, 14, 1), -.08, 1.33, -.19, .1, 0, -.45)); for (let i = 0; i < 6; i++) a('chest', 'wood', at(new THREE.CylinderGeometry(.005, .005, .3, 5), .02 + (i % 3) * .022, 1.55 + (i % 2) * .03, -.2 + (i >> 1) * .012, .1, 0, -.45)); }
  if (weapon === 'sword') for (const q of swordParts(.72)) a('wpn', q.m, at(q.g, W[0], W[1], W[2] - .02, 1.45)); 
  if (weapon === 'mace' || weapon === 'warhammer' || weapon === 'maul' || weapon === 'greathammer') for (const q of gear(weapon.endsWith('hammer') ? 'warhammer' : 'mace', { maul: 1.75, greathammer: 1.75 }[weapon] || 1.12)) a('wpn', q.m, at(q.g, W[0], W[1], W[2], 1.5));
  if (weapon === 'hammer') { a('wpn', 'leather', at(new THREE.CylinderGeometry(.02, .024, 1.25, 10), W[0], W[1], W[2] + .35, 1.52)); a('wpn', 'black', at(bev(.2, .34, .2, .03), W[0], W[1] + .02, W[2] + .93)); for (const s of [-1, 1]) { a('wpn', 'iron', at(bev(.24, .06, .24, .02), W[0], W[1] + .02 + s * .16, W[2] + .93)); a('wpn', 'iron', at(new THREE.ConeGeometry(.03, .1, 6), W[0], W[1] + .02 + s * .235, W[2] + .93, s < 0 ? 3.14 : 0)); } }
  if (shield) for (const q of gear('shield', .66)) a('shd', q.m, at(q.g, .315, .97, .05, 1.571, 1.571, 0));
  return { parts: o.slice(bare), bones: HB };
}
export const swordParts = (L = .8) => gear('estoc', L * .9).map(p => (p.g.translate(0, .088, 0), p)); // blade runs along +y, guard just above the hand
// ---- the sculpted skeleton. Joint positions come from the anatomical model; name -> [parent, x, y, z]
const RB = { hips: [null, 0, .93, .03], spine: ['hips', 0, 1.1, -.01], chest: ['spine', 0, 1.2, -.02], neck: ['chest', 0, 1.46, -.02], head: ['neck', 0, 1.56, 0], jaw: ['head', 0, 1.57, .008], kh: ['head', 0, 1.6, 0], kc: ['chest', 0, 1.4, -.05], kw: ['hips', 0, 1.0, .03] };
for (const [R, s] of [['R', -1], ['L', 1]]) Object.assign(RB, { ['c' + R]: ['chest', s * .026, 1.426, .024], ['u' + R]: ['c' + R, s * .17, 1.412, 0], ['l' + R]: ['u' + R, s * .168, 1.12, .007], ['h' + R]: ['l' + R, s * .202, .872, .022], ['f' + R]: ['h' + R, s * .21, .79, .024], ['g' + R]: ['f' + R, s * .214, .748, .024], ['q' + R]: ['h' + R, s * .18, .814, .068], ['t' + R]: ['hips', s * .078, .859, .044], ['s' + R]: ['t' + R, s * .077, .455, .044], ['a' + R]: ['s' + R, s * .077, .055, .034], ['o' + R]: ['a' + R, s * .085, .011, .165], ['k' + R]: ['hips', s * .078, .9, .04] });
RB.wpn = ['hR', -.186, .81, .022]; RB.shd = ['lL', .19, 1.0, .015];
const OLD = { hips: 'hips', chest: 'chest', head: 'head', uR: 'uR', uL: 'uL', lR: 'lR', lL: 'lL', tR: 'tR', tL: 'tL', sR: 'sR', sL: 'sL', wpn: 'wpn', shd: 'shd' };
function revenant(v, FOE = HIGH) {
  const o = [], raw = (g, k = 1) => { g = g.clone(); if (k !== 1) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * k, u.getY(i) * k); } g.userData.raw = true; return g; };
  for (const k in FOE) if (k.startsWith('b_')) o.push({ b: k.slice(2), m: 'x_bone', g: raw(FOE[k].g) });
  for (const s of [-1, 1]) o.push({ b: 'head', m: v.eye || 'eye', g: at(new THREE.SphereGeometry(.0058, 10, 8), s * .031, 1.606, .05) });
  if (v.hood) o.push({ m: 'shroud', g: raw(FOE.hood.g, 2), w: FOE.hood.w, bs: [['kh', (u) => u], ['kc', (u) => 1 - u]] });
  if (!v.horns) o.push({ m: 'kilt', g: raw(FOE.skirt.g, 2), w: FOE.skirt.w, bs: [['kR', u => u], ['kL', (u, q) => 1 - q], ['kw', (u, q) => Math.max(0, 1 - u - (1 - q))]] });
  o.push({ b: 'hips', m: 'leather', g: FOE.belt.g.clone() }, { b: 'hips', m: 'gold', g: FOE.buckle.g.clone() });
  if (v.armor) { for (const k in FOE) if (k.startsWith('a_') && k !== 'a_head') o.push({ b: k.slice(2), m: v.plate || 'iron', g: FOE[k].g.clone() }); } else if (v.rags) o.push({ b: 'uR', m: 'iron', g: FOE.a_uR.g.clone() }, { b: 'lL', m: 'iron', g: FOE.a_lL.g.clone() });
  if (v.helm || v.horns) o.push({ b: 'head', m: v.plate || 'iron', g: FOE.a_head.g.clone() });
  // Follow the scan's brow, temple and cheek contours. A sprung nasal guard
  // stops above the moving jaw so it never binds the open-mouth animation.
  if(v.helm||v.horns){
    const trim=v.tide||v.horns||v.plate==='black'?'gold':'rust';
    const fitting=(m,g)=>o.push({b:'head',m,g});
    for(const d of [-1,1]){
      const line=[[.004,1.629,.105],[.039,1.644,.095],[.079,1.641,.065],[.096,1.629,.012],[.09,1.614,-.049]];
      const curve=new THREE.CatmullRomCurve3(line.map(([x,y,z])=>new V3(x*d,y,z)));
      fitting(v.plate||'iron',new THREE.TubeGeometry(curve,18,.012,8));
      fitting(trim,new THREE.TubeGeometry(curve,18,.004,6).translate(0,.011,0));
      for(let j=1;j<5;j++){
        const p=curve.getPoint(j/5);
        fitting(trim,at(new THREE.SphereGeometry(.0056,8,6),p.x+d*.008,p.y,p.z+.008));
      }
      if(!v.tide){
        fitting(v.plate||'iron',at(bev(.028,.108,.016,.004),d*.077,1.573,.054,0,d*.75,-d*.26));
        fitting(trim,at(new THREE.SphereGeometry(.006,8,6),d*.071,1.553,.071));
      }
    }
    fitting(trim,at(new THREE.OctahedronGeometry(.019,1),0,1.615,.104,0,0,0,new V3(.61,2.22,.51)));
  }
  if(v.armor){
    // Riveted gorget and articulated scales across the breastplate.
    for(const d of [-1,1]){
      const points=[[0,1.394,.173],[.085,1.426,.159],[.156,1.467,.125],[.182,1.504,.057]];
      const curve=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new V3(d*x,y,z)));
      o.push({b:'chest',m:v.plate||'iron',g:new THREE.TubeGeometry(curve,20,.024,10)});
      for(let j=0;j<7;j++){
        const p=curve.getPoint((j+.5)/7);
        o.push({b:'chest',m:'gold',g:at(new THREE.SphereGeometry(.008,9,6),p.x+d*.007,p.y,p.z+.022)});
      }
      for(let j=0;j<4;j++){
        const g=bev(.068,.09,.02,.006);
        o.push({b:'chest',m:v.plate||'iron',g:at(g,d*(.043+.042*j),1.369+.026*j,.137-.013*j,0,d*j*.23,-d*.36)});
      }
    }
  }
  if (v.tide) {
    // The iron wheel is strapped to the back plate. Its halo and crown remain
    // skinned to different joints when the wearer turns his head or falls.
    const part=(b,m,g)=>o.push({b,m,g});
    const rim=(m,r,t)=>part('chest',m,at(new THREE.TorusGeometry(r,t,8,56),0,1.53,-.215));
    rim('gold',.385,.026); rim('iron',.318,.028); rim('eyeCold',.346,.005);
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8;
      const radial=(g,y)=>g.translate(0,y,0).rotateZ(a).translate(0,1.53,-.215);
      part('chest','gold',radial(bev(.038,.085,.074,.007),.412));
      if(i%2===0)part('chest','iron',radial(bev(.031,.33,.036,.006),.18));
    }
    for(let i=0;i<9;i++){
      const a=(i-4)*.51;
      part('head','gold',at(new THREE.ConeGeometry(.031,.12+.075*Math.cos(2*a),6),
        .128*Math.sin(a),1.789,.128*Math.cos(a),.22*Math.cos(a),0,-.22*Math.sin(a)));
    }
    part('head','gold',at(new THREE.TorusGeometry(.135,.016,7,38),0,1.726,0,Math.PI/2));
    for(const d of [-1,1]){
      for(let i=0;i<4;i++){
        const y=1.494-.043*i;
        part('chest','gold',at(bev(.02,.028,.036,.004),d*(.17-.038*i),y,.154));
      }
      part('head','gold',at(bev(.024,.14,.022,.005),d*.078,1.603,.108,0,0,-d*.14));
    }
    // Layered shoulder shells with copper seams and a pressure hose on each side.
    for(const d of [-1,1]){
      for(let i=0;i<3;i++){
        const x=d*(.208+i*.026),y=1.516-i*.047;
        const shell=new THREE.SphereGeometry(.145-i*.009,22,8,0,Math.PI*2,0,1.28);
        part('chest','black',at(shell,x,y,0,0,0,-d*.35,new V3(1,.74,1)));
        part('chest','gold',at(new THREE.TorusGeometry((.145-i*.009)*.96,.007,6,28),x+d*.01,y+.029,0,Math.PI/2,0,-d*.35));
      }
      const hose=new THREE.CatmullRomCurve3([[.078,1.30,.18],[.17,1.34,.174],[.22,1.5,.15],[.21,1.64,.01],[.23,1.59,-.22]].map(([x,y,z])=>new V3(x*d,y,z)));
      part('chest','iron',new THREE.TubeGeometry(hose,32,.022,10));
      for(let i=0;i<15;i++){
        const t=i/15;
        const g=new THREE.TorusGeometry(.023,.004,6,12);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0,0,1),hose.getTangent(t)));
        part('chest',i%4?'gold':'eyeCold',g.translate(...hose.getPoint(t).toArray()));
      }
    }
    part('chest','gold',at(new THREE.TorusGeometry(.093,.017,8,20),0,1.31,.172));
    part('chest','eyeCold',at(new THREE.OctahedronGeometry(.066),0,1.31,.177,0,0,0,new V3(.76,1.22,.44)));
  }
  // straps, horns and weapons were built for the first rig: refit them to the new joints
  for (const p of humanoid({ ...v, hood: false, armor: false, helm: false, rags: v.rags && 'straps' }).parts) { if (p.m === v.eye) continue; const n = OLD[p.b], [, x, y, z] = HB[p.b], [, X, Y, Z] = RB[n]; let S = [1, 1, 1], d = [0, 0, 0];
    if (n === 'head') { if (p.m !== 'dark') continue; p.g.translate(0, -1.66, 0).scale(.92, .92, .92).translate(0, 1.625, -.006); o.push({ b: n, m: p.m, g: p.g }); continue; }
    if (n === 'chest') { p.g.translate(0, -1.3, 0).scale(p.m === 'cloth' ? .8 : .77, .92, p.m === 'cloth' ? .8 : .69).translate(0, 1.29, -.008); o.push({ b: n, m: p.m, g: p.g }); continue; }
    if (n === 'hips') { p.g.scale(.92, 1, .86).translate(0, -.03, .035); o.push({ b: n, m: p.m, g: p.g }); continue; }
    if (n[0] === 'u') p.g.translate(-x, -y, 0).scale(.86, .86, .86).translate(x, y, 0); o.push({ b: n, m: p.m, g: p.g.translate(X - x, Y - y, Z - z) }); }
  return { parts: o, bones: RB };
}
function hoodGeo() {const h = new THREE.SphereGeometry(.17, 30, 22), p = h.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = Math.exp(-((x / .085) ** 2 + ((y + .015) / .115) ** 2) * 1.1); if (z > 0) z -= f * .2; if (y > .05) { z -= (y - .05) * .5; y += (y - .05) * .5; } p.setXYZ(i, x, y, z); } h.computeVertexNormals();  return h; }
function foldGeo(pts, s, amp, z = .85) { const g = lathe(pts, s), p = g.attributes.position, lo = Math.min(...pts.map(q => q[1])), hi = Math.max(...pts.map(q => q[1])); for (let i = 0; i < p.count; i++) { const an = Math.atan2(p.getZ(i), p.getX(i)), t = (hi - p.getY(i)) / (hi - lo), f = 1 + amp * t * (Math.sin(an * 11) * .6 + Math.sin(an * 7 + t * 2) * .4); p.setXYZ(i, p.getX(i) * f, p.getY(i) + (t > .97 ? Math.sin(an * 13) * .035 - Math.abs(Math.sin(an * 5)) * .06 : 0), p.getZ(i) * f * z); } g.computeVertexNormals(); return g; }
// ---- Ash Cantor: the same skeleton under a simulated habit, with a skull-topped staff
function cantor(FOE = HIGH) {
  const o = [], raw = (g, k = 1) => { g = g.clone(); if (k !== 1) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * k, u.getY(i) * k); } g.userData.raw = true; return g; };
  for (const k of ['chest', 'spine', 'head', 'jaw', 'neck', 'lR', 'lL', 'hR', 'hL', 'fR', 'fL', 'gR', 'gL', 'qR', 'qL', 'aR', 'aL', 'oR', 'oL']) o.push({ b: k, m: 'x_bone', g: raw(FOE['b_' + k].g) });
  for (const s of [-1, 1]) o.push({ b: 'head', m: 'eyeCold', g: at(new THREE.SphereGeometry(.0068, 10, 8), s * .031, 1.606, .052) });
  const top = u => 1 - ss(.1, .42, u), low = u => ss(.42, 1, u) * .85;
  o.push({ m: 'habit', g: raw(FOE.robe.g, 1.6), w: FOE.robe.w, bs: [['kc', top], ['kw', u => 1 - top(u) - low(u)], ['kL', (u, v) => low(u) * (1 - v)], ['kR', (u, v) => low(u) * v]] }, { m: 'habit', g: raw(FOE.cowl.g, 1.6), w: FOE.cowl.w, bs: [['kh', u => u], ['kc', u => 1 - u]] });
  for (const R of ['R', 'L']) o.push({ m: 'habit', g: raw(FOE['slv' + R].g, 1.6), w: FOE['slv' + R].w, bs: [['l' + R, u => u], ['u' + R, u => 1 - u]] });
  o.push({ b: 'kw', m: 'leather', g: FOE_BELT(1.08) });
  const [gx, gy, gz] = [-.186, .785, .022]; // staff: gripped at its middle, runs forward at rest and stands upright in the raised hand
  o.push({ b: 'wpn', m: 'wood', g: taper([[gx, gy, gz - .98], [gx + .008, gy - .006, gz - .45], [gx - .004, gy + .006, gz], [gx + .01, gy, gz + .5], [gx, gy, gz + .93]], .0165, 1.15, 40, 9) });
  for (const z of [-.95, .62, .9]) o.push({ b: 'wpn', m: 'iron', g: at(new THREE.CylinderGeometry(.021, .023, .05, 14), gx, gy, gz + z, 1.571) });
  for (const k of ['head', 'jaw']) o.push({ b: 'wpn', m: 'x_bone', g: (g => (g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, -1.53, 0)).scale(.82, .82, .82).rotateX(Math.PI / 2 - .12).translate(gx, gy, gz + .93), g))(raw(FOE['b_' + k].g)) });
  for (const s of [-1, 1]) o.push({ b: 'wpn', m: 'eyeCold', g: at(new THREE.SphereGeometry(.0062, 8, 6), gx + s * .0255, gy - .05, gz + .985) }, { b: 'wpn', m: 'iron', g: taper([[gx, gy, gz + .88], [gx + s * .075, gy + .02, gz + .95], [gx + s * .10, gy, gz + 1.06], [gx + s * .055, gy, gz + 1.17]], .012, .1, 14, 7) });
  return { parts: o, bones: RB };
}
const FOE_BELT = k => HIGH.belt.g.clone().translate(0, 0, -.035).scale(k, 1, k * 1.02).translate(0, .0, .03);
// ---- Crypt Weaver. LEGS: hip joint, knee and foot of every leg, from the sculpt
const LEGS = {"0R":[[-0.087,0.42,0.1142],[-0.2764,0.84,0.3965],[-0.6157,0.0,0.8709]],"1R":[[-0.1117,0.42,0.0559],[-0.3968,0.84,0.1415],[-0.8837,0.0,0.3029]],"2R":[[-0.1108,0.42,-0.0202],[-0.383,0.84,-0.1342],[-0.853,0.0,-0.3111]],"3R":[[-0.083,0.42,-0.0789],[-0.2533,0.84,-0.4024],[-0.5642,0.0,-0.9086]],"0L":[[0.087,0.42,0.1142],[0.2764,0.84,0.3965],[0.6157,0.0,0.8709]],"1L":[[0.1117,0.42,0.0559],[0.3968,0.84,0.1415],[0.8837,0.0,0.3029]],"2L":[[0.1108,0.42,-0.0202],[0.383,0.84,-0.1342],[0.853,0.0,-0.3111]],"3L":[[0.083,0.42,-0.0789],[0.2533,0.84,-0.4024],[0.5642,0.0,-0.9086]]};
const WB = { hips: [null, 0, .44, 0], abd: ['hips', 0, .46, -.2], head: ['hips', 0, .46, .12] }; for (const k in LEGS) { WB['a' + k] = ['hips', ...LEGS[k][0]]; WB['b' + k] = ['a' + k, ...LEGS[k][1]]; }
function weaver(FOE = HIGH) { const o = []; for (const k in FOE) { const raw = () => { const g = FOE[k].g.clone(); g.userData.raw = true; return g; }; if (k.startsWith('s_')) o.push({ b: k.slice(2), m: 'x_spider', g: raw() }); else if (k.startsWith('sh_')) o.push({ b: k.slice(3), m: 'bristle', g: FOE[k].g.clone() }); }
  for (const s of [-1, 1]) for (const [x, y, z, q] of [[.019, .507, .281, .0125], [.05, .503, .266, .009], [.036, .533, .25, .0075], [.071, .517, .232, .0065]]) o.push({ b: 'head', m: 'eyeSpi', g: at(new THREE.SphereGeometry(q, 12, 10), s * x, y, z) });
  return { parts: o, bones: WB }; }
function compile(def) { const names = Object.keys(def.bones), by = {}; for (const { b, m, g, w, bs } of def.parts) { const q = boxUV(g, 1.4), n = q.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), ix = names.indexOf(b); if (w) for (let i = 0; i < n; i++) { let t = 0; bs.forEach(([k, f], j) => { si[i * 4 + j] = names.indexOf(k); t += sw[i * 4 + j] = Math.max(0, f(w.getX(i), w.getY(i))); }); for (let j = 0; j < bs.length; j++) sw[i * 4 + j] /= t || 1; } else for (let i = 0; i < n; i++) { si[i * 4] = ix; sw[i * 4] = 1; } if (!q.index) q.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1)); q.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); q.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); (by[m] ||= []).push(q); }
  const ms = Object.keys(by), g = mergeGeometries(ms.map(m => mergeGeometries(by[m])), true); return { g, ms, names, bones: def.bones }; }
export const KINDS = {
  skeleton: { hp: 46, dmg: 13, sp: 2.5, r: .38, reach: 1.75, wind: .62, rec: .75, xp: 14, scale: 1.06, human: 1, name: 'Restless Bones', vars: [{ shield: 1, rags: 1 }, { helm: 1, rags: 1 }, { helm: 1, shield: 1 }, { weapon: 'mace', hood: 1 }, { weapon: 'warhammer', helm: 1, rags: 1 }, { hood: 1 }, { shield: 1, hood: 1 }] },
  archer: { hp: 34, dmg: 12, sp: 2.4, r: .38, reach: 14, wind: 1.05, rec: 1.3, xp: 18, scale: 1.04, human: 1, name: 'Hollow Archer', ranged: 1, bow: 1, vars: [{ weapon: 'bow', hood: 1 }] },
  spider: { hp: 28, dmg: 9, sp: 4.3, r: .5, reach: 2.1, wind: .55, rec: .65, xp: 12, scale: 1, name: 'Crypt Weaver', lunge: 1, h: .6 },
  lockkeeper: { hp:165, dmg:22, sp:1.94, r:.58, reach:2.55, wind:1.06, rec:1.1, xp:56,
    scale:1.48, human:1, name:'The Lockkeeper', heavy:1,
    vars:[{armor:1,helm:1,weapon:'maul',eye:'eyeCold',plate:'black',tide:true}] },
  brute: { hp: 125, dmg: 25, sp: 1.95, r: .55, reach: 2.45, wind: 1.05, rec: 1.1, xp: 45, scale: 1.36, human: 1, name: 'Crypt Breaker', heavy: 1, vars: [{ armor: 1, helm: 1, weapon: 'maul', eye: 'eye' }] },
  cultist: { hp: 34, dmg: 15, sp: 2.0, r: .38, reach: 12, wind: .95, rec: 1.3, xp: 20, scale: 1.1, human: 1, cast: 1, name: 'Ash Cantor', ranged: 1 },
  keeper: { hp: 150, dmg: 23, sp: 2.35, r: .5, reach: 2.25, wind: .72, rec: .85, xp: 60, scale: 1.26, human: 1, name: 'The Keybearer', vars: [{ armor: 1, helm: 1, weapon: 'mace', shield: 1, plate: 'black', eye: 'eyeKey' }] },
  boss: { hp: 1050, dmg: 34, sp: 2.3, r: .85, reach: 3.5, wind: .95, rec: 1.0, xp: 250, scale: 2.05, human: 1, name: 'Orrun, the Horned Warden', vars: [{ armor: 1, horns: 1, weapon: 'greathammer', plate: 'dread' }] } };
const BUILD = (kind, vi, F) => kind === 'spider' ? weaver(F) : kind === 'cultist' ? cantor(F) : revenant(KINDS[kind].vars[vi], F);
const GHOST = [THREE.FrontSide, THREE.DoubleSide].map(side => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side })); // shadow only
// the light model again, with bone and iron joined into one piece and cloth into another, so a shadow takes two draws and not seven
function onlyShape(l, M) { const g = new THREE.BufferGeometry(), ix = l.g.index.array, parts = [[], []]; for (const q of l.g.groups) parts[M[l.ms[q.materialIndex]].side === THREE.DoubleSide ? 1 : 0].push(ix.subarray(q.start, q.start + q.count)); for (const a of ['position', 'skinIndex', 'skinWeight']) g.setAttribute(a, l.g.attributes[a]);
  const out = new Uint32Array(ix.length); let o = 0; parts.forEach((p, i) => { const s = o; for (const a of p) { out.set(a, o); o += a.length; } if (o > s) g.addGroup(s, o - s, i); }); g.setIndex(new THREE.BufferAttribute(out, 1)); return g; }
export const MIN_VARIANTS = KINDS.skeleton.vars.length;
export function makeEnemy(kind, i, depth) {
  const K = KINDS[kind], vi = K.vars ? i % K.vars.length : 0, key = kind + vi, c = protoCache[key] ||= compile(BUILD(kind, vi, HIGH)), M = mats();
  const finish = kind === 'boss' ? 4 : ((Math.imul(i + 1, 13) ^ Math.imul(depth, 7)) >>> 0) % 4;
  const bones = {}, list = c.names.map(n => { const b = new THREE.Bone(); bones[n] = b; b.name = n; return b; }); for (const n of c.names) { const [p, x, y, z] = c.bones[n]; if (p) { const q = c.bones[p]; bones[p].add(bones[n]); bones[n].position.set(x - q[1], y - q[2], z - q[3]); } else bones[n].position.set(x, y, z); bones[n].userData.rest = bones[n].position.clone(); }
  const mesh = new THREE.Group(), sk = mesh.skeleton = (mesh.add(bones.hips), mesh.updateMatrixWorld(true), new THREE.Skeleton(list)); // full model near you, light model for shadows and distance
  const skin = d => { const o = new THREE.SkinnedMesh(d.g, d.ms.map(m => enemyMaterial(m, finish, M))); o.receiveShadow = o.castShadow = true; o.boundingSphere = new THREE.Sphere(new V3(0, .9, 0), 1.9); mesh.add(o); o.updateMatrixWorld(true); o.bind(sk); return o; }; const hi = skin(c); let lo = null, shadow = null, lowShadow = null, highShadow = null;
  { const l = protoCache[key + 'lo'] ||= compile(BUILD(kind, vi, LOW)); lo = skin(l); lo.castShadow = hi.castShadow = false; hi.renderOrder = lo.renderOrder = -5;
    const g = lowShadow = l.sh ||= onlyShape(l, M), o = shadow = mesh.userData.sh = new THREE.SkinnedMesh(g, GHOST); o.castShadow = true; o.visible = false; o.boundingSphere = hi.boundingSphere; mesh.add(o); o.updateMatrixWorld(true); o.bind(sk); }
  mesh.userData.contactTips=kind==='spider' ? Object.entries(LEGS).map(([k,[A,B,T]])=>({name:'b'+k,tip:T.map((v,i)=>v-B[i]),radius:.16})) :
    ['R','L'].map(k=>({name:'o'+k,tip:[0,0,-.045],radius:.24}));
  mesh.userData.lod = d => { if (!lo) return; const near = d < 11 * K.scale; hi.visible = near; lo.visible = !near;
    // Ultra casts the close sculpt's silhouette rather than the simplified distant mesh.
    if(shadow){
      if(U.uDet.value>.5&&d<8*K.scale){highShadow ||= c.sh ||= onlyShape(c,M); if(shadow.geometry!==highShadow)shadow.geometry=highShadow;}
      else if(shadow.geometry!==lowShadow)shadow.geometry=lowShadow;
    }
  }; mesh.scale.set(K.scale * (kind === 'boss' ? 1.2 : 1), K.scale, K.scale * (kind === 'boss' ? 1.2 : 1));
  const sc = 1 + (depth - 1) * .22; return { kind, K, mesh, bones, hp: K.hp * sc, max: K.hp * sc, dmg: K.dmg * (1 + (depth - 1) * .16), st: 'idle', t: 0, ph: Math.random() * 9, v: new V3(), yaw: Math.random() * 6.3, alive: true, shield: !!K.vars?.[vi].shield, weapon: K.cast ? 'staff' : K.vars ? K.vars[vi].weapon || 'sword' : '', move: 0, cd: 0, atk: 0, kb: new V3() };
}
const E = (b, x, y, z, k) => { b.rotation.x += (x - b.rotation.x) * k; b.rotation.y += (y - b.rotation.y) * k; b.rotation.z += (z - b.rotation.z) * k; };
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// ---- animation for the sculpted rig: planted feet, weighty swings, springs that react to blows
const L1 = .404, L2 = .4, _v = new V3(), _q = new THREE.Quaternion();
function leg(e, R, x, y, z, pitch) { const b = e.bones, t = b['t' + R], s = b['s' + R], a = b['a' + R]; if (e.lost?.has('t' + R)) return; const r = t.userData.rest; _v.copy(r).applyEuler(b.hips.rotation).add(b.hips.position); const hx = _v.x, hy = _v.y, hz = _v.z; _v.set(x - hx, y - hy, z - hz).applyQuaternion(_q.setFromEuler(b.hips.rotation).invert()); const d = Math.min(_v.length(), L1 + L2 - .004), al = Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)), kn = Math.PI - Math.acos((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)); t.rotation.set(-Math.atan2(_v.z, Math.hypot(_v.x, _v.y)) - al, 0, Math.atan2(_v.x, -_v.y)); s.rotation.set(kn, 0, 0); a.rotation.set(pitch - b.hips.rotation.x - t.rotation.x - kn, 0, -t.rotation.z * .8); b['o' + R].rotation.x = -Math.max(0, pitch) * .7; }
const SPR = ['cx', 'cy', 'cz', 'hx', 'hy', 'hz', 'kn', 'px', 'pz'];
export function react(e, zone, dx, dz, side, power) { // a blow lands: push the body the way it was hit. dx, dz are in the enemy's own space
  if (!e.sp) return; const v = e.sv, p = Math.min(2.2, power) / Math.sqrt(e.K.scale); if (zone === 'head') { v.hx += dz * -9 * p; v.hz += dx * 10 * p; v.hy += side * 13 * p; v.cx += dz * -3 * p; v.cy += side * 3 * p; } else if (zone === 'legs') { v.kn += 2.1 * p; v.cx += 5 * p; v.cz += side * 5 * p; v.hx += 4 * p; } else { v.cx += dz * -7 * p; v.cy += side * 9 * p; v.cz += dx * 5 * p; v.hx += dz * 5 * p; v.hy -= side * 4 * p; } v.px += dx * 1.1 * p; v.pz += dz * 1.1 * p; }
function spring(e, dt) { const sp = e.sp ||= Object.fromEntries(SPR.map(k => [k, 0])), sv = e.sv ||= Object.fromEntries(SPR.map(k => [k, 0])), h = Math.min(dt, .033); for (const k of SPR) { sv[k] += (-95 * sp[k] - 11 * sv[k]) * h; sp[k] = Math.max(-1.1, Math.min(1.1, sp[k] + sv[k] * h)); } return sp; }
const _a = new V3(), _d = new V3(), _u = new V3(), _k = new V3(), _r = new V3(), _qa = new THREE.Quaternion(), _qi = new THREE.Quaternion(), HIP = new V3(0, .44, 0);
const LK = Object.fromEntries(Object.entries(LEGS).map(([k, [A, B, T]]) => { const a = new V3(...A), b = new V3(...B), t = new V3(...T); return [k, { a: a.clone().sub(HIP), t, r1: b.clone().sub(a).normalize(), r2: t.clone().sub(b).normalize(), l1: b.distanceTo(a), l2: t.distanceTo(b), out: new V3(t.x, 0, t.z).normalize(), i: +k[0], s: k[1] === 'R' ? -1 : 1 }]; }));
function spiderLeg(e, k, target, pole) { // target and pole in the body's own frame: solve the knee, then aim both segments
  const L = LK[k], b = e.bones; _a.copy(L.a); _d.copy(target).sub(_a); const d = Math.min(_d.length(), L.l1 + L.l2 - .01); _d.normalize(); _u.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize(); const c = Math.max(-1, Math.min(1, (L.l1 * L.l1 + d * d - L.l2 * L.l2) / (2 * L.l1 * d))); _k.copy(_d).multiplyScalar(c * L.l1).addScaledVector(_u, Math.sqrt(1 - c * c) * L.l1); _r.copy(_d).multiplyScalar(d).sub(_k).normalize(); b['a' + k].quaternion.copy(_qa.setFromUnitVectors(L.r1, _k.normalize())); b['b' + k].quaternion.setFromUnitVectors(L.r2, _r).premultiply(_qa.invert()); }
const UP = new V3(0, 1, 0), _t = new V3(), _w = new V3(), _p = new V3();
function poseSpider(e, dt) { // every foot grips the floor until the body has moved on, then steps in alternating sets of four
  const b = e.bones, K = e.K, sp = spring(e, dt), S = K.scale, T = e.it = (e.it ?? Math.random() * 9) + dt, w = e.st === 'wind' ? ss(0, .7, e.t / K.wind) : 0, hit = e.st === 'strike' ? ss(0, .1, e.t) : 0, rec = e.st === 'rec' ? 1 - ss(.1, .7, e.t / K.rec) : 0, H = Math.max(hit, rec), kk = 1 - Math.exp(-dt * (e.st === 'strike' ? 40 : 12)), cy = Math.cos(e.yaw), sy = Math.sin(e.yaw), sg = e.st === 'stagger' ? Math.sin(Math.min(1, e.t / (e.sg || .4)) * Math.PI) : 0;
  const lost = e.lost ? [...e.lost].filter(n => n[0] === 'a' && n !== 'abd').length : 0, bob = Math.sin(T * 1.9) * .008, tr = e.trick; let tq = 0; if (tr) { tr.t += dt; tq = e.st === 'idle' || e.st === 'alert' ? Math.min(1, tr.t / .3, Math.max(0, (tr.d - tr.t) / .35)) : 0; if (tr.t > tr.d || e.st === 'wind') e.trick = null; } const rr = tr?.n === 'rear' ? tq : 0, wg = tr?.n === 'wag' ? tq * Math.sin(T * 16) : 0;
  b.hips.position.y += (.44 + bob + w * .1 - H * .1 - sg * .16 - lost * .018 - b.hips.position.y) * kk; b.hips.position.z += (-w * .16 + H * .24 + sp.pz * .12 - b.hips.position.z) * kk; b.hips.position.x += (sp.px * .12 - b.hips.position.x) * kk; E(b.hips, -w * .42 - rr * .38 + H * .22 + sp.cx * .5, sp.cy * .4, sp.cz * .5 + Math.sin(T * 1.1) * .015, kk); E(b.abd, .06 + Math.sin(T * 1.9) * .025 + wg * .18 + rr * .2 + w * .22 - H * .2, Math.sin(T * 1.3) * .05 + wg * .22 - sp.cy * .5, 0, 1 - Math.exp(-dt * 7)); E(b.head, -w * .2 + H * .3 + sp.hx * .4, sp.hy * .4, 0, kk);
  const F = e.ft ||= {}, mv = e.move / S; _qi.setFromEuler(b.hips.rotation).invert(); const busy = [0, 0]; for (const k in F) if (F[k].t < 1) busy[F[k].g]++;
  for (const k in LK) { if (e.lost?.has('a' + k)) continue; const L = LK[k]; _w.set(e.x + (L.t.x * cy + L.t.z * sy) * S, 0, e.z + (-L.t.x * sy + L.t.z * cy) * S); const f = F[k] ||= { p: _w.clone(), a: _w.clone(), z: _w.clone(), t: 1, g: (L.i + (L.s > 0 ? 1 : 0)) % 2 };
    const far = Math.hypot(f.p.x - _w.x, f.p.z - _w.z); if (far > 1.6) { f.p.copy(_w); f.t = 1; } else if (f.t >= 1 && far > (e.move > .3 ? .2 : .07) * S && !busy[1 - f.g]) { f.a.copy(f.p); f.z.set(_w.x + e.v.x * .13, 0, _w.z + e.v.z * .13); f.t = 0; busy[f.g]++; }
    if (f.t < 1) { f.t = Math.min(1, f.t + dt / Math.max(.075, .17 - mv * .02)); f.p.lerpVectors(f.a, f.z, f.t * f.t * (3 - 2 * f.t)); f.p.y = Math.sin(f.t * Math.PI) * .17 * S; }
    const dx = (f.p.x - e.x) / S, dz = (f.p.z - e.z) / S; _t.set(dx * cy - dz * sy, f.p.y / S, dx * sy + dz * cy); if (tr && L.i === 0 && !w && !H) { if (tr.n === 'groom') { _p.set(L.s * (.10 + Math.sin(T * 9 + L.s) * .03), .42 + Math.sin(T * 9 + L.s * 1.6) * .10, .62); _t.lerp(_p, tq); } else if (tr.n === 'rear') { _p.set(L.s * .55, 1.15 + Math.sin(T * 14 + L.s) * .07, .45); _t.lerp(_p, tq); } } if (L.i === 0 && (w || H)) { _p.set(L.s * (.42 - H * .24), 1.22 + Math.sin(T * 24) * .02 * w - H * 1.1, .5 + H * .7); _t.lerp(_p, Math.max(w, H)); }
    _t.sub(b.hips.position).applyQuaternion(_qi); _w.copy(UP); if (L.i === 0) _w.lerp(_p.set(L.s, .15, -.25), Math.max(w, H * .5) * .85).normalize(); spiderLeg(e, k, _t, _w.applyQuaternion(_qi)); } }
function curl(e, dt) { // dies like a real spider: flips over, legs fold in, and twitches
  const b = e.bones, q = ss(0, .5, e.dt), c = ss(.15, .95, e.dt), tw = Math.max(0, 1 - e.dt / 2.6) * Math.sin(e.dt * 31) * .05; b.hips.position.y = .44 + Math.sin(Math.min(1, e.dt / .5) * Math.PI) * .45 - q * .20; b.hips.position.x += e.cdx * dt * Math.max(0, 1 - e.dt * 1.6) * 2; b.hips.position.z += e.cdz * dt * Math.max(0, 1 - e.dt * 1.6) * 2; b.hips.rotation.set(tw * .5, q * .5, q * Math.PI * .97 * e.cs); b.abd.rotation.set(-.25 * c, 0, 0);
  for (const k in LK) { if (e.lost?.has('a' + k)) continue; const L = LK[k]; _t.copy(L.t).sub(HIP); _p.set(L.out.x * (.05 + L.i * .02), -.60 - (L.i % 2) * .07 + tw * (L.i % 2 ? 1 : -1), L.out.z * .1 + (L.i - 1.5) * -.03); _t.lerp(_p, c); _w.copy(UP).lerp(L.out, c).normalize(); spiderLeg(e, k, _t, _w); } }
function poseHuman(e, dt) {
  const b = e.bones, K = e.K, sp = spring(e, dt);
  const T = e.it = (e.it ?? Math.random() * 9) + dt, m = e.mv = (e.mv || 0) + (Math.min(1, e.move / 1.1) - (e.mv || 0)) * (1 - Math.exp(-dt * 9)), W = e.wT || K.wind, w = e.st === 'wind' || e.st === 'roar' ? ss(0, .62, e.t / W) + .12 * ss(.62, 1, e.t / W) : 0, hit = e.st === 'strike' ? (e.atk === 2 && e.kind === 'boss' ? .55 : ss(0, .12, e.t)) : 0, rec = e.st === 'rec' ? 1 - ss(.2, 1, e.t / K.rec) : 0, H = Math.max(hit, rec), st = e.st === 'stagger' ? Math.sin(Math.min(1, e.t / (e.sg || .4)) * Math.PI) : 0, kk = 1 - Math.exp(-dt * (e.st === 'strike' ? 42 : 13));
  const X = acting(e, dt), xb = X?.b, xw = X?.w || 0, set = (n, x, y, z, k = kk) => { if (e.lost?.has(n)) return; const o = xb?.[n]; if (o) { x += (o[0] - x) * xw; y += (o[1] - y) * xw; z += (o[2] - z) * xw; } E(b[n], x, y, z, k); }, stride = 1.12 * K.scale, dph = Math.min(e.move * dt / stride, .12); e.gp = ((e.gp ?? Math.random()) + dph) % 1;
  const cy = Math.cos(e.yaw), sy = Math.sin(e.yaw), sp2 = Math.hypot(e.v.x, e.v.z) || 1, fz = (e.v.x * sy + e.v.z * cy) / sp2, fx = (e.v.x * cy - e.v.z * sy) / sp2, g2 = e.gp * 2 * Math.PI, slam = K.heavy || K.cast || e.atk > 0 || e.st === 'roar', chg = e.kind === 'boss' && e.atk === 2 && e.st === 'strike', bow = K.bow, br = Math.sin(T * 1.7), tw = Math.sin(T * .9) * Math.sin(T * 2.3);
  // Small attention shifts between actions; never compete with authored combat/idle clips.
  const calm = (e.st === 'idle' || e.st === 'alert') ? (1 - m) * (1 - xw) : 0;
  const look = calm * Math.sin(T * .71) * Math.sin(T * .31), balance = calm * Math.sin(T * .83);
  // Ease the gaze ahead of a turn and let the shoulders carry through it.
  // Use angular velocity across the yaw wrap, independent of display rate.
  const headingDelta=e.yaw-(e.lastFacing??e.yaw);
  e.lastFacing=e.yaw;
  const yawRate=Math.atan2(Math.sin(headingDelta),Math.cos(headingDelta))/Math.max(dt,.001);
  const turn=e.bank=(e.bank||0)+(Math.max(-1,Math.min(1,yawRate*.27))-(e.bank||0))*(1-Math.exp(-dt*(K.heavy?5:9)));
  const lean=turn*m*(1-xw)*(1-Math.min(1,Math.max(w,H,st)));
  const heel=Math.pow(Math.max(0,Math.cos(g2*2)),4)*m*(1-xw);
  const buckle=st*(K.heavy?1:.65);
  // body
  const lunge = bow ? 0 : H * .16 - w * .07; b.hips.position.set(Math.sin(g2) * .022 * m + sp.px * .12 + balance * .012 + lean*.025, RB.hips[2] - .035 - heel*(K.heavy?.032:.014) - buckle*.07 - Math.cos(g2 * 2) * .014 * m - w * .05 - H * (slam ? .12 : .07) - Math.abs(sp.kn) * .16 - st * .06, .03 + lunge + sp.pz * .14);
  const tY = bow ? Math.max(w, H * .8) * .95 : slam ? 0 : w * -.62 + H * .75;
  const ho = e.ho ||= [0, 0, 0], he = 1 - Math.exp(-dt * 11); for (let i = 0; i < 3; i++) ho[i] += ((X?.hip ? X.hip[i] * xw : 0) - ho[i]) * he; b.hips.position.x += ho[0]; b.hips.position.y += ho[1]; b.hips.position.z += ho[2]; if (X?.feet) { e.fp = X.feet; e.fs = X.sit; } e.fw = (e.fw || 0) + ((X?.feet ? xw : 0) - (e.fw || 0)) * he; const fw = e.fw > .004 ? e.fw : 0;
  set('hips', .05 + m * .07 * fz + H * .12, tY * .35 + Math.sin(g2) * .07 * m, Math.cos(g2) * .035 * m); set('spine', .05 + H * .2 - w * (slam ? .22 : .06) + sp.cx * .45, tY * .3 + sp.cy * .4, sp.cz * .4 - lean*.13 - Math.cos(g2) * .03 * m); set('chest', .1 + br * .012 + buckle*.39 + heel*.038 + H * .26 - w * (slam ? .22 : .05) + sp.cx * .6 + sp.kn * .3, tY * .5 - lean*.14 - Math.sin(g2) * .1 * m + sp.cy * .7, sp.cz * .6 + (bow ? 0 : slam ? 0 : w * -.1 + H * .08));
  set('neck', .02 - H * .15 + sp.hx * .35, -tY * .45 + sp.hy * .4, sp.hz * .4 + tw * .03); set('head', -.12 + buckle*.21 - H * .25 - m * .05 + (slam ? w * -.12 : 0) + sp.hx * .7 + (e.watchPitch||0), -tY * .55 + (e.watchYaw||0) + tw * .1 + sp.hy * .7 + look * .12 + lean*.28, sp.hz * .7 + Math.sin(T * .6) * .06 + balance * .025, 1 - Math.exp(-dt * 10)); set('jaw', .06 + w * .3 + H * .42 + Math.max(0, Math.abs(sp.hx) - .05) * .8 + Math.max(0, Math.sin(T * 11)) * .025, 0, sp.hz * .15);
  // arms. right hand: weapon
  if (K.cast) { const a = -.3 - w * .55 - H * .5, l = -1.2 - w * .35 + H * .45; set('cR', 0, 0, -w * .15); set('uR', a, 0, -.2 - w * .12); set('lR', a * 0 + l, 0, 0); set('hR', -1.42 - a - l + H * .12 - w * .15, 0, .05); set('cL', 0, 0, w * .15); set('uL', -.45 - w * 1.15 - H * .95, -.25 + w * .3, .18 + w * .5 - H * .2); set('lL', -.95 + w * .15 + H * .75, 0, 0); set('hL', -.25 - w * .5 - H * .5, 0, 0); }
  else if (bow) { const A = Math.max(w, hit, rec * .8), dr = w * (1 - hit); set('cL', 0, 0, A * .05); set('uL', -.3 - A * 1.25, 0, .16 + A * .55); set('lL', -.55 + A * .5, 0, 0); set('hL', 0, 0, 0); set('cR', 0, 0, -dr * .12); set('uR', -.35 - A * 1.1, A * .35, -.16 - dr * 1.0); set('lR', -.6 - dr * 1.65, 0, 0); set('hR', 0, 0, 0); }
  else { if (slam) { set('cR', 0, 0, -w * .3 + H * .05); set('uR', -.32 + Math.sin(g2) * .12 * m - w * 2.35 - H * .85, 0, -.16 - w * .1); set('lR', -.95 - w * .95 + H * .62, 0, 0); set('hR', .42 - w * .75 + H * .55, 0, 0); } else { set('cR', 0, -w * .22 + H * .3, -w * .22); set('uR', -.32 + Math.sin(g2) * .12 * m - w * .85 - H * 1.12, w * -.55 + H * .55, -.18 - w * 1.2 + H * .72); set('lR', -.95 - w * .55 + H * .62, 0, 0); set('hR', .42 - w * .3 + H * .75, 0, H * -.2); }
    const two = K.heavy || (e.kind === 'boss' && slam); if (two) { set('uL', -.6 - w * 1.95 - H * .75, 0, -.34 + w * .1); set('lL', -1.15 - w * .75 + H * .72, 0, -.42 + w * .2); set('hL', .2, 0, 0); } else if (e.shield) {
      // Brace behind the rim, recoil into the elbow, then let the arm fall out on a break.
      const brace=e.brace||0, kick=Math.sin(Math.PI*(e.rimKick||0)/.26);
      const open=Math.sin(Math.PI*Math.min(1,(e.guardOpen||0)/1.16));
      set('cL',-.13*brace,.18*brace-.12*H,.04+.19*open);
      set('uL',-.3-.52*brace-.25*w+.2*H+.31*kick+.25*open,
          -.56-.56*brace+.35*H+.2*w+.5*open,.2+.43*open-.09*brace);
      set('lL',-.94-.37*brace+.3*H-.28*kick+.42*open,0,0);
      set('hL',.08*brace,-.12*kick,.14*open);
    } else { set('uL', -.12 - Math.sin(g2) * .42 * m - w * .75 + H * .5 + st * -.7, 0, .2 + w * .45 + st * .5); set('lL', -.42 - w * .5 - m * .15, 0, 0); set('hL', -.1, 0, .1); } }
  // grip
  set('fR', 0, 0, 1.18); set('gR', 0, 0, 1.5); set('qR', .1, .2, .75); const gl = K.cast ? .5 - w * .2 - H * .45 + Math.sin(T * 5) * .05 : K.bow || e.shield || K.heavy || e.kind === 'boss' ? 1 : .32 + w * .25 + Math.sin(T * 3) * .06; set('fL', 0, 0, -1.15 * gl); set('gL', 0, 0, -1.45 * gl); set('qL', .1, -.2, -.7 * gl); set('wpn', 0, 0, 0);
  // feet: each stays put while it carries weight, then lifts and swings through
  const A = .29 * stride / K.scale * (K.cast ? .6 : 1); for (const [R, s, o] of [['R', -1, 0], ['L', 1, .5]]) { const p = (e.gp + o) % 1; let q, y = 0, pi = 0; if (p < .6) { q = 1 - p / .6 * 2; pi = p > .45 ? (p - .45) * 2.4 : 0; } else { const u = (p - .6) / .4; q = -1 + 2 * ss(0, 1, u); y = Math.sin(u * Math.PI) * (R === 'R' ? .075 : .115); pi = (1 - u) * .36 - ss(.6, 1, u) * .2; } const base = (s > 0 ? .13 : -.12) * (K.cast ? .3 : 1), ls = !bow && s > 0 ? H * .2 : 0; const F = fw && e.fp?.[R], lx = s * (.105 + (bow ? .02 : 0)) + q * A * fx * m, ly = .058 + (y + Math.max(0, pi) * .06) * m, lz = base * (1 - m * .8) + ls + q * A * fz * m + .02, lp = pi * m * (fz < -.2 ? -.5 : 1); if (F) { const up = e.fs ? Math.sin(fw * Math.PI) * .03 : 0; leg(e, R, lx + (F[0] - lx) * fw, ly + (F[1] - ly) * fw + up, lz + (F[2] - lz) * fw, lp + (F[3] - lp) * fw); } else leg(e, R, lx, ly, lz, lp); }
  if (X) { if (X.up) { const h = -X.up; b.uR.rotation.x += h * 1.6 * xw; b.lR.rotation.x += h * 2.2 * xw; b.hR.rotation.x -= h * 3.8 * xw; } if (X.R) reach(e, 'R', X.R, xw, X.aim); if (X.L) reach(e, 'L', X.L, xw); }
  // Cloth follows the body with damped rotational drag; wrap yaw across 2*pi.
  const prevYaw = e.clothYaw ?? e.yaw, dy = Math.atan2(Math.sin(e.yaw - prevYaw), Math.cos(e.yaw - prevYaw));
  e.clothYaw = e.yaw;
  const drag = Math.max(-.16, Math.min(.16, -dy / Math.max(dt, .016) * .045));
  const sway = e.clothSway = (e.clothSway || 0) + (drag - (e.clothSway || 0)) * (1 - Math.exp(-dt * 7));
  const th = (R, s) => { if (!b['k' + R]) return; if (K.cast) { E(b['k' + R], b['t' + R].rotation.x * .4 - .02 + Math.sin(T * 1.6 + s) * .02, sway * .5, s * .03, 1 - Math.exp(-dt * 7)); return; } E(b['k' + R], b['t' + R].rotation.x * .62 + .12 + Math.sin(T * 2.1 + s) * .02, sway * .38, s * (.06 + Math.abs(b['t' + R].rotation.x) * .06), 1 - Math.exp(-dt * 9)); }; th('R', -1); th('L', 1); E(b.kc, .02 + m * .12 + sp.cx * -.4, Math.sin(T * 1.3) * .02 + sway, sp.cz * -.3, 1 - Math.exp(-dt * 6)); E(b.kh, b.head.rotation.x * -.25, b.head.rotation.y * -.2, 0, 1 - Math.exp(-dt * 8));
}
const SUB = new Set(['fR', 'gR', 'qR', 'fL', 'gL', 'qL', 'oR', 'oL', 'kc', 'kh', 'kR', 'kL', 'spine']);
export function sever(e, name, dir, scene, force = 1) { // an arm comes off and falls on its own
  if (e.lost?.has(name) || !e.bones[name]) return false; (e.lost ||= new Set()); const b = e.bones[name]; b.traverse(c => c.isBone && e.lost.add(c.name)); e.mesh.updateMatrixWorld(true); scene.attach(b); (e.loose ||= []).push({ b, t: 0, v: new V3(dir.x * 2.2 * force + (Math.random() - .5), 2 + Math.random(), dir.z * 2.2 * force + (Math.random() - .5)), w: new V3((Math.random() - .5) * 11, (Math.random() - .5) * 8, (Math.random() - .5) * 11) }); if (e.lost.has('shd')) e.shield = false; return true; }
export function tumble(e, dt) { for (const d of e.loose || []) { if ((d.t += dt) > 3) continue; d.v.y -= 9.8 * dt; d.b.position.addScaledVector(d.v, dt); const l = d.w.length(); if (l > .05) d.b.quaternion.premultiply(_q.setFromAxisAngle(_v.copy(d.w).divideScalar(l), l * dt)); if (d.b.position.y < .07) { d.b.position.y = .07; d.v.multiplyScalar(.5); d.v.y = Math.abs(d.v.y) * .4; d.w.multiplyScalar(.4); } } }
export function pose(e, dt) { // blend walking, wind-up, strike and stagger
  if (e.K.human) return poseHuman(e, dt); if (e.kind === 'spider') return poseSpider(e, dt);
  const b = e.bones, K = e.K, k = 1 - Math.exp(-dt * 14); e.ph += dt * (1.3 + e.move * 2.9 / Math.sqrt(K.scale)); const s = Math.sin(e.ph * 2), c = Math.cos(e.ph * 2), m = Math.min(1, e.move / 1.6), idle = Math.sin(e.ph * 1.1);
  const w = e.st === 'wind' ? ss(0, .75, e.t / K.wind) : 0, hit = e.st === 'strike' ? ss(0, .13, e.t) : 0, rec = e.st === 'rec' ? 1 - ss(.15, 1, e.t / K.rec) : 0, H = Math.max(hit, rec), stg = e.st === 'stagger' ? 1 : 0, kk = e.st === 'strike' ? 1 - Math.exp(-dt * 38) : k;
  if (K.bow) { b.hips.position.y = b.hips.userData.rest.y + Math.abs(c) * .03 * m; const A = Math.max(w, hit, rec * .8); E(b.hips, .03, A * .9, 0, k); E(b.chest, .06, A * .35, 0, k); E(b.head, 0, -A * 1.1, 0, k); E(b.tR, -s * .5 * m, 0, -.08 - A * .12, k); E(b.sR, .1 + Math.max(0, c) * .8 * m, 0, 0, k); E(b.tL, s * .5 * m, 0, .08 + A * .12, k); E(b.sL, .1 + Math.max(0, -c) * .8 * m, 0, 0, k); E(b.uL, -.25 - A * 1.2, 0, .15 + A * .9, kk); E(b.lL, -.5 + A * .45, 0, 0, kk); const dr = w * (1 - hit); E(b.uR, -.25 - A * 1.15, A * .3, -.12 - dr * .75, kk); E(b.lR, -.5 - dr * 1.6, 0, 0, kk); return; }
  const slam = K.heavy || e.atk === 1 || e.kind === 'boss';
  b.hips.position.y = b.hips.userData.rest.y - .03 + Math.abs(c) * .035 * m - w * .07 - H * .1; E(b.hips, .06 + m * .1, w * (slam ? 0 : -.5) + H * (slam ? 0 : .55), s * .035 * m, k); E(b.chest, .1 + idle * .025 - w * .22 + H * .5 - stg * .5, w * (slam ? 0 : -.55) + H * (slam ? 0 : .7) - s * .1 * m, stg * .2, kk); E(b.head, -.05 - w * .05 - H * .3 + stg * .4, s * .05 - w * .3 * (slam ? 0 : -1), idle * .05, k);
  E(b.tR, -s * .55 * m - w * .1 + H * .35, 0, -.06, k); E(b.sR, .12 + Math.max(0, c) * .85 * m + H * .2, 0, 0, k); E(b.tL, s * .55 * m - .1 - w * .1 - H * .5, 0, .06, k); E(b.sL, .15 + Math.max(0, -c) * .85 * m + H * .45, 0, 0, k);
  if (slam) { E(b.uR, -.35 + s * .2 * m - w * 2.35 - H * .75, 0, -.12 + w * .1, kk); E(b.lR, -.55 - w * .75 + H * .4, 0, 0, kk); } else { E(b.uR, -.3 + s * .25 * m - w * .75 - H * 1.15, w * -.4 + H * .5, -.15 - w * 1.15 + H * .75, kk); E(b.lR, -.6 - w * .7 + H * .45, 0, 0, kk); }
  E(b.wpn, -.1 - w * .45 + H * .55, 0, 0, kk);
  if (e.kind === 'boss') { E(b.uL, -.55 - w * 2.0 - H * .7, 0, -.25, kk); E(b.lL, -.9 - w * .4 + H * .5, 0, -.35, kk); } else if (e.shield) { E(b.uL, -.55 - s * .1 * m + H * .3, 0, .12, k); E(b.lL, -1.05, -.5, 0, k); } else { E(b.uL, -.15 - s * .4 * m - w * .3 + H * .4, 0, .16, k); E(b.lL, -.4 - w * .4, 0, 0, k); }
}
export function shatter(e, dir, force = 1) { // let every bone fall on its own
  if (e.kind === 'spider') { const c = Math.cos(e.yaw), s = Math.sin(e.yaw); e.deb = []; e.dt = 0; e.cs = Math.random() < .5 ? -1 : 1; e.cdx = (dir.x * c - dir.z * s) * force; e.cdz = (dir.x * s + dir.z * c) * force; return; }
  const m = e.mesh; m.updateMatrixWorld(true); const B = e.bones; if (e.K.cast) { for (const n of ['kc', 'kh', 'kR', 'kL']) B.kw.attach(B[n]); e.rags = [B.kw]; } else if (e.K.human) { B.kh.attach(B.kc); B.kw.attach(B.kR); B.kw.attach(B.kL); e.rags = [B.kh, B.kw]; } const w = Object.values(B).filter(b => !e.lost?.has(b.name) && !(e.K.human && SUB.has(b.name))).map(b => ({ b, M: b.matrixWorld.clone() })); e.deb = w.map(({ b, M }) => { m.attach(b); const isT = e.kind === 'cultist' || e.kind === 'spider'; return { b, v: new V3(dir.x * (1.2 + Math.random() * 2.4) * force + (Math.random() - .5) * 1.8, isT ? 1 : 1.2 + Math.random() * 2.2, dir.z * (1.2 + Math.random() * 2.4) * force + (Math.random() - .5) * 1.8).divideScalar(e.K.scale), w: new V3((Math.random() - .5) * 9, (Math.random() - .5) * 7, (Math.random() - .5) * 9), rest: 0 }; }); e.dt = 0; }
const FLOORY = { head: .1, chest: .1, hips: .08 };
export function debris(e, dt) { e.dt += dt; if (e.kind === 'spider') { if (e.dt < 3) curl(e, dt); return; } if (e.rags) for (const b of e.rags) b.scale.y = Math.max(.12, b.scale.y - dt * 1.1); if (e.dt > 3 && e.dt < 90) return; const q = new THREE.Quaternion(), a = new V3(), inv = e.mesh.quaternion.clone().invert(); for (const d of e.deb) { d.v.y -= 9.8 * dt / e.K.scale; a.copy(d.v).applyQuaternion(inv).multiplyScalar(dt); d.b.position.add(a); const l = d.w.length(); if (l > .05) d.b.quaternion.premultiply(q.setFromAxisAngle(a.copy(d.w).divideScalar(l), l * dt)); const fy = FLOORY[d.b.name] ?? .05; if (d.b.position.y < fy) { d.b.position.y = fy; d.v.y *= -.32; d.v.x *= .55; d.v.z *= .55; d.w.multiplyScalar(.45); } } }
// first-person arms: gauntlet + sword on the right, torch on the left
export function viewmodel() { // what the hands hold: R gets a sword from weapons.js, L a torch. The arms themselves are in arms.js
  const V = { iron: surf('corroded', { vm: 1 }), branch: surf('branch', { vm: 1, color: 0xc99a72 }), leather: surf('leather', { vm: 1, color: 0x8a7058 }), rag: surf('hessian', { vm: 1, color: 0x5a4836 }), char: surf('carved', { color: 0x30201a, glow: 0xff4a10, glowI: .16, vm: 1 }) };
  const build = parts => { const g = new THREE.Group(), by = {}; for (const { m, g: q } of parts) (by[m] ||= []).push(boxUV(q, 3.2)); for (const m in by) { const x = new THREE.Mesh(mergeGeometries(by[m]), V[m]); x.frustumCulled = false; x.receiveShadow = false; g.add(x); } return g; };
  const R = new THREE.Group(), L = new THREE.Group();
  L.torch = build(torchParts());
  L.strap = build([-.125, -.085, -.045].map((y, i) => ({ m: 'leather', g: at(new THREE.TorusGeometry(1, .075, 8, 40), 0, y, .026, 1.571 + (i - 1) * .05, 0, 0, new V3(.0305, .0475, .05)) }))); L.add(L.torch, L.strap); L.strap.visible = false; return { R, L, V };
}
