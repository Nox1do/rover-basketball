import {createHalftimeHistory} from './halftime-history.js';
import {readMarketSettlement} from './market-settlement.js';
import {loadDailyEvents,easternDate} from './daily-events.js';
import {normalizeEspn,normalizeFox,normalizeKalshi,compareScores,classifyVerification} from './score-normalizer.mjs';
const FOX_API_KEY='jE7yBJVRNAwdDesMgTzTXUUSx1It41Fq';
const hosts=new Set(['site.api.espn.com','api.foxsports.com','api.elections.kalshi.com']);
export function requestJson(url,{fresh=false}={}){
 const u=new URL(url);
 if(u.protocol!=='https:'||!hosts.has(u.hostname))return Promise.reject(Error('Unapproved API host'));
 return new Promise((resolve,reject)=>{
  const request=typeof GM_xmlhttpRequest==='function'?GM_xmlhttpRequest:typeof GM!=='undefined'&&typeof GM.xmlHttpRequest==='function'?GM.xmlHttpRequest.bind(GM):null;
  if(!request){reject(Error('Tampermonkey HTTP API unavailable'));return;}
  const opts={method:'GET',url,anonymous:true,nocache:fresh,revalidate:fresh,timeout:15000,headers:{Accept:'application/json'},onload:r=>{try{if(r.status<200||r.status>=300)throw Error('HTTP '+r.status);if(r.finalUrl&&new URL(r.finalUrl).hostname!==u.hostname)throw Error('Unexpected redirect');resolve(JSON.parse(r.responseText));}catch(e){reject(e);}},onerror:()=>reject(Error('Network error')),ontimeout:()=>reject(Error('HTTP timeout')),onabort:()=>reject(Error('HTTP aborted'))};
  try{const result=request(opts);if(result?.catch)result.catch(reject);}catch(e){reject(e);}
 });
}

