import {createServer} from 'node:http'
import app from './dist/server/index.js'
const env=process.env
if(!env.GOOGLE_CLIENT_ID || !env.DATABASE_URL) throw Error('Missing Google or database configuration')
const origin=env.RENDER_EXTERNAL_URL || 'https://'+env.RENDER_EXTERNAL_HOSTNAME
if(!env.RENDER_EXTERNAL_HOSTNAME&&!env.RENDER_EXTERNAL_URL) throw Error('Missing service URL')
createServer(async(req,res)=>{
 try{
 const url=new URL(origin+req.url)
 if(!req.url.startsWith('/')||url.origin!==origin)throw Error()
 const init={method:req.method,headers:req.headers}
 if(!['GET','HEAD'].includes(req.method))Object.assign(init,{body:req,duplex:'half'})
 const response=await app.fetch(new Request(url,init),env)
 res.statusCode=response.status
 for(const [key,value] of response.headers)if(key!=='set-cookie')res.setHeader(key,value)
 const cookies=response.headers.getSetCookie()
 if(cookies.length)res.setHeader('Set-Cookie',cookies)
 res.end(Buffer.from(await response.arrayBuffer()))
 }catch{res.writeHead(500);res.end('Request failed')}
}).listen(Number(env.PORT||10000),'0.0.0.0')
