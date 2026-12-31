const $=selector=>document.querySelector(selector), statusLine=$('#status'), button=$('button')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const fail=message=>{throw new Error(message)}
const W=2560,H=1920,fps=60,total=470+120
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
 statusLine.textContent='Ready to capture the Tideworks and the guardian fight.'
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
 const sound=window.AudioEncoder && (await AudioEncoder.isConfigSupported(audio)).supported
 let error
 const outputs=[]
 for(const [canvas,width,height,label,bitrate] of [[$('#wide'),W,1440,'Wide',42000000],[document.createElement('canvas'),1080,H,'Shorts',26000000]]){
  canvas.width=width
  canvas.height=height
  const target=new ArrayBufferTarget()
  const mux=new Muxer({target,video:{codec:'avc',width,height,frameRate:fps},...(sound?{audio:{codec:'aac',sampleRate:48000,numberOfChannels:2}}:{}),fastStart:'in-memory',firstTimestampBehavior:'offset'})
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
 let n=0
 for(const [method,index] of [['tone',6],['noise',7]]){
  const original=G.snd[method].bind(G.snd)
  G.snd[method]=(...a)=>{a[index]=(a[index]||0)+n/fps;original(...a)}
 }
 G.setFree()
 G.begin(true)
 G.S.auto=false
 const w=G.W.works,p=G.P
 for(let i=0;i<68;i++)G.sim(.016)
 G.renderer.setPixelRatio(1)
 G.renderer.setSize(W,H,false)
 G.cam.aspect=W/H
 G.cam.fov=G.S.fov=92
 G.cam.updateProjectionMatrix()
 G.post.size(W,H,0)
 const stamp=i=>Math.round(i*1e6/fps)
 async function capture(title=false){
  if(gl.isContextLost()||gl.drawingBufferWidth!==W||gl.drawingBufferHeight!==H||G.post.main.width!==W||G.post.main.height!==H)fail('Native render resolution lost. Close other GPU applications and retry.')
  for(const {canvas,width,height,ctx,enc} of outputs){
   if(!title)ctx.drawImage(G.renderer.domElement,(W-width)/2,(H-height)/2,width,height,0,0,width,height)
   else{
    ctx.fillStyle='#090a0c'
    ctx.fillRect(0,0,width,height)
    ctx.fillStyle='#efd6ac'
    ctx.textAlign='center'
    ctx.font=width*(.091+(n-470)*.00004)+'px Georgia'
    ctx.fillText('HOLLOWMARCH',width/2,height/2,width*.9)
    ctx.font=width*.024+'px Georgia'
    ctx.fillText('T H E   D R O W N E D   B E L L',width/2,height/2+width*.06)
   }
   const frame=new VideoFrame(canvas,{timestamp:stamp(n),duration:stamp(n+1)-stamp(n)})
   enc.encode(frame,{keyFrame:n%120===0||[135,220,470].includes(n)})
   frame.close()
  }
  n++
  if(n%4===0){
   $('progress').value=n/total
   statusLine.textContent='Rendering frame '+n+' of '+total+' • '+(sound?'Game audio':'AAC unavailable, silent export')
   await wait(0)
  }
  while(!error&&outputs.some(o=>o.enc.encodeQueueSize>6))await wait(8)
  if(error)throw error
 }
 for(let t=0;t<525;t++){
  const i=t/5,e=w.guardian
  if(i===0||i===101)G.K.add('KeyW')
  if(i===25||i===63)G.K.clear()
  if(i<27)p.pitch=.155-.2*(i/27)**2
  if(i===27||i===44){
   G.K.clear()
   const v=w.valves[i===27?0:1]
   Object.assign(p,{x:v.x,z:v.z+1.65,yaw:0,pitch:-.25,vx:0,vz:0})
   for(let j=0;j<12;j++)G.sim(.016)
   G.act('KeyE')
   G.post.cut=true
  }
  if(i===55){
   Object.assign(p,{x:w.x,z:w.z+6.35,yaw:0,pitch:.02,vx:0,vz:0})
   G.K.add('KeyW')
   G.post.cut=true
  }
  if(i>=55&&e){p.yaw=Math.atan2(p.x-e.x,p.z-e.z);p.pitch=.045}
  if(i===59||i===100)G.act('KeyF')
  if([72,78,88].includes(i))G.swing(false)
  if(i===95)G.act('Space')
  if(i>=44&&i<55){G.sim(1/fps);continue}
  G.draw(1/fps)
  await capture()
 }
 while(n<total)await capture(true)
 statusLine.textContent='Finishing MP4 files…'
 for(const {enc} of outputs){await enc.flush();enc.close()}
 if(sound){
  const buf=await x.startRendering()
  const a=new AudioEncoder({output:(c,m)=>outputs.forEach(o=>o.mux.addAudioChunk(c,m)),error:e=>error=e})
  a.configure(audio)
  for(let i=0;i<buf.length;i+=1024){
   const count=Math.min(1024,buf.length-i),data=new Float32Array(count*2)
   for(let k=0;k<2;k++)data.set(buf.getChannelData(k).subarray(i,i+count),k*count)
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
  link.download='Hollowmarch_'+label+'_60fps.mp4'
  link.textContent='Download '+label
  $('#actions').append(link)
 }
 button.remove()
 $('progress').value=1
 statusLine.textContent='Both trailers ready. '+(sound?'Game sound included.':'This browser has no AAC encoder. Videos are silent.')
}
