(async function(){
  const set=(id,msg)=>document.getElementById(id).textContent=msg;
  const canPlay=Boolean(document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'));
  const ok=Boolean(window.crypto && crypto.subtle && window.Blob && window.TextEncoder && window.DecompressionStream && canPlay);
  set('browser',ok?'正常':'建议更新浏览器');
  try{
    const res=await fetch('test.bin',{cache:'no-store'});
    if(!res.ok || (await res.arrayBuffer()).byteLength!==16384)throw Error();
    set('asset','正常');
    set('status',ok?'测试通过':'网络已连通');
  }catch(e){set('asset','读取失败');set('status','文件未能加载')}
})();
