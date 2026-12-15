// ==UserScript==
// @name         7M Latency Lab
// @namespace    rover.tools.7m
// @version      0.0.3
// @description  Benchmark comparativo de servidores y secuencias de 7M
// @match        https://basket.7msport.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      px-js-basket.7mdt.com
// @connect      js-basket.7mdt.com
// @connect      js-basket.7m.com.cn
// @connect      site.api.espn.com
// @connect      theanalyst.com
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
  const VERSION="0.0.3", names={live:"Incremental",full:"Completo",plain:"Sin parámetro",dated:"Con parámetro"};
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
  for(const h of C.hosts){const l=document.createElement("label"),i=document.createElement("input");i.type="checkbox";i.checked=h!=="js-basket.7mdt.com";i.value=h;l.append(i,document.createTextNode(h));$("servers").append(l);}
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
  $("csv").onclick=()=>{const data=rows.map(exportRow),keys=Object.keys(data[0]),cell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=[keys.join(","),...data.map(r=>keys.map(k=>cell(r[k])).join(","))].join("\r\n");const u=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=u;a.download="7m-latency-v003.csv";root.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);};
  render();
}
function adaptiveCore(){
  const PX="px-js-basket.7mdt.com",CN="js-basket.7m.com.cn";
  const num=v=>v!==null&&v!==undefined&&String(v).trim()!==""&&Number.isInteger(Number(v))&&Number(v)>=0?Number(v):null;
  const arr=String.raw`\[(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^\[\]'"])*\]`;
  function fields(s){return [...s.slice(1,-1).matchAll(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^,]+/g)].map(m=>m[0].trim().replace(/^['"]|['"]$/g,""));}
  function pair(a,b){const x=num(a),y=num(b);return x===null||y===null?null:[x,y];}
  function score(state,h1,h2,ot,ft,extra={}){
    const h1Done=[3,4,8,9,10,11].includes(state),final=[9,11].includes(state);
    return {...extra,state,h1,h2,ot,ft,h1Done,h2Done:[8,9,10,11].includes(state),final};
  }
  function snapshot(body){
    const sequence=num(body.match(/\bGetFn\s*=\s*(\d+)/)?.[1]);if(sequence===null)throw Error("GetFn ausente");
    const games=new Map(),all=[...body.matchAll(new RegExp(String.raw`\bbDt\s*\[\s*(\d+)\s*\]\s*=\s*(${arr})`,"g"))];
    if(!all.length)throw Error("Cartelera vacía");
    const seen=new Set();
    for(const m of all){const a=fields(m[2]);if(a.length<24||seen.has(m[1]))throw Error("Registro inválido o duplicado");seen.add(m[1]);if(a[3]!=="NCAA"||a[2]!=="2")continue;
      const state=num(a[0]);if(state===null)throw Error("Estado inválido");
      games.set(m[1],score(state,pair(a[17],a[10]),pair(a[18],a[11]),pair(a[21],a[14]),pair(a[23],a[16]),{id:m[1],away:a[8],home:a[6],date:a[1]}));}
    return {sequence,games,signature:JSON.stringify([...games].sort((a,b)=>a[0].localeCompare(b[0])))};
  }
  function packet(body){
    const sequence=num(body.match(/\bfn\s*:\s*(\d+)/)?.[1]);const start=body.match(/\bc\s*:\s*\[/);
    if(sequence===null||!start||!/\bsxl\s*=\s*\{/.test(body)||!/\brst\s*:\s*\d+/.test(body))throw Error("Incremental inválido");
    const tail=body.slice(start.index+start[0].length),end=tail.search(/\]\s*,\s*fn\s*:/);if(end<0)throw Error("Paquete incompleto");
    const data=tail.slice(0,end),records=[...data.matchAll(new RegExp(arr,"g"))].map(m=>fields(m[0]));
    if(data.trim()&&!records.length||records.some(a=>a.length<16||num(a[0])===null||num(a[1])===null))throw Error("Cambios inválidos");
    return {sequence,records,signature:JSON.stringify(records.map(a=>a.slice(0,16)).sort((a,b)=>a[0].localeCompare(b[0])))};
  }
  function update(games,p){
    const next=new Map(games);
    for(const a of p.records){const old=next.get(a[0]);if(!old)continue;if(a[14]!=="2")throw Error("Tipo de partido cambiado");
      const h1=pair(a[7],a[2]),h2=pair(a[8],a[3]),ot=pair(a[11],a[6]);
      if(!h1||!h2||!ot||[a[4],a[5],a[9],a[10]].some(v=>num(v)!==0))throw Error("Parciales NCAA inválidos");
      next.set(a[0],score(num(a[1]),h1,h2,ot,[h1[0]+h2[0]+ot[0],h1[1]+h2[1]+ot[1]],{id:old.id,away:old.away,home:old.home,date:old.date}));}
    return next;
  }
  function pick(batch,min=-1){
    const good=batch.filter(r=>r.ok&&r.data.sequence>=min);
    if(!good.length)return {reason:"Sin respuesta válida no regresiva",selected:null};
    const max=Math.max(...good.map(r=>r.data.sequence)),latest=good.filter(r=>r.data.sequence===max);
    if(new Set(latest.map(r=>r.data.signature)).size>1)return {reason:"Conflicto a igual FN",selected:null};
    return {selected:latest.sort((a,b)=>a.ms-b.ms)[0],reason:"FN más reciente"};
  }
  function gapAction(cursor,sequence){if(sequence<=cursor)return "ignore";if(sequence===cursor+1)return "apply";return sequence-cursor>50?"snapshot":"recover";}
  const url=(host,kind,n,now=Date.now())=>`https://${host}/livedts/${kind==="full"?"S2_fen1.js?"+Math.floor(now/1000):kind==="recovery"?n+".js?date="+Math.floor(now/1000):host===PX?"sxl.js":"sxl.js?date="+Math.floor(now/1000)}`;
  function espn(j,id){
    const ev=(j.events??[]).find(e=>String(e.id)===id);if(!ev)throw Error("ID ESPN no encontrado");
    const c=ev.competitions?.[0],h=c?.competitors?.find(x=>x.homeAway==="home"),v=c?.competitors?.find(x=>x.homeAway==="away"),s=c?.status??ev.status;if(!h||!v||!s?.type)throw Error("Formato ESPN");
    const p=(t,i)=>t.linescores?.[i]?.value;const period=num(s.period),final=s.type.completed===true&&s.type.state==="post"&&/FINAL/i.test(String(s.type.name??""));
    const h1Done=final||s.type.name==="STATUS_HALFTIME"||(s.type.state==="in"&&period>=2),h2Done=final||(s.type.state==="in"&&period>=3);
    const ot=(t)=>{const ls=t.linescores??[];if(ls.length<2)return null;const values=ls.slice(2).map(x=>num(x.value));return values.some(x=>x===null)?null:values.reduce((a,b)=>a+b,0);};
    return {id,away:v.team?.displayName??v.team?.name,home:h.team?.displayName??h.team?.name,state:s.type.name,h1:pair(p(v,0),p(h,0)),h2:pair(p(v,1),p(h,1)),ot:pair(ot(v),ot(h)),ft:pair(v.score,h.score),h1Done,h2Done,final};
  }
  function opta(j,id){
    const candidates=[];const visit=(v,depth=0)=>{if(!v||typeof v!=="object"||depth>12)return;if(v.matchInfo?.id===id)candidates.push(v);if(Array.isArray(v))v.forEach(x=>visit(x,depth+1));else Object.values(v).forEach(x=>visit(x,depth+1));};visit(j);
    if(candidates.length!==1)throw Error("ID Opta no encontrado o ambiguo");
    const m=candidates[0],teams=m.matchInfo.contestant??[],h=teams.find(x=>String(x.position).toLowerCase()==="home"),v=teams.find(x=>String(x.position).toLowerCase()==="away"),d=m.liveData?.matchDetails;
    if(!h||!v||!d)throw Error("Formato Opta");
    const s=d.scores??{},period=num(d.periodId),state=String(d.matchStatus??""),final=/^(played|final|finished|fulltime|full time)$/i.test(state);
    const h1Done=final||/^(half time|halftime|half-time)$/i.test(state)||(/^playing$/i.test(state)&&period>=2),h2Done=final||(/^playing$/i.test(state)&&period>=3);
    const read=x=>pair(x?.away,x?.home);
    return {id,away:v.name??v.officialName??v.shortName,home:h.name??h.officialName??h.shortName,state,h1:read(s.h1),h2:read(s.h2),ot:read(s.ot),ft:read(s.total),h1Done,h2Done,final,lastUpdated:d.lastUpdated??m.matchInfo.lastUpdated??null};
  }
  function milestones(s){if(!s)return [];return [["H1",s.h1Done,s.h1],["H2",s.h2Done,s.h2],["FT",s.final,s.ft]].filter(x=>x[1]&&x[2]!==null&&x[2]!==undefined).map(([k,,v])=>[k,v.join("-")]);}
  function changes(before,after){
    if(!after)return [];const out=[];
    for(const k of ["h1","h2","ot","ft"]){const a=before?.[k],b=after[k];if(JSON.stringify(a??null)===JSON.stringify(b??null))continue;const sealed=k==="h1"?before?.h1Done:k==="h2"?before?.h2Done:before?.final;
      const decrease=Array.isArray(a)&&Array.isArray(b)&&b.some((x,i)=>x<a[i]);
      out.push({field:k,from:a??null,to:b??null,correction:!!before&&(!!sealed||decrease)});}
    if(before?.state!==after.state)out.push({field:"state",from:before?.state??null,to:after.state,correction:false});return out;
  }
  function firstObserved(events){
  const by=new Map();
  for(const e of events){
    if(!e.milestone)continue;
    const key=e.milestone+"|"+e.value;
    if(!by.has(key))by.set(key,new Map());
    const m=by.get(key);
    if(!m.has(e.source)||e.at<m.get(e.source).at)m.set(e.source,{source:e.source,at:e.at,censored:!!(e.baseline||e.recovered)});
  }
  return [...by].map(([key,values])=>{
    const all=[...values.values()],excluded=all.filter(x=>x.censored).map(x=>x.source),observations=all.filter(x=>!x.censored).sort((a,b)=>a.at-b.at).map(({source,at})=>({source,at}));
    return {milestone:key.split("|")[0],value:key.split("|")[1],excluded,comparable:excluded.length===0&&observations.length>=2,observations};
  }).filter(x=>x.observations.length>0);
}
  return {PX,CN,url,snapshot,packet,update,pick,gapAction,espn,opta,milestones,changes,firstObserved};
}
function adaptivePanel(A,C){
  const lab=document.getElementById("rover-7m-latency-lab"),root=lab?.shadowRoot;if(!root)return;
  const original=root.querySelector(".panel"),header=original?.querySelector("header");if(!header)return;
  const switcher=document.createElement("button");switcher.textContent="Publicación en vivo";header.insertBefore(switcher,header.lastElementChild);
  const pane=document.createElement("section");pane.className="panel hidden";pane.setAttribute("aria-label","Prueba adaptativa");
  pane.innerHTML=`<style>.ad-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.ad-grid input{width:100%;min-width:0}.ad-card{background:#172333;border:1px solid #36455a;padding:10px;border-radius:8px}.ad-card strong{display:block;font-size:17px}.ad-msg{white-space:pre-line}.ad-help{white-space:normal}</style>
  <header><div><h2>7M · Publicación en vivo <small>v0.0.3</small></h2><small>PX + CN · ESPN · Opta Analyst</small></div><button id="ad-back">Volver al benchmark</button></header>
  <div class="main"><div class="ad-grid"><label>ID 7M<input id="ad-seven" type="text" placeholder="1371113"></label><label>ID ESPN (opcional)<input id="ad-espn" type="text" placeholder="401921737"></label><label>ID Opta (opcional)<input id="ad-opta" type="text" placeholder="ID alfanumérico"></label><label>Fecha del partido (NY)<input id="ad-date" type="date"></label></div>
  <div class="controls"><label>Rondas<input id="ad-n" type="number" min="1" max="600" value="120"></label><label>Pausa (s)<input id="ad-delay" type="number" min="2" max="60" value="3"></label><button id="ad-preview">Verificar IDs</button><button id="ad-start" class="primary" disabled>Iniciar</button><button id="ad-stop" disabled>Detener</button></div>
  <div id="ad-ident" class="recommend ad-msg">Verifica los equipos visitante y local antes de iniciar.</div><label style="display:flex;align-items:center"><input id="ad-confirm" type="checkbox" disabled> Confirmo que los IDs corresponden al mismo partido y orden visitante/local.</label>
  <div id="ad-state" role="status">Listo</div><div class="ad-grid" id="ad-cards"></div>
  <div class="wrap"><table><thead><tr><th>Fuente</th><th>Estado</th><th>H1</th><th>H2</th><th>OT</th><th>Total</th></tr></thead><tbody id="ad-scores"></tbody></table></div>
  <div class="wrap"><table><thead><tr><th>Periodo</th><th>Marcador V-L</th><th>Primera observación</th><th>Diferencias observadas</th></tr></thead><tbody id="ad-first"></tbody></table></div>
  <div class="wrap"><table><thead><tr><th>Hora</th><th>Fuente</th><th>Campo</th><th>Antes</th><th>Después</th><th>Tipo</th></tr></thead><tbody id="ad-events"></tbody></table></div>
  <div class="footer"><button id="ad-copy" disabled>Copiar JSON</button><small>Hora local: recepción de ESPN/Opta y aplicación validada de 7M. No mide retraso respecto a cancha. Datos iniciales y recuperados impiden declarar un ganador comparable. Dos mirrors de 7M cuentan como una sola fuente.</small></div></div>`;
  root.append(pane);const $=id=>root.getElementById("ad-"+id);
  $("date").value=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  let running=null,preview=null,report=null,liveState=new Map(),cursor=null,baselineSources=new Set(),lastScores=new Map(),seenMilestones=new Map(),cooldown=new Map();
  const names=["7M","ESPN","Opta"];
  function config(){const seven=$("seven").value.trim(),espn=$("espn").value.trim(),opta=$("opta").value.trim(),date=$("date").value;if(!/^\d+$/.test(seven)||espn&&!/^\d+$/.test(espn)||opta&&!/^[a-z0-9]+$/i.test(opta)||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error("IDs o fecha inválidos");return {seven,espn,opta,date,n:Math.min(600,Math.max(1,Math.trunc(Number($("n").value)||120))),delay:Math.min(60,Math.max(2,Number($("delay").value)||3))};}
  function renderRow(t,values){const tr=document.createElement("tr");for(const value of values){const td=document.createElement("td");td.textContent=value==null?"—":Array.isArray(value)?value.join("-"):String(value);tr.append(td);}t.append(tr);}
  function lock(on){for(const el of pane.querySelectorAll("input"))el.disabled=on;$("preview").disabled=on;$("back").disabled=on;$("stop").disabled=!on;$("start").disabled=on||!preview||!$("confirm").checked;$("confirm").disabled=on||!preview;}
  function invalidate(){preview=null;$("confirm").checked=false;$("confirm").disabled=true;$("start").disabled=true;$("ident").textContent="Verifica los IDs nuevamente.";}
  for(const id of ["seven","espn","opta","date"])$(id).oninput=invalidate;
  $("confirm").onchange=()=>{$("start").disabled=!preview||!$("confirm").checked||!!running;};
  switcher.onclick=()=>{if(root.getElementById("start").disabled)return;original.classList.add("hidden");pane.classList.remove("hidden");};
  $("back").onclick=()=>{if(running)return;pane.classList.add("hidden");original.classList.remove("hidden");};
  function get(url,source,parse,t){
    const start=performance.now(),at=Date.now();let done=false,handle,timer,resolve;const promise=new Promise(r=>resolve=r);
    const finish=(r={},error="")=>{if(done)return;done=true;clearTimeout(timer);t?.active.delete(abort);let data=null;const ms=C.round(performance.now()-start),status=Number(r.status||0);if(!error&&status===200)try{data=parse(r.responseText??"");}catch(e){error=String(e?.message??e);}else if(!error)error="HTTP "+status;resolve({source,url,at,receivedAt:Date.now(),ms,status,ok:!error&&!!data,error,data});};
    const abort=()=>{finish({},"Cancelado");try{handle?.abort();}catch{}};t?.active.add(abort);
    timer=setTimeout(()=>{finish({},"Timeout");try{handle?.abort();}catch{}},10000);
    try{handle=GM_xmlhttpRequest({method:"GET",url,anonymous:true,timeout:9000,responseType:"text",onload:r=>finish(r),onerror:r=>finish(r,"Red"),ontimeout:r=>finish(r,"Timeout"),onabort:r=>finish(r,"Cancelado")});}catch(e){finish({},String(e));}
    return promise;
  }
  function logRequest(r,kind){if(!report)return;const {data,...rest}=r;report.requests.push({...rest,kind,sequence:data?.sequence??null});}
  async function mirrors(kind,n,t,min=-1){
    const hosts=[A.PX,A.CN].filter(h=>(cooldown.get(h)??0)<=Date.now());const start=performance.now();
    const batch=await Promise.all(hosts.map(h=>get(A.url(h,kind,n),h,kind==="full"?A.snapshot:A.packet,t)));
    for(const r of batch){logRequest(r,kind);if(r.status===403)cooldown.set(r.source,Date.now()+60000);}
    const valid=batch.filter(r=>r.ok&&(kind!=="recovery"||r.data.sequence===n+1));
    const result=A.pick(valid,min);
    if(report)report.selections.push({at:Date.now(),kind,requested:n??null,selected:result.selected?.source??null,sequence:result.selected?.data.sequence??null,effectiveMs:C.round(performance.now()-start),reason:result.reason});
    return result.selected;
  }
  function other(cfg,t){
    const promises=[];
    if(cfg.espn)promises.push(get("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?groups=50&limit=1000&dates="+cfg.date.replace(/-/g,""),"ESPN",s=>A.espn(JSON.parse(s),cfg.espn),t));
    if(cfg.opta){const next=new Date(cfg.date+"T00:00:00Z");next.setUTCDate(next.getUTCDate()+1);promises.push(get("https://theanalyst.com/wp-json/sdapi/v1/basketballdata/match?scope=comp&id=3ihr18jrfe0d1ts00fuqfp3tz&from="+cfg.date+"&to="+next.toISOString().slice(0,10),"Opta",s=>A.opta(JSON.parse(s),cfg.opta),t));}
    return promises;
  }
  $("preview").onclick=async()=>{
    if(running)return;invalidate();let cfg;try{cfg=config();}catch(e){$("ident").textContent=e.message;return;}
    const t={active:new Set(),cancel:false};running=t;lock(true);$("state").textContent="Verificando IDs...";
    try{const [s,...others]=await Promise.all([mirrors("full",null,t),...other(cfg,t)]);if(t.cancel)return;
      const game=s?.data.games.get(cfg.seven);const lines=[game?`7M: ${game.away} @ ${game.home}`:"7M: ID no encontrado en cartelera activa"];
      for(const r of others)lines.push(r.ok?`${r.source}: ${r.data.away??"?"} @ ${r.data.home??"?"}`:`${r.source}: ${r.error}`);
      $("ident").textContent=lines.join("\n");
      if(game&&others.every(r=>r.ok&&r.data.away&&r.data.home)){preview=cfg;$("state").textContent="Confirma visualmente la identidad de ambos equipos.";}else $("state").textContent="No se puede verificar la vinculación.";
    }catch(e){$("state").textContent=e.message;}finally{running=null;lock(false);}
  };
  function record(source,s,at,{baseline=false,recovered=false}={}){
    if(!s||!report)return;const before=lastScores.get(source);baseline=baseline||!baselineSources.has(source);baselineSources.add(source);
    for(const ch of A.changes(before,s))report.events.push({source,at,baseline,recovered,...ch});
    const previous=seenMilestones.get(source)??new Map();
    for(const [milestone,value] of A.milestones(s)){if(previous.get(milestone)!==value){report.events.push({source,at,baseline,recovered,milestone,value,correction:previous.has(milestone)});previous.set(milestone,value);}}
    seenMilestones.set(source,previous);lastScores.set(source,s);
  }
  async function resync(cfg,t,why){
    const s=await mirrors("full",null,t,cursor??-1);if(!s||t.cancel)return false;
    if(!s.data.games.has(cfg.seven)){report.issues.push({at:Date.now(),reason:"ID ausente tras resincronizar"});return false;}
    cursor=s.data.sequence;liveState=s.data.games;report.issues.push({at:Date.now(),reason:why,sequence:cursor});
    record("7M",liveState.get(cfg.seven),Date.now(),{baseline:why==="inicio",recovered:why!=="inicio"});return true;
  }
  async function tick(cfg,t){
    const s=await mirrors("live",null,t);if(!s||t.cancel)return;
    const target=s.data.sequence,action=A.gapAction(cursor,target);
    if(action==="ignore")return;
    if(action==="snapshot"){await resync(cfg,t,"Salto >50");return;}
    let count=0;
    while(cursor+1<target&&!t.cancel){
      if(++count>8){await resync(cfg,t,"Límite de recuperación por ronda");return;}
      const r=await mirrors("recovery",cursor,t,cursor+1);
      if(!r||r.data.sequence!==cursor+1){await resync(cfg,t,"Paquete numerado ausente o inválido");return;}
      liveState=A.update(liveState,r.data);cursor=r.data.sequence;record("7M",liveState.get(cfg.seven),Date.now(),{recovered:true});
    }
    if(!t.cancel&&target===cursor+1){liveState=A.update(liveState,s.data);cursor=target;record("7M",liveState.get(cfg.seven),Date.now(),{recovered:action==="recover"});}
  }
  function render(){
    $("cards").replaceChildren();const req=report?.requests??[],sel=report?.selections??[],events=report?.events??[];
    const selections=sel.filter(x=>x.selected),p=C.stats(selections.map(x=>({ok:true,ms:x.effectiveMs})));
    for(const [title,value] of [["FN aplicado",cursor??"—"],["HTTP válidas",`${req.filter(x=>x.ok).length}/${req.length}`],["P50 selección",p.p50==null?"—":p.p50+" ms"],["Correcciones",events.filter(x=>x.correction&&!x.milestone).length]]){const d=document.createElement("div");d.className="ad-card";const a=document.createElement("small"),b=document.createElement("strong");a.textContent=title;b.textContent=String(value);d.append(a,b);$("cards").append(d);}
    $("scores").replaceChildren();for(const n of names){const s=lastScores.get(n);renderRow($("scores"),[n,s?.state,s?.h1,s?.h2,s?.ot,s?.ft]);}
    $("first").replaceChildren();for(const m of A.firstObserved(events)){const first=m.observations[0];renderRow($("first"),[m.milestone,m.value,m.comparable?`${first.source} ${new Date(first.at).toLocaleTimeString()}`:"No comparable",m.comparable?m.observations.map(o=>`${o.source} +${o.at-first.at} ms`).join(" · "):m.excluded.length?`Inicial/recuperado: ${m.excluded.join(", ")}`:"Falta otra fuente observada"]);}
    $("events").replaceChildren();for(const e of events.filter(e=>!e.milestone).slice(-100).reverse())renderRow($("events"),[new Date(e.at).toLocaleTimeString(),e.source,e.field,e.from,e.to,e.baseline?"Inicial":e.recovered?"Recuperado":e.correction?"Corrección":"Cambio"]);
    $("copy").disabled=!report;
  }
  function pause(ms,t){return new Promise(resolve=>{const timer=setTimeout(()=>{t.wake=null;resolve();},ms);t.wake=()=>{clearTimeout(timer);t.wake=null;resolve();};});}
  $("start").onclick=async()=>{
    if(running||!preview||!$("confirm").checked)return;let cfg;try{cfg=config();}catch(e){$("state").textContent=e.message;return;}
    if(["seven","espn","opta","date"].some(k=>cfg[k]!==preview[k])){invalidate();return;}
    const t={active:new Set(),cancel:false,wake:null};running=t;lock(true);cursor=null;liveState=new Map();baselineSources.clear();lastScores.clear();seenMilestones.clear();cooldown.clear();
    report={version:"0.0.3",config:cfg,startedAt:new Date().toISOString(),requests:[],selections:[],events:[],issues:[]};
    try{
      $("state").textContent="Cargando cartelera inicial";
      const initial=await Promise.all([resync(cfg,t,"inicio"),...other(cfg,t)]);if(!initial[0]||t.cancel)throw Error("No se pudo cargar el partido de 7M");
      for(const r of initial.slice(1)){logRequest(r,"external");if(r.ok)record(r.source,r.data,r.receivedAt,{baseline:true});}
      render();
      for(let i=0;i<cfg.n&&!t.cancel;i++){
        $("state").textContent=`Ronda ${i+1}/${cfg.n}`;
        const ext=other(cfg,t).map(async p=>{const r=await p;logRequest(r,"external");if(r.ok&&!t.cancel)record(r.source,r.data,r.receivedAt);});
        await Promise.all([tick(cfg,t).catch(async e=>{report.issues.push({at:Date.now(),reason:e.message});if(!t.cancel)await resync(cfg,t,"Error al aplicar incremental");}),...ext]);render();
        if(i+1<cfg.n&&!t.cancel)await pause(cfg.delay*1000,t);
      }
      $("state").textContent=t.cancel?"Detenido":"Prueba completada";
    }catch(e){$("state").textContent=t.cancel?"Detenido":"Error: "+e.message;}
    finally{report.endedAt=new Date().toISOString();running=null;lock(false);render();}
  };
  $("stop").onclick=()=>{if(running){running.cancel=true;for(const abort of [...running.active])abort();running.wake?.();}};
  $("copy").onclick=()=>{if(!report)return;const out={...report,firstObserved:A.firstObserved(report.events),lastScores:Object.fromEntries(lastScores)};GM_setClipboard(JSON.stringify(out,null,2),"text");$("state").textContent+=" · JSON copiado";};
  render();
}
const core=createCore();
if(typeof module==='object'&&module.exports){module.exports=core;return;}
launch(core);
adaptivePanel(adaptiveCore(),core);
})();
