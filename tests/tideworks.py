"""Exercise both sluices, the Lockkeeper's attack and the Undertow reward."""
from browser import run

def verify(pg):
    result = pg.evaluate("""() => {
      G.setFree();
      G.begin(true);
      G.P.hp=G.P.max=10000;
      const w=G.W.works, p=G.P;
      const step=n=>{ for(let i=0;i<n;i++)G.sim(.016); };
      const prompts=[];
      step(65);
      for(const v of w.valves){
        Object.assign(p,{x:v.x,z:v.z+1.4,yaw:0,pitch:0,gy:0,vx:0,vz:0});
        step(6);
        prompts.push(document.getElementById('ask').textContent);
        G.act('KeyE');
        step(78);
      }
      Object.assign(p,{x:w.x,z:w.z+5.6,yaw:0,pitch:.08,gy:0,vx:0,vz:0});
      step(85);
      const e=w.guardian;
      e.pulse=.01;
      step(1);
      const fired=G.waves.l.some(o=>o.on);
      G.damage(e,999,{x:1,z:0},false);
      G.act('KeyR');
      step(1);
      return [prompts.every(t=>t.includes('sluice')),
        w.valves.every(v=>v.closed && v.progress===1 && !v.fall.visible),
        fired,w.cleared,p.undertow,p.tideCd>13,p.gold>=35];
    }""")
    assert all(result), result
    print("Sluices, guardian attack, reward and cooldown passed")

run(verify, 480, 270, 0, 256)
