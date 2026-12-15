// ==UserScript==
// @name         7M WebSocket Lab
// @namespace    rover.tools.7m.websocket
// @version      0.0.1
// @description  Diagnóstico experimental de WebSocket binario 7M
// @match        https://basket.7msport.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      api-intl.7mdt.com
// @connect      px-js-basket.7mdt.com
// @run-at       document-idle
// @noframes
// ==/UserScript==
(()=>{'use strict';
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
function core(wire){
 const WS="wss://ws-intl.7mdt.com/mobi/",REST="https://api-intl.7mdt.com/mobi/app/match/version/3_1/basketballMatch/listByDate",WEB="https://px-js-basket.7mdt.com/livedts/sxl.js";
 const str=b=>b==null?null:decodeURIComponent(Array.from(b,x=>"%"+x.toString(16).padStart(2,"0")).join(""));
 const enc=s=>{const a=[];for(const x of encodeURIComponent(s).match(/%[0-9A-F]{2}|./g)??[])a.push(x.startsWith("%")?parseInt(x.slice(1),16):x.charCodeAt(0));return a;};
 function v(x){let n=BigInt(x);if(n<0n||n>18446744073709551615n)throw Error("Varint fuera de rango");const a=[];while(n>127n){a.push(Number(n&127n)|128);n>>=7n;}a.push(Number(n));return a;}
 const f=(k,n)=>[...v(k*8),...v(n)],m=(k,b)=>[...v(k*8+2),...v(b.length),...b];
 const get=(a,k,w)=>a.find(x=>x.f===k&&x.w===w)?.value,all=(a,k,w)=>a.filter(x=>x.f===k&&x.w===w).map(x=>x.value);
 const num=n=>n==null||n>2147483647n?null:Number(n),id=n=>n==null?null:n.toString();
 function subscribe(version,type=201){if(!/^\d+$/.test(version)||![200,201].includes(type))throw Error("Suscripción inválida");return Uint8Array.from([...f(1,type),...f(2,2),...f(3,1),...f(4,4),...m(5,enc("3.1.0")),...m(6,enc("pro")),...m(7,[]),...f(9,version)]);}
 function scores(b){if(!b)return null;const a=wire(b),n=k=>num(get(a,k,0));return {score1:n(1),score2:n(2),score3:n(3),score4:n(4),scoreOt:n(5),scoreFull:n(6)};}
 function match(b,patch=false){const a=wire(b),mid=id(get(a,1,0));if(!mid||mid==="0")throw Error("ID ausente");return {id:mid,state:num(get(a,patch?6:13,0)),home:scores(get(a,patch?4:10,2)),away:scores(get(a,patch?5:11,2)),...(!patch?{homeId:id(get(wire(get(a,8,2)??new Uint8Array()),1,0)),awayId:id(get(wire(get(a,9,2)??new Uint8Array()),1,0))}:{})};}
 function response(b){
  const a=wire(b),state=num(get(a,1,0)),error=str(get(a,2,2)),message=str(get(a,3,2)),subType=num(get(a,5,0)),timestamp=num(get(a,10,0)),info={state,error,message,subType,timestamp};
  if(state!==null&&state!==200||error&&error!=="0")return {...info,kind:"error"};
  const p=get(a,4,2);if(!p)return {...info,kind:"control"};
  const any=wire(p),type=str(get(any,1,2)),raw=get(any,2,2),t=type?.split(".").pop();
  if(!raw||!["BasketballList","BasketballListUpdate"].includes(t))return {...info,kind:"unknown",type};
  const d=wire(raw),version=id(get(d,6,0));if(version===null)return {...info,kind:"invalid",type,reason:"Versión ausente"};
  return {...info,kind:t==="BasketballList"?"snapshot":"update",type,version,listTimestamp:t==="BasketballList"?num(get(d,5,0)):null,matches:all(d,1,2).map(x=>match(x)),updates:t==="BasketballListUpdate"?all(d,5,2).map(x=>match(x,true)):[],removedFields:t==="BasketballListUpdate"?d.filter(x=>x.f===3).length:0};
 }
 function restUrl(date){if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error("Fecha inválida");return REST+"?matchDate="+date+"&isLive=0&timeZone=%2B08%3A00&comId=0";}
 const hex=b=>Array.from(b.slice(0,64),x=>x.toString(16).padStart(2,"0")).join(" ");
 const total=x=>x?.away?.scoreFull!=null&&x?.home?.scoreFull!=null?[x.away.scoreFull,x.home.scoreFull]:null;
 function merge(a,b){return {...a,...b,state:b.state??a?.state??null,home:b.home??a?.home??null,away:b.away??a?.away??null};}
 function webPacket(body,target){
  const sequence=body.match(/\bfn\s*:\s*(\d+)/)?.[1],serverTime=body.match(/\bts\s*:\s*['"](\d\d:\d\d:\d\d)['"]/)?.[1]??null;
  if(!sequence||!/\bsxl\s*=\s*\{/.test(body))throw Error("Incremental web inválido");
  if(!/^\d+$/.test(target))throw Error("ID inválido");
  const row=body.match(new RegExp("\\[\\s*"+target+"\\s*,([^\\[\\]]*)\\]"));if(!row)return {sequence,serverTime,score:null};
  const a=[...row[1].matchAll(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^,]+/g)].map(x=>x[0].trim().replace(/^['"]|['"]$/g,"")),n=i=>/^\d+$/.test(a[i]??"")?Number(a[i]):null;
  if(a[13]!=="2"||[1,2,5,6,7,10].some(i=>n(i)===null)||[3,4,8,9].some(i=>n(i)!==0))return {sequence,serverTime,score:null,reason:"Formato NCAA no confirmado"};
  return {sequence,serverTime,score:[n(6)+n(7)+n(10),n(1)+n(2)+n(5)],state:n(0)};
 }
 function compare(events){const by=new Map();for(const e of events){if(e.baseline||!e.score)continue;const k=e.score.join("-");if(!by.has(k))by.set(k,[]);by.get(k).push(e);}return [...by].flatMap(([score,x])=>{const a=x.filter(y=>y.source==="WS"),b=x.filter(y=>y.source==="WEB");return a.length===1&&b.length===1?[{score,wsAt:a[0].at,webAt:b[0].at,webMinusWsMs:b[0].at-a[0].at}]:[];});}
 return {WS,REST,WEB,subscribe,response,restUrl,hex,total,merge,webPacket,compare,enc,f,m};
}
function launch(C){
 if(document.getElementById("rover-7m-ws-lab"))return;
 const host=document.createElement("div");host.id="rover-7m-ws-lab";document.body.append(host);const root=host.attachShadow({mode:"open"});
 root.innerHTML=`<style>:host{position:fixed;left:14px;top:18px;z-index:2147483647;font:13px system-ui;color:#e6edf5;color-scheme:dark}*{box-sizing:border-box}button,input{font:inherit;color:inherit;background:#233046;border:1px solid #43516a;border-radius:6px;padding:7px}button{cursor:pointer}button:disabled{opacity:.4}section{width:min(680px,calc(100vw - 28px));max-height:85vh;overflow:auto;background:#111a28;border:1px solid #43516a;border-radius:10px;padding:13px}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}label{display:grid;gap:4px;color:#bac7d9;font-size:11px}input{width:110px}input[type=date]{width:145px}small{color:#a7b5c8}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:250px;overflow:auto;font-size:11px;border-top:1px solid #344256;padding:8px}.hidden{display:none}</style><button id="open">7M · WebSocket Lab</button><section id="panel" class="hidden"><div class="row" style="justify-content:space-between"><strong>7M WebSocket Lab · v0.0.1</strong><button id="min">−</button></div><small>REST inicial + WebSocket binario experimental. El ID opcional habilita comparación incremental web de un partido NCAA.</small><div class="row"><label>Fecha UTC+8<input type="date" id="date"></label><label>ID NCAA (opcional)<input id="target" placeholder="1371113"></label><label>Duración (min)<input id="duration" type="number" min="1" max="15" value="5"></label></div><div class="row"><button id="start">Iniciar</button><button id="stop" disabled>Detener</button><button id="copy" disabled>Copiar JSON</button></div><div id="status">Listo</div><div id="metrics" class="row"></div><pre id="log"></pre><small>Handshake y primer update no son RTT de publicación. WEB: polling cada 4 s tras respuesta, no prueba ausencia de un resultado. Sin reconexión automática.</small></section>`;
 const $=id=>root.getElementById(id);$("date").value=new Date(Date.now()+28800000).toISOString().slice(0,10);
 let run=null,report=null;
 $("open").onclick=()=>{$("panel").classList.remove("hidden");$("open").classList.add("hidden");};$("min").onclick=()=>{$("panel").classList.add("hidden");$("open").classList.remove("hidden");};
 function render(){if(!report)return;const m=report.metrics;$("metrics").textContent=`REST: ${m.restMs??"—"} ms · Handshake: ${m.handshakeMs??"—"} ms · Primer update: ${m.firstUpdateMs??"—"} ms · Frames: ${m.frames} · Updates: ${m.updates}`;$("log").textContent=report.log.slice(-40).reverse().map(x=>`${new Date(x.at).toLocaleTimeString()} ${x.source} · ${x.detail}`).join("\n");$("copy").disabled=false;}
 function log(t,source,detail){if(run===t){report.log.push({at:Date.now(),source,detail});render();}}
 function req(t,url,binary){return new Promise(resolve=>{let done=false,h,timer;const start=performance.now();const finish=(r={},error="")=>{if(done)return;done=true;clearTimeout(timer);t.aborts.delete(abort);resolve({status:Number(r.status||0),ms:Math.round(performance.now()-start),at:Date.now(),body:binary?r.response:r.responseText,error});};const abort=()=>{finish({},"Cancelado");try{h?.abort();}catch{}};t.aborts.add(abort);timer=setTimeout(()=>{finish({},"Timeout");try{h?.abort();}catch{}},12000);try{h=GM_xmlhttpRequest({method:"GET",url,anonymous:true,timeout:10000,responseType:binary?"arraybuffer":"text",headers:binary?{Accept:"application/x-protobuf, application/octet-stream"}:undefined,onload:r=>finish(r),onerror:r=>finish(r,"Red"),ontimeout:r=>finish(r,"Timeout"),onabort:r=>finish(r,"Cancelado")});}catch(e){finish({},String(e));}});}
 function bytes(x){if(x instanceof ArrayBuffer)return new Uint8Array(x);if(ArrayBuffer.isView(x))return new Uint8Array(x.buffer,x.byteOffset,x.byteLength);throw Error("No binario");}
 function observe(t,source,score,at,version){if(!score||!t.target||run!==t)return;const k=score.join("-"),prev=t.last.get(source);if(k===prev)return;t.last.set(source,k);report.observations.push({source,at,score,version,baseline:prev===undefined});log(t,source,k);}
 function stop(t,reason){if(run!==t)return;run=null;clearTimeout(t.timer);clearTimeout(t.webTimer);clearTimeout(t.connectTimer);for(const a of [...t.aborts])a();try{if(t.ws?.readyState===WebSocket.OPEN){t.ws.send(C.subscribe("0",200));t.ws.close(1000,"Fin de prueba");}else if(t.ws?.readyState===WebSocket.CONNECTING)t.ws.close();}catch{}report.endReason=reason;report.endedAt=new Date().toISOString();$("status").textContent=reason;$("start").disabled=false;$("stop").disabled=true;for(const e of root.querySelectorAll("input"))e.disabled=false;render();}
 async function web(t){if(run!==t||!t.target)return;const r=await req(t,C.WEB,false);if(run!==t)return;try{if(r.status!==200||r.error)throw Error(r.error||"HTTP "+r.status);const p=C.webPacket(r.body,t.target);report.web.push({at:r.at,status:r.status,ms:r.ms,...p});observe(t,"WEB",p.score,r.at,p.sequence);}catch(e){report.web.push({at:r.at,status:r.status,ms:r.ms,error:e.message});}if(run===t)t.webTimer=setTimeout(()=>web(t),4000);}
 $("start").onclick=async()=>{
  if(run)return;const date=$("date").value,target=$("target").value.trim(),duration=Math.max(1,Math.min(15,Math.trunc(Number($("duration").value)||5)));let url;
  try{if(target&&!/^\d{1,15}$/.test(target))throw Error("ID inválido");url=C.restUrl(date);}catch(e){$("status").textContent=e.message;return;}
  const t={target,last:new Map(),matches:new Map(),aborts:new Set()};run=t;
  report={version:"0.0.1",settings:{date,target:target||null,durationMinutes:duration,restUrl:url,webSocket:C.WS,webPollDelayMs:4000,subscription:{type:201,sportType:2,lang:1,platform:4,appVersion:"3.1.0",channel:"pro",anonymous:true}},startedAt:new Date().toISOString(),metrics:{restMs:null,handshakeMs:null,firstFrameMs:null,firstUpdateMs:null,frames:0,updates:0},rest:null,frames:[],web:[],observations:[],log:[]};
  $("start").disabled=true;$("stop").disabled=false;for(const e of root.querySelectorAll("input"))e.disabled=true;$("status").textContent="Cargando REST...";render();
  try{
   const r=await req(t,url,true);if(run!==t)return;report.metrics.restMs=r.ms;if(r.status!==200||r.error)throw Error("REST: "+(r.error||r.status));
   const p=C.response(bytes(r.body));report.rest={at:r.at,status:r.status,ms:r.ms,...p,matches:undefined,count:p.matches?.length??0,targetMatch:p.matches?.find(x=>x.id===target)??null};
   if(p.kind!=="snapshot"||p.state!==200||!p.matches?.length)throw Error("REST: "+(p.message??p.kind));
   t.version=p.version;for(const x of p.matches)t.matches.set(x.id,x);if(target&&!t.matches.has(target))throw Error("ID no encontrado en la fecha");
   log(t,"REST",p.matches.length+" partidos · versión "+p.version);
   // REST is baseline only; do not attribute its score to WebSocket arrival.
   if(target){const score=C.total(t.matches.get(target));if(score)t.last.set("WS",score.join("-"));}
   const payload=C.subscribe(p.version);report.settings.subscription.scoreVersion=p.version;report.subscriptionHex=C.hex(payload);
   const started=performance.now(),ws=new WebSocket(C.WS);t.ws=ws;ws.binaryType="arraybuffer";let sent=null;
   $("status").textContent="Abriendo WebSocket...";t.connectTimer=setTimeout(()=>stop(t,"Timeout WebSocket"),15000);
   ws.onopen=()=>{if(run!==t)return;clearTimeout(t.connectTimer);report.metrics.handshakeMs=Math.round(performance.now()-started);try{ws.send(payload);sent=performance.now();log(t,"WS","Suscripción 201 enviada");$("status").textContent="Conectado · esperando mensajes";t.timer=setTimeout(()=>stop(t,"Prueba completada"),duration*60000);if(target)web(t);}catch(e){stop(t,e.message);}};
   ws.onmessage=e=>{if(run!==t)return;const at=Date.now(),elapsed=sent===null?null:Math.round(performance.now()-sent);report.metrics.frames++;if(report.metrics.firstFrameMs===null)report.metrics.firstFrameMs=elapsed;
    try{const b=bytes(e.data),x=C.response(b),frame={at,elapsed,bytes:b.length,...x};report.frames.push(frame);
     if(x.kind==="error"){log(t,"WS","API "+x.state+": "+x.message);stop(t,"Suscripción rechazada");return;}
     if(x.kind==="update"){
      report.metrics.updates++;if(report.metrics.firstUpdateMs===null)report.metrics.firstUpdateMs=elapsed;
      frame.regression=BigInt(x.version)<BigInt(t.version);frame.duplicateVersion=x.version===t.version;
      if(!frame.regression&&!frame.duplicateVersion){t.version=x.version;for(const g of x.matches)t.matches.set(g.id,g);for(const g of x.updates)t.matches.set(g.id,C.merge(t.matches.get(g.id),g));if(target&&!x.removedFields&&[...x.matches,...x.updates].some(g=>g.id===target))observe(t,"WS",C.total(t.matches.get(target)),at,x.version);}
      log(t,"WS",`Update ${x.version} · ${x.updates.length} cambios${frame.regression?" · regresivo":""}${frame.duplicateVersion?" · repetido":""}${x.removedFields?" · contiene bajas":""}`);
     }else if(x.kind==="snapshot"){if(BigInt(x.version)>=BigInt(t.version)){t.version=x.version;t.matches=new Map(x.matches.map(g=>[g.id,g]));t.last.delete("WS");observe(t,"WS",C.total(t.matches.get(target)),at,x.version);}log(t,"WS","Snapshot "+x.version);}
     else log(t,"WS",x.kind+" "+(x.type??x.message??""));
    }catch(err){let prefix=null;try{prefix=C.hex(bytes(e.data));}catch{}report.frames.push({at,elapsed,kind:"decode_error",error:err.message,prefix});log(t,"WS","No decodificado: "+err.message);}
    if(report.frames.length>=2500)stop(t,"Límite de frames");
   };
   ws.onerror=()=>{if(run===t){log(t,"WS","Error de conexión; revisar consola Firefox");$("status").textContent="Error WebSocket";}};
   ws.onclose=e=>{if(run===t){report.close={code:e.code,reason:e.reason,wasClean:e.wasClean};stop(t,"WebSocket cerrado ("+e.code+")");}};
  }catch(e){stop(t,e.message);}
 };
 $("stop").onclick=()=>{if(run)stop(run,"Detenido manualmente");};
 $("copy").onclick=()=>{if(report){GM_setClipboard(JSON.stringify({...report,comparisons:C.compare(report.observations)},null,2),"text");$("status").textContent+=" · JSON copiado";}};
}
launch(core(wire));})();
