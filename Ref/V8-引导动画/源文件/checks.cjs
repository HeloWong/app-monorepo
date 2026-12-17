const sharp=require('sharp'),launch=require('./scene.cjs')
;(async()=>{
 const engine=await launch(960,768)
 try{
 const frames=[]
 const times=process.argv.length>2?process.argv.slice(2).map(Number):[0,1.2,1.99,2.95,3.8,4.3,4.8,5.8,7.6]
 for(let [i,t] of times.entries()){
  let frame=await engine.frame(t)
  require('fs').writeFileSync('../检查/t'+t+'.jpg',frame)
  frames.push({input:await sharp(frame).resize(420).png().toBuffer(),left:i%3*426,top:Math.floor(i/3)*342})
 }
 await sharp({create:{width:1272,height:342*Math.ceil(times.length/3)-6,channels:3,background:'#ffffff'}}).composite(frames).png().toFile('../检查/grid.png')
 }finally{await engine.close()}
})()
