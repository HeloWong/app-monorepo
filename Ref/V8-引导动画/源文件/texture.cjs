// Positions in the supplied dorsal reference. Each track follows the finger
// axis from the metacarpal joint through both folds to the nail and fingertip.
// Each knot is [longitudinal coordinate, transverse center, x, y, UV scale].
const tracks=[
 [[.54,-.09,991,603,570],[.72,-.06,861,729,620],[.849,-.067,775,792,645],[.95,-.08,703,842,610],[1.016,-.084,664,875,600],[1.115,-.108,609,905,505]],
 [[.87,.228,722,534,586],[1.04,.27,601,605,605],[1.218,.298,461,679,626],[1.42,.313,306,748,653],[1.564,.315,194,788,640],[1.67,.315,135,810,532]],
 [[.88,.035,719,407,584],[1.035,.020,590,470,626],[1.271,.004,403,542,648],[1.517,.005,229,620,695],[1.675,.001,110,664,663],[1.786,.000,47,686,525]],
 [[.864,-.16,711,303,583],[1.035,-.195,568,349,596],[1.18,-.22,406,405,654],[1.409,-.246,225,480,678],[1.574,-.259,121,526,677],[1.67,-.262,55,550,541]],
 [[.787,-.331,694,208,535],[.95,-.391,558,240,570],[1.074,-.414,472,264,600],[1.202,-.437,349,291,600],[1.317,-.452,234,327,585],[1.398,-.455,179,345,496]]
]
function clamp(a){return Math.min(1,Math.max(0,a))}
function smooth(a){a=clamp(a);return a*a*(3-2*a)}
function mix(a,b,t){return a+(b-a)*t}
function sample(track,t){
 const last=track.length-1
 let k=0
 while(k<last-1&&t>track[k+1][0])k++
 const p0=track[Math.max(0,k-1)],p1=track[k],p2=track[k+1],p3=track[Math.min(last,k+2)]
 const len=p2[0]-p1[0],f=clamp((t-p1[0])/len),g=1-f
 return p1.map((a,i)=>mix(a,p2[i],smooth(f))+f*g*len*(g*(p2[i]-p0[i])/(p2[0]-p0[0])-f*(p3[i]-a)/(p3[0]-p1[0])))
}
const wrist=[[-1.96,0,1590,211,440],[-.73,0,1580,206,470],[-.35,0,1413,245,487],[0,0,1160,311,525],[.4,0,967,359,524],[.72,0,805,383,503],[.9,0,693,399,496],[1.08,0,573,429,480]]
function photoUV([x,y,z]){
 let [,,u,v,s]=sample(wrist,x)
 u+=z*mix(120,30,smooth((x-.1)*1.5))
 v+=s*z
 const digit=z>.41&&x<1.15?0:z>.141?1:z>-.111?2:z>-.345?3:4
 const [u0,u1]=[[.44,.773],[.93,1.105],[.91,1.13],[.905,1.10],[.84,1.03]][digit]
 let weight=smooth((x-u0)/(u1-u0))
 if(digit===0)weight*=smooth((z-.405)/.10)
 if(weight>0){
  let [,mid,px,py,k]=sample(tracks[digit],x)
  const across=digit===0?mid-y:z-mid
  const angle=[.642,.39,.395,.37,.245][digit]
  const d=across*k
  u=mix(u,px+Math.sin(angle)*d,weight)
  v=mix(v,py+Math.cos(angle)*d,weight)
 }
 return [clamp(u/1672),clamp(v/941)]
}
module.exports=photoUV
