const { validate, validDate } = require('./validation')
const clean=(v,max,required=true)=>{const s=String(v||'').trim();if((required&&!s)||s.length>max)throw Error('字段缺失或超长');return s}
function role(state,openid){if(state.ownerOpenid===openid)return 'super';const u=state.users.find(u=>u.openid===openid);return u&&!u.disabled?u.role:'visitor'}
function authorize(state,openid,action){const r=role(state,openid);if(r==='visitor'||(r!=='super'&&!['entry.save','export','upload','admin','receipt'].includes(action)))throw Error('无操作权限');return r}
function change(pub,priv,openid,action,p,id){
 authorize(priv,openid,action)
 if(action==='user.remove'){
  if(p.openid===priv.ownerOpenid)throw Error('不能移除主管理员')
  if(!priv.users.some(u=>u.openid===p.openid))throw Error('管理员不存在')
  const list=priv.users.filter(u=>u.openid!==p.openid)
  if(!priv.ownerOpenid&&!list.some(u=>u.role==='super'&&!u.disabled))throw Error('至少保留一个启用的超级管理员')
  priv.users=list;priv.invites=(priv.invites||[]).filter(x=>x.createdBy!==p.openid);return {id:p.openid}
 }
 if(action==='user.save'){
  if(p.openid===priv.ownerOpenid)throw Error('主管理员权限不能修改')
  const target=clean(p.openid,100);if(!['super','finance'].includes(p.role))throw Error('角色无效')
  const item={openid:target,name:clean(p.name,40),role:p.role,disabled:p.disabled===true}
  const list=priv.users.filter(u=>u.openid!==target).concat(item)
  if(!priv.ownerOpenid&&!list.some(u=>u.role==='super'&&!u.disabled))throw Error('至少保留一个启用的超级管理员')
  if(list.length>50)throw Error('管理员数量上限50')
  priv.users=list;return {id:target}
 }
 let list,item
 if(action==='project.delete'){
  if(!pub.projects.some(x=>x.id===p.id))throw Error('项目不存在，请刷新')
  if(pub.entries.some(x=>x.projectId===p.id))throw Error('该项目已有收支记录，不能删除；请将项目设为已归档')
  pub.projects=pub.projects.filter(x=>x.id!==p.id)
  validate(pub);return {id:p.id}
 }
 if(action==='project.save'){
  list=pub.projects;item={id:p.id||id,name:clean(p.name,40),location:clean(p.location,80),description:clean(p.description,1000),progress:clean(p.progress,1000),status:p.status,photos:p.photos||[]}
 }else if(action==='entry.save'){
  list=pub.entries;item={id:p.id||id,projectId:clean(p.projectId,80),type:p.type,cents:p.cents,date:p.date,note:clean(p.note,100)}
  const previous=priv.personal[item.id]||{}
  priv.personal[item.id]={name:clean(p.name,40,false),phone:clean(p.phone,20,false),donorId:clean(p.donorId,100,false),receipt:p.receipt||'',createdBy:previous.createdBy||openid}
  if(priv.personal[item.id].phone&&!/^1\d{10}$/.test(priv.personal[item.id].phone))throw Error('手机号格式不正确')
 }else if(action==='notice.save'){
  list=pub.announcements;item={id:p.id||id,title:clean(p.title,60),content:clean(p.content,1000),date:p.date}
 }else if(action==='notice.delete'){
  if(!pub.announcements.some(a=>a.id===p.id))throw Error('公告不存在')
  pub.announcements=pub.announcements.filter(a=>a.id!==p.id);return {id:p.id}
 }else throw Error('未知操作')
 const index=list.findIndex(x=>x.id===item.id)
 if(p.id&&index<0)throw Error('记录不存在，请刷新')
 if(index<0)list.push(item);else list[index]=item
 validate(pub);return {id:item.id}
}
function ownEntries(pub,priv,openid,query=''){
 return pub.entries.filter(e=>e.type==='income'&&priv.personal[e.id]&&priv.personal[e.id].donorId===openid).filter(e=>{const p=priv.personal[e.id];return !query||p.name===query||p.phone===query}).map(e=>({...e,projectName:(pub.projects.find(p=>p.id===e.projectId)||{}).name,name:priv.personal[e.id].name,phone:priv.personal[e.id].phone.replace(/^(\d{3})\d{4}(\d{4})$/,'$1****$2')}))
}
function filterEntries(pub,p){if(p.start&&!validDate(p.start)||p.end&&!validDate(p.end)||p.start&&p.end&&p.start>p.end)throw Error('导出日期范围无效');return pub.entries.filter(e=>(!p.projectId||e.projectId===p.projectId)&&(!p.start||e.date>=p.start)&&(!p.end||e.date<=p.end))}
module.exports={role,authorize,change,ownEntries,filterEntries}
