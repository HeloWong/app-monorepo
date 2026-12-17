async function createScene(canvas,assets){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true})
 const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 function pipeline(vs,fs,uniforms){
  const p=gl.createProgram()
  for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
   const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s)
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
   gl.attachShader(p,s)
  }
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  const vao=gl.createVertexArray(),u={}
  for(const name of uniforms.split(' '))u[name]=gl.getUniformLocation(p,name)
  const use=()=>{gl.useProgram(p);gl.bindVertexArray(vao)}
  use()
  return {use,u}
 }
 function upload(array,indices,attrs,stride){
  for(let [type,buf] of [[gl.ARRAY_BUFFER,array],[gl.ELEMENT_ARRAY_BUFFER,indices]]){
   gl.bindBuffer(type,gl.createBuffer());gl.bufferData(type,buf,gl.STATIC_DRAW)
  }
  let offset=0
  attrs.forEach((size,i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.SHORT,false,stride,offset);offset+=size*2})
  return ()=>gl.drawElements(gl.TRIANGLES,indices.byteLength/2,gl.UNSIGNED_SHORT,0)
 }
 async function texture(data){
  const img=new Image();img.src=data;await img.decode()
  const tx=gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,tx)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img)
  gl.generateMipmap(gl.TEXTURE_2D)
  const aniso=gl.getExtension('EXT_texture_filter_anisotropic')
  if(aniso && data===assets.badge)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  return ()=>gl.bindTexture(gl.TEXTURE_2D,tx)
 }
 const badge=await texture(assets.badge),skin=await texture(assets.skin)
 gl.activeTexture(gl.TEXTURE1)
 const dorsalMap=await texture(assets.dorsal)
 gl.activeTexture(gl.TEXTURE0)
 const bg=pipeline(`#version 300 es
 out vec2 coords;
 void main(){
   vec2 xy=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
   coords=xy;
   gl_Position=vec4(xy,.999,1.);
 }`,`#version 300 es
 precision highp float;
 in vec2 coords;
 uniform vec2 size,pan,handCenter,dir;
 uniform float tilt,entry;
 out vec4 col;
 void main(){
   vec2 p=coords/size-pan;
   vec2 floorP=(p-vec2(2.,-10.5*sin(tilt)-1.1))/vec2(1.,max(.21,cos(tilt)));
   float r=length(floorP);
   float base=.34*exp(-pow(r/33.,4.))+.23*exp(-pow(r/45.,2.));
   float tight=.52*exp(-pow(r/30.,6.));
   vec2 rel=p-handCenter;
   float longAxis=dot(rel,dir);
   float lat=dot(rel,vec2(-dir.y,dir.x));
   float palm=exp(-pow(abs(lat)/62.,2.)-pow(max(0.,longAxis-10.)/100.,2.));
   vec3 color=mix(vec3(.893,.906,.93),vec3(.982,.986,.993),clamp(.8-.24*dot(coords,coords)+.11*coords.y-.075*coords.x,0.,1.));
   color+=.017*exp(-pow(abs(p.y-22.)/37.,2.));
   color-=vec3(.81,.8,.75)*(base+tight*.67);
   color-=vec3(1.,.95,.87)*(.17*palm*entry*pow(cos(tilt),1.6));
   col=vec4(color,1.);
 }`,'size pan handCenter dir tilt entry')
 const dev=pipeline(assets.vertex.replace('uniform vec2 scale;','uniform vec2 scale,pan;')
 .replace('q.z/193.','q.z/610.').replace('q.xy*scale,-q.z/55.','(q.xy+pan*w)*scale,-q.z/490.'),
 assets.frag.replace('vec3(0,0,193)','vec3(0,0,610)').replace('uniform float brightness,phase;','uniform float brightness,phase,cover;').replace('float glass=.039','float glass=.039').replace('c+=grain*.004;',`
   c+=vec3(.068,.035,.023)*cover*gauss(radius,19.)*(1.-mask);
   c+=grain*.004;`).replace('(.044*mask)','(.017*mask)').replace('1.-.65*f','1.-.42*f'),
 'scale pan rot tint mode brightness phase shape ink logoOpacity site cover')
 const bytes=decode(assets.mesh),end=4+16*new DataView(bytes.buffer).getUint32(0,true)
 const drawDev=upload(bytes.subarray(4,end),bytes.subarray(end),[4,4],16)
 const hand=pipeline(`#version 300 es
 layout(location=0) in vec4 vert;
 layout(location=1) in vec3 n;
 layout(location=2) in vec2 uv;
 layout(location=3) in vec2 texDorsal;
 out vec2 photo;
 uniform vec2 scale,pan;
 uniform vec3 shift;
 uniform mat3 rot;
 out vec3 P,N,W,V;
 out vec2 UV;
 out float occ;
 void main(){
  photo=texDorsal/32000.;
  P=vert.xyz/15500.;occ=vert.w/15500.;
  UV=vec2(uv.x/32000.,1.-uv.y/32000.);
  mat3 basis=mat3(0,1,0,0,0,1,-1,0,0);
  // Keep the open wrist end outside the frame as the camera crosses the diagonal.
  vec3 position=P;
  position.x-=.48*max(0.,-P.x-.36);
  W=basis*(position-vec3(.485,0.,.002))*96.+shift;
  N=basis*(n/15500.);
  vec3 q=rot*W;
  V=transpose(rot)*(vec3(0,0,610)-q);
  float w=1.-q.z/610.;
  gl_Position=vec4((q.xy+pan*w)*scale,-q.z/490.,w);
 }`,`#version 300 es
 precision highp float;
 in vec3 P,N,W,V;
 in vec2 UV;
 in float occ;
 uniform sampler2D skin,referenceMap;
 in vec2 photo;
 uniform float brightness;
 uniform vec3 tint;
 out vec4 result;
 float gauss(float x,float w){return exp(-x*x/(w*w));}
 float noise(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
 void main(){
   vec3 n=normalize(N),v=normalize(V);
   vec3 l=normalize(vec3(-.52,.45,.94));
   vec3 h=normalize(l+v);
   float nv=clamp(dot(n,v),0.,1.);
   float diff=smoothstep(-.91,1.29,dot(n,l));
   float light2=smoothstep(-.15,1.,dot(n,normalize(vec3(.9,-.3,.4))));
   float spec=pow(max(0.,dot(n,h)),19.);
   float grazing=pow(1.-nv,3.);

   // Preserve fine albedo while softening the highlights baked into the skin texture.
   vec3 raw=texture(skin,UV).rgb;
   vec3 scatter=textureLod(skin,UV,1.8).rgb;
   vec3 base=mix(raw,scatter,.35);
   base=mix(base,vec3(.918,.713,.604),.36);

   float x=P.x, z=P.z;
   float atThumb=step(.44,z);
   float right=step(.15,z);
   float little=1.-step(-.366,z);
   vec4 params=atThumb>.5?vec4(1.021,-.098,.0585,.0485):
    right>.5?vec4(1.563,.315,.070,.051):
    little>.5?vec4(1.314,-.45,.058,.042):
    z<-.12?vec4(1.572,-.256,.065,.048):vec4(1.674,.001,.074,.052);
   float nailX=(x-params.x)/params.z;
   float nailY=(mix(z,P.y,atThumb)-params.y)/params.w;
   if(atThumb>.5){nailY+=.245*nailX;nailX-=.148*nailY;}
   else if(z<-.12)nailY+=.18*nailX;
   nailY*=1.+.05*nailX;
   nailX+=mix(.085,-.046,atThumb)*nailY*nailY;
   float dist=pow(pow(abs(nailX),2.52)+pow(abs(nailY),2.43),.404);
   float region=smoothstep(.36,.69,mix(n.z,-n.x,atThumb));
   
   // Align the nail with the distal phalanx in object space. Normal and
   // depth only exclude the back of the thumb; they never cut into the plate.
   float thumbTip=atThumb*smoothstep(.895,.953,x)*smoothstep(.512,.632,z);
   if(atThumb>.5){
     region=smoothstep(.586,.643,z);
     dist=pow(pow(abs(nailX),2.52)+pow(abs(nailY),2.58),.392)+.005*sin(14.*nailY-7.*nailX)+.003*sin(24.*nailX);
   }
   float nail=(1.-smoothstep(.865,1.045,dist))*region;
   float crease=gauss(dist-1.00,.102)*region;
   float joint=atThumb>.5?.81:right>.5?1.215:little>.5?1.06:z<-.12?1.18:1.275;
   float u=x-joint;
   float w=sin(z*25.+x*6.)*.005+sin(z*126.)*.0017;
   float lines=gauss(u-w,.005)+.72*gauss(u-w-.032,.006)+.56*gauss(u-w+.024,.008)+.44*gauss(u-w-.012,.004)+.6*gauss(x-params.x+.13-w,.006);

   // Creases and pigmentation stay in local coordinates through the orbit.
   float dorsal=smoothstep(.47,.95,n.z);

   

   float tip=smoothstep(.64,.86,nailX-.10*nailY*nailY);
   float root=1.-smoothstep(.16,.42,length(vec2(nailX+1.,nailY*.49)));
   vec3 plate=mix(vec3(.922,.682,.615),vec3(.992,.861,.77),tip+.37*root);
   plate+=vec3(.026,.031,.032)*gauss(nailY,.68);
   // Dorsal colour and fine relief are sampled in bind-pose UVs.
   // The library skin remains visible on the edges and palmar surfaces.
   vec4 source=texture(referenceMap,photo);
   vec4 diffuseRef=textureLod(referenceMap,photo,3.65);
   float knuckle=gauss(u,.093)+.6*gauss(x-params.x+.135,.054);
   float nearNail=region*(1.-smoothstep(.90,1.35,dist));
   float thumbZone=smoothstep(.398,.53,z)*(1.-smoothstep(1.11,1.20,x));
   float dorsalFacing=mix(n.z,dot(n,normalize(vec3(-.94,0.,.35))),thumbZone);
   float regionW=smoothstep(.12,.74,dorsalFacing)*smoothstep(.88,.99,source.a)*smoothstep(.55,.94,diffuseRef.a);
   float coverage=regionW*(.88+.12*nearNail);

   // Stop the reference at the thumb web and between the digits.
   float thumbBase=smoothstep(.27,.404,z)*(1.-smoothstep(.65,.81,x));
   float fingerWeb=gauss(x-.994,.105)*max(gauss(z-.178,.115),max(gauss(z+.11,.076),gauss(z+.324,.068)));
   coverage*=1.-max(thumbBase,min(1.,fingerWeb*1.42));
   coverage*=smoothstep(-.56,-.07,x);
   vec3 rawColor=source.rgb;
   vec3 smoothColor=diffuseRef.rgb;
   vec3 localDetail=rawColor-smoothColor;
   vec3 neutral=mix(vec3(.842,.655,.54),vec3(.868,.626,.539),smoothstep(.86,1.54,x));
   vec3 albedo=mix(neutral,smoothColor,.67)+localDetail*1.13;
   albedo=mix(albedo,rawColor+localDetail*.16,nearNail*.91);
   vec3 skinGround=mix(base,neutral,.53);
   // Fine skin grain for the skin beyond the photo edge, anchored on the mesh.
   vec2 plane=vec2(x-.11*z,z);
   vec2 tiled=abs(fract(plane*vec2(1.75,1.9)+.21)-.5);
   vec2 secondary=vec2(.767,.197)+tiled*vec2(.32,.28);
   vec3 micro=texture(referenceMap,secondary).rgb-textureLod(referenceMap,secondary,2.75).rgb;
   vec2 flank=vec2(.793,.188)+vec2(.28,.31)*abs(fract(vec2(x+.24*P.y,P.y-.04*x)*1.93+.42)-.5);
   vec3 sideTex=texture(referenceMap,flank).rgb-textureLod(referenceMap,flank,2.55).rgb;
   micro=mix(sideTex,micro,smoothstep(.29,.84,abs(n.z)));
   skinGround=mix(skinGround,neutral,.26)+micro*1.03;
   skinGround-=vec3(.013,.01,.008)*thumbBase;

   skinGround-=vec3(.019,.034,.029)*lines*dorsal;
   skinGround=mix(skinGround,plate,.53*nail);
   base=mix(skinGround,albedo,coverage);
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
   }
   base+=vec3(.012,.004,.002)*knuckle*dorsal;
   base+=vec3(.008,.010,.009)*gauss(x-.55,.35)*cos((z+.011*sin(7.*x))*32.)*dorsal;
   float photoLum=dot(localDetail,vec3(.27,.57,.16));
   vec3 illumination=vec3(.631,.553,.535)+diff*vec3(.389,.502,.535)+vec3(.10,.118,.141)*light2;
   vec3 col=base*illumination;
   col+=vec3(.043,.042,.041)*spec*(1.0+clamp(photoLum*7.,-.5,.5));
   col+=vec3(.102,.090,.078)*grazing;
   if(atThumb>.5){
     float band=nailY-.22-.085*nailX-.052*nailX*nailX;
     float gloss=gauss(band,.097)*gauss(nailX+.08,.65);
     col+=nail*(.085*gloss+.039*gauss(band,.32)*gauss(nailX,.86)+.047*pow(max(0.,dot(n,h)),32.));
   }else col+=nail*(.028*gauss(nailY+.25,.16)*gauss(nailX,.66)+.066*pow(max(0.,dot(n,h)),36.));
   col+=vec3(.043,.016,.009)*gauss(dot(n,l)+.21,.46)*(1.-nv);
   col*=1.-occ*vec3(.36,.45,.53);
   float bounce=0.;
   for(int i=0;i<10;i++){
    float a=float(i)*.62831853;
    vec3 d=vec3(25.6*cos(a),25.6*sin(a),9.)-W;
    bounce+=max(0.,dot(n,normalize(d)))/(1.+dot(d,d)*.00051);
   }
   col+=brightness*tint*bounce*.053;
   col+=(noise(gl_FragCoord.xy)-.5)*.003;
   result=vec4(col,1.);
 }`,'scale pan rot shift brightness tint referenceMap')
 const drawHand=upload(...assets.hand.map(decode),[4,3,2,2],22)
 const pi=Math.PI
 function ease(t,a,b){const k=Math.min(1,Math.max(0,(t-a)/(b-a)));return k*k*k*(10+k*(-15+6*k))}
 function sweep(t,start,end){
  const u=Math.max(0,Math.min(1,(t-start)/(end-start)))
  return .5-.5*Math.cos(pi*u)
 }
 const wipe=pipeline(`#version 300 es
 void main(){ gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.); }`,
 `#version 300 es
 precision highp float;uniform float fade;out vec4 frag;void main(){frag=vec4(.956,.965,.978,fade);}`,'fade')
 window.render=time=>{
   const t=time>=10.58?time-11:time
   const travel=ease(t,1.15,3.38),orbit=ease(t,3.12,5.86),fall=sweep(t,6.04,7.76)-sweep(t,8.16,9.88)
   const theta=pi*.5*orbit,tilt=1.285*ease(t,3.32,5.8)
   const white=ease(t,3.38,3.92)
   const pulse=.37+.63*(.5+.5*Math.cos(2*pi*(t-.06)/2.00))
   const tint=[.065+.935*white,.46+.54*white,1.]
   const c=Math.cos(tilt),s=Math.sin(tilt),a=Math.cos(theta),b=Math.sin(theta)
   const rot=[a,b*c,-b*s,-b,a*c,-a*s,0,s,c]
   // Logo starts below the center. The orbit moves it to screen right.
   const deviceRot=rot
   const z=98-34*fall, y=-219*(1-travel)
   const zoom=ease(t,1.69,3.47),width=160+148*zoom-47*orbit+20*4*orbit*(1-orbit)
   const scale=[2/width,2/width*canvas.width/canvas.height],pan=[9*orbit,-46*orbit-34*(zoom-orbit)]
   gl.disable(gl.CULL_FACE);gl.disable(gl.DEPTH_TEST);gl.clear(gl.DEPTH_BUFFER_BIT)
   bg.use()
   let u=bg.u
   gl.uniform2fv(u.size,scale);gl.uniform2fv(u.pan,pan);gl.uniform2f(u.dir,-b,a);gl.uniform1f(u.tilt,tilt);gl.uniform1f(u.entry,ease(t,1.25,2.07));gl.uniform2f(u.handCenter,-b*y,a*c*y)
   gl.drawArrays(gl.TRIANGLES,0,3)
   gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE)
   dev.use();badge();u=dev.u
   gl.uniform2fv(u.scale,scale);gl.uniform2fv(u.pan,pan);gl.uniformMatrix3fv(u.rot,false,deviceRot)
   gl.uniform1i(u.shape,1);gl.uniform1i(u.site,1);gl.uniform1i(u.ink,0);gl.uniform1f(u.logoOpacity,.61)
   gl.uniform1i(u.mode,0);gl.uniform1f(u.phase,0);gl.uniform1f(u.brightness,pulse);gl.uniform3fv(u.tint,tint)
   gl.uniform1f(u.cover,travel*(.6+.4*fall));drawDev()
   gl.disable(gl.CULL_FACE)
   hand.use();skin();u=hand.u;gl.uniform1i(u.referenceMap,1)
   gl.uniformMatrix3fv(u.rot,false,rot);gl.uniform2fv(u.scale,scale);gl.uniform2fv(u.pan,pan)
   gl.uniform3f(u.shift,0,y,z);gl.uniform1f(u.brightness,pulse);gl.uniform3fv(u.tint,tint)
   drawHand()
   if(time>10.16){
    const alpha=time<10.58?ease(time,10.16,10.58):1.-ease(time,10.58,11)
    wipe.use()
    gl.disable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
    gl.uniform1f(wipe.u.fade,alpha)
    gl.drawArrays(gl.TRIANGLES,0,3)
    gl.disable(gl.BLEND)
   }
 }
}


