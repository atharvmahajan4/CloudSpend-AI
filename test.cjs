const assert=require('node:assert/strict')
const src=require('fs').readFileSync('dist/index.html','utf8').split('<script>').pop().split('const sample')[0]
eval(src+`
const row=parse(head+'\\nGitHub,10,6,200.50,2027-01-01')[0]
assert.equal(cost(row),2005)
assert.equal(save(row),802)
for(const bad of ['A,2,3,50,2027-01-01','B,2,1,-1,2027-01-01','A,2,1,50,2027-02-30','=A,2,1,20,2027-01-01'])assert.throws(()=>parse(head+'\\n'+bad))
`)
