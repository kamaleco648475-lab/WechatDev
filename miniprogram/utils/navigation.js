const api=require('./service')
const targets=['identity','mine','manage']
let prepared=null,navigating=false
async function enter(target,replace=false){
 if(!targets.includes(target)||navigating)return
 navigating=true
 try{
  const session=await api.call('session')
  const url=session.loggedIn?'/pages/'+target+'/index':'/pages/login/index?next='+target
  prepared=session.loggedIn?{target,session}:null
  await (replace?wx.redirectTo({url}):wx.navigateTo({url}))
 }catch(e){prepared=null;throw e}finally{navigating=false}
}
async function resolve(target){
 if(prepared&&prepared.target===target){const session=prepared.session;prepared=null;return session}
 const session=await api.call('session')
 if(session.loggedIn)return session
 await wx.redirectTo({url:'/pages/login/index?next='+target})
 return null
}
function protectedPage(target,definition){
 const load=definition.onLoad
 return {...definition,data:{...definition.data,authReady:false,authError:''},
  async onLoad(options){this.entryOptions=options;await this.authenticate(load,target)},
  async authenticate(original=load,page=target){
   this.setData({authError:''})
   try{const session=await resolve(page);if(!session)return;this.setData({authReady:true});if(original)await original.call(this,this.entryOptions||{});await this.refresh(session)}
   catch(e){this.setData({authError:e.message})}
  },
  retryAuthentication(){return this.authenticate()},
  onShow(){if(this.data.authReady&&!api.hasToken()){this.setData({authReady:false});prepared=null;wx.redirectTo({url:'/pages/login/index?next='+target})}}
 }
}
module.exports={enter,protectedPage}
