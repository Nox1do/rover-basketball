import {setTimeout as wait} from 'node:timers/promises';

const base='https://api.elections.kalshi.com/trade-api/v2';
const fairId='bd994f55-2bea-594d-83ef-4f6ab1a92e09';
const fairEvent='KXNCAAMBGAME-26DEC06FAIRMRMK';
const log=(tag,data)=>console.log(tag,JSON.stringify(data));
async function get(path){
 try{
  const res=await fetch(base+path,{signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
  return {status:res.status,date:res.headers.get('date'),data:await res.json()};
 }catch(e){return {error:String(e)};}
}
function board(item){
 const d=item?.details;
 return d&&{id:item.milestone_id,status:d.status,period:d.period,clock:d.period_remaining_time,away:d.away_points,home:d.home_points,provider:d.provider,delayed:d.live_data_delayed,pending:d.result_pending,updated:d.last_updated_ts};
}
async function snapshot(ids){
 const params=new URLSearchParams(ids.map(id=>['milestone_ids',id]));
 return get('/live_data/batch?'+params);
}
function validatedHalftime(row){
 return row.status==='halftime'&&Number(row.period)===1&&row.delayed!==true&&row.pending!==true&&Number.isSafeInteger(row.away)&&row.away>=0&&Number.isSafeInteger(row.home)&&row.home>=0;
}
const recovery=[
 ['typed-stats','/live_data/basketball_game/milestone/'+fairId+'/game_stats'],
 ['typed-score','/live_data/basketball_game/milestone/'+fairId],
 ['winner-series','/series/KXNCAAMBGAME'],
 ['event-range','/live_data/events/'+fairEvent+'?range=1h'],
 ['event-long-range','/live_data/events/'+fairEvent+'?range=1d'],
 ['stats','/live_data/milestone/'+fairId+'/game_stats'],
 ['players','/live_data/batch?milestone_ids='+fairId+'&include_player_stats=true'],
 ['linked-milestones','/milestones?limit=100&related_event_ticker='+fairEvent],
 ['half-market','/events/KXNCAAMB1H-26DEC06FAIRMRMK'],
 ['winner-market','/markets/'+fairEvent+'-MRMK']
];
const historical=Promise.all(recovery.map(async ([name,path])=>{
 const result=await get(path);
 const data=result.data;
 if(name==='linked-milestones'){
  log('RECOVERY',{name,status:result.status,candidates:data?.milestones?.map(x=>({id:x.id,related:x.related_event_tickers,players:Object.keys(x.details?.player_id_mapping??{}).length}))});
 }else if(name==='winner-market'){
  log('RECOVERY',{name,status:result.status,marketStatus:data?.market?.status,result:data?.market?.result});
 }else{
  log('RECOVERY',{name,status:result.status,payload:JSON.stringify(data)?.slice(0,4000),error:result.error});
 }
}));
const params=new URLSearchParams({category:'Sports',competition:'NCAAMB',type:'basketball_game',minimum_start_date:'2026-12-06T17:00:00Z',limit:'200'});
const catalog=await get('/milestones?'+params);
const games=(catalog.data?.milestones??[]).filter(m=>m.details?.league==='NCAAMB'&&m.start_date?.startsWith('2026-12-06')&&Date.parse(m.start_date)<=Date.now()+120000);
const names=new Map(games.map(m=>[m.id,m.title]));
const ids=[...new Set([fairId,...names.keys()])].slice(0,100);
log('CATALOG',{status:catalog.status,games:games.length,ids:ids.length,dates:[games[0]?.start_date,games.at(-1)?.start_date]});
const saved=new Map();
for(let i=0;i<9;i++){
 const batch=await snapshot(ids);
 const rows=(batch.data?.live_datas??[]).map(board).filter(Boolean);
 const valid=rows.filter(validatedHalftime);
 const advanced=rows.filter(x=>saved.has(x.id)&&Number(x.period)>=2);
 if(i===0||i===8){
   log('BOARDS',rows.map(({id,status,period,clock,away,home,provider})=>[names.get(id),status,period,clock,away,home,provider,id]));
   if(i===0){
    const checks=rows.filter(x=>/optic/i.test(x.provider??'')).filter(x=>x.status!=='scheduled');
    await Promise.all(checks.map(async row=>{
      const stats=await get('/live_data/milestone/'+row.id+'/game_stats');
      log('OPTIC_STATS',{name:names.get(row.id),id:row.id,period:row.period,apiStatus:stats.status,fields:Object.keys(stats.data??{}),periods:stats.data?.pbp?.periods?.length??0});
    }));
   }
 }
 log('SAMPLE',{i,date:batch.date,status:batch.status,boards:rows.length,firstHalf:rows.filter(x=>x.period===1&&x.status==='inprogress').map(x=>({name:names.get(x.id),provider:x.provider,clock:x.clock})),nearStart:rows.filter(x=>x.period===2&&/^20:00$/.test(x.clock??'')).map(x=>({name:names.get(x.id),...x})),halftime:valid.map(x=>({name:names.get(x.id),...x})),fairfield:rows.find(x=>x.id===fairId)});
 for(const row of valid){
  const prior=saved.get(row.id);
  if(prior?.away!==row.away||prior?.home!==row.home){
   saved.set(row.id,{...row,name:names.get(row.id),capturedAt:batch.date});
   const evidence=await get('/live_data/milestone/'+row.id+'/game_stats');
   log('HALFTIME_CAPTURE',{...saved.get(row.id),pbpPeriods:evidence.data?.pbp?.periods?.length??0});
  }
 }
 if(advanced.length){log('RETAINED_IN_H2',advanced.map(x=>({captured:saved.get(x.id),later:x})));break;}
 if(i===8||!rows.some(x=>x.period===1&&(x.status==='inprogress'||x.status==='halftime')))break;
 await wait(7000);
}
await historical;
