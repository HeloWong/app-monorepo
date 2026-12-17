const fs=require('fs')
const mesh=fs.readFileSync('mesh.cjs','utf8').split('let occlusion')[0]
eval(mesh+`
for(let [i,[x,y,z]] of V.entries())if(z>.54&&x>.9)console.log(i,...[x,y,z,...ns[i]].map(a=>Math.round(a*1000)),[...adjacent[i]].join(' '))
`)
