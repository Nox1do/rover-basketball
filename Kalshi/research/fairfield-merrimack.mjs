import { setTimeout as wait } from 'node:timers/promises';

const root = 'https://api.elections.kalshi.com/trade-api/v2';
const from = '2026-12-05T05:00:00Z';
const to = '2026-12-07T05:00:00Z';
const out = (tag, data) => console.log(tag, JSON.stringify(data));
const groups = (xs, func) => Object.groupBy(xs, func);
const chunks = (xs, n) => Array.from({length:Math.ceil(xs.length/n)}, (_,i)=>xs.slice(i*n,i*n+n));
async function get(path, allowMissing=false) {
 for(let attempt=0;attempt<5;attempt++) {
  const response = await fetch(root+path, {signal:AbortSignal.timeout(12000)});
  if(response.ok) return {date:response.headers.get('date'),status:response.status,data:await response.json()};
  if(allowMissing&&response.status===404)return {status:404,data:{}};
  if(response.status!==429&&response.status<500)throw Error(response.status+' '+path.split('?')[0]);
  out('AUDIT_RETRY',{http:response.status,path:path.split('?')[0],attempt});
  await wait(1300*(attempt+1));
 }
 throw Error('Retry limit '+path.split('?')[0]);
}
const query = (path,args) => path+'?'+new URLSearchParams(args);
const catalog = new Map();
let cursor = '';
for(let page=0;page<8;page++){
 const params={category:'Sports',competition:'NCAAMB',type:'basketball_game',minimum_start_date:from,limit:'200'};
 if(cursor)params.cursor=cursor;
 const r=await get(query('/milestones',params));
 const list=r.data.milestones??[];
 for(const m of list){
  const ticker=m.details?.main_game_event_ticker??m.related_event_tickers?.find(t=>t.startsWith('KXNCAAMBGAME-'));
  if(m.start_date>=from&&m.start_date<to&&ticker&&/^KXNCAAMBGAME-26DEC0[56]/.test(ticker)){
   catalog.set(m.id,{id:m.id,title:m.title,ticker,start:m.start_date,away:m.details?.away_team_id,home:m.details?.home_team_id,tier:m.details?.tier,registration:m.details?.source,sourceIds:m.source_ids??{},related:m.related_event_tickers??[]});
  }
 }
 cursor=r.data.cursor;
 if(!cursor||list.some(m=>m.start_date>=to))break;
 if(page===7)throw Error('Pagination limit');
}
const results=await Promise.all(chunks([...catalog.keys()],80).map(ids=>
 get(query('/live_data/batch',ids.map(id=>['milestone_ids',id])))
));
const boards=new Map(results.flatMap(r=>r.data.live_datas??[]).map(x=>[x.milestone_id,x]));
const fixtures=[...catalog.values()].filter(m=>{
 const s=boards.get(m.id)?.details;
 return s?.status==='closed'&&Number(s.period)>=2&&/^(?:0|00):00$/.test(s.period_remaining_time??'');
});
if(fixtures.length<20)throw Error('Expected at least 20 closed scoreboards, found '+fixtures.length);
out('AUDIT_COHORT',{from,to,missingTeamIds:fixtures.filter(m=>!m.away||!m.home).length,dates:[...new Set(results.map(x=>x.date))],catalog:catalog.size,scoreboards:boards.size,closed:fixtures.length});
const captures=[];
const examples=['26DEC06FAIRMRMK','26DEC06WAKEMASS','26DEC06MRSTIONA','26DEC06MSMCAN','26DEC05DREXLAS','26DEC05UTSAUSA','26DEC05XAVCIN'];
for(const batch of chunks(fixtures,5)){
 const next = await Promise.all(batch.map(async m=>{
  const board=boards.get(m.id)?.details??{};
  const pbp=await get('/live_data/milestone/'+m.id+'/game_stats',true);
  const periods=(pbp.data.pbp?.periods??[]).map(p=>[p.period_number,p.events?.length??0]);
  const first=pbp.data.pbp?.periods?.flatMap(p=>p.events??[]).find(e=>e&&typeof e==='object')??{};
  const row={
   name:m.title,ticker:m.ticker,id:m.id,tier:m.tier??'unknown',registration:m.registration??'unknown',
   sourceIds:m.sourceIds,sourceKeys:Object.keys(m.sourceIds).sort(),provider:board.provider??'unknown',
   h1h2:periods.some(([n,c])=>n===1&&c>0)&&periods.some(([n,c])=>n===2&&c>0),periods,
   signature:{
    lastPlay:typeof board.last_play==='string'&&board.last_play.length>0,
    txSeq:Number.isFinite(board.txodds_seq),txLastPlayId:board.txodds_last_play_id??null,
    statsPerformCursor:board.statsperform_play_cursor??null,lastEventTime:board.last_event_created_ts??null
   },pbpRootKeys:Object.keys(pbp.data),pbpFields:Object.keys(pbp.data.pbp??{}),playFields:Object.keys(first),
   score:[board.away_points,board.home_points],related:m.related
  };
  out('SOURCE_GAME',row);
  return row;
 }));
 captures.push(...next);
 if(captures.length<fixtures.length)await wait(300);
}
function summarized(xs){
 return {n:xs.length,h1h2:xs.filter(r=>r.h1h2).length,
  lastPlay:xs.filter(r=>r.signature.lastPlay).length,txSeq:xs.filter(r=>r.signature.txSeq).length,
  source6:xs.filter(r=>r.sourceKeys.includes('source_6_id')).length,tiers:[...new Set(xs.map(r=>r.tier))].sort()};
}
const summaryBy=(selector)=>Object.fromEntries(Object.entries(groups(captures,selector)).map(([k,v])=>[k,summarized(v)]));
out('SOURCE_SUMMARY',{provider:summaryBy(r=>r.provider),byIds:summaryBy(r=>r.provider+'/'+r.sourceKeys.join(',')),
byTier:summaryBy(r=>r.provider+'/'+r.tier),registration:summaryBy(r=>r.registration)});
for(const selected of captures.filter(row=>examples.some(s=>row.ticker.endsWith(s)))){
 const r=await get('/milestones/'+selected.id);
 const m=r.data.milestone;
 const aliases=await Promise.all(selected.related.map(related=>get(query('/milestones',{related_event_ticker:related,limit:100})).then(d=>[related,(d.data.milestones??[]).map(x=>[x.id,x.type])])));
 out('DIRECT_MILESTONE',{name:selected.name,checked:m?.id===selected.id,direct:m?.source_ids??{},context:{tier:m?.details?.tier,source:m?.details?.source,playerMappings:Object.keys(m?.details?.player_id_mapping??{}).length},aliases});
}
const directOptic=await Promise.all(captures.filter(x=>x.ticker.endsWith('26DEC06FAIRMRMK')||x.ticker.endsWith('26DEC06WAKEMASS')).map(async row=>{
 const r=await fetch('https://api.opticodds.com/api/v3/fixtures/results?'+new URLSearchParams({fixture_id:row.sourceIds.source_2_id??''}),{signal:AbortSignal.timeout(10000)});
 return {name:row.name,fixtureId:row.sourceIds.source_2_id,status:r.status};
}));
out('DIRECT_OPTIC',directOptic);
