import { setTimeout as wait } from 'node:timers/promises';
import { normalizeKalshi } from '../src/score-normalizer.mjs';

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
   catalog.set(m.id,{id:m.id,title:m.title,ticker,start:m.start_date,away:m.details?.away_team_id,home:m.details?.home_team_id,related:m.related_event_tickers??[]});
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
const series=[
 'GAME','SPREAD','TOTAL','1H','1HWINNER','1HSPREAD','1HTOTAL','1HTEAMTOTAL','HTEAMTOTAL',
 '2H','2HSPREAD','2HTOTAL','2HTEAMTOTAL'
];
const marketStatus=new Set();
const marketChecks=series.flatMap(product=>chunks(fixtures,35).map(games=>[product,games]));
const marketBatches=[];
for(const block of chunks(marketChecks,3)){
 marketBatches.push(...await Promise.all(block.map(async ([product,games])=>{
 const seriesTicker='KXNCAAMB'+product;
 const expected=games.map(m=>m.ticker.replace('KXNCAAMBGAME',seriesTicker));
 const r=await get(query('/events',{limit:'200',series_ticker:seriesTicker,tickers:expected.join(',')}));
 if(r.data.cursor)throw Error('Unexpected pagination for '+seriesTicker);
 const requested=new Set(expected);
 const returned=(r.data.events??[]).map(e=>e.event_ticker);
 const hits=returned.filter(t=>requested.has(t));
 for(const t of hits)marketStatus.add(t);
 return {product,checked:games.length,hits:hits.length,unrequested:returned.length-hits.length};
 })));
 await wait(400);
}
const allSuffix=fixtures.map(m=>m.ticker);
const spot=await Promise.all([
 ['GAME','KXNCAAMBGAME-26DEC06WAKEMASS'],['1H','KXNCAAMB1H-26DEC06WAKEMASS'],['2HTOTAL','KXNCAAMB2HTOTAL-26DEC06WAKEMASS'],
 ['GAME','KXNCAAMBGAME-26DEC06FAIRMRMK'],['1H','KXNCAAMB1H-26DEC06FAIRMRMK']
].map(async ([product,ticker])=>{
 const r=await get('/events/'+ticker,true);
 return {product,ticker,direct:r.status,queryHit:marketStatus.has(ticker),inCohort:allSuffix.includes(ticker.replace('KXNCAAMB'+product+'-','KXNCAAMBGAME-'))};
}));
if(spot.some(x=>x.inCohort&&((x.direct===200)!==x.queryHit)))throw Error('Bulk lookup disagrees with direct lookup '+JSON.stringify(spot));
if(fixtures.filter(f=>marketStatus.has(f.ticker)).length!==fixtures.length)throw Error('Some fixture markets did not match bulk lookup');
out('AUDIT_MARKETS',{batches:marketBatches,spot});
const halves={
 h1:['1H','1HWINNER','1HSPREAD','1HTOTAL','1HTEAMTOTAL','HTEAMTOTAL'],
 h2:['2H','2HSPREAD','2HTOTAL','2HTEAMTOTAL']
};
const checked=[];
for(const batch of chunks(fixtures,5)){
 const rows=await Promise.all(batch.map(async m=>{
  const live=boards.get(m.id);
  const stats=await get('/live_data/milestone/'+m.id+'/game_stats',true);
  const s=live.details;
  const periods=(stats.data.pbp?.periods??[]).filter(p=>p.events?.length).map(p=>p.period_number).sort((a,b)=>a-b);
  const found=product=>marketStatus.has(m.ticker.replace('KXNCAAMBGAME','KXNCAAMB'+product));
  const h1Markets=halves.h1.filter(found),h2Markets=halves.h2.filter(found);
  if(!m.away||!m.home)throw Error('Missing Kalshi team IDs for '+m.ticker);
  const normalized=normalizeKalshi(live,stats.data,{status:'MATCHED',kalshi:{id:m.id,away:m.away,home:m.home},kalshiOrder:{awayIndex:0,homeIndex:1}});
  if(periods.includes(1)&&periods.includes(2)&&!normalized.h2){
   const edge=(play)=>play&&[play.clock,play.away_points,play.home_points,play.event_type,play.attribution===m.away?'away':play.attribution===m.home?'home':null];
   const framing=(stats.data.pbp?.periods??[]).slice().sort((a,b)=>a.period_number-b.period_number).map(p=>{
    const ps=(p.events??[]).filter(x=>Number.isSafeInteger(x.sequence)&&Number.isInteger(x.away_points)&&Number.isInteger(x.home_points)).sort((a,b)=>a.sequence-b.sequence);
    return [p.period_number,edge(ps[0]),edge(ps.at(-1))];
   });
   out('AUDIT_BOUNDARIES',{title:m.title,ticker:m.ticker,framing,ft:normalized.ft,h1:normalized.h1,h1Markets});
  }
  return {title:m.title,ticker:m.ticker,provider:s.provider??'unknown',h1Markets,h2Markets,periods,status:normalized.state,
   fullMarkets:['GAME','SPREAD','TOTAL'].filter(found),statusHttp:stats.status,pending:s.result_pending===true,
   ft:normalized.ft,h1:normalized.h1,h2:normalized.h2,issue:normalized.issue,evidence:normalized.evidence};
 }));
 for(const row of rows){out('AUDIT_GAME',row);checked.push(row);}
 if(checked.length<fixtures.length)await wait(300);
}
const stats=xs=>({n:xs.length,h1Market:xs.filter(r=>r.h1Markets.length).length,h2Market:xs.filter(r=>r.h2Markets.length).length,
 noPeriods:xs.filter(r=>!r.periods.length).length,rawBoth:xs.filter(r=>r.periods.includes(1)&&r.periods.includes(2)).length,
 usableH1:xs.filter(r=>r.h1).length,usableH2:xs.filter(r=>r.h2).length,usableFT:xs.filter(r=>r.ft).length,pending:xs.filter(r=>r.pending).length});
out('AUDIT_SUMMARY',{all:stats(checked),providers:Object.fromEntries(Object.entries(groups(checked,r=>r.provider)).map(([k,v])=>[k,stats(v)])),
 cohorts:Object.fromEntries(Object.entries(groups(checked,r=>[r.provider,r.h1Markets.length?'H1-market':'no-H1-market',r.h2Markets.length?'H2-market':'no-H2-market'].join('/'))).map(([k,v])=>[k,stats(v)]))});
