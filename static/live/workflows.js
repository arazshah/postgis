(function(root){
 'use strict';
 function workflowURL(value,origin,workspace){const url=new URL(value,origin);if(url.origin!==origin||!url.pathname.startsWith(`/live/${workspace}/workflow/`))throw Error('مسیر عملیات معتبر نیست.');return url.href;}
 class LiveWorkflows{
  constructor({workspace,request,onComplete}){this.workspace=workspace;this.request=request;this.onComplete=onComplete;}
  async open(title,url){
   const dialog=document.createElement('dialog');
   dialog.className='live-workflow-dialog';
   const body=document.createElement('div');
   body.textContent='در حال بارگذاری…';
   dialog.append(body);
   const glyphs={'پرسش فارسی':'spark','ورود فایل':'upload','تصاویر ماهواره‌ای':'satellite','WMS / WFS':'globe','REST API':'code','برداشت میدانی':'point','بازارچه':'cube'};
   const frame=LiveDialogs.prepare(dialog,{title,glyph:glyphs[title]||'settings',size:'wide'});
   let restController=null, restSelection=null;
   frame.exit.onclick=()=>{if(!restController||restController.canLeave())dialog.close();};
   dialog.addEventListener('cancel',e=>{if(restController&&!restController.canLeave())e.preventDefault();});
   document.body.append(dialog);
   dialog.addEventListener('close',()=>dialog.remove(),{once:true});
   dialog.showModal();

   const load=async(value,form)=>{
    try{
     body.setAttribute('aria-busy','true');
     body.querySelector('.live-workflow-error')?.remove();
     const safe=workflowURL(value,location.origin,this.workspace);
     const data=await this.request(safe,form);
     if(!dialog.open)return;
     if(data.next){await load(data.next);return;}
     if(data.html){
      const parsed=new DOMParser().parseFromString(data.html,'text/html');
      for(const el of parsed.querySelectorAll('script,iframe,object,embed'))el.remove();
      body.replaceChildren(...[...parsed.body.childNodes].map(n=>document.importNode(n,true)));
      for(const el of body.querySelectorAll('*'))for(const attr of [...el.attributes])if(attr.name.startsWith('on'))el.removeAttribute(attr.name);
      const forms=body.querySelectorAll('form');
      const rest=body.querySelector('[data-live-rest]');
      restController=null;
      if(rest)restController=LiveRest.enhance(rest,frame,restSelection);
      for(const item of forms){
       item.onsubmit=async e=>{
        e.preventDefault();
        if(restController&&!restController.confirmSubmit(item))return;
        const values=new FormData(item,e.submitter);
        const restState=restController;
        if(restState){restSelection=restState.key();restState.setBusy(true);}
        const enabled=[...item.elements].filter(button=>button.tagName==='BUTTON'&&!button.disabled);
        for(const button of enabled)button.disabled=true;
        try{await load(item.getAttribute('action')||safe,values);}
        finally{restState?.setBusy(false);for(const button of enabled)if(button.isConnected)button.disabled=false;}
       };
      }
      if(!rest)LiveDialogs.formActions(frame,forms.length===1?forms[0]:null);
      LiveDialogs.enhancePicker(body.querySelector('[data-live-layer-picker]'));
      for(const link of body.querySelectorAll('a[href]'))link.onclick=e=>{
       const destination=new URL(link.href,location.origin);
       if(link.hasAttribute('data-live-invoice')&&destination.origin===location.origin&&/^\/billing\/invoice\/[a-zA-Z0-9_-]+\/$/.test(destination.pathname))return;
       e.preventDefault();load(link.getAttribute('href'));
      };
     }else{
      LiveDialogs.actions(frame,[]);
      body.textContent=data.message||'عملیات انجام شد.';
     }
     if(data.pending){
      const refresh=document.createElement('button');
      refresh.type='button';refresh.textContent='به‌روزرسانی وضعیت';refresh.onclick=()=>load(safe);
      LiveDialogs.actions(frame,[refresh]);
     }
     if(data.catalogChanged||data.layersChanged||data.jobsChanged)this.onComplete(data);
    }catch(error){
     const message=document.createElement('p');
     message.className='live-workflow-error';
     message.setAttribute('role','alert');message.textContent=error.message;
     body.prepend(message);
    }finally{body.removeAttribute('aria-busy');}
   };
   await load(url);
  }
 }
 root.LiveWorkflows=LiveWorkflows;if(typeof module!=='undefined')module.exports={workflowURL};
})(typeof window!=='undefined'?window:globalThis);
