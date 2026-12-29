function (token) {
  return (async function () {
    const call = async (action, payload) => {
      const r = (await wx.cloud.callFunction({name:'ledgerService',data:{action,payload,token,requestId:'verify_'+Date.now()+'_'+Math.random().toString(36).slice(2)}})).result;
      if (!r.ok) throw Error(action+': '+r.error);
      return r.data;
    };
    const session = await call('session');
    const initial = await call('admin');
    const report = wx.__ledgerSmokeReport = {role:session.role,projects:initial.pub.projects.length,entries:initial.pub.entries.length};
    const exported = await call('export',{});
    report.xlsxSignature = exported.base64.slice(0,4)==='UEsD';
    wx.__ledgerExportVerification = exported.base64;
    report.mine = Array.isArray(await call('mine',{}));
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1kAAAAASUVORK5CYII=';
    const media = await call('upload',{kind:'photo',base64:png});
    report.serverUpload = !!media.fileID;
    report.clientStorageReadDenied = await wx.cloud.downloadFile({fileID:media.fileID}).then(()=>false,e=>{report.storageError=e.errMsg;return /permission|权限|unauthorized|denied/i.test(e.errMsg||'')});
    const original = initial.pub.projects[0];
    if (original && (original.photos||[]).length<6) {
      const current = await call('admin');
      if (current.revision!==initial.revision) throw Error('验证期间数据已变化，停止修改');
      const saved = await call('project.save',Object.assign({},original,{photos:(original.photos||[]).concat(media.fileID),revision:current.revision}));
      try {
        report.projectPhotoURL = (await call('photos',{id:original.id})).length===(original.photos||[]).length+1;
      } finally {
        await call('project.save',Object.assign({},original,{revision:saved.revision}));
        report.projectRestored = true;
      }
    }
    const final = await call('admin');
    report.ledgerUnchanged = JSON.stringify(initial.pub.entries)===JSON.stringify(final.pub.entries);
    report.audit = (await call('audit',{})).length>0;
    return report;
  })();
}
