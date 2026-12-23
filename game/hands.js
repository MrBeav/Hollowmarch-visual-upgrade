// What the player's hands do besides fighting: drink, reach, pray, turn a key, and fidget when there is nothing to do.
// Each act lowers whatever the hand holds, brings up a bare hand or a prop, plays its part, then takes the thing back up.
import * as THREE from 'three';
import { lathe, boxUV, at } from './world.js';
import { surf } from './materials.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sin = Math.sin;
const k = (t, ...f) => { if (t <= f[0][0]) return f[0][1]; for (let i = 1; i < f.length; i++) if (t < f[i][0]) { const [a, u] = f[i - 1], [b, v] = f[i]; let s = (t - a) / (b - a); s = s * s * (3 - 2 * s); return u.map ? u.map((x, j) => x + (v[j] - x) * s) : u + (v - u) * s; } return f[f.length - 1][1]; };
// p: where the grip sits in front of you, r: its turn. m mirrors a left-hand act for the right. at: when the deed itself is done
export const ACTS = {
  drink: { d: 1.5, at: .72, prop: 'vial', r: .0245, p: t => k(t, [.2, [-.36, -.8, -.36]], [.42, [-.19, -.26, -.42]], [.52, [-.17, -.23, -.40]], [.72, [-.085, -.185, -.33]], [1.06, [-.08, -.165, -.32]], [1.2, [-.24, -.22, -.42]], [1.32, [-.40, -.8, -.3]]), t: t => k(t, [.2, [.2, 0, .5]], [.45, [.1, -.2, -.15]], [.72, [1.15, -.12, -.1]], [1.06, [1.75, -.1, -.08]], [1.2, [.3, 0, .7]], [1.32, [-.3, 0, 1]]) },
  reach: { d: 1.15, at: .42, side: 'R', open: 5, p: t => k(t, [.16, [-.4, -.8, -.3]], [.4, [-.13, -.33, -.62]], [.55, [-.13, -.31, -.64]], [.85, [-.15, -.08, -.56]], [1.0, [-.4, -.8, -.3]]), t: t => k(t, [.16, [-.6, 0, .9]], [.4, [-1.1, .1, 1.2]], [.85, [-.4, .1, 1.35]], [1.0, [0, 0, .9]]) },
  turn: { d: 1.35, at: .95, side: 'R', prop: 'key', r: .0135, p: t => k(t, [.16, [-.4, -.8, -.3]], [.42, [-.12, -.24, -.46]], [.6, [-.10, -.22, -.60]], [1.0, [-.10, -.22, -.60]], [1.2, [-.4, -.8, -.3]]), t: t => k(t, [.16, [-1.2, 0, 0]], [.6, [-1.45, 0, 0]], [.72, [-1.45, 0, 0]], [.95, [-1.45, 1.5, 0]], [1.2, [-1, 1, 0]]) },
  tug: { d: 1.0, at: .32, side: 'R', open: 1, p: t => { const j = t > .35 && t < .75 ? sin(t * 48) * .014 : 0; return k(t, [.14, [-.4, -.8, -.3]], [.32, [-.12, -.24, -.60 + j]], [.75, [-.12, -.24, -.57 + j]], [.9, [-.4, -.8, -.3]]); }, t: t => [-.2, .1, 1.3] },
  pray: { d: 2.3, at: 1.25, side: 'R', open: 7, both: 1, p: t => k(t, [.2, [-.4, -.8, -.3]], [.6, [-.12, -.36, -.46]], [1.2, [-.11, -.24, -.46]], [1.75, [-.12, -.20, -.48]], [2.1, [-.4, -.8, -.3]]), t: t => k(t, [.2, [-.6, 0, .8]], [.7, [-.95, .3, 1.15]], [1.3, [-.8, .3, 1.3]], [2.1, [-.2, 0, .8]]), head: t => k(t, [.2, 0], [.8, -.2], [1.4, -.14], [2.1, 0]) },
  // fidgets: the sword stays in the hand. add: offsets on top of the resting pose
  turnover: { d: 4.4, keep: 1, side: 'R', add: t => ({ p: k(t, [0, [0, 0, 0]], [.9, [-.14, .13, .03]], [3.4, [-.13, .12, .03]], [4.4, [0, 0, 0]]), r: k(t, [0, [0, 0, 0]], [.9, [.35, .3, .85]], [1.5, [.35, .3, .85]], [2.3, [.2, -1.1, .9]], [3.2, [.25, -1.0, .85]], [4.4, [0, 0, 0]]) }) },
  loosen: { d: 2.6, keep: 1, side: 'R', add: t => { const u = Math.min(1, t * 3, (2.6 - t) * 2); return { p: [sin(t * 4.8) * .02 * u, .03 * u, 0], r: [sin(t * 4.8) * .3 * u, 0, Math.cos(t * 4.8) * .3 * u - .3 * u + .1 * u] }; } },
  regrip: { d: 1.8, keep: 1, side: 'R', add: t => ({ p: [0, .02 * sin(t / 1.8 * 3.14), 0], r: [.08 * sin(t / 1.8 * 3.14), 0, 0], open: Math.max(0, sin(t * 7)) * -6 * sin(t / 1.8 * 3.14) }) },
  lift: { d: 3.6, keep: 1, side: 'L', add: t => { const u = k(t, [0, 0], [.8, 1], [2.8, 1], [3.6, 0]); return { p: [(-.02 + sin(t * 1.7) * .08) * u, .15 * u, -.03 * u], r: [-.1 * u, 0, sin(t * 1.7) * -.18 * u] }; } },
  flick: { d: .75, keep: 1, side: 'R', add: t => ({ p: k(t, [0, [0, 0, 0]], [.2, [-.1, .1, .04]], [.32, [.12, -.10, -.03]], [.75, [0, 0, 0]]), r: k(t, [0, [0, 0, 0]], [.2, [.5, .1, .7]], [.32, [-.75, 0, -.9]], [.45, [-.7, 0, -.8]], [.75, [0, 0, 0]]) }) } };
