// Target references stay outside the serialised player and expire in simulation time.
const counters=new WeakMap();
export const aimedAt=(a,e)=>!a.thrust||counters.get(a)===e;
const openings=new WeakMap();
export function parry(a,target,broken=false){
  if(target?.alive) openings.set(a,{target,time:.95,broken});
  a.clash=.32;
}
export function tickDuel(a,dt){
  const o=openings.get(a);
  if(o&&((o.time-=dt)<=0||!o.target.alive)) openings.delete(a);
  a.clash=Math.max(0,(a.clash||0)-dt);
  a.rimHint=Math.max(0,(a.rimHint||0)-dt);
  a.markTime=Math.max(0,(a.markTime||0)-dt);
}
export function commitAttack(a,heavy){
  const o=openings.get(a);
  a.thrust=!!(!heavy&&o?.target.alive);
  if(a.thrust)counters.set(a,o.target);else counters.delete(a);
  openings.delete(a);
}
export function feedback(a,kind){
  a.markTime=.26;
  a.mark=kind;
}
export function swordMotion(a,p,r,ez,m){
  if(a.st==='swing'){
    const t=a.t/(a.heavy?.62:.43);
    if(a.thrust){
      const pull=ez(0,.16,t), stab=ez(.13,.34,t), recover=ez(.51,1,t);
      const q=[.13+.105*pull-.18*stab,-.23+.04*pull+.073*stab,-.47+.1*pull-.43*stab];
      const u=[-.12-1.13*pull-.19*stab,.15-.2*pull,1.02-.62*pull-.39*stab];
      for(let i=0;i<3;i++){
        p[i]=q[i]+([.33,-.33,-.60][i]-q[i])*recover;
        r[i]=u[i]+([-.62,.30,.26][i]-u[i])*recover;
      }
    }else{
      const arc=Math.sin(Math.PI*ez(.16,.56,t)), turn=[1,-1,0,0][a.combo];
      p[2]-=arc*(a.heavy?.094:.066);
      p[1]+=arc*.05*turn;
      r[2]+=turn*(arc*.22-.14*Math.sin(Math.PI*ez(.48,.94,t)));
      r[0]-=.18*arc;
    }
  }
  const rebound=Math.max(0,(a.markTime||0)/.26);
  if(a.mark==='guard'){
    p[2]+=.092*rebound;
    r[0]-=.32*rebound;
    r[2]+=(a.combo===1?-1:1)*.14*rebound;
  }
  const recoil=(a.clash||0)/.32*m;
  r[2]+=recoil*.17; p[2]+=recoil*.04;
}
const hud=document.getElementById('hud');
hud.insertAdjacentHTML('beforeend',`<div id="duel" aria-hidden="true">
<svg viewBox="-32 -32 64 64" fill="none" stroke="currentColor">
<circle id="timing" r="19" pathLength="100" stroke-width="2" transform="rotate(-90)"/>
<path id="confirm" d="M-17-17l9 9M17-17l-9 9M-17 17l9-9M17 17l-9-9" stroke-width="2.3"/>
</svg><strong></strong></div>`);
const style=document.createElement('style');
style.textContent=`
#hud{--hud-panel:linear-gradient(135deg,#222324eb,#101517ed 63%,#18130de8)}
#hud:not([hidden])~#tale{left:calc(var(--hud-gap) + min(310px,38vw) + 10px);right:calc(var(--hud-gap) + 185px);bottom:6vh;padding:8px 12px;font:600 clamp(16px,1.55vw,23px)/1.25 Georgia,serif;background:linear-gradient(90deg,transparent,#090909cf 12% 88%,transparent);text-wrap:balance}
@media(max-width:820px){#hud:not([hidden])~#tale{left:10%;right:10%;bottom:auto;top:30%;font-size:15px}}
#hud #goal{border:0;padding-left:19px;background:linear-gradient(90deg,#080d10ec,transparent)}
#goal:before{content:'';position:absolute;left:2px;top:15px;width:8px;height:8px;background:#7ad9cc;transform:rotate(45deg);box-shadow:0 0 0 2px #161a1b,0 0 0 3px #dbb578,0 0 15px #2ac7af}
#hud #goal strong{color:#ffe3ab;letter-spacing:.03em}
#hud #bars,#hud #belt>div{border:1px solid #ab8757;box-shadow:0 5px 16px #000b,inset 0 0 0 2px #090b0d,inset 0 0 0 3px #b6976040}
#hud #bars:before,#hud #belt>div:before{content:'';position:absolute;inset:-1px 12% auto;height:2px;background:linear-gradient(90deg,transparent,#ffdf9b,transparent)}
#hud .resource-row .bar,#hud #foe .bar{border:1px solid #947952;box-shadow:0 1px 2px black;background:#100f0e}
#hud .bar b{background:repeating-linear-gradient(90deg,transparent 0 23px,#0002 23px 24px),linear-gradient(#fff5,#fff1 24%,transparent 46%,#0005),var(--c)}
#hud .resource-row:nth-child(2) .bar{--c:#ae3029!important}
#hud .resource-row:nth-child(3) .bar{--c:#398e72!important}
#hud .resource-row:nth-child(4) .bar{--c:#386faa!important}
#hud #weaponText{color:#f5d79f}
#hud #goldText{color:#f6be63}
#hud #belt kbd{border-color:#d2ad74;color:#ffdf9d;background:#151517}
#hud #belt svg{filter:drop-shadow(0 2px 3px black) drop-shadow(0 0 7px #ffb74544)}
#hud #map{border-color:#dbb87c;outline-color:#b1925d}
#hud #duel{position:absolute;left:50%;top:50%;width:64px;height:64px;transform:translate(-50%,-50%);text-align:center;filter:drop-shadow(0 1px 2px black);pointer-events:none}
#duel strong{position:absolute;top:58px;left:50%;transform:translateX(-50%);white-space:nowrap;font:bold 12px Georgia,serif;letter-spacing:.13em;text-shadow:0 1px 4px black}
#duel svg{width:100%;height:100%}`;
document.head.append(style);
const ring=hud.querySelector('#timing'), hit=hud.querySelector('#confirm'), label=hud.querySelector('#duel strong');
export function duelHUD(a){
  const o=openings.get(a),charge=a.st==='idle'&&a.hv>.16;
  const amount=o?o.time/.95:charge?Math.min(1,a.hv/.38):0;
  ring.style.strokeDasharray=amount*100+' 101';
  ring.style.color=label.style.color=o?'#91fff1':'#ffdc94';
  const text=o?(o.broken?'GUARD BROKEN · LIGHT ATTACK':'RIPOSTE · LIGHT ATTACK'):
    amount===1?'HEAVY READY':a.mark==='guard'&&a.rimHint>0?'STRIKE AGAIN TO BREAK':'';
  if(label.textContent!==text) label.textContent=text;
  hit.style.opacity=Math.min(1,(a.markTime||0)*7);
  hit.style.color=({guard:'#acbed6',critical:'#ffb64c',riposte:'#76ffee'})[a.mark]||'#fff3dc';
}
