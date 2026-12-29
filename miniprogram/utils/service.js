const config=require('../config')
let token=''
function setToken(value){token=value||''}
async function call(action,payload={},requestId=''){
 const response=await wx.cloud.callFunction({name:'ledgerService',config:{env:config.envId},data:{action,payload,requestId,token}})
 const result=response.result
 if(!result||!result.ok)throw Error(result&&result.error||'云服务未部署或暂不可用')
 if(/\.save$|\.delete$/.test(action))require('./store').invalidate()
 return result.data
}
module.exports={call,setToken,hasToken:()=>!!token}
