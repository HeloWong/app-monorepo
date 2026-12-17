const model=require('fs').readFileSync('source.html','utf8')
const fs=require('fs'),{chromium}=require('playwright')
const config={
 mesh:model.match(/const mesh='([^']+)'/)[1],
 badge:model.match(/badge.src='([^']+)'/)[1],
 vertex:model.match(/const vertex=`([^`]+)`/)[1],
 frag:model.match(/const fragment=`([^`]+)`/)[1],
 skin:'data:image/webp;base64,'+fs.readFileSync('skin'+(process.env.SKIN||'0')+'.webp').toString('base64'),
 dorsal:'data:image/png;base64,'+fs.readFileSync('dorsal.png').toString('base64'),
 hand:require('./hand.json')
}
module.exports=async function launch(width=900,height=720){
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
 try{
 const p=await b.newPage()
 p.on('pageerror',console.log); p.on('console',m=>{if(m.type()==='error')console.log(m.text())})
 await p.setContent('<canvas width="'+width+'" height="'+height+'"></canvas>')
 await p.addScriptTag({path:'scene.js'})
 await p.evaluate(config=>createScene(document.querySelector("canvas"),config),config)
 return {close:()=>b.close(),frame:async t=>Buffer.from(await p.evaluate(t=>{window.render(t);return document.querySelector('canvas').toDataURL('image/jpeg',.995).split(',')[1]},t),'base64')}
 }catch(e){await b.close();throw e}
}
