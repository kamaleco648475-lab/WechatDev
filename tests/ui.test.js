const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
test('pagination covers all rows, clamps a removed last page, and handles empty results',()=>{
 const paging=require('../miniprogram/utils/paging'),rows=Array.from({length:23},(_,id)=>({id}))
 assert.equal(paging(rows,1).rows.length,5)
 assert.equal(paging(rows,5).rows.length,3)
 assert.deepEqual([1,2,3,4,5].flatMap(p=>paging(rows,p).rows),rows)
 assert.equal(paging(rows.slice(0,20),5).number,4)
 assert.equal(paging([],9).number,1);assert.equal(paging([],9).total,0)
 assert.equal(paging(rows,-1).number,1)
})
function navigation(api,wx){const module={exports:{}};vm.runInNewContext(fs.readFileSync('miniprogram/utils/navigation.js','utf8'),{module,require:()=>api,wx});return module.exports}
function page(name,api){let def;vm.runInNewContext(fs.readFileSync('miniprogram/pages/'+name+'/index.js','utf8'),{Page:x=>{def=x},require:id=>id.endsWith('/paging')?require('../miniprogram/utils/paging'):id.endsWith('/service')?api:id.endsWith('/navigation')?{protectedPage:(_,d)=>d}:require('../miniprogram/utils/ledger'),wx:{showToast(){}}});const changes=[];const p={...def,data:JSON.parse(JSON.stringify(def.data)),setData(patch){changes.push(patch);for(const [key,value]of Object.entries(patch)){let target=this.data,parts=key.split('.');for(const part of parts.slice(0,-1))target=target[part];target[parts.at(-1)]=value}}};return {p,changes}}
test('login check completes before navigating; direct entry stays hidden until authentication',async()=>{
 let complete;const calls=[],api={call:()=>new Promise(r=>{complete=r}),hasToken:()=>true},wx={navigateTo:async x=>calls.push(x.url),redirectTo:async x=>calls.push(x.url)}
 const nav=navigation(api,wx),pending=nav.enter('manage')
 assert.equal(calls.length,0);complete({loggedIn:false});await pending
 assert.equal(calls[0],'/pages/login/index?next=manage')
 let loaded=0;const def=nav.protectedPage('identity',{data:{},refresh:async()=>{loaded++}}),p={...def,data:{...def.data},setData(x){Object.assign(this.data,x)}}
 const entered=p.onLoad({});assert.equal(p.data.authReady,false);assert.equal(loaded,0)
 complete({loggedIn:true,role:'visitor'});await entered;assert.equal(p.data.authReady,true);assert.equal(loaded,1)
 p.onShow();p.onShow();assert.equal(loaded,1)
})
test('saving a personal name updates relevant fields without refresh or clearing other inputs',async()=>{
 const {p,changes}=page('identity',{call:async action=>{assert.equal(action,'profile.save');return {saved:true}}})
 Object.assign(p.data,{loading:false,name:' 新名称 ',inviteLabel:'未提交备注',reason:'未提交申请',session:{openid:'me',name:'旧名称'},users:[{openid:'me',name:'旧名称'}]})
 p.refresh=()=>{throw Error('must not reload page')};await p.saveName()
 assert.equal(p.data.session.name,'新名称');assert.equal(p.data.users[0].name,'新名称')
 assert.equal(p.data.inviteLabel,'未提交备注');assert.equal(p.data.reason,'未提交申请')
 assert.equal(changes.some(x=>x.loading===true),false)
})
test('saving a project preserves its form and tab while updating returned revision and list',async()=>{
 const project={id:'books',name:'项目',location:'地点',description:'描述',progress:'进展',status:'进行中',photos:[]}
 const {p,changes}=page('manage',{call:async action=>action==='project.save'?{id:'books',revision:2}:{pub:{projects:[project],entries:[],announcements:[]},personal:{},users:[],revision:2}})
 Object.assign(p.data,{loading:false,tab:'project',form:{...project},revision:1,photos:[],statusIndex:0})
 p.refresh=()=>{throw Error('must not reload page')};await p.submit()
 assert.equal(p.data.form.progress,'进展');assert.equal(p.data.tab,'project');assert.equal(p.data.revision,2)
 assert.equal(changes.some(x=>x.loading===true),false)
})
test('management page changes preserve the editing form and do not request cloud data',()=>{
 const {p}=page('manage',{call:()=>{throw Error('page turns must not call cloud')}})
 p.snapshot={pub:{projects:Array.from({length:21},(_,i)=>({id:String(i),name:'项目'+i})),entries:[],announcements:[]}}
 p.data.form={name:'未保存的输入'};p.renderItems();assert.equal(p.data.items.length,5)
 p.changePage({currentTarget:{dataset:{page:5}}});assert.equal(p.data.items.length,1);assert.equal(p.data.items[0].key,'20')
 assert.equal(p.data.form.name,'未保存的输入')
 p.snapshot.pub.projects.pop();p.renderItems();assert.equal(p.data.paging.number,4)
})
test('project detail filters reset pagination and keep totals based on the whole ledger',()=>{
 const {p}=page('detail',{}),ledger=require('../miniprogram/utils/ledger')
 p.entries=Array.from({length:21},(_,i)=>({id:String(i),type:i===20?'expense':'income',cents:100}))
 p.data.summary=ledger.summarize(p.entries);p.applyFilter()
 p.changePage({currentTarget:{dataset:{page:5}}});assert.equal(p.data.entries.length,1)
 p.filter({currentTarget:{dataset:{value:'expense'}}});assert.equal(p.data.paging.number,1);assert.equal(p.data.paging.total,1)
 assert.equal(p.data.summary.income,'20.00');assert.equal(p.data.summary.balance,'19.00')
})
test('page jumps validate input, handle bounds and preserve form state',()=>{
 const {p}=page('manage',{call:()=>{throw Error('must not call cloud')}})
 p.data.loading=false;p.data.form={name:'未保存'}
 p.snapshot={pub:{projects:Array.from({length:13},(_,id)=>({id:String(id),name:'项目'+id})),entries:[],announcements:[]}}
 p.renderItems()
 for(const value of ['','0','-1','1.5','abc','4']){p.pageInput({detail:{value}});p.jumpPage();assert.equal(p.data.paging.number,1);assert.match(p.data.paging.error,/整数页码/)}
 p.pageInput({detail:{value:'3'}});p.jumpPage();assert.equal(p.data.items.length,3);assert.equal(p.data.paging.number,3)
 assert.equal(p.data.form.name,'未保存');assert.equal(p.data.paging.jumpValue,'3')
})
test('project name search combines with status and resets page while preserving totals and edits',()=>{
 const {p}=page('home',{})
 p.snapshot={projects:[{id:'a',name:'校园阅读角',status:'进行中'},{id:'b',name:'社区阅读角',status:'已归档'},{id:'c',name:'Book Club',status:'进行中'}],entries:[]}
 p.data.summary={income:'100.00'};p.data.paging={number:9};p.data.searchDraft=' 阅读 '
 p.searchProjects();assert.equal(p.data.projects.length,2);assert.equal(p.data.paging.number,1)
 p.filter({currentTarget:{dataset:{value:'已归档'}}});assert.equal(p.data.projects[0].id,'b')
 p.clearProjectSearch();assert.equal(p.data.projects.length,1)
 p.filter({currentTarget:{dataset:{value:'全部'}}});p.data.searchDraft='book';p.searchProjects();assert.equal(p.data.projects[0].id,'c')
 p.data.searchDraft='不存在';p.searchProjects();assert.equal(p.data.paging.total,0);assert.equal(p.data.projects.length,0)
 assert.equal(p.data.summary.income,'100.00')
 const {p:admin}=page('manage',{});admin.snapshot={pub:p.snapshot};admin.data.form={name:'编辑草稿'};admin.data.searchDraft='阅读';admin.searchProjects()
 assert.equal(admin.data.items.length,2);assert.equal(admin.data.form.name,'编辑草稿')
})
