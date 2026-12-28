import worker from './dist/server/index.js'
import assert from 'node:assert/strict'
const origin='https://example.com'
let role='Viewer',queries=[]
global.fetch=async(url,{body})=>{
let {query,params}=JSON.parse(body);queries.push(query)
let rows=query.startsWith('SELECT m.')?[{team:'team',items:'[]',access:role}]:query.startsWith('SELECT cs_write')&&params[1]===1?[{rev:'2'}]:[]
return Response.json({rows})}
const call=(path,b={},o=origin)=>worker.fetch(new Request(origin+'/'+path,{method:'POST',headers:{cookie:'__Host-cs=fixture',origin:o,'Content-Type':'application/json'},body:JSON.stringify(b)}),{DATABASE_URL:'postgres://x.example.com/db'})
assert.equal((await call('save',{items:[]})).status,403)
assert.equal((await call('invite')).status,403)
role='Editor'
assert.equal((await call('save',{items:[],rev:0})).status,409)
assert.equal((await call('save',{items:[['App',2,3,100,'2027-01-01']],rev:1})).status,400)
assert.equal((await call('save',{items:[['App',2,1,100,'2027-01-01']],rev:1})).status,200)
assert.equal((await call('team')).status,403)
assert.equal((await call('me',{},'https://other.example')).status,403)
const billing={currency:'USD',budget:900,lines:[['2026-05','AWS','EC2',85]]}
assert.equal((await call('billing',{rev:1,billing})).status,200)
assert.equal((await call('billing',{rev:1,billing:{...billing,currency:'X'}})).status,400)
role='Viewer'
assert.equal((await call('billing',{rev:1,billing})).status,403)
assert.equal((await call('restore',{version:0,rev:1})).status,403)
assert.equal((await call('history')).status,403)
role='Owner'
assert.equal((await call('restore',{version:0,rev:1})).status,200)
assert.equal((await call('restore',{version:0,rev:0})).status,409)
assert.equal((await worker.fetch(new Request(origin+'/health'),{})).status,200)
role='Viewer'
assert.equal((await call('snapshot',{version:1})).status,403)
assert.equal((await call('role',{role:'Editor',id:'test'})).status,403)
role='Owner'
assert.equal((await call('role',{role:'Owner',id:'test'})).status,403)
assert.equal((await call('snapshot',{version:999})).status,404)
