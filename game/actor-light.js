// Phase 14: gather world-space foot contacts from the animated skeleton.
// Rendering metadata only: no hitboxes, collision, AI or movement changes.
export const CONTACT_LIMIT=24;
export function actorContacts(foes,W,eye,out,enabled=true){
  if(!enabled||!W?.F||!W.open||!W.fy)return 0;
  const near=foes.filter(e=>e.alive&&e.mesh.visible&&Number.isFinite(e.x)&&Number.isFinite(e.z))
    .map(e=>({e,d:(e.x-eye.x)**2+(e.z-eye.z)**2})).filter(v=>v.d<18**2).sort((a,b)=>a.d-b.d);
  let n=0;
  for(const {e} of near){
    if(n>=out.length)break;
    const tips=e.mesh.userData.contactTips;
    if(!tips?.length)continue;
    e.mesh.updateMatrixWorld(true);
    for(const t of tips){
      if(n>=out.length)break;
      if(e.lost?.has(t.name))continue;
      const m=e.bones[t.name]?.matrixWorld?.elements;if(!m)continue;
      const [a,b,c]=t.tip,x=m[0]*a+m[4]*b+m[8]*c+m[12],y=m[1]*a+m[5]*b+m[9]*c+m[13],z=m[2]*a+m[6]*b+m[10]*c+m[14];
      if(!Number.isFinite(x+y+z)||!W.open(Math.floor(x/3),Math.floor(z/3))||W.F.wet?.(x,z))continue;
      const floor=W.fy(x,z);if(!Number.isFinite(floor)||floor<-1.5||y-floor>.55)continue;
      const radius=t.radius*e.K.scale;
      out[n++].set(x,Math.max(floor,y),z,radius);
    }
  }
  return n;
}
