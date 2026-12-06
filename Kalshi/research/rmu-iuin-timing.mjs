const base='https://api.elections.kalshi.com/trade-api/v2',ticker='KXNCAAMBGAME-26DEC02RMUIUIN';
async function get(path){const r=await fetch(base+path,{signal:AbortSignal.timeout(20000)});if(!r.ok){console.log('HTTP',r.status,path);return null;}return r.json();}
const log=(tag,o)=>console.log(tag,JSON.stringify(o));
const event=await get('/events/'+ticker+'?with_nested_markets=true');log('EVENT',event?.event);
const ms=await get('/milestones?category=Sports&type=basketball_game&competition=NCAAMB&minimum_start_date=2026-12-02T00%3A00%3A00Z&limit=200');
let milestone=ms?.milestones?.find(m=>m.details?.main_game_event_ticker===ticker);
if(!milestone&&ms?.cursor){const n=await get('/milestones?category=Sports&type=basketball_game&competition=NCAAMB&minimum_start_date=2026-12-02T00%3A00%3A00Z&limit=200&cursor='+encodeURIComponent(ms.cursor));milestone=n?.milestones?.find(m=>m.details?.main_game_event_ticker===ticker);}
log('MILESTONE',milestone);
const ids=new Set([ticker,...['KXNCAAMB1HTOTAL','KXNCAAMB1HSPREAD','KXNCAAMB1H','KXNCAAMB1HGAME'].map(x=>x+'-26DEC02RMUIUIN'),...(milestone?.related_event_tickers??[]),...(milestone?.primary_event_tickers??[])]);
const keys=['ticker','event_ticker','title','status','result','expiration_value','open_time','close_time','expected_expiration_time','latest_expiration_time','expiration_time','settlement_ts','settlement_timer_seconds','occurrence_datetime','updated_time'];
const tasks=[...ids].map(async id=>{const d=await get('/markets?event_ticker='+encodeURIComponent(id)+'&limit=200');const rows=d?.markets??[];log('MARKET_GROUP',{id,count:rows.length,cursor:d?.cursor,rows:rows.slice(0,3).map(m=>Object.fromEntries(keys.map(k=>[k,m[k]]))),times:[...new Set(rows.map(m=>JSON.stringify([m.close_time,m.expiration_time,m.settlement_ts,m.updated_time])))].map(JSON.parse)});});
if(milestone)tasks.push((async()=>{const [live,stats]=await Promise.all([get('/live_data/batch?milestone_ids='+milestone.id),get('/live_data/milestone/'+milestone.id+'/game_stats')]);log('LIVE',live);log('STATS_KEYS',Object.keys(stats??{}));log('PBP_KEYS',Object.keys(stats?.pbp??{}));for(const p of stats?.pbp?.periods??[]){const {events,...rest}=p;log('PERIOD',{...rest,count:events?.length,first:events?.slice(0,3),last:events?.slice(-5)});}})());
await Promise.all(tasks);
