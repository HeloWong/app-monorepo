const fs=require('fs')
const lines=fs.readFileSync("base.obj","utf8").split(/\r?\n/),v=[null],uv=[null],faces=[],joints={}
let g=""
for(let line of lines){
 let [type,...s]=line.split(/ +/)
 if(type=='v')v.push(s.map(Number))
 if(type=='vt')uv.push(s.map(Number))
 if(type=='g')g=s[0]
 if(type=='f'){
 let f=s.map(p=>p.split('/').map(Number))
 if(g=='body')faces.push(f)
 if(/^joint-r-(finger|hand|wrist|elbow|arm|shoulder)/.test(g)) (joints[g]??=[]).push(...f.map(i=>v[i[0]]))
 }
}
if(require.main===module)for(let [g,vs] of Object.entries(joints)){console.log(g,...[0,1,2].map(k=>(vs.reduce((a,i)=>a+i[k],0)/vs.length).toFixed(3)))}
module.exports={v,uv,faces}

