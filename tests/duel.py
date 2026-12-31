"""Exercise the riposte window and the melee visibility check in a running game."""
from browser import run

def verify(pg):
    result = pg.evaluate("""()=>{
      G.setFree();
      G.begin(true);
      G.S.auto=false;
      const step=n=>{for(let i=0;i<n;i++)G.sim(.016)};
      step(65);
      const p=G.P,a=G.anim(),e=G.foes.find(f=>f.alive&&f.K.human&&f.kind!=='boss');
      p.crit=0;
      e.hp=500;
      function guard(){
        Object.assign(e,{x:p.x-1.65*Math.sin(p.yaw),z:p.z-1.65*Math.cos(p.yaw),y:p.gy});
        Object.assign(a,{block:1,bt:.1,inv:0});
        G.hitPlayer(10,e.x,e.z,e);
      }
      const hp=p.hp;
      guard();
      step(1);
      const offered=document.querySelector('#duel strong').textContent.includes('RIPOSTE')&&p.hp===hp;
      G.swing(false);
      step(15);
      const hit=a.thrust&&a.mark==='riposte'&&e.hp<470;
      step(40);
      guard();
      step(70);
      G.swing(false);
      const expired=!a.thrust;
      guard();
      G.swing(false);
      const before=e.hp,saved=G.W.occ.slice();
      G.W.occ.fill(1);
      try{G.strike()}finally{G.W.occ.set(saved)}
      return {offered,hit,expired,obstructed:e.hp===before,cuff:G.arms.R.cuff.visible};
    }""")
    assert all(result.values()),result
    print(result)

run(verify,480,270,0,256)
