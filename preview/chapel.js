import * as T from 'three';

// Coloured glass held between real stone mouldings. UVs follow each aperture.
function glass() {
  return new T.ShaderMaterial({
    vertexShader: `varying vec2 pane;
      void main(){pane=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 pane;
      float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,71.9)))*4375.55);}
      void main(){
        float r=length(pane),a=atan(pane.y,pane.x);
        float angle=(a/6.2831853+.5)*12.;
        vec2 cell=vec2(angle*2.,r*7.+.33*cos(12.*a));
        float mottling=hash(floor(cell));
        vec2 edge=abs(fract(cell)-.5);
        float lead=smoothstep(.39,.48,max(edge.x,edge.y));
        float accent=step(.72,mottling);
        vec3 dye=mix(vec3(.046,.33,.58),vec3(.16,.81,.88),mottling);
        dye=mix(dye,vec3(1.3,.48,.10),accent*step(.58,r));
        if(r<.19)dye=vec3(1.65,.86,.33);
        float cloudy=.89+.11*sin(39.*pane.y+sin(61.*pane.x));
        gl_FragColor=vec4(dye*cloudy*(1.-.92*lead)*(1.13-.45*r*r),1.);
      }`
  });
}

export function chapel({add,at,bev,proto,pr,light,mats,solid},X,Z) {
  mats.pane=glass();
  const pi=Math.PI, parts=[];
  const put=(m,g,...args)=>parts.push({m,g:at(g,...args),s:.53});
  const ring=(m,r,w,z)=>put(m,new T.TorusGeometry(r,w,8,64),0,0,z);
  const disk=new T.CircleGeometry(1.76,72).toNonIndexed();
  disk.userData.raw=true;
  parts.push({m:'pane',g:disk,s:'raw'});
  ring('stone',1.81,.156,.035);
  ring('bronze',1.68,.048,.14);
  ring('stone',.36,.085,.11);
  ring('sigil',.25,.022,.12);
  for(let i=0;i<12;i++){
    const a=i*pi/6;
    put('trim',bev(.082,1.35,.14,.018).translate(0,1.01,.11).rotateZ(a));
    put('iron',new T.TorusGeometry(.296,.038,7,32).scale(1,1.96,1)
      .translate(0,1.07,.11).rotateZ(a+pi/12));
    put('trim',bev(.32,.38,.28,.042).translate(0,1.81,.058).rotateZ(a));
  }
  const rose=proto(parts);
  // High enough to clear all four possible corridor openings.
  for(const [dx,dz,yaw] of [[0,-1,0],[-1,0,pi/2],[1,0,-pi/2],[0,1,pi]]){
    const wide=dz!==0;
    for(const off of (wide?[-4.7,4.7]:[0])){
      const x=X+dx*10.35+off,z=Z+dz*10.35;
      add(rose,x,5.93,z,yaw,wide?1:1.18);
      light(x-dx,5.8,z-dz,1.7,[.16,.57,1],10);
    }
  }

  // The last ferryman's station. The two page halves share a raised spine.
  parts.length=0;
  put('wood',bev(1.68,.11,.84,.025),0,.83,0);
  for(const s of [-1,1]){
    for(const d of [-1,1]){
      put('wood',bev(.1,.81,.1),.67*s,.4,.29*d);
      put('iron',bev(.122,.12,.122),.67*s,.67,.29*d);
    }
    put('wood',bev(.08,.1,.68),.67*s,.2,0);
    put('leather',bev(.36,.039,.51,.012),.18*s,.924,0,0,0,-s*.1);
    put('wax',bev(.33,.028,.47,.008),.17*s,.953,0,0,0,-s*.1);
    for(let row=0;row<11;row++){
      const w=.14+.095*Math.abs(Math.sin(row*4+s));
      put('iron',bev(w,.004,.008,.001),.17*s,.969,row*.033-.166,0,0,-s*.1);
    }
  }
  put('wood',bev(1.41,.1,.1),0,.2,0);
  const x=X-2.55,z=Z+8.32;
  add(proto(parts),x,0,z,.32);
  add(pr('candles',4,0,.14,.15),x-.54,.89,z+.17);
  add(pr('bones'),x-.85,.01,z+.37,.43);
  add(pr('bones'),x+.60,.89,z-.18,1,.63);
  light(x-.46,1.34,z+.33,.62,[1,.48,.15],4);
  for(const d of [-.54,0,.54])solid(x+d*.95,z-d*.315,.41);
  return {x,z};
}
