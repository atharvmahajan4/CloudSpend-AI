let ledger=JSON.parse(localStorage.csLedger||'null')||{currency:'INR',budget:0,lines:[]}
let spanMonths=12
let experimenting=false,chosen='',provider='',previewBill=null
const cloudUser=()=>typeof me==='undefined'?null:me
const billData=()=>experimenting?example:ledger
const example={currency:'INR',budget:72000,lines:['01','02','03','04','05','06'].flatMap((m,i)=>[
  ['2026-'+m,'AWS','EC2',[25100,26300,25400,28000,30400,44200][i]],
  ['2026-'+m,'AWS','S3',[8000,8100,8350,8800,9750,10700][i]],
  ['2026-'+m,'Azure','SQL Database',[20200,21100,20900,21700,20900,22100][i]]])}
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
 mode.textContent=experimenting?'Sample billing data':cloudUser()?'Cloud workspace':'Local billing'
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
 const bars=months.slice(-spanMonths).map(m=>{
 const val=values[months.indexOf(m)]
 return '<button class="column '+(chosen===m?'selected':'')+'" onclick="chosen=\''+m+'\';cloudView()" title="'+fmt(val)+'"><span>'+fmt(val)+'</span><div style="height:'+Math.max(2,Math.abs(val)*125/max)+'px;background:'+(val<0?'#d8584f':'')+'"></div>'+m+'</button>'}).join('')
 el('desk').innerHTML=`<div class="row"><div><h1>Cloud costs</h1><p>${experimenting?'Sample billing data · Preview only':cloudUser()?'Team billing data':'Browser billing data'} · ${b.currency}</p></div>
 <div class="row tools">${viewer?'':'<button class=blue onclick="openBills()">Import bills</button>'}
 <button onclick="experimenting=!experimenting;chosen=provider='';cloudView()">${experimenting?'Exit sample':'View sample'}</button>
 <button onclick="csvFile('cloud-'+billData().currency,serial(billData().lines))">Export CSV</button><button onclick="excelReport()">↓ Excel</button><button onclick="print()">Print / PDF</button></div></div>
 <section class="row"><label>Provider <select id="filterProvider"><option value="">All providers</option>${providers.map((v,i)=>'<option value="'+i+'" '+(provider===v?'selected':'')+'>'+esc(v)+'</option>').join('')}</select></label>
 <span>Monthly budget · ${b.budget?fmt(b.budget):'Unset'} ${!viewer&&!experimenting?'<button onclick="editLimit()">Edit budget</button>':''}</span></section>
 ${!months.length?'<article><h2>Start with a monthly bill</h2><p>Import aggregated service costs or explore the sample. Your license subscriptions stay separate.</p></article>':`
 <div class="grid"><article class=blue>Latest import · ${latest}<b>${fmt(current)}</b><p>${change===null?'No comparable prior month':change.toFixed(1)+'% vs prior month'}</p></article>
 <article>Next month estimate<b>${fmt(forecast)}</b><p>${forecast===null?'Needs 3 consecutive months':'Linear trend over '+n+' consecutive months'}</p></article>
 <article>Service increases ≥25%<b>${spikes.length}</b><p>${spikes.length?spikes.map(r=>esc(r[2])).join(', '):'Compared with positive prior-month charges'}</p></article></div>
 ${alertText?'<article class="row"><strong>'+alertText+'</strong><span>'+Math.round(current/budget*100)+'% of budget used</span></article>':''}
 <section><div class=row><h2>Monthly spend</h2><select aria-label="Months shown" onchange="spanMonths=+this.value;cloudView()">${[3,6,12].map(n=>'<option value="'+n+'" '+(n===spanMonths?'selected':'')+'>'+n+' months</option>').join('')}</select></div><div class=hist>${bars}</div></section>
 <section><div class=row><h2>Service breakdown · ${fmt(values[months.indexOf(chosen)])}</h2><select id=monthPick>${months.map(m=>'<option '+(m===chosen?'selected':'')+'>'+m+'</option>').join('')}</select></div>${graph(providers.filter(p=>details.some(r=>r[1]===p)).map(p=>[p,details.reduce((t,r)=>t+(r[1]===p?r[3]:0),0)]),fmt)}<div style="overflow:auto"><table><thead><tr><th>Service</th><th>Provider</th><th>Cost</th></tr></thead><tbody>${details.map(r=>'<tr><td>'+esc(r[2])+'</td><td>'+esc(r[1])+'</td><td>'+fmt(r[3])+'</td></tr>').join('')}</tbody></table></div></section>`}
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
 modal.innerHTML=`<h2>Cost explorer</h2><p>Local calculations · Ask about licenses, savings targets, renewals or cloud bills.</p><form class=row id=costForm><input aria-label="Cost question" style="flex:1;min-width:120px" id=typed required maxlength=250 placeholder="How can we save 20%?"><button class=blue>Ask ↗</button></form><p>Quick questions</p>
 <select id=question style="width:100%"><option>Where can we save on licenses?</option><option>What renews next?</option><option>What drove the cloud bill change?</option><option>Will cloud spend exceed budget?</option></select><div id=answer style="white-space:pre-line"></div><button onclick="billDialog.close()">Close</button>`
 const display=(q=question.selectedIndex,query='')=>{
 if(q<2){el('answer').innerHTML=(isDemo?'Sample licenses':'Workspace licenses')+'<hr>'+licenseAnswer(query||(q?'renew':'savings'));return}
 const data=billData(),a=analyzeBills(data.lines)
 const fmt=v=>data.currency+' '+v.toFixed(2)
 let answerText=''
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
  el('answer').insertAdjacentHTML('beforeend',graph(q===3&&data.budget&&a.forecast!=null?[['Budget',data.budget],['Forecast',a.forecast]]:a.months.slice(-6).map((m,i)=>[m,a.values.slice(-6)[i]]),fmt))
 }
 question.onchange=()=>display()
 el('costForm').onsubmit=e=>{e.preventDefault();const q=el('typed').value;display(/budget|forecast/i.test(q)?3:/cloud|aws|azure/i.test(q)?2:0,q)}
 display();modal.showModal()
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

function navIcon(i){
 const paths=['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z','M3 18l7-7 4 3 7-9 M14 5h7v7','M3 6h18v15H3z M3 11h18 M8 3v5 M16 3v5','M6 19a5 5 0 0 1-1-10 7 7 0 0 1 14 2 4 4 0 0 1-1 8Z']
 return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="'+paths[i]+'"/></svg>'
}
const prettyDay=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',day:'2-digit',month:'short',year:'numeric'})
function graph(items,fmt=money){
 const max=Math.max(1,...items.map(x=>Math.abs(x[1])))
 return items.map(([label,v])=>'<div class=metric><div class=row><span>'+esc(label)+'</span><strong>'+esc(fmt(v))+'</strong></div><div class=bar><div style="width:'+Math.abs(v)*100/max+'%;'+(v<0?'background:#ff7868':'')+'"></div></div></div>').join('')
}
function compareCosts(ratio){
 const total=sum(cost),cut=sum(save)*ratio/100
 el('compare').innerHTML='<h2>Monthly cost comparison</h2>'+graph([['Current',total],['After reductions',total-cut]])+'<p>Estimated reduction · '+money(cut)+' / month</p>'
}
function showDates(){
 const today=date(0),upcoming=rows.filter(r=>r[4]>=today).sort((x,y)=>x[4].localeCompare(y[4]))
 const start=(upcoming[0]?.[4]||today).slice(0,7)
 summary.insertAdjacentHTML('beforeend','<article class=calendar><div class=row><button id=prevMonth aria-label="Previous month">←</button><strong id=monthName></strong><button id=nextMonth aria-label="Next month">→</button></div><div id=dates></div><p>Amber · within '+days+' days &nbsp; Coral · past &nbsp; Green · later</p><div id=calInfo></div></article>')
 const cursor=new Date(start+'-01T00:00Z')
 function draw(){
 const ym=cursor.toISOString().slice(0,7)
 el('monthName').textContent=cursor.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})
 const box=el('dates')
 box.innerHTML='Mo Tu We Th Fr Sa Su'.split(' ').map(x=>'<small>'+x+'</small>').join('')
 const inMonth=rows.filter(r=>r[4].startsWith(ym))
 function detail(filter){
 const data=inMonth.filter(r=>!filter||r[4]===filter).sort((x,y)=>x[4].localeCompare(y[4]))
 el('calInfo').innerHTML=data.length?graph(data.map(r=>{
 const n=(Date.parse(r[4])-Date.parse(today))/86400000
 return [r[0]+' · '+prettyDay(r[4])+' · '+(n<0?'Past':n?'in '+n+' days':'Today'),cost(r)]
 }))+ '<p>Monthly cost of renewing apps · Select a date to filter.</p>':'<p>No renewals this month.</p>'
 for(const r of data){
 const a=document.createElement('a'),d=new Date(r[4]);d.setUTCDate(d.getUTCDate()+1)
 a.href='https://calendar.google.com/calendar/render?'+new URLSearchParams({action:'TEMPLATE',text:'Review '+r[0]+' renewal',dates:r[4].replaceAll('-','')+'/'+d.toISOString().slice(0,10).replaceAll('-','')})
 a.target='_blank';a.rel='noopener noreferrer';a.textContent='Add '+r[0]+' to Google Calendar ↗';el('calInfo').append(a,document.createElement('br'))
 }}
 for(let i=1;i<=31;i++){
 const day=ym+'-'+String(i).padStart(2,'0')
 if(new Date(day).toISOString().slice(0,7)!==ym)break
 const btn=document.createElement('button')
 if(i===1)btn.style.gridColumn=(cursor.getUTCDay()+6)%7+1
 btn.textContent=i;btn.disabled=!inMonth.some(r=>r[4]===day)
 if(!btn.disabled){btn.className='due '+(day<today?'past':day<=date(days)?'urgent':'');btn.onclick=()=>detail(day)}
 box.append(btn)
 }
 detail()
 }
 el('prevMonth').onclick=()=>{cursor.setUTCMonth(cursor.getUTCMonth()-1);draw()}
 el('nextMonth').onclick=()=>{cursor.setUTCMonth(cursor.getUTCMonth()+1);draw()}
 draw()
}
function licenseAnswer(query){
 const q=query.toLowerCase(),total=sum(cost),target=q.match(/(\d+(?:\.\d+)?)\s*%/)
 const match=rows.filter(r=>(' '+q.replace(/[?!,]/g,' ')+' ').includes(' '+r[0].toLowerCase()+' '))
 const data=match.length?match:rows
 if(!rows.length)return 'Add a subscription first.'
 if(target){
 const aim=total*Number(target[1])/100
 let saved=0,plan=[]
 for(const r of [...data].sort((a,b)=>save(b)-save(a))){
 if(saved>=aim||!save(r))continue
 const count=Math.min(r[1]-r[2],Math.ceil((aim-saved-1e-8)/r[3]))
 saved+=count*r[3];plan.push([r[0]+' · '+count+' inactive seats',count*r[3]])
 }
 return 'Workspace target · '+money(aim)+' / month'+graph([['Current',total],['After review',total-saved]])+'<strong>Potential reduction · '+money(saved)+'</strong>'+graph(plan)+(saved+1e-6<aim?'Shortfall · '+money(aim-saved):'Target covered by this scenario.')+'<p>Largest savings first. Check contract limits before removing seats.</p>'
 }
 if(/renew|expiry|expire|kab/.test(q))return graph(data.filter(r=>r[4]>=date(0)).sort((a,b)=>a[4].localeCompare(b[4])).slice(0,8).map(r=>[prettyDay(r[4])+' · '+r[0],cost(r)]))||'No upcoming renewals.'
 const diagnosis=/wast|overpay|overspend|money|unnecessary|inefficien|what should|prioriti|where to start|first step|kya kar|kya kr|pehle|phale|barbaad|barbad|bekar|faltu|paisa|paise|why.*(high|much|spend|expens)|reduce|cut costs/.test(q)
 if(diagnosis){
  const ranked=data.filter(r=>save(r)>0).sort((a,b)=>save(b)-save(a))
  const spent=data.reduce((n,r)=>n+cost(r),0)
  const unused=ranked.reduce((n,r)=>n+save(r),0)
  const seats=ranked.reduce((n,r)=>n+r[1]-r[2],0)
  if(!ranked.length)return 'No inactive seats with a positive cost here. Check your plan prices and renewal terms next.'
  const first=ranked[0]
  const next=ranked.filter(r=>r[4]>=date(0)).sort((a,b)=>a[4].localeCompare(b[4]))[0]
  const step=r=>esc(r[0])+' · '+(r[1]-r[2])+' inactive × '+money(r[3])+' = '+money(save(r))+' / month'
  return '<strong>Where the money goes</strong><p>'+seats+' inactive paid seats account for '+money(unused)+' of '+money(spent)+' per month ('+(100*unused/spent).toFixed(1)+'%). Usage counts alone cannot explain why seats are idle.</p>'+
   graph([['Active seats',spent-unused],['Inactive seats',unused]])+
   '<strong>Review '+esc(first[0])+' first</strong><p>'+step(first)+'. This is the biggest potential saving. Confirm who still needs access and check when your contract allows seat reductions.</p>'+
   (next&&next!==first?'<p>Earliest renewal with unused seats · '+esc(next[0])+' on '+prettyDay(next[4])+'. Check the notice deadline now.</p>':'')+
   '<strong>Potential monthly savings by app</strong>'+graph(ranked.slice(0,8).map(r=>[r[0],save(r)]))+
   '<p>Up to '+money(unused*12)+' per year if all unused paid seats can be removed for 12 months.</p>'
 }
 const savings=/sav|bach|waste|unused|inactive/.test(q)
 if(!match.length&&!savings&&!/cost|spend|kharch|expens|bill|compare/.test(q))return 'Try “Save 20%”, “Monthly spend” or “Next renewals”.'
 const f=savings?save:cost
 return (savings?'Potential savings':'Spend')+' · '+money(data.reduce((n,r)=>n+f(r),0))+' / month'+graph([...data].sort((a,b)=>f(b)-f(a)).slice(0,8).map(r=>[r[0]+(savings?' · '+(r[1]-r[2])+' unused × '+money(r[3]):''),f(r)]))
}

// Store small OOXML parts without compression. No third-party scripts or uploads.
function archiveParts(parts){
 const encode=x=>new TextEncoder().encode(x)
 const word=v=>[v&255,v>>>8&255],long=v=>[...word(v),...word(v>>>16)]
 let chunks=[],directory=[],offset=0
 for(const [path,source] of Object.entries(parts)){
 const name=encode(path),bytes=encode(source)
 let crc=-1
 for(const byte of bytes){
 crc^=byte
 for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
 }
 const meta=[20,0,0,0,0,0,0,0,33,0,...long(~crc),...long(bytes.length),...long(bytes.length),...word(name.length),0,0]
 const hdr=Uint8Array.from([80,75,3,4,...meta,...name])
 chunks.push(hdr,bytes)
 directory.push(80,75,1,2,20,0,...meta,...Array(10).fill(0),...long(offset),...name)
 offset+=hdr.length+bytes.length
 }
 const n=word(Object.keys(parts).length)
 return new Blob([...chunks,Uint8Array.from(directory),Uint8Array.from([80,75,5,6,0,0,0,0,...n,...n,...long(directory.length),...long(offset),0,0])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
function workbook(sheets){
 const ns='http://schemas.openxmlformats.org/',rel=ns+'officeDocument/2006/relationships',ss=ns+'spreadsheetml/2006/main'
 const relationships=items=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+items.map(([kind,path],i)=>'<Relationship Id="r'+i+'" Type="'+rel+'/'+kind+'" Target="'+path+'"/>').join('')+'</Relationships>'
 const parts={'_rels/.rels':relationships([['officeDocument','xl/workbook.xml']])}
 const files=sheets.map((_,i)=>'worksheets/sheet'+i+'.xml')
 parts['[Content_Types].xml']='<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+['workbook.xml',...files].map((p,i)=>'<Override PartName="/xl/'+p+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+(i?'worksheet':'sheet.main')+'+xml"/>').join('')+'</Types>'
 parts['xl/workbook.xml']='<workbook xmlns="'+ss+'" xmlns:r="'+rel+'"><sheets>'+sheets.map(([name],i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="r'+i+'"/>').join('')+'</sheets></workbook>'
 parts['xl/_rels/workbook.xml.rels']=relationships(files.map(f=>['worksheet',f]))
 sheets.forEach(([,lines],i)=>{
 parts['xl/'+files[i]]='<worksheet xmlns="'+ss+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="8" width="22" customWidth="1"/></cols><sheetData>'+lines.map(row=>'<row>'+row.map(v=>typeof v==='number'?'<c><v>'+v+'</v></c>':'<c t="inlineStr"><is><t>'+esc(String(v).replace(/[\x00-\x1f]/g,' '))+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>'
 })
 return archiveParts(parts)
}
function excelReport(){
 const b=billData(),cloud=page===3
 const data=cloud?[[experimenting?'Sample cloud':'Cloud bills',[['Month','Provider','Service','Cost '+b.currency],...b.lines]]]:
 [['Summary',[['CloudSpend AI',isDemo?'Sample INR':'INR'],['Monthly spend',sum(cost)],['Potential per month',sum(save)],['Annual potential',sum(save)*12],['Unused seats',sum(r=>r[1]-r[2])]]],['Subscriptions',[['Application','Paid','Active','Monthly per seat','Renewal','Monthly spend','Potential savings'],...rows.map(r=>[...r,cost(r),save(r)])]]]
 const a=document.createElement('a');a.href=URL.createObjectURL(workbook(data));a.download='CloudSpend-'+(cloud?'billing':'licenses')+'-'+date(0)+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
