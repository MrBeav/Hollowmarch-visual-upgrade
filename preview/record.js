const $=selector=>document.querySelector(selector), statusLine=$('#status'), button=$('button')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const fail=message=>{throw new Error(message)}
const W=2560,H=1920,fps=60,total=32*fps
function gpu(gl){
 if(!gl) fail('WebGL 2 unavailable. Enable graphics acceleration in Chrome or Edge and restart.')
 const ext=gl.getExtension('WEBGL_debug_renderer_info')
 const name=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'Graphics adapter hidden'
 $('#gpu').textContent=name
 if(/swiftshader|llvmpipe|software|basic render|warp\b/i.test(name)) fail('Software rendering detected. Enable graphics acceleration and select your NVIDIA GPU for this browser.')
}
try{
 const gl=document.createElement('canvas').getContext('webgl2',{powerPreference:'high-performance'})
 gpu(gl)
 gl.getExtension('WEBGL_lose_context')?.loseContext()
 if(!window.VideoEncoder) fail('Use an up-to-date desktop Chrome or Edge browser with WebCodecs.')
 statusLine.textContent='Ready to record the 32-second gameplay trailer.'
 button.disabled=false
}catch(e){statusLine.textContent=e.message}
button.onclick=async()=>{
 button.disabled=true
 const iframe=document.createElement('iframe')
 try{await record(iframe)}catch(e){
  console.error(e)
  statusLine.textContent='Recording stopped. '+e.message
  button.disabled=false
 }finally{iframe.remove()}
}
async function record(iframe){
 statusLine.textContent='Checking MP4 encoders…'
 const {Muxer,ArrayBufferTarget}=await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.mjs')
 const audio={codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:192000}
 if(!window.AudioEncoder)fail('Audio encoding unavailable. Open in desktop Chrome or Edge.')
 if(!(await AudioEncoder.isConfigSupported(audio)).supported)audio.codec='opus'
 if(!(await AudioEncoder.isConfigSupported(audio)).supported)fail('This browser cannot encode the soundtrack. Try desktop Chrome.')
 const codec=audio.codec==='opus'?'opus':'aac'
 let error
 const outputs=[]
 for(const [canvas,width,height,label,bitrate] of [[$('#wide'),W,1440,'Wide',42000000],[document.createElement('canvas'),1080,H,'Shorts',26000000]]){
  canvas.width=width
  canvas.height=height
  const target=new ArrayBufferTarget()
  const mux=new Muxer({target,video:{codec:'avc',width,height,frameRate:fps},audio:{codec,sampleRate:48000,numberOfChannels:2},fastStart:'in-memory',firstTimestampBehavior:'offset'})
  const config={codec:'avc1.640034',width,height,bitrate,framerate:fps,avc:{format:'avc'},hardwareAcceleration:'prefer-hardware'}
  if(!(await VideoEncoder.isConfigSupported(config)).supported)config.hardwareAcceleration='no-preference'
  if(!(await VideoEncoder.isConfigSupported(config)).supported)fail('H.264 encoding unavailable at '+width+' × '+height+'. Try Chrome on Windows.')
  const enc=new VideoEncoder({output:(c,m)=>mux.addVideoChunk(c,m),error:e=>error=e})
  enc.configure(config)
  outputs.push({canvas,width,height,ctx:canvas.getContext('2d',{alpha:false}),target,mux,label,enc})
 }
 iframe.src='./index.html?test=1&tide=1&q=2&tex=2048'
 document.body.append(iframe)
 const win=iframe.contentWindow
 for(let i=0;!win.ready;i++){
  if(i>1800)fail('Game loading timed out. Reload the page and try again.')
  statusLine.textContent='Loading Hollowmarch… '+(win.document.getElementById('lt')?.textContent||'')
  await wait(150)
 }
 Object.defineProperty(win,'localStorage',{value:{getItem:()=>null,setItem:()=>{}}})
 const G=win.G,gl=G.renderer.getContext()
 gpu(gl)
 const x=new OfflineAudioContext(2,total*800,48000)
 win.AudioContext=function(){return x}
 const score=x.createBufferSource(),level=x.createGain()
 const response=await fetch('./drowned-bell-trailer.mp3')
 if(!response.ok)fail('Soundtrack unavailable. Refresh the page.')
 score.buffer=await x.decodeAudioData(await response.arrayBuffer())
 score.connect(level).connect(x.destination)
 for(const [t,v] of [[0,.56],[7,.58],[8,.24],[10,.24],[12,.64],[18,.66],[19.5,.25],[21,.6],[27,.64],[28.5,.78],[31,0]])
  level.gain.linearRampToValueAtTime(v,t)
 score.start(0)
 let n=0
 for(const [method,index] of [['tone',6],['noise',7]]){
  const original=G.snd[method].bind(G.snd)
  G.snd[method]=(...a)=>{a[index]=(a[index]||0)+n/fps;original(...a)}
 }
 G.setFree()
 G.S.auto=false
 G.renderer.setPixelRatio(1)
 G.renderer.setSize(W,H,false)
 G.cam.aspect=W/H
 G.cam.fov=G.S.fov=92
 G.cam.updateProjectionMatrix()
 G.post.size(W,H,0)
 const stamp=i=>Math.round(i*1e6/fps)
 let shot='',cut=false,angle=null
 const clamp=v=>Math.max(0,Math.min(1,v))
 const ease=v=>clamp(v)**2*(3-2*clamp(v))
 const render=G.post.render.bind(G.post)
 G.post.render=(scene,cam)=>{
  if(angle){
   const [xx,y,z,tx,ty,tz,fov]=angle
   G.vm.L.visible=G.vm.R.visible=G.arms.L.group.visible=G.arms.R.group.visible=false
   G.body.show(false)
   cam.position.set(xx,y,z)
   cam.lookAt(tx,ty,tz)
   cam.fov=fov
   cam.updateProjectionMatrix()
   cam.updateMatrixWorld(true)
  }
  render(scene,cam)
 }
 function overlay(ctx,width,height,t){
  const vertical=width<height
  ctx.save()
  const shade=(opacity,color='#040609')=>{
   ctx.globalAlpha=clamp(opacity)
   ctx.fillStyle=color
   ctx.fillRect(0,0,width,height)
  }
  const text=(line,y,size,spacing,opacity)=>{
   ctx.globalAlpha=clamp(opacity)
   ctx.font=size*width+'px Georgia, serif'
   ctx.letterSpacing=spacing*width+'px'
   ctx.textAlign='center'
   ctx.textBaseline='middle'
   ctx.fillStyle='#ffeac2'
   ctx.shadowColor='#000'
   ctx.shadowBlur=width*.009
   ctx.fillText(line,width/2,y*height,width*.91)
   ctx.shadowBlur=0
  }
  if(t<28.5){
   const edge=ctx.createRadialGradient(width/2,height/2,0,width/2,height/2,Math.hypot(width,height)/2)
   edge.addColorStop(.48,'rgba(0,0,0,0)')
   edge.addColorStop(1,'rgba(3,5,9,.43)')
   shade(1,edge)
   if(t<7){
    const u=t%3.5,alpha=ease((u-.28)/.65)*ease((3.4-u)/.52)
    const grad=ctx.createLinearGradient(0,height*.54,0,height)
    grad.addColorStop(0,'transparent')
    grad.addColorStop(1,'#030408')
    shade(.86*alpha,grad)
    text(t<3.5?'SIX CROSSED AT DAWN.':'SEVEN CAME BACK.',vertical ? .72:.81,vertical ? .052:.032,.006,alpha)
   }
   shade(Math.max(1-ease(t/.7),1-ease(Math.abs(t-3.5)/.26),1-ease(Math.abs(t-12)/.36),ease((t-28.25)/.25)))
   for(const hit of [8.1,19.5,26.9])if(t>=hit&&t<hit+.2)shade(.21*(1-(t-hit)*5),'#ffda9a')
  }else{
   const u=t-28.5
   shade(1)
   const aura=ctx.createRadialGradient(width*.5,height*.5,0,width*.5,height*.5,width*.52)
   aura.addColorStop(0,'#39271c')
   aura.addColorStop(1,'#05070a')
   shade(.65,aura)
   for(let i=0;i<86;i++){
    ctx.globalAlpha=.32+.25*Math.cos(i+u*2)
    ctx.fillStyle='#ffa647'
    ctx.beginPath()
    ctx.arc(width*((i*.618+u*.007)%1),height*((i*.357+1-u*(.022+i%5*.01))%1),width*(.00035+i%4*.00023),0,Math.PI*2)
    ctx.fill()
   }
   text('HOLLOWMARCH',.465,.087+.002*u,.009,ease(u/.32))
   text('THE DROWNED BELL',vertical ? .54:.61,vertical ? .031:.022,.009,ease((u-.36)/.5))
   shade(ease((u-2.83)/.67))
  }
  ctx.restore()
 }
 async function capture(){
  if(gl.isContextLost()||gl.drawingBufferWidth!==W||gl.drawingBufferHeight!==H||G.post.main.width!==W||G.post.main.height!==H)fail('Native render resolution lost. Close other GPU applications and retry.')
  for(const {canvas,width,height,ctx,enc} of outputs){
   if(n<28.5*fps)ctx.drawImage(G.renderer.domElement,(W-width)/2,(H-height)/2,width,height,0,0,width,height)
   overlay(ctx,width,height,n/fps)
   const frame=new VideoFrame(canvas,{timestamp:stamp(n),duration:stamp(n+1)-stamp(n)})
   enc.encode(frame,{keyFrame:n%120===0||cut})
   frame.close()
  }
  n++
  if(n%4===0){
   $('progress').value=n/total
   statusLine.textContent=shot+'  •  '+Math.floor(n/fps)+' / 32 s  •  '+codec.toUpperCase()+' soundtrack'
   await wait(0)
  }
  while(!error&&outputs.some(o=>o.enc.encodeQueueSize>6))await wait(8)
  if(error)throw error
 }
 // All timings follow encoded frames, independent of the GPU's render speed.
 async function take(name,seconds,stage,rate=1){
  shot=name
  G.post.cut=true
  angle=null
  const frames=Math.round(seconds*fps)
  for(let j=0;j<frames;j++){
   cut=j===0
   const speed=stage(j/(frames-1),j)
   if(cut)G.cam.fov=G.S.fov
   G.cam.updateProjectionMatrix()
   G.draw((speed??rate)/fps)
   await capture()
  }
 }
 const camp=G.menuCam.m,eye=G.menuCam.s
 await take('The crossing',3.5,u=>{
  const k=.04+.23*ease(u)
  angle=[eye.x+(camp.x-eye.x)*k,.85+.45*u,eye.z+(camp.z-eye.z)*k,camp.x,.85,camp.z,63-7*u]
 })
 G.begin(true)
 G.S.auto=false
 G.S.vol=.85
 G.snd.set(.85)
 const w=G.W.works,p=G.P,bell=G.W.bell,room=G.W.rooms.find(r=>r.belfry)
 const bx=room?room.cx*3+1.5:bell.x,bz=room?room.cz*3+1.5:bell.z
 function place(xx,z,yaw=0,pitch=0){
  G.K.clear()
  Object.assign(p,{x:xx,z,yaw,pitch,vx:0,vz:0,vy:0,safe:[xx,z]})
  for(let j=0;j<12;j++)G.sim(.016)
 }
 place(bx,bz+7,0,.18)
 await take('The chapel',3.5,u=>{
  angle=[bx+1.25-1.8*u,.62+1.45*u,bz+9-2.5*u,bx,2.3+u,bz,69-7*u]
 })
 place(bell.x,bell.z+1.45,0,-.5)
 G.S.fov=83
 await take('The reliquary',2.5,(u,j)=>{
  p.pitch=-.52-.18*Math.sin(u*Math.PI)
  if(j===32)G.act('KeyE')
 })
 await take('The toll',2.5,u=>{
  angle=[bx-1.25+2.2*u,1.75+u,bz+3.8+1.35*u,bx,3.5,bz,65]
 })
 place(w.x-5,w.z+2,0,.48)
 await take('The Tideworks',3,u=>{
  angle=[w.x-6+2.7*u,1.7+1.5*u,w.z+1.7+2*u,w.x-6,6.6-1.6*u,w.z-6,69+8*u]
 })
 place(w.x,w.z+10.8,0,.15)
 G.S.fov=92
 await take('The crossing below',2,(u,j)=>{
  if(!j)G.K.add('KeyW')
  p.pitch=.155-.2*u*u
 })
 for(const [i,v] of w.valves.entries()){
  place(v.x,v.z+1.65,0,-.25)
  await take('The sluices',i===0?1.4:1.1,(u,j)=>{
   if(!j)G.act('KeyE')
   if(i===1)angle=[v.x+.62-.5*u,1.42,v.z+1.55-.24*u,v.x,1.22,v.z,57]
  })
 }
 const enemy=w.guardian
 if(!enemy)fail('The Lockkeeper did not spawn. Reload without a connected gamepad.')
 place(w.x,w.z+6.35,0,.02)
 await take('The Lockkeeper',1.5,u=>{
  angle=[enemy.x-.65+.95*u,.61+.35*u,enemy.z+3.9-.68*u,enemy.x,1.46,enemy.z,61-6*u]
 },.22)
 const track=()=>{
  p.yaw=Math.atan2(p.x-enemy.x,p.z-enemy.z)
  p.pitch=.045
 }
 await take('First blood',4,(u,j)=>{
  track()
  if(!j)G.K.add('KeyW')
  if(j===40)G.K.clear()
  if(j===20||j===225)G.act('KeyF')
  if([85,115,165].includes(j))G.swing(false)
  if(j===200)G.act('Space')
 })
 await take('The fire ring',2,(u,j)=>{
  track()
  if(!j)G.K.clear()
  if(j===16)G.act('Space')
  const d=Math.hypot(enemy.x-p.x,enemy.z-p.z)||1
  const dx=(p.x-enemy.x)/d,dz=(p.z-enemy.z)/d
  angle=[enemy.x+dx*4.5+dz*(u-.5),.48+.42*u,enemy.z+dz*4.5-dx*(u-.5),enemy.x,1.05,enemy.z,75]
 })
 await take('Last stand',1.5,(u,j)=>{
  track()
  if(!j){G.K.add('KeyW');G.act('KeyF')}
  if(j===48)G.swing(true)
  return j<47?1:.45
 })
 G.K.clear()
 shot='Hollowmarch'
 G.snd.play('gate',0,.9)
 G.snd.tone(98,97.8,3.3,.15)
 while(n<total){cut=n===28.5*fps;await capture()}
 statusLine.textContent='Finishing MP4 files…'
 for(const {enc} of outputs){await enc.flush();enc.close()}
 {
  const buf=await x.startRendering()
  const a=new AudioEncoder({output:(c,m)=>outputs.forEach(o=>o.mux.addAudioChunk(c,m)),error:e=>error=e})
  a.configure(audio)
  const blockSize=codec==="opus"?960:1024
  for(let i=0;i<buf.length;i+=blockSize){
   const count=Math.min(blockSize,buf.length-i),data=new Float32Array(count*2)
   for(let k=0;k<2;k++)data.set(buf.getChannelData(k).subarray(i,i+count),k*count)
   for(let j=0;j<data.length;j++)data[j]=Math.tanh(data[j]*1.2)*clamp((buf.length-i-j%count)/24000)
   const block=new AudioData({format:'f32-planar',sampleRate:48000,numberOfChannels:2,numberOfFrames:count,timestamp:Math.round(i*1e6/48000),data})
   a.encode(block)
   block.close()
  }
  await a.flush()
  a.close()
 }
 if(error)throw error
 for(const {target,mux,label} of outputs){
  mux.finalize()
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([target.buffer],{type:'video/mp4'}))
  link.download='Hollowmarch_Drowned_Bell_'+label+'_60fps.mp4'
  link.textContent='Download '+label
  $('#actions').append(link)
 }
 button.remove()
 $('progress').value=1
 statusLine.textContent='Both trailers ready. '+ 'Original score and game audio included.'
}
