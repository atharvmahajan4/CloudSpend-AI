const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('')
const uuid=()=>crypto.randomUUID()
const key=()=>uuid()+uuid()
const out=(x,status=200,cookie='')=>Response.json(x,{status,headers:{'Cache-Control':'no-store',...(cookie?{'Set-Cookie':'__Host-cs='+cookie+'; Path=/; Max-Age='+(cookie==='gone'?0:43200)+'; HttpOnly; Secure; SameSite=Strict'}:{})}})
export default {async fetch(req,env){
const url=new URL(req.url),p=url.pathname
if(p==='/health'&&req.method==='GET')return out({service:'cloudspend',status:'ok'})
const client=env.GOOGLE_CLIENT_ID
if(client&&!/^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(client))return out({error:'Google configuration error'},503)
try{
const sql=async(query,...params)=>{
const conn=env.DATABASE_URL
const res=await fetch('https://'+new URL(conn).hostname+'/sql',{signal:AbortSignal.timeout(12000),method:'POST',headers:{'Neon-Connection-String':conn,'Content-Type':'application/json','Neon-Raw-Text-Output':'true','Neon-Array-Mode':'false'},body:JSON.stringify({query,params})})
if(!res.ok)throw Error('db')
return (await res.json()).rows[0]}
const getSession=async()=>hash(req.headers.get('Cookie')?.match(/(?:^|; )__Host-cs=([^;]+)/)?.[1]||'')
if(client){
 if(p==='/'||p==='/finance.js'||p==='/desk.js'||p==='/ui.css'){
  const signed=req.headers.get('Cookie')?.includes('__Host-cs=')&&await sql('SELECT person FROM sessions WHERE token=$1 AND google_login AND expires>now()',await getSession())
  if(!signed)return p==='/'?googlePage(client,req):out({error:'Sign in with Google'},401)
 }else if(['/signup','/join','/login','/recover','/backup-key'].includes(p))return out({error:'Use Google sign-in'},403)
}
if(p==='/finance.js'||p==='/desk.js')return new Response(p==='/finance.js'?finance:deskJS,{headers:{'Content-Type':'text/javascript;charset=utf-8','Cache-Control':'no-store'}})
if(p==='/'||p==='/ui.css')return new Response(p==='/'?(client?html.replace('<html ','<html data-hosted="true" '):html):css,{headers:{'Content-Type':p==='/'?'text/html;charset=utf-8':'text/css','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()', 'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'self'" ,'Cache-Control':'no-store'}})
if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json')return out({error:'Invalid request'},403)

const max=['/save','/billing'].includes(p)?1500000:p==='/google'?12000:4096
if(Number(req.headers.get('Content-Length'))>max)return out({error:'Payload too large'},413)
let body=''
const reader=req.body?.getReader(),decoder=new TextDecoder()
if(reader){
 let length=0
 while(true){
   const part=await reader.read()
   if(part.done)break
   length+=part.value.byteLength
   if(length>max){await reader.cancel();return out({error:'Payload too large'},413)}
   body+=decoder.decode(part.value,{stream:true})
 }
 body+=decoder.decode()
}
if(body.length>1500000)return out({error:'File too large'},413)
let b
try{b=JSON.parse(body)}catch{return out({error:'Expected JSON'},400)}
if(!b||typeof b!=='object'||Array.isArray(b))return out({error:'Expected object'},400)
const sid=await hash(req.headers.get('Cookie')?.match(/(?:^|; )__Host-cs=([^;]+)/)?.[1]||'')
if(p==='/google-check'&&client)return preflight(req,b)
if(p==='/logout'){await sql('DELETE FROM sessions WHERE token=$1',sid);return out({},200,'gone')}
if(p==='/google'&&!client)return out({error:'Google sign-in disabled'},404)
if(['/signup','/join','/login','/recover','/google'].includes(p)){
 const name=String(b.name||'').trim(),org=String(b.org||'').trim()
 const fresh=p==='/signup'||p==='/join'
 if(fresh&&(!name||name.length>50))return out({error:'Enter your name'},400)
 if(p==='/signup'&&(!org||org.length>60))return out({error:'Enter company name'},400)
 const bucket=await hash((req.headers.get('CF-Connecting-IP')||'private')+p)
 const rate=await sql(`WITH old AS (DELETE FROM login_limits WHERE until_at<now()-interval '1 hour' AND bucket<>$1),
   expired AS (DELETE FROM sessions WHERE expires<now()),codes AS (DELETE FROM invites WHERE expires<now())
   INSERT INTO login_limits VALUES($1,now()+interval '10 minutes',1)
   ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN login_limits.until_at<now() THEN 1 ELSE login_limits.hits+1 END,
   until_at=CASE WHEN login_limits.until_at<now() THEN now()+interval '10 minutes' ELSE login_limits.until_at END RETURNING hits`,bucket)
 if(+rate.hits>20)return out({error:'Too many attempts. Try again in 10 minutes.'},429)
 if(p==='/google')return await googleAuth(req,b,sql,client)
 const secret=key(),recovery=key(),token=key()
 const args=[await hash(token),await hash(String(b.code||'').trim())]
 let op='SELECT id FROM members WHERE secret=$2'
 if(fresh){
  args[1]=uuid()
  args.push(name,await hash(secret),await hash(recovery))
  if(p==='/signup'){
   args.push(uuid(),org)
   op=`WITH t AS (INSERT INTO teams(id,title) VALUES($6,$7) RETURNING id), who AS (INSERT INTO members(id,team,label,access,secret,recovery_hash) SELECT $2,id,$3,'Owner',$4,$5 FROM t RETURNING id`
  }else{
   args.push(await hash(String(b.code||'').trim()))
   op=`WITH i AS (DELETE FROM invites WHERE token=$6 AND expires>now() RETURNING team,access), who AS (INSERT INTO members(id,team,label,access,secret,recovery_hash) SELECT $2,team,$3,access,$4,$5 FROM i RETURNING id`
  }
 }else if(p==='/recover'){
   args.push(await hash(secret),await hash(recovery))
   op='UPDATE members SET secret=$3,recovery_hash=$4 WHERE recovery_hash=$2 RETURNING id'
 }
 const extra=p==='/recover'?', revoked AS (DELETE FROM sessions WHERE person IN (SELECT id FROM who))':''
 const statement=fresh?op+')':'WITH who AS ('+op+')'
 const result=await sql(statement+extra+' INSERT INTO sessions(token,person) SELECT $1,id FROM who RETURNING person',...args)
 if(!result)return out({error:'Invalid key or expired invitation'},401)
 return out(p==='/login'?{}:{secret,recovery},200,token)
}
if(!req.headers.get('Cookie')?.includes('__Host-cs='))return out({error:'Please sign in'},401)
const u=await sql('SELECT m.id,m.team,m.label,m.access,t.title,t.rev,t.items,t.billing,s.google_login FROM sessions s JOIN members m ON s.person=m.id JOIN teams t ON t.id=m.team WHERE s.token=$1 AND expires>now()',sid)
if(!u||(client&&![true,'t','true'].includes(u.google_login)))return out({error:'Please sign in again'},401)
if(p==='/me')return out({...u,googleMode:!!client,billing:typeof u.billing==='string'?JSON.parse(u.billing):u.billing,items:typeof u.items==='string'?JSON.parse(u.items):u.items})
if(p==='/backup-key'){
 const backup=key()
 const r=await sql('UPDATE members SET recovery_hash=$1 WHERE id=$2 AND secret=$3 RETURNING id',await hash(backup),u.id,await hash(String(b.code||'').trim()))
 return r?out({backup}):out({error:'Incorrect login key'},403)
}
if(p==='/logout-all'){await sql('DELETE FROM sessions WHERE person=$1',u.id);return out({},200,'gone')}
const write=async(action,value)=>{
 if(!/^\d{1,9}$/.test(String(b.rev)))return out({error:'Invalid revision'},400)
 const a=await sql('SELECT cs_write($1,$2,$3,$4::jsonb) AS rev',sid,b.rev,action,JSON.stringify(value))
 return a?.rev!=null?out(a):out({error:'Workspace or access changed. Reload before saving.'},409)
}
if(p==='/billing'&&u.access!=='Viewer'){
 let data
 try{data=cleanBilling(b.billing)}catch{return out({error:'Invalid billing data'},400)}
 return await write('billing',data)
}
if(p==='/save'&&u.access!=='Viewer'){
if(!Array.isArray(b.items)||b.items.length>20000||b.items.some(r=>!Array.isArray(r)||r.length!==5||typeof r[0]!=='string'||typeof r[4]!=='string'||r.slice(1,4).some(n=>typeof n!=='number')||!Number.isInteger(r[1])||!Number.isInteger(r[2])))return out({error:'Invalid rows'},400)
try{b.items=b.items.map(r=>valid(r.map(String)))}catch{return out({error:'Invalid subscription'},400)}
return await write('licenses',b.items)
}
if(u.access==='Owner'){
if(p==='/history')return out(await sql(`SELECT coalesce(json_agg(json_build_object('rev',rev,'actor',actor,'at',saved_at,'operation',operation,'apps',jsonb_array_length(items),'charges',jsonb_array_length(billing->'lines')) ORDER BY rev DESC),'[]')::text AS history FROM team_history WHERE team=$1`,u.team))
if(p==='/restore'&&Number.isInteger(b.version))return await write('restore',{rev:b.version})
if(p==='/cancel-invites'){await sql('DELETE FROM invites WHERE team=$1',u.team);return out({})}
if(p==='/team')return out(await sql("SELECT json_agg(json_build_object('id',id,'name',label,'role',access))::text AS people,(SELECT coalesce(json_agg(json_build_object('role',access,'expiry',expires)),'[]')::text FROM invites WHERE team=$1 AND expires>now()) AS pending FROM members WHERE team=$1",u.team))
if(p==='/role'&&['Viewer','Editor'].includes(b.role)){
 const changed=await sql("UPDATE members SET access=$3 WHERE team=$1 AND id=$2 AND access<>'Owner' RETURNING id",u.team,b.id,b.role)
 return changed?out({ok:true}):out({error:'Member not found'},404)
}
if(p==='/snapshot'&&Number.isInteger(b.version)){
 const snapshot=await sql('SELECT items::text AS items,billing::text AS billing FROM team_history WHERE team=$1 AND rev=$2',u.team,b.version)
 return snapshot?out(snapshot):out({error:'Snapshot unavailable'},404)
}
if(p==='/invite'){let code=key();await sql('INSERT INTO invites(token,team,access) VALUES($1,$2,$3)',await hash(code),u.team,b.role==='Editor'?'Editor':'Viewer');return out({code})}
if(p==='/remove'){await sql("DELETE FROM members WHERE team=$1 AND id=$2 AND access<>'Owner'",u.team,b.id);return out({})}
}
return out({error:'Permission denied'},403)
}catch{return out({error:'Service unavailable. Retry shortly.'},503)}
}}
