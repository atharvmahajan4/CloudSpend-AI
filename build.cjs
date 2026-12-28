const fs=require('fs'),read=f=>fs.readFileSync(f,'utf8')
const html=read('dist/index.html').replace('</html>',read('accounts.html')+'</html>')
fs.writeFileSync('dist/server/index.js','const html='+JSON.stringify(html)+',css='+JSON.stringify(read('dist/ui.css'))+';\n'+html.slice(html.indexOf('function valid('),html.indexOf('function parse('))+read('worker.mjs'))
