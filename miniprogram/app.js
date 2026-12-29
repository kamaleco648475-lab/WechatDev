const config = require('./config')
App({ globalData: { cloudError: '' }, onLaunch() {
  if (!config.envId) { this.globalData.cloudError = '尚未配置云环境：请在 miniprogram/config.js 填写云开发环境 ID'; return }
  if (!wx.cloud) { this.globalData.cloudError = '当前微信版本不支持云开发，请升级微信'; return }
  try { wx.cloud.init({ env: config.envId, traceUser: false }) } catch (e) { this.globalData.cloudError = '云环境初始化失败' }
}})
