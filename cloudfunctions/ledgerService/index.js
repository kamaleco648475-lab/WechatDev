const cloud=require('wx-server-sdk')
const crypto=require('crypto')
const domain=require('./domain')
const accounts=require('./accounts')
const invitations=require('./invitations')
const applications=require('./applications')
const {bootstrapHash,adminOpenid}=require('./server-config')
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
const db=cloud.database(), uid=()=>crypto.randomBytes(16).toString('hex')
const ref=(root,name,id='current')=>root.collection(name).doc(id)
async function state(){const result=await db.collection('ledger_private').where({_id:'current'}).get();return result.data[0]||null}
async function publicData(){return (await ref(db,'ledger_public').get()).data}
async function main(event){
 const openid=cloud.getWXContext().OPENID
 if(!openid)throw Error('请从微信小程序访问')
 const action=event.action,p=event.payload||{}
 const existingState=await state()
 const privateState=existingState||{users:[],personal:{},revision:0,requests:[]}
 if(adminOpenid)privateState.ownerOpenid=adminOpenid
 const role=domain.role(privateState,openid)
 const accountRows=await db.collection('ledger_private').where({_id:accounts.accountId(openid)}).get()
 const account=accountRows.data[0]
 const loggedIn=accounts.authenticated(account,event.token)
 if(action==='session')return {openid:loggedIn?openid:'',role:loggedIn?role:'visitor',registered:!!account,name:loggedIn?account.name:'',loggedIn,ownerOpenid:loggedIn?adminOpenid:'',setup:!adminOpenid&&privateState.users.length===0,revision:loggedIn?(privateState.revision||0):0}
 if(['auth.register','auth.login','auth.logout'].includes(action))return accounts.handle(db,openid,action,{...p,token:event.token})
 if(action==='bootstrap'){
  if(adminOpenid)throw Error('管理员身份已固定，无需初始化')
  if(crypto.createHash('sha256').update(String(p.code||'')).digest('hex')!==bootstrapHash)throw Error('初始化码错误')
  if(!existingState){
   try{await db.collection('ledger_private').add({data:{_id:'current',users:[],personal:{},revision:0,requests:[]}})}
   catch(e){if(!await state())throw e}
  }
  return db.runTransaction(async tx=>{
   const s=(await ref(tx,'ledger_private').get()).data
   if(s.users.length)throw Error('管理员已初始化')
   s.users=[{openid,name:'超级管理员',role:'super',disabled:false}];s.revision=1
   delete s._id
   await ref(tx,'ledger_private').set({data:s})
   await ref(tx,'ledger_audit',uid()).set({data:{action,actor:openid,time:Date.now(),revision:1}})
   return {initialized:true}
  })
 }
 const pub=await publicData()
 if(action==='photos'){
  const project=pub.projects.find(x=>x.id===p.id);if(!project)return []
  return signed(project.photos||[])
 }
 if(!loggedIn)throw Error('请先登录，或登录已过期')
 if(action==='admin.application')return {application:(privateState.applications||[]).filter(x=>x.openid===openid).slice(-1)[0]||null}
 if(['admin.apply','admin.review'].includes(action))return applications.run(db,openid,adminOpenid,action,p)
 if(['invite.create','invite.remove','invite.redeem'].includes(action))return invitations.run(db,openid,adminOpenid,action,p)
 if(action==='profile.save')return accounts.update(db,openid,event.token,p)
 if(action==='mine')return domain.ownEntries(pub,privateState,openid,String(p.query||'').trim())
 domain.authorize(privateState,openid,action)
 const administrators=adminOpenid?[{openid:adminOpenid,name:'主管理员',role:'super',disabled:false},...privateState.users.filter(u=>u.openid!==adminOpenid)]:privateState.users
 if(action==='admin')return {pub,personal:privateState.personal,users:role==='super'?administrators:[],revision:privateState.revision||0}
 if(action==='users'){
  const users=await Promise.all(administrators.map(async u=>{const rows=await db.collection('ledger_private').where({_id:accounts.accountId(u.openid)}).get();const a=rows.data[0]||{};return {...u,name:a.name||u.name,registered:!!rows.data.length,owner:u.openid===adminOpenid}}))
  return {users,applications:(privateState.applications||[]).filter(x=>x.status==='pending'),invites:(privateState.invites||[]).map(x=>({id:x.id,label:x.label,time:x.time})),revision:privateState.revision||0}
 }
 if(action==='audit'){
  const before=Number(p.before)||Date.now()+1
  return (await db.collection('ledger_audit').where({time:db.command.lt(before)}).orderBy('time','desc').limit(30).get()).data
 }
 if(action==='receipt'){const receipt=(privateState.personal[p.id]||{}).receipt;return receipt?await signed([receipt]):[]}
 if(action==='upload'){
  if(!['photo','receipt'].includes(p.kind)||role==='finance'&&p.kind!=='receipt')throw Error('无图片上传权限')
  const bytes=Buffer.from(String(p.base64||''),'base64')
  if(!bytes.length||bytes.length>500*1024)throw Error('图片须小于500KB')
  const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255,png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
  if(!jpeg&&!png)throw Error('仅支持JPEG或PNG图片')
  const id=uid(), result=await cloud.uploadFile({cloudPath:`ledger/${p.kind}/${id}.${jpeg?'jpg':'png'}`,fileContent:bytes})
  await ref(db,'ledger_media',id).set({data:{fileID:result.fileID,owner:openid,kind:p.kind,time:Date.now()}})
  return {fileID:result.fileID}
 }
 if(action==='export'){
  const Excel=require('exceljs'),book=new Excel.Workbook(),sheet=book.addWorksheet('收支台账')
  sheet.addRow(['编号','项目','类型','日期','金额（元）','用途','捐赠人','联系方式'])
  domain.filterEntries(pub,p).forEach(e=>{const personal=privateState.personal[e.id]||{};sheet.addRow([e.id,(pub.projects.find(x=>x.id===e.projectId)||{}).name,e.type==='income'?'收入':'支出',e.date,e.cents/100,e.note,personal.name||'',personal.phone||''])})
  sheet.columns.forEach(c=>{c.width=22});sheet.getColumn(5).numFmt='0.00'
  await ref(db,'ledger_audit',uid()).set({data:{action,actor:openid,time:Date.now(),filter:p}})
  return {base64:(await book.xlsx.writeBuffer()).toString('base64')}
 }
 // Optimistic version prevents one administrator silently overwriting another.
 const requestId=String(event.requestId||'')
 if(!/^[a-zA-Z0-9_-]{8,80}$/.test(requestId))throw Error('请求编号无效')
 const logId=crypto.createHash('sha256').update(openid+requestId).digest('hex')
 const files=action==='project.save'?(p.photos||[]):action==='entry.save'&&p.receipt?[p.receipt]:[]
 if(!Array.isArray(files)||files.length>6)throw Error('最多6张图片')
 for(const fileID of files){
  const records=await db.collection('ledger_media').where({fileID,kind:action==='project.save'?'photo':'receipt'}).get()
  if(!records.data.length)throw Error('图片未经过授权上传')
 }
 return db.runTransaction(async tx=>{
  const s=(await ref(tx,'ledger_private').get()).data
  if(adminOpenid)s.ownerOpenid=adminOpenid
  domain.authorize(s,openid,action)
  if((s.requests||[]).includes(logId))return {saved:true,duplicate:true}
  if(p.revision!==(s.revision||0))throw Error('数据已被其他管理员更新，请刷新后重试')
  const data=(await ref(tx,'ledger_public').get()).data
  const entity=(id=p.id)=>action.startsWith('user.')?s.users.find(x=>x.openid===p.openid):action.startsWith('project.')?data.projects.find(x=>x.id===id):action.startsWith('notice.')?data.announcements.find(x=>x.id===id):{record:data.entries.find(x=>x.id===id),private:s.personal[id]}
  const before=JSON.stringify(entity()||null)
  const result=domain.change(data,s,openid,action,p,uid())
  const after=JSON.stringify(entity(result.id)||null)
  s.revision=(s.revision||0)+1
  s.requests=(s.requests||[]).concat(logId).slice(-100)
  if(Buffer.byteLength(JSON.stringify(data))>900000||Buffer.byteLength(JSON.stringify(s))>900000)throw Error('台账容量达到简版上限，请导出归档后联系维护人员扩容')
  delete data._id;delete s._id
  await ref(tx,'ledger_public').set({data})
  await ref(tx,'ledger_private').set({data:s})
  await ref(tx,'ledger_audit',logId).set({data:{action,actor:openid,time:Date.now(),target:result.id,revision:s.revision,before,after}})
  return {saved:true,id:result.id,revision:s.revision}
 })
}
async function signed(fileList){if(!fileList.length)return [];const res=await cloud.getTempFileURL({fileList});return res.fileList.filter(f=>f.tempFileURL).map(f=>f.tempFileURL)}
exports.main=async event=>{try{return {ok:true,data:await main(event||{})}}catch(e){console.error('ledgerService',e);return {ok:false,error:e.message||'操作失败'}}}
