let keys,expires=0
const decodePart=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
const decodeObject=part=>JSON.parse(new TextDecoder().decode(decodePart(part)))
async function verifyGoogle(token,audience,nonce){
 const parts=token.split('.')
 if(parts.length!==3||!nonce)throw Error()
 const [a,b,c]=parts,h=decodeObject(a)
 if(h.alg!=='RS256'||!h.kid)throw Error()
 if(!keys||Date.now()>expires){
  const response=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(8000)})
  if(!response.ok)throw Error()
  keys=(await response.json()).keys
  expires=Date.now()+1000*Math.min(3600,Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300))
 }
 const jwk=keys.find(k=>k.kid===h.kid&&k.kty==='RSA'&&k.use==='sig')
 if(!jwk)throw Error()
 const alg='RSASSA-PKCS1-v1_5'
 const publicKey=await crypto.subtle.importKey('jwk',jwk,{name:alg,hash:'SHA-256'},false,['verify'])
 if(!await crypto.subtle.verify(alg,publicKey,decodePart(c),new TextEncoder().encode(a+'.'+b)))throw Error()
 const claims=decodeObject(b),now=Date.now()/1000
 if(!['accounts.google.com','https://accounts.google.com'].includes(claims.iss)||claims.aud!==audience||
    !Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60||
    claims.nonce!==nonce||claims.email_verified!==true||typeof claims.sub!=='string'||!claims.sub)throw Error()
 return claims
}
function googlePage(client){
 const nonce=key()
 return new Response(loginHtml.replace('CLIENT_ID_HERE',client).replace('LOGIN_NONCE_HERE',nonce),{headers:{
 'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'strict-origin-when-cross-origin',
 'Cross-Origin-Opener-Policy':'same-origin-allow-popups','X-Frame-Options':'DENY',
 'Set-Cookie':'__Host-google='+nonce+'; Path=/; Max-Age=600; Secure; SameSite=Strict; HttpOnly',
 'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; style-src 'unsafe-inline' https://accounts.google.com/gsi/style; frame-ancestors 'none'; base-uri 'none'"} })
}
async function googleAuth(req,b,sql,client){
 const nonce=req.headers.get('Cookie')?.match(/(?:^|; )__Host-google=([^;]+)/)?.[1]
 let profile
 try{profile=await verifyGoogle(b.credential,client,nonce)}catch{return out({error:'Google verification failed. Refresh and try again.'},401)}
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
 if(!user)return out({error:b.mode==='login'?'Choose Create a new workspace, Link an existing account or Accept a team invitation.':'Check your key or invitation.'},401)
 const res=out({},200,token)
 res.headers.append('Set-Cookie','__Host-google=gone; Path=/; Max-Age=0; Secure; SameSite=Strict; HttpOnly')
 return res
}
