const store=require('../../utils/store')
const navigation=require('../../utils/navigation')
const paging=require('../../utils/paging')
const {summarize}=require('../../utils/ledger')
Page({...paging.controls,data:{loading:true,error:'',filter:'全部',searchDraft:'',projectQuery:'',projects:[],announcements:[]},
 onShow(){this.refresh()},
 async refresh(force){this.setData({loading:true,error:''});try{const d=await store.load(force===true);this.snapshot=d;this.setData({summary:summarize(d.entries),announcements:d.announcements.slice().sort((a,b)=>b.date.localeCompare(a.date)),count:d.projects.length});this.applyFilter()}catch(e){this.setData({error:e.message,projects:[],announcements:[],summary:null})}finally{this.setData({loading:false})}},
 applyFilter(){const page=paging(this.snapshot.projects.filter(p=>(this.data.filter==='全部'||p.status===this.data.filter)&&paging.matchesName(p,this.data.projectQuery)),this.data.paging&&this.data.paging.number);this.setData({paging:page,projects:page.rows.map(p=>Object.assign({},p,summarize(this.snapshot.entries.filter(e=>e.projectId===p.id))))})},
 projectSearchInput(e){this.setData({searchDraft:e.detail.value})},
 searchProjects(){this.setData({projectQuery:this.data.searchDraft.trim(),paging:{number:1}});if(this.snapshot)this.applyFilter()},
 clearProjectSearch(){this.setData({searchDraft:''});this.searchProjects()},
 filter(e){this.setData({filter:e.currentTarget.dataset.value,paging:{number:1}});if(this.snapshot)this.applyFilter()},
 changePage(e){if(!this.snapshot)return;this.setData({paging:{number:Number(e.currentTarget.dataset.page)}});this.applyFilter()},
 detail(e){wx.navigateTo({url:'/pages/detail/index?id='+encodeURIComponent(e.currentTarget.dataset.id)})},
 async enter(target){try{await navigation.enter(target)}catch(e){wx.showToast({title:e.message,icon:'none'})}},
 mine(){return this.enter('mine')},
 manage(){return this.enter('manage')},
 login(){wx.navigateTo({url:'/pages/login/index'})},
 identity(){return this.enter('identity')},
 async onPullDownRefresh(){await this.refresh(true);wx.stopPullDownRefresh()}
})
