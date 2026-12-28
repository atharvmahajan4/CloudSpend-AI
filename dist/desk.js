let ledger=JSON.parse(localStorage.csLedger||'null')||{currency:'INR',budget:0,lines:[]}
let experimenting=false,chosen='',provider='',previewBill=null
const cloudUser=()=>typeof me==='undefined'?null:me
const billData=()=>experimenting?example:ledger
const example={currency:'USD',budget:850,lines:['01','02','03','04','05','06'].flatMap((m,i)=>[
  ['2026-'+m,'AWS','EC2',[310,320,308,340,365,520][i]],
  ['2026-'+m,'AWS','S3',[95,99,100,105,115,126][i]],
  ['2026-'+m,'Azure','SQL Database',[240,250,250,259,248,260][i]]])}
const el=id=>document.getElementById(id)
const csvFile=(name,str)=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([str],{type:'text/csv'}));a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
const serial=lines=>['month,provider,service,cost',...lines.map(row=>row.join(','))].join('\r\n')
async function storeBills(data){
 const user=cloudUser()
 if(user){
   if(busy)throw Error('Another save is in progress.')
   busy=true
   try{user.rev=(await api('billing',{billing:data,rev:user.rev})).rev}finally{busy=false}
 }else localStorage.csLedger=JSON.stringify(data)
 ledger=data;experimenting=false;chosen='';provider='';render()
}
function cloudView(){
 if(!cloudUser())mode.textContent=experimenting?'Sample billing data':'Local billing'
 const b=billData(),fmt=x=>x==null?'—':new Intl.NumberFormat('en-IN',{style:'currency',currency:b.currency,maximumFractionDigits:2}).format(x)
 const providers=[...new Set(b.lines.map(r=>r[1]))]
 const lines=b.lines.filter(r=>!provider||r[1]===provider)
 const {months,values,latest,change,forecast,n,spikes}=analyzeBills(lines)
 const current=values.at(-1),max=Math.max(1,...values.map(Math.abs))
 if(!months.includes(chosen))chosen=latest
 const details=lines.filter(r=>r[0]===chosen).sort((a,b)=>b[3]-a[3])
 const budget=provider?0:b.budget
 const viewer=cloudUser()?.access==='Viewer'
 const alertText=budget&&current!=null?(current>budget?'Over budget by '+fmt(current-budget):fmt(budget-current)+' remaining'):''
 const bars=months.slice(-12).map(m=>{
 const val=values[months.indexOf(m)]
 return '<button class="column '+(chosen===m?'selected':'')+'" onclick="chosen=\''+m+'\';cloudView()" title="'+fmt(val)+'"><span>'+fmt(val)+'</span><div style="height:'+Math.max(2,Math.abs(val)*125/max)+'px;background:'+(val<0?'#d8584f':'')+'"></div>'+m+'</button>'}).join('')
 el('desk').innerHTML=`<div class="row"><div><h1>Cloud costs</h1><p>${experimenting?'Sample billing data · Preview only':cloudUser()?'Team billing data':'Browser billing data'} · ${b.currency}</p></div>
 <div class="row tools">${viewer?'':'<button class=blue onclick="openBills()">Import bills</button>'}
 <button onclick="experimenting=!experimenting;chosen=provider='';cloudView()">${experimenting?'Exit sample':'View sample'}</button>
 <button onclick="csvFile('cloud-'+billData().currency,serial(billData().lines))">Export CSV</button><button onclick="print()">Print / PDF</button></div></div>
 <section class="row"><label>Provider <select id="filterProvider"><option value="">All providers</option>${providers.map((v,i)=>'<option value="'+i+'" '+(provider===v?'selected':'')+'>'+esc(v)+'</option>').join('')}</select></label>
 <span>Monthly budget · ${b.budget?fmt(b.budget):'Unset'} ${!viewer&&!experimenting?'<button onclick="editLimit()">Edit budget</button>':''}</span></section>
 ${!months.length?'<article><h2>Start with a monthly bill</h2><p>Import aggregated service costs or explore the sample. Your license subscriptions stay separate.</p></article>':`
 <div class="grid"><article class=blue>Latest import · ${latest}<b>${fmt(current)}</b><p>${change===null?'No comparable prior month':change.toFixed(1)+'% vs prior month'}</p></article>
 <article>Next month estimate<b>${fmt(forecast)}</b><p>${forecast===null?'Needs 3 consecutive months':'Linear trend over '+n+' consecutive months'}</p></article>
 <article>Service increases ≥25%<b>${spikes.length}</b><p>${spikes.length?spikes.map(r=>esc(r[2])).join(', '):'Compared with positive prior-month charges'}</p></article></div>
 ${alertText?'<article class="row"><strong>'+alertText+'</strong><span>'+Math.round(current/budget*100)+'% of budget used</span></article>':''}
 <section><div class=row><h2>Monthly spend</h2><small>Choose a month to inspect services · Up to 12 months</small></div><div class=hist>${bars}</div></section>
 <section><div class=row><h2>Service breakdown · ${fmt(values[months.indexOf(chosen)])}</h2><select id=monthPick>${months.map(m=>'<option '+(m===chosen?'selected':'')+'>'+m+'</option>').join('')}</select></div><div style="overflow:auto"><table><thead><tr><th>Service</th><th>Provider</th><th>Cost</th></tr></thead><tbody>${details.map(r=>'<tr><td>'+esc(r[2])+'</td><td>'+esc(r[1])+'</td><td>'+fmt(r[3])+'</td></tr>').join('')}</tbody></table></div></section>`}
 <p>Uses imported amounts only. Include complete months for forecasts. Red bars indicate net credits. Budget applies across all providers.</p>`
 el('filterProvider').onchange=e=>{provider=providers[e.target.value]||'';cloudView()}
 if(el('monthPick'))el('monthPick').onchange=e=>{chosen=e.target.value;cloudView()}
}
function editLimit(){
 let v=prompt('Monthly budget in '+ledger.currency+' (0 disables)',ledger.budget)
 if(v===null)return
 try{storeBills(cleanBilling({...ledger,budget:Number(v)})).catch(e=>alert(e.message))}catch(e){alert(e.message)}
}
function openBills(){
 billDialog.innerHTML=`<h2>Import cloud charges</h2><p>Use one row per month, provider and service. Select the currency used by all rows. This replaces billing history only. Switching currency clears the budget.</p>
 <button onclick="csvFile('billing-template',serial(example.lines.slice(0,3)))">Download sample CSV</button>
 <label>Currency <select id=unit>${['INR','USD','EUR','GBP'].map(c=>'<option '+(ledger.currency===c?'selected':'')+'>'+c+'</option>').join('')}</select></label>
 <input id=sourceFile type=file accept=".csv"><p id=inspect></p><div class=row><button onclick="billDialog.close()">Cancel</button><button class=blue id=applyBill disabled>Replace billing history</button></div>`
 billDialog.showModal()
 const preview=async()=>{
 applyBill.disabled=true
 try{const f=sourceFile.files[0];if(!f||f.size>500000)throw Error('Select a CSV under 500 KB.')
 previewBill=readBills(await f.text(),unit.value)
 if(ledger.currency===unit.value)previewBill.budget=ledger.budget
 const a=analyzeBills(previewBill.lines)
 inspect.textContent=previewBill.lines.length+' rows · '+a.months.length+' months · '+a.latest+' total '+unit.value+' '+a.values.at(-1).toFixed(2)
 applyBill.disabled=false}catch(e){inspect.textContent=e.message}}
 sourceFile.onchange=unit.onchange=preview
 applyBill.onclick=async()=>{try{await storeBills(previewBill);billDialog.close()}catch(e){inspect.textContent=e.message}}
}
function askCosts(){
 const modal=el('billDialog')
 modal.innerHTML=`<h2>Cost explorer</h2><p>Local calculations · Pick a question to inspect the numbers. Cloud answers use all providers.</p>
 <select id=question style="width:100%"><option>Where can we save on licenses?</option><option>What renews next?</option><option>What drove the cloud bill change?</option><option>Will cloud spend exceed budget?</option></select><div id=answer style="white-space:pre-line"></div><button onclick="billDialog.close()">Close</button>`
 const display=()=>{
 const data=billData(),a=analyzeBills(data.lines)
 const fmt=v=>data.currency+' '+v.toFixed(2)
 let answerText='',q=question.selectedIndex
 if(q===0)answerText=rows.filter(r=>save(r)>0).sort((x,y)=>save(y)-save(x)).slice(0,5).map(r=>r[0]+' · '+(r[1]-r[2])+' inactive × '+money(r[3])+' = '+money(save(r))+' / month').join('\n')||'No inactive paid seats.'
 if(q===1)answerText=rows.filter(r=>r[4]>=date(0)).sort((x,y)=>x[4].localeCompare(y[4])).slice(0,5).map(r=>r[4]+' · '+r[0]+' · '+money(cost(r))+' monthly').join('\n')||'No upcoming renewals.'
 if(q===2){
 if(a.change==null)answerText='Import two consecutive months with a positive prior total.'
 else{
 const delta=new Map()
 for(const [m,p,s,v] of data.lines)if(a.months.slice(-2).includes(m)){
 const k=p+' / '+s
 delta.set(k,(delta.get(k)||0)+(m===a.latest?v:-v))
 }
 answerText=a.months.at(-2)+' to '+a.latest+' · '+a.change.toFixed(1)+'%\n'+[...delta].sort((x,y)=>Math.abs(y[1])-Math.abs(x[1])).slice(0,5).map(([k,v])=>k+' · '+fmt(v)).join('\n')
 }}
 if(q===3)answerText=!data.budget?'Set a cloud budget first.':a.forecast==null?'Import at least three consecutive months.':'Based on a '+a.n+'-month linear trend, estimated spend is '+fmt(a.forecast)+'. That is '+fmt(Math.abs(a.forecast-data.budget))+(a.forecast>data.budget?' above':' below')+' budget.'
 el('answer').textContent=(q<2?(isDemo?'Sample licenses':'Workspace licenses'):(experimenting?'Sample cloud bills':'Imported cloud bills'))+'\n\n'+answerText
 }
 question.onchange=display;display();modal.showModal()
}

