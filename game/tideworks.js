import * as T from 'three';
import { U, glow } from './materials.js';

// Four basins have their own stairs. The dry rim and cross are always navigable.
export const WORKS = {
  name: 'The Tideworks', h: 13,
  m: ['.........','.~^~.~^~.','.~~~.~~~.','.~~~.~~~.','.........',
      '.~~~.~~~.','.~~~.~~~.','.~v~.~v~.','.........'],
  o: ['T       T',...Array(7).fill('         '),'T       T']
};

function cascade() {
  return new T.ShaderMaterial({
    uniforms:{ time:U.uTime, flow:{value:1} },
    transparent:true, side:T.DoubleSide, depthWrite:false, forceSinglePass:true,
    vertexShader:`varying vec2 v; uniform float time;
      void main(){
        v=uv;
        vec3 p=position;
        p.z+=.09*sin(15.*v.x+time*2.+v.y*6.)+.035*sin(v.x*49.-time*4.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec2 v; uniform float time,flow;
      float hash(vec2 p){return fract(sin(dot(p,vec2(71.51,91.31)))*4375.9);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float u=v.x+.013*sin(time*2.+6.*v.y);
        float t=sqrt(max(.0,1.01-v.y))-time*.57;
        float stream=noise(vec2(u*24.,t*11.))*.65+noise(vec2(u*98.,t*29.))*.35;
        float edge=1.-smoothstep(.27,.5,abs(u-.5)+.1*stream);
        float foam=1.-smoothstep(.01,.16,v.y+stream*.06);
        float drop=1.-smoothstep(flow,flow+.04,v.y);
        vec3 c=mix(vec3(.018,.115,.15),vec3(.5,.93,1.),smoothstep(.25,.93,stream));
        gl_FragColor=vec4(c+foam*.34,edge*drop*(.25+stream*.66)*smoothstep(.0,.07,flow));
      }`
  });
}

