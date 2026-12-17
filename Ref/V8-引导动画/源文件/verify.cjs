const {execFileSync}=require('node:child_process'),fs=require('node:fs'),assert=require('node:assert/strict'),sharp=require('sharp')
const clean='../OneKey-刷掌指引.mp4',ui='../OneKey-弹窗演示.mp4'
function probe(path){
 const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=width,height,nb_frames,duration,avg_frame_rate','-of','json',path])).streams[0]
 assert.equal(+info.nb_frames,660);assert.equal(+info.duration,11);assert.equal(info.avg_frame_rate,'60/1')
 return info
}
function pick(path,frames){
 const expr='select='+frames.map(i=>'eq(n\\,'+i+')').join('+')
 const {width,height}=probe(path),len=width*height*3
 const bytes=execFileSync('ffmpeg',['-loglevel','error','-i',path,'-vf',expr,'-vsync','0','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{maxBuffer:len*(frames.length+1)})
 assert.equal(bytes.length,len*frames.length)
 return frames.map((frame,i)=>({frame,data:bytes.subarray(i*len,(i+1)*len),width,height}))
}
function handLevel({data,width,height}){
 const y0=.535*width
 let last=0
 for(let y=0;y<height*.615;y++)for(let x=Math.round(y0)-30;x<=Math.round(y0)+30;x++){
 const i=(x+width*y)*3
 if(data[i]-data[i+2]>35&&data[i]-data[i+1]>11)last=y
 }
 return last
}
function purple({data,width},x0,y0,dx,dy){
 let sx=0,sy=0,n=0
 for(let y=y0;y<y0+dy;y++)for(let x=x0;x<x0+dx;x++){
 const i=(y*width+x)*3,r=data[i],g=data[i+1],b=data[i+2]
 if(b>g+15&&r>g+5&&b>r+7){sx+=x;sy+=y;n++}
 }
 assert(n>9)
 return [Math.round(sx/n),Math.round(sy/n),n]
}
async function strip(pics,w,h,dest){
 const tiles=await Promise.all(pics.map(async({data,width,height},i)=>({input:await sharp(data,{raw:{width,height,channels:3}}).resize(w,h).png().toBuffer(),left:i*(w+4),top:0})))
 await sharp({create:{width:pics.length*(w+4)-4,height:h,channels:3,background:'#fff'}}).composite(tiles).png().toFile(dest)
}
;(async()=>{
 const frames=pick(clean,[0,198,272,360,466,489,541,600,659])
 const down=frames.slice(3,8).map(handLevel)
 const start=frames[0].data,finish=frames.at(-1).data
 let distance=0
 for(let i=0;i<start.length;i++)distance+=Math.abs(start[i]-finish[i])
 const diff=distance/start.length
 const metrics={clean:probe(clean),ui:probe(ui),palmBottomY:down,seam:diff,topMark:purple(frames[0],475,515,250,112),sideMark:purple(frames[4],665,615,64,55)}
 fs.writeFileSync('../检查/verification.json',JSON.stringify(metrics,null,2));console.log(metrics)
 const popup=pick(ui,[12,198,359,478,600])
 await strip(popup,280,328,'../检查/弹窗对照.png')
 await strip([frames[0],frames[4],frames[7]],420,336,'../检查/动作对照.png')
 assert(diff<3)
 assert(down[1]-down[0]>100&&Math.abs(down[2]-down[1])<5&&down[3]<down[2]-35&&Math.abs(down[4]-down[0])<5)
})()
