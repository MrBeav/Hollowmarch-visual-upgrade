import {aimedAt,parry,tickDuel,commitAttack,feedback,swordMotion,duelHUD} from './duel.js';
import * as THREE from 'three';
import { makeTextures } from './textures.js';
import { loadAssets } from './assets.js';
import { setTex, environment, U, glow, surf } from './materials.js';
import { Post } from './post.js';
import { generate, activate, dispose, emptyOut, cull, stock, collide, los, N, C, bev, at, lathe, boxUV, swayDecor, disturbDecor } from './world.js';
import { makeEnemy, pose, react, sever, tumble, shatter, debris, viewmodel, KINDS, actorMats } from './actors.js';
import { Arm } from './arms.js';
import { stepViewFeel } from './viewfeel.js';
import { actorContacts } from './actor-light.js';
import { Body } from './body.js';
import { SURFACE } from './spaces.js';
import { trip, warm, preloadShots } from './loading.js';
import { makeChest, moveChest, coinMat, coinPile } from './chest.js';
import { sword, SHAPES, MAKES } from './weapons.js';
import { Decals, Chips, Trail, Glints, Waves, MARK } from './combat.js';
import { Flames, Dust, Sparks, Sound, CombatFX, spellHalo } from './fx.js';
import { Scene3, town, tell, hush, floorLine } from './tale.js';
import { loadTown, BODY } from './assets.js';
import { mind, clip, drop as rest, taunt, setFx, CLIPS } from './idle.js';
import { Hands } from './hands.js';
import { camp } from './camp.js';
import { loadPhysics, Props, Bits } from './physics.js';
const $ = i => document.getElementById(i), V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, qs = new URLSearchParams(location.search);
// The playable preview never reads or overwrites campaign saves.
const bellPreview = document.documentElement.hasAttribute('data-bell-preview') || qs.has('bell');
let millStart = bellPreview && qs.has('test') && qs.has('tide');
const slot = k => bellPreview ? 'bell-preview.' + k : k;
const store = { get: k => { try { return JSON.parse(localStorage.getItem(slot(k))); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(slot(k), JSON.stringify(v)); } catch {} } };
const S = Object.assign({ q: 2, gore: 2, auto: true, sens: 1, fov: 78, bri: 1, vol: .7, shk: 1 }, store.get('hm.set')); let save = store.get('hm.run');
const Q = [ // Low, Medium, High, Ultra
  { tex: 1024, msaa: 2, pom: 1, sh: 512, st: 14, sc: 1, ao: 1, taa: 0 }, { taa: 1, tex: 2048, msaa: 2, pom: 1, sh: 1024, st: 12, sc: 1, ao: 1 }, { tex: 2048, msaa: 2, pom: 1, sh: 2048, st: 12, sc: 1, ao: 1, taa: 1, shaft: 1, ssr: 1 },
  { tex: 4096, msaa: 2, pom: 1, sh: 2048, st: 24, sc: 1, ao: 1, taa: 1, shaft: 2, torches: 3, ssr: 1, det: 1, psh: 1 }];
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(S.fov, 1, .05, 70), post = new Post(renderer), snd = new Sound(), flames = new Flames(), sparks = new Sparks(), dust = new Dust(), combatFX = new CombatFX(); scene.add(cam, flames.mesh, sparks.mesh, dust.mesh, combatFX.group); cam.rotation.order = 'YXZ';
const torch = new THREE.PointLight(0xffc48c, 34, 17, 2); torch.shadow.camera.near = .12; torch.shadow.camera.far = 15; torch.shadow.bias = -.004; torch.shadow.normalBias = .035; torch.shadow.radius = 3; scene.add(torch);
const pool = [0, 1].map(() => { const l = new THREE.PointLight(0xff7a30, 0, 10, 2); scene.add(l); return l; });
// wall torches near you that cast live shadows (Ultra). They add no light of their own: they only shade the baked light
const wallT = [U.uT1, U.uT2, U.uT3].map((u, i) => { const l = new THREE.PointLight(0xffffff, 0, 15, 2); l.castShadow = true; l.visible = false; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = .25; l.shadow.bias = -.006; l.shadow.normalBias = .04; l.shadow.radius = 4; l.shadow.autoUpdate = false; scene.add(l); return { l, u, f: 0, t: null, i }; });
// enemies' shadow shapes are switched on only while shadows are drawn, so the main picture never pays for them
{ const m = renderer.shadowMap, draw = m.render, each = (o, v) => { for (const c of o.children) if (c.userData.sh) c.userData.sh.visible = v; else if (c.userData.crowd) each(c, v); }; m.render = (l, s, c) => { if (!m.autoUpdate && !m.needsUpdate || !l.length) return draw.call(m, l, s, c); each(s, true); if (!body?.group.visible) draw.call(m, l, s, c); else { const own = l.filter(x => x === torch), rest = l.filter(x => x !== torch); if (own.length) draw.call(m, own, s, c); if (rest.length) { cast(true); draw.call(m, rest, s, c); cast(false); } } each(s, false); }; } // your own torch throws only the shadow of your body; other lights catch your head, arms and sword too
const cast = v => { for (const x of body.shade) x.visible = v; for (const g of [arms.R.group, arms.L.group, vm.w]) g?.traverse(o => { if (o.isMesh) o.castShadow = v; }); };
// what you hold hangs from rig, not straight from the camera: look far down and your hands stay out in front of your chest
const rig = new THREE.Group(); cam.add(rig); let body = null;
let hands, arms, gone = null, lash = 0; const vis = v => { vm.R.visible = vm.L.visible = v; body?.show(v && state !== 'tale'); if (arms) arms.R.group.visible = arms.L.group.visible = v; };
let phys = null, bits; let decals, chips, trail, foeTrail, glints, waves; // made once the textures exist
let W, P, foes = [], bolts = [], items = [], chests = [], vm, state = 'load', T = 0, scale = 1, shake = 0, hurt = 0, stop = 0, seenCells, mapDirty = true, hold = null, objs = new THREE.Group(), auraMat; scene.add(objs);
// ---------------------------------------------------------------- sizing
function resize() { const q = Q[S.q], dpr = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight; const pr = dpr * q.sc * scale; renderer.setPixelRatio(1); renderer.setSize(Math.max(2, w * dpr | 0), Math.max(2, h * dpr | 0), false); post.size(Math.max(16, w * pr | 0), Math.max(16, h * pr | 0), q.msaa); cam.aspect = w / h; cam.fov = S.fov; cam.updateProjectionMatrix(); sparks.u.uH.value = dust.mesh.material.uniforms.uH.value = h * pr; }
function quality() { const q = Q[S.q]; U.uPom.value = q.pom; torch.castShadow = true; if (torch.shadow.mapSize.x !== q.sh) { torch.shadow.mapSize.set(q.sh, q.sh); torch.shadow.map?.dispose(); torch.shadow.map = null; } const d = post.vol.defines; if (d.STEPS !== q.st || !!d.AO !== !!q.ao) { d.STEPS = q.st; if (q.ao) d.AO = 1; else delete d.AO; post.vol.needsUpdate = true; } if ((d.SHAFT || 0) !== (q.shaft || 0)) { if (q.shaft) d.SHAFT = q.shaft; else delete d.SHAFT; post.vol.needsUpdate = true; } if (W) W.mats.beam.visible = !q.shaft; post.smooth = !!q.taa; post.lamps = q.shaft ? [torch, ...wallT.map(t => t.l)] : null; U.uLB.value = q.taa ? .72 : 1; post.fin.uniforms.uSharp.value = q.taa ? .5 : .35; const e = post.mix.defines; if (!!e.SSR !== !!q.ssr) { if (q.ssr) e.SSR = 1; else delete e.SSR; post.mix.needsUpdate = true; } U.uDet.value = q.det || 0; U.uPsh.value = q.psh || 0; wallT.forEach(t => { t.l.visible = !!q.torches; t.u.value.w = t.f = 0; t.t = null; }); scale = 1; resize(); if (texSize && texSize !== q.tex) retexture(); }
let texSize = 0, texBusy = false; const texMax = () => Math.min(+qs.get('tex') || Q[S.q].tex, renderer.capabilities.maxTextureSize), aniso = () => Math.min(S.q === 3 ? 16 : 8, renderer.capabilities.getMaxAnisotropy());
async function retexture() { if (texBusy) return; texBusy = true; while (texSize !== texMax()) { const z = texMax(), n = $('tn'); const t = await makeTextures(renderer, z, aniso(), (k, f) => n.textContent = `Carving ${z}-pixel textures, ${Math.round(f * 100)}%`); setTex(t); texSize = z; n.textContent = 'All settings apply straight away.'; } texBusy = false; }
// only torches with something moving beside them are redrawn, and only one of them in any frame
let turn = 0; const lit = [];
function resetActorTorches(){for(const t of wallT){t.t=null;t.f=0;t.u.value.w=0;} U.uActorPower.value.set(0,0,0);}
function wallShadows(dt, eye=P) { if (!Q[S.q].torches || !eye || !W?.seen) return; lit.length = 0; for (const f of W.flames) { if (f[1] <= 1 || !W.seen[(f[2] / C | 0) * N + (f[0] / C | 0)]) continue; const d = Math.hypot(f[0] - eye.x, f[2] - eye.z); if (d < 15) { let i = lit.length; while (i && lit[i - 1].d > d) i--; if (i < 3) { lit.splice(i, 0, { f, d }); if (lit.length > 3) lit.pop(); } } }
  for (const s of wallT) { if (!(s.t && lit.some(o => o.f === s.t))) { s.f = Math.max(0, s.f - dt * 4); if (s.f === 0) { s.t = lit.find(o => !wallT.some(w => w.t === o.f))?.f || null; if (s.t) { s.l.position.set(s.t[0], s.t[1] + .12, s.t[2]); s.l.shadow.needsUpdate = true; s.age = 0; } } } else s.f = Math.min(1, s.f + dt * 3); const phase=s.l.position.x*2.73+s.l.position.z*4.17;
    const flicker=.93+.052*Math.sin(T*8+phase)+.038*Math.sin(T*17.2+phase*2)+.025*Math.sin(T*3.7-phase);
    s.power=s.f*flicker;
    s.u.value.set(s.l.position.x, s.l.position.y, s.l.position.z, s.power); s.age = (s.age || 0) + 1; }
  for (let k = 0; k < 3; k++) { const s = wallT[turn = (turn + 1) % 3]; if (s.t && s.age > 1 && (s.age > 40 || stirring(s.l.position))) { s.l.shadow.needsUpdate = true; s.age = 0; break; } } }
function stirring(p) { const near = (x, z, r) => (x - p.x) ** 2 + (z - p.z) ** 2 < r; if (body?.group.visible && near(P.x, P.z, 70)) return true; for (const e of foes) if (e.mesh.visible && (e.alive || e.dt < 4) && near(e.x, e.z, 110)) return true; for (const i of items) if (near(i.g.position.x, i.g.position.z, 60)) return true; for (const b of bolts) if (near(b.m.position.x, b.m.position.z, 60)) return true; if (phys?.stirs(p, 60)) return true; return !!W.traps?.l.length && W.traps.l.some(t => near(t.x, t.z, 60)); }
let frameNo = 0;
addEventListener('resize', resize);
// ---------------------------------------------------------------- player
const newPlayer = () => ({ x: 0, z: 0, y: 1.66, gy: 0, vy: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, max: 100, st: 100, stm: 100, mp: 60, mpm: 60, dmg: 20, wn: 'Grave-cold Longsword', arm: 0, lvl: 1, xp: 0, gold: 0, pots: 2, kills: 0, crit: .08, leech: 0, bolt: 32, speed: 1, thorns: 0, regen: 0, depth: 1, atMill: millStart, seed: bellPreview ? 2 : Math.random() * 1e6 | 0 });
const TMP = ['x', 'z', 'vx', 'vz', 'gy', 'vy']; const keep = () => { if (arms) P.inj = { R: arms.R.dump(), L: arms.L.dump(), B: body.dump() }; save = JSON.parse(JSON.stringify(P)); delete save.anim; store.set('hm.run', save); $('cont').hidden = false; };
const need = l => 40 + l * 32;
const PERKS = [['Oxblood', 'Gain 25 maximum health and heal it now.', p => { p.max += 25; p.hp += 25; }], ['Whetted Edge', 'Your weapon deals 18% more damage.', p => p.edgePerk = (p.edgePerk||1)*1.18], ['Leech Iron', 'Each hit restores 2 health.', p => p.leech += 2], ['Kindled Veins', 'Firebolt deals 45% more damage.', p => p.bolt *= 1.45], ['Deep Lungs', 'Gain 30 maximum stamina.', p => p.stm += 30], ['Cruel Eye', 'Critical chance rises by 10%.', p => p.crit += .1], ['Warded Skin', 'Take 10% less damage.', p => p.arm = 1 - (1 - p.arm) * .9], ['Ember Well', 'Gain 25 mana, and it returns faster.', p => { p.mpm += 25; p.regen += 1.5; }], ['Fleet Foot', 'Move 9% faster.', p => p.speed *= 1.09], ['Bitter Plate', 'Attackers you block take 12 damage.', p => p.thorns += 12]];
// ---------------------------------------------------------------- level
let oldW = null; const sweepOld = () => { if (oldW) dispose(oldW); oldW = null; };
function clearCombatFX() { burning.clear(); U.uContactCount.value=0; combatFX.clear(); trail?.clear(); foeTrail?.clear(); }
function groundFX(x,z,r,kind='dust',life=.6) { if (!W.open(x / C | 0,z / C | 0)) return; const y=W.fy(x,z); if (Number.isFinite(y) && y>-2) combatFX.ground(new V3(x,y+.045,z),r,kind,life); }
function build(depth) {
  clearCombatFX(); resetActorTorches(); arrive.t && clearTimeout(arrive.t); if (W) { W.blade?.removeFromParent(); scene.remove(W.group); sweepOld(); emptyOut(W); oldW = W; } foes.forEach(e => { scene.remove(e.mesh); e.loose?.forEach(d => d.b.removeFromParent()); e.mesh.skeleton.dispose(); }); bolts.forEach(b => objs.remove(b.m)); objs.clear(); if (gone && lash > 0) { lash = 0; arms.L.stage = 2; arms.L.show(); } gone = null; foes = []; bolts = []; items = []; chests = [];
  phys?.free(); phys = null; decals?.clear(); waves?.clear(); W = generate(P.seed, depth); U.uMill.value.set(W.works?.x??-100,W.works?.z??-100,1,1); U.uToll.value.z = -100; for (const v of U.uFootWaves.value) v.z = -100; phys = new Props(W, bits ||= new Bits()); scene.add(bits.group); post.floor(W, N * 8); W.mats.beam.visible = !Q[S.q].shaft; W.moons = W.skies.slice(); W.bell = W.chests.find(c => c.bell); W.ledger = W.rooms.find(o => o.ledger)?.ledger; post.fx.uTC.value.set(...W.th.torch); activate(W); scene.add(W.group); flames.set([...W.flames, [0, -9, 0, .3]], W.th.torch); post.fx.uDens.value = W.th.dens; dust.mesh.material.uniforms.uE.value = depth % 3 === 0 ? 1 : 0; dust.mesh.material.uniforms.uMood.value=W.th.look||0;
  W.spawns.forEach((s, i) => { const e = makeEnemy(s.kind, i, depth); e.spawnIndex=i; e.x = s.x; e.z = s.z; e.home = [s.x, s.z]; e.y = W.fy(s.x, s.z); e.safe = [s.x, s.z]; e.mesh.position.set(s.x, e.y, s.z); pose(e, 1); scene.add(e.mesh); foes.push(e); });
  W.chests.forEach(c => { const b = makeChest(); b.g.position.set(c.x, c.y || 0, c.z); b.g.rotation.y = c.ry; objs.add(b.g); chests.push({ ...c, ...b, open: 0, t: 0 }); });
  const s = W.start; P.x = s.cx * C + 1.5; P.z = s.cz * C + 1.5; collide(W, P, .5); let best = -1; for (let i = 0; i < 32; i++) { const a = i / 32 * 6.283; let d = 0; while (d < 25 && los(W, P.x, P.z, P.x - Math.sin(a) * d, P.z - Math.cos(a) * d)) d += .6; if (d > best) { best = d; P.yaw = a; } } P.pitch = 0; P.gy = P.vy = 0; P.safe = [P.x, P.z]; P.vx = P.vz = 0; P.key = false; P.depth = depth;
  if (bellPreview && P.atMill && W.works) {
    P.x=W.works.x; P.z=W.works.z+10.8; P.yaw=0; P.pitch=.13;
    P.safe=[P.x,P.z];
  } else if (bellPreview && W.bell) {
    P.x = W.bell.x + 1.6;
    P.z = W.bell.z + 9;
    collide(W, P, .5);
    P.yaw = Math.atan2(P.x - W.bell.x, P.z - W.bell.z);
    P.pitch = .14;
    P.safe = [P.x, P.z];
  }
  seenCells = new Uint8Array(N * N); mapDirty = true; W.fk = -1; cull(W, P.x, P.z);
}
function anim() { return P.anim ||= { st: 'idle', t: 0, combo: 0, block: 0, bt: 9, bob: 0, swayX: 0, swayY: 0, dash: 0, inv: 0, cast: 0, cd: 0, step: 0, hv: 0, regen: 0, land: 0 }; }
// Manual snapshots are independent of the floor-start checkpoint.
// Store gameplay state only. Rebuild meshes and rigid bodies from the seed.
const manualKey=slot('hm.manual.v1');
const fields=(obj,names)=>Object.fromEntries(names.split(' ').filter(k=>obj[k]!==undefined).map(k=>[k,obj[k]]));
const foeKeys='x y z yaw home safe hp max seen slow cd ph3 pulse warning breach nextFire shield rimTime guardOpen';
function snapshotRun(){
  const {anim:motion,...player}=P;
  player.inj={R:arms.R.dump(),L:arms.L.dump(),B:body.dump()};
  const w=W.works,v=w?.pressure;
  return {
    version:1,when:Date.now(),player,location:w?.inside?'Tideworks':W.th.name,
    motion:fields(motion||{},'cd cinder regen'),lash,
    map:Array.from(seenCells),tolled:!!W.tolled,
    chests:chests.map(c=>fields(c,'open out t')),
    walls:W.secrets.map(s=>fields(s,'c hp gone read')),
    altars:W.rooms.map(o=>!!o.altar?.used),
    mill:w&&{cleared:w.cleared,read:w.rack?.read,valves:w.valves.map(q=>fields(q,'closed progress')),
      vent:v.active&&!v.spent?{x:v.root.position.x,y:v.root.position.y,z:v.root.position.z,time:v.time}:null},
    loot:items.map(i=>fields(i,'k x z n dmg r base ry')),
    props:W.breakables.map(b=>b.alive?{...fields(b,'x y z hp'),fuse:burning.get(b),
      rotation:b.body&&fields(b.body.rotation(),'x y z w')}:null),
    enemies:foes.filter(e=>e.alive).map(e=>({
      index:e.spawnIndex,type:e.lockkeeper?'lockkeeper':e.add?'summon':'native',
      ...fields(e,foeKeys),lost:[...(e.lost||[])],
      stagger:e.st==='stagger'?Math.max(0,(e.sg||.5)-e.t):0
    }))
  };
}
function readManual(){
  const data=JSON.parse(localStorage.getItem(manualKey));
  if(!data)return null;
  const p=data.player;
  if(data.version!==1||!Number.isInteger(p?.depth)||p.depth<1||!Number.isFinite(p.seed)||
     !Number.isFinite(p.x)||!Number.isFinite(p.z)||!(p.hp>0)||data.map?.length!==N*N||
     !['enemies','props','chests','walls','altars','loot'].every(k=>Array.isArray(data[k])))
    throw Error('Unreadable save');
  return data;
}
function updateSlot(){
  const button=$('manualLoad'),info=$('manualInfo');
  button.hidden=true;
  info.textContent='';
  try{
    const data=readManual();
    if(!data)return;
    button.hidden=false;
    info.textContent=data.location+' · Floor '+data.player.depth+' · Level '+data.player.lvl+' · '+
      new Date(data.when).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'});
  }catch{info.textContent='Could not read the saved game in this browser.'}
}
function saveManual(){
  if(state!=='pause'||P.hp<=0)return;
  const notice=$('saveNotice');
  if(foes.some(e=>e.kind==='boss'&&!e.alive)){
    notice.textContent='Finish the victory sequence before saving.';return;
  }
  try{
    const data=snapshotRun(),encoded=JSON.stringify(data);
    localStorage.setItem(manualKey,encoded);
    if(localStorage.getItem(manualKey)!==encoded)throw Error('Storage unavailable');
    notice.textContent='Saved on this browser at '+new Date(data.when).toLocaleTimeString()+'. Safe to abandon.';
    updateSlot();
  }catch(e){
    console.warn(e);
    notice.textContent='Save failed. Check browser storage before leaving.';
  }
}
function restoreManual(data){
  const p=data.player;
  P={...newPlayer(),...p};
  arms.R.load(P.inj?.R);arms.L.load(P.inj?.L);body.load(P.inj?.B);
  lash=0;hands.end();equip();build(p.depth);
  if(data.chests.length!==chests.length||data.props.length!==W.breakables.length||
    data.walls.some((q,i)=>q.c!==W.secrets[i]?.c)||!!W.works!==!!data.mill)
    throw Error('Floor layout changed');
  Object.assign(P,p);
  Object.assign(anim(),data.motion);
  lash=data.lash||0;
  if(lash>0){arms.L.stage=2;arms.L.show();lash=0;}
  W.tolled=data.tolled;
  W.rooms.forEach((o,i)=>{if(o.altar)o.altar.used=data.altars[i]});
  seenCells.set(data.map);mapDirty=true;
  W.secrets.forEach((wall,i)=>{
    wall.hp=data.walls[i].hp;wall.read=data.walls[i].read;
    if(data.walls[i].gone)openSecret(wall);
  });
  chests.forEach((c,i)=>{
    const saved=data.chests[i];
    if(saved.open){c.open=1;c.out=saved.out;moveChest(c,saved.t||0);}
  });
  W.breakables.forEach((b,i)=>{
    const q=data.props[i];
    if(!q){phys.remove(b);b.alive=false;return;}
    Object.assign(b,fields(q,'x y z hp'));
    if(b.body){
      b.body.setTranslation({x:b.x,y:b.y+b.c,z:b.z},true);
      if(q.rotation)b.body.setRotation(q.rotation,true);
      phys.live=true;
    }
    if(q.fuse>0)burning.set(b,q.fuse);
  });
  const w=W.works;
  if(w){
    w.cleared=!!data.mill.cleared;
    if(w.rack)w.rack.read=!!data.mill.read;
    w.valves.forEach((q,i)=>Object.assign(q,data.mill.valves[i]));
    const v=data.mill.vent;
    if(v){w.pressure.prime(v.x,v.y-.055,v.z);w.pressure.time=v.time;}
    w.tick(0,P);
  }
  const native=foes;
  foes=[];
  for(const q of data.enemies){
    const e=q.type==='native'?native[q.index]:q.type==='lockkeeper'?
      makeEnemy('lockkeeper',0,1):makeEnemy('skeleton',0,Math.max(1,p.depth-1));
    if(!e)throw Error('Enemy layout changed');
    if(q.type==='lockkeeper'){e.lockkeeper=true;e.kind='brute';w.guardian=e;}
    if(q.type==='summon')e.add=true;
    Object.assign(e,fields(q,foeKeys));
    e.st=q.stagger?'stagger':e.seen?'chase':'idle';e.sg=q.stagger;e.t=0;
    e.cd=Math.max(.6,e.cd||0);
    e.mesh.position.set(e.x,e.y,e.z);e.mesh.rotation.y=e.yaw;
    if(q.type!=='native')scene.add(e.mesh);
    for(const name of q.lost)if(e.bones[name]&&!e.lost?.has(name))sever(e,name,{x:0,z:0},scene,0);
    for(const part of e.loose||[])part.b.removeFromParent();
    e.loose=[];
    pose(e,.016);foes.push(e);
  }
  for(const e of native)if(!foes.includes(e)){scene.remove(e.mesh);e.mesh.skeleton.dispose();}
  for(const q of data.loot){
    const it=drop(q.k,q.x,q.z,null,q);
    Object.assign(it,q);it.g.position.set(it.x,it.base,it.z);it.t=0;
  }
  hold=null;ft=0;fe=null;stop=hurt=shake=0;boom=null;
  P.vx=P.vz=0;anim().inv=.65;
  W.fk=-1;cull(W,P.x,P.z);stock(W,true);post.cut=true;
}
$('manualSave').onclick=saveManual;
$('manualLoad').onclick=async()=>{
  let data;
  try{data=readManual();}catch{updateSlot();return;}
  if(!data){updateSlot();return;}
  await travel(data.player.depth,()=>restoreManual(data),1800,true);
};

