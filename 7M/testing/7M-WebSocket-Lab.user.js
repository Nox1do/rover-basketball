// ==UserScript==
// @name         7M WebSocket Lab
// @namespace    rover.tools.7m.websocket
// @version      0.0.4
// @description  Diagnóstico experimental de WebSocket binario 7M
// @match        https://basket.7msport.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      api-intl.7mdt.com
// @connect      px-js-basket.7mdt.com
// @connect      js-basket.7m.com.cn
// @connect      site.api.espn.com
// @connect      theanalyst.com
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
  if(!raw||!["BasketballList","BasketballListUpdate","BasketballListLuckUpdate"].includes(t))return {...info,kind:"unknown",type};
  const d=wire(raw),version=id(get(d,t==="BasketballListLuckUpdate"?4:6,0));if(version===null)return {...info,kind:"invalid",type,reason:"Versión ausente"};
  if(t==="BasketballListLuckUpdate")return {...info,kind:"odds",type,version,company:num(get(d,5,0)),counts:[1,2,3].map(k=>all(d,k,2).length)};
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

function monitoring(C){
 const hosts={PX:"px-js-basket.7mdt.com",CN:"js-basket.7m.com.cn"};
 const arr=String.raw`\[(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^\[\]'"])*\]`;
 function fields(s){return [...s.slice(1,-1).matchAll(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^,]+/g)].map(x=>x[0].trim().replace(/^['"]|['"]$/g,""));}
 const n=x=>x!=null&&/^\d+$/.test(String(x))&&Number.isSafeInteger(Number(x))?Number(x):null;
 function normalized(state,v,h,format=2){
 if(![2,4].includes(format)||n(state)===null||[v,h].some(a=>a.length!==format+2||a.some(x=>n(x)===null)||a.slice(0,-1).reduce((p,q)=>p+q,0)!==a.at(-1)))return null;
 const periods=Array.from({length:format},(_,i)=>[v[i],h[i]]);
 return {state:Number(state),format,periods,h1:format===2?periods[0]:[v[0]+v[1],h[0]+h[1]],h2:format===2?periods[1]:[v[2]+v[3],h[2]+h[3]],ot:[v[format],h[format]],ft:[v[format+1],h[format+1]]};
 }
 function webFull(body,scope="NCAA"){
  const seq=body.match(/\bGetFn\s*=\s*(\d+)/)?.[1];if(!seq)throw Error("GetFn ausente");
  const rows=[...body.matchAll(new RegExp(String.raw`\bbDt\s*\[\s*(\d+)\s*\]\s*=\s*(${arr})`,"g"))];if(!rows.length)throw Error("Cartelera vacía");
  const games=new Map();
  for(const m of rows){const a=fields(m[2]);const format=n(a[2]);if(scope==="ULEB"?(a[3]!=="ULEB"||format!==4):(a[3]!=="NCAA"||format!==2))continue;if(games.has(m[1]))throw Error("ID duplicado");
   const score=normalized(a[0],(format===4?[17,18,19,20,21,23]:[17,18,21,23]).map(i=>n(a[i])),(format===4?[10,11,12,13,14,16]:[10,11,14,16]).map(i=>n(a[i])),format);
   games.set(m[1],{id:m[1],away:a[8],home:a[6],date:a[1],league:a[3],format,awayId:a[7],homeId:a[5],score});
  }
  return {seq,games};
 }
 function webLive(body){
  const seq=body.match(/\bfn\s*:\s*(\d+)/)?.[1],start=body.match(/\bc\s*:\s*\[/);if(!seq||!start||!/\bsxl\s*=\s*\{/.test(body))throw Error("Incremental inválido");
  const tail=body.slice(start.index+start[0].length),end=tail.search(/\]\s*,\s*fn\s*:/);if(end<0)throw Error("Incremental incompleto");
  const data=tail.slice(0,end),records=[...data.matchAll(new RegExp(arr,"g"))].map(x=>fields(x[0]));
  if(data.trim()&&!records.length||records.some(x=>x.length<16||n(x[0])===null))throw Error("Registros inválidos");
  const games=new Map();for(const a of records){const format=n(a[14]);if(![2,4].includes(format))continue;const v=(format===4?[7,8,9,10,11]:[7,8,11]).map(i=>n(a[i])),h=(format===4?[2,3,4,5,6]:[2,3,6]).map(i=>n(a[i]));
   if([...v,...h].some(x=>x===null)||(format===2&&[4,5,9,10].some(i=>n(a[i])!==0)))continue;
   games.set(a[0],normalized(a[1],[...v,v.reduce((x,y)=>x+y,0)],[...h,h.reduce((x,y)=>x+y,0)],format));
  }return {seq,games};
 }
 function mobile(x,format=2){if(!x?.home||!x?.away)return null;
  const convert=s=>{if((format===2&&(s.score3||s.score4))||s.scoreFull==null)return null;const a=[s.score1??0,s.score2??0,...(format===4?[s.score3??0,s.score4??0]:[]),s.scoreOt??0,s.scoreFull];return a.slice(0,-1).reduce((p,q)=>p+q,0)===a.at(-1)?a:null;};
  const a=convert(x.away),h=convert(x.home);return a&&h?normalized(x.state,a,h,format):null;
 }
 function sequence(old,next){if(old==null)return "baseline";const d=BigInt(next)-BigInt(old);return d===0n?"duplicate":d<0n?"regression":d===1n?"next":"gap";}
 function key(score){return JSON.stringify([score.state,score.h1,score.h2,score.ot,score.ft]);}
 function marks(s){if(!s)return [];const result=[["TOTAL",s.ft.join("-")]];if(s.format===4){for(let i=0;i<4;i++)if(s.periods[i].some(x=>x>0))result.push(["Q"+(i+1)+"_LIVE",s.periods[i].join("-")]);if([9,11].includes(s.state))result.push(["FT",s.ft.join("-")]);return result;}if([4,8,9,10,11].includes(s.state))result.push(["H1",s.h1.join("-")]);if([8,9,10,11].includes(s.state))result.push(["H2",s.h2.join("-")]);if([9,11].includes(s.state))result.push(["FT",s.ft.join("-")]);return result;}
 function record(track,id,s,at,version,baseline,events,source){
  if(!s)return;const prev=track.get(id);
  for(const [field,value] of marks(s)){
   const before=prev?marks(prev).find(x=>x[0]===field)?.[1]:undefined;
   if(before===value)continue;
   events.push({source,id,field,value,at,version,censored:baseline||!prev,correction:field!=="TOTAL"&&!field.endsWith("_LIVE")&&before!==undefined});
  }
  track.set(id,s);
 }
 function compare(events){
  const groups=new Map();
  for(const e of events){const k=[e.id,e.field,e.value].join("|");if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}
  const out=[];
  for(const [k,all] of groups){const ws=all.filter(e=>e.source==="WS"),px=all.filter(e=>e.source==="PX"),cn=all.filter(e=>e.source==="CN");if(ws.length!==1||ws[0].censored)continue;
   const peers=[px,cn].filter(a=>a.length===1&&!a[0].censored).map(a=>a[0]);if(!peers.length)continue;
   out.push({id:ws[0].id,field:ws[0].field,value:ws[0].value,wsAt:ws[0].at,peers:peers.map(e=>({source:e.source,at:e.at,webMinusWsMs:e.at-ws[0].at}))});
  }return out;
 }
 return {hosts,webFull,webLive,mobile,sequence,key,marks,record,compare};
}
function external(){
 const targets=[
 {id:"1371124",rover:"1256960",away:"North Alabama",home:"Morehead State",aliases:[["north alabama","north alabama lions"],["morehead state","morehead state eagles"]]},
 {id:"1371125",rover:"1256961",away:"Siena",home:"Monmouth",aliases:[["siena","siena saints"],["monmouth","monmouth hawks"]]}
 ];
 const norm=x=>String(x??"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
 const n=x=>x!=null&&String(x).trim()!==""&&Number.isSafeInteger(Number(x))&&Number(x)>=0?Number(x):null;
 const pair=(a,b)=>n(a)===null||n(b)===null?null:[n(a),n(b)];
 const match=(names,aliases)=>names.some(x=>aliases.includes(norm(x)));
 const names=t=>[t?.displayName,t?.shortDisplayName,t?.location,t?.name,t?.officialName,t?.shortName,t?.teamName];
 function espn(j){
  if(!Array.isArray(j?.events))throw Error("ESPN: events ausente");
  const out=[];
  for(const t of targets){
   const candidates=j.events.flatMap(e=>(e.competitions??[]).map(c=>({e,c,h:c.competitors?.find(x=>x.homeAway==="home"),a:c.competitors?.find(x=>x.homeAway==="away")}))).filter(x=>match(names(x.a?.team),t.aliases[0])&&match(names(x.h?.team),t.aliases[1]));
   if(candidates.length!==1){out.push({id:t.id,error:"ESPN: "+candidates.length+" coincidencias"});continue;}
   const {e,c,h,a}=candidates[0],st=c.status??e.status,ty=st?.type,period=n(st?.period);
   if(!ty){out.push({id:t.id,error:"Estado ESPN ausente"});continue;}
   const final=ty.completed===true&&ty.state==="post"&&/FINAL/i.test(String(ty.name)),h1Done=final||ty.name==="STATUS_HALFTIME"||(ty.state==="in"&&period>=2),h2Done=final||(ty.state==="in"&&period>=3);
   const read=i=>pair(a.linescores?.[i]?.value,h.linescores?.[i]?.value);
   const ft=pair(a.score,h.score);
   out.push({id:t.id,providerId:String(e.id),away:a.team?.displayName,home:h.team?.displayName,state:ty.name,playing:ty.state==="in"||final,ft,h1:read(0),h2:read(1),h1Done,h2Done,final});
  }return out;
 }
 function opta(j){
  const all=[],seen=new Set();
  function visit(x,depth=0){if(!x||typeof x!=="object"||depth>14||seen.has(x))return;seen.add(x);if(x.matchInfo?.id&&Array.isArray(x.matchInfo.contestant))all.push(x);for(const y of Object.values(x))visit(y,depth+1);}
  visit(j);
  return targets.map(t=>{
   const matches=all.map(m=>({m,a:m.matchInfo.contestant.find(x=>String(x.position).toLowerCase()==="away"),h:m.matchInfo.contestant.find(x=>String(x.position).toLowerCase()==="home")})).filter(x=>match(names(x.a),t.aliases[0])&&match(names(x.h),t.aliases[1]));
   const uniq=new Map(matches.map(x=>[String(x.m.matchInfo.id),x]));
   if(uniq.size!==1)return {id:t.id,error:"Opta: "+uniq.size+" coincidencias; objetos match="+all.length};
   const {m,a,h}=[...uniq.values()][0],d=m.liveData?.matchDetails;
   if(!d)return {id:t.id,error:"Opta: matchDetails ausente"};
   const st=String(d.matchStatus??""),p=n(d.periodId),sc=d.scores??{},read=x=>pair(x?.away,x?.home);
   const final=/^(played|final|finished|fulltime|full time)$/i.test(st),half=/^(half time|halftime|half-time)$/i.test(st),playing=/^(playing|live|in progress)$/i.test(st);
   return {id:t.id,providerId:String(m.matchInfo.id),away:a.name??a.officialName,home:h.name??h.officialName,state:st,playing:playing||half||final,ft:read(sc.total),h1:read(sc.h1),h2:read(sc.h2),h1Done:final||half||(playing&&p>=2),h2Done:final||(playing&&p>=3),final,lastUpdated:d.lastUpdated??m.matchInfo.lastUpdated??null};
  });
 }
 function marks(x){
  if(!x||!x.playing)return [];
  return [["TOTAL",true,x.ft],["H1",x.h1Done,x.h1],["H2",x.h2Done,x.h2],["FT",x.final,x.ft]].filter(a=>a[1]&&a[2]).map(a=>[a[0],a[2].join("-")]);
 }
 function record(track,x,at,events,source){
  const old=track.get(x.id);
  for(const [field,value] of marks(x)){
   const before=marks(old).find(y=>y[0]===field)?.[1];if(before===value)continue;
   events.push({source,id:x.id,field,value,at,version:x.providerId,censored:!old||!old.playing,correction:field!=="TOTAL"&&before!==undefined});
  }
  track.set(x.id,x);
 }
 function compare(events){
  const groups=new Map();
  for(const e of events){if(!["WS","ESPN","Opta"].includes(e.source))continue;const k=[e.id,e.field,e.value].join("|");if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}
  const rows=[];
  for(const items of groups.values()){
   const unique=["WS","ESPN","Opta"].map(source=>items.filter(e=>e.source===source));
   const usable=unique.filter(a=>a.length===1&&!a[0].censored).map(a=>a[0]).sort((a,b)=>a.at-b.at);
   if(usable.length<2)continue;
   rows.push({id:items[0].id,field:items[0].field,value:items[0].value,observed:usable.map(e=>({source:e.source,at:e.at,deltaMs:e.at-usable[0].at})),allThree:usable.length===3,excluded:["WS","ESPN","Opta"].filter(x=>!usable.some(e=>e.source===x))});
  }return rows;
 }
 return {targets,espn,opta,marks,record,compare};
}
function launch2(C,M){
 const E=external();
 if(document.getElementById("rover-7m-ws-lab"))return;
 const host=document.createElement("div");host.id="rover-7m-ws-lab";document.body.append(host);const root=host.attachShadow({mode:"open"});
 root.innerHTML=`<style>:host{position:fixed;left:14px;top:18px;z-index:2147483647;font:13px system-ui;color:#e6edf5;color-scheme:dark}*{box-sizing:border-box}button,input,select{font:inherit;color:inherit;background:#233046;border:1px solid #43516a;border-radius:6px;padding:7px}button{cursor:pointer}button:disabled{opacity:.4}section{width:min(780px,calc(100vw - 28px));max-height:85vh;overflow:auto;background:#111a28;border:1px solid #43516a;border-radius:10px;padding:13px}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}label{display:grid;gap:4px;color:#bac7d9;font-size:11px}input{width:95px}input[type=date]{width:145px}small{color:#a7b5c8}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:140px;overflow:auto;font-size:11px}.hidden{display:none}.scroll{max-height:300px;overflow:auto}table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:5px;border-bottom:1px solid #344256}th{position:sticky;top:0;background:#172333}</style><button id="open">7M · WebSocket Lab</button><section id="panel" class="hidden"><div class="row" style="justify-content:space-between"><strong>7M WebSocket Lab · v0.0.4</strong><button id="min">−</button></div><small>WS principal · PX/CN respaldo · ULEB (4 cuartos) o NCAA (2 tiempos) por ID del feed web. Diagnóstico, sin escribir resultados.</small><div class="row"><label>Competición<select id="scope"><option value="NCAA_TEST">NCAA · North Alabama y Siena</option><option value="ULEB">ULEB · EuroCup</option><option value="NCAA">NCAA</option></select></label><label>Fecha UTC+8<input type="date" id="date"></label><label>Duración (min)<input id="duration" type="number" min="1" max="60" value="15"></label><label>Polling (s)<input id="interval" type="number" min="2" max="15" value="3"></label></div><div class="row"><button id="start">Iniciar</button><button id="stop" disabled>Detener</button><button id="copy" disabled>Copiar JSON</button></div><div id="status">Listo</div><div id="metrics" class="row"></div><div class="scroll"><table><thead><tr><th>Partido V @ L</th><th>WS</th><th>PX</th><th>CN</th><th>ESPN</th><th>Opta</th><th>Fuente operativa</th></tr></thead><tbody id="games"></tbody></table></div><pre id="log"></pre><small>Comparación por mismo ID, periodo y marcador; Carteleras iniciales y paquetes recuperados se excluyen de las comparaciones; los cuartos LIVE son parciales observados, no certificados. Polling limita la precisión; no es RTT ni tiempo desde cancha. Fecha UTC+8: debe incluir los encuentros a seguir.</small></section>`;
 const $=id=>root.getElementById(id);$("date").value=new Date(Date.now()+28800000).toISOString().slice(0,10);
 let run=null,report=null;
 $("open").onclick=()=>{$("panel").classList.remove("hidden");$("open").classList.add("hidden");};$("min").onclick=()=>{$("panel").classList.add("hidden");$("open").classList.remove("hidden");};
 function render(){
  if(!report)return;
  const t=run??report._last;const m=report.metrics,comp=M.compare(report.events);
  $("metrics").textContent=`${t.scope}: ${t.catalog.size} · WS updates: ${m.updates} · Cuotas: ${m.odds} · Gaps: ${m.gaps} · Recuperados HTTP: ${m.recovered} · Reconexiones: ${m.reconnects} · Comparaciones: ${comp.length} · Handshake: ${m.handshakeMs??"—"} ms · Comparaciones externas: ${E.compare(report.events).length}`;
  $("games").replaceChildren();
  const rows=[...t.catalog.values()].filter(g=>t.scope==="NCAA_TEST"||["WS","PX","CN"].some(k=>{const s=t.tracks[k].get(g.id);return s&&s.state>0&&(s.state<9||report.events.some(e=>e.id===g.id&&e.field==="FT"&&!e.censored));}));
  for(const g of rows){const tr=document.createElement("tr"),ws=t.tracks.WS.get(g.id),px=t.tracks.PX.get(g.id),cn=t.tracks.CN.get(g.id);const healthy=k=>{if(!t.synced[k]||Date.now()-(t.lastGood[k]??0)>=(k==="WS"?20000:Math.max(15000,t.interval*4000)))return false;if(k==="WS")return true;const peer=k==="PX"?"CN":"PX";return !t.synced[peer]||Date.now()-(t.lastGood[peer]??0)>=Math.max(15000,t.interval*4000)||BigInt(t.seq[peer])-BigInt(t.seq[k])<=2n;};const chosen=healthy("WS")&&ws?"WS":healthy("PX")&&px&&healthy("CN")&&cn?(BigInt(t.seq.PX)>=BigInt(t.seq.CN)?"PX":"CN"):healthy("PX")&&px?"PX":healthy("CN")&&cn?"CN":"Sin datos fiables";
   for(const v of [`${g.away} @ ${g.home}`,ws?.ft.join("-")??"—",px?.ft.join("-")??"—",cn?.ft.join("-")??"—",t.ext.ESPN.get(g.id)?.ft?.join("-")??"—",t.ext.Opta.get(g.id)?.ft?.join("-")??"—",chosen]){const td=document.createElement("td");td.textContent=v;tr.append(td);} $("games").append(tr);}
  $("log").textContent=report.log.slice(-40).reverse().map(x=>`${new Date(x.at).toLocaleTimeString()} ${x.source}: ${x.message}`).join("\n");$("copy").disabled=false;
 }
 function log(t,source,message){if(run===t){report.log.push({at:Date.now(),source,message});render();}}
 function request(t,url,binary){return new Promise(resolve=>{
  const start=performance.now();let done=false,h,timer;
  const finish=(r={},error="")=>{if(done)return;done=true;clearTimeout(timer);t.aborts.delete(abort);resolve({at:Date.now(),ms:Math.round(performance.now()-start),status:Number(r.status||0),body:binary?r.response:r.responseText,error});};
  const abort=()=>{finish({},"Cancelado");try{h?.abort();}catch{}};t.aborts.add(abort);timer=setTimeout(()=>{finish({},"Timeout");try{h?.abort();}catch{}},12000);
  try{h=GM_xmlhttpRequest({method:"GET",url,anonymous:true,timeout:10000,responseType:binary?"arraybuffer":"text",headers:binary?{Accept:"application/x-protobuf, application/octet-stream"}:undefined,onload:r=>finish(r),onerror:r=>finish(r,"Red"),ontimeout:r=>finish(r,"Timeout"),onabort:r=>finish(r,"Cancelado")});}catch(e){finish({},String(e));}
 });}
 const active=t=>run===t;
 function saveRequest(t,source,kind,r){if(!active(t))return;report.requests.push({source,kind,at:r.at,ms:r.ms,status:r.status,error:r.error});}
 function apply(t,source,id,score,at,version,baseline=false){if(!t.catalog.has(id))return;if(score&&score.format!==t.catalog.get(id).format)return;if(!score){t.tracks[source].delete(id);return;}M.record(t.tracks[source],id,score,at,version,baseline,report.events,source);}
 function closeSocket(t){const ws=t.ws;t.ws=null;clearTimeout(t.connectTimer);if(ws)try{ws.onclose=null;ws.onmessage=null;ws.onerror=null;if(ws.readyState===WebSocket.OPEN){ws.send(C.subscribe("0",200));ws.close(1000,"Fin");}else if(ws.readyState===WebSocket.CONNECTING)ws.close();}catch{}}
 function stop(t,why){if(!active(t))return;run=null;closeSocket(t);for(const id of t.timers)clearTimeout(id);for(const a of [...t.aborts])a();report.endedAt=new Date().toISOString();report.endReason=why;report._last=t;$("status").textContent=why;$("start").disabled=false;$("stop").disabled=true;for(const x of root.querySelectorAll("input,select"))x.disabled=false;render();}
 function later(t,fn,ms){if(!active(t))return;const id=setTimeout(()=>{t.timers.delete(id);if(active(t))fn();},ms);t.timers.add(id);}
 async function snapshot(t,k){
  const r=await request(t,`https://${M.hosts[k]}/livedts/S2_fen1.js?${Math.floor(Date.now()/1000)}`,false);if(!active(t))return false;saveRequest(t,k,"snapshot",r);
  try{if(r.status!==200||r.error)throw Error(r.error||"HTTP "+r.status);const p=M.webFull(r.body,t.scope);if(t.scope==="NCAA_TEST"){for(const id of [...p.games.keys()])if(!E.targets.some(x=>x.id===id))p.games.delete(id);}
   if(t.seq[k]!=null&&M.sequence(t.seq[k],p.seq)==="regression")throw Error("Snapshot regresivo");
   for(const g of p.games.values())t.catalog.set(g.id,g);
   t.tracks[k].clear();for(const g of p.games.values())apply(t,k,g.id,g.score,r.at,p.seq,true);
   t.seq[k]=p.seq;t.synced[k]=true;t.lastGood[k]=r.at;log(t,k,`Snapshot ${p.seq} · ${p.games.size} ${t.scope}`);return true;
  }catch(e){t.synced[k]=false;log(t,k,e.message);return false;}
 }
 async function webTick(t,k){
  if(!active(t))return;
  try{
   if(!t.synced[k]){await snapshot(t,k);return;}
   const r=await request(t,`https://${M.hosts[k]}/livedts/sxl.js${k==="CN"?"?date="+Math.floor(Date.now()/1000):""}`,false);if(!active(t))return;saveRequest(t,k,"live",r);
   if(r.status!==200||r.error)throw Error(r.error||"HTTP "+r.status);
   const p=M.webLive(r.body),rel=M.sequence(t.seq[k],p.seq);
   if(rel==="regression")throw Error("FN regresivo");if(rel==="duplicate"){t.lastGood[k]=r.at;return;}
   if(rel==="gap"){
    report.metrics.webGaps++;let count=0;const target=BigInt(p.seq);t.synced[k]=false;
    while(active(t)&&BigInt(t.seq[k])+1n<target&&count<8){
     const cursor=t.seq[k],expected=(BigInt(cursor)+1n).toString();count++;
     const rr=await request(t,`https://${M.hosts[k]}/livedts/${cursor}.js?date=${Math.floor(Date.now()/1000)}`,false);if(!active(t))return;saveRequest(t,k,"recovery",rr);
     if(rr.status!==200||rr.error)break;
     let q;try{q=M.webLive(rr.body);}catch{break;}if(q.seq!==expected)break;
     for(const [id,s] of q.games)apply(t,k,id,s,rr.at,q.seq,true);t.seq[k]=q.seq;report.metrics.recovered++;
    }
    if(!active(t))return;
    if(BigInt(t.seq[k])+1n!==target){log(t,k,"Recuperación incompleta; nueva cartelera");await snapshot(t,k);return;}
    t.synced[k]=true;log(t,k,`Recuperados ${count} paquetes antes de ${p.seq}`);
   }
   for(const [id,s] of p.games)apply(t,k,id,s,r.at,p.seq,false);
   t.seq[k]=p.seq;t.lastGood[k]=r.at;render();
  }catch(e){t.synced[k]=false;log(t,k,e.message);}
  finally{later(t,()=>webTick(t,k),t.interval*1000);}
 }
 function retry(t,why){
  if(!active(t)||t.reconnecting)return;t.reconnecting=true;t.synced.WS=false;closeSocket(t);report.metrics.reconnects++;log(t,"WS",why+" · HTTP respaldo · reconexión");
  const delay=Math.min(30000,2000*2**Math.min(4,t.failures++));later(t,()=>connect(t),delay);
 }
 async function connect(t){
  if(!active(t))return;t.reconnecting=true;t.synced.WS=false;
  try{
   const r=await request(t,C.restUrl(t.date),true);if(!active(t))return;saveRequest(t,"WS","REST",r);
   if(r.status!==200||r.error)throw Error(r.error||"HTTP "+r.status);
   const b=r.body instanceof ArrayBuffer?new Uint8Array(r.body):ArrayBuffer.isView(r.body)?new Uint8Array(r.body.buffer,r.body.byteOffset,r.body.byteLength):null;if(!b)throw Error("REST no binario");
   const p=C.response(b);if(p.kind!=="snapshot"||p.state!==200||!p.matches?.length)throw Error(p.reason??p.message??"REST inválido");
   t.mobile=new Map(p.matches.map(x=>[x.id,x]));t.seq.WS=p.version;t.tracks.WS.clear();for(const x of p.matches)apply(t,"WS",x.id,M.mobile(x,t.catalog.get(x.id)?.format),r.at,p.version,true);
   const ws=new WebSocket(C.WS);t.ws=ws;ws.binaryType="arraybuffer";const at=performance.now();
   t.connectTimer=setTimeout(()=>{if(active(t)&&t.ws===ws){t.reconnecting=false;retry(t,"Timeout handshake");}},15000);
   ws.onopen=()=>{if(!active(t)||t.ws!==ws)return;clearTimeout(t.connectTimer);try{ws.send(C.subscribe(p.version));report.metrics.handshakeMs=Math.round(performance.now()-at);t.reconnecting=false;t.synced.WS=false;t.lastGood.WS=Date.now();log(t,"WS","Suscripción enviada · "+p.version); }catch(e){t.reconnecting=false;retry(t,e.message);}};
   ws.onmessage=e=>{
    if(!active(t)||t.ws!==ws)return;const at=Date.now();
    try{const x=C.response(new Uint8Array(e.data));report.frames.push({at,bytes:e.data.byteLength,kind:x.kind,version:x.version??null,timestamp:x.timestamp??null,updates:x.updates?.length??0,oddsCounts:x.counts??null});
     if(x.kind==="error"||x.kind==="invalid"||x.kind==="unknown")throw Error("Frame no aplicable: "+(x.message??x.type??x.kind));
     if(x.kind==="control")return;
     const rel=M.sequence(t.seq.WS,x.version);
     if(rel==="regression"||rel==="gap"){report.metrics.gaps++;throw Error("Versión "+rel+": "+t.seq.WS+" → "+x.version);}
     if(rel==="duplicate")return;
     if(x.kind==="snapshot"){t.mobile=new Map(x.matches.map(g=>[g.id,g]));t.tracks.WS.clear();for(const g of x.matches)apply(t,"WS",g.id,M.mobile(g,t.catalog.get(g.id)?.format),at,x.version,true);}
     else if(x.kind==="odds")report.metrics.odds++;
     else if(x.kind==="update"){
      report.metrics.updates++;
      if(x.removedFields)throw Error("Bajas detectadas; nueva cartelera necesaria");
      for(const g of x.matches){t.mobile.set(g.id,g);apply(t,"WS",g.id,M.mobile(g,t.catalog.get(g.id)?.format),at,x.version,true);}
      for(const g of x.updates){const old=t.mobile.get(g.id);if(!old)continue;const next=C.merge(old,g);t.mobile.set(g.id,next);apply(t,"WS",g.id,M.mobile(next,t.catalog.get(g.id)?.format),at,x.version);}
     }
     t.seq.WS=x.version;t.synced.WS=true;t.lastGood.WS=at;t.failures=0;render();
    }catch(err){retry(t,err.message);}
   };
   ws.onerror=()=>{if(active(t)&&t.ws===ws)log(t,"WS","Error de conexión");};
   ws.onclose=e=>{if(active(t)&&t.ws===ws){t.reconnecting=false;retry(t,"Cierre "+e.code);}};
  }catch(e){if(active(t)){t.reconnecting=false;retry(t,e.message);}}
 }
 async function externalTick(t,source){
  if(!active(t))return;
  const url=source==="ESPN"?"https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?groups=50&limit=1000&dates=20261215":"https://theanalyst.com/wp-json/sdapi/v1/basketballdata/match?scope=comp&id=3ihr18jrfe0d1ts00fuqfp3tz&from=2026-12-15&to=2026-12-16";
  try{
   const r=await request(t,url,false);if(!active(t))return;saveRequest(t,source,"external",r);
   if(r.status!==200||r.error)throw Error(r.error||"HTTP "+r.status);
   const rows=E[source==="ESPN"?"espn":"opta"](JSON.parse(r.body));
   for(const x of rows){
    if(x.error){t.ext[source].delete(x.id);report.externalObservations.push({source,at:r.at,...x});continue;}
    if(!x.ft&&x.playing){t.ext[source].delete(x.id);report.externalObservations.push({source,at:r.at,...x,error:"Total ausente"});continue;}
    const prev=t.ext[source].get(x.id);
    if(prev&&prev.providerId!==x.providerId){t.ext[source].delete(x.id);report.externalObservations.push({source,at:r.at,...x,error:"ID cambiado"});continue;}
    E.record(t.ext[source],x,r.at,report.events,source);report.externalObservations.push({source,at:r.at,...x});
   }
   log(t,source,rows.map(x=>x.id+": "+(x.error??x.ft?.join("-")??x.state)).join(" · "));
  }catch(e){t.ext[source].clear();report.externalObservations.push({source,at:Date.now(),error:e.message});log(t,source,e.message);}
  finally{later(t,()=>externalTick(t,source),Math.max(3,t.interval)*1000);}
 }
 function watchdog(t){if(!active(t))return;if(t.ws?.readyState===WebSocket.OPEN&&!t.reconnecting&&Date.now()-(t.lastGood.WS??0)>30000)retry(t,"30 s sin frame de datos");render();later(t,()=>watchdog(t),5000);}
 $("start").onclick=async()=>{
  if(run)return;const date=$("date").value,duration=Math.max(1,Math.min(60,Math.trunc(Number($("duration").value)||15))),interval=Math.max(2,Math.min(15,Number($("interval").value)||3));
  try{C.restUrl(date);}catch(e){$("status").textContent=e.message;return;}
  const scope=$("scope").value;if(scope==="NCAA_TEST"&&date!=="2026-12-16"){$("status").textContent="Para estos dos partidos usa 2026-12-16 (UTC+8)";return;}const t={date,scope,interval,ext:{ESPN:new Map(),Opta:new Map()},timers:new Set(),aborts:new Set(),catalog:new Map(),tracks:{WS:new Map(),PX:new Map(),CN:new Map()},seq:{WS:null,PX:null,CN:null},synced:{WS:false,PX:false,CN:false},lastGood:{},failures:0,reconnecting:false};run=t;
  report={version:"0.0.4",settings:{date,scope,duration,interval,externalDate:scope==="NCAA_TEST"?"2026-12-15":null},externalObservations:[],startedAt:new Date().toISOString(),metrics:{updates:0,odds:0,gaps:0,webGaps:0,recovered:0,reconnects:0,handshakeMs:null},requests:[],frames:[],events:[],log:[]};
  $("start").disabled=true;$("stop").disabled=false;for(const x of root.querySelectorAll("input,select"))x.disabled=true;$("status").textContent="Monitoreo activo · WS principal";render();
  later(t,()=>stop(t,"Prueba completada"),duration*60000);
  await Promise.all([snapshot(t,"PX"),snapshot(t,"CN")]);if(!active(t))return;
  connect(t);if(scope==="NCAA_TEST")for(const source of ["ESPN","Opta"])externalTick(t,source);for(const k of ["PX","CN"])later(t,()=>webTick(t,k),interval*1000);watchdog(t);
 };
 $("stop").onclick=()=>{if(run)stop(run,"Detenido manualmente");};
 $("copy").onclick=()=>{if(report){const {_last,...r}=report,t=run??_last;GM_setClipboard(JSON.stringify({...r,catalog:[...t.catalog.values()].map(({score,...g})=>g),lastScores:Object.fromEntries(Object.entries(t.tracks).map(([k,v])=>[k,Object.fromEntries(v)])),sequences:t.seq,synced:t.synced,comparisons:M.compare(r.events),externalComparisons:E.compare(r.events),externalLastScores:Object.fromEntries(Object.entries(t.ext).map(([k,v])=>[k,Object.fromEntries(v)]))},null,2),"text");$("status").textContent+=" · JSON copiado";}};
}
const C=core(wire);launch2(C,monitoring(C));})();
