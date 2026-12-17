const fs=require('fs')
const old=fs.readFileSync('../../V7-肤质与节奏/源文件/scene.js','utf8')
const scene=old.replace("vec4(1.013,-.075,.071,.056)","vec4(1.021,-.098,.0585,.0485)")
.replace("if(atThumb>.5)nailY+=.29*nailX;","if(atThumb>.5){nailY+=.245*nailX;nailX-=.148*nailY;}")
.replace("nailX+=.085*nailY*nailY;","nailX+=mix(.085,-.046,atThumb)*nailY*nailY;")
.replace('float nail=(1.',`
   // Align the nail with the distal phalanx in object space. Normal and
   // depth only exclude the back of the thumb; they never cut into the plate.
   float thumbTip=atThumb*smoothstep(.895,.953,x)*smoothstep(.512,.632,z);
   if(atThumb>.5){
     region=smoothstep(.586,.643,z);
     dist=pow(pow(abs(nailX),2.52)+pow(abs(nailY),2.58),.392)+.005*sin(14.*nailY-7.*nailX)+.003*sin(24.*nailX);
   }
   float nail=(1.`)
.replace('base=mix(skinGround,albedo,coverage);',`base=mix(skinGround,albedo,coverage);
   // Remove the entire baked thumbnail before shading the modeled nail.
   vec3 thumbSkin=vec3(.891,.639,.532)+micro*.84;
   thumbSkin+=vec3(.028,.038,.038)*gauss(P.y+.149,.046);
   thumbSkin+=vec3(.01,-.017,-.012)*gauss(dist-1.,.24);
   base=mix(base,thumbSkin,thumbTip);
   if(atThumb>.5){
     float edge=1.-smoothstep(.965,1.032,dist);
     float freeEdge=smoothstep(.803,.891,nailX+.16*nailY*nailY);
     float rootMoon=1.-smoothstep(-.86,-.61,nailX-.43*nailY*nailY);
     float ridges=sin(76.*nailY+sin(9.*nailY)+nailX)*.004+sin(46.*nailY+.6*nailX)*.004;
     vec3 bed=mix(vec3(.878,.581,.524),vec3(.944,.684,.643),gauss(nailY,.94));
     bed+=vec3(.009,.064,.065)*rootMoon;
     bed+=vec3(.014,.024,.022)*gauss(nailX+.45,.38);
     bed=mix(bed,vec3(.975,.848,.738),freeEdge*.84);
     bed+=ridges*.55+micro*.098;
     float fold=gauss(dist-1.025,.052)*(1.-.58*freeEdge);
     float roll=gauss(dist-1.115,.063);
     base+=region*(roll*vec3(.032,.026,.022)-fold*vec3(.083,.105,.087));
     nail=edge*region;
     base=mix(base,bed,nail);
   }`)
.replace("col+=nail*(",`if(atThumb>.5){
     float band=nailY-.22-.085*nailX-.052*nailX*nailX;
     float gloss=gauss(band,.097)*gauss(nailX+.08,.65);
     col+=nail*(.085*gloss+.039*gauss(band,.32)*gauss(nailX,.86)+.047*pow(max(0.,dot(n,h)),32.));
   }else col+=nail*(`)
.replace('time>=11.62?time-12','time>=10.58?time-11')
.replace('6.04,8.28','6.04,7.76').replace('8.68,10.92','8.16,9.88')
.replaceAll('11.20','10.16').replaceAll('11.62','10.58').replace('10.58,12)','10.58,11)')
fs.writeFileSync('scene.js',scene)