function setup(fresh) { if (fresh) P = newPlayer(); else { P = { ...newPlayer(), ...save }; } delete P.anim; arms.R.load(P.inj?.R); arms.L.load(P.inj?.L); body.load(P.inj?.B); lash = 0; equip(); build(P.depth); keep(); }
const arrive = d => { play(); hands.end(); anim().draw = .8; msg(P.atMill && W.works ? "The Tideworks" : W.th.name, d); goal(); clearTimeout(arrive.t); arrive.t = setTimeout(() => state === 'play' && tell(floorLine(P.depth), 5), d + 500); };
// ---------------------------------------------------------------- the story scenes. They use the game's own renderer and hands
let tale = null; const raze = () => { clearCombatFX(); resetActorTorches(); W.blade?.removeFromParent(); phys?.free(); phys = null; scene.remove(W.group); sweepOld(); emptyOut(W); oldW = W; foes.forEach(e => { scene.remove(e.mesh); e.loose?.forEach(d => d.b.removeFromParent()); e.mesh.skeleton.dispose(); }); objs.clear(); foes = []; bolts = []; items = []; chests = []; gone = null; pool.forEach(l => l.intensity = 0); };
async function play3(kind) { state = 'travel'; K.clear(); mouse = [0, 0]; for (const s of ['menu', 'pause', 'sets', 'end', 'perk', 'hud']) $(s).hidden = true; const F = post.fin.uniforms; F.uFade.value = 0; F.uHurt.value = F.uLow.value = hurt = 0; snd.start(); snd.set(S.vol); post.render(scene, cam); { const e = $('tale'); e.textContent = kind === 'open' ? 'Hollowmarch. The last night of autumn.' : 'Above ground, an hour later.'; e.style.transition = 'none'; e.style.opacity = 1; } await new Promise(r => setTimeout(r, 60));
  try { await loadTown(aniso()); if (kind === 'open') { P = newPlayer(); arms.R.load(); arms.L.load(); lash = 0; equip(); } raze(); decals.clear(); waves.clear(); bits?.clear(); if (bits) bits.link.visible = bits.ring.visible = false; W = town(); W.moons = []; scene.add(W.group); post.floor(W, N * 8); post.fx.uDens.value = W.th.dens; post.fx.uTC.value.set(...W.th.torch); dust.mesh.visible = false; U.uGI.value = 1 / (N * C);
    const armed = v => { armed.on = v; vm.R.visible = arms.R.group.visible = v; }; tale = new Scene3(W, { P, anim, armed, snd: (k, p, g) => snd.play(k, p, g), sparks, fade: v => F.uFade.value = v, shake: v => shake = Math.max(shake, v), cut: () => post.cut = true, mist: v => post.fx.uDens.value = v, flames: l => flames.set([...l, [0, -9, 0, .3]], W.th.torch) }, kind); tale.armed = armed;
    tale.step(0); vis(true); view(0); armed(false); W.after(true); W.keep.visible = true; renderer.setRenderTarget(post.main); await renderer.compileAsync(scene, cam); renderer.setRenderTarget(null); W.after(kind === 'end'); F.uFade.value = 0; beams(.016); post.render(scene, cam); await new Promise(r => setTimeout(r, 60)); lt = performance.now(); state = 'tale'; const t0 = performance.now(); $('skip').hidden = false;
    await new Promise(done => { tale.done = done; const go = e => { if (performance.now() - t0 < 700 || e.type === 'keydown' && !['Space', 'Enter', 'Escape'].includes(e.code)) return; e.preventDefault(); done(); }; tale.go = go; addEventListener('keydown', go); addEventListener('pointerdown', go); }); }
  catch (e) { console.error('The scene could not play', e); }
  if (tale) { removeEventListener('keydown', tale.go); removeEventListener('pointerdown', tale.go); } tale = null; hush(); $('skip').hidden = true; dust.mesh.visible = true; F.uFade.value = 0; state = 'told'; }
const newRun = async () => { lock(); await play3('open'); state = 'told'; await travel(1, () => setup(true)); };
async function victory() { if (P.depth === 3 && !P.home) { P.home = true; await play3('end'); } finish(true); post.fin.uniforms.uFade.value = 1; }
function begin(fresh) { snd.start(); snd.set(S.vol); setup(fresh); sweepOld(); arrive(3200); }
// everything that goes behind the loading screen: prep builds the floor, then warm() readies whatever is on it
let stale = false; async function travel(depth, prep, min = 2600, manual=false) { if (state === 'travel') return; state = 'travel'; snd.start(); snd.set(S.vol); K.clear(); mouse = [0, 0]; $('hud').hidden = true; for (const s of ['menu', 'pause', 'sets', 'end', 'perk']) $(s).hidden = true; lock(); await trip.open(depth); trip.bar(.03, 'Digging the halls');
  try { await new Promise(r => setTimeout(r, 30)); if(manual){
    try{prep();}catch(error){
      console.warn(error);
      await trip.close(0);$('trip').hidden=true;
      if(document.pointerLockElement)document.exitPointerLock();
      if(W)W.depth=0;
      menu();$('manualInfo').textContent='This save could not be restored. Its data has been kept.';return;
    }
  }else prep?.(); post.fin.uniforms.uFade.value = 1; vis(true); view(0); await warm({ renderer, post, scene, cam, foes, W, arms, extras: lootSet }, (f, t) => trip.bar(.1 + f * .88, t)); } catch (e) { console.error(e); if (!W || W.depth !== depth) throw e; } sweepOld(); stale = false; resize();
  if (!document.pointerLockElement && !free && !qs.has('test')) { await trip.close(min); $('trip').hidden = false; $('trip').classList.remove('out'); trip.bar(1); await trip.click(); $('trip').hidden = true; } else await trip.close(min); lt = performance.now(); if(manual){play();goal();msg('Game loaded',1800);for(let i=0;i<(P.pendingPerks||0);i++)queuePerk(P);}else if (prep) arrive(3200); else play(); if (!document.hasFocus() && !qs.has('test')) pause(); }
const enter = fresh => travel(fresh ? 1 : save?.depth || 1, () => setup(fresh));
function play() { show(null); state = 'play'; lock(); $('hud').hidden = false; }
function show(id) { for (const s of ['load', 'menu', 'pause', 'sets', 'perk', 'end']) $(s).hidden = s !== id; if (id === 'pause' && P) refreshEquipment(); }
// Rune ranks belong to the run. Floor loot always keeps its unmodified roll.
const designs=[
  {id:'edge',name:'Honed edge',tone:'#ffd892',cost:[18,34,55],detail:'+3 damage per rank on every sword.'},
  {id:'rime',name:'Rime',tone:'#86e0ec',cost:[32],detail:'Heavy hits slow non-boss enemies for 2.5 seconds.'},
  {id:'vow',name:'Blood oath',tone:'#ff9b87',cost:[40],detail:'A successful riposte restores 8 health and 12 stamina.'}
];
const runeRank=id=>P.runes?.[id]||0;
const bladePower=base=>base*(P.edgePerk||1)+3*runeRank('edge');
function forgeView(message){
  $('forgeGold').textContent=P.gold;
  $('forgeHint').textContent=message||'Runes apply to every blade this run. Salvage spare swords with G or gamepad B.';
  $('forgeChoices').replaceChildren(...designs.map(plan=>{
    const rank=runeRank(plan.id),price=plan.cost[rank];
    const button=document.createElement('button');
    button.style.setProperty('--tone',plan.tone);
    const title=document.createElement('b'),cost=document.createElement('em'),detail=document.createElement('span');
    title.textContent=plan.name+(plan.cost.length>1?'  '+rank+'/'+plan.cost.length:'');
    cost.textContent=price==null?'Forged':price+' gold';
    detail.textContent=plan.detail;
    button.append(title,cost,detail);
    button.disabled=price==null||price>P.gold;
    button.onclick=()=>{
      if(state!=='pause'||$('forgePanel').hidden||rank!==runeRank(plan.id)||price==null||P.gold<price)return;
      P.gold-=price;
      (P.runes||={})[plan.id]=rank+1;
      snd.play('parry',0,.65);
      snd.tone(610,910,.28,.07,'sine',0,.11);
      refreshEquipment();
      $('saveNotice').textContent='Save again to keep these upgrades.';
      forgeView(plan.name+' forged. '+Math.round(bladePower(P.dmg))+' melee damage.');
    };
    return button;
  }));
}
function displayForge(open){
  $('forgePanel').hidden=!open;
  $('equipHeading').parentElement.hidden=open;
  $('forgeToggle').textContent=open?'Equipment':'Runeforge';
  $('forgeToggle').setAttribute('aria-expanded',String(open));
  if(open)forgeView();
}
$('forgeToggle').onclick=()=>displayForge($('forgePanel').hidden);
function salvage(){
  const i=hold?.blade;
  if(state!=='play'||!i||!items.includes(i)||hands.busy()||Math.hypot(P.x-i.x,P.z-i.z)>2)return;
  const amount=salvageGold(i);
  P.gold+=amount;
  objs.remove(i.g);
  items.splice(items.indexOf(i),1);
  hold=null;
  snd.play('gold');
  sparks.burst(new V3(i.x,i.base+.45,i.z),18,1.65,[7,3.4,.65],.014,.45,4);
  log('Salvaged '+i.n+' · +'+amount+' gold');
  if(!P.forgeHint){P.forgeHint=true;msg('Spend gold in the Runeforge · Esc',2900);}
}
const salvageGold=i=>5+4*(i.r??0);

function refreshEquipment() {
  const values = { pauseWeapon: P.wn, pauseDamage: Math.round(bladePower(P.dmg)) + ' damage' + (P.runes ? ' · '+designs.filter(r=>runeRank(r.id)).map(r=>r.name).join(' / ') : ''), pauseLevel: P.lvl, pauseGold: P.gold, pausePots: P.pots, pauseKey: P.key ? 'Held' : 'Not found', pauseHealth: Math.ceil(P.hp) + ' / ' + Math.round(P.max), pauseStamina: Math.ceil(P.st) + ' / ' + Math.round(P.stm), pauseMana: Math.ceil(P.mp) + ' / ' + Math.round(P.mpm), pauseArmour: Math.round(P.arm * 100) + '%', pauseCrit: Math.round(P.crit * 100) + '%' };
  for (const [id, value] of Object.entries(values)) $(id).textContent = value;
}
let free = false; function lock() { const c = $('c'); try { const p = c.requestPointerLock?.({ unadjustedMovement: true }); p?.catch?.(() => { try { const r = c.requestPointerLock(); r?.catch?.(() => free = true); } catch { free = true; } }); if (!c.requestPointerLock) free = true; } catch { free = true; } }
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) free = false; else if (state === 'play' && !free) pause(); });
document.addEventListener('pointerlockerror', () => { free = true; });
function pause() { if (state !== 'play') return; displayForge(false); $('saveNotice').textContent='Saving replaces the previous manual save on this browser.'; state = 'pause'; show('pause'); K.clear(); mouse = [0, 0]; if (document.pointerLockElement) document.exitPointerLock(); }
// ---------------------------------------------------------------- input
const K = new Set(); let mouse = [0, 0], sx = 0, sy = 0;
addEventListener('keydown', e => { if (state === 'play') { if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'KeyF'].includes(e.code)) e.preventDefault(); if (e.repeat) return; K.add(e.code); act(e.code); } else if (e.code === 'Escape' && state === 'pause' && !$('pause').hidden) resume(); });
addEventListener('keyup', e => K.delete(e.code)); addEventListener('blur', () => { K.clear(); if (state === 'play') pause(); });
addEventListener('mousemove', e => { if (state !== 'play') return; if (document.pointerLockElement || free) { const k = .0021 * S.sens; const mx = clamp(e.movementX, -250, 250), my = clamp(e.movementY, -250, 250); P.yaw -= mx * k; P.pitch = clamp(P.pitch - my * k, -1.45, 1.45); sx += mx; sy += my; } });
addEventListener('mousedown', e => { if (state !== 'play') return; if (!document.pointerLockElement && !free) lock(); mouse[e.button === 2 ? 1 : 0] = 1; if (e.button === 0) P.anim && (anim().hv = 0); if (e.button === 2) { anim().bt = 0; } });
addEventListener('mouseup', e => { mouse[e.button === 2 ? 1 : 0] = 0; if (state === 'play' && e.button === 0) release(); }); addEventListener('contextmenu', e => e.preventDefault());
function act(c) { if(c==='KeyG')salvage(); if (c === 'KeyR') undertow(); if (c === 'KeyQ') drink(); if (c === 'KeyF') bolt(); if (c === 'KeyV' && !hands.busy() && anim().st === 'idle') hands.start('turnover'); if (c === 'KeyE') interact(); if (c === 'Space') dash(); if (c === 'Escape' || c === 'KeyP') pause(); }
let gp = {}; function pad(dt) { const g = navigator.getGamepads?.()[0]; if (!g) return [0, 0]; const b = i => g.buttons[i]?.pressed, ed = (i, f) => { if (b(i) && !gp[i]) f(); gp[i] = b(i); }, z = v => Math.abs(v) < .16 ? 0 : v; if (state === 'play') { P.yaw -= z(g.axes[2]) * dt * 2.9 * S.sens; P.pitch = clamp(P.pitch - z(g.axes[3]) * dt * 2.1 * S.sens, -1.45, 1.45); ed(0, dash); ed(1, salvage); ed(2, interact); ed(3, drink); ed(5, bolt); ed(4, undertow); ed(9, pause); const was = gp.rt; gp.rt = b(7); if (gp.rt && !was) { mouse[0] = 1; anim().hv = 0; } if (!gp.rt && was) { mouse[0] = 0; release(); } const wl = gp.lt; gp.lt = b(6); if (gp.lt && !wl) { mouse[1] = 1; anim().bt = 0; } if (!gp.lt && wl) mouse[1] = 0; } return [z(g.axes[0]), z(g.axes[1])]; }
// ---------------------------------------------------------------- actions
function release() { const a = anim(); if (a.st !== 'idle' && !(a.st === 'swing' && a.t > .26)) { a.q = 1; return; } swing(a.hv > .38); }
function swing(heavy) { const a = anim(), cost = heavy ? 30 : 13; if (P.st < 4) return; hands.cancel(); if (hands.a?.S === 'R') return; commitAttack(a,heavy); P.st = Math.max(0, P.st - cost); a.regen = .55; a.combo = heavy ? 3 : a.st === 'swing' ? (a.combo + 1) % 3 : 0; a.st = 'swing'; a.t = 0; a.done = false; a.heavy = heavy; a.q = 0; a.hv = 0; snd.play(heavy ? 'heavy' : 'swing'); }
function dash() { const a = anim(); if (a.dash > 0 || P.st < 18 || state !== 'play') return; P.st -= 22; a.regen = .6; a.dash = .24; a.inv = .28; let [f, s] = wish(); if (!f && !s) f = -1; const l = Math.hypot(f, s), sn = Math.sin(P.yaw), cs = Math.cos(P.yaw); a.dx = (-sn * f + cs * s) / l; a.dz = (-cs * f - sn * s) / l; snd.play('swing', 0, .6); }
function drink() { if (!P.pots || P.hp >= P.max || state !== 'play') { if (!P.pots) log('No potions left'); return; } if (hands.busy()) return; hands.start('drink', quaff, arms.L.stage ? 'R' : 'L'); snd.play('cork'); }
function quaff() { if (!P.pots || P.hp <= 0) return; P.pots--; arms.R.mend(3); arms.L.mend(3); body.mend(3); P.hp = Math.min(P.max, P.hp + 45 + P.max * .1); snd.play('drink'); }
function turnSluice(v) {
  const w=W.works;
  if (!w || v.closed || Math.hypot(P.x-v.x,P.z-v.z)>3) return;
  v.closed=true;
  snd.play('gate'); snd.noise(440,70,1.5,.14);
  shake=Math.max(shake,.22);
  if (w.valves.some(o=>!o.closed)) {
    msg('One sluice remains',1800);
  } else {
    const e=makeEnemy('lockkeeper',0,1);
    Object.assign(e,{x:w.x,z:w.z,y:0,home:[w.x,w.z],safe:[w.x,w.z],
      kind:'brute',seen:true,lockkeeper:true,pulse:6});
    e.mesh.position.set(e.x,0,e.z); pose(e,.01); scene.add(e.mesh);
    foes.push(e); w.guardian=e; startle(e,.5);
    groundFX(e.x,e.z,3,'dust',1); snd.play('growl'); foeBar(e);
    msg('The Lockkeeper rises',2200);
  }
  goal();
}
function undertow(){
  if(!P.undertow || state!=='play')return;
  if(P.tideCd>0){ log('Undertow · '+Math.ceil(P.tideCd)+'s');return; }
  P.tideCd=14;
  U.uToll.value.set(P.x,P.z,T);
  combatFX.pulse(new V3(P.x,P.gy+.55,P.z),'frost',2,.85);
  snd.noise(75,1250,.58,.23); snd.tone(175,55,1,.15);
  let n=0;
  for(const e of foes){
    if(!e.alive || Math.abs(e.y-P.gy)>2.4) continue;
    const x=e.x-P.x,z=e.z-P.z,r=Math.max(.01,Math.hypot(x,z));
    if(r>6 || !los(W,P.x,P.z,e.x,e.z))continue;
    e.slow=Math.max(e.slow||0,4);
    damage(e,18,{x:x/r,z:z/r},false,1.6);
    n++;
  }
  log('Undertow · '+n+' caught');
}
// Freeze the target at the beginning of the tell. The eruption resolves once,
// even if the player leaves sight or the keeper changes attack state.
function rupture(w,e,dt){
  const vent=w.pressure;
  if(!e?.alive){vent.cancel();return;}
  if(!e.breach && e.hp<=e.max*.5){
    e.breach=true;
    e.pulse=3.5;e.warning=false;
    goal();snd.play('growl');
    msg('Lure him into the blue circle',2600);
  }
  if(!vent.step(dt))return;
  const q=vent.root.position;
  combatFX.pulse(new V3(q.x,q.y+1,q.z),'frost',2.1,.68);
  snd.noise(180,3700,.65,.27);
  const caught=o=>Math.hypot(o.x-q.x,o.z-q.z)<=1.9 && los(W,q.x,q.z,o.x,o.z);
  if(caught(P)){
    const a=anim(),b=a.block;
    a.block=0;hitPlayer(15,q.x,q.z,null,true);a.block=b;
  }
  if(caught(e)&&P.hp>0){
    damage(e,24,{x:0,z:1},false,.5);
    if(e.alive){e.st='stagger';e.t=0;e.sg=2;log('Lockkeeper staggered');}
  }
}
function millStep(dt){
  const a=anim();
  a.cinder=Math.max(0,(a.cinder||0)-dt);
  const t=a.cinder;
  cinderTag.hidden=!t;
  if(t){
    cinderTag.style.setProperty('--left',100*t/6+'%');
    cinderTag.textContent='F  /  RB   Cinderbolt   ·   '+t.toFixed(1)+' s';
  }
  if(P.tideCd>0)P.tideCd=Math.max(0,P.tideCd-dt);
  const w=W.works;
  if(w){
    w.tick(dt,P);
    const inside=Math.max(Math.abs(P.x-w.x),Math.abs(P.z-w.z))<13.6;
    if(w.inside!==inside){w.inside=inside;goal();}
    const e=w.guardian;
    rupture(w,e,dt);
    if(e?.alive && Math.hypot(e.x-P.x,e.z-P.z)<12 && los(W,P.x,P.z,e.x,e.z)){
      foeBar(e);
      e.pulse-=dt;
      if(e.breach && !e.nextFire && e.pulse<=1.65){
        w.pressure.prime(P.x,Math.max(SURFACE,P.gy),P.z);
        e.nextFire=true;e.pulse=6.5;
        snd.noise(230,2200,1.52,.12);
        log('Pressure rising · leave the circle');
      }else if(e.pulse<1.45&&!e.warning){
        e.warning=true; snd.play('gate',0,.65);
        combatFX.pulse(new V3(e.x,e.y+1,e.z),'boss',1.2,1.3);
        msg('Fire ring · Dodge through it',1300);
      }
      if(e.pulse<=0){
        e.pulse=e.breach?5:8;e.nextFire=false; e.warning=false;
        waves.fire(e.x,e.z,13,12,6.7); snd.play('fire');
      }
    }
  }
  const v=w?.pressure;
  const counting=v?.active && v.time>0;
  pressureHint.hidden=!counting;
  if(!counting && burning.size){
    let urgent=Infinity;
    for(const [b,time] of burning){
      if(b.alive && Math.hypot(b.x-P.x,b.z-P.z)<4.3 && Math.abs((b.y||0)-P.gy)<2 && los(W,P.x,P.z,b.x,b.z))urgent=Math.min(urgent,time);
    }
    if(Number.isFinite(urgent)){
      pressureHint.hidden=false;
      pressureHint.style.color='#ffd098';
      pressureHint.style.backgroundImage='linear-gradient(90deg,#b4411e,#ffdf84,#b4411e)';
      pressureHint.textContent='Barrel lit · Move clear · '+urgent.toFixed(1)+' s';
      pressureHint.style.backgroundSize=(100*urgent/1.3)+'% 3px';
    }
  }
  if(counting){
    pressureHint.style.backgroundImage='linear-gradient(90deg,#27a4c9,#c6ffff,#27a4c9)';
    const q=v.root.position;
    const danger=Math.hypot(P.x-q.x,P.z-q.z)<=1.9;
    const bait=Math.hypot(w.guardian.x-q.x,w.guardian.z-q.z)<=1.9;
    const prompt=danger?'Dash out':bait?'Keeper in range':'Lure him in';
    pressureHint.style.color=danger?'#ffe09a':'#94ffff';
    pressureHint.textContent=prompt+'  ·  '+v.time.toFixed(1)+' s';
    pressureHint.style.backgroundSize=(100*v.time/1.65)+'% 3px';
  }
  const label=P.undertow ? (P.tideCd>0 ? 'Undertow  ·  '+Math.ceil(P.tideCd)+'s' : 'R  /  LB   Undertow ready') : '';
  if(label!==skillTag.textContent)skillTag.textContent=label;
}
function bolt() { const a = anim(); if (state !== 'play' || a.cd > 0 || hands.busy() && (hands.a.S === 'L' || hands.a.n === 'pray')) return; const charged=a.cinder>0;
  if (!charged && P.mp < 20) { log('Not enough mana'); return; }
  if(charged){a.cinder=0;snd.tone(240,48,.46,.19);}
  else P.mp -= 20;
  a.cd = .55; a.cast = .4; const d = dir(); shoot(P.x + d.x * .5 - Math.cos(P.yaw) * .28, P.y - .12, P.z + d.z * .5 + Math.sin(P.yaw) * .28, d, charged?24:17, (charged?1.75:1)*P.bolt * (1 + .08 * (P.lvl - 1)) * (arms.L.stage ? .7 : 1), true);
  if(charged){
    const shot=bolts[bolts.length-1];
    shot.cinder=true;
    shot.m.scale.setScalar(1.65);
    combatFX.pulse(shot.m.position,'fire',.52,.23);
  }
  snd.play('fire'); shake = Math.max(shake, charged ? .22 : .1); }
