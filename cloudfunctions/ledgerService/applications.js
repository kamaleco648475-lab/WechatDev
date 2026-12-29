const crypto=require('crypto'),domain=require('./domain'),accounts=require('./accounts')
async function run(db,openid,ownerOpenid,action,p){
 return db.runTransaction(async tx=>{
  const ref=tx.collection('ledger_private').doc('current'),state=(await ref.get()).data
  if(ownerOpenid)state.ownerOpenid=ownerOpenid
  let requests=state.applications||[],result,target
  if(action==='admin.apply'){
   if(domain.role(state,openid)!=='visitor')throw Error('当前账号已有管理权限')
   const previous=requests.find(x=>x.openid===openid&&x.status==='pending')
   if(previous)return {application:previous,duplicate:true}
   const reason=String(p.reason||'').trim();if(!reason||reason.length>200)throw Error('请填写1至200字的申请说明')
   const account=(await tx.collection('ledger_private').doc(accounts.accountId(openid)).get()).data
   if(requests.filter(x=>x.status==='pending').length>=100)throw Error('待处理申请较多，请稍后重试')
   const pending=requests.filter(x=>x.status==='pending'),history=requests.filter(x=>x.status!=='pending'&&x.openid!==openid)
   requests=history.slice(Math.max(0,history.length-(99-pending.length))).concat(pending)
   const item={id:crypto.randomBytes(16).toString('hex'),openid,name:account.name,reason,status:'pending',time:Date.now()}
   requests.push(item);result={application:item};target=item.id
  }else if(action==='admin.review'){
   domain.authorize(state,openid,'user.save')
   const item=requests.find(x=>x.id===p.id)
   if(!item||item.status!=='pending')throw Error('申请已处理或不存在，请刷新列表')
   if(!['approved','rejected'].includes(p.decision))throw Error('处理结果无效')
   if(item.openid===openid)throw Error('不能审批自己的申请')
   if(p.decision==='approved'){
    if(state.users.length>=50&&!state.users.some(x=>x.openid===item.openid))throw Error('管理员数量已达上限')
    state.users=state.users.filter(x=>x.openid!==item.openid).concat({openid:item.openid,name:item.name,role:'super',disabled:false})
   }
   item.status=p.decision;item.reviewedBy=openid;item.reviewedAt=Date.now();target=item.id;result={application:item}
  }else throw Error('未知申请操作')
  state.applications=requests;state.revision=(state.revision||0)+1;delete state._id
  await ref.set({data:state})
  await tx.collection('ledger_audit').doc(crypto.randomBytes(16).toString('hex')).set({data:{action,actor:openid,target,decision:p.decision||'',time:Date.now(),revision:state.revision}})
  return {...result,revision:state.revision}
 })
}
module.exports={run}
