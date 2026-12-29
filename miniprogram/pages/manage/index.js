const api=require('../../utils/service')
const paging=require('../../utils/paging')
const {parseMoney,today,money}=require('../../utils/ledger')
const fields={
 project:[['name','项目名称',40],['location','实施地点',80],['description','项目介绍',1000],['progress','阶段工作说明',1000]],
 entry:[['date','发生日期 YYYY-MM-DD',10],['amount','金额（元）',11],['note','公开用途（不含个人隐私）',100],['name','捐赠人姓名（仅本人和管理员可见）',40],['phone','手机号（可选）',11],['donorId','捐赠人微信查询身份码（可选）',100]],
 notice:[['title','公告标题',60],['date','公示日期 YYYY-MM-DD',10],['content','公告内容',1000]],
 user:[['openid','管理员微信身份码',100],['name','管理员名称',40]]
}
Page(require('../../utils/navigation').protectedPage('manage',{...paging.controls,data:{loading:true,busy:false,error:'',session:{role:'visitor'},searchDraft:'',projectQuery:'',tab:'project',tabs:[],items:[],fields:[],form:{},photos:[],receipt:'',projectIndex:0,statusIndex:0,typeIndex:0,roleIndex:0,disabled:false,projects:[],statuses:['进行中','已结项','已归档'],types:['收入','支出'],roles:['财务管理员','超级管理员'],logs:[]},
 onLoad(options){if(options.tab==='user')this.setData({tab:'user'})},

 async refresh(initialSession){this.setData({error:''});try{
  const session=initialSession&&initialSession.loggedIn?initialSession:await api.call('session');this.setData({session})
  if(!session.loggedIn){this.snapshot=null;this.setData({authReady:false,tabs:[],items:[],projects:[],logs:[],form:{},tab:''});await wx.redirectTo({url:'/pages/login/index?next=manage'});return}
  if(session.role!=='visitor'){
   this.snapshot=await api.call('admin');this.setData({projects:this.snapshot.pub.projects,projectOptions:['全部项目'].concat(this.snapshot.pub.projects.map(p=>p.name)),revision:this.snapshot.revision})
   const tabs=session.role==='super'?['project','entry','notice','export','audit']:['entry','export']
   const names={project:'项目',entry:'收支',notice:'公告',user:'权限',export:'报表',audit:'日志'}
   this.setData({tabs:tabs.map(id=>({id,name:names[id]}))})
  }else{this.snapshot=null;this.setData({tabs:[],projects:[],items:[],logs:[]})}
  if(!this.data.tabs.some(t=>t.id===this.data.tab))this.setData({tab:this.data.tabs.length?this.data.tabs[0].id:''})
  await this.showTab()
 }catch(e){this.setData({error:e.message})}finally{this.setData({loading:false})}},
 async tab(e){if(this.data.busy)return;this.setData({tab:e.currentTarget.dataset.id,paging:{number:1}});await this.showTab()},
 async showTab(){this.resetForm();const tab=this.data.tab
  if(tab==='audit'){this.setData({logs:[]});return this.moreLogs()}
  this.renderItems()
 },
 renderItems(){const tab=this.data.tab,s=this.snapshot;if(!s)return
  const list=tab==='project'?s.pub.projects.filter(p=>paging.matchesName(p,this.data.projectQuery)):tab==='entry'?s.pub.entries:tab==='notice'?s.pub.announcements:tab==='user'?s.users:[]
  const page=paging(list,this.data.paging&&this.data.paging.number)
  this.setData({paging:page,items:page.rows.map(x=>({...x,label:x.name||x.title||x.date+' · '+(x.type==='income'?'收入':'支出')+' ¥'+money(x.cents)+' · '+x.note,key:x.id||x.openid}))})
 },
 changePage(e){if(this.data.busy)return;this.setData({paging:{number:Number(e.currentTarget.dataset.page)}});this.renderItems()},
 projectSearchInput(e){this.setData({searchDraft:e.detail.value})},
 searchProjects(){if(this.data.busy)return;this.setData({projectQuery:this.data.searchDraft.trim(),paging:{number:1}});this.renderItems()},
 clearProjectSearch(){if(this.data.busy)return;this.setData({searchDraft:''});this.searchProjects()},
 async reloadData(){this.snapshot=await api.call('admin');this.setData({projects:this.snapshot.pub.projects,projectOptions:['全部项目'].concat(this.snapshot.pub.projects.map(p=>p.name)),revision:this.snapshot.revision});this.renderItems()},
 resetForm(){this.setData({form:{date:today()},fields:(fields[this.data.tab]||[]).map(f=>({key:f[0],label:f[1],max:f[2],long:f[2]>100})),photos:[],receipt:'',projectIndex:0,statusIndex:0,typeIndex:0,roleIndex:0,disabled:false})},
 input(e){this.setData({['form.'+e.currentTarget.dataset.key]:e.detail.value})},
 pick(e){this.setData({[e.currentTarget.dataset.key]:Number(e.detail.value)})},
 toggle(e){this.setData({disabled:e.detail.value})},
 edit(e){const item=this.data.items.find(x=>x.key===e.currentTarget.dataset.id);if(!item)return
  const form={...item};if(this.data.tab==='entry')Object.assign(form,this.snapshot.personal[item.id]||{},{amount:money(item.cents)})
  this.setData({form,photos:item.photos||[],receipt:form.receipt||'',projectIndex:Math.max(0,this.data.projects.findIndex(p=>p.id===item.projectId)),statusIndex:Math.max(0,this.data.statuses.indexOf(item.status)),typeIndex:item.type==='expense'?1:0,roleIndex:item.role==='super'?1:0,disabled:!!item.disabled})
 },
 async submit(){if(this.data.busy)return;this.setData({busy:true,error:''});try{
  const tab=this.data.tab,p={...this.data.form,revision:this.data.revision}
  if(tab==='project')Object.assign(p,{status:this.data.statuses[this.data.statusIndex],photos:this.data.photos})
  if(tab==='entry'){const project=this.data.projects[this.data.projectIndex];if(!project)throw Error('请先新增项目');Object.assign(p,{projectId:project.id,type:this.data.typeIndex===0?'income':'expense',cents:parseMoney(p.amount),receipt:this.data.receipt})}
  if(tab==='user')Object.assign(p,{role:this.data.roleIndex===0?'finance':'super',disabled:this.data.disabled})
  const saved=await api.call(tab+'.save',p,Date.now().toString(36)+Math.random().toString(36).slice(2));this.setData({revision:saved.revision,'form.id':saved.id});wx.showToast({title:'已保存到云端'});await this.reloadData()
 }catch(e){this.setData({error:e.message})}finally{this.setData({busy:false})}},
 async deleteNotice(e){const {confirm}=await wx.showModal({title:'删除公告',content:'该公告将停止公示，操作会记录日志。'});if(!confirm)return
  if(this.data.busy)return;this.setData({busy:true});try{const id=e.currentTarget.dataset.id,saved=await api.call('notice.delete',{id,revision:this.data.revision},Date.now().toString(36)+Math.random().toString(36).slice(2));this.setData({revision:saved.revision});if(this.data.form.id===id)this.resetForm();await this.reloadData()}catch(err){this.setData({error:err.message})}finally{this.setData({busy:false})}},
 async deleteProject(e){if(this.data.busy||!this.snapshot)return;const id=e.currentTarget.dataset.id,project=this.snapshot.pub.projects.find(p=>p.id===id);if(!project)return
  if(this.snapshot.pub.entries.some(x=>x.projectId===id)){this.setData({error:'该项目已有收支记录，请编辑项目并将状态设为已归档'});return}
  this.setData({busy:true,error:''});try{
   const {confirm}=await wx.showModal({title:'删除项目',content:'确认删除“'+project.name+'”？该操作不可撤销，删除记录会保留在日志中。'})
   if(!confirm)return
   const saved=await api.call('project.delete',{id,revision:this.data.revision},Date.now().toString(36)+Math.random().toString(36).slice(2))
   this.setData({revision:saved.revision});if(this.data.form.id===id)this.resetForm();await this.reloadData();wx.showToast({title:'项目已删除'})
  }catch(err){this.setData({error:err.message})}finally{this.setData({busy:false})}},
 async upload(){if(this.data.busy)return;this.setData({busy:true,error:''});try{
  const kind=this.data.tab==='project'?'photo':'receipt'
  if(kind==='photo'&&this.data.photos.length>=6)throw Error('最多6张图片')
  const picked=await wx.chooseMedia({count:1,mediaType:['image'],sizeType:['compressed'],sourceType:['album','camera']})
  const file=picked.tempFiles[0];if(file.size>500*1024)throw Error('请选择小于500KB的JPEG/PNG图片')
  const base64=wx.getFileSystemManager().readFileSync(file.tempFilePath,'base64')
  const result=await api.call('upload',{kind,base64})
  if(kind==='photo')this.setData({photos:this.data.photos.concat(result.fileID)});else this.setData({receipt:result.fileID})
 }catch(e){if(!/cancel/.test(e.errMsg||''))this.setData({error:e.message||e.errMsg})}finally{this.setData({busy:false})}},
 removePhoto(e){this.setData({photos:this.data.photos.filter((_,i)=>i!==Number(e.currentTarget.dataset.index))})},
 async previewReceipt(e){try{const urls=await api.call('receipt',{id:e.currentTarget.dataset.id});if(urls.length)wx.previewImage({urls});else wx.showToast({title:'暂无凭证',icon:'none'})}catch(err){this.setData({error:err.message})}},
 copyIdentity(){wx.setClipboardData({data:this.data.session.openid})},
 async bootstrap(){try{await api.call('bootstrap',{code:this.data.form.code});await this.refresh()}catch(e){this.setData({error:e.message})}},
 async exportReport(){if(this.data.busy)return;this.setData({busy:true,error:''});try{
  const f=this.data.form;const result=await api.call('export',{start:f.start||'',end:f.end||'',projectId:f.projectId||''})
  const filePath=wx.env.USER_DATA_PATH+'/公益台账-'+Date.now()+'.xlsx'
  wx.getFileSystemManager().writeFileSync(filePath,result.base64,'base64');await wx.openDocument({filePath,fileType:'xlsx',showMenu:true})
 }catch(e){this.setData({error:e.message||e.errMsg})}finally{this.setData({busy:false})}},
 exportProject(e){const i=Number(e.detail.value);this.setData({['form.projectId']:i?this.data.projects[i-1].id:''})},
 async moreLogs(){try{const logs=this.data.logs,before=logs.length?logs[logs.length-1].time:undefined;const next=await api.call('audit',{before});this.setData({logs:logs.concat(next.map(x=>({...x,date:new Date(x.time).toLocaleString()}))),hasMore:next.length===30})}catch(e){this.setData({error:e.message})}}
}))