const dir = () => new V3(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch));
let bg; let ag; function shoot(x, y, z, d, sp, dmg, mine, arrow, source) { if (arrow) { ag ||= [[boxUV(new THREE.CylinderGeometry(.008, .008, .7, 6).rotateX(Math.PI / 2), 2), 'wood'], [boxUV(new THREE.ConeGeometry(.02, .08, 6).rotateX(Math.PI / 2).translate(0, 0, .38), 2), 'steel'], [boxUV(bev(.07, .004, .12, .001).translate(0, 0, -.28), 2), 'cloth'], [boxUV(bev(.004, .07, .12, .001).translate(0, 0, -.28), 2), 'cloth']]; const g = new THREE.Group(); for (const [q, m] of ag) { const o = new THREE.Mesh(q, actorMats()[m]); o.castShadow = true; g.add(o); } g.position.set(x, y, z); g.quaternion.setFromUnitVectors(new V3(0, 0, 1), d); objs.add(g); bolts.push({ m: g, v: d.clone().multiplyScalar(sp), dmg, mine: false, arrow: true, source, t: 0 }); return; } bg ||= new THREE.IcosahedronGeometry(.075, 2); const m = new THREE.Mesh(bg, mine ? (shoot.a ||= glow(16, 6, 1.4)) : (shoot.b ||= glow(2.5, 8, 14))); m.position.set(x, y, z); spellHalo(m, mine); objs.add(m); combatFX.pulse(m.position, mine ? 'fire' : 'frost', .27, .23); bolts.push({ m, v: d.clone().multiplyScalar(sp), dmg, mine, source, t: 0 }); }
const pan = (x, z) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || 1; return [clamp((dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) / d, -1, 1) * .7, clamp(1.3 / (1 + d * .16), 0, 1)]; };
function interact() { if (state !== 'play' || !hold || hands.busy()) return; const h = hold; if (!h.act) return h.f(); if (anim().st === 'swing') return; hands.start(h.act, () => { if (state === 'play') h.f(); }); if (h.act === 'turn') snd.play('key', 0, .5); }
function strike() { // sword arc: enemies, then breakables, then bare stone
  const a = anim(), reach = a.heavy ? 2.75 : 2.45, d = dir(), fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); let any = false; const wide = a.thrust ? .90 : a.heavy ? .55 : .62;
  for (const e of foes) { if (!e.alive) continue; const dx = e.x - P.x, dz = e.z - P.z, l = Math.hypot(dx, dz); if (l > reach + e.K.r || (dx * fx + dz * fz) / l < wide || Math.abs(e.y - P.gy) > 1.7 || !aimedAt(a,e) || !los(W,P.x,P.z,e.x,e.z)) continue; any = true; let m = bladePower(P.dmg) * (a.heavy ? 2.1 : a.combo === 2 ? 1.35 : 1) * (.9 + Math.random() * .2), c = Math.random() < P.crit; if(a.thrust) m *= 2.25; else if (e.st === 'stagger') m *= 1.4; if (c) m *= 1.9; const facing=-(dx*Math.sin(e.yaw)+dz*Math.cos(e.yaw))/(l||1);
    const covered=e.shield&&!e.lost?.has('uL')&&e.st==='chase'&&e.brace>.58&&facing>.45&&!a.thrust;
    const broken=covered&&(a.heavy||e.rimTime>0);
    if(covered){
      e.rimKick=.26;
      const point=new V3(e.x-fx*e.K.r,e.y+1.13*e.K.scale,e.z-fz*e.K.r);
      snd.play('block',...pan(e.x,e.z));
      sparks.burst(point,broken?32:14,broken?5:3,[9,5,1.5],.012,.36,9);
      combatFX.impact(point,{x:-fx,z:-fz},broken?'parry':'metal',broken?1.35:1);
      foeBar(e);
      if(!broken){
        e.rimTime=1.3;
        a.rimHint=1.3;
        feedback(a,'guard');
        continue;
      }
      e.rimTime=0;
      e.guardOpen=1.16;
      e.brace=0;
      a.rimHint=0;
      m*=.65;
      snd.play('chain',...pan(e.x,e.z));
    }
    if (P.leech) P.hp = Math.min(P.max, P.hp + P.leech); const ay = (P.y - e.y + d.y / Math.max(.2, Math.hypot(d.x, d.z)) * Math.max(.6, l - e.K.r * .5)) / e.K.scale, zone = !e.K.human ? 'torso' : ay > 1.44 ? 'head' : ay < .8 ? 'legs' : 'torso'; if (zone === 'head') m *= 1.35;
    feedback(a,a.thrust?'riposte':c||zone==='head'?'critical':'hit');
    if(a.thrust||broken||a.heavy||c){
      const point=new V3(e.x-fx*e.K.r,e.y+e.K.scale*(zone==='legs'?.58:zone==='head'?1.56:1.1),e.z-fz*e.K.r);
      sparks.burst(point,a.thrust?28:14,3.4,a.thrust?[3,10,12]:[9,4,1],.009,.33,7);
      if(a.thrust){combatFX.impact(point,{x:-fx,z:-fz},'parry',1.15);snd.noise(4800,710,.18,.09,1.3,'bandpass',0,.025);}
    }
    damage(e, m, { x: fx, z: fz }, c, a.heavy ? 1.6 : .8, zone, a.combo === 0 ? -1 : a.combo === 1 ? 1 : 0);
    if(a.heavy&&runeRank('rime')&&e.alive&&e.kind!=='boss'&&!e.lockkeeper){
      e.slow=Math.max(e.slow||0,2.5);
      combatFX.pulse(new V3(e.x,e.y+.42,e.z),'frost',.87,.44);
      snd.noise(4300,760,.26,.085,1.2,'bandpass',pan(e.x,e.z)[0]);
    }
    if(a.thrust&&runeRank('vow')){
      sparks.burst(new V3(e.x-fx*.45,e.y+1.25,e.z-fz*.45),18,1.9,[10,.45,.18],.012,.36,-1);
      P.hp=Math.min(P.max,P.hp+8);
      P.st=Math.min(P.stm,P.st+12);
      snd.tone(210,620,.32,.09);
      log('Blood oath · Health and stamina restored');
    }
    if(broken&&e.alive){
      e.st='stagger';e.t=0;e.sg=1.16;
      parry(a,e,true);
    }
    if(a.thrust)break; }
  for (const b of W.breakables) if (b.alive) { const dx = b.x - P.x, dz = b.z - P.z, l = Math.hypot(dx, dz); if (l < 2.15 && (dx * fx + dz * fz) / l > .55 && Math.abs((b.y || 0) - P.gy) < 1.2) { batter(b, a.heavy ? 2 : 1, fx + [.5, -.5, 0, 0][a.combo] * -fz, fz + [.5, -.5, 0, 0][a.combo] * fx, a.heavy ? 4.6 : 2.7); any = true; } }
  for (const c of phys.chains) if (Math.hypot(c.x - P.x, c.z - P.z) < 3 && c.hit(P.x + fx * 1.4, P.z + fz * 1.4, fx + [.8, -.8, 0, 0][a.combo] * -fz, fz + [.8, -.8, 0, 0][a.combo] * fx, P.gy + .8, P.gy + 2.6, a.heavy ? 5 : 3)) { any = true; snd.play('chain'); }
  if(disturbDecor(W,P.x+fx*1.65,P.gy+1.85,P.z+fz*1.65,a.heavy?1.35:1.0,a.heavy?1.5:.8,fx,fz)) snd.play('chain',0,.35);
  a.kd = [-1, 1, 0, 0][a.combo]; if(!any)for(const wall of W.secrets){
    if(wall.gone)continue;
    const toward=fx*wall.a+fz*wall.b;
    if(toward<.4)continue;
    const t=((wall.px-P.x)*wall.a+(wall.pz-P.z)*wall.b)/toward;
    if(t<0||t>reach)continue;
    const x=P.x+fx*t,z=P.z+fz*t;
    if(Math.hypot(x-wall.px,z-wall.pz)>1.42)continue;
    if(thump(x+wall.a*.08,z+wall.b*.08,a.heavy?2:1)){any=true;break;}
  } if (any) { stop = a.thrust ? .095 : a.heavy ? .12 : a.combo === 2 ? .075 : .05; a.kick = a.heavy ? 1.6 : a.combo === 2 ? 1.1 : .7; shake = Math.max(shake, a.heavy ? .4 : .18); } else { for (let i = 4; i < 17; i++) { const t = i * .1, x = P.x + d.x * t, y = P.y + d.y * t, z = P.z + d.z * t; if (!W.open(x / C | 0, z / C | 0) || y < W.fy(x, z) + .05) { const q = new V3(x - d.x * .1, y - d.y * .1, z - d.z * .1); sparks.burst(q, 14, 2.6, [10, 5.5, 1.6], .01, .3, 9); sparks.burst(q, 3, .4, [.12, .11, .10], -.35, .7, -.1); snd.play('block', 0, .35); a.kick = .6; const gd = W.fy(x, z), nf = W.open(x / C | 0, z / C | 0) && y < gd + .05, n = nf ? new V3(0, 1, 0) : wallNormal(x - d.x * .1, z - d.z * .1, x, z), hx = nf ? x : n.x ? Math.round(x / C) * C : x, hz = nf ? z : n.z ? Math.round(z / C) * C : z; decals.add(MARK.cut, hx + n.x * .035, nf ? gd + .004 : y, hz + n.z * .035, n, a.heavy ? .8 : .55, a.heavy ? .3 : .2, nf ? -P.yaw : [.5, -.5, 1.4, 1.5][a.combo] + (Math.random() - .5) * .3); combatFX.impact(q,n,'stone',a.heavy ? 1.35 : .9); chips.burst('stone', q.x, q.y, q.z, a.heavy ? 9 : 5, 1.6, .022, { x: n.x * .7, z: n.z * .7 }); break; } } } }
const wallNormal = (x0, z0, x1, z1) => { const cx = x0 / C | 0, cz = z0 / C | 0, ex = x1 / C | 0, ez = z1 / C | 0; return ex !== cx && !W.open(ex, cz) ? new V3(Math.sign(cx - ex), 0, 0) : new V3(0, 0, Math.sign(cz - ez) || 1); };
// a light blow knocks a barrel or crate about, the next one (or any heavy blow) breaks it
function batter(b, n, dx, dz, v) { if (!b.body) { smash(b, dx, dz, v); return; } b.hp -= n; if (b.hp <= 0) { smash(b, dx, dz, v); return; } phys.knock(b, dx, dz, v); snd.play('knock', ...pan(b.x, b.z)); chips.burst('wood', b.x - dx * b.r, (b.y || 0) + .5, b.z - dz * b.r, 7, 1.8, .03, { x: -dx * .4, z: -dz * .4 }); sparks.burst(new V3(b.x - dx * b.r, (b.y || 0) + .5, b.z - dz * b.r), 3, .5, [.12, .10, .08], -.35, .7, -.1); }
const rattle = { land: (b, v) => { if (Math.hypot(b.x - P.x, b.z - P.z) < 16) { const [p, g] = pan(b.x, b.z); snd.play('knock', p, g * Math.min(1, v * .22)); } if (v > 4.2 && b.k !== 'barrel' || v > 6.5) b.lost = 2; }, hit: (b, e, v, d) => { damage(e, 9 + v * 4, { x: d.x / v, z: d.z / v }, false, 1.2, 'legs'); batter(b, 1, 0, 0, .1); }, lost: b => { if (b.lost === 2) { b.lost = 0; b.alive = true; smash(b, 0, 0, 0); } else { b.alive = false; stock(W); } } };
// Lit barrels follow their physics bodies until the fuse runs out.
const burning=new Map();
function ignite(b,delay){
  if(!b.alive||b.k!=='barrel')return;
  if(burning.has(b)){burning.set(b,Math.min(delay,burning.get(b)));return;}
  burning.set(b,delay);
  snd.play('fire',...pan(b.x,b.z));
}
function burnStep(dt){
  let light=null,closest=12;
  for(const [b,left] of [...burning]){
    if(!b.alive){burning.delete(b);continue;}
    const {x,z}=b,y=(b.y||0)+.82*b.s,t=left-dt;
    const d=Math.hypot(P.x-x,P.z-z);
    if(t>0){
      burning.set(b,t);
      if(d<closest){closest=d;light=b;}
      if(d<28){
        for(let i=0;i<2;i++){
          const a=T*19+i*Math.PI;
          sparks.add(x+.16*Math.cos(a),y,z+.16*Math.sin(a),Math.sin(a)*.4,1.3+Math.random(),Math.cos(a)*.4,12,2.8,.28,.038,.36,1);
        }
      }
      continue;
    }
    burning.delete(b);
    const p=new V3(x,y,z);
    smash(b,0,0,5);
    combatFX.pulse(p,'fire',2.25,.52);
    groundFX(x,z,3.1,'dust',.65);
    sparks.burst(p,52,6,[13,4,.4],.024,.63,6);
    decals.floor(MARK.scorch,x,z,2.7,.85);
    snd.play('boom',...pan(x,z));
    boom={p,t:.36,c:[10,3,.6]};
    shake=Math.max(shake,.44*clamp(1-d/10,0,1));
    const clear=(a,h,c)=>Math.abs(h-y)<2.3&&los(W,x,z,a,c);
    for(const e of [...foes]){
      const r=Math.hypot(e.x-x,e.z-z);
      if(!e.alive||r>3.8||!clear(e.x,e.y,e.z))continue;
      damage(e,Math.round(54-10*r),{x:(e.x-x)/(r||1),z:(e.z-z)/(r||1)},false,1.8);
    }
    if(d<3.2&&clear(P.x,P.gy,P.z)&&state==='play')hitPlayer(16-3*d,x,z,null,true);
    for(const q of W.breakables){
      const r=Math.hypot(q.x-x,q.z-z);
      if(!q.alive||r>3.1||!clear(q.x,q.y||0,q.z))continue;
      if(q.k==='barrel')ignite(q,.36+.1*r);
      else if(r<2.35)smash(q,(q.x-x)/(r||1),(q.z-z)/(r||1),4);
    }
    phys.blast(x,y,z,3.5,5);
  }
  if(light&&!boom&&light.alive){
    const l=pool[1];
    l.position.set(light.x,(light.y||0)+1.04*light.s,light.z);
    l.color.setRGB(1,.26,.04);
    l.intensity=9+2*Math.sin(T*29)+2*Math.sin(T*17);
  }
}
function evadeFire(e){
  for(const [b,left] of burning){
    const x=e.x-b.x,z=e.z-b.z,r=Math.hypot(x,z);
    if(!b.alive||r>3.7||r<.01||left<.1||!los(W,e.x,e.z,b.x,b.z))continue;
    for(const turn of [0,1,-1]){
      const dx=(x-z*turn)/r/Math.hypot(1,turn),dz=(z+x*turn)/r/Math.hypot(1,turn);
      if(W.F.way(e.x,e.z,e.x+dx*1.1,e.z+dz*1.1))return [dx,dz];
    }
  }
}
function smash(b, dx = 0, dz = 0, v = 1.5) {
  if(!b.alive)return;
  if(b.frost){
    const point=new V3(b.x,(b.y||0)+.42,b.z);
    combatFX.pulse(point,'frost',2.1,.77);
    sparks.burst(point,42,4.2,[1,7,10],.017,.84,5);
    groundFX(b.x,b.z,3.8,'dust',.8);
    snd.noise(5100,320,.6,.18);
    let caught=0;
    for(const e of foes){
      if(!e.alive||e.kind==='boss'||Math.abs(e.y-point.y)>2.2)continue;
      if(Math.hypot(e.x-b.x,e.z-b.z)>4.5||!los(W,b.x,b.z,e.x,e.z))continue;
      e.slow=Math.max(e.slow||0,5);caught++;
    }
    log(caught?'Frost burst · '+caught+' slowed':'Frost burst · no enemies in range');
  }
  const real = !!b.body; if (real) phys.shatter(b, dx, dz, v * .6); b.alive = false; stock(W); const c = b.k === 'urn' ? [.32, .19, .12] : [.2, .12, .07]; chips.burst(b.k === 'urn' ? 'stone' : 'wood', b.x, (b.y || 0) + .45, b.z, real ? 11 : 26, 2.6, b.k === 'urn' ? .05 : .075); if (b.k === 'barrel' && !real) chips.burst('iron', b.x, .4, b.z, 3, 2, .06); decals.floor(MARK.dust, b.x, b.z, 1.5, .7); sparks.burst(new V3(b.x, .4, b.z), 7, .7, [.09, .08, .07], -.6, 1.2, -.1); snd.play('smash', ...pan(b.x, b.z)); const r = Math.random(); if (r < .42) drop('gold', b.x, b.z); else if (r < .53) drop('potion', b.x, b.z); else if (r < .62) drop('mana', b.x, b.z); }
function damage(e, m, d, crit, push = 1, zone = 'torso', side = 0) { if (!e.alive || e.st === 'roar') return; if (e.kind === 'boss' && e.st === 'stagger') m *= 1.25; m = Math.max(1, Math.round(m)); e.hp -= m; if (e.sp) { const c = Math.cos(e.yaw), s = Math.sin(e.yaw), lx = d.x * c - d.z * s, lz = d.x * s + d.z * c; react(e, zone, lx, lz, side || (Math.random() < .5 ? -1 : 1), (.5 + m / 40) * (push > 1.2 ? 1.5 : 1)); if (zone === 'legs') e.slow = 1.6; if (e.hp > 0 && e.kind === 'spider' && (push > 1.2 || crit || Math.random() < .3)) { const l = Object.keys(e.bones).filter(n => /^a\d/.test(n) && !e.lost?.has(n)); if (l.length > 4 && sever(e, l[Math.random() * l.length | 0], d, scene, .8)) snd.play('smash', ...pan(e.x, e.z), .4); } else if (e.hp > 0 && e.K.human && !e.K.cast && zone === 'torso' && !e.K.heavy && e.kind !== 'boss' && !e.K.bow && (push > 1.2 || crit) && e.hp < e.max * .6 && Math.random() < .55 && sever(e, 'uL', d, scene)) snd.play('smash', ...pan(e.x, e.z), .5); } e.seen = true; num(e, m, crit); const [p, g] = pan(e.x, e.z), plated = e.K.vars?.[0].armor && zone !== 'head'; snd.play('hit', p, g); if (plated) snd.play('block', p, g * .5); const h = e.y + (e.K.h || (zone === 'head' ? 1.6 : zone === 'legs' ? .6 : 1.2) * e.K.scale); combatFX.impact(new V3(e.x-d.x*e.K.r*.65,h,e.z-d.z*e.K.r*.65),{x:-d.x,z:-d.z},plated?'metal':e.kind==='spider'?'shell':'bone',crit?1.5:push>1.2?1.25:.85); sparks.burst(new V3(e.x - d.x * .25, h, e.z - d.z * .25), crit ? 26 : 15, 2.6, e.kind === 'spider' ? [.16, .22, .05] : [.30, .26, .20], e.kind === 'spider' ? -.05 : -.028, .6, 9, { x: d.x * .4, z: d.z * .4 }); { const n = Math.min(22, 4 + m * .16 | 0), px = e.x - d.x * e.K.r * .5, pz = e.z - d.z * e.K.r * .5; if (e.kind === 'spider') { decals.floor(MARK.splat, e.x + d.x * (.3 + Math.random() * .6), e.z + d.z * (.3 + Math.random() * .6), .35 + m * .008); } else { chips.burst(plated ? 'iron' : 'bone', px, h, pz, plated ? n * .4 : n, 2.3, plated ? .018 : .026, { x: d.x * .35, z: d.z * .35 }); if (crit || push > 1.2) sparks.burst(new V3(px, h, pz), 4, .6, [.13, .12, .10], -.4, .8, -.1); } } sparks.burst(new V3(e.x - d.x * .3, h, e.z - d.z * .3), 7, 3, [10, 5, 1.4], .011, .25, 6); const big = e.kind === 'boss' ? .1 : e.kind === 'keeper' || e.kind === 'brute' ? .35 : 1; e.kb.x += d.x * 4.2 * push * big; e.kb.z += d.z * 4.2 * push * big; if (e.kind !== 'boss' && e.st !== 'rise' && (push > 1.2 || (e.st !== 'strike' && Math.random() < .55 * big))) { e.st = 'stagger'; e.t = 0; e.sg = push > 1.2 ? .75 : .34; } if (e.hp <= 0) kill(e, d, push); foeBar(e); }
function kill(e, d, push) { if (!e.alive) return; e.alive = false; if(e.lockkeeper){
    waves.clear(); pressureHint.hidden=true; W.works.pressure.cancel(); W.works.cleared=true; P.undertow=true; P.tideCd=0; P.gold+=35;
    P.hp=Math.min(P.max,P.hp+35);
    snd.play('level'); msg('Undertow acquired · R',3000);
    log('+35 gold · +35 health · R slows nearby enemies');goal();
  }
  if (e.fell) [e.x, e.z] = e.safe; shatter(e, d, push); snd.play('die', ...pan(e.x, e.z)); sparks.burst(new V3(e.x, e.y + 1, e.z), 9, .8, [.1, .09, .08], -.8, 1.5, -.15); if (e.kind === 'spider') decals.floor(MARK.splat, e.x, e.z, 1.7); else { chips.burst('bone', e.x, e.y + e.K.scale, e.z, 24, 2.4, .035, { x: d.x * .3, z: d.z * .3 }); decals.floor(MARK.dust, e.x, e.z, 2, .6); } P.kills++; P.xp += e.K.xp * (1 + (P.depth - 1) * .15); if (e.kind === 'keeper') { drop('key', e.x, e.z); drop('weapon', e.x + .6, e.z); } else if (e.kind === 'boss') { waves.clear(); groundFX(e.x,e.z,5,'dust',1.3); combatFX.pulse(new V3(e.x,e.y+1.8,e.z),'boss',1.4,.85); foes.forEach(f => { if (f.alive && f.add) { f.alive = false; shatter(f, { x: 0, z: 0 }, .6); } }); stop = .5; msg('The Warden falls', 4000); snd.play('level'); drop('weapon', e.x + 1, e.z); const winner=P; setTimeout(()=>{if(P===winner&&P.hp>0&&state!=='menu')victory();},5200); } else if (e.add) { if (Math.random() < .3) drop(Math.random() < .5 ? 'potion' : 'mana', e.x, e.z); } else { const r = Math.random(); if (r < .5) drop('gold', e.x, e.z); else if (r < .63) drop('potion', e.x, e.z); else if (r < .72) drop('mana', e.x, e.z); else if (r < .77) drop('weapon', e.x, e.z); } if (P.xp >= need(P.lvl)) { P.xp -= need(P.lvl); P.lvl++; P.pendingPerks=(P.pendingPerks||0)+1;queuePerk(P); } }
