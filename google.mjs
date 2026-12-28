let keys,expires=0
function reject(stage){throw Object.assign(new Error('Sign-in verification'),{stage})}
function decodePart(value){
 const base=value.replace(/-/g,'+').replace(/_/g,'/')
 return Uint8Array.from(atob(base.padEnd(Math.ceil(base.length/4)*4,'=')),c=>c.charCodeAt(0))
}
const decodeObject=part=>JSON.parse(new TextDecoder().decode(decodePart(part)))
async function getKeys(){
 if(keys&&Date.now()<expires)return keys
 try{
  const response=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(8000)})
  if(!response.ok)reject('KEYS')
  const list=(await response.json()).keys
  if(!Array.isArray(list)||!list.length)reject('KEYS')
  keys=list
  expires=Date.now()+1000*Math.min(3600,Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300))
  return keys
 }catch{reject('KEYS')}
}
async function importGoogleKey(jwk){
 try{
 return await crypto.subtle.importKey('jwk',{kty:'RSA',n:jwk.n,e:jwk.e},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify'])
 }catch{reject('IMPORT')}
}
async function verifyGoogle(token,audience,nonce){
 if(!nonce)reject('COOKIE')
 if(typeof token!=='string'||token.split('.').length!==3)reject('TOKEN')
 const [a,b,c]=token.split('.'),h=decodeObject(a)
 if(h.alg!=='RS256'||!h.kid)reject('HEADER')
 const jwk=(await getKeys()).find(k=>k.kid===h.kid&&k.kty==='RSA'&&k.use==='sig')
 if(!jwk){expires=0;reject('KEY_ID')}
 const publicKey=await importGoogleKey(jwk)
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',publicKey,decodePart(c),new TextEncoder().encode(a+'.'+b)))reject('SIGNATURE')
 const claims=decodeObject(b),now=Date.now()/1000
 if(!['accounts.google.com','https://accounts.google.com'].includes(claims.iss)||claims.aud!==audience)reject('CLIENT')
 if(!Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+120)reject('TIME')
 if(claims.nonce!==nonce)reject('NONCE')
 if(claims.email_verified!==true||typeof claims.sub!=='string'||!claims.sub)reject('PROFILE')
 return claims
}
function googleFailure(err){
 const stage=err.stage||'TOKEN'
 console.error('Google sign-in check: '+stage)
 const message=({COOKIE:'Your browser did not return the sign-in cookie.',NONCE:'This login page expired. Reload this tab and choose Google again.',KEYS:'Cannot reach Google signing keys. Please retry shortly.',TIME:'Google sign-in expired. Sign in again.',PROFILE:'Please use a verified Google account.',CLIENT:'Google client configuration mismatch.'})[stage]||'Google sign-in could not be verified. Please try again.'
 return out({error:message+' ['+stage+']'},401)
}
function readNonce(req){
 const cookies=req.headers.get('Cookie')||''
 return cookies.match(/(?:^|;\s*)__Host-google=([^;]+)/)?.[1]||cookies.match(/(?:^|;\s*)__Host-csChallenge=([^;]+)/)?.[1]
}
const signInCookie=nonce=>'__Host-google='+nonce+'; Path=/; Max-Age=600; Secure; SameSite=Strict; HttpOnly'
async function preflight(req,b){
 // A direct navigation may not have stored the initial cookie. Issue a
 // server-generated challenge on a same-origin POST and verify on the next request.
 if(b.restart===true){
  const existing=readNonce(req)
  const nonce=/^[a-f0-9-]{72}$/.test(existing||'')?existing:key()
  const response=out({nonce})
  response.headers.set('Set-Cookie',b.partitioned&&!existing
   ?signInCookie(nonce).replace('__Host-google=', '__Host-csChallenge=')+'; Partitioned'
   :signInCookie(nonce))
  return response
 }
 try{
 if(!readNonce(req)||!b.nonce)reject('COOKIE')
 if(readNonce(req)!==b.nonce)reject('NONCE')
 const list=await getKeys()
 await importGoogleKey(list.find(k=>k.use==='sig'&&k.kty==='RSA'))
 return out({ok:true})
 }catch(e){return googleFailure(e)}
}
function googlePage(client,req){
 const current=readNonce(req)
 const nonce=/^[a-f0-9-]{72}$/.test(current||'')?current:key()
 return new Response(loginHtml.replace('CLIENT_ID_HERE',client).replace('LOGIN_NONCE_HERE',nonce),{headers:{
 'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'strict-origin-when-cross-origin',
 'Cross-Origin-Opener-Policy':'same-origin-allow-popups','X-Frame-Options':'DENY',
 'Set-Cookie':signInCookie(nonce),
 'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; style-src 'unsafe-inline' https://accounts.google.com/gsi/style; frame-ancestors 'none'; base-uri 'none'"} })
}
async function googleAuth(req,b,sql,client){
 const nonce=readNonce(req)
 let profile
 try{profile=await verifyGoogle(b.credential,client,nonce)}catch(e){return googleFailure(e)}
 const token=key(),args=[await hash(token),profile.sub],v=String(b.value||'').trim()
 let q='WITH who AS (SELECT id FROM members WHERE google_sub=$2)'
 if(b.mode!=='login'){
  if(!v||v.length>150)return out({error:'Check your workspace name or key.'},400)
  if(await sql('SELECT id FROM members WHERE google_sub=$1',profile.sub))return out({error:'This Google account is already linked. Select Sign in.'},409)
  if(b.mode==='link'){
   args.push(await hash(v))
   q='WITH who AS (UPDATE members SET google_sub=$2 WHERE secret=$3 AND google_sub IS NULL RETURNING id)'
  }else if(['new','join'].includes(b.mode)){
   args.push(uuid(),String(profile.name||'Member').slice(0,50),await hash(key()))
   if(b.mode==='new'){
    args.push(uuid(),v.slice(0,60))
    q="WITH t AS (INSERT INTO teams(id,title) VALUES($6,$7) RETURNING id), who AS (INSERT INTO members(id,team,label,access,secret,google_sub) SELECT $3,id,$4,'Owner',$5,$2 FROM t RETURNING id)"
   }else{
    args.push(await hash(v))
    q='WITH i AS (DELETE FROM invites WHERE token=$6 AND expires>now() RETURNING team,access), who AS (INSERT INTO members(id,team,label,access,secret,google_sub) SELECT $3,team,$4,access,$5,$2 FROM i RETURNING id)'
   }
  }else return out({error:'Invalid action'},400)
 }
 const user=await sql(q+' INSERT INTO sessions(token,person,google_login) SELECT $1,id,true FROM who RETURNING person',...args)
 if(!user)return out({error:b.mode==='login'?'No workspace is linked to this Google account. Try the Google account you used before. New here? Choose an option below.':'Check your key or invitation.'},401)
 const res=out({},200,token)
 if(!/(?:^|;\s*)__Host-google=/.test(req.headers.get('Cookie')||'')){
  res.headers.set('Set-Cookie',res.headers.get('Set-Cookie')+'; Partitioned')
 }
 res.headers.append('Set-Cookie','__Host-csChallenge=gone; Path=/; Max-Age=0; Secure; SameSite=Strict; HttpOnly; Partitioned')
 res.headers.append('Set-Cookie','__Host-google=gone; Path=/; Max-Age=0; Secure; SameSite=Strict; HttpOnly')
 return res
}
