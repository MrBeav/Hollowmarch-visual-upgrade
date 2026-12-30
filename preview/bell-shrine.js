// The drowned bell. All surfaces join the existing chunk, shadow and light bake.
import * as T from 'three';

export function bellShrine({ add, at, bev, proto, light, pr, taper, random }, X, Z) {
  const pi = Math.PI, parts = [];
  const put = (m, g, ...pose) => parts.push({ m, g: at(g, ...pose), s: .48 });
  const ring = (m, r, tube, y) => put(m, new T.TorusGeometry(r, tube, 8, 72), 0, y, 0, pi / 2);
  const turn = (m, profile) => put(m, new T.LatheGeometry(profile.map(([x,y]) => new T.Vector2(x,y)), 80));

  // Hollow casting, rolled lip, sound bow, waist, shoulder and crown.
  turn('bronze', [[0,4.62],[.58,4.58],[.76,4.45],[.83,4.24],[.95,3.44],
    [1.1,3.04],[1.34,2.74],[1.49,2.66],[1.5,2.73],[1.46,2.8],[1.26,3.03],
    [1.09,3.43],[.99,4.13],[.96,4.5],[.88,4.68],[.68,4.79],[.28,4.85],[0,4.85]]);
  for (const [r,y,t] of [[1.48,2.76,.044],[1.27,3.03,.025],[1.22,3.13,.022],
    [1.02,4,.03],[.99,4.18,.023],[.963,4.49,.046],[.86,4.69,.035]]) ring('sigil',r,t,y);
  put('iron', new T.CylinderGeometry(.075,.1,2.17,16),0,3.46,0);
  put('bronze', new T.SphereGeometry(.24,24,16),0,2.42,0);
  for (let i=0;i<20;i++) {
    const a = i*pi/10;
    const g = new T.OctahedronGeometry(1).scale(.115,.29,.045)
      .rotateX(-.175).translate(0,3.63,1.065).rotateY(a);
    put(i%2 ? 'seal' : 'sigil',g);
    put('gold',new T.SphereGeometry(.042,8,6),Math.sin(a)*1.01,4.09,Math.cos(a)*1.01);
  }
  put('wood',bev(3.65,.44,.47,.055),0,5.08,0);
  for(const s of [-1,1]) {
    for(const d of [.45,1.51]) put('iron',bev(.18,.51,.54),s*d,5.08,0);
    for(const z of [-1,1]) {
      // Each support runs out to solid masonry beyond the central skylight.
      const from = new T.Vector3(s*1.51,5.24,0), to = new T.Vector3(s*3.6,10.94,z*2.75);
      const axis = to.clone().sub(from).normalize();
      const rot = new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis);
      for(let i=0;i<28;i++) {
        const p=from.clone().lerp(to,i/27);
        put('iron',new T.TorusGeometry(.11,.031,6,12).scale(.88,1.58,1)
          .rotateY(i%2*pi/2).applyQuaternion(rot),p.x,p.y,p.z);
      }
    }
  }

  // Flush brass compass set into the island. Keep all paths and stairs clear.
  for(const r of [1.19,1.36,1.41]) ring('seal',r,.018,.008);
  for(let j=0;j<32;j++) put('sigil',bev(.043,.018,j%4?.09:.27,.005)
    .translate(0,.011,1.27).rotateY(j*pi/16));
  add(proto(parts),X,0,Z);
  light(X,1.65,Z,1.65,[1,.47,.14],7);
  light(X,5.9,Z,1.45,[.25,.66,1],10);

  // Four pointed arcades between the existing flooded piers.
  parts.length=0;
  for(const side of [-1,1]) {
    const curve = new T.QuadraticBezierCurve3(new T.Vector3(side*6,2.45,0),
      new T.Vector3(side*5.9,5.46,0),new T.Vector3(0,7.6,0));
    put('stone',new T.TubeGeometry(curve,36,.29,10,false));
    for(const offset of [-.22,.22]) put('bronze',new T.TubeGeometry(curve,36,.062,8,false),0,-.2,offset);
    for(let i=1;i<15;i++){
      const p=curve.getPointAt(i/15), v=curve.getTangentAt(i/15);
      put('trim',bev(.69,.11,.69).rotateZ(Math.atan2(-v.x,v.y)),p.x,p.y,0);
    }
  }
  put('trim',bev(.67,.94,.79,.08),0,7.52,0);
  for(const z of [-.41,.41]) put('seal',new T.OctahedronGeometry(1).scale(.26,.42,.1),0,7.5,z);
  const arch=proto(parts);
  for(const s of [-1,1]) {
    add(arch,X,0,Z+s*6);
    add(arch,X+s*6,0,Z,pi/2);
    for(const d of [-1,1]) {
      const x=X+s*6,z=Z+d*6;
      add(pr('candles'),X+s*1.09,0,Z+d*1.09,pi*d/3,.72);
      light(x-s*.62,.35,z-d*.62,1.05,[.11,.77,.72],6);
    }
  }

  // Bands of quarried stone around the existing piers, with bronze tie rods.
  // Use a private random stream to leave enemy placements and loot unchanged.
  for(const sx of [-1,1]) for(const sz of [-1,1]) {
    const x=X+6*sx, z=Z+6*sz, yaw=Math.atan2(-sx,-sz);
    parts.length=0;
    for(let row=0;row<3;row++) {
      const r=.69-row*.068;
      for(let i=0;i<10;i++) {
        const a=(i+row*.5)*pi/5;
        put(random()<.3?'trim':'wall',bev(.63*r,.305,.23,.019)
          .translate(0,row*.32-.21+random()*.012,r).rotateY(a));
      }
    }
    ring('bronze',.65,.034,.58);
    ring('bronze',.57,.048,3.92);
    ring('trim',.57,.11,4.12);
    put('iron',bev(1.65,.09,.1),0,4.04,.6);
    for (const s of [-1,1]) put('iron',bev(.085,.09,.76),s*.36,4.04,.3);
    // Roots descend from the arch spring and divide into fine hanging fibres.
    for(let i=0;i<6;i++) {
      const a=i*pi/3+random()*.32, length=1.8+random()*3.5;
      const point=t=>{
        const r=.51+.05*Math.sin(t*8+i)+.19*t;
        return [r*Math.sin(a+.34*t),4.13-length*t,r*Math.cos(a+.34*t)];
      };
      put('root',taper([0,.22,.47,.65,.81,1].map(point),.04+random()*.042,.05,22,7));
      for(const t of [.35,.68]) {
        const [u,y,v]=point(t);
        put('root',taper([[u,y,v],[u+.16,y-.18,v+.04],[u+.13,y-.46,v+.07],
          [u+.24,y-.78-random()*.45,v+.1]],.023,.05,12,5));
      }
    }
    // Loose chips gathering at the base, below ankle height.
    for(let i=0;i<16;i++){
      const a=random()*pi*2, r=.73+random()*.29;
      put('cobble',new T.DodecahedronGeometry(.055+random()*.14)
        .scale(1,.76,.91),r*Math.sin(a),-.26-random()*.08,r*Math.cos(a),random(),a,random());
    }
    add(proto(parts),x,0,z,yaw);
    add(pr('banner',2.85),x-sx*.45,4.04,z-sz*.45,yaw);
  }
}
