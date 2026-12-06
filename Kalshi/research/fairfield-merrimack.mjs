import { readFileSync } from 'node:fs';
import { compactCrosswalk } from '../scripts/compact-map.mjs';
import { createTeamResolver } from '../src/team-resolver.js';
import { createBrowserService } from '../src/browser-service.js';
import { buildResultPlan } from '../src/result-writer.js';

const matrix = JSON.parse(readFileSync(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'));
const resolver = createTeamResolver(compactCrosswalk(matrix));
const log = (tag, data) => console.log(tag, JSON.stringify(data));
async function request(url) {
 const u = new URL(url);
 const response = await fetch(url,{signal:AbortSignal.timeout(15_000),headers:{Accept:'application/json'}});
 log('GET',{path:u.pathname,status:response.status,date:response.headers.get('date'),age:response.headers.get('age')});
 if(!response.ok)throw Error('HTTP '+response.status);
 const data=await response.json();
 if(u.pathname.endsWith('/summary')){
  const comp=data.header?.competitions?.[0];
  const lastPlay=(data.plays??[]).at(-1);
  log('ESPN',{status:comp?.status,teams:comp?.competitors?.map(t=>({id:t.team?.id,score:t.score,linescores:t.linescores})),lastPlay:lastPlay&&{wallclock:lastPlay.wallclock,clock:lastPlay.clock,awayScore:lastPlay.awayScore,homeScore:lastPlay.homeScore}});
 }
 if(u.hostname==='api.foxsports.com'&&u.pathname.endsWith('/data')){
  const h=data.header;
  log('FOX',{header:h&&{id:h.id,eventStatus:h.eventStatus,statusLine:h.statusLine,leftTeam:h.leftTeam?.score,rightTeam:h.rightTeam?.score},linescore:data.linescore,root:Object.keys(data)});
 }
 if(u.pathname.endsWith('/batch'))log('KALSHI',data);
 if(u.pathname.endsWith('/game_stats')){
  const periods=(data.pbp?.periods??[]).map(({events,...p})=>{
   const plays=[...(events??[])].sort((a,b)=>a.sequence-b.sequence);
   const select=({event_type,clock,sequence,away_points,home_points,attribution,wall_clock})=>({event_type,clock,sequence,away_points,home_points,attribution,wall_clock});
   return {...p,count:plays.length,first:plays.slice(0,4).map(select),last:plays.slice(-5).map(select)};
  });
  log('KALSHI_PLAYS',{fields:Object.keys(data),periods});
 }
 return data;
}
const marketBase='https://api.elections.kalshi.com/trade-api/v2/markets/';
const marketChecks=Promise.allSettled(['KXNCAAMBGAME','KXNCAAMB1H'].map(async series=>{
 const {market}=await request(marketBase+series+'-26DEC06FAIRMRMK-MRMK');
 log('MARKET',{ticker:market?.ticker,status:market?.status,result:market?.result,settlement:market?.settlement_ts});
}));
const service=createBrowserService(resolver,request);
const snapshot=await service.daily('2026-12-06',{fresh:true});
const event=snapshot.result.events.find(item=>item.espn?.id==='401924766');
log('MATCH',event);
if(event?.status==='MATCHED'){
 const row=await service.scores(event,{fresh:true});
 log('SCORES',{scores:row.scores,errors:row.errors,verification:row.verification});
 const plan=buildResultPlan({valid:true,roverEventId:'1245676',away:{roverCode:'802'},home:{roverCode:'999'}},row);
 log('PLAN',{ok:plan.ok,reason:plan.reason,phase:plan.phase});
}
await marketChecks;

const kalshiBase='https://api.elections.kalshi.com/trade-api/v2';
await Promise.allSettled([
 ['Fairfield–Merrimack','bd994f55-2bea-594d-83ef-4f6ab1a92e09'],
 ['Wake Forest–UMass','ce9a9c47-224a-5105-8657-38178c00b41e'],
 ['Marist–Iona','611bfba3-4a1f-5406-ad7e-0215c2718b3d']
].map(async ([game,id])=>{
 const [raw,live]=await Promise.all([request(kalshiBase+'/milestones/'+id),request(kalshiBase+'/live_data/milestone/'+id)]);
 const m=raw.milestone;
 log('MILESTONE_METADATA',{game,sourceId:m.source_id,sourceIds:m.source_ids,details:m.details,related:m.related_event_tickers});
 log('SINGLE_LIVE',{game,data:live});
}));