function queuePerk(player){
  setTimeout(()=>{
    if(P!==player||P.hp<=0||state==='menu'||state==='end'||!P.pendingPerks)return;
    if(state!=='play')return queuePerk(player);
    P.pendingPerks--;perk();
  },550);
}
function perk() { state = 'perk'; if (document.pointerLockElement) document.exitPointerLock(); mouse = [0, 0]; K.clear(); snd.play('level'); show('perk'); $('cards').replaceChildren(...[...PERKS].sort(() => Math.random() - .5).slice(0, 3).map(([n, t, f]) => { const b = document.createElement('button'), s = document.createElement('strong'); s.textContent = n; const desc = document.createElement('span'); desc.textContent = t; b.dataset.school = ['Oxblood', 'Deep Lungs', 'Fleet Foot'].includes(n) ? 'vitality' : ['Kindled Veins', 'Ember Well'].includes(n) ? 'magic' : 'arms'; b.append(s, desc); b.onclick = () => { if (performance.now() < perkAt) return; pick(n, t, f, b); }; return b; })); $('sure').hidden = true; $('cards').inert = false; perkAt = performance.now() + (qs.has('test') ? 0 : 700); $('perk').focus(); }
// it often opens mid-fight, so stray clicks are ignored for a moment and nothing is taken without a yes
let perkAt = 0; function pick(n, t, f, card) { const no = () => { $('sure').hidden = true; $('cards').inert = false; card.focus(); }, at0 = performance.now() + (qs.has('test') ? 0 : 350); $('sn').textContent = `Take ${n}?`; $('sd').textContent = t; $('cards').inert = true; $('sure').hidden = false; $('no').onclick = no; $('sure').onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); no(); } };
  $('yes').onclick = () => { if (performance.now() < at0) return; $('yes').onclick = null; f(P); P.max += 4; P.hp = Math.min(P.max, P.hp + 14); log(`${n} taken`); play(); }; $('no').focus(); }
function hitPlayer(m, x, z, e, red = false) { const a = anim(); if (a.inv > 0 || P.hp <= 0) return; const dx = x - P.x, dz = z - P.z, l = Math.hypot(dx, dz) || 1, f = (dx * -Math.sin(P.yaw) + dz * -Math.cos(P.yaw)) / l; m *= 1 - P.arm;
  if (a.block > .4 && f > .25 && P.st > 0) { if (a.bt < .24 && !red) { snd.play('parry'); if (e && e.kind !== 'boss') { e.st = 'stagger'; e.t = 0; e.sg = 1.5; } else if (e) { e.st = 'stagger'; e.t = 0; e.sg = .8; } parry(a,e); log('Parried'); stop = .08; P.st = Math.min(P.stm, P.st + 15); sparks.burst(new V3(P.x + dx / l * .8, P.gy+1.5, P.z + dz / l * .8), 26, 4, [12, 8, 3], .013, .4, 8); combatFX.impact(new V3(P.x+dx/l*.88,P.gy+1.36,P.z+dz/l*.88),{x:dx/l,z:dz/l},'parry',1.4); return; } P.st -= m * (red ? 2 : 1.15) * (arms.L.stage ? 1.3 : 1); a.regen = .7; m *= red ? .65 : P.st > 0 ? .12 : .6; a.kick = 1; if (red) { P.vx -= dx / l * 7; P.vz -= dz / l * 7; } snd.play('block'); combatFX.impact(new V3(P.x+dx/l*.85,P.gy+1.32,P.z+dz/l*.85),{x:dx/l,z:dz/l},'metal',red?1.2:.85); shake = Math.max(shake, .3); if (P.thorns && e) damage(e, P.thorns, { x: dx / l, z: dz / l }, false, .3); } else { snd.play('hurt'); shake = Math.max(shake, .55); hurt = Math.min(1, hurt + .55); P.vx -= dx / l * 3.5; P.vz -= dz / l * 3.5; }
  if (S.gore) injure(m, dx / l, dz / l, red, a.block > .4 && f > .25);
  P.hp -= m; if (P.hp <= 0) die(); }
// blows land on whichever arm was nearer. Hard ones take fingers, and an unblockable one can take the hand that holds the torch
function injure(m, dx, dz, red, blocked) { if (m < 3 || (blocked && !red)) return; const rx = dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw), left = P.hp - m; if (Math.random() < .55) body.cut(.45 + m / 60, foes.some(e => e.alive && e.kind === 'spider' && Math.hypot(e.x - P.x, e.z - P.z) < 2.6) || Math.random() < .3 ? 'legs' : Math.random() < .5 ? 'belly' : 'chest', rx > 0 ? 1 : -1); const k = Math.random() < .5 + rx * .4 ? 'R' : 'L', A = arms[k]; A.open(.5 + m / 60); if (m > P.max * .2) A.open(.4); const p = A.group.localToWorld(A.wrist.clone().lerp(A.elbow, .3)); sparks.burst(p, 10 + m * .3 | 0, 1.1, [.22, .008, .006], -.011, .7, 9);
  if (S.gore < 2 || left <= 0) return; if (red && !blocked && !arms.L.stage && left < P.max * .4 && Math.random() < .5) return loseHand(dx, dz); if (m > P.max * .1 && left < P.max * .65 && Math.random() < .16 && A.finger(k === 'R' ? 'little' : Math.random() < .5 ? 'little' : 'ring')) { msg('A finger is gone', 2200); sparks.burst(p, 24, 1.6, [.25, .008, .006], -.013, .8, 9); snd.play('smash', 0, .4); } }
function loseHand(dx, dz) { const A = arms.L, L = vm.L, g = new THREE.Group(), h = A.cutoff(); cam.updateMatrixWorld(true); const inv = L.matrixWorld.clone().invert().multiply(A.group.matrixWorld); h.applyMatrix4(inv); g.add(h); const t = L.torch.clone(); t.traverse(o => { o.castShadow = o.isMesh; }); g.add(t); L.matrixWorld.decompose(g.position, g.quaternion, g.scale); objs.add(g); gone = { g, v: new V3(-Math.sin(P.yaw) * 2.1 - Math.cos(P.yaw) * .5, 1.9, -Math.cos(P.yaw) * 2.1 + Math.sin(P.yaw) * .5), w: new V3(4 + Math.random() * 3, Math.random() * 4 - 2, 5), t: 0, lit: 1 }; A.stage = 1; A.show(); lash = 6; snd.play('smash'); snd.play('hurt'); shake = 1; stop = .1; msg('Your hand is gone', 3200); log('Hold on. You can lash the torch to the stump'); }
function dropped(dt) { if (!gone) return; const o = gone, g = o.g; o.t += dt; if (!o.rest) { o.v.y -= 9.8 * dt; g.position.addScaledVector(o.v, dt); g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(pv.copy(o.w).normalize(), o.w.length() * dt)); const p = { x: g.position.x, z: g.position.z }; collide(W, p, .16); g.position.x = p.x; g.position.z = p.z; const gnd = Math.max(-3, W.fy(g.position.x, g.position.z)) + .05; if (g.position.y < gnd) { g.position.y = gnd; if (o.v.y < -1) { sparks.burst(g.position, 20, 2, [10, 4, .7], .012, .6, 6); snd.play('block', 0, .3); decals.floor(MARK.splat, g.position.x, g.position.z, .5); } o.v.y *= -.3; o.v.x *= .5; o.v.z *= .5; o.w.multiplyScalar(.4); if (Math.abs(o.v.y) < .35) o.rest = true; const up = pv.set(0, 1, 0).applyQuaternion(g.quaternion), fl = new V3(up.x, .1, up.z).normalize(); o.q = new THREE.Quaternion().setFromUnitVectors(up, fl).multiply(g.quaternion); } } if (o.q) g.quaternion.slerp(o.q, 1 - Math.exp(-dt * 14));
  if (lash > 0) { lash -= dt; if (Math.random() < dt * 22) { const p = arms.L.group.localToWorld(arms.L.wrist.clone()); sparks.add(p.x, p.y, p.z, (Math.random() - .5) * .6, .3 + Math.random() * .8, (Math.random() - .5) * .6, .22, .008, .006, -.011, .8, 9); } if (lash <= 0) { arms.L.stage = 2; arms.L.show(); o.lit = 0; anim().eqL = .6; snd.play('key'); snd.play('fire', 0, .5); log('Torch lashed to your arm. Firebolt is weaker, and blocking costs more'); keep(); } } }
let wield = ''; function equip() { if (wield === P.wn) return; wield = P.wn; hands?.end(); vm.R.children.slice().forEach(c => { vm.R.remove(c);  }); vm.R.add(vm.w = sword(P.wn, true)); arms.R.hold(vm.w.userData.grip); }
function finish(win) { if (state === 'end') return; state = 'end'; if (document.pointerLockElement) document.exitPointerLock(); $('hud').hidden = true; $('et').textContent = win ? 'The Warden is broken' : 'The dark keeps you'; $('es').textContent = `Floor ${P.depth}, level ${P.lvl}. ${P.kills} foes laid to rest and ${P.gold} gold gathered.`; $('deeper').hidden = !win; show('end'); }
// ---------------------------------------------------------------- loot
const W1 = ['Notched', 'Grave-cold', 'Oathbound', 'Cinder-wrought', 'Royal'], W2 = ['Longsword', 'Falchion', 'War Blade', 'Estoc', 'Bastard Sword'], RC = [[.6, .55, .5], [.35, .8, .4], [.3, .55, 1.4], [1.7, .6, .15], [1.5, 1.05, .25]];
const LG = {}; const part = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; return o; }, lootWood = () => LG.wood ||= surf('wood', {}), lootGold = () => LG.gold ||= surf('steel', { metal: 1, color: 0xffb648 });
function flask(k) { LG.jar ||= boxUV(lathe([[0, 0], [.07, .01], [.085, .06], [.06, .13], [.025, .16], [.025, .2], [.034, .21]], 16), 2); LG.cork ||= boxUV(at(new THREE.CylinderGeometry(.02, .024, .045, 8), 0, .225, 0), 2); LG[k] ||= new THREE.MeshStandardMaterial({ color: k === 'mana' ? 0x2a66ff : 0xd0180c, emissive: k === 'mana' ? 0x1030a0 : 0x700802, roughness: .08 }); return [part(LG.jar, LG[k]), part(LG.cork, lootWood())]; }
function keyModel() { LG.key ||= [at(new THREE.TorusGeometry(.075, .015, 8, 22), 0, .43, 0), at(new THREE.CylinderGeometry(.013, .013, .29, 8), 0, .21, 0), at(bev(.08, .025, .015, .004), .04, .08, 0), at(bev(.08, .025, .015, .004), .04, .13, 0)].map(q => boxUV(q, 2)); return LG.key.map(q => part(q, lootGold())); }
// one of everything that can appear later: loot, arrows, bolts, a glow, a chest and the severed hand
function lootSet() { const b = makeChest(); b.pile.visible = true; const q = bolts.length, out = [...flask('potion'), ...flask('mana'), ...keyModel(), part(coinPile(), coinMat()), new THREE.Sprite(halo([1, 1, 1])), b.g, arms.L.cutoff(), hands.group()]; for (const [m, ar] of [[true, false], [false, false], [false, true]]) { shoot(0, 0, 0, new V3(0, 0, 1), 0, 0, m, ar); out.push(bolts.pop().m); } return out; }
// nothing is lost down a hole: slide it to the nearest firm ground
function settle(p) { if (W.fy(p.x, p.z) > -1.5) return; for (let q = .4; q < 9; q += .4) for (let i = 0; i < 16; i++) { const x = p.x + Math.cos(i * .3927) * q, z = p.z + Math.sin(i * .3927) * q; if (W.open(x / C | 0, z / C | 0) && W.fy(x, z) > -1.5 && W.fy(x + .4, z) > -1.5 && W.fy(x - .4, z) > -1.5 && W.fy(x, z + .4) > -1.5 && W.fy(x, z - .4) > -1.5) { p.x = x; p.z = z; return; } } }
function drop(k, x, z, from, savedItem) { const g = new THREE.Group(); let it = { k, x, z, g, t: Math.random() * 6 }, col = [1.4, .9, .3];
  if (k === 'gold') { it.n = 4 + Math.random() * 14 * P.depth | 0; const c = new THREE.Mesh(coinPile(), coinMat()); c.castShadow = true; g.add(c); } else if (k === 'potion' || k === 'mana') { col = k === 'mana' ? [.25, .6, 1.8] : [1.8, .18, .1]; g.add(...flask(k)); } else if (k === 'key') { col = [2.2, 1.4, .35]; g.add(...keyModel()); }
  else { const r = savedItem?.r ?? Math.min(4, Math.max(0, Math.floor(Math.random() ** 1.4 * 3.2 + P.depth * .35) + (from?.rich ? 1 : 0))); it.r = r; it.dmg = (17 + P.depth * 5 + r * 5 + Math.random() * 6); it.n = savedItem?.n ?? (W1[r] + ' ' + W2[Math.random() * 5 | 0]); col = RC[r]; const w = sword(it.n); w.rotation.z = Math.PI; w.position.y = .95; g.add(w); it.w = w; }
  const hal = new THREE.Sprite(halo(col)); hal.scale.setScalar(k === 'weapon' || k === 'key' ? 1.15 : .6); hal.position.y = k === 'weapon' ? .55 : .22; g.add(hal); if (k === 'weapon') it.hal = hal; it.base = k === 'gold' ? .02 : k === 'weapon' ? .1 : .16; const p = { x, z }; if (!savedItem && !from?.rise) { collide(W, p, .3); settle(p); } it.x = p.x; it.z = p.z; it.base += from?.rise ? 0 : W.fy(p.x, p.z); g.position.set(it.x, it.base, it.z); objs.add(g); items.push(it); if (from?.rise) { it.rise = 0; it.ry = from.ry; it.base = .34 + (from.h || 0); riseTo(it); } else if (from) { it.pop = { x: from.x, z: from.z, y: from.y, x1: it.x, z1: it.z, t: 0, d: .62 + Math.random() * .16, h: .55 + Math.random() * .3 }; g.position.set(from.x, from.y, from.z); } return it; }
