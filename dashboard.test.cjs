const fs=require('node:fs'),assert=require('node:assert/strict')
const desk=fs.readFileSync('dist/desk.js','utf8')
const utils=fs.readFileSync('dist/index.html','utf8').split('<script>').pop().split('const sample')[0]
const rows=[['Zoom',60,25,700],['Slack',100,60,600],['Microsoft 365',100,65,500],['Notion',50,30,800],['GitHub',80,50,400]]
const {licenseAnswer,workbook}=new Function('rows',utils+desk.slice(desk.indexOf('function navIcon'))+';return {licenseAnswer,workbook}')(rows)
const plan=licenseAnswer('Save 20%')
for(const expected of ['₹44,800','₹44,900','₹1,79,100','34 inactive seats'])assert.ok(plan.includes(expected))
assert.ok(licenseAnswer('Save 80%').includes('Shortfall'))
assert.ok(licenseAnswer('savings').includes('₹94,000'))
if(process.argv[2])workbook([['Summary',[['Name','Amount'],['A & B',123]]],['Detail',[['=1+1']]]]).arrayBuffer().then(b=>fs.writeFileSync(process.argv[2],Buffer.from(b)))
