const fs=require('node:fs'),{execFileSync}=require('node:child_process'),assert=require('node:assert/strict')
function measure(file){
 const rgb=execFileSync('ffmpeg',['-v','error','-ss','6','-t','4.1','-i',file,'-vf','crop=52:300:616:300','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{maxBuffer:25e6})
 const pos=[]
 for(let i=0;i<rgb.length;i+=52*300*3){
  let ySum=0
  for(let x=0;x<52;x++){
   for(let y=299;y>=0;y--){
    let k=i+3*(x+52*y)
    if(rgb[k]-rgb[k+2]>35&&rgb[k]-rgb[k+1]>10){ySum+=y;break}
   }
  }
  pos.push(300+ySum/52)
 }
 const speed=pos.slice(6).map((y,i)=>(y-pos[i])*10)
 return {positions:pos,peak:Math.round(Math.max(...speed.map(Math.abs))), span:Math.round(Math.max(...pos)-Math.min(...pos)),lowZone:pos.filter(v=>v>=Math.max(...pos)-3).length/60}
}
const a=measure('../../V6-抬手回环/OneKey-刷掌指引.mp4')
const b=measure('../OneKey-刷掌指引.mp4')
fs.writeFileSync('../检查/motion.json',JSON.stringify({V6:a,V8:b}))
for(let {peak,span,lowZone} of [a,b])console.log({peak,span,lowZone})
assert(Math.abs(b.span-a.span)<3 && b.lowZone<a.lowZone && b.peak<a.peak)