// a sword lies along the chest among the coins, then lifts, turns point down and hangs over the open lid
function riseTo(i) { const e = (a, b) => { const t = clamp((i.rise - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, up = e(0, .8), turn = e(.25, 1), L = i.w.userData.tip; i.w.rotation.z = Math.PI * (.5 + .5 * turn); i.w.position.set((1 - turn) * L * .34, lerp(-.02, .95, up), 0); i.w.scale.setScalar(lerp(.7, 1, up)); i.g.children.forEach(c => { if (c.isSprite) c.material.opacity = up; }); }
let ht; function halo(c) { if (!ht) { const q = document.createElement('canvas'); q.width = q.height = 64; const x = q.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.25, '#666'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); ht = new THREE.CanvasTexture(q); } const m = new THREE.SpriteMaterial({ map: ht, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }); m.color.setRGB(c[0] * .5, c[1] * .5, c[2] * .5); return m; }
function spill(c) { const s = Math.sin(c.ry), k = Math.cos(c.ry), h = c.y || 0, from = { x: c.x + s * .05, z: c.z + k * .05, y: h + .5 }, to = (f, r) => [c.x + s * f + k * r, c.z + k * f - s * r]; sparks.burst(new V3(c.x, h + .6, c.z), 46, 1.7, [5, 3, .8], .012, 1.4, 1); drop('weapon', c.x, c.z, { rise: 1, ry: c.ry, h, rich: c.rich }); if (c.rich) { drop('potion', ...to(1.2, .7), from); drop('mana', ...to(1.0, -.9), from); for (let i = 0; i < 3; i++) drop('gold', ...to(1.4, -.5 + i * .5), from); }
  for (const [f, r] of [[1.05, .62], [1.3, .1], [.95, -.75]]) { const it = drop('gold', ...to(f, r), from); it.n = Math.max(2, Math.round(it.n / 3)); } drop('potion', ...to(1.15, -.35), from); }
function loot(dt) { hold = null; let hd = 1.9; const look = (x, z, r) => { const dx = x - P.x, dz = z - P.z, l = Math.hypot(dx, dz); if (Math.abs(W.fy(x, z) - P.gy) > 1.4) return 99; return l < r && (l < .7 || (dx * -Math.sin(P.yaw) + dz * -Math.cos(P.yaw)) / l > .35) ? l : 99; };
  items = items.filter(i => { i.t += dt; if (i.pop) { const p = i.pop; p.t = Math.min(1, p.t + dt / p.d); const t = p.t; i.g.position.set(lerp(p.x, p.x1, t), lerp(p.y, i.base, t) + 4 * p.h * t * (1 - t), lerp(p.z, p.z1, t)); i.g.rotation.y += dt * 7; if (t < 1) return true; i.pop = null; i.t = 0; snd.play(i.k === 'gold' ? 'gold' : 'block', pan(i.x, i.z)[0], .18); if (i.k === 'gold') sparks.burst(i.g.position, 5, .8, [5, 3, .8], .008, .4, 6); } if (i.rise < 1) { i.rise = Math.min(1, i.rise + dt / 1.5); riseTo(i); i.g.position.set(i.x, i.base, i.z); i.g.rotation.y = i.ry; i.t = 0; if (Math.random() < dt * 40) sparks.add(i.x + (Math.random() - .5) * .5, i.base + .16 + Math.random() * .5, i.z + (Math.random() - .5) * .4, 0, .5 + Math.random() * .5, 0, 5, 3, .8, .008, 1, -.6); return true; } const dx = P.x - i.x, dz = P.z - i.z, l = Math.hypot(dx, dz); if (i.k !== 'weapon') { if (l < 1.9 && i.t > .3 && !(i.k === 'potion' && P.pots >= 9)) { i.x += dx * dt * 5; i.z += dz * dt * 5; } if (l < .65 && Math.abs(i.base - P.gy) < 1.3 && i.t > .3 && !(i.k === 'potion' && P.pots >= 9)) { if (i.k === 'gold') { P.gold += i.n; log(`${i.n} gold`); snd.play('gold'); } else if (i.k === 'potion') { P.pots++; log('Healing potion'); snd.play('gold'); } else if (i.k === 'mana') { P.mp = Math.min(P.mpm, P.mp + 35); log('Mana restored'); snd.play('drink'); } else { P.key = true; snd.play('key'); msg('You hold the key', 2600); goal(); } objs.remove(i.g); return false; } } else { const q = look(i.x, i.z, 2); if (q < hd) { hd = q; const value=Math.round(bladePower(i.dmg)),df=value-Math.round(bladePower(P.dmg)); hold = { blade:i, t: `Take ${i.n}\n${value} damage (${df >= 0 ? '+' : '−'}${Math.abs(df)})\nG / B   Salvage for ${salvageGold(i)} gold`, f: () => { if(!items.includes(i))return;
      const o = { d: P.dmg, n: P.wn, r: P.weaponRank??Math.max(0,W1.findIndex(name=>P.wn.startsWith(name))) };
      P.dmg = i.dmg; P.wn = i.n;P.weaponRank=i.r;hold=null; anim().eq = .5; snd.play('parry'); log(`Wielding ${i.n}`); i.dmg = o.d; i.n = o.n;i.r=o.r;
      if(i.hal)i.hal.material.color.setRGB(...RC[i.r]);
      i.t = 0; const w = sword(i.n); w.rotation.z = Math.PI; w.position.y = .95; i.g.remove(i.w); i.g.add(i.w = w); } }; } } i.g.position.set(i.x, i.base + (i.k === 'gold' ? 0 : Math.sin(i.t * 2) * .04), i.z); const ry = i.g.rotation.y = (i.ry || 0) + i.t * 1.1; if (i.hal) { const q = -.42 / (l || 1), ax = dx * q, az = dz * q, c = Math.cos(ry), s = Math.sin(ry); i.hal.position.x = ax * c - az * s; i.hal.position.z = ax * s + az * c; } return true; }); // the glow stays behind the blade
  for (const c of chests) { if (c.open) { if (c.t < 3) moveChest(c, dt); if (!c.out && c.t > .75) { c.out = 1; spill(c); } continue; } const q = look(c.x, c.z, 2); if (q < hd) { hd = q; hold = { t: c.bell ? 'Open reliquary · Ring the drowned bell' : 'Open chest', act: 'reach', f: () => {
    if (c.open) return;
    c.open = 1;
    if (c.bell) {
      W.tolled = true;
      goal();
      U.uToll.value.set(c.x,c.z,T);
      for (const [hz,seconds,gain] of [[98,5,.15],[196,4,.11],[233,3,.055],[391,2,.04],[537,1,.025]])
        snd.tone(hz,hz*.998,seconds,gain);
      for (const e of foes) if (e.alive && Math.hypot(e.x-c.x,e.z-c.z)<11)
        e.slow = Math.max(e.slow || 0, 6);
      msg(millTarget() ? 'Follow the teal dots on your map to the Tideworks' : 'The bell reveals a path in gold', 3200);
    } snd.play('key', 0, .5); setTimeout(() => snd.play('gate', 0, .4), 230); } }; } }
  if(W.works && !hold)for(const v of W.works.valves){
    if(!v.closed && look(v.x,v.z,2.35)<2.35)
      hold={t:'Close the '+(v.s<0?'west':'east')+' sluice',act:'reach',f:()=>turnSluice(v)};
  }
  if(W.works&&!hold)for(const b of W.works.urns){
    if(b.frost&&b.alive&&look(b.x,b.z,2.2)<2.2){
      hold={t:'Inspect frost urn',f:()=>log('Strike with blade or firebolt · slows foes within 4.5 m for 5 s')};break;
    }
  }
  const rack=W.works?.rack;
  if(rack&&!hold&&look(rack.x,rack.z,2.25)<2.25){
    hold={t:'Examine the shift tokens',act:'reach',f:()=>{
      snd.play('chain',0,.48);
      if(W.works.cleared)log('The seventh hook is dry. The dripping has stopped.');
      else if(W.works.guardian)log('“When the pipes sing, draw him into the spray.”');
      else log('Six brass tokens. A seventh hook drips river water.');
      rack.read=true;
    }};
  }
  for(const wall of W.secrets){
    if(hold)break;
    if(!wall.gone){
      const x=wall.px-wall.a*.12,z=wall.pz-wall.b*.12;
      if(look(x,z,2.15)<2.15){
        hold={t:'Examine the seven bronze marks',f:()=>{
          snd.play('knock',0,.75);
          log(wall.hp<3?'The mortar is giving way. Strike again.':'A hollow sound. A heavy strike might crack the mortar.');
        }};
      }
    }else if(wall.plaque&&look(wall.plaque.x,wall.plaque.z,2.15)<2.15){
      hold={t:'Read the bronze inscription',f:()=>{
        if(!wall.read){wall.read=true;P.gold+=7;snd.play('gold');msg('Seven ferry coins · +7 gold',2200);}
        tell(wall.inscription,6);
      }};
    }
  }
  const book = W.ledger;
  if (book && !hold && look(book.x,book.z,2.35)<2.35) {
    hold = { t: 'Read the ferryman’s ledger', act: 'reach', f: () => {
      snd.noise(2100,570,.22,.046,1.1);
      log(W.tolled ? '“The bell rang once. Every name below mine is in my own hand.”'
        : '“Six crossed at dawn. Seven came back. Ring the bell to slow the dead.”');
    }};
  }
  for (const o of W.rooms) if (o.altar && !o.altar.used) { const q = look(o.altar.x, o.altar.z, 2.7); if (q < 2.7 && !hold) hold = { t: `Pray at the altar\nRestores health and mana${arms.L.stage || arms.L.lost.size || arms.R.lost.size ? ', and what was cut away' : ''}, once`, act: 'pray', f: () => { o.altar.used = 1; lash = 0; arms.R.load(null); arms.L.load(null); body.load(null); if (gone) gone.lit = 0; P.hp = P.max; P.mp = P.mpm; snd.play('level'); sparks.burst(new V3(o.altar.x, 1.3, o.altar.z), 60, 1.6, [1.5, 3.5, 8], .02, 2, -.6); log('The altar goes quiet'); } }; }
  const e = W.exitPos; if (e && look(e.x, e.z, 2.6) < 9) hold = P.key ? { t: 'Descend', act: 'turn', f: descend } : { t: 'Locked. The Keybearer carries the key', act: 'tug', f: () => snd.play('block', 0, .5) }; }
function descend() { state = 'fade'; snd.play('gate'); let t = 0; const f = () => { t += .06; post.fin.uniforms.uFade.value = Math.max(0, 1 - t); if (t < 1.1) return setTimeout(f, 30); travel(P.depth + 1, () => { build(P.depth + 1); keep(); }); }; f(); }
// ---------------------------------------------------------------- HUD
let mt; const msg = (t, d) => { const m = $('msg'); m.textContent = t; m.style.opacity = 1; clearTimeout(mt); mt = setTimeout(() => m.style.opacity = 0, d); };
const log = t => { const d = document.createElement('div'); d.textContent = t; $('log').append(d); setTimeout(() => d.remove(), 5000); while ($('log').children.length > 5) $('log').firstChild.remove(); };
const pressureHint=document.createElement('div');
pressureHint.hidden=true;
pressureHint.style.cssText='margin:7px auto 0;padding:3px 0 7px;font:600 15px Georgia,serif;letter-spacing:.055em;background:linear-gradient(90deg,#27a4c9,#c6ffff,#27a4c9) center bottom no-repeat';
$('foe').append(pressureHint);
const cinderTag=document.createElement('div');
cinderTag.hidden=true;
cinderTag.style.cssText='position:absolute;top:61%;left:50%;transform:translateX(-50%);padding:6px 19px 9px;font:small-caps 600 16px Georgia;letter-spacing:1px;color:#ffe3ad;text-shadow:0 1px 5px black;white-space:nowrap;background:linear-gradient(90deg,#df6b23,#ffde92) bottom left/var(--left) 2px no-repeat,linear-gradient(90deg,transparent,#170e0bee 20%,#170e0bee 80%,transparent);pointer-events:none';
$('hud').append(cinderTag);
const skillTag=document.createElement('div');
skillTag.style.cssText='color:#92e1d8;font-size:15px;margin-top:4px';
$('goal').append(skillTag);
function millTarget(){
  const w=W.works;
  if(!w || w.cleared || !(w.inside || P.atMill || W.tolled))return null;
  return w.guardian || w.valves.filter(v=>!v.closed)
    .sort((a,b)=>Math.hypot(P.x-a.x,P.z-a.z)-Math.hypot(P.x-b.x,P.z-b.z))[0];
}
const goal = () => {
  if(millTarget()){
    const w=W.works;
    $('goal').children[0].textContent='The Tideworks';
    $('goal').children[1].textContent=w.guardian ? (w.guardian.breach?'Lure him into the blue eruption':'Defeat the Lockkeeper') :
      'Turn both brass wheels with E  ·  '+w.valves.filter(v=>v.closed).length+' / 2';
    return;
  }
 $('goal').children[0].textContent = W.th.name; $('goal').children[1].textContent = `Floor ${P.depth}. ` + (bellPreview && W.bell && !W.tolled ? 'Press E to open the reliquary beneath the bell.' : W.boss ? 'Defeat the Horned Warden.' : P.key ? 'Find the great door and descend.' : 'Hunt the Keybearer for the key.'); };
const pv = new V3(); function num(e, m, c) { pv.set(e.x, e.y + (e.kind === 'boss' ? 3 : e.K.h ? 1 : 1.75), e.z).project(cam); if (pv.z > 1) return; const d = document.createElement('div'); d.className = 'dmg' + (c ? ' crit' : ''); d.textContent = m; d.style.left = (pv.x * .5 + .5) * innerWidth + (Math.random() - .5) * 50 + 'px'; d.style.top = (.5 - pv.y * .5) * innerHeight + 'px'; $('nums').append(d); setTimeout(() => d.remove(), 800); }
let fe, ft = 0; function foeBar(e) { fe = e; ft = 4; }
const bars = [...document.querySelectorAll('#bars .bar b')], hpT = document.querySelector('#bars .hp span'), foeB = document.querySelector('#foe b'), last = {}; const put = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
function hud(dt) { duelHUD(anim()); [[P.hp, P.max], [P.st, P.stm], [P.mp, P.mpm]].forEach(([a, b], i) => put('b' + i, clamp(a / b, 0, 1).toFixed(3), v => bars[i].style.transform = `scaleX(${v})`)); put('hp', `${Math.ceil(P.hp)} / ${Math.round(P.max)}`, v => hpT.textContent = v); put('staminaValue', `${Math.ceil(P.st)} / ${Math.round(P.stm)}`, v => $('staminaValue').textContent = v); put('manaValue', `${Math.ceil(P.mp)} / ${Math.round(P.mpm)}`, v => $('manaValue').textContent = v);
  put('level', P.lvl, v => $('levelText').textContent = 'Level ' + v); put('gold', P.gold, v => $('goldText').textContent = v + ' gold'); put('xp', clamp(P.xp / need(P.lvl), 0, 1).toFixed(3), v => $('xpFill').style.transform = `scaleX(${v})`); put('weapon', P.wn, v => $('weaponText').textContent = v); put('damage', Math.round(bladePower(P.dmg)), v => $('damageText').textContent = v + ' damage'); put('ky', !!P.key, v => $('haskey').hidden = !v); put('po', P.pots, v => { $('pots').textContent = v + ' left'; $('pots').parentNode.classList.toggle('depleted', v <= 0); }); put('bo', P.anim?.cd > 0 ? 'Cooling' : P.anim?.cinder>0 ? 'Free' : P.mp < 20 ? 'No mana' : 'Ready', v => { $('bolt').textContent = v; $('bolt').parentNode.classList.toggle('depleted', v !== 'Ready' && v !== 'Free'); });
  ft -= dt; put('fo', ft > 0 && fe ? fe.K.name : '', v => { $('foe').hidden = !v; $('foe').children[0].textContent = v; }); put('boss', !!(ft > 0 && (fe?.kind === 'boss' || fe?.lockkeeper)), v => $('foe').classList.toggle('boss', v)); if (fe) put('fh', clamp(fe.hp / fe.max, 0, 1).toFixed(3), v => foeB.style.transform = `scaleX(${v})`); put('ask', hold?.t || '', v => { const a = $('ask'); a.replaceChildren(); if (v) { const k = document.createElement('kbd'); k.textContent = 'E'; a.append(k, ' ' + v); } }); }
const mc = document.createElement('canvas'); mc.width = mc.height = N * 8; const mx = mc.getContext('2d'), mm = $('map').getContext('2d');
// Draw a short path along walkable cells, leaving the rest of the map hidden.
function bellPath(dot) {
  const target = millTarget() || (W.tolled ? (P.key ? W.exitPos : foes.find(e => e.kind === 'keeper' && e.alive)
    || items.find(i => i.k === 'key')) : chests.find(c => c.bell));
  if (!target) return;
  const tx = Math.floor(target.x/C), tz = Math.floor(target.z/C);
  if (W.guide?.target !== W.id(tx,tz) || W.guide.closed !== W.shut.size)
    W.guide = { target: W.id(tx,tz), closed: W.shut.size, dist: W.flow(tx,tz) };
  const dist = W.guide.dist;
  let x = Math.floor(P.x/C), z = Math.floor(P.z/C);
  const color = millTarget() ? '#52e8df' : W.tolled ? '#ffcc69' : '#76d8ca';
  for (let i=0; i<8; i++) {
    const d = dist[W.id(x,z)];
    if (d < 0) break;
    if (!d) { dot(target.x,target.z,color,9); break; }
    const step = [[1,0],[-1,0],[0,1],[0,-1]].find(([a,b]) =>
      dist[W.id(x+a,z+b)] === d-1 && W.F.pass(x,z,x+a,z+b,true));
    if (!step) break;
    x+=step[0]; z+=step[1];
    dot((x+.5)*C,(z+.5)*C,color,3+.9*Math.sin(T*4-i));
  }
}
function map() { for (let i = 0; i < N * N; i++) if (W.seen[i] && !seenCells[i]) { const x = (i % N + .5) * C, z = ((i / N | 0) + .5) * C; if (Math.hypot(x - P.x, z - P.z) < 17) { seenCells[i] = 1; mapDirty = true; } }
  if (mapDirty) { mapDirty = false; mx.clearRect(0, 0, N * 8, N * 8); for (let i = 0; i < N * N; i++) if (seenCells[i]) { const k = W.F.k[i]; mx.fillStyle = 'xX=H'.includes(k) ? '#241c17' : k === '~' ? '#4c6a70' : '12'.includes(k) ? '#cbb48d' : W.room[i] < 0 ? '#7a6852' : '#a08b6c'; mx.fillRect(i % N * 8, (i / N | 0) * 8, 8, 8); } }
  mm.setTransform(1, 0, 0, 1, 0, 0); mm.clearRect(0, 0, 380, 380); mm.save(); mm.beginPath(); mm.arc(190, 190, 186, 0, 7); mm.clip(); mm.translate(190, 190); mm.rotate(P.yaw); const k = 2.35, u = 8 / C * k; mm.save(); mm.scale(k, k); mm.imageSmoothingEnabled = false; mm.globalAlpha = .8; mm.drawImage(mc, -P.x * 8 / C, -P.z * 8 / C); mm.restore(); const dot = (x, z, c, r) => { mm.fillStyle = c; mm.beginPath(); mm.arc((x - P.x) * u, (z - P.z) * u, r, 0, 7); mm.fill(); }, sn = (x, z) => seenCells[(z / C | 0) * N + (x / C | 0)]; for (const e of foes) if (e.alive && e.seen && Math.hypot(e.x - P.x, e.z - P.z) < 16) dot(e.x, e.z, e.kind !== 'keeper' && e.kind !== 'boss' ? '#d8402f' : '#ffb63c', e.kind === 'skeleton' ? 6 : 8); for (const c of chests) if (!c.open && sn(c.x, c.z)) dot(c.x, c.z, '#ffd36b', 7); if (W.depth === 1) bellPath(dot); if (W.exitPos && sn(W.exitPos.x, W.exitPos.z)) dot(W.exitPos.x, W.exitPos.z, '#7fc4ff', 9); mm.restore(); mm.fillStyle = '#fff3dd'; mm.beginPath(); mm.moveTo(190, 177); mm.lineTo(199, 200); mm.lineTo(190, 195); mm.lineTo(181, 200); mm.fill(); }
// ---------------------------------------------------------------- simulation
let gx = 0, gy = 0; function wish() { const k = c => K.has(c) ? 1 : 0; return [clamp(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') - gy, -1, 1), clamp(k('KeyD') - k('KeyA') + gx, -1, 1)]; }
function player(dt) { const a = anim(); tickDuel(a,dt); if (K.has('ArrowLeft')) P.yaw += dt * 2.2; if (K.has('ArrowRight')) P.yaw -= dt * 2.2; let [f, s] = wish(); const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } const run = (K.has('ShiftLeft') || K.has('ShiftRight') || gp[10]) && f > .3 && P.st > 1 && a.block < .3 && !a.tired, sp = (run ? 5.7 : 3.6) * P.speed * (a.block > .3 ? .5 : 1) * (a.st === 'swing' ? .72 : 1) * (a.wet ? .62 : 1); if (run) { P.st -= dt * 13; a.regen = .4; if (P.st <= 1) a.tired = 1; } if (P.st > 25) a.tired = 0;
  const sn = Math.sin(P.yaw), cs = Math.cos(P.yaw), k = 1 - Math.exp(-dt * 11); if (a.dash > 0) { a.dash -= dt; P.vx = a.dx * 10.5; P.vz = a.dz * 10.5; } else { P.vx += ((-sn * f + cs * s) * sp - P.vx) * k; P.vz += ((-cs * f - sn * s) * sp - P.vz) * k; } const steps = Math.ceil(Math.hypot(P.vx, P.vz) * dt / .2) || 1; for (let i = 0; i < steps; i++) { P.x += P.vx * dt / steps; P.z += P.vz * dt / steps; collide(W, P, .36, P.gy); }
  for (const e of foes) if (e.alive) { const dx = P.x - e.x, dz = P.z - e.z, d = Math.hypot(dx, dz), m = .32 + e.K.r; if (d < m && d > .001) { P.x = e.x + dx / d * m; P.z = e.z + dz / d * m; } } collide(W, P, .36, P.gy);
  ground(dt); const v = P.vy ? 0 : Math.hypot(P.vx, P.vz); a.v = v; a.bob += v * dt * 6.2832 / clamp(.9 + .64 * v, 1.2, 4.2); if (body.stepped) { const q = body.stepped; body.stepped = 0; snd.play('step', 0, (run ? 1 : .65) * (q < 1 ? .3 : 1)); if (a.wet) {
      const index = a.wakeIndex || 0;
      const offset = index % 2 ? .14 : -.14;
      U.uFootWaves.value[index].set(P.x+Math.cos(P.yaw)*offset,P.z-Math.sin(P.yaw)*offset,T);
      a.wakeIndex = (index+1)%4;
      snd.noise(880,160,.22,run?.14:.09,.82);
      snd.noise(3300,810,.19,.036,1.1,'bandpass',0,.045);
      sparks.burst(new V3(P.x, SURFACE, P.z), 14, 1.6, [.10, .13, .13], -.012, .5, 9); } } a.inv -= dt; a.cd -= dt; a.cast -= dt; a.bt += dt; a.regen -= dt; if (a.regen < 0) P.st = Math.min(P.stm, P.st + dt * (a.block > .3 ? 12 : 34)); P.mp = Math.min(P.mpm, P.mp + dt * (2.2 + P.regen)); a.block = lerp(a.block, mouse[1] && a.st !== 'swing' ? 1 : 0, 1 - Math.exp(-dt * 17)); if (mouse[1]) hands.cancel(); if (mouse[0] && a.st === 'idle') { a.hv += dt; if (a.hv > .1) hands.cancel(); } a.run = lerp(a.run || 0, run && v > 3 ? 1 : 0, 1 - Math.exp(-dt * 8)); { const near = foes.some(e => e.alive && e.seen && Math.hypot(e.x - P.x, e.z - P.z) < 14); if (near) a.fought = 1; else if (a.fought && a.st === 'idle' && !hands.a && (a.fought += dt) > 1.9) { a.fought = 0; hands.start('flick'); snd.play('swing', 0, .5); } hands.step(dt, v < .4 && a.st === 'idle' && a.block < .1 && !mouse[0], !near); } a.t += dt;
  if (a.st === 'swing') { const D = a.heavy ? .62 : .43, H = a.heavy ? .2 : .13; if (!a.done && a.t > H) { a.done = true; strike(); } if (a.q && a.t > D * .72) { swing(false); } else if (a.t > D) { a.st = 'idle'; a.t = 0; a.hv = 0; } } }
// feet: follow stairs, fall off ledges, and climb back out of what you fall into
function ground(dt) { const a = anim(), g = W.fy(P.x, P.z); a.wet = W.F.wet(P.x, P.z) && P.gy < -.35; if (a.pull > 0) { a.pull -= dt; P.vx = P.vz = 0; post.fin.uniforms.uFade.value = clamp(a.pull > .45 ? (a.pull - .45) / .35 : 1 - a.pull / .45, 0, 1); if (a.pull <= .45 && !a.up) { a.up = 1; [P.x, P.z] = P.safe; P.gy = W.fy(P.x, P.z); P.vy = 0; } if (a.pull <= 0) { a.up = 0; post.fin.uniforms.uFade.value = 1; } return; }
  if (P.gy > g + .35 || P.vy < 0) { if (P.vy === 0 && a.dash > 0) return; P.vy -= 15 * dt; P.gy += P.vy * dt; const spk = g < -1.5 && g > -4; if (g < -1.5 && P.gy < (spk ? g + 1.0 : -4.2)) { P.vy = 0; a.pull = .8; a.up = 0; shake = 1; snd.play(spk ? 'smash' : 'hurt'); if (spk) { snd.play('hurt'); if (S.gore) { arms.R.open(.8); arms.L.open(.8); } } hurt = 1; P.hp -= P.max * (spk ? .24 : .16); log(spk ? 'Spikes. You drag yourself out' : 'You catch the edge and haul yourself back up'); if (P.hp <= 0) die(); return; } if (P.gy <= g) { const v = -P.vy; P.gy = g; P.vy = 0; if (v > 3) { snd.play(a.wet || W.F.wet(P.x, P.z) ? 'drink' : 'step'); a.kick = Math.min(1.4, v * .16); a.land = Math.min(1, v * .13); shake = Math.max(shake, v * .05); if (g > -.5) decals.floor(MARK.dust, P.x, P.z, 1, .4); } } }
  else { P.gy += (g - P.gy) * (1 - Math.exp(-dt * 20)); P.vy = 0; if (g > -1.5 && a.dash <= 0) { let ok = true; for (const [i, j] of [[.7, 0], [-.7, 0], [0, .7], [0, -.7]]) if (W.fy(P.x + i, P.z + j) < -1.5) ok = false; if (ok) P.safe = [P.x, P.z]; } } P.y = 1.66 + P.gy; }
function die() { const a = anim(); hands.end(); P.hp = 0; state = 'dead'; a.dead = 0; snd.play('gate'); store.set('hm.run', null); save = null; setTimeout(() => finish(false), 2600); }
// a hollow sound, then the wall comes down
function openSecret(s){const c=s.c;s.gone = true; W.shut.delete(c); if(phys.shut)phys.open(c); post.open(c % N, c / N | 0, 8, N * 8); s.g.visible = false; const L = 8, cx = c % N, cz = c / N | 0; for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) W.occ[(cz * L + j) * N * L + cx * L + i] = 0; W.fk = -1; }
function thump(x, z, n) { const c = W.id(x / C | 0, z / C | 0), s = W.secrets.find(q => q.c === c && !q.gone); if (!s || !W.shut.has(c)) return false; s.hp -= n; const nx = -s.a, nz = -s.b; chips.burst('stone', s.px + nx * .1, 1.2, s.pz + nz * .1, 16, 2.2, .04, { x: nx * .8, z: nz * .8 }); sparks.burst(new V3(s.px + nx * .15, 1.2, s.pz + nz * .15), 6, .7, [.13, .12, .10], -.5, 1, -.1); snd.play(s.hp > 0 ? 'block' : 'smash', 0, .9); snd.play('boom', 0, .35);
  if (s.hp <= 0) { openSecret(s); for (let i = 0; i < 4; i++) chips.burst('stone', s.px + s.b * (Math.random() - .5) * 2.4, .4 + i * .6, s.pz + s.a * (Math.random() - .5) * 2.4, 34, 2.8, .1, { x: nx * .7, z: nz * .7 }); sparks.burst(new V3(s.px, 1.2, s.pz), 26, 1.6, [.15, .135, .115], -.9, 1.8, -.12); decals.floor(MARK.dust, s.px + nx * .6, s.pz + nz * .6, 3, .9); shake = .9; snd.play('boom'); snd.play('gate'); msg(s.title||'A hidden room', 2600); (P.found = (P.found || 0) + 1); cull(W, P.x, P.z); } return true; }
const hooks = { snd: (k, x, z, g) => { const [p, v] = pan(x, z); snd.play(k, p, v * g); }, dust: (x, y, z) => sparks.burst(new V3(x, y, z), 8, 1.2, [.13, .12, .10], -.4, .9, -.1), fire: (o, d, k) => { const s = 4.2 * k + Math.random() * 1.4 * k; const u = .12 + Math.random() * .3 * k; sparks.add(o[0] + d[0] * u, o[1] + (Math.random() - .5) * .1, o[2] + d[1] * u, d[0] * s + (Math.random() - .5) * .8 * k, .5 * k + (Math.random() - .5) * .5, d[1] * s + (Math.random() - .5) * .8 * k, 5.5, 1.7, .25, (.07 + Math.random() * .13) * (k > .5 ? 1 : .2), .3 + Math.random() * .35, -1.6); },
  hurt: (m, x, z, what) => { const a = anim(); if (a.inv > 0 || a.pull > 0) return; const b = a.block; a.block = 0; hitPlayer(m * (1 + (P.depth - 1) * .1), x, z, null, what === 'blade'); a.block = b; }, hit: (e, m, d) => { if (e.kind === 'boss') return; damage(e, m, d || { x: Math.random() - .5, z: Math.random() - .5 }, false, 1.3); } };
function view(dt) { const a = anim(), k = 1 - Math.exp(-dt * 12), m = S.shk; shake = Math.max(0, shake - dt * 1.6); hurt = Math.max(0, hurt - dt * 1.7); const sh = shake * shake * .16 * m, b = Math.min(1, (a.v || 0) / 4) * m; let y = P.y + (a.wet ? Math.sin(T * 1.7) * .02 : 0) + Math.sin(a.bob * 2) * .028 * b; if (state === 'dead') { a.dead += dt; y = lerp(P.y, P.gy + .3, Math.min(1, a.dead * 1.1) ** 2); } cam.position.set(P.x + Math.cos(P.yaw) * Math.cos(a.bob) * .02 * b, y, P.z - Math.sin(P.yaw) * Math.cos(a.bob) * .02 * b); a.kick = Math.max(0, (a.kick || 0) - dt * 7 * (.4 + (a.kick || 0))); const kk = a.kick * m, sw = a.st === 'swing' ? Math.sin(Math.min(1, a.t / (a.heavy ? .62 : .43)) * Math.PI) * m : 0, kd = [-1, 1, 0, 0][a.combo] || 0; { const f = S.fov + (tale?.fov || 0) - kk * 2.4 + (a.dash > 0 ? 5 : 0) * m; if (Math.abs(cam.fov - f) > .02) { cam.fov += (f - cam.fov) * (1 - Math.exp(-dt * 22)); cam.updateProjectionMatrix(); } } cam.rotation.set(P.pitch + hands.head() * m + (Math.random() - .5) * sh - kk * .012 - sw * (kd ? .004 : .02), P.yaw + (Math.random() - .5) * sh - kd * sw * .018, (state === 'dead' ? Math.min(1, a.dead) * .9 : 0) + Math.cos(a.bob) * .003 * b + (Math.random() - .5) * sh * .6 + kd * (sw * .014 + kk * .012)); a.swayX = lerp(a.swayX, clamp(sx * .0011, -.06, .06), k); a.swayY = lerp(a.swayY, clamp(sy * .0011, -.05, .05), k); sx = sy = 0;
  // Cosmetic inertia is evaluated before body.update consumes the landing impulse.
  const feel=stepViewFeel(a,P,dt,vm.w?.userData,state==='play'&&m>0), motion=state==='play'?m*(hands.a?.n ? .18 : 1):0, calm=state==='play'&&!hands.a&&a.st==='idle';
  // the body first: the arms hang from its shoulders
  const low = P.pitch < -.5 ? -.5 - .16 * (1 - Math.exp((P.pitch + .5) * 2.6)) : P.pitch, dn = clamp((-.45 - P.pitch) / .7, 0, 1), dnn = dn * dn * (3 - 2 * dn); rig.rotation.x = low - P.pitch; cam.updateMatrixWorld(true);
  if (state !== 'tale') { body.show(state !== 'dead' && vm.R.visible); body.update(dt, { x: P.x, z: P.z, gy: P.gy, yaw: P.yaw, pitch: P.pitch, vx: P.vx, vz: P.vz, fy: (x, z) => W.fy(x, z), air: !!P.vy, dash: a.dash > 0, swing: sw * (kd || .4), block: a.block, kick: a.land }); a.land = 0; body.vials.forEach((g, i) => { g.visible = i < P.pots; }); }
  for (const k of 'RL') { const A = arms[k], s = A.side; A.shoulder.set(s * .21, -.27, .10); if (dnn > 0 && state !== 'tale') A.shoulder.lerp(rig.worldToLocal(pv.copy(body.sh[k])), dnn); }
  // arms
  const R = vm.R, L = vm.L, bx = Math.cos(a.bob) * .013 * b, by = Math.abs(Math.sin(a.bob)) * -.016 * b + Math.sin(T * 1.4) * .003; let p = [.33, -.33, -.60], r = [-.62, .30, .26], og = null; const ez = (x, y, t) => { t = clamp((t - x) / (y - x), 0, 1); return t * t * (3 - 2 * t); };
  if (a.st === 'idle' && a.hv > .16) { const h = ez(.16, .45, a.hv); p = [lerp(.3, .36, h), lerp(-.3, -.06, h), lerp(-.54, -.42, h)]; r = [lerp(-.62, .75, h), lerp(.30, .1, h), lerp(.26, -.3, h)]; }
  if (a.st === 'swing') { const D = a.heavy ? .62 : .43, t = a.t / D, w = ez(0, .2, t), h = ez(.2, .46, t), o = ez(.6, 1, t), sets = [[[.44, -.13, -.45], [.35, .1, -.75], [-.24, -.33, -.62], [-1.35, .75, 1.15]], [[-.18, -.2, -.5], [-.1, .5, 1.25], [.42, -.22, -.6], [-1.2, -.5, -1.25]], [[.2, .02, -.42], [.85, .05, -.1], [.1, -.42, -.72], [-1.75, .12, .12]], [[.2, .1, -.36], [1.2, 0, -.12], [.06, -.48, -.76], [-1.95, .08, .1]]][a.combo]; for (let i = 0; i < 3; i++) { p[i] = lerp(lerp(lerp(p[i], sets[0][i], w), sets[2][i], h), p[i], o); r[i] = lerp(lerp(lerp(r[i], sets[1][i], w), sets[3][i], h), r[i], o); } }
  { const u = (a.run || 0) * m * (a.st === 'idle' ? 1 : 0), c = Math.cos(a.bob); p = [p[0] + (.05 + c * .035) * u, p[1] + (-.05 + Math.abs(c) * .03) * u, p[2] + (.05 + c * .05) * u]; r = [r[0] + (.30 + c * .12) * u, r[1] + .25 * u, r[2] + (.42 + c * .1) * u]; const f = hurt * hurt * .5 * m; p[1] -= f * .10; r[0] -= f * .3; r[2] += f * .25; const w = a.draw > 0 ? (a.draw = Math.max(0, a.draw - dt)) / .8 : 0; p[1] -= w * w * .6; r[0] += w * 1.1; r[2] += w * .8; }
  // A heavy weapon drifts behind changes of direction, then settles after contact.
  const swingFeel=state==='play'&&a.st==='swing'?ez(.23,.48,a.t/(a.heavy?.62:.43))*(1-ez(.62,1,a.t/(a.heavy?.62:.43))):0;
  const rebound=(state==='play'?kk:0)*Math.min(1.35,feel.weight),flex=motion*(1-a.block*.7),breath=calm?(.003*Math.sin(T*1.37)+.0015*Math.sin(T*2.19)):0;
  p[0]+=feel.x*flex; p[1]+=feel.y*flex+breath+rebound*.011*swingFeel; p[2]+=feel.z*flex+rebound*.018*swingFeel;
  r[0]+=feel.pitch*flex-rebound*.045*swingFeel; r[2]+=feel.roll*flex+kd*rebound*.055*swingFeel;
  r[1]+=kd*swingFeel*(feel.weight-1)*.11*motion;
swordMotion(a,p,r,ez,m); p[2] += .13 * dnn; p[1] += .02 * dnn; og = hands.place('R', p, r);
  const B = a.block; p = [lerp(p[0], .13, B), lerp(p[1], -.23, B), lerp(p[2], -.47, B)]; r = [lerp(r[0], -.12, B), lerp(r[1], .15, B), lerp(r[2], 1.02, B)]; if (a.eq > 0) { a.eq -= dt; if (a.eq < .27) equip(); } a.eqL = Math.max(0, (a.eqL || 0) - dt); const dip = a.eq > 0 ? Math.sin(clamp(1 - a.eq / .5, 0, 1) * Math.PI) * .42 : 0; R.position.set(p[0] + bx - a.swayX, p[1] + by + a.swayY - dip, p[2]); R.rotation.set(r[0] + a.swayY, r[1] - a.swayX * 1.4, r[2]);
  const c = clamp(a.cast / .4, 0, 1), cc = Math.sin(c * 3.14); const lu = (a.run || 0) * m, ld = a.draw > 0 ? a.draw / .8 : 0, lp = [-.34 - B * .06 - lu * .03, -.33 + cc * .1 - B * .05 - (lash > 0 ? Math.min(1, (6 - lash) * 3) * .07 : a.eqL * .5) + lu * (.03 - Math.abs(Math.cos(a.bob)) * .03) - ld * ld * .6 - hurt * hurt * .04 * m, -.56 - cc * .15 - lu * Math.cos(a.bob) * .05], lr = [-.1 - cc * .75 - lu * .12, -.1, .13 + lu * .14]; const torchFlex=motion*(1-cc*.82)*(1-B*.55);
  lp[0]+=feel.x*.65*torchFlex;lp[1]+=feel.y*.82*torchFlex-breath*.75;lp[2]+=feel.z*.65*torchFlex;
  lr[0]+=feel.pitch*.60*torchFlex;lr[2]+=feel.roll*.85*torchFlex+(calm?Math.sin(T*1.13)*.012*m:0);
  lp[2] += .13 * dnn; lp[1] += .02 * dnn; const ol = hands.place('L', lp, lr); L.position.set(lp[0] + bx * .8 - a.swayX, lp[1] + by * 1.1 + a.swayY, lp[2]); L.rotation.set(...lr);
  // the arms follow what they hold
  const AR = arms.R, AL = arms.L, Y = new V3(0, 1, 0), X = new V3(1, 0, 0), grip = (A, g) => { Y.set(0, 1, 0).applyQuaternion(g.quaternion); X.set(1, 0, 0).applyQuaternion(g.quaternion); const e = A.solve(g.position, Y, X); return Math.atan2(pv.crossVectors(X, e).dot(Y), X.dot(e)); };
  vm.w.rotation.y = grip(AR, R) - .62 * (1 - B * .5) * (1 - (a.st === 'swing' ? ez(0, .2, a.t / (a.heavy ? .62 : .43)) * (1 - ez(.6, 1, a.t / (a.heavy ? .62 : .43))) : 0)); grip(AL, L); const gripR=a.st==='swing'?.8+.37*swingFeel*feel.weight:Math.sin(T*1.4)*.15+B*.6+rebound*.12,gripL=Math.sin(T*1.4+1)*.15+(state==='play'?B*.16+cc*.25:0);
  AR.pose(og || gripR,calm?Math.sin(T*2.1)*.22:0); AL.pose(ol || gripL,calm?Math.sin(T*1.76+1)*.17:0); AR.step(dt); AL.step(dt);
  if (AL.stage === 2) { const f = pv.copy(AL.wrist).sub(AL.elbow).normalize(), up = new V3(-.75, 1, 0); up.addScaledVector(f, -up.dot(f)).normalize(); L.position.copy(AL.wrist).addScaledVector(up, .043).addScaledVector(f, .02); f.addScaledVector(up, .12).normalize(); up.addScaledVector(f, -up.dot(f)).normalize().negate(); L.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X.crossVectors(f, up), f, up)); } const bare = hands.hidden('L'); L.torch.visible = AL.stage !== 1 && !bare; L.strap.visible = AL.stage === 2 && !bare; a.dim = lerp(a.dim || 0, bare ? 1 : 0, 1 - Math.exp(-dt * 9));
  cam.updateMatrixWorld(true);
  if(state==='play'&&vm.w&&runeRank('rime')&&a.hv>.38&&T>=(a.rimeTick||0)){
    a.rimeTick=T+.042;
    const q=vm.w.userData,k=.36+Math.random()*.58;
    const point=vm.w.localToWorld(new V3(q.shape===1?-.035*k*k:0,q.tip*k,0));
    sparks.add(point.x,point.y,point.z,Math.random()*.13-.065,.12,Math.random()*.13-.065,.85,3.5,5,.003,.21,.08);
  }
  if (state !== 'tale') for (const k of 'RL') { const A = arms[k]; body.sleeve(k, A.group.localToWorld(A.S2.clone()), A.group.localToWorld(A.elbow.clone())); } if (a.st === 'swing' && a.t > .05 && a.t < (a.heavy ? .34 : .24)) { const q = vm.w.userData; trail.add(vm.w.localToWorld(new V3(q.shape===1?-.006:0,q.tip*.30,0)),vm.w.localToWorld(new V3(q.shape===1?-.035:0,q.tip,0)),0,a.heavy?1.20:1); } dropped(dt); const down = AL.stage === 1 && gone, tp = (down ? gone.g : L).localToWorld(new V3(0, .37, 0)), i = W.flames.length; if (bare && !down) tp.copy(pv.set(-.6, -1.1, -.2).applyMatrix4(cam.matrixWorld)); flames.a.setXYZW(i,tp.x,tp.y,tp.z,.22*(1+cc*.18)); flames.a.needsUpdate=true;
  flames.handPos.value.copy(tp); const airflow=state==='play'&&!down&&!bare?1:0;
  flames.handWind.value.set(clamp(-P.vx*.008,-.065,.065)*airflow,0,clamp(-P.vz*.008,-.065,.065)*airflow);
  const fl=.9+.1*Math.sin(T*23)*Math.sin(T*9.1)+.07*Math.sin(T*5.3);
  if(down) torch.position.lerp(pv.copy(tp).setY(tp.y+.25),1-Math.exp(-dt*12));
  else {torch.position.set(-.26,.10,-.30).applyMatrix4(rig.matrixWorld);if(!bare&&state==='play'){pv.copy(tp);pv.y+=.055;const dv=pv.sub(torch.position);if(dv.length()>.40)dv.setLength(.40);torch.position.addScaledVector(dv,.48);}} torch.intensity = 34 * fl * (down ? 1 : 1 - .3 * a.dim); if (Math.random() < dt * 14) sparks.add(tp.x, tp.y + .08, tp.z, (Math.random() - .5) * .3, .5 + Math.random() * .5, (Math.random() - .5) * .3, 9, 3.4, .6, .0045, .8, -.5); post.fx.uPL.value.copy(torch.position); post.fx.uPC.value.setRGB?.(1, 1, 1); post.fx.uPC.value.set(1, .68, .42).multiplyScalar(torch.intensity * .15); dust.mesh.material.uniforms.uPL.value.copy(torch.position); }
// ---------------------------------------------------------------- Orrun, the Horned Warden
// Phase 1: slams and sweeps. Phase 2 (two thirds health): charges, and calls the dead. Phase 3 (one third): every slam sends out a ring of fire.
const B = {}, MOVES = { slam: { wT: .95, rT: 1.0, atk: 1 }, sweep: { wT: .8, rT: .8, atk: 0 }, charge: { wT: 1.05, rT: 1.2, atk: 2 }, triple: { wT: .7, rT: 1.5, atk: 1 }, wave: { wT: 1.25, rT: 1.4, atk: 1 }, call: { wT: 1.5, rT: .6, atk: 3 } };
function choose(e, d) { const ph = e.ph3, o = []; if (d < 4) o.push('slam', 'sweep', 'sweep'); if (d > 4.2 && ph > 1) o.push('charge', 'charge'); if (ph === 3) o.push('wave', d < 4.5 ? 'triple' : 'wave'); if (ph === 2 && d > 3) o.push('wave'); const adds = foes.filter(f => f.alive && f.add).length; if (ph > 1 && adds === 0 && e.callT <= 0) return 'call'; const l = o.filter(k => k !== e.mvk); return (l.length ? l : o)[Math.random() * (l.length || o.length) | 0]; }
function begin3(e, k) { const M = MOVES[k]; e.mvk = k; e.atk = M.atk; e.wT = M.wT; e.st = 'wind'; e.t = 0; e.done = false; e.n = 0; snd.play('growl', ...pan(e.x, e.z)); }
function slamAt(e, r, dmg) { const hx = e.x + Math.sin(e.fy) * 2.3, hz = e.z + Math.cos(e.fy) * 2.3; groundFX(hx,hz,r*1.15,'dust',.65); combatFX.impact(new V3(hx,e.y+.12,hz),{y:1},'boss',1.5); snd.play('boom', ...pan(hx, hz)); shake = Math.max(shake, .8); sparks.burst(new V3(hx, .1, hz), 40, 5, [11, 4, .7], .016, .7, 7); sparks.burst(new V3(hx, .15, hz), 14, 1.6, [.12, .10, .09], -.9, 1.3, -.1); chips.burst('stone', hx, .1, hz, 30, 4, .055); decals.floor(MARK.crack, hx, hz, 3.4); if (Math.hypot(P.x - hx, P.z - hz) < r) hitPlayer(dmg, e.x, e.z, e, true); jolt(hx, hz, 2.2, 5); return [hx, hz]; }
// a sleeper wakes: sitting enemies take longer to get to their feet
function startle(e, wait) { if (e.st !== 'idle') return; const s = e.clip && CLIPS[e.clip.n].seat; e.st = 'alert'; e.t = -wait; e.al = 0; e.up = s ? .62 : 0; e.ad = e.kind === 'boss' ? 1.7 : s ? 1.15 : .5; if (e.im?.chat) { if (e.im.chat.im) e.im.chat.im.chat = null; e.im.chat = null; } }
// something heavy lands: break what is under it, throw what is near
function jolt(x, z, r, v) { for (const b of W.breakables) if (b.alive && Math.hypot(b.x - x, b.z - z) < r * .55) smash(b, 0, 0, 3); phys.blast(x, .1, z, r * 1.7, v); }
function warden(e, dt, d, dx, dz, o) { o.vx = o.vz = 0; o.face = null; e.ph3 ||= 1; e.callT = (e.callT ?? 6) - dt; const want = e.hp < e.max / 3 ? 3 : e.hp < e.max * 2 / 3 ? 2 : 1;
  if (want > e.ph3 && e.st !== 'strike') { e.ph3 = want; e.st = 'roar'; e.t = 0; e.callT = want === 2 ? 0 : 4; snd.play('gate'); snd.play('growl', ...pan(e.x, e.z)); msg(want === 2 ? 'Orrun calls the dead' : 'Orrun burns', 2600); groundFX(e.x,e.z,4.5,want===2?'dust':'boss',1.2); combatFX.pulse(new V3(e.x,e.y+1.8,e.z),want===2?'frost':'fire',1.15,.85); shake = 1; P.vx += dx / d * 9; P.vz += dz / d * 9; sparks.burst(new V3(e.x, 1.6, e.z), 90, 6, [12, 4, .6], .022, 1.2, 1); decals.floor(MARK.scorch, e.x, e.z, 5); }
  if (e.ph3 === 3 && Math.random() < dt * 26) sparks.add(e.x + (Math.random() - .5) * .9, .6 + Math.random() * 2.6, e.z + (Math.random() - .5) * .9, (Math.random() - .5) * .5, 1.2, (Math.random() - .5) * .5, 10, 3, .4, .016, 1, -1);
  if (e.st === 'roar') { if (e.t > 1.5) { e.st = 'chase'; e.cd = .1; } return true; }
  if (e.st === 'stagger') { if (e.t > (e.sg || .5)) { e.st = 'chase'; e.cd = .3; } o.face = e.yaw; return true; }
  if (e.st === 'chase') { const k = e.cd < 0 && e.los ? choose(e, d) : null; if (k) { begin3(e, k); return true; } if (d > 2.9 || !e.los) return false; return true; }
  if (e.st === 'wind') { if (e.mvk === 'slam' || e.mvk === 'sweep' || e.mvk === 'triple') { if (d > 2) { o.vx = dx / d * 1.6; o.vz = dz / d * 1.6; } } if (e.mvk === 'charge' && Math.random() < dt * 30) sparks.burst(new V3(e.x, .1, e.z), 2, 1, [.14, .12, .10], -.35, .7, 0); if (e.t > e.wT) { e.st = 'strike'; e.t = 0; e.fy = Math.atan2(dx, dz); snd.play('heavy', ...pan(e.x, e.z)); } return true; }
  if (e.st === 'strike') { o.face = e.fy; const end = () => { e.st = 'rec'; e.t = 0; };
    if (e.mvk === 'charge') { const k = Math.min(1, e.t * 4) * 11; if (e.t < .5) e.fy += clamp(Math.atan2(Math.sin(Math.atan2(dx, dz) - e.fy), Math.cos(Math.atan2(dx, dz) - e.fy)), -1, 1) * dt * 1.4; e.v.x = o.vx = Math.sin(e.fy) * k; e.v.z = o.vz = Math.cos(e.fy) * k; e.stp = (e.stp || 0) - dt; if (e.stp < 0) { e.stp = .2; snd.play('boom', pan(e.x, e.z)[0], .35); shake = Math.max(shake, .3); decals.floor(MARK.dust, e.x, e.z, 1.4, .6); groundFX(e.x,e.z,.95,'dust',.45); } for (const b of W.breakables) if (b.alive && Math.hypot(b.x - e.x, b.z - e.z) < e.K.r + b.r + .35) smash(b, Math.sin(e.fy), Math.cos(e.fy), 6); if (!e.done && d < 1.7) { e.done = true; hitPlayer(e.dmg * 1.15, e.x, e.z, e, true); P.vx += Math.sin(e.fy) * 12; P.vz += Math.cos(e.fy) * 12; }
      if (e.t > .3 && e.move < 4) { combatFX.impact(new V3(e.x+Math.sin(e.fy)*.8,e.y+1.4,e.z+Math.cos(e.fy)*.8),{x:-Math.sin(e.fy),z:-Math.cos(e.fy)},'stone',1.7); groundFX(e.x,e.z,2.3,'dust'); shake = 1; stop = .08; snd.play('boom', ...pan(e.x, e.z)); snd.play('smash', ...pan(e.x, e.z)); chips.burst('stone', e.x + Math.sin(e.fy), 1.6, e.z + Math.cos(e.fy), 44, 4, .06, { x: -Math.sin(e.fy) * .4, z: -Math.cos(e.fy) * .4 }); e.st = 'stagger'; e.t = 0; e.sg = 2.4; if (e.ph3) log('Orrun is stunned. Strike now'); } else if (e.t > 1.25) end(); return true; }
    if (e.mvk === 'call') { if (!e.done) { e.done = true; e.callT = 22; for (let i = 0; i < e.ph3; i++) raise(e, i); } if (e.t > .5) end(); return true; }
    if (e.t < .16) { o.vx = Math.sin(e.fy) * 3.2; o.vz = Math.cos(e.fy) * 3.2; }
    if (!e.done && e.t > .11) { e.done = true; if (e.mvk === 'sweep') { const f = (dx * Math.sin(e.fy) + dz * Math.cos(e.fy)) / d; if (d < 4.1 && f > .05) hitPlayer(e.dmg * .85, e.x, e.z, e, false); shake = Math.max(shake, .3); } else { const [hx, hz] = slamAt(e, e.mvk === 'triple' ? 2.3 : 2.6, e.dmg * (e.mvk === 'triple' ? .75 : 1)); if (e.mvk === 'wave' || (e.ph3 === 3 && e.mvk === 'slam')) waves.fire(hx, hz, e.dmg * .6); } }
    if (e.t > .3) { if (e.mvk === 'triple' && ++e.n < 3) { e.st = 'wind'; e.wT = .42; e.t = 0; e.done = false; e.gl = false; } else end(); } return true; }
  if (e.st === 'rec') { o.face = e.yaw; if (e.t > MOVES[e.mvk].rT) { e.st = 'chase'; e.cd = .2 + Math.random() * .5; } return true; }
  return false; }
function raise(e, i) { for (let t = 0; t < 14; t++) { const a = Math.random() * 6.28, r = 3 + Math.random() * 3, x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r; if (!W.open(x / C | 0, z / C | 0) || Math.hypot(x - P.x, z - P.z) < 2.2) continue; const f = makeEnemy('skeleton', Math.random() * 7 | 0, Math.max(1, P.depth - 1)); Object.assign(f, { x, z, home: [x, z], y: 0, safe: [x, z], add: true, seen: true, st: 'rise', t: 0 }); f.hp = f.max *= .7; const p = { x, z }; collide(W, p, .5); f.x = p.x; f.z = p.z; f.mesh.position.set(f.x, -1.8, f.z); pose(f, 1); scene.add(f.mesh); foes.push(f); groundFX(f.x,f.z,1.25,'frost',.85); decals.floor(MARK.crack, f.x, f.z, 1.9); chips.burst('stone', f.x, .1, f.z, 16, 3, .04); sparks.burst(new V3(f.x, .1, f.z), 10, 1.2, [.12, .10, .09], -.6, 1.2, -.1); return; } }
// enemies ride the stairs too, and can be knocked into the dark
function footing(e, dt) { const g = W.fy(e.x, e.z); if (e.y > g + .35 || e.vy < 0) { e.vy = (e.vy || 0) - 15 * dt; e.y += e.vy * dt; if (g < -1.5 && e.y < (g > -4 ? g + .9 : -5)) { const spk = g > -4; e.vy = 0; if (spk) { e.y = g + .5; snd.play('smash', ...pan(e.x, e.z)); chips.burst('bone', e.x, e.y, e.z, 20, 2.4, .035); } log(`${e.K.name} ${spk ? 'lands on the spikes' : 'falls into the dark'}`); e.fell = true; e.hp = 0; kill(e, { x: 0, z: 0 }, .4); if (!spk) e.mesh.position.y = -30; } else if (e.y <= g) { e.y = g; e.vy = 0; } } else { e.y += (g - e.y) * (1 - Math.exp(-dt * 16)); e.vy = 0; if (g > -1.5) e.safe = [e.x, e.z]; } }
const ENV = { get foes() { return foes; }, way: (x0, z0, x1, z1) => { const c = (x1 / C | 0) + (z1 / C | 0) * N; if (!W.open(x1 / C | 0, z1 / C | 0) || W.room[c] !== W.room[(x0 / C | 0) + (z0 / C | 0) * N] || !W.F.way(x0, z0, x1, z1) || W.fy(x1, z1) < -.3 || !los(W, x0, z0, x1, z1)) return false; for (const t of W.traps.l) { const dx = x1 - x0, dz = z1 - z0, u = clamp(((t.x - x0) * dx + (t.z - z0) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(x0 + dx * u - t.x, z0 + dz * u - t.z) < 2.2) return false; } return true; }, flat: (x, z) => { const h = W.fy(x, z); if (h < -.05) return false; for (let i = 0; i < 6; i++) if (Math.abs(W.fy(x + Math.cos(i) * .6, z + Math.sin(i) * .6) - h) > .04) return false; return true; } }, IDLE = { vx: 0, vz: 0, face: null };
function foeFx(e) { const near = () => Math.hypot(e.x - cam.position.x, e.z - cam.position.z), w = (x, y, z) => e.mesh.localToWorld(new V3(x, y, z)); return { snd: (k, g) => { const d = near(); if (d < 15) { const [p, v] = pan(e.x, e.z); snd.play(k, p, v * g * (state === 'menu' ? .5 : 1)); } }, puff: (e, f, y) => { if (near() < 14) sparks.burst(w(0, y, f), 6, .5, [.13, .115, .10], -.3, .8, -.05); }, spark: (e, x, y, z) => { if (near() < 12 && Math.random() < .35) { const p = w(x, y, z); sparks.add(p.x, p.y, p.z, (Math.random() - .5) * 1.2, .4 + Math.random(), (Math.random() - .5) * 1.2, 9, 5, 1.6, .006, .3, 7); } }, ember: (e, t) => { if (near() > 14) return; const p = e.bones.gL.getWorldPosition(new V3()), a = t * 6 + Math.random(), q = .11; sparks.add(p.x + Math.cos(a) * q, p.y + .1 + Math.sin(t * 2) * .03, p.z + Math.sin(a) * q, -Math.sin(a) * .5, .12, Math.cos(a) * .5, .8, 3, 6, .02 + Math.random() * .015, .4, -.2); } }; }
function stance(e,dx,dz,d,dt){
  const aware=e.seen&&e.los&&(e.st==='chase'||e.st==='alert'||e.st==='wind');
  const yaw=Math.atan2(dx,dz)-e.yaw,k=1-Math.exp(-dt*9);
  const turn=aware?clamp(Math.atan2(Math.sin(yaw),Math.cos(yaw)),-.54,.54):0;
  const pitch=aware?clamp(Math.atan2(e.y+1.62*e.K.scale-P.y,Math.max(.5,d)),-.3,.32):0;
  e.watchYaw=lerp(e.watchYaw||0,turn,k);
  e.watchPitch=lerp(e.watchPitch||0,pitch,k);
  if(!e.shield)return;
  e.rimKick=Math.max(0,(e.rimKick||0)-dt);
  e.rimTime=Math.max(0,(e.rimTime||0)-dt);
  e.guardOpen=Math.max(0,(e.guardOpen||0)-dt);
  const up=aware&&e.st==='chase'&&d<4.8&&!e.guardOpen&&!e.lost?.has('uL');
  e.brace=lerp(e.brace||0,up?1:0,k);
}
// Use actual foot plant events, independent of frame rate and playback speed.
function footContact(e,oldPhase,d){
  if(d>12||e.move<.55||oldPhase==null||e.st==='rise'||e.fell||!e.alive)return;
  if((oldPhase<.5)===(e.gp<.5))return;
  const foot=e.gp<.5?'aR':'aL';
  if(!e.bones[foot]||e.lost?.has(foot))return;
  const p=e.bones[foot].getWorldPosition(new V3());
  const y=W.fy(p.x,p.z);
  if(!Number.isFinite(y)||Math.abs(y-e.y)>.4)return;
  const heavy=e.K.heavy||e.kind==='boss'||e.kind==='keeper';
  const [stereo,gain]=pan(p.x,p.z),v=gain*(1-d/12)*(heavy ? .68 : .32);
  snd.play('step',stereo,v);
  if(W.F.wet(p.x,p.z)&&y<-.35){
    // Keep recent player wakes intact in crowded channels.
    const oldest=U.uFootWaves.value.reduce((a,b)=>a.z<b.z?a:b);
    if(T-oldest.z>.38)oldest.set(p.x,p.z,T);
    snd.noise(950,180,.19,.17*v,.85,'bandpass',stereo);
    p.y=SURFACE;
    sparks.burst(p,heavy?12:6,heavy?1.4:.84,[.15,.21,.23],-.009,.38,8);
  }else if(heavy&&d<8){
    groundFX(p.x,p.z,.47,'dust',.32);
    snd.tone(92,43,.13,.12*v,'sine',stereo);
  }
}
function enemies(dt) { const fk = (P.z / C | 0) * N + (P.x / C | 0); if (fk !== W.fk) { W.fk = fk; W.ff = W.flow(P.x / C | 0, P.z / C | 0); }
  for (const e of foes) { const dx = P.x - e.x, dz = P.z - e.z, d = Math.hypot(dx, dz); if (e.loose) tumble(e, dt); e.mesh.visible = !!W.seen[(e.z / C | 0) * N + (e.x / C | 0)] || d < 5; e.mesh.userData.lod(d); if (!e.alive) { if (e.fell && e.mesh.position.y < -20) { e.mesh.visible = false; continue; } if (e.mesh.visible) debris(e, dt); if (e.dt > 90) e.mesh.visible = false; continue; } if (d > 45) continue; e.slow = Math.max(0, (e.slow || 0) - dt); const K_ = e.K, hot = (e.kind === 'boss' ? [1, 1, 1.12, 1.28][e.ph3 || 1] : 1) * (e.slow > 0 && e.kind !== 'boss' ? .6 : 1); e.t += dt * hot; e.cd -= dt; e.lt = (e.lt || 0) - dt; if (e.lt < 0) { e.lt = .2 + Math.random() * .1; { const lv = Math.abs(e.y - P.gy) < 1.1; e.los = d < 2.1 && lv || d < 22 && los(W, e.x, e.z, P.x, P.z); e.way = lv && W.F.way(e.x, e.z, P.x, P.z); } if (!e.seen && e.los && d < (e.kind === 'boss' ? 14 : 12) && state === 'play') { e.seen = true; startle(e, 0); snd.play('growl', ...pan(e.x, e.z)); if (e.kind === 'boss') { msg(K_.name, 3500); groundFX(e.x,e.z,3.6,'dust',1.1); combatFX.pulse(new V3(e.x,e.y+1.5,e.z),'boss',.65,.7); foeBar(e); } for (const o of foes) if (!o.seen && Math.hypot(o.x - e.x, o.z - e.z) < 6) { o.seen = true; startle(o, .15 + Math.random() * .35); } } } if (e.kind === 'boss' && e.seen) foeBar(e);
    const red = !!K_.heavy || e.kind === 'boss'; if (e.st === 'wind' && !e.gl && e.t > (e.wT || K_.wind) - .42) { e.gl = true; const b = e.kind === 'spider' ? e.bones.head : K_.cast ? e.bones.gL : K_.bow ? e.bones.shd : e.bones.wpn; if (e.mesh.visible) glints.fire(b, new V3(0, 0, e.kind === 'spider' ? .2 : K_.bow || K_.cast ? 0 : .62), red, red ? 1.4 : 1); if (red) snd.play('warn', ...pan(e.x, e.z)); } if (e.st !== 'wind') e.gl = false;
    let vx = 0, vz = 0, face = Math.atan2(dx, dz); if (e.st === 'idle') { face = e.yaw; if (e.seen) { if (state === 'play') e.st = 'chase'; else if (!e.clip) clip(e, e.K.human ? 'cheer' : 'look'); } else if (d < 34) { mind(e, dt, ENV, IDLE); vx = IDLE.vx; vz = IDLE.vz; face = IDLE.face ?? e.yaw; } }
    else if (e.st === 'alert') { if (e.t < 0) face = e.yaw; if (e.t >= 0 && !e.al) { e.al = 1; rest(e); if (e.kind === 'spider') e.trick = { n: 'rear', t: 0, d: .6 }; else if (e.sp) e.sv.cx -= 3; } if (e.al === 1 && e.t >= e.up) { e.al = 2; taunt(e); } if (e.t > e.ad) { e.st = 'chase'; e.cd = Math.max(e.cd, .1); } }
    else if (e.kind === 'boss' && warden(e, dt, d, dx, dz, B)) { vx = B.vx; vz = B.vz; face = B.face ?? face; }
    else if (e.st === 'rise') { if (e.t > 1.3) { e.st = 'chase'; e.cd = .5; } }
    else if (e.st === 'chase') { let tx = dx / d, tz = dz / d; const inR = (K_.ranged || Math.abs(e.y - P.gy) < 1.2) && d < K_.reach + (K_.ranged ? 0 : e.sk > .3 ? .35 : -.15); if ((!e.los || !K_.ranged && !e.way) && W.ff) { const cx = e.x / C | 0, cz = e.z / C | 0; let b = W.ff[cz * N + cx], g = null; if (b < 0) b = 999; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = W.open(cx + i, cz + j) && W.F.pass(cx, cz, cx + i, cz + j, true) ? W.ff[(cz + j) * N + cx + i] : -1; if (q >= 0 && q < b) { b = q; g = [cx + i, cz + j]; } } if (g) { const ax = (g[0] + .5) * C - e.x, az = (g[1] + .5) * C - e.z, al = Math.hypot(ax, az) || 1; tx = ax / al; tz = az / al; } face = Math.atan2(tx, tz); }
      const retreat=burning.size&&!K_.heavy&&e.kind!=='boss'&&evadeFire(e);
      if(retreat){
        vx=retreat[0]*K_.sp*hot*1.16;
        vz=retreat[1]*K_.sp*hot*1.16;
      }else if (K_.ranged && e.los && d < 4.5) { vx = -tx * K_.sp * .8; vz = -tz * K_.sp * .8; } else if (!(inR && e.los)) { vx = tx * K_.sp * hot; vz = tz * K_.sp * hot; e.sk = e.move < K_.sp * .3 ? Math.min(1.6, (e.sk || 0) + dt) : Math.max(0, (e.sk || 0) - dt * .7); if (e.sk > .35) { if (!e.sd || (e.sT -= dt) < 0) { e.sd = e.sd ? -e.sd : e.ph % 2 > 1 ? 1 : -1; e.sT = .9 + Math.random() * .8; } vx = (tx * .35 - tz * e.sd) * K_.sp * hot; vz = (tz * .35 + tx * e.sd) * K_.sp * hot; } } else if (!K_.ranged && e.kind !== 'boss') { const o = Math.sin(e.home[0] * 3 + T * .45 + e.home[1]) > 0 ? .75 : -.75; vx = -tz * o; vz = tx * o; if (e.cd > .35 && !e.clip && Math.random() < dt * .5) taunt(e); } else if (K_.ranged) { const s = Math.sin(e.ph * .6 + e.home[0]) > 0 ? 1 : -1; vx = -tz * s * .8; vz = tx * s * .8; } const busy = foes.filter(o => o !== e && o.alive && (o.st === 'wind' || o.st === 'strike') && !o.K.ranged).length; if (!retreat && !(e.rimTime>.52) && e.kind !== 'boss' && inR && e.los && e.cd < 0 && (K_.ranged ? foes.filter(o => o !== e && o.alive && o.K.ranged && o.st === 'wind').length < 2 : busy < 2)) { e.st = 'wind'; e.t = 0; e.atk = Math.random() < .5 ? 1 : 0; e.done = false; if (e.kind === 'boss') { e.atk = 1; snd.play('growl', ...pan(e.x, e.z)); } } }
    else if (e.st === 'wind') { if (K_.cast && e.mesh.visible) { e.bones.gL.getWorldPosition(pv); for (let i = 0; i < 3; i++) { const a = Math.random() * 6.3, q = .5 * (1 - e.t / K_.wind) + .05; sparks.add(pv.x + Math.cos(a) * q, pv.y + (Math.random() - .5) * q, pv.z + Math.sin(a) * q, -Math.cos(a) * q * 3, .3, -Math.sin(a) * q * 3, .8, 3, 6, .02 + .03 * e.t, .28, -.5); } } if (!K_.ranged && d > 1.2) { vx = dx / d * K_.sp * .35; vz = dz / d * K_.sp * .35; } if (e.t > K_.wind) { e.st = 'strike'; e.t = 0; e.fy = face; snd.play(K_.ranged && !K_.bow ? 'fire' : e.kind === 'boss' ? 'heavy' : 'swing', ...pan(e.x, e.z)); if (K_.ranged) { const o = new V3(e.x + dx / d * .5, e.y + 1.5, e.z + dz / d * .5); shoot(o.x, o.y, o.z, new V3(P.x + P.vx * d * .05 - o.x, P.y - .25 - o.y, P.z + P.vz * d * .05 - o.z).normalize(), K_.bow ? 19 : 9.5, e.dmg, false, K_.bow, e); } } }
    else if (e.st === 'strike') { face = e.fy; if (!K_.ranged) { if (e.t < .16) { const lg = K_.lunge ? 8.5 : 2.6; vx = Math.sin(e.fy) * lg; vz = Math.cos(e.fy) * lg; } if (!e.done && e.t > .11) { e.done = true; if (e.kind === 'boss') { const hx = e.x + Math.sin(e.fy) * 2.3, hz = e.z + Math.cos(e.fy) * 2.3; snd.play('boom', ...pan(hx, hz)); shake = Math.max(shake, .75); sparks.burst(new V3(hx, .1, hz), 50, 4.5, [.22, .18, .15], -.08, .9, 10); sparks.burst(new V3(hx, .1, hz), 40, 5, [11, 4, .7], .016, .7, 7); if (Math.hypot(P.x - hx, P.z - hz) < 2.6) hitPlayer(e.dmg, e.x, e.z, e); } else { const f = (dx * Math.sin(e.fy) + dz * Math.cos(e.fy)) / d; if (d < K_.reach + .45 && f > .55 && Math.abs(e.y - P.gy) < 1.4) hitPlayer(e.dmg, e.x, e.z, e, red); if (K_.heavy) { const hx = e.x + Math.sin(e.fy) * 1.7, hz = e.z + Math.cos(e.fy) * 1.7; if (W.open(hx / C | 0, hz / C | 0)) { groundFX(hx,hz,1.65,'dust',.48); combatFX.impact(new V3(hx,e.y+.1,hz),{y:1},'stone',1.1); decals.floor(MARK.crack, hx, hz, 1.6); jolt(hx, hz, 1.5, 3.6); chips.burst('stone', hx, e.y + .1, hz, 10, 2.4, .035); sparks.burst(new V3(hx, e.y + .1, hz), 6, .8, [.12, .11, .10], -.5, .9, -.1); shake = Math.max(shake, .4); snd.play('boom', pan(hx, hz)[0], .5); } } } } } if (e.t > .26) { e.st = 'rec'; e.t = 0; } }
    else if (e.st === 'rec') { face = e.yaw; if (e.t > K_.rec) { e.st = 'chase'; e.cd = .25 + Math.random() * .8; } } else if (e.st === 'stagger') { face = e.yaw; if (e.t > (e.sg || .4)) { e.st = 'chase'; e.cd = Math.max(e.cd, .25); } }
    for (const o of foes) if (o !== e && o.alive) { const ax = e.x - o.x, az = e.z - o.z, q = Math.hypot(ax, az), m = e.K.r + o.K.r + .15; if (q < m && q > .001) { vx += ax / q * (m - q) * 6; vz += az / q * (m - q) * 6; } } const g = 1 - Math.exp(-dt * 8); e.v.x += (vx - e.v.x) * g; e.v.z += (vz - e.v.z) * g; const ox = e.x, oz = e.z; e.x += (e.v.x + e.kb.x) * dt; e.z += (e.v.z + e.kb.z) * dt; e.kb.multiplyScalar(Math.exp(-dt * 7)); collide(W, e, e.K.r, e.y, Math.hypot(e.kb.x, e.kb.z) < 1.5 && W.fy(e.x, e.z) > -1.5); footing(e, dt); e.move = Math.hypot(e.x - ox, e.z - oz) / Math.max(dt, .001); let dy = face - e.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); e.yaw += dy * (1 - Math.exp(-dt * (e.st === 'wind' ? 4 : 7))); if (e.alive) e.mesh.position.set(e.x, e.st === 'rise' ? -1.8 * (1 - Math.min(1, e.t / 1.2)) ** 2 : e.y, e.z); e.mesh.rotation.y = e.yaw; if(K_.human)stance(e,dx,dz,d,dt);
    if (e.mesh.visible) {
      const phase=e.gp;
      if (e.clip) setFx(e.fx ||= foeFx(e));
      pose(e, dt * hot);
      if(K_.human)footContact(e,phase,d); if (e.st === 'strike' && K_.human && !K_.ranged && e.t < .2 && e.mesh.visible) { e.bones.wpn.updateWorldMatrix(true, false); foeTrail.add(e.bones.wpn.localToWorld(new V3(0, 0, .3)), e.bones.wpn.localToWorld(new V3(0, 0, e.kind === 'boss' ? 1.1 : .75)),e,e.kind==='boss'?1.45:1); } } } }
