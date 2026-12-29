const {test}=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const vm=require('node:vm')
const fs=require('node:fs')
const core=require('../miniprogram/utils/ledger')
const seed=require('../cloud-data/current.json')
const copy=()=>JSON.parse(JSON.stringify(seed))
test('money uses integer cents and rejects invalid input',()=>{
 assert.equal(core.parseMoney('0.29'),29);assert.equal(core.parseMoney('100.1'),10010)
 for(const s of ['0','-1','0.001','1e3','NaN','100000000','1.',''])assert.throws(()=>core.parseMoney(s))
 assert.deepEqual(core.summarize([{type:'income',cents:10},{type:'income',cents:20},{type:'expense',cents:5}]),{income:'0.30',expense:'0.05',balance:'0.25'})
 assert.equal(core.summarize([{type:'expense',cents:1}]).balance,'-0.01')
})
test('dates, references and schema are checked',()=>{
 assert.equal(core.validDate('2024-02-29'),true);assert.equal(core.validDate('2026-02-29'),false);assert.equal(core.validDate('2026-13-01'),false)
 assert.equal(core.validate(seed),seed)
 for(const mutate of [d=>d.entries[0].projectId='missing',d=>d.entries[0].cents=1.1,d=>d.projects.push(d.projects[0]),d=>d.entries.push(d.entries[0]),d=>d.announcements[0].date='wrong',d=>d.projects[0].name='',d=>d.entries=Array(1001).fill(d.entries[0])]){const d=copy();mutate(d);assert.throws(()=>core.validate(d))}
 assert.deepEqual(core.summarize(seed.entries),{income:'3000.00',expense:'1860.00',balance:'1140.00'})
})
function storeHarness(config,fail=false,cloudData=copy()){
 let saved,reads=0,env
 const context={setTimeout,clearTimeout,module:{exports:{}},require:id=>{if(id==='../config')return config;if(id==='./ledger')return core;throw Error('不允许加载本地数据源: '+id)},getApp:()=>({globalData:{}}),wx:{getStorageSync:()=>{throw Error('禁止读取本地台账')},setStorageSync:()=>{throw Error('禁止写入本地台账')},cloud:{database:options=>{env=options.env;return {collection:name=>{assert.equal(name,'ledger_public');return {doc:id=>{assert.equal(id,'current');return {get:async()=>{reads++;if(fail)throw (fail===true?Error('offline'):fail);return {data:cloudData}}}}}}}}}}}
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../miniprogram/utils/store.js'),'utf8'),context)
 return {store:context.module.exports,reads:()=>reads,env:()=>env}
}
test('runtime reads only cloud data and exposes no local write API',async()=>{
 const data=copy();data.entries.push({id:'new',projectId:'books',type:'income',cents:123,date:'2026-11-24',note:'云端新增'})
 const h=storeHarness({envId:'test'},false,data)
 const loaded=await h.store.load()
 assert.equal(loaded.entries.length,5);assert.equal(h.reads(),1);assert.equal(h.store.save,undefined)
 loaded.entries.length=0
 assert.equal((await h.store.load()).entries.length,5,'页面修改不能污染云端缓存')
})
test('cloud is read only and cached; forced refresh fetches again',async()=>{
 const h=storeHarness({envId:'test'});await h.store.load();await h.store.load();assert.equal(h.env(),'test');assert.equal(h.reads(),1);await h.store.load(true);assert.equal(h.reads(),2);assert.equal(h.store.save,undefined)
})
test('cloud failures never return local sample data',async()=>{
 await assert.rejects(storeHarness({mode:'cloud',envId:'test'},true).store.load(),/读取失败/)
 await assert.rejects(storeHarness({mode:'cloud',envId:''}).store.load(),/尚未配置/)
})
test('cloud setup errors explain permissions, missing documents and invalid data',async()=>{
 await assert.rejects(storeHarness({mode:'cloud',envId:'test'},Error('permission denied')).store.load(),/无读取权限/)
 await assert.rejects(storeHarness({mode:'cloud',envId:'test'},Error('document not found')).store.load(),/尚未初始化/)
 await assert.rejects(storeHarness({mode:'cloud',envId:'test'},false,{}).store.load(),/数据格式错误/)
})
test('all registered pages have scripts, templates and valid config',()=>{
 const app=require('../miniprogram/app.json')
 for(const page of app.pages){for(const ext of ['js','wxml','json'])assert.ok(fs.existsSync(path.join(__dirname,'../miniprogram',page+'.'+ext)));JSON.parse(fs.readFileSync(path.join(__dirname,'../miniprogram',page+'.json'),'utf8'))}
})
test('page conditionals bind state instead of always-truthy literal strings',()=>{
 for(const page of require('../miniprogram/app.json').pages){
  const template=fs.readFileSync(path.join(__dirname,'../miniprogram',page+'.wxml'),'utf8')
  for(const match of template.matchAll(/wx:(?:if|elif)="([^"]*)"/g)){
   assert.match(match[1],/^\{\{[\s\S]+\}\}$/,'Unbound condition in '+page+': '+match[0])
  }
 }
})
test('home finishes loading and switches the template to content or error',async()=>{
 async function run(fail){
  let definition
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../miniprogram/pages/home/index.js'),'utf8'),{
   Page:p=>{definition=p},require:id=>id.endsWith('/paging')?require('../miniprogram/utils/paging'):id.endsWith('/ledger')?core:{isLocal:true,load:async()=>{if(fail)throw Error('读取失败');return copy()}}
  })
  definition.setData=function(update){Object.assign(this.data,update)}
  await definition.refresh()
  assert.equal(definition.data.loading,false)
  const template=fs.readFileSync(path.join(__dirname,'../miniprogram/pages/home/index.wxml'),'utf8')
  const loadingView=template.match(/<view\b([^>]*)>\s*正在读取台账[^<]*<\/view>/)
  assert.ok(loadingView,'Home must include the ledger loading message')
  const binding=loadingView[1].match(/\bwx:if="\{\{([^"]+)\}\}"/)
  assert.ok(binding,'Loading message must have a bound visibility condition')
  for(const loading of [true,false]){
   const visible=vm.runInNewContext(binding[1],{...definition.data,loading})
   assert.equal(Boolean(visible),loading,'Loading message must follow the loading state')
  }
  return definition.data
 }
 const loaded=await run(false)
 assert.equal(loaded.projects.length,2);assert.equal(loaded.summary.balance,'1140.00');assert.equal(loaded.error,'')
 const failed=await run(true)
 assert.equal(failed.error,'读取失败');assert.equal(failed.projects.length,0)
})
