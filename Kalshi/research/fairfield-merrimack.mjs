const api='https://api.elections.kalshi.com/trade-api/v2';
const seriesByPeriod={
 H1:['1H','1HWINNER','1HSPREAD','1HTOTAL','1HTEAMTOTAL','HTEAMTOTAL'],
 H2:['2H','2HSPREAD','2HTOTAL','2HTEAMTOTAL'],
 Final:['GAME','SPREAD','TOTAL']
};
const unavailable=period=>({period,state:'unavailable'});
const url=(path,params)=>api+path+'?'+new URLSearchParams(params);

async function eventMarkets(event,read){
 const ticker=event.event_ticker;
 let markets=event.markets;
 if(!Array.isArray(markets)||!markets.length){
  const data=await read(url('/markets',{event_ticker:ticker,limit:'1000'}));
  if(data?.cursor)throw Error('Consulta de contratos incompleta');
  markets=data?.markets;
 }
 if(!Array.isArray(markets))throw Error('Respuesta de contratos inválida');
 const unique=new Map();
 for(const market of markets){
  if(market?.event_ticker!==ticker||typeof market.status!=='string'||!market.status||
   typeof market.ticker!=='string'||!market.ticker.startsWith(ticker+'-'))throw Error('Contrato de otro evento o sin estado');
  if(unique.has(market.ticker)&&unique.get(market.ticker).status!==market.status)throw Error('Estados de contrato incompatibles');
  unique.set(market.ticker,market);
 }
 return [...unique.values()];
}

function summarize(period,markets){
 const total=markets.length;
 if(!total)return {period,state:'unlisted'};
 const finalized=markets.filter(m=>m.status==='finalized').length;
 const statuses=[...new Set(markets.map(m=>m.status))].sort();
 const state=finalized===total?'finalized':finalized?'partial':'pending';
 return {period,state,total,finalized,statuses};
}

export async function readMarketSettlement(ticker,read){
 const suffix=/^KXNCAAMBGAME-(\d{2}[A-Z]{3}\d{2}[A-Z0-9]+)$/.exec(ticker??'')?.[1];
 if(!suffix)return Object.keys(seriesByPeriod).map(unavailable);
 const expected=Object.entries(seriesByPeriod).map(([period,series])=>
  [period,series.map(code=>'KXNCAAMB'+code+'-'+suffix)]
 );
 const requested=expected.flatMap(([,tickers])=>tickers);
 let events;
 try{
  const payload=await read(url('/events',{tickers:requested.join(','),with_nested_markets:'true',limit:'50'}));
  if(!Array.isArray(payload?.events)||payload.cursor)throw Error('Respuesta de eventos inválida');
  const known=new Set(requested);
  events=new Map(payload.events.map(e=>[e?.event_ticker,e]));
  if(events.size!==payload.events.length||[...events.keys()].some(key=>!known.has(key)))throw Error('Identidad del evento no confirmada');
 }catch{
  return Object.keys(seriesByPeriod).map(unavailable);
 }
 return Promise.all(expected.map(async ([period,tickers])=>{
  try{
   const found=tickers.flatMap(key=>events.has(key)?[events.get(key)]:[]);
   const markets=(await Promise.all(found.map(event=>eventMarkets(event,read)))).flat();
   return summarize(period,markets);
  }catch{
   return unavailable(period);
  }
 }));
}

for(const suffix of ['26DEC06UALRARST','26DEC06WAKEMASS']){
 const rows=await readMarketSettlement('KXNCAAMBGAME-'+suffix,async url=>{
  const resp=await fetch(url,{signal:AbortSignal.timeout(10000)});
  if(!resp.ok)throw Error('HTTP '+resp.status);
  const data=await resp.json();
  console.log('SETTLEMENT_API',JSON.stringify({path:new URL(url).pathname,events:data.events?.map(e=>[e.event_ticker,e.markets?.length]),markets:data.markets?.length}));
  return data;
 });
 console.log('SETTLEMENT_FIXTURE',JSON.stringify({suffix,rows}));
}
