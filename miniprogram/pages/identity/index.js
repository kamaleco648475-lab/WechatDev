const api=require('../../utils/service')
Page(require('../../utils/navigation').protectedPage('identity',{data:{loading:true,busy:false,error:'',session:{},roleName:'',name:'',inviteCode:'',inviteLabel:'',newInvite:null,invites:[],users:[],applications:[],application:null,reason:''},

 async refresh(initialSession){this.setData({error:''});try{const session=initialSession&&initialSession.loggedIn?initialSession:await api.call('session');if(!session.loggedIn){this.setData({authReady:false,session:{},newInvite:null});await wx.redirectTo({url:'/pages/login/index?next=identity'});return}this.setData({session,name:this.initialized?this.data.name:session.name,roleName:({super:'管理员',finance:'财务管理员',visitor:'普通用户'})[session.role]});if(session.role==='super'){const data=await api.call('users');this.setData({users:data.users,invites:data.invites,applications:data.applications,revision:data.revision})}else {const status=await api.call('admin.application');this.setData({newInvite:null,users:[],invites:[],applications:[],application:status.application})};this.initialized=true}catch(e){this.setData({error:e.message})}finally{this.setData({loading:false})}},
 input(e){this.setData({[e.currentTarget.dataset.key]:e.detail.value})},
 async mutate(action,payload){if(this.data.busy)return;this.setData({busy:true,error:''});try{
  const result=await api.call(action,payload,Date.now().toString(36)+Math.random().toString(36).slice(2))
  if(result.revision!==undefined)this.setData({revision:result.revision})
  if(action==='profile.save'){const name=payload.name.trim();this.setData({name,'session.name':name,users:this.data.users.map(u=>u.openid===this.data.session.openid?{...u,name}:u)})}
  if(action==='invite.create')this.setData({newInvite:result,inviteLabel:'',invites:this.data.invites.concat({id:result.id,label:payload.label,time:Date.now()})})
  if(action==='invite.remove')this.setData({invites:this.data.invites.filter(x=>x.id!==payload.id),newInvite:this.data.newInvite&&this.data.newInvite.id===payload.id?null:this.data.newInvite})
  if(action==='admin.apply')this.setData({application:result.application,reason:''})
  if(action==='admin.review')this.setData({applications:this.data.applications.filter(x=>x.id!==payload.id)})
  if(action==='user.remove'||action==='invite.redeem'||action==='admin.review'){
   if(action==='user.remove')this.setData({users:this.data.users.filter(u=>u.openid!==payload.openid)})
   if(action==='invite.redeem')this.setData({inviteCode:''})
   const session=await api.call('session');this.setData({session,roleName:({super:'管理员',finance:'财务管理员',visitor:'普通用户'})[session.role]})
   if(session.role==='super'){const data=await api.call('users');this.setData({users:data.users,invites:data.invites,applications:data.applications,revision:data.revision})}else this.setData({users:[],invites:[],applications:[],newInvite:null})
  }
  wx.showToast({title:'已保存'})
 }catch(e){this.setData({error:e.message})}finally{this.setData({busy:false})}},
 saveName(){return this.mutate('profile.save',{name:this.data.name})},
 applyAdmin(){return this.mutate('admin.apply',{reason:this.data.reason})},
 review(e){return this.mutate('admin.review',{id:e.currentTarget.dataset.id,decision:e.currentTarget.dataset.decision})},
 async checkApplication(){if(this.data.busy)return;this.setData({busy:true,error:''});try{
  const session=await api.call('session');this.setData({session,roleName:({super:'管理员',finance:'财务管理员',visitor:'普通用户'})[session.role]})
  const status=await api.call('admin.application');this.setData({application:status.application})
  if(session.role==='super'){const data=await api.call('users');this.setData({users:data.users,invites:data.invites,applications:data.applications,revision:data.revision})}
 }catch(e){this.setData({error:e.message})}finally{this.setData({busy:false})}},
 createInvite(){return this.mutate('invite.create',{label:this.data.inviteLabel.trim()||'管理员邀请'})},
 redeem(){return this.mutate('invite.redeem',{code:this.data.inviteCode.trim()})},
 removeInvite(e){return this.mutate('invite.remove',{id:e.currentTarget.dataset.id})},
 copyInvite(){if(this.data.newInvite)wx.setClipboardData({data:this.data.newInvite.code})},
 removeUser(e){return this.mutate('user.remove',{openid:e.currentTarget.dataset.id,revision:this.data.revision})},
 copy(){wx.setClipboardData({data:this.data.session.openid})},
 async logout(){try{await api.call('auth.logout');api.setToken('');await wx.reLaunch({url:'/pages/home/index'})}catch(e){this.setData({error:e.message})}}
}))