// Redirect the actual projectile once. A moving shooter can still evade it.
function turnShot(b){
  const a=anim(),v=b.v,p=b.m.position;
  const speed=v.length(),horizontal=Math.hypot(v.x,v.z);
  if(a.inv>0||P.hp<=0||a.bt>=.24||a.block<=.4||P.st<=0||!horizontal)return false;
  if((v.x*Math.sin(P.yaw)+v.z*Math.cos(P.yaw))/horizontal<=.25)return false;
  const target=b.source;
  if(target?.alive){
    const y=target.y+(target.K.h ? .62 : 1.08*target.K.scale);
    v.set(target.x-p.x,y-p.y,target.z-p.z).normalize();
  }else v.normalize().negate();
  if(b.arrow)b.m.quaternion.setFromUnitVectors(new V3(0,0,1),v);
  v.multiplyScalar(speed*1.35);
  b.t=0;b.mine=true;b.returned=true;b.source=null;
  b.dmg=Math.max(18,b.dmg*1.65);
  parry(a,null);
  P.st=Math.min(P.stm,P.st+15);
  stop=.075;
  snd.play('parry');
  snd.tone(1250,380,.26,.085);
  const at=new V3(P.x-Math.sin(P.yaw)*.83,P.gy+1.38,P.z-Math.cos(P.yaw)*.83);
  combatFX.impact(at,v.clone().normalize(),'parry',1.4);
  sparks.burst(at,23,3,[6,10,14],.013,.32,6);
  log(b.arrow?'Arrow returned':'Spell returned');
  return true;
}
function shots(dt) { let li = 0; bolts = bolts.filter(b => { b.t += dt; const p = b.m.position; let dead = b.t > 4; for (let s = 0; s < 2 && !dead; s++) { p.addScaledVector(b.v, dt / 2); const cx = p.x / C | 0, cz = p.z / C | 0; if (!W.open(cx, cz) || p.y < W.fy(p.x, p.z) + .03 || p.y > W.H[cz * N + cx]) dead = true; for (const o of W.bk.get(cz * N + cx) || []) if (o.r > .4 && p.y < 1.2 && Math.hypot(p.x - o.x, p.z - o.z) < o.r) dead = true; if(dead)break; if (b.mine) {
      if(!b.arrow&&!b.returned)for(const q of W.breakables){
        if(q.k==='barrel'&&q.alive&&p.y>(q.y||0)-.03&&p.y<(q.y||0)+.95*q.s&&Math.hypot(q.x-p.x,q.z-p.z)<.4*q.s){dead=true;break;}
      }
      if(W.works)for(const urn of W.works.urns){
        if(urn.alive && Math.abs(p.y-urn.y-.38*urn.s)<.42*urn.s && Math.hypot(p.x-urn.x,p.z-urn.z)<.32*urn.s){dead=true;break;}
      }
      for (const e of foes) if (e.alive && Math.hypot(e.x - p.x, e.z - p.z) < e.K.r + .18 && p.y > e.y - .1 && p.y - e.y < (e.K.h ? 1.1 : 2 * e.K.scale)) {
        if(b.arrow){
          const l=Math.hypot(b.v.x,b.v.z)||1;
          damage(e,b.dmg,{x:b.v.x/l,z:b.v.z/l},false,1);
          b.struck=true;
          snd.play('hit',...pan(p.x,p.z));
        }
        dead = true; break;
      } } else if (Math.hypot(P.x - p.x, P.z - p.z) < .45 && Math.abs(p.y - P.gy - 1.2) < .9) { if(turnShot(b))continue; hitPlayer(b.dmg, p.x - b.v.x, p.z - b.v.z); dead = true; } }
    if (b.arrow) {
      if (!dead){
        if(b.returned)combatFX.wake(p,b.v,'frost');
        return true;
      }
      objs.remove(b.m);
      if(b.struck){combatFX.impact(p,b.v.clone().negate(),'parry',.83);return false;}
       combatFX.impact(p,b.v.clone().negate(),'stone',.65); sparks.burst(p, 9, 2, [8, 4, 1], .01, .3, 9); snd.play('block', pan(p.x, p.z)[0], .25); return false; }
    const hot=b.mine&&!b.returned, c = hot ? [9, 3.2, .6] : [1.2, 4, 8], kind=hot?'fire':'frost'; b.fxT=(b.fxT||0)+dt; if (!dead && b.fxT>.026) { b.fxT=0; combatFX.wake(p,b.v,kind); } for (let i = 0; i < 2; i++) sparks.add(p.x, p.y, p.z, (Math.random() - .5) * .7, (Math.random() - .3) * .7, (Math.random() - .5) * .7, ...c, .055 * Math.random() + .01, .35, -.5); if (dead && b.mine) thump(p.x + b.v.x * .03, p.z + b.v.z * .03, 2); if (dead) { objs.remove(b.m); combatFX.impact(p,b.v.clone().negate(),kind,1.4); combatFX.pulse(p,kind,b.cinder?1.55:.68,.35);
    if(b.cinder){
      sparks.burst(p,52,6,[14,6,1],.025,.55,5);
      snd.tone(95,32,.44,.18,'sine',pan(p.x,p.z)[0]);
    } if (W.open(p.x/C|0,p.z/C|0) && p.y-W.fy(p.x,p.z)<.7) groundFX(p.x,p.z,1.45,kind,.50); sparks.burst(p, 40, 4, c, .03, .6, 4); snd.play('boom', ...pan(p.x, p.z)); { const v = b.v.clone().normalize(), bx = p.x - v.x * .35, bz = p.z - v.z * .35; if (!W.open(p.x / C | 0, p.z / C | 0)) { const n = wallNormal(bx, bz, p.x, p.z); decals.add(MARK.scorch, (n.x ? Math.round(p.x / C) * C : p.x) + n.x * .035, p.y, (n.z ? Math.round(p.z / C) * C : p.z) + n.z * .035, n, 1.3, 1.3, undefined, b.mine ? 1 : .6); chips.burst('stone', bx, p.y, bz, 7, 2, .025, { x: n.x * .5, z: n.z * .5 }); } else decals.floor(MARK.scorch, p.x, p.z, p.y < .6 ? 1.5 : 1, p.y < .6 ? 1 : .5); } boom = { p: p.clone(), t: .35, c }; if (b.mine) { shake = Math.max(shake, .2); for (const e of [...foes]) { const dx = e.x - p.x, dz = e.z - p.z, l = Math.hypot(dx, dz); if (e.alive && l < 2.1 + e.K.r * .5) damage(e, b.dmg * (l < .9 + e.K.r ? 1 : .55), { x: dx / (l || 1), z: dz / (l || 1) }, false, 1.1); } for (const q of W.breakables) if (q.alive && Math.hypot(q.x - p.x, q.z - p.z) < 1.7) { const l = Math.hypot(q.x - p.x, q.z - p.z) || 1; if(hot&&q.k==='barrel'){
        if(Math.abs(p.y-(q.y||0)-.45)<1.55&&los(W,p.x,p.z,q.x,q.z))ignite(q,1.3);
      }else smash(q, (q.x - p.x) / l, (q.z - p.z) / l, 5); } phys.blast(p.x, p.y, p.z, 4.2, 6.5); } return false; } if (li < 1) { const l = pool[li++]; l.position.copy(p); l.color.setRGB(c[0] / 9, c[1] / 9, c[2] / 9); l.intensity = 16; } return true; }); if (!li) pool[0].intensity = 0; if (boom) { boom.t -= dt; pool[1].position.copy(boom.p); pool[1].color.setRGB(boom.c[0] / 9, boom.c[1] / 9, boom.c[2] / 9); pool[1].intensity = Math.max(0, boom.t) * 150; if (boom.t <= 0) boom = null; } else pool[1].intensity = 0; }
