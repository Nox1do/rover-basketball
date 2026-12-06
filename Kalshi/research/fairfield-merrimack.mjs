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

const id='bd994f55-2bea-594d-83ef-4f6ab1a92e09';
const ticker='KXNCAAMBGAME-26DEC06FAIRMRMK';
const official='https://external-api.kalshi.com/trade-api/v2';
const optic='https://api.opticodds.com/api/v3';
const probes={
 'live-id':kalshiBase+'/live_data/milestone/'+id,
 'live-typed':official+'/live_data/basketball_game/milestone/'+id,
 'live-ticker':official+'/live_data/events/'+ticker,
 'game-stats-official':official+'/live_data/milestone/'+id+'/game_stats',
 'event-metadata':official+'/events/'+ticker+'/metadata',
 'event-markets':official+'/events/'+ticker+'?with_nested_markets=true&with_milestones=true',
 'market-list':kalshiBase+'/markets?event_ticker='+ticker+'&limit=100',
 'related-milestones':kalshiBase+'/milestones?limit=100&related_event_ticker='+ticker,
 'half-event':kalshiBase+'/events/KXNCAAMB1H-26DEC06FAIRMRMK',
 'optic-results':optic+'/fixtures/results?fixture_id=20261206DD9EF1F3',
 'optic-live':optic+'/fixtures/live_stats?fixture_id=20261206DD9EF1F3',
 'sidearm-html':'https://merrimackathletics.com/sidearmstats/mbball/summary'
};
async function probe(name,url){
 try{
  const res=await fetch(url,{signal:AbortSignal.timeout(12_000),headers:{Accept:name==='sidearm-html'?'text/html':'application/json'}});
  const raw=await res.text();
  if(name==='sidearm-html'){
   const scripts=[...raw.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)/gi)].map(m=>m[1]).filter(s=>/live|stats|app|main/i.test(s)).slice(0,14);
   const hits=[...raw.matchAll(/.{0,35}(?:livestats|api\/|gameid|game_id|scorehub|matchid).{0,65}/gi)].map(m=>m[0]).slice(0,15);
   log('ROUTE',{name,status:res.status,bytes:raw.length,scripts,hits});return;
  }
  let data;
  try{data=JSON.parse(raw);}catch{log('ROUTE',{name,status:res.status,type:res.headers.get('content-type'),preview:raw.slice(0,350)});return;}
  if(name==='event-markets'||name==='market-list'){
   log('ROUTE',{name,status:res.status,keys:Object.keys(data),eventKeys:Object.keys(data.event??{}),markets:(data.event?.markets??data.markets??[]).map(m=>({ticker:m.ticker,status:m.status,result:m.result,settlement_value:m.settlement_value})),milestones:(data.milestones??data.event?.milestones??[]).map(m=>({id:m.id,type:m.type})),structuredTargets:data.event?.structured_targets});return;
  }
  log('ROUTE',{name,status:res.status,data:JSON.stringify(data).slice(0,4600)});
 }catch(e){log('ROUTE',{name,error:e?.cause?.message??String(e)});}
}
await Promise.all(Object.entries(probes).map(([name,url])=>probe(name,url)));

async function inspectSidearm(){
 const res=await fetch('https://stats-prod.sidearmsports.com/main-es2015.js',{signal:AbortSignal.timeout(12_000)});
 const text=await res.text();
 const urls=[...new Set([...text.matchAll(/https?:\/\/[^\s"'\\<>,)}]+/g)].map(m=>m[0]))].filter(s=>/sidearm|ncaa|statbroadcast|genius/i.test(s)).slice(0,36);
 const excerpts=[...text.matchAll(/.{0,85}(?:livestats_foldername|livestats_sport|Gamecast|contestId|\.json|\/api\/|\/livestats\/|gameFeed|\/sidearmstats\/).{0,95}/gi)].map(m=>m[0]).filter(s=>!/\.png|\.svg|\.jpg|\.gif/.test(s)).slice(0,35);
 log('SIDEARM_ASSET',{status:res.status,bytes:text.length,urls,excerpts});
}
async function inspectNcaa(){
 const base='https://ncaa-api.henrygd.me';
 const day=await request(base+'/scoreboard/basketball-men/d1/2026/12/06');
 const seen=(day.games??[]).map(x=>x.game??x);
 const games=seen.filter(g=>/fairfield/i.test(JSON.stringify(g))&&/merrimack/i.test(JSON.stringify(g)));
 log('NCAA_MATCH',{gameCount:seen.length,matches:games});
 if(games.length!==1)return;
 const gameId=games[0].gameID??games[0].id;
 if(!/^\d+$/.test(String(gameId)))return;
 const [detail,summary,raw]=await Promise.allSettled([
  request(base+'/game/'+gameId),
  request(base+'/game/'+gameId+'/scoring-summary'),
  request('https://sdataprod.ncaa.com/?'+new URLSearchParams({
   extensions:JSON.stringify({persistedQuery:{version:1,sha256Hash:'7f86673d4875cd18102b7fa598e2bc5da3f49d05a1c15b1add0e2367ee890198'}}),
   variables:JSON.stringify({contestId:String(gameId),staticTestEnv:null})
  }))
 ]);
 for(const [name,result] of [['details',detail],['summary',summary],['ncaa-origin',raw]]){
  log('NCAA_DATA',{name,id:gameId,status:result.status,data:result.status==='fulfilled'?JSON.stringify(result.value).slice(0,11500):String(result.reason)});
 }
}
for(const res of await Promise.allSettled([inspectNcaa(),inspectSidearm()])){
 if(res.status==='rejected')log('SOURCE_CHECK_ERROR',{reason:String(res.reason)});
}
