function money(cents) { return (cents / 100).toFixed(2) }
function parseMoney(value) {
 const s=String(value).trim()
 if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(s)) throw new Error('请输入正数金额，最多两位小数，低于一亿元')
 const p=s.split('.'); const cents=Number(p[0])*100+Number(((p[1]||'')+'00').slice(0,2))
 if(cents<=0) throw new Error('金额必须大于零')
 return cents
}
function validDate(s) { if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d=new Date(s+'T00:00:00Z'); return !isNaN(d.getTime()) && d.toISOString().slice(0,10)===s }
function text(s,max) { return typeof s==='string' && s.trim().length>0 && s.length<=max }
function validate(d) {
 if(!d || d.schemaVersion!==1 || !Array.isArray(d.projects)||!Array.isArray(d.entries)||!Array.isArray(d.announcements)) throw new Error('台账数据格式不正确')
 if(d.projects.length>50 || d.entries.length>1000 || d.announcements.length>50) throw new Error('简版最多50个项目、1000笔记录、50条公告')
 const ids=new Set()
 d.projects.forEach(p=>{ if(!text(p.id,80)||ids.has(p.id)||!text(p.name,40)||!text(p.location,80)||!text(p.description,1000)||!text(p.progress,1000)||!['进行中','已结项','已归档'].includes(p.status)) throw new Error('项目字段缺失、超长或编号重复');ids.add(p.id) })
 const es=new Set()
 d.entries.forEach(e=>{if(!text(e.id,80)||es.has(e.id)||!ids.has(e.projectId)||!['income','expense'].includes(e.type)||!Number.isSafeInteger(e.cents)||e.cents<=0||e.cents>=10000000000||!validDate(e.date)||!text(e.note,100)) throw new Error('收支记录无效，请检查项目、金额和日期');es.add(e.id)})
 const ns=new Set()
 d.announcements.forEach(a=>{if(!text(a.id,80)||ns.has(a.id)||!text(a.title,60)||!text(a.content,1000)||!validDate(a.date)) throw new Error('公告字段无效');ns.add(a.id)})
 return d
}
function summarize(entries) { let i=0,e=0;entries.forEach(x=>{if(x.type==='income')i+=x.cents;else e+=x.cents});return {income:money(i),expense:money(e),balance:money(i-e)} }
function today() {const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
module.exports={money,parseMoney,validDate,validate,summarize,today}