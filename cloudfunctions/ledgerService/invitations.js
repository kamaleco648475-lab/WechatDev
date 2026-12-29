const crypto=require('crypto'),domain=require('./domain'),accounts=require('./accounts')
const digest=s=>crypto.createHash('sha256').update(String(s||'')).digest('hex')
async function run(db,openid,ownerOpenid,action,p){
 const code=action==='invite.create'?crypto.randomBytes(16).toString('hex'):''
 return db.runTransaction(async tx=>{
  const doc=tx.collection('ledger_private').doc('current'),state=(await doc.get()).data
  if(ownerOpenid)state.ownerOpenid=ownerOpenid
  const invites=state.invites||[]
  let target
  if(action==='invite.redeem'){
   const index=invites.findIndex(x=>x.codeHash===digest(p.code))
   if(index<0)throw Error('邀请码无效、已使用或已作废')
   const invite=invites[index]
   if(domain.role(state,invite.createdBy)!=='super')throw Error('邀请人已无管理权限')
   if(openid===ownerOpenid)throw Error('你已经是主管理员，无需邀请码')
   const account=(await tx.collection('ledger_private').doc(accounts.accountId(openid)).get()).data
   if(state.users.length>=50&&!state.users.some(u=>u.openid===openid))throw Error('管理员数量已达上限')
   state.users=state.users.filter(u=>u.openid!==openid).concat({openid,name:account.name,role:'super',disabled:false})
   state.invites=invites.filter((_,i)=>i!==index);target=openid
  }else{
   domain.authorize(state,openid,'user.save')
   if(action==='invite.create'){
    if(invites.length>=50)throw Error('待使用邀请码最多50条')
    const label=String(p.label||'管理员邀请').trim();if(!label||label.length>40)throw Error('备注名称最多40字')
    target=crypto.randomBytes(12).toString('hex')
    state.invites=invites.concat({id:target,label,codeHash:digest(code),createdBy:openid,time:Date.now()})
   }else if(action==='invite.remove'){
    if(!invites.some(x=>x.id===p.id))throw Error('邀请码已使用或已作废，请刷新')
    state.invites=invites.filter(x=>x.id!==p.id);target=p.id
   }else throw Error('未知邀请操作')
  }
  state.revision=(state.revision||0)+1;delete state._id
  await doc.set({data:state})
  await tx.collection('ledger_audit').doc(crypto.randomBytes(16).toString('hex')).set({data:{action,actor:openid,target,time:Date.now(),revision:state.revision}})
  return {saved:true,code,id:target,revision:state.revision}
 })
}
module.exports={run}
