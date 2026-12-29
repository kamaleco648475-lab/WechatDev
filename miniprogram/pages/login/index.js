const api=require('../../utils/service')
const navigation=require('../../utils/navigation')
Page({data:{register:false,name:'',inviteCode:'',agreed:false,busy:false,error:''},
 onLoad(options){this.next=['mine','manage','identity'].includes(options.next)?options.next:'identity'},
 switchMode(){this.setData({register:!this.data.register,error:''})},
 input(e){this.setData({name:e.detail.value})},
 inviteInput(e){this.setData({inviteCode:e.detail.value})},
 agree(e){this.setData({agreed:e.detail.value.includes('yes')})},
 async submit(){if(this.data.busy)return;this.setData({busy:true,error:''});try{
  const result=await api.call(this.data.register?'auth.register':'auth.login',{name:this.data.name,agreed:this.data.agreed})
  api.setToken(result.token)
  if(this.data.inviteCode.trim())await api.call('invite.redeem',{code:this.data.inviteCode.trim()})
  await navigation.enter(this.next,true)
 }catch(e){this.setData({error:e.message})}finally{this.setData({busy:false})}}
})
