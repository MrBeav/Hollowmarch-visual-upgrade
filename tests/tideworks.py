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
      step(105);
      const r=w.rack;
      Object.assign(p,{x:r.x+1.38,z:r.z+.65,yaw:1.12,pitch:-.31});
      step(12);
      G.act('KeyE');
      step(105);
      const flows=[];
      for(const v of w.valves){
        Object.assign(p,{x:v.x,z:v.z+1.4,yaw:0,pitch:0,gy:0,vx:0,vz:0});
        step(6);
        prompts.push(document.getElementById('ask').textContent);
        G.act('KeyE');
        step(110);
        flows.push(G.U.uMill.value.toArray().slice(2));
      }
      Object.assign(p,{x:w.x,z:w.z+5.6,yaw:0,pitch:.08,gy:0,vx:0,vz:0});
      step(85);
      const e=w.guardian;
      if(!e)return [false,prompts,flows,r.read];
      e.pulse=.01;
      step(1);
      const fired=G.waves.l.some(o=>o.on);
      e.hp=75;
      step(1);
      e.pulse=1.64;
      step(1);
      const vent=w.pressure,q=vent.root.position;
      const primed=document.getElementById("foe").textContent.includes("Dash out")&&vent.active&&e.breach&&e.nextFire;
      Object.assign(p,{z:q.z+3});
      Object.assign(e,{x:q.x,z:q.z});
      vent.time=.01;
      const hp=p.hp;
      step(1);
      const stagger=e.hp===51&&e.st==='stagger'&&vent.jet.visible&&p.hp===hp;
      step(4);
      const single=e.hp===51;
      vent.prime(p.x,p.gy,p.z);
      vent.time=.001;
      G.anim().inv=0;
      step(1);
      const hurt=p.hp<hp;
      const [west,east]=w.urns;
      Object.assign(p,{x:west.x+1.5,z:west.z,yaw:Math.PI/2,pitch:-.5,gy:0});
      Object.assign(e,{x:west.x+3,z:west.z,y:0,slow:0});
      G.strike();
      const frost=!west.alive&&east.alive&&e.slow===5;
      G.damage(e,999,{x:1,z:0},false);
      G.act('KeyR');
      step(1);
      Object.assign(p,{x:east.x-2.8,z:east.z+.28,yaw:-Math.PI/2,pitch:-.38,gy:0,vx:0,vz:0});
      step(5);
      G.bolt();
      step(34);
      const lighting=flows[0][0]<1&&flows[0][1]===1&&flows[1][1]<1&&G.U.uMill.value.w===0;
      return [frost,!east.alive,r.read,lighting,Number.isFinite(e.bank),prompts.every(t=>t.includes('sluice')),
        w.valves.every(v=>v.closed && v.progress===1 && !v.fall.visible),
        fired,primed,stagger,single,hurt,!vent.active,w.cleared,p.undertow,p.tideCd>13,p.gold>=35];
    }""")
    assert all(result), result
    print("Frost urn blade and firebolt, sluices, guardian attacks and eruption stagger, reward and cooldown passed")

run(verify, 480, 270, 0, 256)
