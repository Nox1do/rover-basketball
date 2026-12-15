// ==UserScript==
// @name         Opta Freshness Lab
// @namespace    rover.tools.opta.freshness
// @version      0.0.1
// @description  Diagnóstico de frescura y caché de rutas públicas Opta Analyst
// @match        https://basket.7msport.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      theanalyst.com
// @run-at       document-idle
// @noframes
// ==/UserScript==
(()=>{"use strict";
function core(){
 const base="https://theanalyst.com/wp-json/sdapi/v1";
 const comp="3ihr18jrfe0d1ts00fuqfp3tz";
 const targets=[{id:"70qsfsldsbj1h7dabnk2qe8t0",name:"North Alabama @ Morehead State"},{id:"6zc4iu724e19c00kw4p1sb6l0",name:"Siena @ Monmouth"}];
 const num=x=>x!=null&&String(x).trim()!==""&&Number.isSafeInteger(Number(x))&&Number(x)>=0?Number(x):null;
 const pair=x=>num(x?.away)===null||num(x?.home)===null?null:[num(x.away),num(x.home)];
 function variants(date,now=Date.now()){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error("Fecha inválida");
  const start=new Date(date+"T00:00:00Z");if(!Number.isFinite(+start)||start.toISOString().slice(0,10)!==date)throw Error("Fecha inválida");
  const next=new Date(+start+86400000).toISOString().slice(0,10);
  const url=base+"/basketballdata/match?scope=comp&id="+comp+"&from="+date+"&to="+next;
  return [
   {key:"CONTROL",url,ids:targets.map(x=>x.id)},
   {key:"REVALIDATE",url,ids:targets.map(x=>x.id),headers:{"Cache-Control":"no-cache, max-age=0"},revalidate:true},
   {key:"QUERY",url:url+"&_t="+now,ids:targets.map(x=>x.id)},
   ...targets.map((t,i)=>({key:"MATCH_"+(i+1),url:base+"/feed/basketballdata/match/"+t.id,ids:[t.id],experimental:true})),
   {key:"LIVE",url:base+"/livematches",ids:targets.map(x=>x.id),experimental:true},
   {key:"UPDATES",url:base+"/livematches/updates",ids:targets.map(x=>x.id),experimental:true}
  ];
 }
 function headers(raw){
  const allow=new Set(["age","cache-control","date","etag","last-modified","cf-cache-status","x-cache","x-cache-hits","x-served-by","via","server","content-type","expires","vary","retry-after","x-litespeed-cache","x-proxy-cache","x-vercel-cache","cdn-cache-control","surrogate-control"]);
  const out={};for(const line of String(raw??"").split(/\r?\n/)){const p=line.indexOf(":");if(p<1)continue;const k=line.slice(0,p).trim().toLowerCase();if(allow.has(k))out[k]=line.slice(p+1).trim();}return out;
 }
 function parse(j,ids,at){
  const found=new Map(ids.map(id=>[id,[]]));let visited=0;
  function walk(x,depth=0){
   if(!x||typeof x!=="object"||depth>20||++visited>150000)return;
   const info=x.matchInfo,d=x.liveData?.matchDetails;
   if(found.has(String(info?.id))&&d){
    const scores=d.scores??{},updated=d.lastUpdated??info.lastUpdated??null;
    const ms=typeof updated==="string"?Date.parse(updated):NaN;
    const teams=info.contestant??[],a=teams.find(t=>String(t.position).toLowerCase()==="away"),h=teams.find(t=>String(t.position).toLowerCase()==="home");
    found.get(String(info.id)).push({id:String(info.id),away:a?.name??a?.officialName??null,home:h?.name??h?.officialName??null,state:String(d.matchStatus??""),period:num(d.periodId),ft:pair(scores.total),h1:pair(scores.h1),h2:pair(scores.h2),ot:pair(scores.ot),lastUpdated:updated,ageMs:Number.isFinite(ms)?at-ms:null});
   }
   for(const v of Object.values(x))walk(v,depth+1);
  }walk(j);
  return ids.map(id=>{const a=found.get(id);if(a.length!==1)return {id,error:a.length?"ID ambiguo":"ID sin matchDetails"};if(!a[0].ft)return {...a[0],error:"Total ausente"};return a[0];});
 }
 const signature=x=>JSON.stringify([x.state,x.period,x.ft,x.h1,x.h2,x.ot]);
 function events(rows){
  const prev=new Map(),out=[];
  for(const r of [...rows].sort((a,b)=>a.at-b.at)){
   for(const m of r.matches??[]){const k=r.key+"|"+m.id;
    if(m.error){prev.delete(k);continue;}
    const old=prev.get(k);const value=signature(m);
    if(!old||old.signature!==value||old.lastUpdated!==m.lastUpdated){out.push({key:r.key,id:m.id,at:r.at,signature:value,lastUpdated:m.lastUpdated,ft:m.ft,baseline:!old,scoreChanged:!!old&&old.signature!==value});}
    prev.set(k,{signature:value,lastUpdated:m.lastUpdated});
   }
   if(!r.matches?.length||r.error)for(const k of [...prev.keys()])if(k.startsWith(r.key+"|"))prev.delete(k);
  }return out;
 }
 function compare(rows){
  const grouped=new Map();
  for(const e of events(rows)){if(!e.scoreChanged&&!e.baseline)continue;const k=e.id+"|"+e.signature;if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(e);}
  const out=[];
  for(const a of grouped.values()){
   const by=new Map();for(const e of a){if(!by.has(e.key))by.set(e.key,[]);by.get(e.key).push(e);}
   const valid=[...by.values()].filter(v=>v.length===1&&!v[0].baseline).map(v=>v[0]).sort((a,b)=>a.at-b.at);
   const control=valid.find(e=>e.key==="CONTROL");if(!control)continue;
   for(const v of valid)if(v!==control)out.push({id:v.id,key:v.key,score:v.ft,controlAt:control.at,variantAt:v.at,leadMs:control.at-v.at});
  }return out;
 }
 const median=a=>{if(!a.length)return null;const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;};
 function stats(rows){
  return [...new Set(rows.map(x=>x.key))].map(key=>{
   const r=rows.filter(x=>x.key===key),ok=r.filter(x=>x.status===200&&!x.error),m=ok.flatMap(x=>x.matches??[]).filter(x=>!x.error),ev=events(r);
   const ages=m.map(x=>x.ageMs).filter(x=>Number.isFinite(x)&&x>=0);
   return {key,requests:r.length,http200:ok.length,validMatches:m.length,matchedRequests:ok.filter(x=>x.matches?.some(y=>!y.error)).length,medianMs:median(ok.map(x=>x.ms)),medianDataAgeMs:median(ages),distinctUpdates:Object.fromEntries(targets.map(t=>[t.id,new Set(m.filter(x=>x.id===t.id&&x.lastUpdated).map(x=>x.lastUpdated)).size])),scoreChanges:ev.filter(x=>x.scoreChanged).length,cacheStatus:[...new Set(ok.map(x=>x.headers?.["cf-cache-status"]??x.headers?.["x-cache"]??"—"))]};
  });
 }
 return {targets,variants,headers,parse,events,compare,stats};
}
function launch(C){
 if(document.getElementById("rover-opta-freshness-lab"))return;
 const host=document.createElement("div");host.id="rover-opta-freshness-lab";document.body.append(host);const root=host.attachShadow({mode:"open"});
 root.innerHTML=`<style>:host{position:fixed;right:12px;bottom:14px;z-index:2147483647;color:#e7edf7;font:13px system-ui;color-scheme:dark}*{box-sizing:border-box}button,input{font:inherit;color:inherit;background:#243147;border:1px solid #43526a;border-radius:6px;padding:7px}button{cursor:pointer}button:disabled{opacity:.45}section{width:min(760px,calc(100vw - 24px));background:#111a28;border:1px solid #43526a;border-radius:10px;padding:12px;max-height:85vh;overflow:auto}header,.row{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin:8px 0}header{justify-content:space-between}label{display:grid;gap:3px;font-size:11px}input[type=number]{width:95px}small{color:#aebbd0}table{border-collapse:collapse;width:100%;font-size:11px}th,td{text-align:left;padding:6px;border-bottom:1px solid #344256}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;max-height:180px;overflow:auto}.hidden{display:none}</style>
 <button id="open">Opta · Freshness Lab</button><section id="panel" class="hidden"><header><strong>Opta Freshness Lab · v0.0.1</strong><button id="min">−</button></header>
 <small>North Alabama @ Morehead State · Siena @ Monmouth. Comparación de rutas públicas; sin escritura de resultados.</small>
 <div class="row"><label>Fecha NY<input id="date" type="date" value="2026-12-15"></label><label>Rondas<input id="rounds" type="number" min="1" max="90" value="45"></label><label>Pausa (s)<input id="delay" type="number" min="10" max="60" value="15"></label></div>
 <div class="row"><button id="start">Iniciar</button><button id="stop" disabled>Detener</button><button id="copy" disabled>Copiar JSON</button></div>
 <div id="status">Listo</div><table><thead><tr><th>Variante</th><th>HTTP 200</th><th>Con datos</th><th>P50 ms</th><th>Edad mediana s</th><th>Cambios</th></tr></thead><tbody id="rows"></tbody></table><pre id="log"></pre>
 <small>Las rutas experimentales solo se repiten si la primera respuesta contiene un partido con el esquema esperado. Edad de lastUpdated no equivale a RTT. Si no hay cambios reales, no se declara ganador.</small></section>`;
 const $=id=>root.getElementById(id);let running=null,report=null;
 $("open").onclick=()=>{$("panel").classList.remove("hidden");$("open").classList.add("hidden");};$("min").onclick=()=>{$("panel").classList.add("hidden");$("open").classList.remove("hidden");};
 function render(){
  if(!report)return;$("rows").replaceChildren();
  for(const x of C.stats(report.rows)){const tr=document.createElement("tr");for(const v of [x.key,x.http200+"/"+x.requests,x.matchedRequests,x.medianMs??"—",x.medianDataAgeMs==null?"—":(x.medianDataAgeMs/1000).toFixed(1),x.scoreChanges]){const td=document.createElement("td");td.textContent=String(v);tr.append(td);}$("rows").append(tr);}
  $("log").textContent=report.rows.slice(-14).reverse().map(x=>`${x.key} · ${x.status} · ${x.ms} ms · ${x.headers?.["cf-cache-status"]??x.headers?.["x-cache"]??"—"} · ${x.error??(x.matches??[]).map(m=>m.error??m.ft?.join("-")).join(" / ")}`).join("\n");$("copy").disabled=false;
 }
 function request(t,v,round){
  return new Promise(resolve=>{
   let done=false,h,timer;const start=performance.now();
   const finish=(r={},error=null)=>{if(done)return;done=true;clearTimeout(timer);t.aborts.delete(abort);const at=Date.now(),status=Number(r.status||0),row={key:v.key,round,url:v.url,at,status,ms:Math.round(performance.now()-start),headers:C.headers(r.responseHeaders),bytes:typeof r.responseText==="string"?r.responseText.length:0,error,matches:[]};
    if(!error&&status===200)try{row.matches=C.parse(JSON.parse(r.responseText),v.ids,at);}catch(e){row.error="JSON/esquema: "+e.message;}
    else if(!error)row.error="HTTP "+status;
    if(row.error&&status===200)row.bodyPrefix=String(r.responseText??"").slice(0,300);
    resolve(row);
   };
   const abort=()=>{finish({},"Cancelado");try{h?.abort();}catch{}};t.aborts.add(abort);timer=setTimeout(()=>{finish({},"Timeout");try{h?.abort();}catch{}},11000);
   try{h=GM_xmlhttpRequest({method:"GET",url:v.url,anonymous:true,responseType:"text",timeout:10000,...(v.revalidate?{revalidate:true,headers:v.headers}:{}),onload:r=>finish(r),onerror:r=>finish(r,"Red"),ontimeout:r=>finish(r,"Timeout"),onabort:r=>finish(r,"Cancelado")});}catch(e){finish({},e.message);}
  });
 }
 function stop(t,reason){if(running!==t)return;running=null;clearTimeout(t.timer);for(const a of [...t.aborts])a();report.endedAt=new Date().toISOString();report.endReason=reason;$("status").textContent=reason;$("start").disabled=false;$("stop").disabled=true;for(const x of root.querySelectorAll("input"))x.disabled=false;render();}
 async function tick(t){
  if(running!==t)return;t.round++;$("status").textContent=`Ronda ${t.round}/${t.rounds}`;
  const list=C.variants(t.date).filter(v=>!t.disabled.has(v.key));
  // Only one batch per round; rotate order to reduce a persistent first-request advantage.
  const shift=(t.round-1)%list.length;const ordered=[...list.slice(shift),...list.slice(0,shift)];
  const result=await Promise.all(ordered.map(v=>request(t,v,t.round)));if(running!==t)return;
  report.rows.push(...result);
  for(const x of result){const v=list.find(y=>y.key===x.key);if(x.status===429){stop(t,"HTTP 429: prueba detenida para respetar límite");return;}if(v.experimental&&t.round===1&&!x.matches.some(m=>!m.error)){t.disabled.add(x.key);report.disabledVariants.push({key:x.key,reason:x.error??"No devolvió marcador compatible"});}else if([401,403].includes(x.status)){t.disabled.add(x.key);report.disabledVariants.push({key:x.key,reason:"HTTP "+x.status});}}
  render();if(t.round>=t.rounds||t.disabled.size===C.variants(t.date).length){stop(t,"Prueba completada");return;}t.timer=setTimeout(()=>tick(t),t.delay*1000);
 }
 $("start").onclick=()=>{if(running)return;const date=$("date").value;try{C.variants(date);}catch(e){$("status").textContent=e.message;return;}
  const rounds=Math.min(90,Math.max(1,Math.trunc(Number($("rounds").value)||45))),delay=Math.min(60,Math.max(10,Number($("delay").value)||15));
  const t={date,rounds,delay,round:0,disabled:new Set(),aborts:new Set()};running=t;report={version:"0.0.1",startedAt:new Date().toISOString(),settings:{date,rounds,delay,targets:C.targets},rows:[],disabledVariants:[]};$("start").disabled=true;$("stop").disabled=false;for(const x of root.querySelectorAll("input"))x.disabled=true;tick(t);
 };
 $("stop").onclick=()=>{if(running)stop(running,"Detenido manualmente");};$("copy").onclick=()=>{if(report){GM_setClipboard(JSON.stringify({...report,summary:C.stats(report.rows),events:C.events(report.rows),comparisons:C.compare(report.rows)},null,2),"text");$("status").textContent+=" · JSON copiado";}};
}
launch(core());})();
