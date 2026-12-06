import {readFileSync} from 'node:fs';
import {compactCrosswalk} from './compact-map.mjs';
import {createTeamResolver} from '../src/team-resolver.js';
import {loadDailyEvents} from '../src/daily-events.js';
import {normalizeKalshi} from '../src/score-normalizer.mjs';
const day=process.argv[2];
const master=JSON.parse(readFileSync(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'));
const resolver=createTeamResolver(compactCrosswalk(master));
const report=JSON.parse(readFileSync(process.argv[3],'utf8'));
const base='https://api.elections.kalshi.com/trade-api/v2';
const json=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};
const names=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const unknown=new Set();
for(const row of report.events){
 const e=row.event;
 if(e.status==='UNKNOWN_TEAM'){
   const ids=[e.kalshi.away,e.kalshi.home].filter(id=>!resolver.find('kalshi',id));
   ids.forEach(id=>unknown.add(id));
   console.log('BLOCKED '+JSON.stringify({ticker:e.kalshi.ticker,status:e.status,ids}));
 }else if(e.status!=='MATCHED')console.log('BLOCKED '+JSON.stringify({ticker:e.kalshi.ticker,status:e.status,delta:e.deltaMinutes,espn:e.espn?.time,fox:e.fox?.time,kalshi:e.kalshi?.time,missing:e.missing}));
}
for(const id of unknown){
 try{
   const response=await json(base+'/structured_targets/'+id);
   const t=response.structured_target;
   const candidates=Object.values(master.teams).filter(x=>names(x.kalshi_name)===names(t.name)||names(x.kalshi_abbreviation)===names(t.details?.abbreviation)||Object.values(x.kalshi_source_ids??{}).some(v=>Object.values(t.source_ids??{}).includes(v)));
   console.log('UNKNOWN_TARGET '+JSON.stringify({id,name:t.name,league:t.details?.league,abbr:t.details?.abbreviation,mascot:t.details?.team_name,sourceIds:t.source_ids,candidates:candidates.map(x=>({rover:x.rover_code,name:x.rover_name,uuid:x.kalshi_id,abbr:x.kalshi_abbreviation,sourceIds:x.kalshi_source_ids}))}));
 }catch(e){console.log('DIAG_ERROR '+JSON.stringify({id,error:e.message}));}
}
const missing=report.events.filter(r=>r.event.status==='MATCHED'&&r.scores.kalshi?.state==='FINAL'&&(!r.scores.kalshi.h1||!r.scores.kalshi.h2));
const counts={empty:0,nonempty:0,h1Boundary:0,h2RecoverableFromFt:0,invalid:0,error:0,marketExample:0};
let cursor=0;const details=[];
async function worker(){for(;;){
 const row=missing[cursor++];if(!row)return;
 const e=row.event,k=row.scores.kalshi;
 try{
  const stats=await json(base+'/live_data/milestone/'+e.kalshi.id+'/game_stats');
  const periods=stats.pbp?.periods??[];
  if(!periods.length)counts.empty++;else counts.nonempty++;
  if(k.h1&&!k.h2&&k.ft&&Array.isArray(k.ot)&&k.ot.every(v=>v===0))counts.h2RecoverableFromFt++;
  const summaries=periods.map(p=>{
   const events=(p.events??[]).filter(x=>Number.isFinite(x.sequence)&&Number.isFinite(x.away_points)&&Number.isFinite(x.home_points)).sort((a,b)=>a.sequence-b.sequence);
   const trim=x=>x&&({seq:x.sequence,clock:x.clock,a:x.away_points,h:x.home_points,event:x.event_type,description:x.description});
   return {n:p.period_number,type:p.period_type,count:p.events?.length,first:trim(events[0]),last:trim(events.at(-1))};
  });
  details.push({ticker:e.kalshi.ticker,hasH1:!!k.h1,hasH2:!!k.h2,periods:summaries,issue:k.issue});
 }catch(err){counts.error++;}
}}
await Promise.all(Array.from({length:4},worker));
console.log('PBP_DIAG '+JSON.stringify({missing:missing.length,...counts}));
for(const row of details.filter(x=>x.periods.length).slice(0,15))console.log('PBP_SAMPLE '+JSON.stringify(row));
for(const row of missing.slice(0,3)){
 const suffix=row.event.kalshi.ticker.replace('KXNCAAMBGAME-','');
 for(const series of ['KXNCAAMB1HTOTAL','KXNCAAMB1HSPREAD']){
  const ticker=series+'-'+suffix;
  try{const data=await json(base+'/events/'+ticker+'?with_nested_markets=true');
   console.log('MARKET_SAMPLE '+JSON.stringify({ticker,markets:(data.markets??data.event?.markets??[]).map(m=>({ticker:m.ticker,result:m.result,status:m.status,floor:m.floor_strike,cap:m.cap_strike,expiration:m.expiration_value,subtitle:m.subtitle,title:m.title,yes:m.yes_sub_title,rule:m.rules_primary})).slice(0,25)}));
  }catch(err){console.log('MARKET_SAMPLE '+JSON.stringify({ticker,error:err.message}));}
 }
}