async function localPost(path,body){
 const response=await fetch('/api/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-CloudSpend':'local'},body:JSON.stringify(body)})
 const result=await response.json()
 if(!response.ok)throw Error(typeof result.detail==='string'?result.detail:'Invalid request')
 return result
}
async function syncProvider(providerName){
 if(!confirm('Read six completed months from '+providerName+'? Provider API or query fees may apply. You can review totals before saving.'))return
 try{
 const result=await localPost('sync/'+providerName,{})
 if(ledger.currency!==result.currency&&ledger.lines.length)throw Error('Currency differs. Export and separate currencies before importing.')
 const incoming=cleanBilling({...result,budget:0})
 const keep=ledger.lines.filter(r=>r[1].toLowerCase()!==providerName.toLowerCase()||!incoming.lines.some(n=>n[0]===r[0]))
 const next=cleanBilling({lines:keep.concat(incoming.lines),currency:result.currency,budget:ledger.currency===result.currency?ledger.budget:0})
 const a=analyzeBills(incoming.lines)
 if(confirm(providerName+' · '+incoming.lines.length+' rows. '+a.latest+' total '+result.currency+' '+a.values.at(-1).toFixed(2)+'. Replace this provider’s matching months?'))await storeBills(next)
 }catch(e){alert(e.message)}
}
function modelPanel(){
 const b=billData(),a=analyzeBills(b.lines)
 const summary=JSON.stringify({licenses:{sample:isDemo,monthlyINR:sum(cost),potentialINR:sum(save),inactive:sum(r=>r[1]-r[2])},cloud:{sample:experimenting,currency:b.currency,budget:b.budget||null,months:a.months.slice(-12),charges:a.values.slice(-12),forecast:a.forecast,spikeCount:a.spikes.length}})
 billDialog.innerHTML='<h2>Local AI assistant</h2><p>Only totals and your question go to your local Ollama model. Check estimates before acting.</p><form id="promptForm"><input id="questionText" required maxlength=500 placeholder="Ask about spend"><button class="blue">Ask</button></form><p id="replyText" style="white-space:pre-wrap"></p><button onclick="billDialog.close()">Close</button>'
 billDialog.showModal()
 const output=el('replyText')
 el('promptForm').onsubmit=async e=>{e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;output.textContent='Calculating…';try{output.textContent=(await localPost('ask',{summary,question:el('questionText').value})).answer}catch(err){output.textContent=err.message}finally{btn.disabled=false}}
}
if(document.documentElement.dataset.api==='on')addEventListener('DOMContentLoaded',async()=>{
 try{
 const options=await (await fetch('/api/v1/options')).json()
 const target=document.querySelector('.top .row')
 for(const name of options.providers){const btn=document.createElement('button');btn.textContent='Sync '+name;btn.onclick=()=>syncProvider(name);target.prepend(btn)}
 if(options.model){const btn=document.createElement('button');btn.textContent='Ask local AI';btn.onclick=modelPanel;target.prepend(btn)}
 }catch{}
})
