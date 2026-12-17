const {spawnSync}=require('node:child_process')
const {x,y}=require('../检查/rect.json')
const filter=[
 '[0:v]scale=760:608:flags=lanczos:in_color_matrix=bt709,format=rgb24,pad=1024:1200:'+x+':'+y+':white[clip]',
 '[clip][1:v]overlay=0:0:enable=lt(n\\,297)+gte(n\\,635):format=auto[first]',
 '[first][2:v]overlay=0:0:enable=between(n\\,297\\,489):format=auto[second]',
 '[second][3:v]overlay=0:0:enable=between(n\\,490\\,634):format=auto,scale=out_color_matrix=bt709,format=yuv420p[final]'
].join(';')
const result=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i','../OneKey-刷掌指引.mp4','-i','../检查/frameA.png','-i','../检查/frameB.png','-i','../检查/frameC.png','-filter_complex',filter,'-map','[final]','-c:v','libx264','-threads','5','-crf','14','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-preset','fast','-movflags','+faststart','../OneKey-弹窗演示.mp4'],{stdio:'inherit',windowsHide:true})
process.exitCode=result.status
