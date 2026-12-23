// Visual-only inertia. No camera angles, hitboxes, stamina, attack timing or movement are modified.
const lim=(v,a,b)=>Math.max(a,Math.min(b,v));
const WEIGHT=[1.0,1.10,1.38,.82,1.27]; // Longsword, Falchion, War Blade, Estoc, Bastard Sword
export function weaponWeight(info){return WEIGHT[info?.shape]||1;}
function spring(o,key,target,dt,w){
  const sk=key+'V';let x=o[key]||0,v=o[sk]||0,remain=lim(dt,0,.05);
  // Small substeps keep the spring bounded at variable refresh rates.
  while(remain>1e-6){const h=Math.min(1/120,remain);v+=(target-x)*w*w*h;v*=Math.exp(-w*1.78*h);x+=v*h;remain-=h;}
  o[sk]=v;return o[key]=x;
}
export function stepViewFeel(a,P,dt,info,enabled){
  const weight=weaponWeight(info),d=lim(dt,0,.05),c=Math.cos(P.yaw||0),s=Math.sin(P.yaw||0);
  if(!enabled){a.viewFeel=null;return {x:0,y:0,z:0,pitch:0,roll:0,land:0,weight};}
  const vx=(P.vx||0)*c-(P.vz||0)*s,vz=-(P.vx||0)*s-(P.vz||0)*c;
  const o=a.viewFeel||=( {vx,vz,x:0,y:0,z:0,pitch:0,roll:0,land:0} );
  const inertia=1-Math.exp(-d*9/weight);
  o.vx+=(vx-o.vx)*inertia;o.vz+=(vz-o.vz)*inertia;
  const dx=vx-o.vx,dz=vz-o.vz; const wet=a.wet?1.18:1;
  o.land=Math.max(0,o.land*Math.exp(-d*8),lim(a.land||0,0,1));
  const w=15/Math.sqrt(weight);
  spring(o,'x',lim((-vx*.004-dx*.008)*weight*wet,-.042,.042),d,w);
  spring(o,'z',lim((vz*.005+dz*.008)*weight*wet,-.045,.045),d,w);
  spring(o,'y',lim(-(P.vy||0)*.0035,-.027,.027)-o.land*.033,d,w*1.15);
  spring(o,'pitch',lim(dz*.012*weight,-.065,.065)+o.land*.085,d,w);
  spring(o,'roll',lim((-vx*.008-dx*.009)*weight,-.055,.055),d,w);
  return {...o,weight};
}