export class Hands {
  constructor(vm, arms, key) { this.vm = vm; this.arms = arms; this.a = null; this.idle = 0; this.next = 6; this.run = 0; this.props = {}; const add = (n, g) => { g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.renderOrder = -20; o.castShadow = false; } }); g.visible = false; this.props[n] = g; };
    // Keep the bottle opaque enough to read in darkness, but let the red contents and highlights show through.
    const glass = new THREE.MeshPhysicalMaterial({color:0xb4a18d,roughness:.16,metalness:.04,clearcoat:.85,clearcoatRoughness:.12,transparent:true,opacity:.30,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor}), red = new THREE.MeshStandardMaterial({color:0x8e0d08,emissive:0x270402,roughness:.18}), cork = surf('wood', { vm: 1 }), brass=surf('steel',{vm:1,color:0xa98957,metal:1}), mesh = (g, m) => new THREE.Mesh(boxUV(g, 3), m), v = new THREE.Group();
    this.liquid = mesh(lathe([[0, 0], [.0235, .004], [.0262, .015], [.0262, .118], [.0215, .131], [0, .1311]], 24), red); v.add(mesh(lathe([[0, -.001], [.022, .002], [.0252, .015], [.0252, .120], [.021, .134], [.0115, .146], [.0115, .164], [.0155, .167], [.0155, .173], [.010, .1735], [.009, .150]], 24), glass), this.liquid, this.cork = mesh(at(new THREE.CylinderGeometry(.0105, .009, .024, 12), 0, .179, 0), cork)); this.liquid.scale.x=this.liquid.scale.z=.90;
    for(const [y,rad] of [[.151,.013],[.025,.026]])v.add(mesh(at(new THREE.TorusGeometry(rad,.0018,8,28),0,y,0,Math.PI/2),brass));
    v.children.forEach(o=>o.position.y=-.062);this.liquid.position.y=-.062;add('vial',v);
    const q = new THREE.Group(); q.add(...key); q.scale.setScalar(.5); q.position.y = -.17; q.rotation.y = 1.57; const g = new THREE.Group(); q.rotation.x = Math.PI; q.position.y = .17; g.add(q); add('key', g); }
  group() { const g = new THREE.Group(); for (const n in this.props) { const c = this.props[n].clone(); c.visible = true; g.add(c); } return g; } // for the loading screen, so nothing is prepared mid-game
  busy() { return !!this.a && !ACTS[this.a.n].keep; }
  start(n, done, side) { const A = ACTS[n], S = A.side || side || 'L'; this.end(); this.a = { n, t: 0, S, done, lost: this.arms[S].stage === 1 }; this.idle = 0; return true; }
  end() { const a = this.a; if (!a) return; this.a = null; for (const n in this.props) this.props[n].visible = false; this.vm.w.visible = true; if (ACTS[a.n].r) this.arms[a.S].hold(a.S === 'R' ? this.vm.w.userData.grip : .019); }
  // swinging or blocking always wins: the sword hand drops what it was doing. A drink in the other hand carries on
  cancel() { if (this.a && this.a.S === 'R') this.end(); else if (this.a && ACTS[this.a.n].keep) this.end(); }
  step(dt, still, calm) { if (this.a) { const a = this.a, A = ACTS[a.n]; a.t += dt; if (A.at && !a.did && a.t >= A.at) { a.did = 1; a.done?.(); } if (this.a && a.t >= A.d) this.end(); this.idle = 0; return; }
    if (!still || !calm) { this.idle = 0; return; } this.idle += dt; if (this.idle > this.next) { this.next = 5 + Math.random() * 7; const l = ['turnover', 'loosen', 'regrip', 'lift'].filter(n => n !== this.was && !(n === 'lift' && this.arms.L.stage)); this.start(this.was = l[Math.random() * l.length | 0]); } }
  // changes the resting position p and turn r of one side. Returns the finger opening, or null when this hand is free
  place(S, p, r) { const a = this.a, vm = this.vm, rest = S === 'R' ? vm.w : vm.L.torch; if (!a) return null; const A = ACTS[a.n]; if (a.S !== S && !A.both) return null; const m = S === 'R' ? -1 : 1, t = a.t;
    if (A.keep) { const o = A.add(t); for (let i = 0; i < 3; i++) { p[i] += o.p[i]; r[i] += o.r[i]; } return o.open || 0; }
    const lo = .18, hi = A.d - .16, off = t > lo && t < hi; if (S === 'R') rest.visible = !off; const P = [m * -.40, -.8, -.34]; let q, u;
    if (t <= lo || t >= hi) { const s = t <= lo ? t / lo : (A.d - t) / (A.d - hi), e = s * s * (3 - 2 * s), w = clamp(e, 0, 1); q = P; u = [r[0] - .4, r[1], r[2]]; for (let i = 0; i < 3; i++) { p[i] += (q[i] - p[i]) * w; r[i] += (u[i] - r[i]) * w; } }
    else { q = A.p(t); u = A.t(t); p[0] = q[0] * m; p[1] = q[1]; p[2] = q[2]; r[0] = u[0]; r[1] = u[1] * m; r[2] = u[2] * m; }
    // A key seats and settles at its existing action marker; no interaction timing changes.
    if(off&&a.n==='turn'&&S===a.S&&t>=A.at){const e=Math.max(0,1-(t-A.at)/.19);p[2]+=.014*Math.sin((t-A.at)*27)*e;r[2]+=.055*Math.sin((t-A.at)*25)*e;}
    if (A.prop && a.S === S) { const g = this.props[A.prop], G = vm[S]; if (g.parent !== G) G.add(g); if (off !== g.visible) { g.visible = off; this.arms[S].hold(off ? A.r : S === 'R' ? vm.w.userData.grip : .019); } if (A.prop === 'vial') { this.liquid.scale.y = clamp(k(t, [.72, 1], [1.06, .06]), .06, 1); this.cork.visible = t < .5; } }
    return off ? -(A.open || 0) : 0; }
  hidden(S) { const a = this.a; if (!a) return false; const A = ACTS[a.n]; return !A.keep && (a.S === S || !!A.both) && a.t > .18 && a.t < A.d - .16; }
  head() { return this.a && ACTS[this.a.n].head ? ACTS[this.a.n].head(this.a.t) : this.a?.n === 'drink' ? k(this.a.t, [.5, 0], [.8, .11], [1.08, .13], [1.3, 0]) : 0; }
}
