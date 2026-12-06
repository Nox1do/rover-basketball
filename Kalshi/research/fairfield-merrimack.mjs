const base='https://api.elections.kalshi.com/trade-api/v2';
const log=(k,d)=>console.log(k,JSON.stringify(d));
async function get(path){
 const r=await fetch(base+path,{signal:AbortSignal.timeout(12000)});
 return {http:r.status,date:r.headers.get('date'),data:await r.json()};
}
const batch=['1H','1HWINNER','1HSPREAD','1HTOTAL','1HTEAMTOTAL','HTEAMTOTAL','GAME'];
async function inspect(suffix,products){
 const ticker='KXNCAAMBGAME-'+suffix;
 const catalog=await get('/milestones?'+new URLSearchParams({related_event_ticker:ticker,limit:50}));
 const items=(catalog.data.milestones??[]).filter(m=>m.type==='basketball_game');
 log('H1_FIXTURE',{suffix,catalogStatus:catalog.http,items:items.map(m=>[m.id,m.title,m.related_event_tickers])});
 await Promise.all(items.map(async m=>{
  const [live,pbp]=await Promise.all([get('/live_data/milestone/'+m.id),get('/live_data/milestone/'+m.id+'/game_stats')]);
  const d=live.data.live_data?.details;
  const h1=pbp.data.pbp?.periods?.find(p=>p.period_number===1);
  const end=h1?.events?.slice()?.sort((a,b)=>a.sequence-b.sequence)?.at(-1);
  log('H1_BOARD',{suffix,date:live.date,phase:d?.status,period:d?.period,clock:d?.period_remaining_time,score:[d?.away_points,d?.home_points],provider:d?.provider,pbpH1:end&&[end.clock,end.away_points,end.home_points]});
 }));
 for(const code of products){
  const eventTicker='KXNCAAMB'+code+'-'+suffix;
  const [e,m]=await Promise.all([get('/events/'+eventTicker+'?with_nested_markets=true'),get('/markets?'+new URLSearchParams({limit:100,event_ticker:eventTicker}))]);
  const rows=[...new Map([...(m.data.markets??[]),...(e.data.markets??e.data.event?.markets??[])].map(x=>[x.ticker,x])).values()];
  log('H1_MARKETS',{suffix,eventTicker,date:e.date,eventHttp:e.http,marketsHttp:m.http,contracts:rows.map(x=>({ticker:x.ticker,status:x.status,result:x.result,settled:x.settlement_ts,subtitle:x.yes_sub_title,rules:x.rules_primary?.slice(0,180)}))});
 }
}
await inspect('26DEC06UALRARST',batch);
await inspect('26DEC06WAKEMASS',['1H']);
