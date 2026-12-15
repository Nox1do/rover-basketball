// ==UserScript==
// @name         Yahoo Shangrila Lab
// @namespace    rover.tools.yahoo.shangrila
// @version      0.0.1
// @description  Diagnóstico de acceso y parciales NCAAB de Yahoo
// @match        https://sports.yahoo.com/*
// @match        https://basket.7msport.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      graphite-secure.sports.yahoo.com
// @run-at       document-idle
// @noframes
// ==/UserScript==
(()=>{"use strict";
function core(){
 const base="https://graphite-secure.sports.yahoo.com/v1/query/shangrila/";
 const targets=[{away:["north alabama","north alabama lions"],home:["morehead state","morehead state eagles"]},{away:["siena","siena saints"],home:["monmouth","monmouth hawks"]}];
 const norm=x=>String(x??"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
 const names=t=>[t?.fullName,t?.displayName,t?.location,t?.name].map(norm);
 const validId=x=>typeof x==="string"&&/^ncaab\.g\.[A-Za-z0-9]+$/.test(x);
 function url(endpoint,params){
  if(!["leagueGameIdsByDate","scoreboardGame","playbookGame","playbookBoxscore","playbookBoxscorePoll"].includes(endpoint))throw Error("Ruta inválida");
  return base+endpoint+"?"+Object.entries({...params,lang:"en-US",region:"US",tz:"America/New_York"}).map(([k,v])=>encodeURIComponent(k)+"="+encodeURIComponent(v)).join("&");
 }
 function schedule(date){if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date)throw Error("Fecha inválida");return url("leagueGameIdsByDate",{leagues:"ncaab",dates:date.replace(/-/g,"")});}
 function ids(j){if(!Array.isArray(j?.data?.leagues))throw Error("data.leagues ausente");return [...new Set(j.data.leagues.flatMap(x=>Array.isArray(x?.games)?x.games:[]).map(x=>x?.gameId).filter(validId))];}
 function games(j){if(!Array.isArray(j?.data?.games))throw Error("data.games ausente");return j.data.games.filter(g=>validId(g?.gameId));}
 function identify(rows){return targets.map(t=>{const a=rows.filter(g=>names(g.awayTeam??g.basicAwayTeam).some(n=>t.away.includes(n))&&names(g.homeTeam??g.basicHomeTeam).some(n=>t.home.includes(n)));return {away:t.away[0],home:t.home[0],id:a.length===1?a[0].gameId:null,count:a.length};});}
 const number=x=>(typeof x==="number"||typeof x==="string"&&/^\d+$/.test(x))&&Number.isSafeInteger(Number(x))&&Number(x)>=0?Number(x):null;
 function summary(g){return {id:g.gameId,away:g.awayTeam?.fullName??g.awayTeam?.displayName??g.basicAwayTeam?.displayName??null,home:g.homeTeam?.fullName??g.homeTeam?.displayName??g.basicHomeTeam?.displayName??null,awayId:g.awayTeamId??g.awayTeam?.teamId??null,homeId:g.homeTeamId??g.homeTeam?.teamId??null,status:g.status??null,statusDisplayName:g.statusDisplayName??null,period:g.currentPeriod??null,clock:g.timeLeft??null,ft:[number(g.awayScore),number(g.homeScore)],awayLineScore:g.awayLineScore??null,homeLineScore:g.homeLineScore??null,coverage:g.gameCoverage??null,startTime:g.startTime??null,startDate:g.startDate??null};}
 function headers(s){const out={};for(const l of String(s??"").split(/\r?\n/)){const i=l.indexOf(":");if(i<1)continue;const k=l.slice(0,i).trim().toLowerCase();if(["age","cache-control","date","etag","last-modified","cf-cache-status","x-cache","via","content-type","retry-after","expires","vary"].includes(k))out[k]=l.slice(i+1).trim();}return out;}
 function detail(id){if(!validId(id))throw Error("ID no válido");return [
 {key:"GAME",url:url("playbookGame",{gameId:id})},
 {key:"BOX",url:url("playbookBoxscore",{gameId:id,isCollegeBasketball:"true"})},
 {key:"POLL",url:url("playbookBoxscorePoll",{gameId:id,isCollegeBasketball:"true"})}
 ];}
 return {url,schedule,ids,games,identify,summary,headers,detail,validId};
}
function launch(C){
 if(document.getElementById("rover-yahoo-lab"))return;
 const host=document.createElement("div");host.id="rover-yahoo-lab";document.body.append(host);const root=host.attachShadow({mode:"open"});
 root.innerHTML=`<style>:host{position:fixed;right:12px;bottom:70px;z-index:2147483647;font:13px system-ui;color:#e6edf7;color-scheme:dark}*{box-sizing:border-box}button,input{font:inherit;color:inherit;background:#233046;border:1px solid #43516a;border-radius:6px;padding:7px}button{cursor:pointer}button:disabled{opacity:.5}section{width:min(680px,calc(100vw - 24px));max-height:80vh;overflow:auto;background:#111a28;border:1px solid #43516a;border-radius:10px;padding:12px}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;font-size:11px}small{color:#a7b5c8}.hidden{display:none}</style><button id="open">Yahoo · Shangrila Lab</button><section id="panel" class="hidden"><div class="row" style="justify-content:space-between"><strong>Yahoo Shangrila Lab · v0.0.1</strong><button id="min">−</button></div><small>Diagnóstico de acceso, identificación y parciales NCAAB. No modifica resultados.</small><div class="row"><label>Fecha NY <input id="date" type="date" value="2026-12-15"></label><button id="start">Probar endpoints</button><button id="copy" disabled>Copiar JSON</button></div><div id="status">Listo</div><pre id="log"></pre></section>`;
 const $=id=>root.getElementById(id);let report=null,busy=false;
 $("open").onclick=()=>{$("panel").classList.remove("hidden");$("open").classList.add("hidden");};$("min").onclick=()=>{$("panel").classList.add("hidden");$("open").classList.remove("hidden");};
 function render(){if(!report)return;$("log").textContent=report.requests.map(x=>`${x.key} · HTTP ${x.status} · ${x.ms} ms · ${x.error??(x.games?.length??0)+" partidos"}`).join("\n")+"\n\n"+JSON.stringify(report.targets??[],null,2);$("copy").disabled=false;}
 function request(key,url){return new Promise(resolve=>{
  let done=false,h,timer;const start=performance.now();
  const finish=(r={},error=null)=>{if(done)return;done=true;clearTimeout(timer);const row={key,url,at:Date.now(),status:Number(r.status||0),ms:Math.round(performance.now()-start),headers:C.headers(r.responseHeaders),error,body:null};if(!error&&row.status===200)try{row.body=JSON.parse(r.responseText);if(row.body?.errors?.length)row.error="GraphQL errors";}catch(e){row.error="JSON inválido";row.prefix=String(r.responseText??"").slice(0,300);}else if(!error)row.error="HTTP "+row.status;report.requests.push(row);render();resolve(row);};
  timer=setTimeout(()=>{finish({},"Timeout");try{h?.abort();}catch{}},12000);
  try{h=GM_xmlhttpRequest({method:"GET",url,anonymous:true,responseType:"text",timeout:10000,headers:{Accept:"application/json",Origin:"https://sports.yahoo.com",Referer:"https://sports.yahoo.com/"},onload:r=>finish(r),onerror:r=>finish(r,"Red"),ontimeout:r=>finish(r,"Timeout"),onabort:r=>finish(r,"Cancelado")});}catch(e){finish({},String(e));}
 });}
 const blocked=r=>[401,403,429].includes(r.status);
 $("start").onclick=async()=>{if(busy)return;let schedule;try{schedule=C.schedule($("date").value);}catch(e){$("status").textContent=e.message;return;}busy=true;$("start").disabled=true;$("date").disabled=true;report={version:"0.0.1",date:$("date").value,startedAt:new Date().toISOString(),requests:[],targets:[],scoreboard:[]};$("status").textContent="Consultando cartelera...";
  try{
   const a=await request("SCHEDULE",schedule);if(a.error)throw Error(a.error);
   const ids=C.ids(a.body);report.listedIds=ids;if(!ids.length)throw Error("Sin IDs NCAAB reconocibles");
   if(ids.length>300)throw Error("Cartelera superior al límite de 300 IDs");
   const all=[];
   for(let i=0;i<ids.length;i+=100){const b=await request("SCOREBOARD",C.url("scoreboardGame",{gameId:ids.slice(i,i+100).join(",")}));if(b.error)throw Error(b.error);const requested=new Set(ids.slice(i,i+100));const rows=C.games(b.body).filter(g=>requested.has(g.gameId));b.games=rows.map(C.summary);all.push(...rows);}
   report.scoreboard=all.map(C.summary);report.targets=C.identify(all);render();
   if(!report.targets.some(x=>x.id))throw Error("No se identificaron los partidos objetivo");
   for(const target of report.targets.filter(x=>x.id)){for(const v of C.detail(target.id)){const row=await request(v.key+"_"+target.id,v.url);if(blocked(row))throw Error(row.error+"; no se repite");if(!row.error)try{row.games=C.games(row.body).filter(g=>g.gameId===target.id).map(C.summary);}catch(e){row.error=e.message;}}}
   $("status").textContent="Prueba completada · exporta JSON";
  }catch(e){$("status").textContent=e.message;}finally{report.endedAt=new Date().toISOString();busy=false;$("start").disabled=false;$("date").disabled=false;render();}
 };
 $("copy").onclick=()=>{if(report){GM_setClipboard(JSON.stringify(report,null,2),"text");$("status").textContent+=" · JSON copiado";}};
}
launch(core());})();
