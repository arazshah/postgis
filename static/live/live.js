(() => {
  'use strict';
  const $ = id => document.getElementById(id), read = id => JSON.parse($(id).textContent);
  const cfg = read('config'), tables = read('tables'), tools = read('tools'), links = read('links');
  const app = document.querySelector('.live-app'), editable = app.dataset.editable === '1';
  const csrf = document.querySelector('[name=csrfmiddlewaretoken]').value;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let layers = cfg.layers.slice(), selected = layers[0], page = 1, active = 'نقشه';
  const toolCategories=$('toolCategories')?read('toolCategories'):[];
  let tableDialog, editMode=null, editDeadline=0, editTimer=null, editBusy=false;
  const isEditing=()=>!!editMode&&Date.now()<editDeadline;
  function clearEditMode(){editMode=null;editDeadline=0;clearInterval(editTimer);editTimer=null;}
  function startEditClock(config,ttl){
    editMode=config;editDeadline=Date.now()+ttl*1000;
    clearInterval(editTimer);
    editTimer=setInterval(()=>{
      if(!isEditing()){clearEditMode();refreshTable();return;}
      const label=$('liveEditClock');if(label)label.textContent=Math.ceil((editDeadline-Date.now())/60000)+' دقیقه باقی‌مانده';
    },1000);
  }
  async function stopEditing(){
    if(editBusy)return false;
    if(!editMode)return true;
    editBusy=true;
    try{const r=await request(editMode.urls.mode,{on:false});if(!r.ok)throw Error(r.error);clearEditMode();return true;}
    catch(error){editNotice(error.message);return false;}
    finally{editBusy=false;}
  }
  function editNotice(message){
    note(message);
    if(!tableDialog?.open)return;
    const content=tableDialog.liveFrame.body;
    let status=content.querySelector('.live-edit-notice');
    if(!status){status=document.createElement('p');status.className='live-edit-notice';status.setAttribute('role','status');content.prepend(status);}
    status.textContent=message;
  }
  async function closeTable(){
    if(editBusy)return;
    if(await stopEditing())tableDialog.close();
  }
  async function applyEdit(config,change){
    if(!isEditing())throw Error('حالت ویرایش خاموش یا منقضی شده است.');
    const check=await request(config.urls.apply,{changes:[change],dry_run:true});
    if(!check.ok)throw Error(check.results?.find(item=>item.status!=='ok')?.message||check.error||'اعتبارسنجی ناموفق بود.');
    const result=await request(config.urls.apply,{changes:[change]});
    if(!result.ok)throw Error(result.results?.find(item=>item.status!=='ok')?.message||result.error||'ذخیره انجام نشد.');
    startEditClock(config,config.ttl);
    return result;
  }
  const refreshTable=()=>{if(tableDialog?.open)loadTable();};
  const state = new LiveState();
  const resultState = new LiveResults();
  let resultTab="jobs";
  const drawResults=()=>{ if(resultTab==="table") $("results").innerHTML=resultState.table; else {$("results").replaceChildren();for(const [id,job] of resultState.jobs){const row=document.createElement("p");row.textContent=`${job.title||"پردازش"} · ${job.status} · ${job.progress||0}% · ${job.message||""}`;$("results").append(row);if(job.status==="done"&&job.output)button("افزودن نتیجه به نقشه",()=>add(job.output.includes(".")?job.output:"public."+job.output),$("results"),!editable);}if(!resultState.jobs.size)$("results").textContent="هنوز پردازشی ثبت نشده است.";} };
  const markDirty = () => { if(!editable)return; state.markDirty(); $('saveState').textContent='ذخیره‌نشده'; };
  const client = new LiveClient({csrf});
  const gm = GPMap.createMulti($('map'), {...cfg,legend:false,printable:true});
  new ResizeObserver(() => gm.map.resize()).observe($('map'));
  const note = text => { $('notice').textContent = text; };
  let toolDialog;
  const panel = (title, html, glyph='settings') => {
    if (!toolDialog) {
      toolDialog = document.createElement('dialog');
      toolDialog.append($('panel'));
      document.body.append(toolDialog);
      LiveDialogs.prepare(toolDialog, {title, glyph});
    }
    const frame = toolDialog.liveFrame;
    frame.h2.textContent = title;
    frame.header.firstElementChild.innerHTML = StudioUI.icon(glyph);
    LiveDialogs.actions(frame, []);
    $('panel').innerHTML = html;
    if (!toolDialog.open) { frame.trigger=document.activeElement;toolDialog.showModal(); }
  };
  function button(label, fn, target, disabled = false) { const b = document.createElement('button'); b.textContent = label; b.disabled = disabled; b.addEventListener('click', fn); target.append(b); return b; }
  const auth = new LiveAuth({onSuccess:token=>{if(token)client.csrf=token;note('ورود انجام شد؛ اطلاعات فرم حفظ شده است. عملیات قبلی را دوباره بررسی و اجرا کنید.');},onError:message=>note(message)});
  async function request(url, body) { try{return await client.request(url, body ? {method:'POST',body} : {});}catch(error){if(error.code==='auth_required')auth.open();throw error;} }
  const workspaceId=Number(app.dataset.table.match(/live\/(\d+)/)?.[1]);
  const workflows=new LiveWorkflows({workspace:workspaceId,request,onComplete:data=>{if(data.tables){tables.splice(0,tables.length,...data.tables);}if(data.layer){layers.unshift(data.layer);gm.setLayers(layers);renderLayers();}if(data.jobsChanged)showJobs();note(data.message||'عملیات انجام شد.');}});
  function openLink(key){if(key==='satellite'){openSatellite();return;}if(key==='qgis'){if(links.qgis){const a=document.createElement('a');a.href=links.qgis;a.download='';a.click();}return;}const url=links['workflow_'+key];if(url)workflows.open({import:'ورود فایل',data:'مدیریت داده',ai:'پرسش فارسی',satellite:'تصاویر ماهواره‌ای',publish:'انتشار',ows:'WMS / WFS',rest:'REST API',survey:'برداشت میدانی',plugins:'پلاگین‌ها'}[key]||'عملیات',url);else note('این جریان هنوز برای این فضای کار در دسترس نیست.');}
  function renderLayers() {
    const el=$('layers');el.replaceChildren();
    for(const l of layers.filter(l=>l.title.toLocaleLowerCase().includes($('search').value.toLocaleLowerCase()))){
      const row=document.createElement('div');row.className='layer'+(selected?.id===l.id?' active':'');row.dataset.layerId=l.id;row.draggable=editable;
      row.ondragstart=e=>e.dataTransfer.setData('text/plain',String(l.id));row.ondragover=e=>e.preventDefault();row.ondrop=e=>{e.preventDefault();const id=Number(e.dataTransfer.getData('text/plain')),from=layers.findIndex(x=>x.id===id),to=layers.indexOf(l);if(from<0||from===to||!editable)return;const [item]=layers.splice(from,1);layers.splice(to,0,item);gm.setLayers(layers);markDirty();renderLayers();};
      const check=document.createElement('input');check.type='checkbox';check.checked=l.visible;check.setAttribute('aria-label','نمایش '+l.title);check.onchange=()=>{l.visible=check.checked;gm.setVisible(l.key,l.visible);markDirty();};
      const sw=document.createElement('i');sw.className='swatch';sw.style.background=l.style.color;
      const name=button(l.title,()=>{selected=l;page=1;renderLayers();refreshTable();},row);name.className='layer-name';name.title=l.title;name.setAttribute('aria-pressed',String(selected?.id===l.id));name.insertAdjacentHTML('afterbegin',StudioUI.icon(LiveLayers.geometryIcon(l.geomType)));name.ondblclick=()=>layerOptions(l);
      name.onkeydown=e=>{if(e.altKey&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();move(l,e.key==='ArrowUp'?-1:1);}};
      row.prepend(check,sw);const more=button('',()=>layerMenu(l,more),row);more.innerHTML=StudioUI.icon('more');more.setAttribute('aria-label','گزینه‌های لایهٔ '+l.title);more.setAttribute('aria-haspopup','menu');more.dataset.menu='layer';
      row.addEventListener('contextmenu',event=>{event.preventDefault();layerMenu(l,more,event);});
      el.append(row);
    }
    if(!layers.length)el.textContent='هنوز لایه‌ای اضافه نشده است. از افزودن داده شروع کنید.';
  }
  function layerMenu(l,anchor,event){
    selected=l;page=1;
    document.querySelectorAll('#layers .layer').forEach(row=>row.classList.toggle('active',Number(row.dataset.layerId)===l.id));
    const index=layers.indexOf(l);
    const items=[
      {icon:'target',label:'رفتن به محدودهٔ لایه',act:'zoom'},
      {icon:'table',label:'جدول توصیفی',act:'table',disabled:!links.data},
      {icon:l.visible?'eyeoff':'eye',label:l.visible?'پنهان کردن لایه':'نمایش لایه',act:'visibility'},
      {sep:true},
      {icon:'up',label:'انتقال به بالا',act:'up',disabled:!editable||index===0},
      {icon:'down',label:'انتقال به پایین',act:'down',disabled:!editable||index===layers.length-1},
      {icon:'edit',label:'تغییر نام نمایشی',act:'rename',disabled:!editable},
      {icon:'copy',label:'کپی نام جدول',act:'copy'},
      {icon:'settings',label:'ویژگی‌های لایه',act:'properties'},
      {sep:true},
      {icon:'trash',label:'حذف از پروژه',act:'remove',danger:true,disabled:!editable}
    ];
    const point=event?{getBoundingClientRect:()=>({right:event.clientX,top:event.clientY,bottom:event.clientY}),focus:()=>anchor.focus()}:anchor;
    StudioUI.menu(point,items,act=>{
      if(act==='zoom')gm.goToLayer(l.key);
      if(act==='table')showTable();
      if(act==='visibility'){l.visible=!l.visible;gm.setVisible(l.key,l.visible);markDirty();renderLayers();}
      if(act==='up'||act==='down')move(l,act==='up'?-1:1);
      if(act==='rename')renameLayer(l);
      if(act==='copy')navigator.clipboard?.writeText((l.schema||'public')+'.'+(l.table_name||l.table)).then(()=>note('نام جدول کپی شد.')).catch(()=>note('کپی نام جدول ممکن نشد.'));
      if(act==='properties')layerOptions(l);
      if(act==='remove')removeLayer(l);
    });
  }
  function renameLayer(l){
    if(!editable)return;
    const row=[...document.querySelectorAll('#layers .layer')].find(item=>Number(item.dataset.layerId)===l.id);
    const name=row?.querySelector('.layer-name');
    if(!name)return;
    const input=document.createElement('input');
    input.className='live-layer-rename';input.value=l.title;input.maxLength=120;
    input.setAttribute('aria-label','نام نمایشی لایه');
    name.replaceWith(input);input.focus();input.select();
    let finished=false;
    const finish=commit=>{
      if(finished)return;finished=true;
      const value=input.value.trim();
      if(commit&&value&&value!==l.title){l.title=value;markDirty();}
      renderLayers();
    };
    input.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key==='Escape'){event.preventDefault();finish(event.key==='Enter');}
    });
    input.addEventListener('blur',()=>finish(true));
  }
  async function removeLayer(l){
    if(!editable||!links.remove||!confirm('لایه «'+l.title+'» فقط از پروژه حذف شود؟ جدول اصلی باقی می‌ماند.'))return;
    try{
      await request(links.remove.replace('/0/','/'+l.id+'/'),new FormData());
      layers=layers.filter(x=>x.id!==l.id);
      if(selected===l){selected=layers[0];page=1;}
      gm.setLayers(layers);renderLayers();refreshTable();
      note('لایه از پروژه حذف شد.');
    }catch(error){note(error.message);}
  }
  async function layerOptions(l){
    if(links.source){try{const data=await request(links.source.replace('/0/','/'+l.id+'/'));Object.assign(l,{srid:data.source.srid,fields:data.source.fields,schema:data.source.schema,table_name:data.source.table,bbox:data.source.extent});}catch(error){note(error.message);}}
    selected=l;renderLayers();const draft=new LayerDraft(l),dialog=$('propertiesDialog'),body=$('propertiesBody');$('propertiesTitle').textContent='ویژگی‌های '+l.title;
    const preview=()=>{
      gm.setLayerStyle(l.key,draft.style);
      const sample=body.querySelector('.live-symbol-sample');
      if(sample){
        sample.style.backgroundColor=draft.style.color;
        sample.style.opacity=draft.style.opacity??1;
        sample.style.borderColor=draft.style.outline||draft.style.color;
        const size=Number(draft.style.size)||6;
        if(/POINT/i.test(l.geomType)){sample.style.width=Math.max(12,size*2)+'px';sample.style.height=sample.style.width;}
        if(/LINE/i.test(l.geomType))sample.style.height=Math.max(2,size)+'px';
      }
    };
    const field=(label,key,type,min,max)=>{
      const wrap=document.createElement('label');wrap.textContent=label;
      const input=document.createElement('input');input.type=type;input.value=draft.style[key]??'';input.disabled=!editable;
      if(min!==undefined){input.min=min;input.max=max;input.step=key==='opacity'?.05:1;}
      const value=document.createElement('output');value.className='live-field-value';
      const updateValue=()=>{value.textContent=type==='range'?Math.round(Number(input.value)*100)+'%':input.value;};
      input.oninput=()=>{draft.style[key]=type==='number'||type==='range'?Number(input.value):input.value;updateValue();preview();};
      wrap.append(input);if(['range','color'].includes(type)){updateValue();wrap.append(value);}body.append(wrap);
    };
    const tabs={
      'عمومی':()=>{const label=document.createElement('label');label.textContent='نام نمایشی';const input=document.createElement('input');input.value=draft.title;input.maxLength=120;input.disabled=!editable;input.oninput=()=>draft.title=input.value;label.append(input);body.append(label);},
      'نمایش و نمادگذاری':()=>{
        field('رنگ نماد','color','color');field('شفافیت','opacity','range',.05,1);
        if(/POINT|LINE/i.test(l.geomType))field(/LINE/i.test(l.geomType)?'اندازهٔ خط':'اندازهٔ نماد','size','number',1,40);
        field('رنگ خط دور','outline','color');
        const box=document.createElement('div');box.className='live-symbol-preview';
        const caption=document.createElement('span');caption.textContent='پیش‌نمایش نماد';
        const sample=document.createElement('span');sample.className='live-symbol-sample '+(/POINT/i.test(l.geomType)?'point':/LINE/i.test(l.geomType)?'line':'polygon');
        box.append(caption,sample);body.append(box);preview();
      },
      'منبع':()=>{const dl=document.createElement('dl');for(const [label,value] of [['نام منبع',l.table_name||l.table],['طرح‌واره',l.schema||'public'],['نوع هندسه',l.geomType],['سیستم مختصات',l.srid||'در اطلاعات فعلی موجود نیست'],['محدوده',l.bbox?.join(', ')||'در اطلاعات فعلی موجود نیست']]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;dd.dir='ltr';dl.append(dt,dd);}body.append(dl);},
      'برچسب':()=>{if(l.fields?.length){const label=document.createElement('label');label.textContent='فیلد برچسب';const select=document.createElement('select');select.disabled=!editable;select.add(new Option('بدون برچسب',''));for(const f of l.fields)select.add(new Option(f.name,f.name));select.value=draft.style.label||'';select.onchange=()=>{draft.style.label=select.value;preview();};label.append(select);body.append(label);}else field('فیلد برچسب','label','text');field('اندازهٔ برچسب','label_size','number',8,24);field('رنگ برچسب','label_color','color');const help=document.createElement('p');help.textContent='نام دقیق ستون را وارد کنید؛ ستون‌های نامعتبر هنگام ذخیره پذیرفته نمی‌شوند.';body.append(help);}
    };
    const draw=name=>{body.replaceChildren();tabs[name]();$('propertiesTabs').replaceChildren();for(const key of Object.keys(tabs)){const b=button(key,()=>draw(key),$('propertiesTabs'));b.setAttribute('aria-pressed',String(key===name));}};
    const apply=()=>{if(!editable)return;draft.apply();markDirty();renderLayers();};
    const cancel=()=>{draft.cancel();gm.setLayerStyle(l.key,draft.style);};
    $('propertiesApply').disabled=!editable;$('propertiesOK').disabled=!editable;$('propertiesApply').onclick=apply;$('propertiesOK').onclick=()=>{apply();dialog.close();};$('propertiesCancel').onclick=()=>{cancel();dialog.close();};$('propertiesClose').onclick=()=>{cancel();dialog.close();};dialog.oncancel=cancel;dialog.onclose=cancel;
    const frame=LiveDialogs.standardize(dialog,{title:'ویژگی‌های لایه',subtitle:l.title,glyph:'settings'});
    frame.description.textContent=l.title;
    frame.description.hidden=false;
    const actions=dialog.querySelector('footer');
    if(actions?.children.length) LiveDialogs.actions(frame,[...actions.children]);
    frame.trigger=document.activeElement;draw('نمایش و نمادگذاری');dialog.showModal();
  }
  function move(l,d){if(!editable)return;layers=LiveLayers.reorderLayers(layers,l.id,d);gm.setLayers(layers);renderLayers();markDirty();}
  async function add(key){if(!editable)return;try{const f=new FormData();f.set('t',key);const r=await request(links.add,f);const [schema,table]=key.split('.');if(!tables.some(t=>t.key===key)){const t={key,schema,table,geom_type:r.layer.geomType};tables.push(t);button(t.table,()=>add(t.key),$('catalog'),!editable).classList.add('catalog-item');}layers.unshift(r.layer);selected=r.layer;page=1;gm.setLayers(layers);renderLayers();gm.reveal(selected.key);note('لایه افزوده شد.');refreshTable();}catch(e){note(e.message)}}
  function catalog(){
    const dialog=$('addDialog'),list=$('addList'),picked=new Set();
    const updateCount=()=>{$('addSelected').textContent=picked.size?'افزودن '+picked.size+' لایه':'افزودن لایه‌های انتخاب‌شده';$('addSelected').disabled=!picked.size;};
    const draw=()=>{list.replaceChildren();for(const t of LiveLayers.filterTables(tables,$('catalogSearch').value,$('geometryFilter').value)){
      const row=document.createElement('label');row.className='catalog-row';const check=document.createElement('input');check.type='checkbox';check.checked=picked.has(t.key);check.onchange=()=>{check.checked?picked.add(t.key):picked.delete(t.key);updateCount();};
      const content=document.createElement('span');content.innerHTML=StudioUI.icon(LiveLayers.geometryIcon(t.geom_type));const title=document.createElement('b');title.textContent=t.title||t.table;const source=document.createElement('small');source.textContent=t.key+(layers.some(l=>(l.schema||'public')+'.'+(l.table_name||l.table)===t.key)?' — موجود در پروژه':'');content.append(title,source);row.append(check,content);list.append(row);
    }if(!list.children.length)list.textContent='داده‌ای با این فیلتر پیدا نشد.';};
    $('catalogSearch').oninput=draw;$('geometryFilter').onchange=draw;$('addSelected').onclick=async()=>{if(!picked.size){$('addNotice').textContent='حداقل یک لایه انتخاب کنید.';return;}$('addSelected').disabled=true;for(const key of picked)await add(key);$('addSelected').disabled=false;dialog.close();};
    $('addNotice').textContent='افزودن دوبارهٔ یک منبع، نسخهٔ دیگری از لایه را می‌سازد.';
    const frame=LiveDialogs.standardize(dialog,{title:'افزودن داده به نقشه',subtitle:'کاتالوگ پایگاه داده',glyph:'db'});
    LiveDialogs.actions(frame,[$('addSelected')]);
    frame.trigger=document.activeElement;updateCount();draw();dialog.showModal();
  }
  let saving=false;
  async function save(){if(!editable||saving)return;saving=true;$('save').disabled=true;const revision=state.revision;$('saveState').textContent='در حال ذخیره…';try{await request(links.save,{title:$('title').value,description:read('description'),is_public:app.dataset.public==='1',basemap:cfg.basemapKind,view:gm.getView(),layers:layers.map(l=>({id:l.id,title:l.title,visible:l.visible,style:l.style}))});state.markSaved(revision);$('saveState').textContent=state.dirty?'ذخیره‌نشده':'ذخیره شد';note('پروژه ذخیره شد.');}catch(e){$('saveState').textContent='ذخیره ناموفق؛ دوباره تلاش کنید';note(e.message)}finally{saving=false;$('save').disabled=!editable}}
  async function editAttribute(config, key, operation='update') {
    if(editBusy)return;
    editBusy=true;
    const trigger = document.activeElement;
    try {
      if (!isEditing()) throw Error('ابتدا حالت ویرایش را روشن کنید.');
      const inserting=operation==='insert';
      const row=inserting?{values:{},geometry:Object.fromEntries((config.geometry||[]).filter(g=>g.srid).map(g=>[g.column,{wkt:null,srid:g.srid}]))}:
        await request(config.urls.row + '?' + new URLSearchParams({pk:JSON.stringify(key.pk),geometry:"1"}));
      if(operation==='delete'){
        if(!confirm('این عارضه از جدول اصلی حذف می‌شود. از حذف این سطر مطمئن هستید؟'))return;
        editBusy=true;
        try{await applyEdit(config,{op:'delete',pk:key.pk,v:row.v});note('سطر حذف شد.');refreshTable();}
        finally{editBusy=false;}
        return;
      }
      const dialog = document.createElement('dialog');
      dialog.setAttribute('aria-label', 'ویرایش مشخصات سطر');
      const form = document.createElement('form');
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      const fields = config.columns.filter(column => column.writable && !column.spatial);
      const attributeInputs=[];
      for (const column of fields) {
        const label = document.createElement('label');
        label.textContent = column.name;
        const input = document.createElement('input');
        input.name = column.name;
        input.value = row.values[column.name] ?? '';
        if(inserting&&column.not_null&&!column.default&&!column.identity)input.required=true;
        if(inserting&&column.default)input.placeholder='پیش‌فرض پایگاه داده';
        input.dir = 'auto';
        label.append(input);
        const hint=document.createElement('small');hint.textContent=column.type+(column.not_null?' · الزامی':'');label.append(hint);
        let nullValue=null;
        if(!column.not_null&&!column.pk){
          const nullLabel=document.createElement('span');nullLabel.className='live-null-control';
          nullValue=document.createElement('input');nullValue.type='checkbox';nullValue.checked=!inserting&&row.values[column.name]===null;
          nullValue.setAttribute('aria-label','مقدار NULL برای '+column.name);
          input.disabled=nullValue.checked;nullValue.onchange=()=>input.disabled=nullValue.checked;
          nullLabel.append(nullValue,document.createTextNode(' NULL'));label.append(nullLabel);
        }
        attributeInputs.push({column,input,nullValue});
        form.append(label);
      }
      const geometry = [];
      for (const [column, value] of Object.entries(row.geometry || {})) {
        const label = document.createElement('label');
        label.textContent = `هندسهٔ ${column} (WKT، EPSG:${value.srid})`;
        const input = document.createElement('textarea');
        input.dir = 'ltr';
        input.rows = 4;
        input.value = value.wkt ?? '';
        label.append(input);
        form.append(label);
        const field = {column, value, input, srid:value.srid};
        geometry.push(field);
        const shape = config.geometry?.find(item => item.column === column)?.type;
        if (LiveDrawing.supports(shape)) {
          const draw = button('ترسیم روی نقشه', () => {
            try {
              LiveDrawing.open({type:shape, config:{...cfg, layers}, view:gm.getView(), onApply:wkt=>{
                input.value = wkt;
                field.srid = 4326;
                label.firstChild.nodeValue = 'هندسهٔ ' + column + ' (WKT، EPSG:4326)';
              }});
            } catch (error) { status.textContent = error.message; }
          }, form);
          draw.type = 'button';
        }
      }
      const save = button(inserting?'افزودن سطر':'ذخیرهٔ سطر', () => {}, form);
      let committed=false, savingRow=false;
      const valuesForSave=()=>Object.fromEntries(attributeInputs.flatMap(({column,input,nullValue})=>{
        const value=nullValue?.checked?null:input.value;
        if(inserting)return value!==''?[[column.name,value]]:[];
        return value!==row.values[column.name]?[[column.name,value]]:[];
      }));
      const changed=()=>Object.keys(valuesForSave()).length>0||geometry.some(({input,value})=>input.value.trim()!==(value.wkt??''));
      const canClose=()=>!savingRow&&(committed||!changed()||confirm('تغییرات ذخیره نشده است. کنار گذاشته شود؟'));
      const dismiss=()=>{if(canClose())dialog.close();};
      save.type = 'submit';
      const cancel = button('انصراف', dismiss, dialog);
      cancel.type = 'button';
      dialog.prepend(form, status);
      form.onsubmit = async event => {
        event.preventDefault();
        const values = valuesForSave();
        const spatialChanges = geometry.filter(({input,value}) => input.value.trim() !== (value.wkt ?? ''));
        if (spatialChanges.length > 1) {
          status.textContent = 'در هر ذخیره فقط یک ستون هندسه را تغییر دهید.';
          return;
        }
        const change = spatialChanges[0];
        const geom = change ? (change.input.value.trim()
          ? {column:change.column,wkt:change.input.value.trim(),srid:change.srid}
          : {column:change.column,null:true}) : undefined;
        if (!inserting&&!Object.keys(values).length && !geom) { committed=true;dialog.close(); return; }
        save.disabled = true; savingRow=true;editBusy=true;
        status.textContent='در حال اعتبارسنجی و ذخیره…';
        try {
          const change=inserting?{op:'insert',values,geom}:{op:'update',pk:key.pk,v:row.v,values,geom};
          await applyEdit(config,change);
          committed=true;dialog.close();
          note('سطر ذخیره شد.');
          refreshTable();
        } catch (error) {
          status.textContent = error.message;
        } finally {
          save.disabled = false;savingRow=false;editBusy=false;
        }
      };
      dialog.addEventListener('close', () => { dialog.remove(); trigger?.focus(); }, {once:true});
      document.body.append(dialog);
      const frame=LiveDialogs.standardize(dialog,{title:inserting?'افزودن عارضه':'ویرایش عارضه',subtitle:config.table,glyph:'edit'});
      frame.exit.onclick=dismiss;
      dialog.addEventListener('cancel',e=>{if(!canClose())e.preventDefault();});
      dialog.classList.add('live-edit-dialog');
      LiveDialogs.formActions(frame,form);
      frame.footer.prepend(cancel);
      dialog.showModal();
    } catch (error) {
      editNotice(error.message);
    } finally {editBusy=false;}
  }
  function showTable(){
    if(!tableDialog){
      tableDialog=document.createElement('dialog');
      tableDialog.className='live-table-dialog';
      const content=document.createElement('div');content.id='tableResults';
      tableDialog.append(content);
      const frame=LiveDialogs.prepare(tableDialog,{title:'جدول توصیفی',glyph:'table',size:'wide'});
      frame.exit.onclick=closeTable;
      tableDialog.addEventListener('cancel',e=>{e.preventDefault();closeTable();});
      document.body.append(tableDialog);
      tableDialog.addEventListener('close',()=>resultState.beginTable());
    }
    const frame=tableDialog.liveFrame;
    frame.description.textContent=selected?.title||'';
    frame.description.hidden=!selected;
    if(!tableDialog.open){frame.trigger=document.activeElement;tableDialog.showModal();}
    loadTable();
  }
  async function loadTable(){
    const generation=resultState.beginTable(), l=selected;
    const frame=tableDialog.liveFrame, content=$('tableResults');
    frame.body.querySelector('.live-edit-toolbar')?.remove();
    frame.body.querySelector('.live-edit-notice')?.remove();
    frame.description.textContent=l?.title||'';
    frame.description.hidden=!l;
    LiveDialogs.actions(frame,[]);
    if(!l){content.textContent='لایه‌ای انتخاب نشده است.';return;}
    if(!links.data){content.textContent='مجوز جدول در دسترس نیست.';return;}
    content.textContent='در حال خواندن جدول…';
    try{
      const t=tables.find(t=>t.schema===(l.schema||'public')&&t.table===(l.table_name||l.table))||
        tables.find(t=>(t.schema==='public'?t.table:t.key)===l.table);
      if(!t){content.textContent='جدول در کاتالوگ پیدا نشد.';return;}
      const d=await request(app.dataset.table+'?'+new URLSearchParams({schema:t.schema,table:t.table,page}));
      if(!tableDialog.open||selected!==l||generation!==resultState.generation)return;
      content.innerHTML=`<table><thead><tr>${d.columns.map(c=>`<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${d.rows.map(row=>`<tr>${row.map(v=>`<td><span class="live-cell" title="${esc(v)}">${esc(v)}</span></td>`).join('')}</tr>`).join('')}</tbody></table>`;
      const previous=document.createElement('button');previous.type='button';previous.textContent='قبلی';previous.disabled=d.page<=1;
      previous.onclick=()=>{page=d.page-1;loadTable();};
      const next=document.createElement('button');next.type='button';next.textContent='بعدی';next.disabled=d.page>=d.pages;
      next.onclick=()=>{page=d.page+1;loadTable();};
      const status=document.createElement('span');status.textContent='صفحه '+d.page+' از '+d.pages;status.className='live-table-page';
      LiveDialogs.actions(frame,[previous,status,next]);
      const config=d.edit;
      const bar=document.createElement('div');bar.className='live-edit-toolbar';
      const indicator=document.createElement('span');indicator.className='live-edit-indicator';
      if(editMode&&!config?.active)clearEditMode();
      const unlocked=isEditing()&&config?.active;
      indicator.textContent=unlocked?'حالت ویرایش فعال':'حالت محافظت‌شده · فقط خواندن';
      indicator.classList.toggle('on',!!unlocked);
      bar.append(indicator);
      if(config?.capable){
        if(unlocked){
          const clock=document.createElement('small');clock.id='liveEditClock';clock.textContent=Math.ceil((editDeadline-Date.now())/60000)+' دقیقه باقی‌مانده';bar.append(clock);
          button('افزودن عارضه',()=>editAttribute(config,null,'insert'),bar);
          button('بازگردانی آخرین ذخیره',async()=>{
            if(!isEditing()||!config.last||!confirm('آخرین ذخیره این جدول بازگردانده شود؟'))return;
            editBusy=true;
            try{const r=await request(config.urls.undo,{batch:config.last.id});if(!r.ok)throw Error(r.error);note('آخرین ذخیره بازگردانده شد.');refreshTable();}
            catch(error){editNotice(error.message);}
            finally{editBusy=false;}
          },bar,!config.last);
          button('پایان ویرایش و قفل',async()=>{if(await stopEditing())loadTable();},bar);
          const head=content.querySelector('thead tr');const cell=document.createElement('th');cell.textContent='عملیات';head.append(cell);
          content.querySelectorAll('tbody tr').forEach((row,index)=>{
            if(!d.keys?.[index])return;
            const actions=row.insertCell();actions.className='live-edit-row-actions';
            button('ویرایش',()=>editAttribute(config,d.keys[index]),actions);
            button('حذف',()=>editAttribute(config,d.keys[index],'delete'),actions).classList.add('live-edit-danger');
          });
        }else{
          const start=button('شروع ویرایش',async()=>{
            if(editBusy)return;
            if(!confirm('حالت ویرایش برای این فضای کار فعال می‌شود. تغییرات فقط پس از ذخیره اعمال خواهند شد. ادامه می‌دهید؟'))return;
            start.disabled=true;editBusy=true;
            try{const result=await request(config.urls.mode,{on:true});if(!result.ok)throw Error(result.error);startEditClock(config,result.ttl||config.ttl);loadTable();}
            catch(error){editNotice(error.message);start.disabled=false;}
            finally{editBusy=false;}
          },bar);
          start.classList.add('primary');
        }
      }else if(config?.reason){
        const reason=document.createElement('small');reason.textContent=config.reason;bar.append(reason);
      }
      frame.body.prepend(bar);
    }catch(error){if(tableDialog.open&&generation===resultState.generation)content.textContent=error.message;}
  }
  function iconFor(name){const span=document.createElement('span');span.innerHTML=StudioUI.icon(name);return span;}
  function toolList(category){
    const dock=$('toolPanel');
    let toolbox=$('liveToolbox');
    if(!toolbox){
      toolbox=document.createElement('div');toolbox.id='liveToolbox';
      toolbox.innerHTML='<input id="toolSearch" type="search" placeholder="جستجوی ابزار…" aria-label="جستجوی ابزار"><div id="toolTree"></div>';
      dock.append(toolbox);
    }
    $('panelTitle').textContent='جعبه ابزار پردازش';
    const search=$('toolSearch'), tree=$('toolTree');
    const openGroups=new Set(category?[category]:[]);
    function draw(){
      const query=search.value.trim().toLocaleLowerCase();
      const filtered=tools.filter(t=>(!query||[t.title,t.key,t.description].some(v=>String(v||'').toLocaleLowerCase().includes(query))));
      const groups=new Map();
      for(const meta of toolCategories)groups.set(meta.key,{...meta,items:[]});
      for(const t of filtered){
        if(!groups.has(t.category))groups.set(t.category,{key:t.category,title:t.category||'سایر ابزارها',icon:'settings',items:[]});
        groups.get(t.category).items.push(t);
      }
      tree.replaceChildren();
      for(const group of groups.values()){
        if(!group.items.length)continue;
        const details=document.createElement('details');details.className='live-tool-group';
        details.open=!!query||openGroups.has(group.key);
        const summary=document.createElement('summary');summary.append(iconFor('layers'),document.createTextNode(group.title));
        const count=document.createElement('span');count.textContent=group.items.length;count.className='live-tool-count';summary.append(count);
        details.append(summary);
        const list=document.createElement('div');list.className='live-tool-children';
        for(const t of group.items){
          const item=button(t.title,()=>toolForm(t),list);item.prepend(iconFor(t.icon||'settings'));item.title=t.description||t.title;
          const key=document.createElement('small');key.textContent=t.key;key.dir='ltr';item.append(key);
        }
        details.append(list);tree.append(details);
        details.addEventListener('toggle',()=>{if(!query){if(details.open)openGroups.add(group.key);else openGroups.delete(group.key);}});
      }
      if(!tree.children.length)tree.textContent='ابزاری مطابق جستجو پیدا نشد.';
    }
    search.value='';search.oninput=draw;draw();
    LivePanels.open(dock,document.activeElement);search.focus();
  }
  function openSatellite(){
    if(!links.satellite_studio){note('تصاویر ماهواره‌ای برای این فضای کار در دسترس نیست.');return;}
    const url=new URL(links.satellite_studio,location.origin);
    const bounds=gm.map.getBounds?.();
    if(bounds){
      const bbox=[bounds.getWest(),bounds.getSouth(),bounds.getEast(),bounds.getNorth()];
      if(bbox.every(Number.isFinite)&&bbox[0]>=-180&&bbox[2]<=180&&bbox[1]>=-90&&bbox[3]<=90&&bbox[0]<bbox[2]&&bbox[1]<bbox[3])url.searchParams.set('bbox',bbox.join(','));
    }
    url.searchParams.set('open','1');
    const dialog=document.createElement('dialog');dialog.className='live-satellite-dialog';
    const frame=document.createElement('iframe');frame.title='سامانه کامل تصاویر ماهواره‌ای';frame.src=url.href;
    dialog.append(frame);
    LiveDialogs.prepare(dialog,{title:'تصاویر ماهواره‌ای',subtitle:'انتخاب محدوده، منبع، تصویر و محصول',glyph:'satellite',size:'wide'});
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();
  }
  function toolForm(t){
    panel(t.title,`<p class="live-tool-description">${esc(t.description)}</p><form id="toolForm"></form>`,t.icon||'settings');const f=$('toolForm'),groups={};
    for(const [key,title]of [['input','ورودی‌ها'],['settings','تنظیمات'],['advanced','پیشرفته']]){const group=document.createElement(key==='advanced'?'details':'fieldset'),heading=document.createElement(key==='advanced'?'summary':'legend');heading.textContent=title;group.append(heading);f.append(group);groups[key]=group;}
    for(const p of t.params){
      const label=document.createElement('label');label.textContent=p.label;label.className=p.wide?'wide':'';let input;
      if(['layer','choice'].includes(p.kind)){input=document.createElement('select');const opts=p.kind==='choice'?p.choices:tables.filter(x=>!p.geom||String(x.geom_type).toLowerCase().includes(p.geom)).map(x=>[x.key,x.title||x.key]);if(!p.required)input.add(new Option(p.empty||'انتخاب نشده',''));for(const [value,title]of opts)input.add(new Option(title,value));const selectedKey=selected&&(selected.schema||'public')+'.'+(selected.table_name||selected.table);if(p.kind==='layer'&&opts.some(([key])=>key===selectedKey))input.value=selectedKey;else if(p.default!==undefined&&p.default!=='')input.value=p.default;}
      else{input=document.createElement('input');input.type=p.kind==='bool'?'checkbox':p.kind==='number'?'number':'text';if(p.kind==='number')input.step='any';if(p.kind==='bool'){input.checked=LiveTools.initialValue(p);input.value='on';}else input.value=LiveTools.initialValue(p);}
      input.name=p.name;input.required=p.required&&p.kind!=='bool';input.placeholder=p.placeholder||'';label.append(input);if(p.kind==='layer')LiveDialogs.searchableSelect(input);if(p.unit){const unit=document.createElement('small');unit.textContent=p.unit;label.append(unit);}if(p.help){const help=document.createElement('small');help.textContent=p.help;label.append(help);}groups[LiveTools.paramGroup(p)]?.append(label);
    }
    const output=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent='خروجی';const label=document.createElement('label');label.textContent='نام جدول خروجی';const out=document.createElement('input');out.name='output';out.value=t.key+'_result';out.required=true;out.dir='ltr';label.append(out);output.append(legend,label);f.append(output);
    const errors=document.createElement('div');errors.setAttribute('role','alert');f.append(errors);const run=document.createElement('button');run.type='submit';run.className='primary';run.textContent='اجرای ابزار';f.append(run);LiveDialogs.formActions(toolDialog.liveFrame,f);
    f.onsubmit=async e=>{e.preventDefault();run.disabled=true;errors.replaceChildren();const data=new FormData(f);data.set('key',t.key);try{const result=await request(app.dataset.tool,data);note('تحلیل در صف قرار گرفت.');toolDialog.close();showJobs();poll(result.url);}catch(error){errors.textContent=error.message;for(const [name,message]of Object.entries(error.fields||{})){const input=f.elements.namedItem(name);if(input){const help=document.createElement('small');help.textContent=message;help.className='field-error';input.setAttribute('aria-invalid','true');input.parentElement.append(help);}}}finally{run.disabled=false;}};
  }
  async function poll(url){try{const d=await request(url);resultState.setJob(url,d);if(resultTab==='jobs')drawResults();if(['queued','running'].includes(d.status)){setTimeout(()=>poll(url),2500);return;}note(d.status==='done'?'پردازش پایان یافت.':d.message||'پردازش پایان یافت.');}catch(e){note(e.message)}}
  async function showJobs(){document.querySelector('.bottom').classList.remove('collapsed');resultTab='jobs';drawResults();if(!links.history)return;try{const data=await request(links.history);for(const job of data.jobs||[])resultState.setJob(job.id,job);drawResults();}catch(e){note(e.message)}}
  function showPublish(){
    const dialog=document.createElement('dialog');dialog.className='live-project-dialog';dialog.setAttribute('aria-label','انتشار لایه');const title=document.createElement('h2');title.textContent='انتشار Vector Tile';dialog.append(title);button('بستن',()=>dialog.close(),dialog);const form=document.createElement('form'),label=document.createElement('label'),select=document.createElement('select');label.textContent='لایهٔ منبع';for(const table of tables)select.add(new Option(table.title||table.key,table.key));label.append(select);form.append(label);const visibility=document.createElement('label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.name='public';visibility.append(checkbox,document.createTextNode('انتشار عمومی — بدون کلید در دسترس همه خواهد بود'));form.append(visibility);const status=document.createElement('p');status.setAttribute('role','status');form.append(status);const run=button('انتشار لایه',()=>{},form,!editable);run.type='submit';form.onsubmit=async e=>{e.preventDefault();run.disabled=true;const [schema,...name]=select.value.split('.');const data=new FormData(form);data.set('schema',schema);data.set('table',name.join('.'));try{const result=await request(links.publish_api,data);status.textContent=result.message||'لایه منتشر شد.';}catch(error){status.textContent=error.message;}finally{run.disabled=!editable;}};dialog.append(form);document.body.append(dialog);dialog.onclose=()=>dialog.remove();const frame=LiveDialogs.standardize(dialog,{title:'انتشار Vector Tile',glyph:'layers'});LiveDialogs.formActions(frame,form);dialog.showModal();
  }
  async function showProjects(){
    const dialog=document.createElement('dialog');dialog.className='live-project-dialog';dialog.setAttribute('aria-label','پروژه‌ها');const close=button('بستن',()=>dialog.close(),dialog);const title=document.createElement('h2');title.textContent='پروژه‌های فضای کار';dialog.append(title);const content=document.createElement('div');dialog.append(content);document.body.append(dialog);dialog.onclose=()=>dialog.remove();const frame=LiveDialogs.standardize(dialog,{title:'پروژه‌های فضای کار',glyph:'layers'});dialog.showModal();
    const go=url=>{if(state.dirty&&!confirm('تغییرات ذخیره‌نشده دارید. از پروژه خارج می‌شوید؟'))return;const parsed=new URL(url,location.origin);if(parsed.origin!==location.origin||!parsed.pathname.startsWith('/live/'))return;location.href=parsed.href;};
    try{const data=await request(links.projects);for(const project of data.projects)button(project.title,()=>go(project.url),content);if(!data.projects.length)content.textContent='هنوز پروژه‌ای وجود ندارد.';
    if(editable){const form=document.createElement('form'),label=document.createElement('label'),input=document.createElement('input');label.textContent='نام پروژه جدید';input.name='title';input.required=true;input.maxLength=120;label.append(input);form.append(label);const create=button('ساخت پروژه',()=>{},form);create.type='submit';form.onsubmit=async e=>{e.preventDefault();create.disabled=true;try{const result=await request(links.projects,new FormData(form));go(result.project.url);}catch(error){note(error.message);}finally{create.disabled=false;}};frame.body.append(form);LiveDialogs.formActions(frame,form);}}catch(error){content.textContent=error.message;}frame.exit.focus();
  }
  function showPrintPreview() {
    const dialog = document.createElement('dialog');
    dialog.className = 'live-print-dialog';
    dialog.setAttribute('aria-label', 'پیش‌نمایش چاپ نقشه');
    const title = document.createElement('h2');
    title.textContent = $('title').value || 'نقشه';
    const image = document.createElement('img');
    image.alt = 'نمای فعلی نقشه';
    image.src = gm.map.getCanvas().toDataURL('image/png');
    const legend = document.createElement('ul');
    for (const layer of layers.filter(item => item.visible)) {
      const row = document.createElement('li');
      const swatch = document.createElement('i');
      swatch.className = 'swatch';
      swatch.style.backgroundColor = layer.style.color;
      row.append(swatch, document.createTextNode(layer.title));
      legend.append(row);
    }
    const attribution = document.createElement('p');
    attribution.textContent = $('map').querySelector('.maplibregl-ctrl-attrib-inner')?.textContent || 'PostGIS';
    const scale = document.createElement('p');
    scale.textContent = $('map').querySelector('.maplibregl-ctrl-scale')?.textContent || '';
    const paper=document.createElement('div');paper.className='live-print-paper';
    paper.append(title,image,scale,legend,attribution);
    const settings=document.createElement('div');settings.className='live-print-settings';
    const titleLabel=document.createElement('label');titleLabel.textContent='عنوان گزارش';
    const titleInput=document.createElement('input');titleInput.value=title.textContent;titleInput.oninput=()=>title.textContent=titleInput.value;titleLabel.append(titleInput);
    const orientation=document.createElement('select');orientation.append(new Option('افقی','landscape'),new Option('عمودی','portrait'));
    const paperSize=document.createElement('select');paperSize.append(new Option('A4','A4'),new Option('A3','A3'));
    const pageStyle=document.createElement('style');document.head.append(pageStyle);
    const updatePaper=()=>{
      paper.classList.toggle('portrait',orientation.value==='portrait');
      pageStyle.textContent='@page {size:'+paperSize.value+' '+orientation.value+';margin:12mm}';
    };
    orientation.onchange=updatePaper;paperSize.onchange=updatePaper;updatePaper();
    const sizeLabel=document.createElement('label');sizeLabel.textContent='اندازه کاغذ';sizeLabel.append(paperSize);
    const orientationLabel=document.createElement('label');orientationLabel.textContent='جهت صفحه';orientationLabel.append(orientation);
    const legendLabel=document.createElement('label');const showLegend=document.createElement('input');showLegend.type='checkbox';showLegend.checked=true;showLegend.onchange=()=>legend.hidden=!showLegend.checked;legendLabel.append(showLegend,document.createTextNode(' نمایش راهنما'));
    settings.append(titleLabel,sizeLabel,orientationLabel,legendLabel);
    const layout=document.createElement('div');layout.className='live-print-layout';layout.append(paper,settings);dialog.append(layout);
    const print=button('چاپ نقشه', () => window.print(), dialog);print.classList.add('primary');
    const frame=LiveDialogs.prepare(dialog,{title:'پیش‌نمایش چاپ نقشه',glyph:'print',size:'wide'});
    LiveDialogs.actions(frame,[print]);
    dialog.addEventListener('close', () => {pageStyle.remove();dialog.remove();}, {once:true});
    document.body.append(dialog);
    dialog.showModal();
  }
  const menus={پروژه:[['باز کردن پروژه',showProjects],['ذخیره',save]],نقشه:[['نمای کامل',()=>gm.fit()],['بزرگ‌نمایی',()=>gm.map.zoomIn()],['کوچک‌نمایی',()=>gm.map.zoomOut()],['ویژگی لایه',()=>selected&&layerOptions(selected)],['نقشه پایه',()=>{panel('نقشه پایه','<div id="bases"></div>');for(const b of ['osm','iran'])button(b,()=>{gm.setBasemap(b);cfg.basemapKind=b;markDirty();},$('bases'));}]],داده:[['افزودن لایه',catalog],['ورود فایل',()=>openLink('import')],['جدول توصیفی',showTable],['مدیریت جدول',showTable]],ویرایش:[['ویرایش داده',showTable],['سبک لایه',()=>selected&&layerOptions(selected)]],تحلیل:[['حریم (Buffer)',()=>{const t=tools.find(x=>x.key==='buffer');if(t)toolForm(t);else toolList()}],['مجاورت',()=>toolList('proximity')],['همپوشانی',()=>toolList('overlay')],['هندسه',()=>toolList('geometry')],['آمار مکانی',()=>toolList('stats')],['شبکه',()=>toolList('network')],['همه ابزارها',()=>toolList()]],ماهواره:[['تصاویر ماهواره‌ای',()=>openLink('satellite')]],GeoAI:[['پرسش فارسی',()=>openLink('ai')]],انتشار:[['Vector Tile',showPublish],['WMS / WFS',()=>openLink('ows')],['REST API',()=>openLink('rest')],['خروجی QGIS',()=>openLink('qgis')]],گزارش:[['چاپ و گزارش',showPrintPreview]],پلاگین‌ها:[['بازارچه',()=>openLink('plugins')],['برداشت میدانی',()=>openLink('survey')]]};
  function ribbon(){
    const focused=document.activeElement?.dataset.tab;
    $('tabs').replaceChildren();$('ribbon').replaceChildren();
    for(const k of Object.keys(menus)){
      const b=button(k,()=>{active=k;ribbon()},$('tabs'));b.dataset.tab=k;b.id='tab-'+Object.keys(menus).indexOf(k);b.setAttribute('role','tab');b.setAttribute('aria-selected',String(k===active));b.tabIndex=k===active?0:-1;
      b.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const names=Object.keys(menus),i=names.indexOf(k);active=names[e.key==='Home'?0:e.key==='End'?names.length-1:(i+(e.key==='ArrowLeft'?1:-1)+names.length)%names.length];ribbon();$('tabs').querySelector('[aria-selected="true"]').focus();};
      if(k===active)b.classList.add('active');if(focused===k)b.focus();
    }
    const groups=new Map();
    for(const [name,fn] of menus[active]){
      const cmd=LiveCommands[name];if(!cmd)throw Error('Unknown Live command: '+name);
      if(!groups.has(cmd.group)){const group=document.createElement('section');group.className='ribbon-group';const actions=document.createElement('div'),caption=document.createElement('small');caption.textContent=cmd.group;group.append(actions,caption);$('ribbon').append(group);groups.set(cmd.group,actions);}
      const b=button(name,fn,groups.get(cmd.group));b.title=name;b.insertAdjacentHTML('afterbegin',StudioUI.icon(cmd.icon));
    }
  }
  const contentsView=(catalogActive)=>{$('contentsView').hidden=catalogActive;$('catalogView').hidden=!catalogActive;$('catalogTab').setAttribute('aria-pressed',String(catalogActive));$('contentsTab').setAttribute('aria-pressed',String(!catalogActive));};
  document.querySelector('.live-top strong').prepend(iconFor('layers'));
  for(const [id,glyph] of [['save','save'],['contentsTab','layers'],['catalogTab','db'],['add','plus'],['catalogAdd','search'],['fit','expand'],['panelToggle','settings'],['attributes','table'],['jobs','chart']]){
    $(id).prepend(iconFor(glyph));
  }
  $('contentsTab').onclick=()=>contentsView(false);$('catalogTab').onclick=()=>contentsView(true);$('catalogAdd').onclick=catalog;$('contentsToggle').onclick=()=>{$('contentsPanel').classList.add('open');$('contentsClose').focus();};$('contentsClose').onclick=()=>{$('contentsPanel').classList.remove('open');$('contentsToggle').focus();};
  $('add').onclick=catalog;$('search').oninput=renderLayers;$('save').onclick=save;$('fit').onclick=()=>gm.fit();$('attributes').onclick=()=>showTable();$('jobs').onclick=showJobs;$('collapse').onclick=()=>document.querySelector('.bottom').classList.toggle('collapsed');$('panelToggle').onclick=()=>{const dock=$('toolPanel');if(dock.classList.contains('hidden'))toolList();else LivePanels.close(dock);};$('panelClose').onclick=()=>LivePanels.close(document.querySelector('.details'));document.querySelector('.details').addEventListener('keydown',e=>{if(e.key==='Escape')LivePanels.close(document.querySelector('.details'));});$('title').oninput=()=>{markDirty()};gm.map.on('moveend',markDirty);gm.map.on('mousemove',e=>{$('coords').textContent=e.lngLat.lat.toFixed(5)+'°, '+e.lngLat.lng.toFixed(5)+'°';});document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();save()}});window.addEventListener('beforeunload',e=>{if(state.dirty){e.preventDefault();e.returnValue=''}});for(const t of tables)button(t.table,()=>add(t.key),$('catalog'),!editable).classList.add('catalog-item');ribbon();renderLayers();drawResults();
})();
