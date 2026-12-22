(() => {
 'use strict';
 const get = id => document.getElementById(id);
 const input=get('phrase'), notice=get('notice'), enter=get('enter');
 const network=window.fetch.bind(window);
 const encode = new TextEncoder();
 function report(msg,bad=false){notice.textContent=msg;notice.className=bad?'bad':''}
 get('peek').onclick=e=>{
   const b=e.currentTarget;
   input.type=input.type==='password'?'text':'password';
   b.setAttribute('aria-label',b.title=input.type==='password'?'显示口令':'隐藏口令');
 };
 async function read(name,signal) {
   if(!/^(?:key|library|[0-9a-f]{32})\.bin$/.test(name))throw Error('invalid');
   for(let i=0;i<3;i++){
     try {
       const controller=new AbortController();
       const timer=setTimeout(()=>controller.abort(),45000);
       const cancel=()=>controller.abort();
       if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
       try{
       const response=await network('./'+name+((name==='key.bin'||name==='library.bin')?'?r=4':''),{signal:controller.signal,cache:(name==='key.bin'||name==='library.bin')?'no-store':'default',redirect:'error',mode:'same-origin'});
       if(!response.ok)throw Error('http');
       const bytes=new Uint8Array(await response.arrayBuffer());
       if(bytes.length<29)throw Error('response');
       return bytes;
       }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
     }catch(e){if(signal?.aborted)throw e;if(i===2)throw Error('network');await new Promise(done=>setTimeout(done,450*(i+1)))}
   }
 }
 async function decrypt(bytes,key,label){
   return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:encode.encode(label)},key,bytes.subarray(12));
 }
 async function readMedia(record,key,signal) {
   if(!record)throw Error('missing');
   const parts=[];
   for(const name of record.files){
     if(signal?.aborted)throw new DOMException('已切换','AbortError');
     parts.push(await decrypt(await read(name,signal),key,name));
   }
   const blob=new Blob(parts,{type:record.type});
   if(blob.size!==record.bytes)throw Error('size');
   return blob;
 }
 function installMedia(manifest,key) {
   const objects=new Map(), pending=new Map(), slots=new WeakMap();
   const load=async (path)=>{
     if(objects.has(path))return objects.get(path);
     if(pending.has(path))return pending.get(path);
     const record=manifest[path];
     if(!record)throw Error('missing');
     const job=(async()=>{
       const url=URL.createObjectURL(await readMedia(record,key));
       objects.set(path,url);return url;
     })();
     pending.set(path,job);
     try{return await job}finally{pending.delete(path)}
   };
   function clear(el){
     slots.delete(el);el.pause();el.removeAttribute('src');el.load();
     el.removeAttribute('aria-busy');
   }
   function set(el,path){
     if(slots.get(el)?.path===path&&path)return;
     clear(el);
     if(!path)return;
     if(path.startsWith('blob:')){el.src=path;return}
     if(!Object.hasOwn(manifest,path))return;
     const slot={path,ready:null};
     slots.set(el,slot);
     if(objects.has(path)){el.src=objects.get(path);return}
     el.setAttribute('aria-busy','true');
     slot.ready=load(path).then(url=>{
       if(slots.get(el)!==slot)return;
       const time=el.currentTime;
       el.src=url;
       if(time>0)el.currentTime=time;
       el.removeAttribute('aria-busy');
       slot.ready=null;
     }).catch(()=>{
       if(slots.get(el)===slot){
         slots.delete(el);el.removeAttribute('aria-busy');
         toast('预览下载失败，请检查网络后重新选择镜头。',true);
       }
     });
   }
   async function play(el) {
     const slot=slots.get(el);
     if(slot?.ready){
       const seq=slot.seq||0;
       await slot.ready;
       if(slots.get(el)!==slot||seq!==(slot.seq||0))throw new DOMException('已切换','AbortError');
     }
     return el.play();
   }
   function pause(el){const slot=slots.get(el);if(slot)slot.seq=(slot.seq||0)+1;el.pause()}
   async function prepare(paths){
     const items=Array.from(new Set(paths)).filter(p=>manifest[p]&&!objects.has(p));
     await Promise.all(Array.from({length:Math.min(5,items.length)},async()=>{while(items.length)await load(items.pop())}));
   }
   return {set,clear,play,pause,prepare,source:el=>slots.get(el)?.path||el.getAttribute('src')};
 }
 function mount(bundle,key){
   const {css,code,html,sample,thumbs,media}=bundle;
   window.frameWeb=installMedia(media,key);
   window.frameWeb.poster=r=>thumbs[r.id]||'';
   window.FRAME_SAMPLE=sample;
   if(!location.hash)history.replaceState(null,'',location.pathname+location.search+(new URLSearchParams(location.search).has('project')?'#edit':'#lib'));
   const style=document.createElement('style');style.textContent=css;document.head.append(style);
   get('gateStyle').remove();
   document.body.className='';document.body.innerHTML=html;
   const script=document.createElement('script');script.src=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
   script.onload=()=>URL.revokeObjectURL(script.src);
   script.onerror=()=>{document.body.textContent='工作台未能启动，请使用最新版电脑浏览器刷新重试。'};
   document.head.append(script);
   window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 }
