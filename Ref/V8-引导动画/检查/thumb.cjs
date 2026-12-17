const sharp=require('sharp'),launch=require('./scene.cjs')
;(async()=>{
const g=await launch(3000,2400)
try{
 const frame=await g.frame(6)
 const name=process.argv[2]
 await sharp(frame).extract({left:660,top:568,width:630,height:440}).png().toFile('../检查/'+name+'.png')
 if(name==='old')await sharp(frame).resize(1200).png().toFile('../检查/side.png')
}finally{await g.close()}
})()
