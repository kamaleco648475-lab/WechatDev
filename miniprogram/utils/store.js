const config=require('../config')
const {validate}=require('./ledger')
const clone=v=>JSON.parse(JSON.stringify(v))
let cache=null,fetched=0
function readCloud() {
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('云台账读取超时，请检查网络后重试')),12000)
  Promise.resolve().then(()=>wx.cloud.database({env:config.envId}).collection('ledger_public').doc('current').get())
   .then(res=>{clearTimeout(timer);resolve(res)},err=>{clearTimeout(timer);reject(err)})
 })
}
function cloudError(err) {
 const message=String(err && (err.errMsg || err.message) || '')
 if(/超时/.test(message)) return new Error(message)
 if(/permission|权限|-502003/i.test(message)) return new Error('云数据库无读取权限：请将 ledger_public 设置为所有用户可读、仅管理员可写')
 if(/not.exist|not.found|不存在|-502005/i.test(message)) return new Error('云台账尚未初始化：请创建 ledger_public 集合并导入 cloud-data/current.json，文档 ID 为 current')
 return new Error('云台账读取失败，请检查网络、环境和数据库配置。未切换为示例数据。'+(err && err.errCode ? ' 错误码：'+err.errCode : ''))
}
async function load(force) {
 if(getApp().globalData.cloudError) throw new Error(getApp().globalData.cloudError)
 if(!config.envId) throw new Error('尚未配置云环境')
 if(!force && cache && Date.now()-fetched<60000) return clone(cache)
 let res
 try {res=await readCloud()} catch(e){throw cloudError(e)}
 try {cache=validate(res.data)} catch(e){throw new Error('云台账数据格式错误：'+e.message)}
 fetched=Date.now();return clone(cache)
}
function invalidate(){cache=null;fetched=0}
module.exports={load,invalidate}
