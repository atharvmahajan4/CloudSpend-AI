import worker from './dist/server/index.js'
import assert from 'node:assert/strict'
const origin='https://example.test'
const env={GOOGLE_CLIENT_ID:'1234-test.apps.googleusercontent.com',DATABASE_URL:'postgres://test.invalid/db'}
const get=(path,cookie='')=>worker.fetch(new Request(origin+path,{headers:{cookie}}),env)
const page=await get('/')
const html=await page.text()
assert(html.includes('Welcome back')&&html.includes('id="extra" hidden')&&html.includes('Retry Google sign-in')&&!html.includes('cloudSpend1'))
const nonce=page.headers.get('set-cookie').split(';')[0]
assert(html.includes(nonce.split('=')[1]))
assert.equal((await get('/desk.js')).status,401)
const post=(path,data,cookie=nonce)=>worker.fetch(new Request(origin+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(data)}),env)
assert.equal((await post('/signup',{})).status,403)
assert.equal((await post('/me',{})).status,401)
const alg={name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'}
const pair=await crypto.subtle.generateKey(alg,true,['sign','verify'])
const pub=await crypto.subtle.exportKey('jwk',pair.publicKey)
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
const now=Date.now()/1000
async function issue(extra={}){
 const header=enc({kid:'fixture',alg:'RS256'})
 const body=enc({iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,sub:'id',iat:now,exp:now+300,email_verified:true,nonce:nonce.split('=')[1],...extra})
 const input=header+'.'+body
 const sig=await crypto.subtle.sign(alg,pair.privateKey,Buffer.from(input))
 return input+'.'+Buffer.from(sig).toString('base64url')
}
global.fetch=async(url,opts)=>{
 if(url.includes('googleapis.com'))return Response.json({keys:[{...pub,kid:'fixture',use:'sig'}]})
 const {query}=JSON.parse(opts.body)
 return Response.json({rows:query.startsWith('WITH old')?[{hits:1}]:query.startsWith('SELECT id')?[]:[{person:'fixture'}]})
}
for(const bad of [{aud:'wrong'},{nonce:'wrong'},{exp:now-2},{email_verified:false}]){
 assert.equal((await post('/google',{mode:'login',credential:await issue(bad)})).status,401)
}
for(const mode of ['login','link','new','join']){
 const r=await post('/google',{credential:await issue(),mode,value:'fixture'})
 assert.equal(r.status,200)
 assert.match(r.headers.get('set-cookie'),/__Host-cs=/)
}
assert.equal((await post('/google-check',{nonce:nonce.split('=')[1]})).status,200)
assert.equal((await post('/google-check',{nonce:'wrong'})).status,401)
assert.equal((await post('/google-check',{nonce:'wrong'},'')).status,401)
const reset=await post('/google-check',{restart:true,nonce:'ignored'},'')
const fresh=(await reset.json()).nonce
const header=reset.headers.get('set-cookie')
assert.match(fresh,/^[a-f0-9-]{72}$/)
assert(header.includes('HttpOnly')&&header.includes('Secure')&&header.includes('SameSite=Strict'))
assert.equal((await post('/google-check',{nonce:fresh},header.split(';')[0])).status,200)
const alt=await post('/google-check',{restart:true,partitioned:true},'')
const challenge=alt.headers.get('set-cookie')
assert.match(challenge,/^__Host-csChallenge=.*HttpOnly; Partitioned/)
const altNonce=(await alt.json()).nonce
assert.equal((await post('/google-check',{nonce:altNonce},challenge.split(';')[0])).status,200)
assert.equal((await post('/google-check',{nonce:altNonce},'')).status,401)
assert.equal((await post('/google-check',{nonce:fresh},'')).status,401)
