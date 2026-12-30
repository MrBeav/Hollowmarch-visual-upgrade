"""Exercise the reliquary through the real interaction and hand animation."""
from browser import run

def verify(pg):
    result = pg.evaluate("""() => {
      G.setFree();
      G.begin(true);
      const c = G.chests.find(c => c.bell);
      const e = G.foes.find(e => e.kind === 'spider');
      if (!e) throw new Error('No Cistern guard');
      Object.assign(e, {x:c.x+3, z:c.z, alive:true});
      G.P.hp = G.P.max = 10000;
      function step(n) {
        for(let i=0;i<n;i++) {
          Object.assign(G.P,{x:c.x,z:c.z+1.15,yaw:0,gy:0,vx:0,vz:0});
          G.sim(.016);
        }
      }
      step(65);
      const prompt=document.getElementById('ask').textContent;
      G.act('KeyE');
      step(55);
      return [prompt, !!c.open, !!G.W.tolled, e.slow>0, G.U.uToll.value.z>0];
    }""")
    print(result)
    assert 'reliquary' in result[0] and all(result[1:])

run(verify, 480, 270, 0, 256)
