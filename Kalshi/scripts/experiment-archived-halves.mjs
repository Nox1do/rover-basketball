import {readFileSync} from 'node:fs';
const report=JSON.parse(readFileSync(process.argv[2],'utf8'));
const root='https://api.elections.kalshi.com/trade-api/v2';
async function json(path){const r=await fetch(root+path,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
async function list(path,ticker){const markets=[],seen=new Set();let cursor='';for(let i=0;i<10;i++){const data=await json(path+'?event_ticker='+encodeURIComponent(ticker)+(cursor?'&cursor='+encodeURIComponent(cursor):''));if(!Array.isArray(data.markets))throw Error('Missing markets array');for(const m of data.markets)if(m.event_ticker===ticker)markets.push(m);if(!data.cursor)return markets;if(seen.has(data.cursor))throw Error('Repeated cursor');seen.add(data.cursor);cursor=data.cursor;}throw Error('Incomplete pagination');}
try{console.log('ARCHIVE_CUTOFF '+JSON.stringify(await json('/historical/cutoff')));}catch(e){console.log('ARCHIVE_CUTOFF_ERROR '+e.message);}
const rows=report.events.filter(r=>r.event.status==='MATCHED'&&r.scores.kalshi?.state==='FINAL'&&(!r.scores.kalshi.h1||!r.scores.kalshi.h2));
const counts={candidates:rows.length,emptyPbp:0,withPbp:0,errors:0,liveMarketsGames:0,archivedMarketsGames:0,anyHalfMarketsGames:0,nonemptyExpirationGames:0,examples:0};
let cursor=0;
async function worker(){for(;;){
 const row=rows[cursor++];if(!row)return;const e=row.event.kalshi;
 try{
  const stats=await json('/live_data/milestone/'+e.id+'/game_stats');
  if(stats.pbp?.periods?.length){counts.withPbp++;continue;}
  counts.emptyPbp++;
  const suffix=e.ticker.replace(/^KXNCAAMBGAME-/,'');
  const found=[];
  for(const series of ['KXNCAAMB1HTOTAL','KXNCAAMB1HSPREAD']){
   const ticker=series+'-'+suffix;
   for(const path of ['/markets','/historical/markets']){
    try{const markets=await list(path,ticker);found.push({path,ticker,markets:markets.map(m=>({ticker:m.ticker,title:m.title,yes:m.yes_sub_title,result:m.result,status:m.status,expiration:m.expiration_value,settlement:m.settlement_value_dollars,floor:m.floor_strike,cap:m.cap_strike,strikeType:m.strike_type}))});}
    catch(err){counts.errors++;found.push({path,ticker,error:err.message,markets:[]});}
   }
  }
  if(found.some(x=>x.path==='/markets'&&x.markets.length))counts.liveMarketsGames++;
  if(found.some(x=>x.path==='/historical/markets'&&x.markets.length))counts.archivedMarketsGames++;
  if(found.some(x=>x.markets.length))counts.anyHalfMarketsGames++;
  if(found.some(x=>x.markets.some(m=>String(m.expiration??'').trim())))counts.nonemptyExpirationGames++;
  console.log('ARCHIVE_GAME '+JSON.stringify({ticker:e.ticker,queries:found.map(x=>({...x,count:x.markets.length,markets:x.markets.slice(0,3)}))}));
 }catch(err){counts.errors++;console.log('ARCHIVE_ERROR '+JSON.stringify({ticker:e.ticker,error:err.message}));}
}}
await Promise.all(Array.from({length:3},worker));
console.log('ARCHIVE_COUNTS '+JSON.stringify({day:report.day,...counts}));
