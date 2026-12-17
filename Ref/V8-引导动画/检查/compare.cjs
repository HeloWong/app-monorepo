const sharp=require('sharp')
;(async()=>{
const input=await Promise.all(['old','nail2'].map(n=>sharp('../检查/'+n+'.png').extract({left:62,top:83,width:460,height:315}).png().toBuffer()))
const label=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="980" height="64"><g fill="#191b20" font-size="21" font-weight="600" font-family="Segoe UI, Microsoft YaHei"><text x="24" y="41">V7</text><text x="500" y="41">V8</text></g></svg>')
await sharp({create:{width:980,height:399,channels:3,background:'#fff'}}).composite([{input:label,left:0,top:0},{input:input[0],left:20,top:64},{input:input[1],left:500,top:64}]).png().toFile('../V7-V8-拇指对照.png')
})()
