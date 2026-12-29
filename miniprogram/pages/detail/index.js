const store=require('../../utils/store')
const {summarize,money}=require('../../utils/ledger')
const api=require('../../utils/service')
const paging=require('../../utils/paging')
Page({...paging.controls,data:{loading:true,error:'',filter:'all',entries:[]},
 onLoad(options){this.id=options.id},onShow(){this.refresh();this.loadPhotos()},
 async loadPhotos(){try{this.setData({photos:await api.call('photos',{id:this.id}),photoError:''})}catch(e){this.setData({photos:[],photoError:'项目图片暂不可用'})}},
 previewPhoto(e){wx.previewImage({urls:this.data.photos,current:e.currentTarget.dataset.url})},
 async refresh(){this.setData({loading:true,error:''});try{const d=await store.load();const p=d.projects.find(p=>p.id===this.id);if(!p)throw new Error('项目不存在或已移除');this.entries=d.entries.filter(e=>e.projectId===p.id).sort((a,b)=>b.date.localeCompare(a.date)).map(e=>Object.assign({},e,{amount:money(e.cents)}));this.setData({project:p,summary:summarize(this.entries)});this.applyFilter()}catch(e){this.setData({error:e.message,project:null,entries:[]})}finally{this.setData({loading:false})}},
 filter(e){this.setData({filter:e.currentTarget.dataset.value,paging:{number:1}});this.applyFilter()},
 changePage(e){if(!this.entries)return;this.setData({paging:{number:Number(e.currentTarget.dataset.page)}});this.applyFilter()},
 applyFilter(){const page=paging(this.entries.filter(e=>this.data.filter==='all'||e.type===this.data.filter),this.data.paging&&this.data.paging.number);this.setData({paging:page,entries:page.rows})}
})
