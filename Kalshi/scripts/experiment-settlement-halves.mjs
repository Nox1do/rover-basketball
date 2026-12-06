import {readFileSync} from 'node:fs';
const report=JSON.parse(readFileSync(process.argv[2],'utf8'));
const master=JSON.parse(readFileSync(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'));
const teamById=new Map(Object.values(master.teams).map(t=>[t.kalshi_id,t]));
const root='https://api.elections.kalshi.com/trade-api/v2';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function json(path){
 for(let i=0;i<5;i++){
  await sleep(120);
  const r=await fetch(root+path,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});
  if(r.ok)return r.json();
  if(r.status===429&&i<4){const wait=Number(r.headers.get('retry-after'));await sleep(Math.max(1000*(2**i),Number.isFinite(wait)?wait*1000:0));continue;}
  throw Error('HTTP '+r.status);
 }
}
async function list(path,ticker){
 const markets=[],seen=new Set();let cursor='';
 for(let i=0;i<10;i++){
  const data=await json(path+'?event_ticker='+encodeURIComponent(ticker)+(cursor?'&cursor='+encodeURIComponent(cursor):''));
  if(!Array.isArray(data.markets))throw Error('Missing markets array');
  for(const m of data.markets){if(m.event_ticker!==ticker)throw Error('Wrong event');markets.push(m);}
  if(!data.cursor)return markets;
  if(seen.has(data.cursor))throw Error('Repeated cursor');seen.add(data.cursor);cursor=data.cursor;
 }throw Error('Incomplete pagination');
}
const integer=x=>typeof x==='string'&&/^-?\d+$/.test(x)&&Number.isSafeInteger(Number(x))?Number(x):null;
function confirmed(m){
 const v=integer(m.expiration_value);
 const strike=m.floor_strike;
 if(v===null||!['finalized','settled'].includes(m.status)||!['yes','no'].includes(m.result)||m.strike_type!=='greater'||typeof strike!=='number'||!Number.isFinite(strike))return null;
 if((v>strike)!==(m.result==='yes'))return null;
 return v;
}
const equal=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===2&&b.length===2&&a.every((x,i)=>x===b[i]);
const counts={candidate:0,emptyPbp:0,withPbp:0,errors:0,withTotal:0,withSpread:0,reconstructed:0,matchH1:0,mismatchH1:0,unverifiedH1:0,matchH2:0,mismatchH2:0,unverifiedH2:0};
const rows=report.events.filter(r=>r.event.status==='MATCHED'&&r.scores.kalshi?.state==='FINAL'&&(!r.scores.kalshi.h1||!r.scores.kalshi.h2));
counts.candidate=rows.length;
let cutoff=null;try{cutoff=(await json('/historical/cutoff')).market_settled_ts;}catch(e){console.log('SETTLEMENT_CUTOFF_ERROR '+e.message);}
console.log('SETTLEMENT_CUTOFF '+JSON.stringify(cutoff));
for(const row of rows){
 const e=row.event.kalshi,k=row.scores.kalshi;
 try{
  const stats=await json('/live_data/milestone/'+e.id+'/game_stats');
  if(stats.pbp?.periods?.length){counts.withPbp++;continue;}
  counts.emptyPbp++;
  const suffix=e.ticker.replace(/^KXNCAAMBGAME-/,'');
  const a=teamById.get(e.away),h=teamById.get(e.home);
  if(!a||!h)throw Error('Unknown team');
  const results={};
  for(const series of ['KXNCAAMB1HTOTAL','KXNCAAMB1HSPREAD']){
   const ticker=series+'-'+suffix;
   const path=cutoff&&Date.parse(e.time)<Date.parse(cutoff)?'/historical/markets':'/markets';
   results[series]=await list(path,ticker);
  }
  const totals=new Set(),margins=new Set();let badTotal=false,badSpread=false;
  for(const m of results.KXNCAAMB1HTOTAL){
   const v=confirmed(m);
   if(v===null||v<0||!/^1st Half: Over /i.test(m.title??'')){badTotal=true;continue;}totals.add(v);
  }
  // Some contracts repeat the absolute margin regardless of team.
  // Enumerate both signed candidates; eliminate candidates that contradict any settled contract.
  const spreadRows=[];
  for(const m of results.KXNCAAMB1HSPREAD){
   const v=integer(m.expiration_value),prefix=m.event_ticker+'-',tail=m.ticker.startsWith(prefix)?m.ticker.slice(prefix.length):'';
   const matches=[a,h].filter(t=>tail.startsWith(t.kalshi_abbreviation)&&/^\d+$/.test(tail.slice(t.kalshi_abbreviation.length)));
   const side=matches.length===1?(matches[0].kalshi_id===e.away?1:-1):0;
   if(v===null||!side||!/wins the 1st half by over /i.test(m.title??'')||!['finalized','settled'].includes(m.status)||!['yes','no'].includes(m.result)||m.strike_type!=='greater'||!Number.isFinite(m.floor_strike)||m.floor_strike<0){badSpread=true;continue;}
   spreadRows.push({v,side,strike:m.floor_strike,yes:m.result==='yes'});
  }
  const absValues=new Set(spreadRows.map(m=>Math.abs(m.v)));
  if(absValues.size===1&&!badSpread){
   const [d]=absValues;
   for(const candidate of new Set([d,-d])){
    if(spreadRows.every(m=>(candidate*m.side>m.strike)===m.yes))margins.add(candidate);
   }
  }
  if(totals.size===1&&!badTotal)counts.withTotal++;
  if(margins.size===1&&!badSpread)counts.withSpread++;
  const info={ticker:e.ticker,totalMarkets:results.KXNCAAMB1HTOTAL.length,spreadMarkets:results.KXNCAAMB1HSPREAD.length,totals:[...totals],margins:[...margins],badTotal,badSpread};
  if(totals.size===1&&margins.size===1&&!badTotal&&!badSpread){
   const [t]=totals,[d]=margins,raw=[(t+d)/2,(t-d)/2];
   if(raw.every(x=>Number.isSafeInteger(x)&&x>=0)){
    const h1=[raw[row.event.kalshiOrder.awayIndex],raw[row.event.kalshiOrder.homeIndex]];
    counts.reconstructed++;info.h1=h1;
    const compare=(field,value)=>{const a=row.scores.espn?.[field],b=row.scores.fox?.[field],label=field.toUpperCase();info['espn'+label]=a;info['fox'+label]=b;if(!a||!b||!equal(a,b))counts['unverified'+label]++;else if(equal(a,value))counts['match'+label]++;else counts['mismatch'+label]++;};
    compare('h1',h1);
    if(k.ft&&k.ot){const h2=k.ft.map((v,i)=>v-k.ot[i]-h1[i]);if(h2.every(x=>Number.isSafeInteger(x)&&x>=0)){info.h2=h2;compare('h2',h2);}}
   }
  }
  if(results.KXNCAAMB1HTOTAL.length||results.KXNCAAMB1HSPREAD.length){
   info.samples=Object.values(results).flatMap(a=>a.slice(0,1).map(m=>({ticker:m.ticker,title:m.title,expiration:m.expiration_value,rule:m.rules_primary,settlement:m.settlement_value_dollars})));
  }
  console.log('SETTLEMENT_GAME '+JSON.stringify(info));
 }catch(err){counts.errors++;console.log('SETTLEMENT_ERROR '+JSON.stringify({ticker:e.ticker,error:err.message}));}
}
console.log('SETTLEMENT_COUNTS '+JSON.stringify({day:report.day,...counts}));
