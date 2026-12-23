// Phase 12: deterministic atmosphere field in world space, separate from gameplay generation.
// RGBA encodes mist strength (0..2), ground height (-10..4 m), brazier smoke, open space.
// The field samples the real stair/bridge/water surface, not the room's nominal floor.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const roomMist = { start: .58, exit: .83, shrine: 1.35, crypt: 1.62, library: .73, treasure: .82, store: .68, hall: 1.03, boss: 1.12, set: 1.15 };
export function atmosphereField(W, N, C, samples=4) {
  const size=N*samples, data=new Uint8Array(size*size*4);
  const wet=W.th?.look===1, ash=W.th?.look===3, fires=(W.flames||[]).filter(f=>f[3]>=1.35);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const X=(x+.5)*C/samples,Z=(z+.5)*C/samples,cx=x/samples|0,cz=z/samples|0;
    const i=(z*size+x)*4, id=cz*N+cx;
    if(!W.isOpen(cx,cz)){data[i+1]=Math.round(10/14*255);continue;}
    const o=W.rooms[W.room[id]], tile=W.F.k[id];
    // Mist collects over liquid and sinks in pits; drier storage is deliberately clearer.
    let density=(roomMist[o?.type]??.92)*(wet ? 1.16 : ash ? .76 : .94);
    let ground=W.fy(X,Z);
    if(tile==='~'||W.F.wet?.(X,Z)){ground=-.26; density=Math.max(density,1.78);}
    if(ground<-1.5)density*=.7;
    let smoke=0;
    for(const f of fires){const d=Math.hypot(X-f[0],Z-f[2]); if(d<3.4)smoke=Math.max(smoke,(1-d/3.4)**2*clamp(f[3]/2,0,1));}
    data[i]=Math.round(clamp(density/2,0,1)*255);
    data[i+1]=Math.round(clamp((ground+10)/14,0,1)*255);
    data[i+2]=Math.round(smoke*255);
    data[i+3]=255;
  }
  return {size,data};
}
