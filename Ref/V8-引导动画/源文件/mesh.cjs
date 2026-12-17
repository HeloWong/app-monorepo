const {v,uv,faces}=require('./read.cjs')
const plus=(a,b)=>a.map((n,i)=>n+b[i]),minus=(a,b)=>a.map((n,i)=>n-b[i]),mul=(a,n)=>a.map(i=>i*n),dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0),norm=a=>mul(a,1/(Math.hypot(...a)||1)),cross=(a,b)=>a.map((_,i)=>a[(i+1)%3]*b[(i+2)%3]-b[(i+1)%3]*a[(i+2)%3]),avg=(...vs)=>mul(vs.reduce(plus),1/vs.length)
const O=[-4.312,2.452,1.757],F=norm([-.25,-.65,.717]),U=norm(cross(F,[.53,.42,.73])),T=norm(cross(U,F))
const convert=a=>[dot(minus(a,O),F),dot(minus(a,O),U),dot(minus(a,O),T)]
const pos=v.map(a=>a&&convert(a))
const fs=faces.filter(f=>f.every(([i])=>v[i][0]<-3.03&&pos[i][0]>-1.96))
let uvQuads=fs.map(f=>f.map(([i,j])=>uv[j]))
require("fs").writeFileSync('handUV.json',JSON.stringify(uvQuads))
let idx=new Map(),V=[],polys=fs.map(f=>f.map(([i])=>{if(!idx.has(i)){idx.set(i,V.length);V.push(pos[i])}return idx.get(i)}))

const sat=t=>Math.min(1,Math.max(t,0)),smooth=t=>sat(t)**2*(3-2*sat(t))
const adjacent=V.map(()=>new Set())
for (const f of polys)f.forEach((i,j)=>{adjacent[i].add(f[(j+1)%4]);adjacent[i].add(f[(j+3)%4])})

const digit=V.map(()=>-1)
function identify(cut,key){
 const left=new Set(V.map((v,i)=>v[0]>cut?i:-1));left.delete(-1)
 while(left.size){
 const group=new Set([left.values().next().value])
 for(const i of group){left.delete(i);for(let j of adjacent[i])if(left.has(j))group.add(j)}
 const tip=Array.from(group).map(i=>V[i]).sort((a,b)=>b[0]-a[0])[0]
 const d=key(tip)
 if(d>=0)for(let i of group)digit[i]=d
 }
}
identify(1.04,([x,y,z])=>z>.17?1:z>-.15?2:3)
identify(.96,([x,y,z])=>z<-.41?4:-1)
identify(.69,([x,y,z])=>z>.55?0:-1)
const offset=[
 [.00,.00,.00],
 [.005,.024,-.057],
 [0.,.024,.014],
 [.00,.04,.058],
 [.056,.085,.043]
]
V=V.map(([x,y,z],i)=>{
 let d=digit[i], arm=Math.max(0,-x)
 const swivel=smooth((z-.345)/.19)*smooth((x-.13)/.58)*(d===0?1:1-smooth((x-.71)/.22))
 const roll= (x-.68)*swivel
 const base=[x+swivel*.068+roll*.09,y-.025+arm*.588+.163*swivel+.12*roll,z-.018*arm-.045*swivel-.1*roll]
 if(d<0)return base
 const w=smooth((x-[.69,1.04,1.04,1.04,.96][d])/[.37,.65,.66,.62,.42][d])
 const out=plus(base,mul(offset[d],w))
 if(d===0){
    const nailBed=smooth((x-.69)/.23)
    out[2]+=(.014+.14*(z-.657)-.15*(x-.86))*nailBed
    out[0]+=.09*(.665-z)*nailBed
 }
 return out
})
for(let factor of [.45,-.36,.45,-.24,.35,-.26,.34]){
 V=V.map((a,i)=>plus(a,mul(minus(avg(...[...adjacent[i]].map(j=>V[j])),a),factor)))
}

function normals(V,P){
 let ns=V.map(()=>[0,0,0])
 for(let [a,b,c,d] of P){
  let normal=norm(cross(minus(V[c],V[a]),minus(V[d],V[b])))
  for(let k of [a,b,c,d])ns[k]=plus(ns[k],normal)
 }
 return ns.map(n=>mul(norm(n),-1))
}
const ns=normals(V,polys)
let occlusion=V.map((a,i)=>{
 let val=0
 for(let j=0;j<V.length;j++){
  let d=minus(V[j],a),l=Math.hypot(...d)
  if(l>.44||l<.002)continue
  let ray=mul(d,1/l)
  val+=Math.max(0,dot(ns[i],ray)-.08)*Math.max(0,-dot(ns[j],ray))*.0012/(l*l+.0012)*(1-l/.44)
 }
 return Math.min(.78,val*.42)
})
V=V.map(([x,y,z],i)=>[x,y,z,occlusion[i]])
function subdiv(V,P){
 let m=new Map(),sum=V.map(()=>[]),near=V.map(()=>[]),out=V.slice(),fs=[]
 for(let f of P){
  let ctr=avg(...f.map(i=>V[i])),c=out.push(ctr)-1
  let edges=f.map((a,k)=>{
   let b=f[(k+1)%4],id=Math.min(a,b)*100000+Math.max(a,b)
   if(!m.has(id))m.set(id,out.push(avg(V[a],V[b]))-1)
   let u=m.get(id)
   out[u]=plus(out[u],mul(ctr,.5))
   sum[a].push(ctr);near[a].push(V[b])
   return u
  })
  f.forEach((a,k)=>fs.push([a,edges[k],c,edges[(k+3)%4]]))
 }
 for(let i of m.values())out[i]=mul(out[i],.5)
 V.forEach((v,i)=>{let n=sum[i].length;if(n>=3)out[i]=mul(plus(plus(avg(...sum[i]),avg(...near[i])),mul(v,n-2)),1/n)})

 uvQuads=uvQuads.flatMap(f=>f.map((p,j)=>[p,avg(p,f[(j+1)%4]),avg(...f),avg(f[(j+3)%4],p)]))
 return [out,fs]
}
;[V,polys]=subdiv(V,polys)
;[V,polys]=subdiv(V,polys)
const N=normals(V,polys)

const photoUV=require('./texture.cjs')
const flat=[],map=new Map(),indices=[]
polys.forEach((f,k)=>{
const ids=f.map((i,j)=>{
 const coords=uvQuads[k][j]
 const key=[i,...coords.map(x=>x.toFixed(6))].join(',')
 if(!map.has(key)){
   map.set(key,flat.length/11)
   flat.push(...[...V[i],...N[i]].map(x=>Math.round(x*15500)),...[...coords,...photoUV(V[i])].map(n=>Math.round(n*32000)))
 }
 return map.get(key)
})
indices.push(ids[0],ids[1],ids[2],ids[0],ids[2],ids[3])
})
console.log(flat.length/11,indices.length)
require('fs').writeFileSync('hand.json',JSON.stringify([new Int16Array(flat),new Uint16Array(indices)].map(data=>Buffer.from(data.buffer).toString('base64'))))

