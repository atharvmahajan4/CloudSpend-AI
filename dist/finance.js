function cleanBilling(b) {
  if (!b || !['INR','USD','EUR','GBP'].includes(b.currency) ||
      !Number.isFinite(b.budget) || b.budget<0 || b.budget>1e12 ||
      !Array.isArray(b.lines) || b.lines.length>5000) throw Error('Check budget, currency and row count (maximum 5,000).')
  const seen=new Set()
  const lines=b.lines.map((row,i)=>{
    if(!Array.isArray(row)||row.length!==4)throw Error('Expected four columns at row '+(i+2))
    let [month,provider,service,cost]=row
    if(![month,provider,service].every(s=>typeof s==='string'&&s.trim()&&s.length<=100&&!/^[=+@-]|[",\r\n]/.test(s.trim()))||
      !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)||!Number.isFinite(cost)||Math.abs(cost)>1e10)
      throw Error('Invalid month, provider, service or amount at row '+(i+2))
    const id=JSON.stringify([month,provider.trim(),service.trim()]).toLowerCase()
    if(seen.has(id))throw Error('Duplicate month, provider and service at row '+(i+2)+'. Aggregate these charges first.')
    seen.add(id)
    return [month,provider.trim(),service.trim(),Math.round(cost*100)/100]
  })
  return {currency:b.currency,budget:b.budget,lines}
}
function readBills(text,currency) {
  const data=text.trim().split(/\r?\n/).map(l=>l.split(',').map(s=>s.trim().replace(/^"([^"]*)"$/,'$1')))
  const header=data.shift()
  if(!data.length||header.join(',').toLowerCase()!=='month,provider,service,cost')throw Error('Use the four-column template and include at least one row.')
  return cleanBilling({currency,budget:0,lines:data.map(r=>{
    if(r.length!==4||!/^[-+]?\d+(\.\d+)?$/.test(r[3]))throw Error('Enter plain numeric costs without currency signs or thousands separators.')
    return [...r.slice(0,3),Number(r[3])]
  })})
}
function analyzeBills(lines){
  const totals=new Map()
  for(const [m,,,v] of lines)totals.set(m,(totals.get(m)||0)+Math.round(v*100))
  const months=[...totals.keys()].sort()
  const values=months.map(m=>totals.get(m)/100)
  const index=m=>Number(m.slice(0,4))*12+Number(m.slice(5))
  const latest=months.at(-1),previous=months.at(-2)
  const continuous=previous&&index(latest)-index(previous)===1
  const change=continuous&&values.at(-2)>0?(values.at(-1)/values.at(-2)-1)*100:null
  let n=months.length?1:0
  while(n<Math.min(6,months.length)&&index(months.at(-n))-index(months.at(-n-1))===1)n++
  let forecast=null
  if(n>=3){
    const y=values.slice(-n),mean=y.reduce((a,b)=>a+b,0)/n,center=(n-1)/2
    const slope=y.reduce((a,v,i)=>a+(i-center)*(v-mean),0)/y.reduce((a,v,i)=>a+(i-center)**2,0)
    forecast=mean+slope*(n-center)
  }
  const prior=new Map(lines.filter(r=>r[0]===previous).map(r=>[JSON.stringify(r.slice(1,3)).toLowerCase(),r[3]]))
  const spikes=continuous?lines.filter(r=>{const v=prior.get(JSON.stringify(r.slice(1,3)).toLowerCase());return r[0]===latest&&v>0&&r[3]>=v*1.25}):[]
  return {months,values,latest,change,forecast,n,spikes}
}
