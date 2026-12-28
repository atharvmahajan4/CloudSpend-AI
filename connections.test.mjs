import worker from './dist/server/index.js'
import assert from 'node:assert/strict'
const env={DATABASE_URL:'https://example.invalid'}
const origin='https://example.test'
let purpose='billing',role='Viewer'
global.fetch=async(url,opts)=>{
 if(url.startsWith('https://api.frankfurter.dev/'))return Response.json({base:'USD',quote:'INR',rate:80,date:'2026-01-01'})
 const {query}=JSON.parse(opts.body)
 const row=query.startsWith('SELECT m.')?{team:'alpha',access:role}:query.startsWith('SELECT c.purpose')?{purpose,team:'alpha'}:query.startsWith('UPDATE cs_connections')?{purpose}:null
 return Response.json({rows:row?[row]:[]})
}
const post=(p,data,headers={origin,cookie:'__Host-cs=x'})=>worker.fetch(new Request(origin+'/'+p,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(data)}),env)
const auth={Authorization:'Bearer '+'a'.repeat(72)}
const upload={action:'stage',billing:{currency:'INR',lines:[['2026-02','AWS','S3',44]]}}
assert.equal((await post('connector',upload,{})).status,401)
assert.equal((await post('connector',upload,auth)).status,200)
purpose='alerts'
assert.equal((await post('connector',upload,auth)).status,403)
assert.equal((await post('connection',{action:'create',purpose:'alerts'})).status,403)
assert.equal((await post('assistant',{query:'test',evidence:''})).status,403)
assert.equal((await worker.fetch(new Request(origin+'/rates?base=FAKE&quote=INR'),env)).status,400)
assert.equal((await (await worker.fetch(new Request(origin+'/rates?base=USD&quote=INR'),env)).json()).rate,80)
