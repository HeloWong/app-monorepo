const fs=require('fs')
const html=fs.readFileSync('template.html','utf8').replace('<!--brand-->',fs.readFileSync('brand.svg','utf8').replace('<svg ','<svg role="img" aria-label="OneKey" ')).replace('<!--mp4-->','data:video/mp4;base64,'+fs.readFileSync('../OneKey-刷掌指引.mp4').toString('base64'))
fs.writeFileSync('../OneKey-掌静脉验证.html',html)
