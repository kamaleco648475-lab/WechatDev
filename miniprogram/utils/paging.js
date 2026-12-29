module.exports=function paging(rows,requested=1,size=5){
 const pages=Math.max(1,Math.ceil(rows.length/size))
 const number=Math.max(1,Math.min(pages,Math.floor(Number(requested))||1))
 return {rows:rows.slice((number-1)*size,number*size),number,pages,total:rows.length,jumpValue:String(number),error:''}
}
module.exports.controls={
 pageInput(e){this.setData({'paging.jumpValue':e.detail.value,'paging.error':''})},
 jumpPage(){
  if(this.data.busy||this.data.loading||this.data.searching||!this.data.paging)return
  const page=this.data.paging,value=String(page.jumpValue||'').trim(),number=Number(value)
  if(!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(number)||number>page.pages){this.setData({'paging.error':'请输入1至'+page.pages+'之间的整数页码'});return}
  this.changePage({currentTarget:{dataset:{page:number}}})
 }
}
module.exports.matchesName=(item,query)=>String(item.name||'').toLowerCase().includes(String(query||'').trim().toLowerCase())
