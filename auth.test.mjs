import worker from './dist/server/index.js'
import assert from 'node:assert/strict'
const origin='https://test.invalid'
const calls=[]
let limited=false
global.fetch=async (_,opts)=>{
 const q=JSON.parse(opts.body)
 calls.push(q)
 return Response.json({rows:q.query.startsWith('WITH old')?[{hits:limited?'21':'1'}]:[{person:'test'}]})
}
const post=(path,data)=>worker.fetch(new Request(origin+'/'+path,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(data)}),{DATABASE_URL:'postgres://test.invalid/db'})
for(const path of ['signup','join','login','recover']){
 const r=await post(path,{org:'Example',name:'Sample',code:'fixture'})
 assert.equal(r.status,200)
 const result=await r.json()
 assert.match(r.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/)
 if(path!=='login'){
  assert.notEqual(result.secret,result.recovery)
  assert.equal(result.recovery.length,72)
  assert(!JSON.stringify(calls).includes(result.secret))
 }else assert.deepEqual(result,{})
}
assert.equal((await post('me',{})).status,401)
assert.equal((await post('signup',{name:'a'.repeat(5000)})).status,413)
limited=true
assert.equal((await post('login',{code:'fixture'})).status,429)
if(process.argv.includes('--queries'))console.log(JSON.stringify([calls[0],calls[1],calls[3],calls[5],calls[7]].map(c=>c.query)))