let boom = null, ct = 0, mpt = 0;
// World flames emit a few drifting embers and occasional low-opacity smoke.
function ambientFlames(){
  if(!W?.flames?.length)return;
  const ticks=W.emberTicks||=(new Float32Array(W.flames.length));
  for(let i=0;i<W.flames.length;i++){
    const q=W.flames[i],dist=Math.hypot(q[0]-cam.position.x,q[2]-cam.position.z);
    if(dist>14||T<ticks[i])continue;
    const seed=Math.sin(i*67.39+Math.floor(T*9)*14.27)*43758.5453, v=seed-Math.floor(seed), large=q[3]>1.3;
    ticks[i]=T+(large?.25:.78)+v*.55;
    const a=v*Math.PI*2, r=.075*q[3],k=large?1.1:.74;
    sparks.add(q[0]+Math.cos(a)*r,q[1]+.16*q[3],q[2]+Math.sin(a)*r,Math.cos(a)*.22,.42+v*.75,Math.sin(a)*.22,5.5*k,2.05*k,.27*k,.004+v*.004,.64+v*.45,-.35);
    if(large&&v>.78)sparks.add(q[0],q[1]+.32,q[2],Math.cos(a)*.08,.25,Math.sin(a)*.08,.07,.06,.052,-.15,1.4,-.12);
  }
}
function ceilingDrips() {
  if(!W?.drips?.length) return;
  for(const q of W.drips){
    if(Math.hypot(q.x-cam.position.x,q.z-cam.position.z)>13) {q.splash=0;continue;}
    if(q.splash && T>=q.splash){q.splash=0;for(let i=0;i<3;i++){const a=i*2.094+q.phase;sparks.add(q.x,q.floor+.045,q.z,Math.cos(a)*.25,.22,Math.sin(a)*.25,.24,.52,.48,.005,.22,5);}}
    if(q.next==null)q.next=T+q.phase;
    if(T<q.next)continue;
    q.next=T+q.period;const fall=Math.sqrt(2*(q.y-q.floor)/9);
    q.splash=T+fall;sparks.add(q.x,q.y,q.z,0,0,0,.32,.65,.60,.0055,fall+.045,9);
  }
}
function sim(dt) { if (stop > 0) { stop -= dt; dt *= .06; } T += dt; U.uTime.value = T; [gx, gy] = pad(dt); if (state === 'play') { player(dt); millStep(dt); enemies(dt); shots(dt); if(burning.size)burnStep(dt); phys.step(dt, P, foes, rattle); if (state === 'play') { W.traps.step(dt, T, P, foes, hooks); } if (state === 'play') loot(dt); hud(dt); } else if (state === 'dead') { for (const e of foes) if (e.alive && e.seen && e.kind !== 'boss' && (e.st === 'chase' || e.st === 'alert')) { e.st = 'idle'; rest(e); } enemies(dt * .6); shots(dt); hud(dt); } ceilingDrips(); ambientFlames(); sparks.step(dt); combatFX.step(dt); chips.step(dt); trail.step(dt); foeTrail.step(dt, 5); glints.step(dt); if (state === 'play') waves.step(dt, P, null, w => { if (anim().inv > 0) {
    anim().cinder=6;
    log('Fire caught · Your next bolt is free');
    snd.tone(360,900,.32,.11);
    combatFX.pulse(new V3(P.x,P.gy+.25,P.z),'fire',1,.38);
    sparks.burst(new V3(P.x,P.gy+.4,P.z),23,2,[12,4,.4],.016,.4,2);
    return;
  } hitPlayer(w.dmg, w.x, w.z, null, true); }); if (P && state !== 'menu') view(dt); swayDecor(W,dt,T,cam.position,state==='play'?P:null); frameNo++; wallShadows(dt); ct -= dt; if (ct < 0) { ct = .1; cull(W, cam.position.x, cam.position.z); mpt++; if (state === 'play') map(); } }
