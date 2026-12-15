// ==UserScript==
// @name         7M Latency Lab
// @namespace    rover.tools.7m
// @version      0.0.1
// @description  Benchmark manual de los feeds de baloncesto 7M
// @match        https://basket.7msport.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      px-js-basket.7mdt.com
// @run-at       document-idle
// @noframes
// ==/UserScript==
(() => {
  'use strict';
  const BASE = 'https://px-js-basket.7mdt.com/livedts/';
  const FEEDS = { live: 'Incremental', full: 'Completo' };
  const VERSION = '0.0.1';
  const round = n => Math.round(n * 10) / 10;
  function urlFor(kind, now = Date.now()) {
    const seconds = Math.floor(now / 1000);
    return BASE + (kind === 'live' ? `sxl.js?date=${seconds}` : `S2_fen1.js?${seconds}`);
  }
  function parseHeaders(raw = '') {
    const result = Object.create(null);
    for (const line of raw.split(/\r?\n/)) {
      const pos = line.indexOf(':');
      if (pos > 0) result[line.slice(0, pos).toLowerCase().trim()] = line.slice(pos + 1).trim();
    }
    return result;
  }
  function inspect(kind, body) {
    const sequence = body.match(/\bfn\s*:\s*(\d+)/)?.[1] ?? null;
    const rst = body.match(/\brst\s*:\s*(\d+)/)?.[1] ?? null;
    const serverTime = body.match(/\bts\s*:\s*['"]([^'"]+)['"]/)?.[1] ?? null;
    const games = [...body.matchAll(/\bbDt\s*\[\s*(\d+)\s*\]\s*=\s*\[/g)].length;
    const ncaa = [...body.matchAll(/\bbDt\s*\[\s*\d+\s*\]\s*=\s*\[\s*\d+\s*,\s*'[^']*'\s*,\s*2\s*,\s*'NCAA'/g)].length;
    const valid = kind === 'live' ? /\bsxl\s*=\s*\{/.test(body) && rst !== null : /\b(?:var\s+)?bDt\s*=\s*(?:new\s+Array\s*\(|\[)/.test(body) && games > 0;
    return { valid, sequence, rst, serverTime, games: kind === 'full' ? games : null, ncaa: kind === 'full' ? ncaa : null };
  }
  function stats(rows) {
    const successful = rows.filter(x => x.ok);
    const values = successful.map(x => x.ms).sort((a, b) => a - b);
    const n = values.length;
    const mid = Math.floor(n / 2);
    return { total: rows.length, ok: n, errors: rows.length - n,
      availability: rows.length ? round(100*n/rows.length) : null,
      min: n ? values[0] : null, max: n ? values[n-1] : null,
      p50: n ? round(n % 2 ? values[mid] : (values[mid-1]+values[mid])/2) : null,
      p95: n ? values[Math.ceil(n*.95)-1] : null,
      mean: n ? round(values.reduce((a,b)=>a+b,0)/n) : null,
      sequences: new Set(successful.map(x=>x.sequence).filter(x=>x!==null)).size };
  }
  function request(kind, transport = GM_xmlhttpRequest) {
    const url = urlFor(kind), started = performance.now(), at = new Date().toISOString();
    let handle, done = false, resolve;
    const promise = new Promise(r => { resolve = r; });
    const finish = (response = {}, failure = '') => {
      if (done) return;
      done = true;
      const ms = round(performance.now() - started);
      const status = Number(response.status || 0), body = typeof response.responseText === 'string' ? response.responseText : '';
      const h = parseHeaders(response.responseHeaders || '');
      const fields = inspect(kind, body);
      const ok = !failure && status === 200 && fields.valid;
      resolve({ at, kind, url, status, ms, ok, error: failure || (status !== 200 ? `HTTP ${status}` : !fields.valid ? 'Formato inesperado' : ''), bytes: new TextEncoder().encode(body).length, cache: h['cf-cache-status'] || h['x-cache'] || null, age: h.age ?? null, dateHeader: h.date ?? null, ...fields });
    };
    try {
      handle = transport({method:'GET',url,timeout:10000,responseType:'text',anonymous:true,onload:r=>finish(r),onerror:r=>finish(r,'Red'),ontimeout:r=>finish(r,'Timeout'),onabort:r=>finish(r,'Cancelado')});
    } catch (e) { finish({}, String(e?.message || e)); }
    return {promise, abort(){try{handle?.abort();}catch{} finish({},'Cancelado');}};
  }
  if (typeof module === 'object' && module.exports) { module.exports = {urlFor, parseHeaders, inspect, stats, request}; return; }
  if (document.querySelector('#rover-7m-latency-lab')) return;
  const host = document.createElement('div'); host.id = 'rover-7m-latency-lab';
  const root = host.attachShadow({mode:'open'}); document.body.append(host);
  root.innerHTML = `<style>
  :host{all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;font:13px/1.45 system-ui,sans-serif;color:#e6edf5;color-scheme:dark}
  *{box-sizing:border-box} button,select,input{font:inherit;color:inherit} button{cursor:pointer;border:1px solid #344256;border-radius:7px;background:#202c3d;padding:7px 10px}button:disabled{opacity:.42;cursor:default}button:hover:not(:disabled){filter:brightness(1.18)}button.primary{background:#245fc5;border-color:#3475df}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #6a9cf4;outline-offset:2px}
  .panel{width:min(680px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;background:#111a28;border:1px solid #344256;border-radius:12px;box-shadow:0 12px 48px #0007}header{display:flex;align-items:center;justify-content:space-between;padding:12px 15px;border-bottom:1px solid #2a3648}h2{font-size:15px;margin:0;font-weight:650}small,.muted{color:#a1afc2;font-size:11px}.main{padding:14px;display:grid;gap:12px}.controls{display:flex;gap:9px;align-items:end;flex-wrap:wrap}label{display:grid;gap:4px;color:#aebdd0;font-size:11px}select,input{background:#162233;border:1px solid #344256;border-radius:6px;padding:7px 8px}input{width:78px} .status{display:flex;justify-content:space-between;gap:8px;align-items:center}.track{height:4px;background:#283548;border-radius:5px;overflow:hidden}.track i{display:block;background:#6a9cf4;height:100%;width:0;transition:width .2s}.cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}.card{background:#172333;border:1px solid #2d3b50;border-radius:8px;padding:10px;min-width:0}.card h3{margin:0 0 8px;font-size:12px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.metric strong{display:block;font-size:17px;font-variant-numeric:tabular-nums}.metric span{font-size:10px;color:#a1afc2}.chart{border:1px solid #2d3b50;border-radius:8px;padding:8px;background:#131e2d}.chart svg{display:block;width:100%;height:125px}.legend{display:flex;gap:15px}.live{color:#75adff}.full{color:#55d3ad}.tablewrap{max-height:210px;overflow:auto}table{width:100%;border-collapse:collapse;font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}th,td{text-align:left;padding:6px 5px;border-bottom:1px solid #293649}th{position:sticky;top:0;background:#172333;color:#aebdd0;font-weight:500}.good{color:#69d4ab}.bad{color:#ff9a8c}.footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.footer .muted{flex:1}.hidden{display:none!important}#open{box-shadow:0 4px 18px #0005} @media(max-width:480px){.cards{grid-template-columns:1fr}.panel{max-height:calc(100vh - 24px)}}
  </style><button id="open" class="hidden">7M · Latencia</button><section class="panel" aria-label="7M Latency Lab"><header><div><h2>7M Latency Lab <small>v${VERSION}</small></h2><small>SportsDT · HTTP benchmark</small></div><button id="min" aria-label="Minimizar">−</button></header><div class="main"><div class="controls"><label>Feed<select id="mode"><option value="both">Ambos</option><option value="live">Incremental</option><option value="full">Completo</option></select></label><label>Muestras por feed<input id="count" type="number" min="1" max="200" value="20"></label><label>Pausa (s)<input id="interval" type="number" min="5" max="60" value="5" step="1"></label><button id="start" class="primary">Iniciar</button><button id="stop" disabled>Detener</button></div><div><div class="status"><span id="state" role="status">Listo para medir</span><small id="progress">0 / 0</small></div><div class="track"><i id="bar"></i></div></div><div class="cards" id="cards"></div><div class="chart"><div class="legend"><span class="live">● Incremental</span><span class="full">● Completo</span><small>ms · respuestas válidas</small></div><svg id="chart" viewBox="0 0 560 125" role="img" aria-label="Latencias de respuestas"></svg></div><div class="tablewrap"><table><thead><tr><th>Hora local</th><th>Feed</th><th>HTTP</th><th>ms</th><th>Bytes*</th><th>Cache</th><th>Age</th><th>FN / NCAA</th><th>Resultado</th></tr></thead><tbody id="rows"></tbody></table></div><div class="footer"><button id="copy" disabled>Copiar JSON</button><button id="csv" disabled>Exportar CSV</button><button id="clear" disabled>Limpiar</button><small id="note" class="muted">* Tamaño del texto UTF-8, no tráfico comprimido.</small></div><small>Latencia HTTP completa, no retraso del marcador respecto a la cancha. No se ejecuta el JS recibido. Las solicitudes son manuales y secuenciales.</small></div></section>`;
  const $ = id => root.getElementById(id);
  let rows = [], run = null, target = 0, settings = null;
  const fmt = n => n == null ? '—' : `${n} ms`;
  function render() {
    $('cards').innerHTML = Object.entries(FEEDS).map(([kind,name]) => {
      const s = stats(rows.filter(x=>x.kind===kind));
      return `<div class="card"><h3 class="${kind}">${name} · ${s.ok}/${s.total} válidas</h3><div class="metrics">${[['P50',fmt(s.p50)],['P95',fmt(s.p95)],['Última',fmt(rows.filter(x=>x.kind===kind&&x.ok).at(-1)?.ms)],['Mín / Máx',s.min===null?'—':`${s.min}/${s.max}`],['Éxito',s.availability===null?'—':`${s.availability}%`],['Errores',s.errors]].map(([label,value])=>`<div class="metric"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div></div>`;
    }).join('');
    $('progress').textContent = `${rows.length} / ${target}`;
    $('bar').style.width = `${target?100*rows.length/target:0}%`;
    const body = $('rows'); body.replaceChildren();
    for(const row of rows.slice(-100).reverse()){
      const tr=document.createElement('tr');
      const cells=[new Date(row.at).toLocaleTimeString(),FEEDS[row.kind],row.status||'—',row.ms,row.bytes,row.cache??'—',row.age??'—',row.kind==='live'?row.sequence??'—':row.ncaa??'—',row.ok?'OK':row.error];
      cells.forEach((v,i)=>{const td=document.createElement('td');td.textContent=String(v);if(i===8)td.className=row.ok?'good':'bad';tr.append(td);});body.append(tr);
    }
    const good=rows.filter(x=>x.ok);const max=Math.max(100,Math.ceil(Math.max(0,...good.map(x=>x.ms))/100)*100);
    const svg=$('chart');let html='';
    for(const fraction of [0,.5,1]){const y=106-fraction*90;html+=`<line x1="46" x2="550" y1="${y}" y2="${y}" stroke="#344256" stroke-dasharray="3 4"/><text x="40" y="${y+4}" text-anchor="end" fill="#a1afc2" font-size="10">${Math.round(max*fraction)}</text>`;}
    for(const [kind,color] of [['live','#75adff'],['full','#55d3ad']]){let points=[];function flush(){if(points.length>1)html+=`<polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="1.8"/>`;points=[];}rows.forEach((r,i)=>{if(r.kind!==kind)return;if(!r.ok){flush();return;}const x=46+504*i/Math.max(1,rows.length-1),y=106-90*r.ms/max;points.push(`${x},${y}`);html+=`<circle cx="${x}" cy="${y}" r="2.5" fill="${color}"/>`;});flush();}svg.innerHTML=html;
    $('copy').disabled=!rows.length;$('csv').disabled=!rows.length;$('clear').disabled=!!run||!rows.length;
  }
  function setRunning(running){$('start').disabled=running;$('stop').disabled=!running;for(const id of ['mode','count','interval'])$(id).disabled=running;}
  function pause(ms, token){return new Promise(resolve=>{const timer=setTimeout(()=>{token.wake=null;resolve();},ms);token.wake=()=>{clearTimeout(timer);token.wake=null;resolve();};});}
  async function start(){
    if(run)return;
    const mode=$('mode').value, kinds=mode==='both'?['live','full']:[mode];
    const n=Math.max(1,Math.min(200,Math.trunc(Number($('count').value)||20)));
    const delay=Math.max(mode==='live'?1:5,Math.min(60,Number($('interval').value)||5));
    $('count').value=n;$('interval').value=delay;rows=[];target=n*kinds.length;
    const token={cancel:false,active:null,wake:null};run=token;settings={mode,n,delay,startedAt:new Date().toISOString()};setRunning(true);render();
    try{
      for(let i=0;i<n&&!token.cancel;i++){
        for(const kind of kinds){if(token.cancel)break;$('state').textContent=`Midiendo ${FEEDS[kind]} · ${i+1}/${n}`;token.active=request(kind);const result=await token.active.promise;token.active=null;if(token.cancel)break;rows.push(result);render();}
        if(i+1<n&&!token.cancel){$('state').textContent=`Pausa de ${delay} s`;await pause(delay*1000,token);}
      }
      $('state').textContent=token.cancel?'Prueba detenida':'Prueba completada';
    }catch(e){$('state').textContent='Error: '+String(e?.message||e);}
    finally{if(run===token){run=null;setRunning(false);render();}}
  }
  $('mode').onchange=()=>{$('interval').min=$('mode').value==='live'?'1':'5';if(Number($('interval').value)<Number($('interval').min))$('interval').value=$('interval').min;};
  $('start').onclick=start;$('stop').onclick=()=>{if(run){run.cancel=true;run.active?.abort();run.wake?.();}};
  $('clear').onclick=()=>{if(!run){rows=[];target=0;settings=null;$('state').textContent='Listo para medir';render();}};
  $('min').onclick=()=>{root.querySelector('.panel').classList.add('hidden');$('open').classList.remove('hidden');};$('open').onclick=()=>{root.querySelector('.panel').classList.remove('hidden');$('open').classList.add('hidden');};
  $('copy').onclick=()=>{const report={version:VERSION,settings,exportedAt:new Date().toISOString(),summary:Object.fromEntries(Object.keys(FEEDS).map(k=>[k,stats(rows.filter(x=>x.kind===k))])),rows};try{GM_setClipboard(JSON.stringify(report,null,2),'text');$('note').textContent='JSON copiado.';}catch(e){$('note').textContent='No se pudo copiar: '+String(e);}};
  $('csv').onclick=()=>{const keys=Object.keys(rows[0]);const cell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const csv=[keys.join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n');const u=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='7m-latency-'+new Date().toISOString().replace(/[:.]/g,'-')+'.csv';root.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);};
  render();
})();
