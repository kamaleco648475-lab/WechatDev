const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto')
const domain=require('../cloudfunctions/ledgerService/domain')
const copy=x=>JSON.parse(JSON.stringify(x))
const pub=()=>copy(require('../cloud-data/current.json'))
const state=()=>({users:[{openid:'boss',name:'主管',role:'super',disabled:false},{openid:'finance',name:'财务',role:'finance',disabled:false}],personal:{},revision:0})
test('project deletion protects financial history and permissions; successful deletion is audited and idempotent',async()=>{
 const h=harness(),empty={...pub().projects[0],id:'empty',name:'空项目'}
 h.docs().ledger_public.current.projects.push(empty)
 const event={action:'project.delete',requestId:'deleteproject123',payload:{id:'empty',revision:0}}
 h.as('finance');assert.equal((await h.call(event)).ok,false)
 h.as('intruder');assert.equal((await h.call(event)).ok,false)
 h.as('boss');assert.equal((await h.call({...event,payload:{id:'books',revision:0}})).ok,false)
 assert.equal(h.docs().ledger_public.current.projects.length,3)
 assert.equal((await h.call(event)).ok,true)
 assert.equal(h.docs().ledger_public.current.projects.length,2)
 assert.equal(h.docs().ledger_public.current.entries.length,4)
 const audit=Object.values(h.docs().ledger_audit)[0]
 assert.equal(audit.action,'project.delete');assert.equal(JSON.parse(audit.before).id,'empty');assert.equal(audit.after,'null')
 assert.equal((await h.call(event)).data.duplicate,true)
 assert.equal((await h.call({...event,requestId:'newdelete123',payload:{id:'missing',revision:1}})).ok,false)
})
test('visitors and disabled users cannot write; finance cannot alter roles or projects',()=>{
 const s=state();for(const action of ['entry.save','project.save','user.save','export','audit'])assert.throws(()=>domain.authorize(s,'visitor',action))
 for(const action of ['user.save','project.save','notice.delete','audit'])assert.throws(()=>domain.authorize(s,'finance',action))
 assert.equal(domain.authorize(s,'finance','receipt'),'finance')
 s.users[1].disabled=true;assert.throws(()=>domain.authorize(s,'finance','entry.save'))
})
test('last super administrator cannot be disabled or demoted',()=>{
 for(const payload of [{openid:'boss',name:'主管',role:'finance'},{openid:'boss',name:'主管',role:'super',disabled:true}])assert.throws(()=>domain.change(pub(),state(),'boss','user.save',payload,'unused'),/至少保留/)
})
test('donor private fields never enter public ledger; identity-bound search excludes others',()=>{
 const data=pub(),s=state()
 domain.change(data,s,'finance','entry.save',{projectId:'books',type:'income',cents:123,date:'2026-11-28',note:'已收到捐赠',name:'小王',phone:'13800000000',donorId:'donor'},'new')
 assert.equal(JSON.stringify(data).includes('13800000000'),false)
 assert.equal(domain.ownEntries(data,s,'intruder','13800000000').length,0)
 assert.equal(domain.ownEntries(data,s,'donor','小王')[0].phone,'138****0000')
})
test('archive retains entries and filtered exports validate date ranges',()=>{
 const data=pub(),s=state();domain.change(data,s,'boss','project.save',{...data.projects[0],status:'已归档'},'unused')
 assert.equal(data.entries.length,4);assert.equal(data.projects[0].status,'已归档')
 assert.equal(domain.filterEntries(data,{projectId:'books',start:'2026-11-02',end:'2026-11-06'}).length,1)
 assert.throws(()=>domain.filterEntries(data,{start:'2026-02-30'}))
})
function harness(adminOpenid){
 const Excel=require('../cloudfunctions/ledgerService/node_modules/exceljs')
 // ExcelJS checks instanceof Array; normalize arrays crossing the VM test boundary.
 class Workbook extends Excel.Workbook {addWorksheet(...args){const sheet=super.addWorksheet(...args),add=sheet.addRow.bind(sheet);sheet.addRow=values=>add(Array.from(values));return sheet}}
 let documents={ledger_public:{current:pub()},ledger_private:{current:state()},ledger_audit:{},ledger_media:{}}
 let who='boss'
 function dbFor(d){return {collection:name=>({doc:id=>({get:async()=>{if(!d[name][id])throw Error('not found');return {data:copy(d[name][id])}},set:async({data})=>{d[name][id]=copy(data)}})})}}
 const db={collection:name=>({...dbFor(documents).collection(name),where:query=>({get:async()=>({data:Object.values(documents[name]).filter(x=>!query._id||x===documents[name][query._id]).map(copy)})}),add:async({data})=>{if(documents[name][data._id])throw Error('duplicate');documents[name][data._id]=copy(data)}}),runTransaction:async callback=>{const next=copy(documents);const result=await callback(dbFor(next));documents=next;return result}}
 const cloud={init(){},DYNAMIC_CURRENT_ENV:'test',getWXContext:()=>({OPENID:who}),database:()=>db}
 const module={exports:{}}
 vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/ledgerService/index.js'),'utf8'),{module,exports:module.exports,Buffer,console:{error(){}},require:name=>name==='wx-server-sdk'?cloud:name==='crypto'?crypto:name==='./domain'?domain:name==='./accounts'?require('../cloudfunctions/ledgerService/accounts'):name==='./invitations'?require('../cloudfunctions/ledgerService/invitations'):name==='./applications'?require('../cloudfunctions/ledgerService/applications'):name==='./server-config'?{adminOpenid,bootstrapHash:crypto.createHash('sha256').update('test-secret').digest('hex')}:name==='exceljs'?{Workbook}:null})
 const accounts=require('../cloudfunctions/ledgerService/accounts'); for(const id of ['boss','finance','intruder'])documents.ledger_private[accounts.accountId(id)]={openid:id,name:id,tokenHash:crypto.createHash('sha256').update('test-token').digest('hex'),expiresAt:Date.now()+60000}; return {call:event=>module.exports.main({token:'test-token',...event}),raw:module.exports.main,docs:()=>documents,as:id=>{who=id}}
}
test('cloud mutation atomically writes private and public records plus audit; retry is idempotent',async()=>{
 const h=harness(),event={action:'entry.save',requestId:'request1234',payload:{revision:0,projectId:'books',type:'income',cents:99,date:'2026-11-28',note:'测试',name:'姓名'}}
 assert.equal((await h.call(event)).ok,true);assert.equal(h.docs().ledger_public.current.entries.length,5)
 assert.equal(Object.keys(h.docs().ledger_audit).length,1);assert.equal(h.docs().ledger_private.current.revision,1)
 assert.equal((await h.call(event)).data.duplicate,true);assert.equal(h.docs().ledger_public.current.entries.length,5)
 assert.equal((await h.call({...event,requestId:'another1234'})).ok,false)
})
test('failed validation rolls back changes and forged client role is ignored',async()=>{
 const h=harness();h.as('intruder')
 assert.equal((await h.call({action:'user.save',payload:{role:'super',openid:'intruder'},requestId:'request1234'})).ok,false)
 h.as('boss');assert.equal((await h.call({action:'entry.save',requestId:'request1234',payload:{revision:0,projectId:'missing',type:'income',cents:1,date:'2026-11-28',note:'测试'}})).ok,false)
 assert.equal(h.docs().ledger_public.current.entries.length,4);assert.equal(Object.keys(h.docs().ledger_private.current.personal).length,0)
})
test('bootstrap requires secret and is one-time',async()=>{
 const h=harness();h.docs().ledger_private.current.users=[]
 assert.equal((await h.call({action:'bootstrap',payload:{code:'bad'}})).ok,false)
 assert.equal((await h.call({action:'bootstrap',payload:{code:'test-secret'}})).ok,true)
 assert.equal((await h.call({action:'bootstrap',payload:{code:'test-secret'}})).ok,false)
})
test('first setup initializes absent private document without overwriting existing data',async()=>{
 const h=harness();delete h.docs().ledger_private.current
 assert.equal((await h.call({action:'session'})).data.setup,true)
 assert.equal((await h.call({action:'bootstrap',payload:{code:'test-secret'}})).ok,true)
 assert.equal(h.docs().ledger_private.current.users[0].openid,'boss')
 assert.equal(h.docs().ledger_public.current.entries.length,4)
})
test('Excel export produces a readable filtered xlsx workbook',async()=>{
 const h=harness(),result=await h.call({action:'export',payload:{projectId:'books',start:'2026-11-02',end:'2026-11-06'}})
 assert.equal(result.ok,true,result.error)
 const Excel=require('../cloudfunctions/ledgerService/node_modules/exceljs'),book=new Excel.Workbook()
 await book.xlsx.load(Buffer.from(result.data.base64,'base64'))
 assert.equal(book.worksheets[0].rowCount,2);assert.equal(book.worksheets[0].getCell('E2').value,860)
 assert.equal(Object.values(h.docs().ledger_audit)[0].action,'export')
})
test('registration is bound to server identity and never grants administrator privileges',async()=>{
 const h=harness();h.as('new-user')
 assert.equal((await h.raw({action:'auth.register',payload:{name:'用户',agreed:false}})).ok,false)
 const registered=await h.raw({action:'auth.register',payload:{name:'用户',agreed:true,role:'super',openid:'boss'}})
 assert.equal(registered.ok,true,registered.error)
 const token=registered.data.token
 const session=await h.raw({action:'session',token})
 assert.equal(session.data.role,'visitor');assert.equal(session.data.openid,'new-user');assert.equal(session.data.name,'用户')
 assert.equal((await h.raw({action:'admin',token})).ok,false)
 assert.equal((await h.raw({action:'auth.register',payload:{name:'覆盖',agreed:true}})).ok,false)
 h.as('boss');assert.equal((await h.raw({action:'admin',token})).ok,false)
})
test('login rotates credentials; logout and expiration deny private data access',async()=>{
 const h=harness()
 assert.equal((await h.raw({action:'admin'})).ok,false)
 const logged=await h.raw({action:'auth.login'})
 assert.equal(logged.ok,true,logged.error)
 const token=logged.data.token
 assert.equal((await h.call({action:'admin'})).ok,false)
 assert.equal((await h.raw({action:'admin',token})).ok,true)
 await h.raw({action:'auth.logout',token})
 assert.equal((await h.raw({action:'mine',token})).ok,false)
 const next=await h.raw({action:'auth.login'})
 const id=require('../cloudfunctions/ledgerService/accounts').accountId('boss')
 h.docs().ledger_private[id].expiresAt=Date.now()-1
 assert.equal((await h.raw({action:'admin',token:next.data.token})).ok,false)
})
test('first WeChat login needs no invitation and creates a normal account; name edits affect only caller',async()=>{
 const h=harness('boss');h.as('new-user')
 const login=await h.raw({action:'auth.login',payload:{openid:'boss',role:'super'}})
 assert.equal(login.ok,true,login.error);const token=login.data.token
 assert.equal((await h.raw({action:'session',token})).data.role,'visitor')
 assert.equal((await h.raw({action:'profile.save',token,payload:{name:'新名称',openid:'boss',role:'super'}})).ok,true)
 assert.equal((await h.raw({action:'session',token})).data.name,'新名称')
 assert.equal((await h.raw({action:'session',token})).data.role,'visitor')
 const id=require('../cloudfunctions/ledgerService/accounts').accountId('boss')
 assert.equal(h.docs().ledger_private[id].name,'boss')
 assert.equal((await h.raw({action:'profile.save',token,payload:{name:'   '}})).ok,false)
})
test('optional invitations grant automatically once, can be revoked, and never expose secrets in lists',async()=>{
 const h=harness('boss')
 const made=await h.call({action:'invite.create',payload:{label:'同事'}})
 assert.equal(made.ok,true,made.error);const code=made.data.code
 const list=await h.call({action:'users'})
 assert.equal(JSON.stringify(list).includes(code),false);assert.equal(JSON.stringify(list).includes('codeHash'),false)
 h.as('intruder');assert.equal((await h.call({action:'invite.create'})).ok,false)
 assert.equal((await h.call({action:'invite.redeem',payload:{code:'bad'}})).ok,false)
 assert.equal((await h.call({action:'invite.redeem',payload:{code}})).ok,true)
 assert.equal((await h.call({action:'session'})).data.role,'super')
 assert.equal((await h.call({action:'invite.redeem',payload:{code}})).ok,false)
 h.as('boss');const revision=h.docs().ledger_private.current.revision
 assert.equal((await h.call({action:'user.remove',requestId:'remove123',payload:{openid:'boss',revision}})).ok,false)
 assert.equal((await h.call({action:'user.remove',requestId:'remove456',payload:{openid:'intruder',revision}})).ok,true)
 h.as('intruder');assert.equal((await h.call({action:'admin'})).ok,false)
 h.as('boss');const other=await h.call({action:'invite.create',payload:{label:'作废'}})
 assert.equal((await h.call({action:'invite.remove',payload:{id:other.data.id}})).ok,true)
 h.as('intruder');assert.equal((await h.call({action:'invite.redeem',payload:{code:other.data.code}})).ok,false)
})
test('administrator applications are caller-bound, idempotent while pending, and reviewed only by admins',async()=>{
 const h=harness('boss');h.as('intruder')
 const first=await h.call({action:'admin.apply',payload:{reason:'负责台账维护',openid:'boss'}})
 assert.equal(first.ok,true,first.error);const id=first.data.application.id
 assert.equal(first.data.application.openid,'intruder')
 const again=await h.call({action:'admin.apply',payload:{reason:'再提交'}})
 assert.equal(again.data.application.id,id);assert.equal(h.docs().ledger_private.current.applications.length,1)
 assert.equal((await h.call({action:'admin.review',payload:{id,decision:'approved'}})).ok,false)
 h.as('boss');assert.equal((await h.call({action:'admin.application'})).data.application,null)
 assert.equal((await h.call({action:'admin.review',payload:{id,decision:'rejected'}})).ok,true)
 assert.equal((await h.call({action:'admin.review',payload:{id,decision:'approved'}})).ok,false)
 h.as('intruder');assert.equal((await h.call({action:'session'})).data.role,'visitor')
 const next=await h.call({action:'admin.apply',payload:{reason:'补充申请'}})
 h.as('boss');assert.equal((await h.call({action:'admin.review',payload:{id:next.data.application.id,decision:'approved'}})).ok,true)
 h.as('intruder');assert.equal((await h.call({action:'session'})).data.role,'super')
 assert.equal((await h.call({action:'admin.application'})).data.application.status,'approved')
 assert.equal((await h.call({action:'admin'})).ok,true)
 assert.equal(Object.values(h.docs().ledger_audit).filter(x=>x.action==='admin.review').length,2)
})