const espnBase='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball';
const kalshiBase='https://api.elections.kalshi.com/trade-api/v2/live_data';
const pairKey=(a,b)=>[a,b].sort().join(':');
const errorText=e=>e instanceof Error?e.message:String(e);
const clock=()=>performance.now();
export function adaptEspnSummary(payload,event){
 const h=payload?.header,c=h?.competitions?.[0];
 if(String(h?.id)!==event.espn.id||String(c?.id)!==event.espn.id||easternDate(c.date)!==easternDate(event.espn.time)||h.league?.id!=='41')throw Error('ESPN summary identity/date/league mismatch');
 if(!Array.isArray(c.competitors)||c.competitors.length!==2)throw Error('Invalid ESPN competitors');
 const status=c.status??{},t=status.type??{},final=t.completed===true&&t.state==='post'&&/^STATUS_FINAL(?:_|$)/.test(t.name??'');
 const lengths=c.competitors.map(x=>Array.isArray(x.linescores)?x.linescores.length:0);
 let period=Number(status.period);
 if(!Number.isInteger(period)||period<1){
  if(final&&lengths[0]===lengths[1]&&lengths[0]>=2&&lengths[0]<=20){
   const detail=[t.detail,t.shortDetail,t.name].join(' ');
   const ot=detail.match(/\b(?:(\d+)\s*)?OT\b/i);
   const declared=ot?2+Number(ot[1]??1):null;
   if(declared!==null&&declared!==lengths[0])throw Error('ESPN overtime count mismatch');
   period=lengths[0];
  }else if(t.state==='in'&&/HALFTIME/i.test(t.name??''))period=1;
  else if(t.state==='in'&&/\b2nd Half\b/i.test(t.detail??''))period=2;
  else period=0;
 }
 const competitors=c.competitors.map(x=>{
  if(!x.team?.id)throw Error('ESPN team ID missing');
  const lines=x.linescores??[];
  const positional=lines.every(l=>l.period===undefined||l.period===null);
  if(!positional&&lines.some(l=>!Number.isInteger(Number(l.period))||Number(l.period)<1))throw Error('ESPN mixed period schema');
  return {...x,linescores:lines.map((l,i)=>({...l,period:positional?i+1:Number(l.period)}))};
 });
 return {id:String(h.id),date:c.date,competitions:[{...c,status:{...status,period},competitors}]};
}
export function createBrowserService(resolver,getJson=requestJson,{now=Date.now,identityTtl=300000,scoreTtl=15000,historyStorage=null}={}){
 const history=createHalftimeHistory({storage:historyStorage,now});
 const days=new Map(),scoresCache=new Map(),inflight=new Map(),providerCache=new Map(),providerFlights=new Map();
 const eventKey=e=>[e.espn.id,e.fox.id,e.kalshi.id,e.espn.time,e.rover.away,e.rover.home].join('|');
 function trim(map,max){while(map.size>max)map.delete(map.keys().next().value);}
 async function daily(day,{fresh=false}={}){
  const prior=days.get(day);
  if(prior&&(!prior.done||(!fresh&&now()-prior.time<identityTtl)))return prior.promise;
  const entry={time:now(),done:false,value:null};
  entry.promise=(async()=>{
   const result=await loadDailyEvents(resolver,day,{getJson:u=>getJson(u,{fresh:true}),foxApiKey:FOX_API_KEY});
   const byPair=new Map();
   for(const e of result.events){if(e.status!=='MATCHED')continue;const key=pairKey(e.rover.away,e.rover.home);const list=byPair.get(key)??[];list.push(e);byPair.set(key,list);}
   return {result,byPair};
  })();
  days.set(day,entry);trim(days,7);
  try{entry.value=await entry.promise;entry.time=now();return entry.value;}catch(e){if(days.get(day)===entry)days.delete(day);throw e;}finally{entry.done=true;}
 }
 function peekDay(day){const e=days.get(day);return e?.done&&e.value&&now()-e.time<identityTtl?e.value:null;}
 function candidates(snapshot,rover){return snapshot.byPair.get(pairKey(rover.away.roverCode,rover.home.roverCode))??[];}
 function peekScore(event){
  const entry=scoresCache.get(eventKey(event));
  return entry&&(entry.final||now()-entry.time<scoreTtl)?entry.row:null;
 }
 function readProvider(url,fresh){
  const key=(fresh?'fresh:':'preview:')+url;
  const pending=providerFlights.get(key);if(pending)return pending;
  const cached=providerCache.get(url);
  if(!fresh&&cached&&now()-cached.time<scoreTtl)return Promise.resolve(cached.value);
  const request=Promise.resolve().then(()=>getJson(url,{fresh})).then(value=>{providerCache.set(url,{value,time:now()});trim(providerCache,400);return value;}).finally(()=>{if(providerFlights.get(key)===request)providerFlights.delete(key);});
  providerFlights.set(key,request);return request;
 }
 function scores(event,{fresh=false}={}){
  if(event?.status!=='MATCHED')return Promise.reject(Error('Unverified event'));
  const key=eventKey(event),flightKey=(fresh?'fresh:':'preview:')+key;
  if(inflight.has(flightKey))return inflight.get(flightKey);
  if(!fresh){const cached=peekScore(event);if(cached)return Promise.resolve(cached);}
  const request=(async()=>{
   const started=clock(),observedAt=now(),timing={},errors={},values={};
   const urls={espn:espnBase+'/summary?event='+encodeURIComponent(event.espn.id),fox:'https://api.foxsports.com/bifrost/v1/cbk/event/'+encodeURIComponent(event.fox.id)+'/data?api-version=1.1&apikey='+encodeURIComponent(FOX_API_KEY),kalshi:kalshiBase+'/batch?milestone_ids='+encodeURIComponent(event.kalshi.id),kalshiPbp:kalshiBase+'/milestone/'+encodeURIComponent(event.kalshi.id)+'/game_stats'};
   const keys=Object.keys(urls);
   const results=await Promise.allSettled(keys.map(async p=>{const t=clock();try{return await readProvider(urls[p],fresh);}finally{timing[p]=Math.round(clock()-t);}}));
   results.forEach((x,i)=>{const p=keys[i];if(x.status==='fulfilled')values[p]=x.value;else errors[p]=errorText(x.reason);});
   const s={},sourceStatus={};
   let scheduled=false,scheduledTime=null;
   function normalize(p,fn){try{s[p]=fn();}catch(e){errors[p]=errorText(e);}}
   if(values.espn)normalize('espn',()=>{
    const summary=adaptEspnSummary(values.espn,event);
    const competition=summary.competitions[0];
    const score=normalizeEspn(summary,event);
    const state=competition.status.type;
    sourceStatus.espn=state?.name;
    scheduled=state?.state==='pre'&&['STATUS_SCHEDULED','STATUS_PRE_GAME'].includes(state.name);
    if(scheduled&&competition.timeValid!==false)scheduledTime=summary.date;
    return score;
   });
   if(values.fox)normalize('fox',()=>{
    const score=normalizeFox(values.fox,event);
    sourceStatus.fox=values.fox.header.statusLine;
    return score;
   });
   if(values.kalshi)normalize('kalshi',()=>{
    const rows=values.kalshi.live_datas;
    if(!Array.isArray(rows)||rows.length!==1||rows[0].milestone_id!==event.kalshi.id)throw Error('Unexpected Kalshi live milestone');
    const score=normalizeKalshi(rows[0],values.kalshiPbp??null,event);
    sourceStatus.kalshi=rows[0].details?.status;
    return score;
   });
   const halftimeHistory=history.update(key,s.kalshi,values.kalshi?.live_datas?.[0]?.details,{observedAt});
   const kalshiProvider=typeof values.kalshi?.live_datas?.[0]?.details?.provider==='string'?values.kalshi.live_datas[0].details.provider:null;
   const row={event,scores:s,errors,sourceStatus,scheduled,scheduledTime,halftimeHistory,kalshiProvider,comparison:compareScores([s.espn,s.fox,s.kalshi]),verification:classifyVerification(s),timing:{...timing,totalMs:Math.round(clock()-started),fresh}};
   const final=['espn','fox','kalshi'].every(p=>s[p]?.state==='FINAL'&&!s[p].issue)&&!Object.keys(errors).length&&!Object.values(row.comparison).includes('MISMATCH');
   // A slow preview must never overwrite a newer manual snapshot.
   const old=scoresCache.get(key);
   if(!old||old.started<=started){scoresCache.set(key,{row,time:now(),started,final});trim(scoresCache,500);}
   return row;
  })().finally(()=>{if(inflight.get(flightKey)===request)inflight.delete(flightKey);});
  inflight.set(flightKey,request);return request;
 }
 function settlement(event,{fresh=false}={}){
  return readMarketSettlement(event?.status==='MATCHED'?event.kalshi?.ticker:null,url=>readProvider(url,fresh),{eventTickers:event?.kalshi?.eventTickers});
 }
 return {daily,peekDay,candidates,peekScore,scores,settlement};
}
