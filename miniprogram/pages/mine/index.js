const api=require('../../utils/service')
const paging=require('../../utils/paging')
const {money}=require('../../utils/ledger')
Page(require('../../utils/navigation').protectedPage('mine',{...paging.controls,data:{loading:true,searching:false,error:'',openid:'',query:'',records:[]},

 async refresh(initialSession){if(this.data.searching)return;this.setData({searching:true,error:''});try{
  if(initialSession&&initialSession.loggedIn)this.setData({openid:initialSession.openid})
  const rows=await api.call('mine',{query:this.data.query.trim()})
  this.records=rows.map(e=>({...e,amount:money(e.cents)}));this.renderRecords(1)
 }catch(e){this.setData({error:e.message})}finally{this.setData({loading:false,searching:false})}},
 input(e){this.setData({query:e.detail.value})},
 renderRecords(number){const page=paging(this.records||[],number);this.setData({paging:page,records:page.rows})},
 changePage(e){if(this.data.searching)return;this.renderRecords(Number(e.currentTarget.dataset.page))},
 copyIdentity(){if(this.data.openid)wx.setClipboardData({data:this.data.openid})}
}))
