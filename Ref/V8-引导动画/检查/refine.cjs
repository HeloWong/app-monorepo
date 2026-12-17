const fs=require("fs")
const f="../检查/patch.cjs"
let s=fs.readFileSync(f,"utf8")
s=s.replace("1.024,-.102,.061,.052","1.021,-.098,.0585,.0485").replace("smoothstep(.885,.947,x)","smoothstep(.895,.953,x)").replace(".913,.657,.544",".891,.639,.532").replace(".903,.574,.516",".878,.581,.524").replace(".965,.697,.655",".944,.684,.643").replace("smoothstep(.75,.83,nailX+.13","smoothstep(.803,.891,nailX+.16").replace("freeEdge*.93","freeEdge*.84").replace("ridges;","ridges*.55+micro*.098;").replace(".101*gloss+.048",".085*gloss+.039").replace("gauss(band,.109)","gauss(band,.097)").replace("fold*vec3(.096,.121,.101)","fold*vec3(.083,.105,.087)").replace("dist=pow(pow(abs(nailX),2.52)+pow(abs(nailY),2.58),.392);","dist=pow(pow(abs(nailX),2.52)+pow(abs(nailY),2.58),.392)+.005*sin(14.*nailY-7.*nailX)+.003*sin(24.*nailX);")
fs.writeFileSync(f,s)
