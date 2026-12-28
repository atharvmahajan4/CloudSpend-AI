const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('')
const uuid=()=>crypto.randomUUID()
const key=()=>uuid()+uuid()
const out=(x,status=200,cookie='')=>Response.json(x,{status,headers:{'Cache-Control':'no-store',...(cookie?{'Set-Cookie':'__Host-cs='+cookie+'; Path=/; Max-Age='+(cookie==='gone'?0:43200)+'; HttpOnly; Secure; SameSite=Strict'}:{})}})
export default {async fetch(req,env){
const url=new URL(req.url),p=url.pathname
if(p==='/finance.js'||p==='/desk.js')return new Response(p==='/finance.js'?finance:deskJS,{headers:{'Content-Type':'text/javascript;charset=utf-8','Cache-Control':'no-store'}})
if(p==='/'||p==='/ui.css')return new Response(p==='/'?html:css,{headers:{'Content-Type':p==='/'?'text/html;charset=utf-8':'text/css','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}})
if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json')return out({error:'Invalid request'},403)
try{
const sql=async(query,...params)=>{
const conn=env.DATABASE_URL
const res=await fetch('https://'+new URL(conn).hostname+'/sql',{method:'POST',headers:{'Neon-Connection-String':conn,'Content-Type':'application/json','Neon-Raw-Text-Output':'true','Neon-Array-Mode':'false'},body:JSON.stringify({query,params})})
if(!res.ok)throw Error('db')
return (await res.json()).rows[0]}
const body=await req.text()
if(body.length>1500000)return out({error:'File too large'},413)
const b=JSON.parse(body),sid=await hash(req.headers.get('Cookie')?.match(/(?:^|; )__Host-cs=([^;]+)/)?.[1]||'')
if(p==='/logout'){await sql('DELETE FROM sessions WHERE token=$1',sid);return out({},200,'gone')}
if(['/signup','/join','/login'].includes(p)){
const name=String(b.name||'').trim(),org=String(b.org||'').trim(),secret=key(),token=key(),person=uuid()
if(p!='/login'&&(!name||name.length>50))return out({error:'Enter your name'},400)
let user
if(p==='/signup'){
if(!org||org.length>60)return out({error:'Enter company name'},400)
user=await sql("WITH t AS (INSERT INTO teams(id,title) VALUES($1,$2) RETURNING id) INSERT INTO members SELECT $3,id,$4,'Owner',$5 FROM t RETURNING id",uuid(),org,person,name,await hash(secret))
}else if(p==='/join')user=await sql('WITH i AS (DELETE FROM invites WHERE token=$1 AND expires>now() RETURNING team,access) INSERT INTO members SELECT $2,team,$3,access,$4 FROM i RETURNING id',await hash(b.code),person,name,await hash(secret))
else user=await sql('SELECT id FROM members WHERE secret=$1',await hash(b.code))
if(!user)return out({error:'Invalid key or expired invitation'},401)
await sql('INSERT INTO sessions(token,person) VALUES($1,$2)',await hash(token),user.id)
return out({secret:p==='/login'?null:secret},200,token)
}
const u=await sql('SELECT m.id,m.team,m.label,m.access,t.title,t.rev,t.items,t.billing FROM sessions s JOIN members m ON s.person=m.id JOIN teams t ON t.id=m.team WHERE s.token=$1 AND expires>now()',sid)
if(!u)return out({error:'Please sign in again'},401)
if(p==='/me')return out({...u,billing:typeof u.billing==='string'?JSON.parse(u.billing):u.billing,items:typeof u.items==='string'?JSON.parse(u.items):u.items})
if(p==='/billing'&&u.access!=='Viewer'){
 let data
 try{data=cleanBilling(b.billing)}catch{return out({error:'Invalid billing data'},400)}
 const a=await sql('UPDATE teams SET billing=$1::jsonb,rev=rev+1 WHERE id=$2 AND rev=$3 RETURNING rev',JSON.stringify(data),u.team,b.rev)
 return a?out(a):out({error:'Workspace changed. Reload before saving.'},409)
}
if(p==='/save'&&u.access!=='Viewer'){
if(!Array.isArray(b.items)||b.items.length>20000||b.items.some(r=>!Array.isArray(r)||r.length!==5||typeof r[0]!=='string'||typeof r[4]!=='string'||r.slice(1,4).some(n=>typeof n!=='number')||!Number.isInteger(r[1])||!Number.isInteger(r[2])))return out({error:'Invalid rows'},400)
try{b.items=b.items.map(r=>valid(r.map(String)))}catch{return out({error:'Invalid subscription'},400)}
let a=await sql('UPDATE teams SET items=$1::jsonb,rev=rev+1 WHERE id=$2 AND rev=$3 RETURNING rev',JSON.stringify(b.items),u.team,b.rev)
return a?out(a):out({error:'Workspace changed. Refresh before editing.'},409)
}
if(u.access==='Owner'){
if(p==='/team')return out(await sql("SELECT json_agg(json_build_object('id',id,'name',label,'role',access))::text AS people FROM members WHERE team=$1",u.team))
if(p==='/invite'){let code=key();await sql('INSERT INTO invites(token,team,access) VALUES($1,$2,$3)',await hash(code),u.team,b.role==='Editor'?'Editor':'Viewer');return out({code})}
if(p==='/remove'){await sql("DELETE FROM members WHERE team=$1 AND id=$2 AND access<>'Owner'",u.team,b.id);return out({})}
}
return out({error:'Permission denied'},403)
}catch{return out({error:'Service unavailable. Retry shortly.'},503)}
}}