function mobileView(bundle, readClip, desktop) {
  'use strict';
  const state = bundle.sample.state;
  const fps = Number(state.fps) || 30;
  const rows = state.shots.filter(r => r.ready && !r.pending && !r.withdrawn);
  const groups = [
    ['镜头库', rows.filter(r => r.kind !== 'music' && r.admitted)],
    ['待入库', rows.filter(r => r.kind !== 'music' && !r.admitted)],
    ['总片', rows.filter(r => r.kind === 'music')]
  ];
  const root = document.createElement('main');
  root.id = 'frameMobile';
  function make(parent, tag, cls, value) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value != null) el.textContent = value;
    parent.append(el);
    return el;
  }
  function button(parent, label, fn, cls) {
    const b = make(parent, 'button', cls, label);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  make(root, 'style', '', `
    body{margin:0;background:#111214;color:#f5f4f1}
    #frameMobile{box-sizing:border-box;max-width:820px;margin:auto;background:#111214;color:#f5f4f1;
      min-height:100vh;padding:env(safe-area-inset-top,0) max(14px,env(safe-area-inset-right,0px)) calc(24px + env(safe-area-inset-bottom,0px)) max(14px,env(safe-area-inset-left,0px));
      font:15px/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;--accent:#ffb664}
    #frameMobile *{box-sizing:border-box}
    #frameMobile [hidden]{display:none!important}
    #frameMobile button{display:flex;align-items:center;justify-content:center;cursor:pointer;min-height:44px;
      padding:0 8px;font:inherit;font-size:14px;border:none;background:transparent;color:inherit;
      touch-action:manipulation;white-space:nowrap;-webkit-tap-highlight-color:transparent}
    #frameMobile button:active{background:#34302c}
    #frameMobile button:focus-visible,#frameMobile input:focus{outline:2px solid var(--accent);outline-offset:1px}
    #frameMobile button:disabled{color:#656971}
    #frameMobile .fm-row{display:flex;gap:6px;align-items:center}
    #frameMobile .fm-header{min-height:56px}
    #frameMobile .fm-brand{letter-spacing:2px;color:var(--accent);font:800 18px Arial,sans-serif;margin-right:auto}
    #frameMobile .fm-header button{color:#d2d2d4}
    #frameMobile video{display:block;aspect-ratio:16/9;max-height:48vh;max-height:48dvh;width:100%;object-fit:contain;background:black;border-radius:10px}
    #frameMobile .fm-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px;margin:12px 0 0;font-weight:600}
    #frameMobile .fm-state{flex:1;min-width:0;color:#b6b8bf;font-size:13px;font-variant-numeric:tabular-nums}
    #frameMobile .fm-nav{margin:5px 0 10px}
    #frameMobile .fm-nav button{background:#222429;border:1px solid #303338;border-radius:9px;min-width:70px}
    #frameMobile .fm-nav .fm-retry{color:var(--accent)}
    #frameMobile .fm-tabs{gap:0;border-bottom:1px solid #34353a}
    #frameMobile .fm-tabs button{flex:1;gap:5px;border-bottom:2px solid transparent;color:#a8aab2;padding:0 2px}
    #frameMobile .fm-tabs [aria-pressed=true]{border-color:var(--accent);color:var(--accent);font-weight:600}
    #frameMobile .fm-count{font:12px ui-monospace,monospace}
    #frameMobile input{display:block;width:100%;min-height:44px;margin:14px 0;padding:9px 13px;
      font:inherit;font-size:16px;line-height:1.4;background:#1d1f23;border:1px solid #33363d;border-radius:10px;color:#f4f4f5}
    #frameMobile .fm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(44%,165px),1fr));gap:16px 10px}
    #frameMobile .fm-card{display:block;min-width:0;text-align:left;padding:0;overflow:hidden;border-radius:8px}
    #frameMobile .fm-thumb{display:block;position:relative;aspect-ratio:16/9;border-radius:8px;background:#1a1c20;overflow:hidden}
    #frameMobile .fm-thumb img{display:block;width:100%;height:100%;object-fit:cover}
    #frameMobile .fm-thumb time{position:absolute;right:5px;bottom:4px;font:11px/1.6 ui-monospace,monospace;background:#09090bc9;color:white;padding:0 5px;border-radius:4px}
    #frameMobile .fm-card[aria-current=true] .fm-thumb:after{content:'';position:absolute;inset:0;border:2px solid var(--accent);border-radius:8px}
    #frameMobile .fm-card[aria-current=true]{color:var(--accent)}
    #frameMobile .fm-caption{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:7px 3px 3px}
    #frameMobile .fm-empty{grid-column:1/-1;text-align:center;color:#b6b8bf;padding:28px 0}
    @media(max-width:349px){#frameMobile .fm-nav button{min-width:0;font-size:13px;padding:0 6px}}
  `);
  const header = make(root,'div','fm-row fm-header');
  make(header,'strong','fm-brand','FRAME');
  button(header,'桌面版',()=>{dispose();desktop()});
  button(header,'退出',()=>{dispose();location.reload()});
  const video = make(root,'video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.setAttribute('playsinline','');
  const title = make(root,'h1','fm-title');
  const nav = make(root,'div','fm-row fm-nav');
  const status = make(nav,'span','fm-state');
  status.setAttribute('role','status');
  const retry = button(nav,'重试',()=>select(current,true),'fm-retry');
  retry.hidden = true;
  const prev = button(nav,'上一条',()=>step(-1));
  const next = button(nav,'下一条',()=>step(1));
  const tabs = make(root,'div','fm-row fm-tabs');
  const chips = groups.map(([label, shots], i) => {
    const b = button(tabs,label,()=>{category=i;search.value='';render();select(list[0],false)});
    make(b,'span','fm-count',String(shots.length));
    return b;
  });
  const search = make(root,'input');
  search.type='search';
  search.placeholder='搜索镜头名称或编号';
  search.setAttribute('aria-label',search.placeholder);
  search.addEventListener('input',render);
  const grid = make(root,'div','fm-grid');
  let controller,category=0, current=null, list=[], url='', version=0;
  const cards = new Map();
  const poster = r => {
    const src=bundle.thumbs[r.id];
    return typeof src==='string' && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(src) ? src : '';
  };
  const time = r => {
    const sec=Math.ceil(r.frames/fps);
    return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  };
  function update() {
    const i=list.indexOf(current);
    prev.disabled=i<=0;
    next.disabled=!list.length || i===list.length-1;
    cards.forEach((b,r)=>b.setAttribute('aria-current',String(r===current)));
  }
  function render() {
    const q=search.value.trim().toLowerCase();
    chips.forEach((b,i)=>b.setAttribute('aria-pressed',String(category===i)));
    list=groups[category][1].filter(r=>(r.title+' '+r.id).toLowerCase().includes(q));
    cards.clear();
    grid.textContent='';
    if(!list.length)make(grid,'div','fm-empty',q?'没有匹配的镜头':'暂无镜头');
    for(const r of list) {
      const b=button(grid,'',()=>{search.blur();window.scrollTo(0,0);select(r,true)},'fm-card');
      const thumb=make(b,'span','fm-thumb');
      const src=poster(r);
      if(src){
        const img=make(thumb,'img');
        img.alt=''; img.loading='lazy'; img.decoding='async'; img.src=src;
      }
      make(thumb,'time','',time(r));
      make(b,'span','fm-caption',r.title || r.id);
      cards.set(r,b);
    }
    update();
  }
  function step(delta) {
    const r=list[list.indexOf(current)+delta];
    if(r)select(r,true);
  }
  function release() {
    version++;
    if(controller)controller.abort();
    video.onerror=null;
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('poster');
    video.load();
    if(url){URL.revokeObjectURL(url);url=''}
  }
  function dispose() {
    release();
    window.removeEventListener('pagehide',release);
    window.removeEventListener('pageshow',resume);
  }
  function resume(e){if(e.persisted && current)select(current,false)}
  async function select(r,play) {
    release();
    const token=version;
    retry.hidden=true;
    current=r || null;
    update();
    title.textContent=r ? r.title || r.id : '暂无镜头';
    if(!r){status.textContent='';return}
    const src=poster(r);
    if(src)video.poster=src;
    const info=r.frames+' 帧 · '+fps+' fps';
    status.textContent='正在加载…';
    function failed(message) {
      if(token!==version)return;
      status.textContent=message;
      retry.hidden=false;
    }
    try {
      controller=new AbortController();
      const blob=await readClip('../Media/'+r.id+'_'+r.rev+'.mp4',controller.signal);
      if(token!==version || !root.isConnected)return;
      if(!blob || !blob.size)throw Error('empty');
      url=URL.createObjectURL(blob);
      video.onerror=()=>failed('无法播放此视频');
      video.src=url;
      status.textContent=info;
      if(play){
        try{await video.play()}
        catch(e){if(token===version && !video.error)status.textContent='轻触画面播放'}
      }
    }catch(e){failed('加载失败')}
  }
  window.addEventListener('pagehide',release);
  window.addEventListener('pageshow',resume);
  document.body.className='';
  document.body.textContent='';
  document.body.append(root);
  window.scrollTo(0,0);
  render();
  select(list[0],false);
}

 get('unlock').onsubmit=async e=>{
   e.preventDefault();
   if(enter.disabled)return;
   if(!window.crypto?.subtle||!window.DecompressionStream)return report('请在新版 Chrome、Edge 或 Safari 中打开 HTTPS 链接。',true);
   const phrase=input.value.trim();
   if(!phrase)return report('请输入访问口令。',true);
   let verified=false;enter.disabled=true;report('正在核对口令…');
   try{
     const envelope=await read('key.bin');
     if(envelope.length!==76)throw Error('配置未就绪');
     const seed=await crypto.subtle.importKey('raw',encode.encode(phrase),'PBKDF2',false,['deriveKey']);
     const wrap=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:envelope.slice(0,16),iterations:2000000},seed,{name:'AES-GCM',length:256},false,['decrypt']);
     const key=await crypto.subtle.importKey('raw',await decrypt(envelope.subarray(16),wrap,'key.bin'),'AES-GCM',false,['decrypt']);
     verified=true;input.value='';report('正在打开镜头库…');
     const packed=await read('library.bin');
     const compressed=await decrypt(packed.subarray(16),key,'library.bin');
     const bytes=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
     const bundle=await new Response(bytes).json();
     input.value='';
     const desktop=()=>mount(bundle,key);
     const mode=new URLSearchParams(location.search);
     const narrow=matchMedia('(max-width: 720px), (max-height: 550px) and (pointer:coarse)').matches;
     if((narrow||mode.get('view')==='mobile')&&!mode.has('project')&&mode.get('view')!=='desktop'&&(!location.hash||location.hash==='#lib')){
       mobileView(bundle,(path,signal)=>readMedia(bundle.media[path],key,signal),desktop);
     }else desktop();
   }catch(e){
     report(!verified&&e.name==='OperationError'?'口令不匹配，请向邀请人确认。':'镜头库读取失败，请刷新页面后重试。',true);
     enter.disabled=false;input.select();
   }
 };
})();
