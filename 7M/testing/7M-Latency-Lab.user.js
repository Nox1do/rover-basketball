// ==UserScript==
// @name         7M Latency Lab
// @namespace    rover.tools.7m
// @version      0.0.2
// @description  Benchmark comparativo de servidores y secuencias de 7M
// @match        https://basket.7msport.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      px-js-basket.7mdt.com
// @connect      js-basket.7mdt.com
// @connect      js-basket.7m.com.cn
// @run-at       document-idle
// @noframes
// ==/UserScript==
(() => {
'use strict';
function createCore(){
  const hosts=["px-js-basket.7mdt.com","js-basket.7mdt.com","js-basket.7m.com.cn"];
  const modes=["plain","dated"], kinds=["live","full"];
  const round=n=>Math.round(n*10)/10;
  const buildUrl=(host,kind,mode,now=Date.now())=>{
    if(!hosts.includes(host)||!kinds.includes(kind)||!modes.includes(mode))throw Error("Configuración inválida");
    const base=`https://${host}/livedts/${kind==="live"?"sxl.js":"S2_fen1.js"}`;
    return mode==="plain"?base:base+(kind==="live"?"?date=":"?")+Math.floor(now/1000);
  };
  function headers(raw=""){const out=Object.create(null);for(const line of raw.split(/\r?\n/)){const p=line.indexOf(":");if(p>0)out[line.slice(0,p).trim().toLowerCase()]=line.slice(p+1).trim();}return out;}
  function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h=Math.imul(h^s.charCodeAt(i),16777619);}return (h>>>0).toString(16).padStart(8,"0");}
  // Tokenize JS array literals as data; never execute a remote response.
  const arrayPattern=String.raw`\[(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^\[\]'"])*\]`;
  function fields(s){return [...s.slice(1,-1).matchAll(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^,]+/g)].map(m=>m[0].trim().replace(/^['"]|['"]$/g,""));}
  function inspect(kind,body){
    const seqRaw=kind==="full"?body.match(/\bGetFn\s*=\s*(\d+)/)?.[1]:body.match(/\bfn\s*:\s*(\d+)/)?.[1];
    const sequence=seqRaw==null?null:Number(seqRaw);
    const rst=body.match(/\brst\s*:\s*(\d+)/)?.[1]??null;
    const serverTime=body.match(/\bts\s*:\s*['"](\d{2}:\d{2}:\d{2})['"]/)?.[1]??null;
    let rows=[],ncaa=null,valid=false;
    if(kind==="full"){
      const records=[...body.matchAll(new RegExp(String.raw`\bbDt\s*\[\s*(\d+)\s*\]\s*=\s*(${arrayPattern})`,"g"))];
      ncaa=0;
      for(const m of records){const a=fields(m[2]);if(a.length<24)continue;if(a[3]==="NCAA")ncaa++;rows.push([m[1],...([0,1,2,3,5,6,7,8,10,11,12,13,14,16,17,18,19,20,21,23].map(i=>a[i]))].join("|"));}
      valid=/\b(?:var\s+)?bDt\s*=\s*(?:new\s+Array\s*\(|\[)/.test(body)&&rows.length>0&&rows.length===records.length&&new Set(records.map(m=>m[1])).size===rows.length;
    }else{
      const match=body.match(/\bc\s*:\s*\[/);
      if(match){
        const tail=body.slice(match.index+match[0].length);
        const end=tail.search(/\]\s*,\s*fn\s*:/);
        const data=end>=0?tail.slice(0,end):null;
        if(data!==null){
          const records=[...data.matchAll(new RegExp(arrayPattern,"g"))];
          for(const m of records){const a=fields(m[0]);if(a.length>=15&&/^\d+$/.test(a[0]))rows.push(a.slice(0,16).join("|"));}
          valid=/\bsxl\s*=\s*\{/.test(body)&&rst!==null&&sequence!==null&&rows.length===records.length&&(!data.trim()||rows.length>0);
        }
      }
    }
    const signature=rows.sort().join("\n");
    return {valid,sequence,rst,serverTime,games:kind==="full"?rows.length:null,ncaa,updates:kind==="live"?rows.length:null,signature:valid?signature:null,digest:valid?hash(signature):null};
  }
  function packetAge(at,ms,serverTime){if(!serverTime)return null;const end=Date.parse(at)+ms;if(!Number.isFinite(end))return null;const p=new Date(end+8*3600000);const [h,m,s]=serverTime.split(":").map(Number);if(h>23||m>59||s>59)return null;const day=p.getUTCHours()*3600+p.getUTCMinutes()*60+p.getUTCSeconds()+p.getUTCMilliseconds()/1000;let diff=day-(h*3600+m*60+s);if(diff>43200)diff-=86400;if(diff< -43200)diff+=86400;return round(diff);}
  function stats(rows){const good=rows.filter(r=>r.ok);const v=good.map(r=>r.ms).sort((a,b)=>a-b),n=v.length;const p50=n?round(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null;return {total:rows.length,ok:n,errors:rows.length-n,availability:rows.length?round(n/rows.length*100):null,min:n?v[0]:null,max:n?v[n-1]:null,p50,p95:n?v[Math.ceil(n*.95)-1]:null,mean:n?round(v.reduce((a,b)=>a+b,0)/n):null,gaps:good.reduce((sum,r)=>sum+(r.gap||0),0),regressions:good.filter(r=>r.regression).length,peerConflicts:good.filter(r=>r.peer==="conflict").length,peerMatches:good.filter(r=>r.peer==="match").length,fresh:good.filter(r=>r.lag!==null&&r.lag<=1).length,sequenceKnown:good.filter(r=>r.lag!==null).length};}
  function annotate(batch,previous){
    const good=batch.filter(r=>r.ok),seqs=good.map(r=>r.sequence).filter(n=>n!==null),latest=seqs.length?Math.max(...seqs):null;
    for(const r of batch){
      const key=[r.host,r.kind,r.mode].join("|");const prev=previous.get(key);r.gap=0;r.regression=false;r.lag=null;r.peer="unknown";
      if(!r.ok)continue;
      if(r.sequence!==null){r.lag=latest===null?null:latest-r.sequence;if(prev!==undefined){r.gap=Math.max(0,r.sequence-prev-1);r.regression=r.sequence<prev;}previous.set(key,r.sequence);}
      const peers=good.filter(p=>p!==r&&p.host!==r.host&&r.sequence!==null&&p.sequence===r.sequence);
      if(peers.length)r.peer=peers.some(p=>p.signature!==r.signature)?"conflict":"match";
    }
    return batch;
  }
  function choose(rows,kind,mode){
    const candidates=hosts.map(host=>{const subset=rows.filter(r=>r.host===host&&r.kind===kind&&r.mode===mode);const s=stats(subset);return {host,...s,last:subset.at(-1)};}).filter(x=>x.total>=5&&x.availability>=90&&x.sequenceKnown===x.ok&&x.fresh/x.ok>=.9&&x.peerConflicts===0&&x.regressions===0&&x.peerMatches>=3&&x.last?.ok&&x.last.lag===0&&x.last.peer==="match");
    return candidates.sort((a,b)=>a.p50-b.p50||a.p95-b.p95)[0]??null;
  }
  return {hosts,kinds,modes,round,buildUrl,headers,inspect,packetAge,stats,annotate,choose};
}
function launch(C){
  const VERSION="0.0.2", names={live:"Incremental",full:"Completo",plain:"Sin parámetro",dated:"Con parámetro"};
  if(document.getElementById("rover-7m-latency-lab"))return;
  const host=document.createElement("div");host.id="rover-7m-latency-lab";document.body.append(host);
  const root=host.attachShadow({mode:"open"});
  root.innerHTML=`<style>
  :host{all:initial;position:fixed;right:14px;bottom:14px;z-index:2147483647;font:13px/1.4 system-ui,sans-serif;color:#e6edf5;color-scheme:dark}*{box-sizing:border-box}button,input,select{font:inherit;color:inherit}button,select,input{border:1px solid #36455a;border-radius:6px;background:#202d40;padding:7px 9px}button{cursor:pointer}button:disabled{opacity:.45;cursor:default}.primary{background:#245fc5}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #75adff}small,.muted{color:#a7b5c8;font-size:11px}.panel{width:min(960px,calc(100vw - 28px));max-height:calc(100vh - 28px);overflow:auto;border:1px solid #36455a;border-radius:12px;background:#111a28;box-shadow:0 12px 48px #0007}header,.status,.footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}header{padding:12px 15px;border-bottom:1px solid #36455a}h2{font-size:16px;margin:0}h3{font-size:12px;margin:0 0 6px}.main{padding:14px;display:grid;gap:12px}.controls{display:flex;align-items:end;gap:8px;flex-wrap:wrap}label{display:grid;gap:4px;color:#aebdd0;font-size:11px}input[type=number]{width:72px}.servers{display:flex;gap:10px;flex-wrap:wrap}.servers label{display:flex;align-items:center}.track{height:4px;border-radius:4px;background:#283548;overflow:hidden}.track i{height:100%;display:block;background:#75adff;width:0}.wrap{overflow:auto;max-height:250px;border:1px solid #2d3b50;border-radius:8px}table{width:100%;border-collapse:collapse;font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:6px 7px;border-bottom:1px solid #293649}th{position:sticky;top:0;background:#172333;color:#aebdd0}.good{color:#68d6ab}.bad{color:#ffa18e}.warn{color:#e6b76c}.recommend{padding:10px;border:1px solid #36455a;border-radius:8px;background:#172333;white-space:pre-line}.chart{background:#131e2d;border:1px solid #2d3b50;border-radius:8px;padding:8px}.chart svg{display:block;width:100%;height:145px}.hidden{display:none!important}.footer{justify-content:flex-start}.footer small{flex:1}
  </style><button id="open" class="hidden">7M · Latencia</button><section class="panel"><header><div><h2>7M Latency Lab <small>v${VERSION}</small></h2><small>SportsDT · comparación de servidores</small></div><button id="min" aria-label="Minimizar">−</button></header><div class="main">
  <div class="servers" id="servers"></div><div class="controls"><label>Feed<select id="kind"><option value="both">Ambos</option><option value="live">Incremental</option><option value="full">Completo</option></select></label><label>URL<select id="mode"><option value="both">Ambas variantes</option><option value="plain">Sin parámetro</option><option value="dated">Con parámetro</option></select></label><label>Rondas<input id="n" type="number" min="1" max="100" value="10"></label><label>Pausa (s)<input id="delay" type="number" min="5" max="60" value="5"></label><button id="start" class="primary">Iniciar</button><button id="stop" disabled>Detener</button></div>
  <div><div class="status"><span id="state" role="status">Listo</span><small id="progress">0 / 0</small></div><div class="track"><i id="bar"></i></div></div>
  <div class="recommend" id="winner">Sin datos suficientes para recomendar un servidor.</div>
  <div class="wrap"><table><thead><tr><th>Servidor</th><th>Feed</th><th>URL</th><th>Válidas</th><th>P50</th><th>P95</th><th>Min–Max</th><th>Últ. FN</th><th>Lag ≤1</th><th>Saltos</th><th>Igual / conflicto</th></tr></thead><tbody id="summary"></tbody></table></div>
  <div class="chart"><small>Mediana por combinación (ms) · menor es mejor</small><svg id="chart" viewBox="0 0 720 145" role="img" aria-label="Mediana de latencia"></svg></div>
  <div class="wrap"><table><thead><tr><th>Hora</th><th>Servidor</th><th>Feed/URL</th><th>HTTP</th><th>ms</th><th>Bytes*</th><th>Cache/Age</th><th>FN</th><th>Lag</th><th>Edad ts</th><th>NCAA / cambios</th><th>Contenido</th><th>Resultado</th></tr></thead><tbody id="rows"></tbody></table></div>
  <div class="footer"><button id="copy" disabled>Copiar JSON</button><button id="csv" disabled>Exportar CSV</button><button id="clear" disabled>Limpiar</button><small id="note"></small></div>
  <small>* Bytes del texto decodificado. Lag = distancia en FN al servidor más avanzado de la misma ronda y combinación. Edad ts no equivale a retraso de anotación. Saltos observados no implican pérdida de datos del servidor. Contenido compara marcador/estado a igual FN; no prueba exactitud ni independencia. Las solicitudes a los servidores se lanzan en paralelo por combinación, no se ejecuta el JS recibido.</small>
  </div></section>`;
  const $=id=>root.getElementById(id);
  const short=h=>h==="px-js-basket.7mdt.com"?"PX":h==="js-basket.7mdt.com"?"INT":"CN";
  for(const h of C.hosts){const l=document.createElement("label"),i=document.createElement("input");i.type="checkbox";i.checked=true;i.value=h;l.append(i,document.createTextNode(h));$("servers").append(l);}
  let rows=[],settings=null,run=null,target=0;
  const prev=new Map();
  const fmt=v=>v==null?"—":String(v);
  function request(host,kind,mode,round,now){
    const url=C.buildUrl(host,kind,mode,now),at=new Date().toISOString(),start=performance.now();
    let done=false,handle,resolve,timer;
    const promise=new Promise(r=>resolve=r);
    const finish=(res={},failure="")=>{
      if(done)return;done=true;clearTimeout(timer);
      const ms=C.round(performance.now()-start),body=typeof res.responseText==="string"?res.responseText:"";
      const h=C.headers(res.responseHeaders||""),f=C.inspect(kind,body),status=Number(res.status||0),ok=!failure&&status===200&&f.valid;
      resolve({host,kind,mode,round,at,url,status,ms,ok,error:failure||(status!==200?`HTTP ${status}`:!f.valid?"Formato inesperado":""),bytes:new TextEncoder().encode(body).length,cache:h["cf-cache-status"]||h["x-cache"]||null,age:h.age??null,dateHeader:h.date??null,packetAge:C.packetAge(at,ms,f.serverTime),...f});
    };
    timer=setTimeout(()=>{finish({},"Timeout");try{handle?.abort();}catch{}},12000);
    try{handle=GM_xmlhttpRequest({method:"GET",url,anonymous:true,timeout:10000,responseType:"text",onload:r=>finish(r),onerror:r=>finish(r,"Red"),ontimeout:r=>finish(r,"Timeout"),onabort:r=>finish(r,"Cancelado")});}catch(e){finish({},String(e?.message||e));}
    return {promise,abort(){finish({},"Cancelado");try{handle?.abort();}catch{}}};
  }
  function tableRow(body,values){const tr=document.createElement("tr");for(const [v,cls] of values){const td=document.createElement("td");td.textContent=fmt(v);if(cls)td.className=cls;tr.append(td);}body.append(tr);}
  function combinations(){return (settings?.hosts??C.hosts).flatMap(h=>(settings?.kinds??C.kinds).flatMap(k=>(settings?.modes??C.modes).map(m=>({host:h,kind:k,mode:m}))));}
  function summaries(){return combinations().map(c=>{const r=rows.filter(x=>x.host===c.host&&x.kind===c.kind&&x.mode===c.mode);return {...c,...C.stats(r),last:r.at(-1)??null};});}
  function exportRow(r){const {signature,...clean}=r;return clean;}
  function render(){
    const s=summaries();$("progress").textContent=`${rows.length} / ${target}`;$("bar").style.width=`${target?rows.length/target*100:0}%`;
    $("summary").replaceChildren();for(const x of s)tableRow($("summary"),[[short(x.host)],[names[x.kind]],[names[x.mode]],[`${x.ok}/${x.total}`,x.errors?"warn":x.ok?"good":""],[x.p50],[x.p95],[x.min===null?"—":`${x.min}–${x.max}`],[x.last?.sequence],[`${x.fresh}/${x.sequenceKnown}`],[x.gaps],[`${x.peerMatches} / ${x.peerConflicts}`,x.peerConflicts?"bad":""]]);
    const winners=[];for(const k of settings?.kinds??C.kinds)for(const m of settings?.modes??C.modes){const best=C.choose(rows,k,m);if(best)winners.push(`${names[k]} · ${names[m]}: ${best.host} — P50 ${best.p50} ms, P95 ${best.p95} ms`);}
    $("winner").textContent=winners.length?"Mejor candidato observado (no proveedor verificado):\n"+winners.join("\n"):"Sin candidato elegible: mínimo 5 muestras, ≥90% válidas y frescas, 3 coincidencias a igual FN, sin conflicto ni retroceso; última muestra al día.";
    $("rows").replaceChildren();for(const x of rows.slice(-120).reverse())tableRow($("rows"),[[new Date(x.at).toLocaleTimeString()],[short(x.host)],[`${names[x.kind]}/${x.mode}`],[x.status||"—"],[x.ms],[x.bytes],[`${x.cache??"—"}/${x.age??"—"}`],[x.sequence],[x.lag,x.lag>1?"warn":""],[x.packetAge===null?"—":`${x.packetAge}s`],[x.kind==="full"?x.ncaa:x.updates],[x.peer,x.peer==="conflict"?"bad":x.peer==="match"?"good":""],[x.ok?"OK":x.error,x.ok?"good":"bad"]]);
    const svg=$("chart");svg.replaceChildren();const plotted=s.filter(x=>x.p50!==null),max=Math.max(100,...plotted.map(x=>x.p50));const ns="http://www.w3.org/2000/svg";
    const add=(tag,attrs,t)=>{const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));if(t!==undefined)node.textContent=t;svg.append(node);};
    const width=680/Math.max(1,plotted.length);
    plotted.forEach((x,i)=>{const h=100*x.p50/max,px=20+i*width;add("rect",{x:px+3,y:110-h,width:Math.max(4,width-7),height:h,rx:3,fill:x.kind==="live"?"#75adff":"#55d3ad"});add("text",{x:px+width/2,y:106-h,fill:"#e6edf5","font-size":10,"text-anchor":"middle"},x.p50);add("text",{x:px+width/2,y:124,fill:"#a7b5c8","font-size":9,"text-anchor":"middle"},`${short(x.host)} ${x.kind==="live"?"I":"C"}`);add("text",{x:px+width/2,y:137,fill:"#a7b5c8","font-size":9,"text-anchor":"middle"},x.mode==="plain"?"sin":"con");});
    $("copy").disabled=!rows.length;$("csv").disabled=!rows.length;$("clear").disabled=!!run||!rows.length;
  }
  function controls(active){$("start").disabled=active;$("stop").disabled=!active;for(const i of root.querySelectorAll("input,select"))i.disabled=active;}
  function pause(ms,t){return new Promise(resolve=>{const timer=setTimeout(()=>{t.wake=null;resolve();},ms);t.wake=()=>{clearTimeout(timer);t.wake=null;resolve();};});}
  async function start(){
    if(run)return;
    const hosts=[...$("servers").querySelectorAll("input:checked")].map(i=>i.value);if(!hosts.length){$("state").textContent="Selecciona al menos un servidor";return;}
    const kinds=$("kind").value==="both"?C.kinds:[$("kind").value],modes=$("mode").value==="both"?C.modes:[$("mode").value];
    const n=Math.max(1,Math.min(100,Math.trunc(Number($("n").value)||10))),delay=Math.max(5,Math.min(60,Number($("delay").value)||5));
    $("n").value=n;$("delay").value=delay;rows=[];prev.clear();target=n*hosts.length*kinds.length*modes.length;
    settings={hosts,kinds,modes,n,delay,startedAt:new Date().toISOString()};const t={cancel:false,active:[],wake:null};run=t;controls(true);render();
    try{
      for(let i=0;i<n&&!t.cancel;i++){
        const groups=kinds.flatMap(k=>modes.map(m=>[k,m]));if(i%2)groups.reverse();
        for(const [k,m] of groups){if(t.cancel)break;$("state").textContent=`Ronda ${i+1}/${n} · ${names[k]} · ${names[m]}`;
          const now=Date.now();t.active=hosts.map(h=>request(h,k,m,i+1,now));const batch=await Promise.all(t.active.map(a=>a.promise));t.active=[];
          rows.push(...C.annotate(batch.filter(r=>r.error!=="Cancelado"),prev));render();
        }
        if(i+1<n&&!t.cancel){$("state").textContent=`Pausa ${delay}s`;await pause(delay*1000,t);}
      }
      $("state").textContent=t.cancel?"Prueba detenida":"Prueba completada";
    }catch(e){$("state").textContent="Error: "+String(e?.message||e);}
    finally{if(run===t){run=null;controls(false);render();}}
  }
  $("start").onclick=start;$("stop").onclick=()=>{if(run){run.cancel=true;for(const a of run.active)a.abort();run.wake?.();}};
  $("min").onclick=()=>{root.querySelector(".panel").classList.add("hidden");$("open").classList.remove("hidden");};$("open").onclick=()=>{root.querySelector(".panel").classList.remove("hidden");$("open").classList.add("hidden");};
  $("clear").onclick=()=>{if(!run){rows=[];settings=null;target=0;prev.clear();$("state").textContent="Listo";render();}};
  $("copy").onclick=()=>{const report={version:VERSION,settings,exportedAt:new Date().toISOString(),summary:summaries().map(({last,...s})=>({...s,last:last?exportRow(last):null})),recommendations:(settings?.kinds??[]).flatMap(k=>(settings?.modes??[]).map(m=>{const x=C.choose(rows,k,m);return {kind:k,mode:m,host:x?.host??null,p50:x?.p50??null,p95:x?.p95??null};})),rows:rows.map(exportRow)};try{GM_setClipboard(JSON.stringify(report,null,2),"text");$("note").textContent="JSON copiado.";}catch(e){$("note").textContent=String(e);}};
  $("csv").onclick=()=>{const data=rows.map(exportRow),keys=Object.keys(data[0]),cell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=[keys.join(","),...data.map(r=>keys.map(k=>cell(r[k])).join(","))].join("\r\n");const u=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=u;a.download="7m-latency-v002.csv";root.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);};
  render();
}
const core=createCore();
if(typeof module==='object'&&module.exports){module.exports=core;return;}
launch(core);
})();
