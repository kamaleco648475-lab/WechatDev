const crypto=require('crypto')
const hash=value=>crypto.createHash('sha256').update(String(value||'')).digest('hex')
const accountId=openid=>'account_'+hash(openid)
async function optional(doc){try{return (await doc.get()).data||null}catch(e){if(/not found|not exist|不存在|DATABASE_DOCUMENT_NOT_EXIST/i.test(e.message||''))return null;throw e}}
async function update(db,openid,token,p){
 const name=String(p.name||'').trim()
 if(!name||name.length>40)throw Error('请填写1至40字的个人名称')
 return db.runTransaction(async tx=>{
  const doc=tx.collection('ledger_private').doc(accountId(openid)),account=await optional(doc)
  if(!authenticated(account,token))throw Error('请重新登录')
  const before={name:account.name}
  account.name=name;delete account._id
  await doc.set({data:account})
  await tx.collection('ledger_audit').doc(crypto.randomBytes(16).toString('hex')).set({data:{action:'profile.save',actor:openid,time:Date.now(),before:JSON.stringify(before),after:JSON.stringify({name})}})
  return {saved:true}
 })
}
const authenticated=(account,token)=>!!(account&&token&&account.tokenHash===hash(token)&&account.expiresAt>Date.now())
async function handle(db,openid,action,p){
 const doc=db.collection('ledger_private').doc(accountId(openid))
 if(action==='auth.logout'){
  await db.runTransaction(async tx=>{const target=tx.collection('ledger_private').doc(accountId(openid));const s=(await target.get()).data;if(authenticated(s,p.token)){delete s._id;s.tokenHash='';s.expiresAt=0;await target.set({data:s})}})
  return {loggedOut:true}
 }
 const token=crypto.randomBytes(32).toString('hex')
 await db.runTransaction(async tx=>{
  const target=tx.collection('ledger_private').doc(accountId(openid))
  let account
  try{account=(await target.get()).data}catch(e){if(!/not found|not exist|不存在|DATABASE_DOCUMENT_NOT_EXIST/i.test(e.message||''))throw e}
  if(action==='auth.register'){
   if(account)throw Error('该微信已注册，请直接登录')
   const name=String(p.name||'').trim()
   if(!name||name.length>40)throw Error('请填写1至40字的显示名称')
   if(p.agreed!==true)throw Error('请先阅读并同意账号说明')
   account={openid,name,createdAt:Date.now()}
  }else if(!account)account={openid,name:'微信用户',createdAt:Date.now()}
  delete account._id
  account.tokenHash=hash(token);account.expiresAt=Date.now()+7*24*60*60*1000
  await target.set({data:account})
 })
 return {token}
}
module.exports={accountId,authenticated,handle,update}
