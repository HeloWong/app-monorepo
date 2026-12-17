const fs=require("fs")
function update(f,pairs){
 let s=fs.readFileSync(f,'utf8')
 for(const [a,b] of pairs){
 if(!s.includes(a))throw Error('missing '+a+' in '+f)
 s=s.replaceAll(a,b)
 }
 fs.writeFileSync(f,s)
}
update('template.html',[['11.62','10.58'],['8.68','8.16'],['8.36','7.96']])
update('test.cjs',[['8.36','7.96'],['10.65','9.6'],['11.8','10.8'],['result[0]>8','Math.abs(result[0]-7.96)<.01'],["await frame(9.6,'C')",`await seek(8.15)
 assert((await read())[3].includes('下移'))
 await seek(8.17)
 assert((await read())[3].includes('抬起'))
 await frame(9.6,'C')`]])
update('compose.cjs',[['698','635'],['697','634'],['520','489'],['521','490']])
update('verify.cjs',[['nb_frames,720','nb_frames,660'],['duration,12','duration,11'],['500,519,588,662,719','466,489,541,600,659'],['485,631','478,600']])
update('../使用说明.md',[['V7 肤质与动作节奏','V8 拇指修正与动作时长'],['60 fps、12 秒','60 fps、11 秒'],['6.04 至 8.28 秒手掌下压，在设备上方悬停 0.40 秒','6.04 至 7.76 秒手掌下压，随后在设备上方悬停 0.40 秒，至第 8.16 秒'],['8.68 至 10.92','8.16 至 9.88'],['第 11.2 秒','第 10.16 秒'],['V7 将本次提供的','V8 沿用之前提供的'],['指甲与腕部，手掌侧缘等区域由基础肤质和细纹补足。','其余四指的指甲与腕部，手掌侧缘等区域由基础肤质和细纹补足。拇指末端单独处理，使用三维模型局部坐标定义甲面、甲缘及甲床的色泽，避免原照片中的指甲与模型错位叠加。']])
