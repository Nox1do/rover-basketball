// ==UserScript==
// @name         7M Mobile Lab
// @namespace    rover.tools.7m.mobile
// @version      0.0.2
// @description  Diagnóstico de latencia HTTP Android de SportsDT
// @match        https://basket.7msport.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      api-intl.7mdt.com
// @run-at       document-idle
// @noframes
// ==/UserScript==
(()=>{'use strict';
function core(){
  function wire(bytes){
    if(!(bytes instanceof Uint8Array)||bytes.length>16*1024*1024)throw Error("Tamaño inválido");
    let i=0;const fields=[];
    const v=()=>{let n=0n;for(let k=0;k<10;k++){if(i>=bytes.length)throw Error("Varint truncado");const b=bytes[i++];if(k===9&&b>1)throw Error("Varint inválido");n|=BigInt(b&127)<<BigInt(k*7);if(!(b&128))return n;}throw Error("Varint inválido");};
    while(i<bytes.length){
      const tag=v(),f=Number(tag>>3n),w=Number(tag&7n);
      if(f<1||f>536870911)throw Error("Etiqueta inválida");
      let value;
      if(w===0)value=v();
      else if(w===2||w===1||w===5){
        const n=w===2?v():BigInt(w===1?8:4);
        if(n>BigInt(bytes.length-i))throw Error("Campo truncado");
        value=bytes.subarray(i,i+Number(n));i+=Number(n);
      }else throw Error("Wire type "+w);
      fields.push({f,w,value});
    }return fields;
  }
  function inspect(bytes){
  try{
    const top=wire(bytes);
    const str=b=>{if(!b)return "";try{return decodeURIComponent(Array.from(b,x=>"%"+x.toString(16).padStart(2,"0")).join(""));}catch{return Array.from(b,x=>String.fromCharCode(x)).join("");}};
    const field=(f,w)=>top.find(x=>x.f===f&&x.w===w)?.value;
    const state=field(1,0),apiState=state==null?null:Number(state),apiError=str(field(2,2)),apiMessage=str(field(3,2));
    const info={apiState,apiError,apiMessage};
    if(apiState!==200||apiError&&apiError!=="0")return {...info,valid:false,reason:`API ${apiState??"sin estado"}${apiError&&apiError!=="0"?" ("+apiError+")":""}${apiMessage?": "+apiMessage:""}${apiMessage==="参数错误"?" (Error de parámetros)":""}`};
    const outer=field(4,2);
    if(!outer)return {...info,valid:false,reason:"Response.data ausente"};
    const a=wire(outer),type=a.find(x=>x.f===1&&x.w===2),data=a.find(x=>x.f===2&&x.w===2);
    if(!type||!data||!/(?:[./])BasketballList$/.test(str(type.value)))return {...info,valid:false,reason:"Response.data no es BasketballList"};
    const list=wire(data.value),ids=[];
    for(const item of list.filter(x=>x.f===1&&x.w===2)){
      const m=wire(item.value),id=m.find(x=>x.f===1&&x.w===0),home=m.find(x=>x.f===8&&x.w===2),away=m.find(x=>x.f===9&&x.w===2);
      if(!id||!home||!away)throw Error("Identidad de partido no confirmada");
      const team=x=>wire(x.value).find(y=>y.f===1&&y.w===0)?.value;
      if(!team(home)||!team(away))throw Error("ID de equipo ausente");
      ids.push(id.value.toString());
    }
    if(new Set(ids).size!==ids.length)throw Error("IDs duplicados");
    return {...info,valid:ids.length>0,type:str(type.value),games:ids.length,ids,reason:ids.length?"":"BasketballList sin partidos; revisar parámetros"};
  }catch(e){return {valid:false,reason:String(e.message)};}
}
  function url(date,zone,live,company){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^(?:Z|[+-](?:0\d|1[0-7]):[0-5]\d|[+-]18:00)$/.test(zone)||!["0","1"].includes(live)||!/^\d+$/.test(company))throw Error("Parámetros inválidos");
    return "https://api-intl.7mdt.com/mobi/app/match/version/3_1/basketballMatch/listByDate?"+["matchDate="+encodeURIComponent(date),"isLive="+live,"timeZone="+encodeURIComponent(zone),"comId="+company].join("&");
  }
  function stats(rows){const a=rows.filter(x=>x.valid).map(x=>x.ms).sort((a,b)=>a-b),n=a.length;return {total:rows.length,valid:n,p50:n?(a[(n-1)>>1]+a[n>>1])/2:null,p95:n?a[Math.ceil(n*.95)-1]:null};}
  return {wire,inspect,url,stats};
}
function launch(C){
  if(document.getElementById("rover-7m-mobile-lab"))return;
  const host=document.createElement("div");host.id="rover-7m-mobile-lab";document.body.append(host);const root=host.attachShadow({mode:"open"});
  root.innerHTML=`<style>:host{position:fixed;left:14px;bottom:14px;z-index:2147483647;font:13px system-ui;color:#e6edf5;color-scheme:dark}*{box-sizing:border-box}button,input,select{font:inherit;color:inherit;background:#233046;border:1px solid #43516a;border-radius:6px;padding:7px}button{cursor:pointer}button:disabled{opacity:.4;cursor:default}section{width:min(660px,calc(100vw - 28px));max-height:85vh;overflow:auto;background:#111a28;border:1px solid #43516a;border-radius:10px;padding:13px;box-shadow:0 8px 36px #0006}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}label{display:grid;gap:4px;color:#bac7d9;font-size:11px}input{width:95px}input[type=date]{width:145px}small{color:#a7b5c8}table{width:100%;border-collapse:collapse;font-size:11px}th,td{padding:6px;text-align:left;border-bottom:1px solid #344256;overflow-wrap:anywhere}#rows{max-height:240px;overflow:auto}#status{overflow-wrap:anywhere}.hidden{display:none}strong{font-size:15px}</style>
  <button id="open">7M · Mobile Lab</button><section class="hidden" id="panel"><div class="row" style="justify-content:space-between;margin-top:0"><strong>7M Mobile Lab · v0.0.2</strong><button id="min">−</button></div><small>Prueba HTTP Android · parámetros experimentales. No mide latencia de publicación ni WebSocket.</small>
  <div class="row"><label>Fecha<input type="date" id="date"></label><label>Zona<input id="zone" value="+08:00"></label><label>isLive<select id="live"><option>0</option><option>1</option></select></label><label>comId<input type="number" min="0" value="0" id="company"></label></div><div class="row"><label>Muestras<input type="number" id="n" min="1" max="30" value="10"></label><button id="start">Iniciar</button><button id="stop" disabled>Detener</button><button id="copy" disabled>Copiar JSON</button></div><div id="status">Listo</div><div id="summary" class="row"></div><div id="rows"><table><thead><tr><th>HTTP</th><th>ms</th><th>Bytes</th><th>Partidos</th><th>Resultado</th></tr></thead><tbody id="body"></tbody></table></div><small>Solo se incluyen en P50/P95 respuestas HTTP 200 con BasketballList no vacío e IDs de partido/equipo reconocidos. No se confirma aún el estado comercial del envoltorio ni la exactitud de los marcadores.</small></section>`;
  const $=id=>root.getElementById(id);$("date").value=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  let rows=[],run=null,settings=null;
  $("open").onclick=()=>{$("panel").classList.remove("hidden");$("open").classList.add("hidden");};$("min").onclick=()=>{$("panel").classList.add("hidden");$("open").classList.remove("hidden");};
  function render(){const s=C.stats(rows);$("summary").textContent="Válidas: "+s.valid+"/"+s.total+" · P50: "+(s.p50??"—")+" ms · P95: "+(s.p95??"—")+" ms";$("body").replaceChildren();for(const r of rows.slice().reverse()){const tr=document.createElement("tr");for(const v of [r.status,r.ms,r.bytes,r.games??"—",r.valid?"BasketballList":r.error]){const td=document.createElement("td");td.textContent=String(v);tr.append(td);} $("body").append(tr);} $("copy").disabled=!rows.length;}
  function request(url,t){return new Promise(resolve=>{const at=new Date().toISOString(),start=performance.now();let done=false,h,timer;
    const end=(r={},error="")=>{if(done)return;done=true;clearTimeout(timer);const ms=Math.round((performance.now()-start)*10)/10,status=Number(r.status||0),b=r.response instanceof ArrayBuffer?new Uint8Array(r.response):ArrayBuffer.isView(r.response)?new Uint8Array(r.response.buffer,r.response.byteOffset,r.response.byteLength):new Uint8Array();const result=status===200&&!error?C.inspect(b):{valid:false};resolve({at,status,ms,bytes:b.length,headers:String(r.responseHeaders||"").split(/\r?\n/).filter(x=>/^(content-type|age|date|cache-control|cf-cache-status|x-cache):/i.test(x)).join("\n"),...result,error:error||(!result.valid?result.reason??"HTTP "+status:""),prefixHex:result.valid?null:Array.from(b.slice(0,24),x=>x.toString(16).padStart(2,"0")).join(" ")});};
    t.abort=()=>{end({},"Cancelado");try{h?.abort();}catch{}};timer=setTimeout(()=>{end({},"Timeout");try{h?.abort();}catch{}},12000);
    try{h=GM_xmlhttpRequest({method:"GET",url,responseType:"arraybuffer",anonymous:true,timeout:10000,headers:{Accept:"application/x-protobuf, application/octet-stream"},onload:r=>end(r),onerror:r=>end(r,"Red"),ontimeout:r=>end(r,"Timeout"),onabort:r=>end(r,"Cancelado")});}catch(e){end({},String(e));}
  });}
  $("start").onclick=async()=>{if(run)return;let url;try{url=C.url($("date").value,$("zone").value.trim(),$("live").value,$("company").value);}catch(e){$("status").textContent=e.message;return;}const n=Math.max(1,Math.min(30,Math.trunc(Number($("n").value)||10)));const t={cancel:false,abort:null,wake:null};run=t;rows=[];settings={url,n,delaySeconds:5};$("start").disabled=true;$("stop").disabled=false;for(const el of root.querySelectorAll("input,select"))el.disabled=true;render();
    try{for(let i=0;i<n&&!t.cancel;i++){$("status").textContent="Solicitud "+(i+1)+"/"+n;const r=await request(url,t);t.abort=null;if(t.cancel)break;rows.push(r);render();if(i===0&&!r.valid){$("status").textContent="Primera respuesta no validada; revisar JSON antes de repetir.";return;}if(i+1<n)await new Promise(resolve=>{const timer=setTimeout(()=>{t.wake=null;resolve();},5000);t.wake=()=>{clearTimeout(timer);resolve();};});}$("status").textContent=t.cancel?"Detenido":"Prueba completada";}catch(e){$("status").textContent=String(e);}finally{run=null;$("start").disabled=false;$("stop").disabled=true;for(const el of root.querySelectorAll("input,select"))el.disabled=false;}};
  $("stop").onclick=()=>{if(run){run.cancel=true;run.abort?.();run.wake?.();}};
  $("copy").onclick=()=>{GM_setClipboard(JSON.stringify({version:"0.0.2",settings,summary:C.stats(rows),rows},null,2),"text");$("status").textContent+=" · JSON copiado";};render();
}
launch(core());})();
