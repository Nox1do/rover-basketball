import {readFileSync} from 'node:fs';
import {compactCrosswalk} from '../scripts/compact-map.mjs';
import {createTeamResolver} from '../src/team-resolver.js';
import {createBrowserService} from '../src/browser-service.js';
const master=JSON.parse(readFileSync(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'));
const write=(subject,data)=>console.log(subject,JSON.stringify(data));
async function get(url){
 const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('HTTP '+response.status);
 const data=await response.json();
 const path=new URL(url).pathname;
 const date=response.headers.get('date');
 if(path.endsWith('/data')&&data.header){
  const h=data.header;
  write('WEBER_FOX',{date,id:h.id,eventStatus:h.eventStatus,statusLine:h.statusLine,teams:[h.leftTeam,h.rightTeam].map(t=>[t?.name,t?.score]),lines:data.linescore?.rows?.map(row=>row.columns?.map(c=>[c.index,c.text]))});
 }
 if(path.endsWith('/batch')){
  const x=data.live_datas?.[0];
  const d=x?.details;
  write('WEBER_WIDGET',{date,id:x?.milestone_id,state:d?.status,period:d?.period,clock:d?.period_remaining_time,pending:d?.result_pending,provider:d?.provider,score:[d?.away_points,d?.home_points]});
 }
 return data;
}
const service=createBrowserService(createTeamResolver(compactCrosswalk(master)),get);
const day=await service.daily('2026-12-09',{fresh:true});
const e=day.result.events.find(row=>row.espn?.id==='401925951');
write('WEBER_EVENT',e??null);
if(e?.status==='MATCHED'){
 const r=await service.scores(e,{fresh:true});
 write('WEBER_SCORES',{scores:r.scores,raw:r.sourceStatus,errors:r.errors,verification:r.verification});
}
const data=await get('https://api.elections.kalshi.com/trade-api/v2/markets?event_ticker=KXNCAAMBGAME-26DEC09WSUWEB');
write('WEBER_MARKETS',data.markets?.map(m=>({ticker:m.ticker,status:m.status,result:m.result}))??[]);