export function tideworks({add,at,bev,proto,pr,solid,mats,group,light,flames},x,z) {
  const pi=Math.PI, valves=[], parts=[];
  const put=(m,g,...pose)=>parts.push({m,g:at(g,...pose),s:.6});
  const beam=(m,w,h,d,...pose)=>put(m,bev(w,h,d,Math.min(.035,w/5,h/5,d/5)),...pose);
  const ring=(m,r,t,d)=>put(m,new T.TorusGeometry(r,t,8,80),0,0,d);
  const drum=(m,r,h,d)=>put(m,new T.CylinderGeometry(r,r,h,48),0,0,d,pi/2);
  const pack=()=>proto(parts.splice(0));
  const moving=(kit,X,Y,Z)=>{
    const obj=new T.Group();
    for(const {m,g} of kit){
      const mesh=new T.Mesh(g,mats[m]);
      mesh.castShadow=mesh.receiveShadow=true;
      obj.add(mesh);
    }
    obj.position.set(X,Y,Z);group.add(obj);return obj;
  };
  mats.amber=glow(2.6,.62,.08);
  mats.jade=glow(.08,1.25,.95);
  // Mortised oak paddles, paired rims, iron straps and a bronze axle boss.
  for(const d of [-.58,.58]){
    ring('wood',3.91,.18,d);
    ring('bronze',3.89,.058,d*1.29);
    ring('iron',3.38,.083,d);
    ring('iron',1.24,.135,d);
    for(let i=0;i<12;i++){
      const a=i*pi/6;
      put('wood',bev(.26,3.66,.23).translate(0,2.02,d).rotateZ(a));
      for(const r of [1.22,3.39,3.86]){
        put('iron',bev(.37,.23,.285).translate(0,r,d).rotateZ(a));
        put('sigil',new T.SphereGeometry(.072,8,6).translate(0,r,d*1.25).rotateZ(a));
      }
    }
  }
  for(let i=0;i<36;i++){
    const a=i*pi/18;
    put('wood',bev(.14,.83,1.52).rotateZ(.22).translate(0,3.97,0).rotateZ(a));
    put('iron',bev(.16,.105,1.58).translate(-.075,4.34,0).rotateZ(a));
  }
  drum('iron',.78,2.0,0);drum('bronze',.61,.25,1.05);
  ring('sigil',.46,.042,1.19);drum('amber',.22,.09,1.2);
  const rotor=pack();
  ring('bronze',.56,.067,0);ring('amber',.48,.017,0);
  drum('iron',.15,.2,0);
  for(let i=0;i<8;i++){
    const a=i*pi/4;
    put('iron',bev(.055,.57,.06,.01).translate(0,.34,0).rotateZ(a));
    put('sigil',new T.SphereGeometry(.054,10,6).translate(0,.57,.025).rotateZ(a));
  }
  drum('wood',.046,.23,.15);
  const crank=pack();
  for(const s of [-1,1]){
    const X=x+s*6,Z=z-6;
    const wheel=moving(rotor,X,6.75,Z);
    // Rear bearing and stone tower, leaving the middle aisle open.
    for(let i=0;i<12;i++)beam(i%3?'wall':'trim',i%3?1.85:2.15,.64,1.65,0,i*.66-.52,-1.95);
    drum('iron',.43,2,- .68);
    for(const d of [-1,1]){
      beam('wood',.28,5.4,.32,d*1.34,4.93,-1.68,0,0,-d*.54);
      beam('trim',.42,1.34,.57,d*.64,8.22,-1.95);
    }
    for(let i=0;i<6;i++)beam('wood',.15,.22,1.68,0,9.2+i*.46,-1.99);
    // Flume from the back wall discharges over the outer paddles.
    const edge=s*3.48;
    beam('wood',2.35,.28,8.8,edge,10.42,-3.18);
    for(const d of [-1,1])beam('wood',.2,.64,8.8,edge+d*1.13,10.78,-3.18);
    for(let i=0;i<5;i++)beam('iron',2.6,.26,.32,edge,10.25,1-i*1.8);
    add(pack(),X,0,Z);
    for(const d of [-.64,.64])for(const b of [-.48,.48])solid(X+d,Z-1.95+b,.52,1);
    const water=mats['fall'+s]=cascade();
    const fall=new T.Mesh(new T.PlaneGeometry(2.85,10.9,42,14),water);
    fall.position.set(X+edge,5.16,Z+1.25);
    const spray=plume(720);
    spray.position.set(X+edge,-.21,Z+1.25);
    group.add(fall,spray);
    light(X+edge,.8,Z+1.8,1.75,[.09,.59,1],9);
    light(X+edge,8.8,Z+2,2.6,[.16,.54,.93],10);
    light(X,6.5,Z+2.6,3.3,[1,.39,.105],10);
    // Handwheels sit just off the centreline of the dry crossing.
    const vz=z-.7;
    beam('trim',1.26,.24,1.03,0,.12,0);
    beam('stone',.78,1.16,.66,0,.79,0);
    beam('bronze',1.05,.13,.82,0,1.39,0);
    beam('iron',.3,.3,.64,0,1.14,.36);
    add(pack(),X,0,vz); solid(X,vz,.54);
    const handle=moving(crank,X,1.14,vz+.66);
    const lamp=handle.children.find(m=>m.material===mats.amber);
    light(X,1.72,vz+1.16,.9,[1,.46,.12],5);
    valves.push({x:X,z:vz+.45,s,wheel,handle,lamp,fall,spray,closed:false,progress:0});
    for(const d of [-1,1]){
      const bx=x+1.98*s,bz=z+6*d;
      add(pr('brazier'),bx,-.62,bz);
      solid(bx,bz,.43);
      flames.push([bx,.8,bz,1.8]);light(bx,1.16,bz, .68);
    }
  }
  // Buttressed discharge arches with a keystone and an iron outlet grille.
  for(const side of [-1,1]){
    const dx=side*6.55;
    for(let i=0;i<17;i++){
      const a=(i-8)*pi/17;
      put(i===8?'bronze':'trim',bev(.80,i===8?1.17:.76,.85,.045)
        .translate(0,4.55,0).rotateZ(a).translate(dx,6.55,-8.95));
    }
    for(const d of [-1,1]){
      for(let i=0;i<9;i++)beam(i%3?'wall':'trim',.86,.76,1.1,dx+d*4.55,.38+i*.77,-8.95);
      solid(x+dx+d*4.55,z-8.95,.55);
    }
    for(let i=-5;i<=5;i++){
      const h=3.55+Math.sqrt(19-i*i*.65);
      beam('iron',.078,h,.11,dx+i*.8,3+h/2,-9.03);
    }
    for(const h of [3,5.9])beam('bronze',9.1,.16,.14,dx,h,-8.94);
  }
  // Ribbed pressure mains run along both sides. Keep door openings free.
  for(const side of [-1,1]){
    for(const h of [4.55,5.38]){
      const r=h>5?.27:.42;
      put('bronze',new T.CylinderGeometry(r,r,26.9,32),side*12.88,h,0,pi/2);
      for(let i=-4;i<=4;i++){
        put('iron',new T.CylinderGeometry(r+.08,r+.08,.19,24),side*12.88,h,i*3,pi/2);
        put('sigil',new T.TorusGeometry(r+.08,.021,6,32),side*12.88,h,i*3);
      }
    }
    for(const dz of [-9,-3,3,9]){
      beam('iron',1.28,.26,.32,side*12.86,3.94,dz);
      beam('wood',.24,1.54,.29,side*12.76,3.47,dz,0,0,side*.75);
      add(pr('banner',2.9),x+side*12.41,3.84,z+dz,-side*pi/2);
    }
    // A trussed frame bears each axle. Its base sits in the water.
    for(const sign of [-1,1]){
      const px=side*6+sign*1.95;
      beam('wood',.39,8.1,.47,px,3.13,-7.05,0,0,sign*.42);
      beam('iron',.45,8.14,.1,px,3.13,-6.8,0,0,sign*.42);
      beam('trim',1.23,1.24,1.58,side*6+sign*3.42,-.22,-7.05);
      solid(x+side*6+sign*3.42,z-7.05,.7);
    }
    // Riveted edging along each side of the stone causeway.
    for(const end of [-1,1]){
      beam('iron',.19,.095,9,side*1.39,.012,end*6);
      for(let i=0;i<18;i++)put('bronze',new T.SphereGeometry(.044,8,6),side*1.39,.064,end*(1.72+.5*i));
    }
  }
  add(pack(),x,0,z);
  // A ribbed brass dial marks where the Lockkeeper rises.
  for(const r of [1.86,2.04,2.11])put('seal',new T.TorusGeometry(r,.022,6,72),0,.005,0,pi/2);
  for(let i=0;i<24;i++)put('sigil',bev(.055,.02,i%3?.1:.42,.006).translate(0,.01,1.94).rotateY(i*pi/12));
  add(pack(),x,0,z);
  // A pointed arch carries the old hoist over the north crossing.
  for(const s of [-1,1]){
    const px=2.49*s;
    for(let i=0;i<10;i++){
      beam(i%3?'wall':'trim',.65,.58,.78,px,i*.6-.56,-3.86);
    }
    for(const h of [.13,.38,4.73,5.02])beam('trim',.96,.21,1.09,px,h,-3.86);
    for(const dx of [-.22,0,.22]){
      put('drum',new T.CylinderGeometry(.115,.132,4.18,14),px+dx,2.58,-3.45);
      for(const h of [.57,4.54])put('bronze',new T.CylinderGeometry(.147,.147,.12,16),px+dx,h,-3.45);
    }
    solid(x+px,z-3.86,.55,1);
    // Two circular arcs meet at the apex. Each block follows the local tangent.
    for(let i=0;i<13;i++){
      const a=(i+.5)*Math.PI/39;
      const ax=s*(4.98*Math.cos(a)-2.49),ay=5.09+4.98*Math.sin(a);
      beam(i%4?'wall':'trim',.71,.393,.88,ax,ay,-3.86,0,0,s*a);
      for(const edge of [-.31,.31])
        beam('trim',.12,.39+edge*.08,.16,ax+edge*s*Math.cos(a),ay+edge*Math.sin(a),-3.39,0,0,s*a);
    }
    beam('wood',2.72,.24,.26,s*1.18,6.49,-3.14);
    beam('wood',.21,2.03,.22,s*1.87,5.92,-3.14,0,0,s*.7);
    for(const h of [5.44,6.48])put('sigil',new T.SphereGeometry(.081,12,8),s*(h<6?2.42:1.42),h,-3);
  }
  beam('trim',.68,1.22,1.14,0,9.43,-3.86);
  for(let i=0;i<13;i++)put('iron',new T.TorusGeometry(.063,.016,7,18).scale(1,1.58,1),0,6.36-i*.145,-3.14,0,i%2?pi/2:0);
  for(const h of [3.83,4.51]){
    put('bronze',new T.CylinderGeometry(.32,.32,.085,12),0,h,-3.14);
    put('sigil',new T.TorusGeometry(.312,.024,6,32),0,h,-3.14,pi/2);
  }
  put('iron',new T.ConeGeometry(.42,.32,12),0,4.71,-3.14);
  for(let i=0;i<8;i++){
    const a=i*pi/4;
    beam('iron',.028,.67,.028,.266*Math.sin(a),4.17,-3.14+.266*Math.cos(a));
  }
  add(pack(),x,0,z);
  flames.push([x,3.91,z-3.14,1.08]);
  light(x,4.16,z-3.14,1.42,[1,.43,.12],8);
  // Firelit airborne motes drift under the hoist in a single draw.
  const dustGeo=new T.BufferGeometry(), cloud=new Float32Array(480*3);
  for(let i=0;i<cloud.length;i++)cloud[i]=(Math.sin(i*52.37)*417.7%1+1)%1;
  dustGeo.setAttribute('position',new T.BufferAttribute(cloud,3));
  const dustMat=mats.hoistDust=new T.ShaderMaterial({
    uniforms:{clock:U.uTime},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float clock;
      varying float intensity;
      void main(){
        float h=fract(position.y+clock*(.017+position.x*.012));
        vec3 p=vec3(position.x*6.-3.,h*6.,position.z*6.-3.);
        p.x+=.38*sin(clock*.84+p.z*3.+h*8.);
        p.z+=.32*cos(clock*.53+position.x*18.);
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(13./max(.1,-v.z),1.,5.);
        intensity=sin(3.14159*h)*(.15+.68*pow(max(0.,sin(position.z*42.+clock*1.6)),4.))*smoothstep(.6,2.,-v.z);
      }`,
    fragmentShader:`varying float intensity;
      void main(){vec2 p=gl_PointCoord*2.-1.;gl_FragColor=vec4(1.,.58,.19,intensity*max(0.,1.-dot(p,p)));}`
  });
  const motes=new T.Points(dustGeo,dustMat);
  motes.position.set(x,.05,z-2.45);motes.frustumCulled=false;group.add(motes);
  // The ferryman's sixth passenger left a tally rack on the western railing.
  // Its seventh hook is empty. The water drop stops when the keeper falls.
  const rack={x:x-1.32,z:z+8.28,read:false};
  for(const side of [-1,1]){
    beam('wood',.12,1.76,.13,side*.67,.88,0);
    for(const h of [.16,1.45,1.68])beam('iron',.15,.075,.16,side*.67,h,0);
  }
  for(let i=0;i<4;i++)beam('wood',1.35,.17,.09,0,.94+i*.18,0);
  for(const h of [.85,1.58])beam('bronze',1.54,.065,.16,0,h,0);
  for(let i=0;i<7;i++){
    const u=(i-3)*.18;
    put('iron',new T.CylinderGeometry(.017,.017,.17,12),u,1.35,.10,pi/2);
    put('sigil',new T.SphereGeometry(.027,12,8),u,1.35,.19);
    if(i===6)continue;
    put('bronze',new T.TorusGeometry(.051,.009,6,18),u,1.305,.114);
    beam('seal',.131,.219,.031,u,1.157,.114);
    for(let n=0;n<=i;n++){
      beam('sigil',.018,.034,.009,u+(n%3-1)*.035,1.205-.074*Math.floor(n/3),.134);
    }
  }
  beam('wood',1.48,.076,.37,0,.82,.12);
  add(pack(),rack.x,0,rack.z,pi/2);
  solid(rack.x,rack.z,.32);
  add(pr('candles',3,0,.12,.046),rack.x+.17,.86,rack.z+.36);
  light(rack.x+.4,1.2,rack.z+.36,.46,[1,.44,.12],4);
  const drop=new T.Mesh(new T.SphereGeometry(.016,8,6),mats.jade);
  drop.scale.y=1.65;group.add(drop);
  // Short, broken chains and stone mooring blocks mark the flooded crossing.
  for(const side of [-1,1]){
    for(const end of [-1,1]){
      const px=side*1.75,pz=end*3.14;
      beam('trim',.46,1.91,.46,px,-.16,pz);
      beam('stone',.58,.19,.58,px,.8,pz);
      beam('bronze',.48,.075,.48,px,.56,pz);
      put('iron',new T.TorusGeometry(.139,.036,8,22),px,.993,pz,0,pi/2);
      for(let i=0;i<11;i++){
        const t=i/10;
        put('iron',new T.TorusGeometry(.069,.018,7,18).scale(1,1.55,1),
          px+side*(.13+.47*Math.sin(t*pi/2)),1.07-1.49*t*t,pz,0,i%2?pi/2:0,side*1.36*(1-t)**3);
      }
      solid(x+px,z+pz,.29);
    }
  }
  add(pack(),x,0,z);
  return {x,z,rack,valves,pressure:pressureDial(group),guardian:null,cleared:false,tick(dt,player){
    const near=Math.hypot(player.x-x,player.z-z)<49;
    motes.visible=near;
    drop.visible=near&&!this.cleared;
    const drip=U.uTime.value*1.23%1;
    drop.position.set(rack.x+.19,1.34-.47*drip*drip,rack.z-.54);
    U.uMill.value.z=1-valves[0].progress;
    U.uMill.value.w=1-valves[1].progress;
    for(const v of valves){
      v.wheel.visible=v.handle.visible=near;
      v.progress=Math.min(1,v.progress+(v.closed?dt*.54:0));
      v.wheel.rotation.z-=dt*.3*v.s*(1-v.progress);
      v.handle.rotation.z=v.s*Math.PI*2.75*v.progress;
      v.lamp.material=v.closed?mats.jade:mats.amber;
      v.fall.visible=near&&v.progress<1;
      v.spray.visible=v.fall.visible;
      v.spray.material.uniforms.flow.value=1-v.progress;
      v.fall.material.uniforms.flow.value=1-v.progress;
    }
  }};
}

// Water sheets shed droplets at their foot. A single draw per plume, with
// ballistic flight in the vertex shader and no per-drop simulation on the CPU.
function plume(count,jet=false){
  const geo=new T.BufferGeometry(), seeds=new Float32Array(count*3);
  for(let i=0;i<seeds.length;i++)seeds[i]=(i*.61803398875+Math.sin(i*83.13)*.17+1)%1;
  geo.setAttribute('position',new T.BufferAttribute(seeds,3));
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{clock:U.uTime,flow:{value:1},jet:{value:jet?1:0}},
    vertexShader:`
      uniform float clock,flow,jet;
      varying float alpha;
      void main(){
        float t=fract(position.x+clock*(.72+position.z*.58));
        float a=position.y*6.283185, r=sqrt(position.z);
        vec3 p=vec3(cos(a),0.,sin(a))*r*(.25+1.45*t);
        p.x+=(position.x-.5)*2.3*(1.-jet);
        p.y=4.*t*(1.-t)*(.42+1.3*position.z)*(1.+jet*1.55);
        p.y*=flow;
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((position.z>.72?35.:155.)/max(.2,-v.z),1.,58.);
        alpha=flow*(1.-t)*(position.z>.72?.82:.115);
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        float f=max(0.,1.-dot(uv,uv));
        gl_FragColor=vec4(.38,.78,1.,f*f*alpha);
      }`
  });
  const spray=new T.Points(geo,mat);
  spray.frustumCulled=false;
  return spray;
}

function pressureDial(group){
  const root=new T.Group(), dial=new T.Group(), jet=plume(1200,true);
  root.add(dial,jet);group.add(root);root.visible=false;
  const ink=new T.MeshBasicMaterial({color:0x63eeff,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending});
  const ring=(r,w,n=1)=>{
    const g=new T.RingGeometry(r-w,r,96,1,0,Math.PI*2*(n===1?1:.75/n)).rotateX(-Math.PI/2);
    const mesh=new T.InstancedMesh(g,ink,n);
    for(let i=0;i<n;i++)mesh.setMatrixAt(i,new T.Matrix4().makeRotationY(i*2*Math.PI/n));
    dial.add(mesh);return mesh;
  };
  ring(1.9,.052);ring(1.79,.13,24);
  const inner=ring(1.59,.055);
  const wall=new T.Mesh(new T.CylinderGeometry(1.9,1.9,.19,64,1,true),ink);
  wall.position.y=.09;dial.add(wall);
  return {root,jet,active:false,
    prime(x,y,z){
      root.position.set(x,y+.055,z);
      this.active=root.visible=dial.visible=true;
      jet.visible=false;this.time=1.65;this.spent=false;
    },
    cancel(){this.active=root.visible=false;},
    step(dt){
      if(!this.active)return false;
      this.time-=dt;
      const k=Math.max(0,this.time/1.65);
      inner.scale.setScalar(k);dial.rotation.y+=dt*(1+4*(1-k));
      ink.opacity=.35+.45*(1-k);
      if(this.time<=0&&!this.spent){
        this.spent=jet.visible=true;dial.visible=false;
        jet.material.uniforms.flow.value=1;return true;
      }
      if(this.spent)jet.material.uniforms.flow.value=Math.max(0,1+this.time/.85);
      if(this.time<-.85)this.cancel();
      return false;
    }
  };
}