// the title screen: the dead sit around a camp fire and get on with things
function menuCam(dt) { flames.handWind.value.set(0,0,0); T += dt; U.uTime.value = T; const s = menuCam.s, M = menuCam.m; cam.position.set(s.x + Math.sin(T * .1) * .35, 1.22 + Math.sin(T * .17) * .07, s.z + Math.cos(T * .1) * .35); if (Math.abs(cam.fov - 56) > .1) { cam.fov = 56; cam.updateProjectionMatrix(); } cam.rotation.set(-.03, s.a + Math.sin(T * .07) * .07, 0); cam.updateMatrixWorld(true); vis(false); const f = .88 + .12 * Math.sin(T * 13.1) * Math.sin(T * 7.3) + .08 * Math.sin(T * 4.1);
  torch.position.set(M.x + Math.sin(T * 9.7) * .02, .62 + Math.sin(T * 11.3) * .03, M.z + Math.cos(T * 8.9) * .02); torch.intensity = 34 * f; post.fx.uPL.value.copy(torch.position); post.fx.uPC.value.set(1, .55, .25).multiplyScalar(1.6 * f); flames.a.setXYZW(W.flames.length, M.x, .20, M.z, .95); flames.a.needsUpdate = true; if (Math.random() < dt * 26) sparks.add(M.x + (Math.random() - .5) * .25, .35, M.z + (Math.random() - .5) * .25, (Math.random() - .5) * .35, .7 + Math.random() * .8, (Math.random() - .5) * .35, 9, 3.2, .5, .006 + Math.random() * .006, 1.2 + Math.random(), -.35);
  ceilingDrips(); ambientFlames(); swayDecor(W,dt,T,cam.position,null); phys?.sway(dt,{x:cam.position.x,z:cam.position.z},[]); for (const e of M.cast) { mind(e, dt, ENV, IDLE); const g = 1 - Math.exp(-dt * 8), ox = e.x, oz = e.z; e.v.x += (IDLE.vx - e.v.x) * g; e.v.z += (IDLE.vz - e.v.z) * g; e.x += e.v.x * dt; e.z += e.v.z * dt; if (!e.im.hold) collide(W, e, e.K.r, 0, true); e.move = Math.hypot(e.x - ox, e.z - oz) / Math.max(dt, .001); let dy = (IDLE.face ?? e.yaw) - e.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); e.yaw += dy * (1 - Math.exp(-dt * 5)); e.mesh.position.set(e.x, W.fy(e.x, e.z), e.z); e.mesh.rotation.y = e.yaw; e.mesh.visible = true; e.mesh.userData.lod(e.mesh.position.distanceTo(cam.position)); setFx(e.fx ||= foeFx(e)); pose(e, dt); } wallShadows(dt,cam.position); sparks.step(dt); }
function menu() { updateSlot(); clearCombatFX(); state = 'menu'; if (!P || P.hp <= 0 || !W || W.depth !== 1) { P = newPlayer(); if (!W || W.depth !== 1) { P.seed = 4242; build(1); } } $('hud').hidden = true; $('cont').hidden = !save; if (save) $('cont').textContent = `Floor ${save.depth} checkpoint`; show('menu'); if (menuCam.w === W) return; menuCam.w = W;
  const clear = (x, z, r) => { for (let i = 0; i < 12; i++) if (!ENV.way(x, z, x + Math.cos(i * .524) * r, z + Math.sin(i * .524) * r)) return false; for (const b of W.breakables) if (Math.hypot(b.x - x, b.z - z) < r) return false; return true; };
  let best = null; for (const o of W.rooms) for (let i = 0; i < 48; i++) { const x = o.cx * C + 1.5 + (i & 1 ? 1.5 : 0), z = o.cz * C + 1.5 + (i & 2 ? 1.5 : 0), a = i / 48 * 6.283; if (!W.open(x / C | 0, z / C | 0)) continue; let d = 0; while (d < 22 && los(W, x, z, x - Math.sin(a) * d, z - Math.cos(a) * d)) d += .5; const fx = x - Math.sin(a - .37) * 3.3, fz = z - Math.cos(a - .37) * 3.3; const sc = Math.min(d, 15) + o.h * 2 + (['hall', 'exit'].includes(o.type) ? 4 : 0) + (clear(fx, fz, 1.9) ? 14 : 0) + W.flames.filter(f => { const dx = f[0] - x, dz = f[2] - z, l = Math.hypot(dx, dz); return l < 14 && l > 3 && (dx * -Math.sin(a) + dz * -Math.cos(a)) / l > .75; }).length * 1.5; if (d > 7 && (!best || sc > best.sc)) best = { sc, x: x + Math.sin(a) * 1.2, z: z + Math.cos(a) * 1.2, a, fx, fz }; }
  menuCam.s = best; cull(W, best.x, best.z); for (const e of foes) e.mesh.visible = false; const f = { x: best.fx, z: best.fz }; collide(W, f, .8); const g = camp(f.x, W.fy(f.x, f.z), f.z); objs.add(g); const M = menuCam.m = { ...f, cast: [] };
  // kind, look, angle around the fire (0 is the far side, seen from the camera), distance, what they do there
  for (const [k, v, an, r, h] of [['skeleton', 1, .55, 1.25, [['warm', 3], ['sit', 1]]], ['skeleton', 5, -.75, 1.35, [['hone', 3], ['sit', 1]]], ['skeleton', 2, 1.5, 1.7, [['lean', 2], ['blade', 1.6], ['look', 1], ['scratch', 1], ['jaw', .8], ['laugh', .7]]], ['cultist', 0, -1.25, 2.0, [['ember', 2], ['chant', 1.6], ['look', .6]]], ['archer', 0, .25, 3.6, null], ['spider', 0, 1.0, 4.4, null]]) { const e = makeEnemy(k, v, 1), t = best.a + Math.PI + an; e.x = f.x + Math.sin(t) * r; e.z = f.z + Math.cos(t) * r; if (h ? !W.open(e.x / C | 0, e.z / C | 0) : !ENV.way(f.x, f.z, e.x, e.z)) { e.mesh.skeleton.dispose(); continue; } if (!h || r > 2) collide(W, e, .45); e.home = [e.x, e.z]; e.yaw = Math.atan2(f.x - e.x, f.z - e.z); e.im = { t: 0, k: 'stand', hold: h, face: h ? e.yaw : undefined }; if (h) clip(e, h[0][0], 20 + Math.random() * 10); scene.add(e.mesh); foes.push(e); M.cast.push(e); for (let i = 0; i < 40; i++) pose(e, .05); } }
// ---------------------------------------------------------------- frame loop, with resolution that follows the frame rate
let lt = 0, acc = 0, fc = 0, good = 0, cap = 1, ftm = 0; function frame(t) { requestAnimationFrame(frame); if (state === 'load' || state === 'travel') { lt = t; acc = fc = 0; return; } const real = Math.min(.25, (t - lt) / 1000 || .016); lt = t; draw(Math.min(.05, real)); acc += real; fc++; if (acc > .75) { const ms = acc / fc * 1000; if (state === 'play') { $('fps').textContent = `${Math.round(1000 / ms)} fps, ${post.w}×${post.h}\n${renderer.info.render.calls} draws`; } if (S.auto && document.hasFocus()) { if (ms > 18.6 && scale > .5) { cap = scale; scale = Math.max(.5, scale * (ms > 26 ? .8 : .9)); good = 0; resize(); } else if (ms < 17.4 && scale < 1 && ++good > 8) { good = 0; const n = Math.min(1, scale * 1.08); if (n < cap - .01 || ++ftm > 4) { scale = n; ftm = 0; resize(); } } } acc = fc = 0; } }
// every light that moves is passed to the fog and to the bounce map
function beams(dt) { const L = post.lights, set = (i, p, r, g, b) => { L[i].p.set(p.x, p.y, p.z, 0); L[i].c.set(r, g, b); }, k = torch.intensity * .085; set(0, torch.position, k, k * .46, k * .17); pool.forEach((l, i) => { const m = l.intensity * .2; set(i + 1, l.position, l.color.r * m, l.color.g * m, l.color.b * m); });
  let n = 3; for (const t of W.traps.l) if (t.k === 'f' && t.on && n < 5) { const f = 3 + Math.random() * 1.2; set(n++, pv.set(t.o[0] + t.d[0], 1, t.o[2] + t.d[1]), f, f * .4, f * .1); } while (n < 5) L[n++].c.set(0, 0, 0); wallT.forEach((s, i) => post.fx.uW.value[i].set(s.l.position.x, s.l.position.y, s.l.position.z, Q[S.q].torches ? (s.power??s.f) : 0));
  U.uActorFire.value.set(...W.th.torch); U.uActorPower.value.set(...wallT.map(s=>s.t&&Q[S.q].torches?Math.min(2.2,s.t[3]||1)*(s.power??s.f):0));
  // Thin the veil as the nave opens up. Keep the low mist over the water.
  if (W.bell) {
    const distance = Math.max(Math.abs(cam.position.x-W.bell.x),Math.abs(cam.position.z-W.bell.z));
    const mill=W.works;
    const dam=mill ? Math.max(Math.abs(cam.position.x-mill.x),Math.abs(cam.position.z-mill.z)) : Infinity;
    post.fx.uDens.value = W.th.dens * Math.min(lerp(.46,1,clamp((distance-9)/4,0,1)),lerp(.18,1,clamp((dam-11)/6,0,1)));
  }
  if (W.moons.length) { const c = cam.position; W.moons.sort((a, b) => Math.hypot(a[0] - c.x, a[1] - c.z) - Math.hypot(b[0] - c.x, b[1] - c.z)); } for (let i = 0; i < 2; i++) { const m = W.moons[i]; m ? post.fx.uM.value[i].set(m[0], m[1], m[2], W.bell && m[0] === W.bell.x && m[1] === W.bell.z ? .48 : W.works && m[0]===W.works.x && m[1]===W.works.z ? .38 : 1.25) : post.fx.uM.value[i].set(0, 0, 0, 0); } post.bounce(dt); }
function draw(dt) { if (state === 'tale' && tale) { dt = Math.min(dt, .05); T += dt; U.uTime.value = T; frameNo++; tale.step(dt); vis(true); view(dt); vm.R.visible = arms.R.group.visible = !!tale.armed.on; wallShadows(dt); sparks.step(dt); if (tale.over) tale.done(); } if (state === 'menu' || (state === 'sets' && back === 'menu')) menuCam(dt); else if (['play', 'dead', 'fade'].includes(state)) { vis(state !== 'dead'); sim(dt); } const u = post.fin.uniforms; u.uHurt.value = hurt; u.uLow.value = P && state !== 'menu' ? clamp(1 - P.hp / P.max / .3, 0, 1) * (.75 + .25 * Math.sin(T * 5)) : 0; u.uExp.value = S.bri; renderer.info.reset(); if (W) beams(dt); U.uContactCount.value=actorContacts(foes,W,cam.position,U.uContacts.value,!!Q[S.q].det); post.render(scene, cam); }
// ---------------------------------------------------------------- menus
let back = 'menu'; const resume = () => { stale ? travel(P.depth, null, 900) : play(); }, sets = f => { back = f; state = 'sets'; show('sets'); };
$('go').onclick = () => { millStart=false; return (bellPreview || qs.has('test') && !qs.has('tale')) ? enter(true) : newRun(); }; $('cont').onclick = () => enter(false); $('res').onclick = resume; $('opt').onclick = () => sets('menu'); $('opt2').onclick = () => sets('pause'); $('back').onclick = () => { state = back; show(back); }; $('quit').onclick = () => { save = null; store.set('hm.run', null); W && (W.depth = 0); menu(); }; $('again').onclick = () => enter(true); $('deeper').onclick = () => travel(P.depth + 1, () => { build(P.depth + 1); keep(); }); $('full').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); };
for (const k of ['q', 'gore', 'auto', 'sens', 'fov', 'bri', 'vol', 'shk']) { const e = $(k); if (e.type === 'checkbox') e.checked = S[k]; else e.value = S[k]; e.oninput = () => { S[k] = e.type === 'checkbox' ? e.checked : +e.value; store.set('hm.set', S); if (k === 'q') { quality(); stale = true; } else if (k === 'auto') { scale = 1; resize(); } else if (k === 'fov') resize(); else if (k === 'vol') snd.set(S.vol); }; }
async function boot(h) { if (h?.save && !save) save = h.save; const names = { wall: 'Laying the walls', floor: 'Setting flagstones', cobble: 'Packing cobbles', wood: 'Splitting timber', iron: 'Rusting the iron', bone: 'Bleaching bones', carved: 'Carving pillars', cloth: 'Fraying banners', steel: 'Forging steel' }; if (qs.has('q')) S.q = +qs.get('q'); quality();
  const assets = loadAssets(aniso(), f => { if (state === 'load' && !failed) $('lt').textContent = `Hauling in the armoury, ${Math.round(f * 100)}%`; }), ph = loadPhysics(); await window.introIn; await assets; await ph;
  setTex(await makeTextures(renderer, texSize = texMax(), aniso(), (k, f) => { $('lt').textContent = names[k] + '…'; document.querySelector('#load b').style.width = f * 85 + '%'; })); $('lt').textContent = 'Lighting the torches…'; document.querySelector('#load b').style.width = '92%'; await new Promise(r => setTimeout(r, 20)); scene.environment = environment(renderer); vm = viewmodel(); rig.add(vm.R, vm.L); vm.L.traverse(o => { if (o.isMesh && !o.material.transparent) o.renderOrder = -20; }); arms = { R: new Arm(1, rig), L: new Arm(-1, rig) }; body = new Body(); scene.add(body.group); body.load(null); arms.L.hold(.019); hands = new Hands(vm, arms, keyModel()); body.hang(BODY.h.vials.map(v => { const g = hands.props.vial.clone(); g.visible = true; g.traverse(o => { o.renderOrder = -15; }); return { g, p: v.p, r: [0, v.a, 0], w: v.w }; })); decals = new Decals(); chips = new Chips(); decals.fy = chips.fy = (x, z) => W?.fy ? W.fy(x, z) : 0; trail = new Trail(24); foeTrail = new Trail(22, 8); glints = new Glints(); waves = new Waves(); foeTrail.c.value.setRGB(.52, .25, .11); scene.add(decals.mesh, chips.group, trail.mesh, foeTrail.mesh, glints.group, waves.group); menu(); vis(true); const warm = new THREE.Group(); for (const [i, m] of MAKES.entries()) { warm.add(sword(`${m} ${SHAPES[i]}`)); const v = sword(`${m} ${SHAPES[i]}`, true); v.position.z = -1; warm.add(v); } warm.position.copy(cam.position); scene.add(warm); for (const k of 'RL') for (const n in arms[k].m) arms[k].m[n].visible = true; warm.add(arms.L.cutoff()); renderer.setRenderTarget(post.main); await renderer.compileAsync(scene, cam); renderer.setRenderTarget(null); scene.remove(warm); arms.R.show(); arms.L.show(); equip(); if (!qs.has('test')) requestAnimationFrame(frame); window.ready = true; preloadShots(); }
window.claude?.hot?.snapshot(() => ({ save }));
if (qs.has('test')) window.G = { travel, enter, warm, makeEnemy, los, collide, thump, get T() { return T; }, get arms() { return arms; }, get vm() { return vm; }, get gone() { return gone; }, set lash(v) { lash = v; }, equip, injure, loseHand, sword, keep, get decals() { return decals; }, get phys() { return phys; }, get tale() { return tale; }, snd, get anim_() { return anim(); }, set shake(v) { shake = v; }, play3, newRun, victory, beams, get bits() { return bits; }, batter, smash, get chips() { return chips; }, get waves() { return waves; }, get glints() { return glints; }, MOVES, shatter, debris, pose, react, sever, tumble, quality, retexture, wallT, wallShadows, get texSize() { return texSize; }, get W() { return W; }, get P() { return P; }, get foes() { return foes; }, get items() { return items; }, get chests() { return chests; }, get state() { return state; }, K, mouse: v => mouse = v, begin, sim, draw, view, cam, renderer, post, drop, damage, bolt, swing, strike, build, S, scene, torch, U, resize, anim, act, release, get hands() { return hands; }, get body() { return body; }, rig, mind, clip, CLIPS, menuCam, THREE, cull, hitPlayer, perk, setFree() { free = true; } };
let failed = false; const start = d => boot(d).catch(e => { failed = true; console.error(e); $('lt').textContent = e instanceof Event || /fetch|load/i.test(e?.message || '') ? 'Some game files did not download. Check your connection, then reload the page.' : 'The game could not start. It needs a browser with WebGL 2 and hardware acceleration turned on.'; });
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start();
