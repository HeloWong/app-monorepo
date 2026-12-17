const launch=require('./scene.cjs'),{spawn}=require('child_process'),{once}=require('events'),assert=require('assert/strict'),fs=require('fs')
;(async()=>{
 const engine=await launch(1500,1200)
 const fps=60,folder='../检查'
 try{
 const video=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg','-i','-','-an','-vf','scale=1200:960:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-c:v','libx264','-preset','fast','-crf','13','-threads','5','-movflags','+faststart','../OneKey-刷掌指引.mp4'],{stdio:['pipe','inherit','inherit'],windowsHide:true})
 const complete=once(video,'exit')
 for(let i=0;i<11*fps;i++){
  const data=await engine.frame(i/fps)
  if(!video.stdin.write(data))await once(video.stdin,'drain')
  if(i%15===0)fs.writeFileSync(folder+'/render-'+i+'.jpg',data)
  if(i%60===0)console.log(i,Date.now())
 }
 video.stdin.end()
 assert.equal((await complete)[0],0)
 }finally{await engine.close()}
})()


