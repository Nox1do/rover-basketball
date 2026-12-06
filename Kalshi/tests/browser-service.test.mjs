import {readMarketSettlement} from '../src/market-settlement.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createBrowserService,adaptEspnSummary} from '../src/browser-service.js';
const event={status:'MATCHED',rover:{away:'691',home:'277'},espn:{id:'1',away:'222',home:'2603',time:'2026-12-06T00:30:00Z'},fox:{id:'2',away:'58',home:'18'},kalshi:{id:'3'},foxOrder:{awayIndex:0,homeIndex:1},kalshiOrder:{awayIndex:0,homeIndex:1}};
const summary=()=>({header:{id:'1',league:{id:'41'},competitions:[{id:'1',date:event.espn.time,status:{type:{state:'post',completed:true,name:'STATUS_FINAL'}},competitors:[{team:{id:'222'},score:'74',linescores:[{displayValue:'35'},{displayValue:'39'}]},{team:{id:'2603'},score:'68',linescores:[{displayValue:'30'},{displayValue:'38'}]}]}]}});
const fox={header:{id:'2',eventStatus:3,statusLine:'FINAL',leftTeam:{uri:'basketball/cbk/teams/58',name:'VILL',score:74},rightTeam:{uri:'basketball/cbk/teams/18',name:'JOES',score:68}}};
const live={live_datas:[{milestone_id:'3',type:'basketball_game',details:{status:'closed',period:2,away_points:74,home_points:68,period_remaining_time:'0:00'}}]};
const data=u=>u.includes('/summary?')?summary():u.includes('foxsports')?fox:u.includes('/batch?')?live:{pbp:{}};
test('ESPN summary positional periods and missing final period are normalized',()=>{const e=adaptEspnSummary(summary(),event);assert.equal(e.competitions[0].status.period,2);assert.equal(e.competitions[0].competitors[0].linescores[1].period,2);const bad=summary();bad.header.competitions[0].date='2026-12-07T00:30:00Z';assert.throws(()=>adaptEspnSummary(bad,event));});
test('four direct requests overlap; cache, single flight and forced refresh are independent',async()=>{
 let calls=[],pending=[];
 const s=createBrowserService(null,(u,opt)=>new Promise(resolve=>{calls.push({u,opt});pending.push(()=>resolve(data(u)));}));
 const p=s.scores(event);const q=s.scores(event);assert.equal(p,q);
 await Promise.resolve();await Promise.resolve();assert.equal(calls.length,4);
 pending.splice(0).forEach(fn=>fn());const row=await p;assert.deepEqual(row.scores.espn.ft,[74,68]);assert.equal(row.verification.ft,'TRIPLE_MATCH');
 await s.scores(event);assert.equal(calls.length,4);
 const r=s.scores(event,{fresh:true});await Promise.resolve();await Promise.resolve();assert.equal(calls.length,8);assert.ok(calls.slice(4).every(x=>x.opt.fresh));pending.splice(0).forEach(fn=>fn());await r;
 assert.ok(calls.every(x=>!/scoreboard\?|scores-segment|\/milestones\?/.test(x.u)));
});
test('preview in-flight cannot supply fresh write response',async()=>{
 const pending=[];const s=createBrowserService(null,(u,opt)=>new Promise(resolve=>pending.push({u,opt,resolve})));
 const a=s.scores(event),b=s.scores(event,{fresh:true});assert.notEqual(a,b);
 await Promise.resolve();await Promise.resolve();assert.equal(pending.length,8);
 pending.filter(x=>x.opt.fresh).forEach(x=>x.resolve(data(x.u)));await b;
 pending.filter(x=>!x.opt.fresh).forEach(x=>x.resolve(data(x.u)));await a;
 assert.equal(s.peekScore(event).timing.fresh,true);
});
test('one source failure remains missing rather than reusing old data',async()=>{
 let bad=false;const s=createBrowserService(null,async u=>{if(bad&&u.includes('foxsports'))throw Error('offline');return data(u);});
 await s.scores(event);bad=true;const r=await s.scores(event,{fresh:true});assert.equal(r.scores.fox,undefined);assert.equal(r.errors.fox,'offline');assert.equal(r.verification.ft,'INSUFFICIENT');
});

test('market settlement retains finalized, partial and absent independently of the score feed',async()=>{
 const suffix='26DEC06UALRARST';
 const h1='KXNCAAMB1H-'+suffix, h2='KXNCAAMB2HTOTAL-'+suffix, game='KXNCAAMBGAME-'+suffix;
 const individual=(event_ticker,team,status)=>({event_ticker,ticker:event_ticker+'-'+team,status});
 const calls=[];
 const rows=await readMarketSettlement(game,async input=>{
  const u=new URL(input);
  calls.push(u);
  if(u.pathname.endsWith('/events'))return {events:[
   {event_ticker:h1,markets:[individual(h1,'UALR','finalized'),individual(h1,'ARST','determined')]},
   {event_ticker:game}
  ]};
  assert.equal(u.searchParams.get('event_ticker'),game);
  return {markets:[individual(game,'ARST','finalized')]};
 });
 assert.ok(calls[0].searchParams.get('tickers').split(',').includes(h2));
 assert.equal(calls[0].searchParams.get('with_nested_markets'),'true');
 assert.deepEqual(rows,[
  {period:'H1',state:'partial',total:2,finalized:1,statuses:['determined','finalized']},
  {period:'H2',state:'unlisted'},
  {period:'Final',state:'finalized',total:1,finalized:1,statuses:['finalized']}
 ]);
});

test('market settlement separates unavailable queries and events with no contracts',async()=>{
 const ticker='KXNCAAMBGAME-26DEC06UALRARST';
 const missing=await readMarketSettlement(ticker,async()=>({events:[]}));
 assert.ok(missing.every(({state})=>state==='unlisted'));
 const unavailable=await readMarketSettlement(ticker,async()=>{throw Error('Network error');});
 assert.ok(unavailable.every(({state})=>state==='unavailable'));
 const foreign=await readMarketSettlement(ticker,async()=>({events:[
  {event_ticker:ticker,markets:[{event_ticker:'foreign',ticker:'foreign-A',status:'finalized'}]}
 ]}));
 assert.equal(foreign.find(({period})=>period==='Final')?.state,'unavailable');
});

test('Little Rock at Arkansas State: announced final contracts, no H1 or H2',async()=>{
 const suffix='26DEC06UALRARST',game='KXNCAAMBGAME-'+suffix,spread='KXNCAAMBSPREAD-'+suffix,total='KXNCAAMBTOTAL-'+suffix;
 const eventTickers=[game,spread,total],calls=[];
 const rows=await readMarketSettlement(game,async input=>{
  const u=new URL(input);calls.push(u);
  if(u.pathname.endsWith('/events'))return {events:[{event_ticker:game,markets:[{event_ticker:game,ticker:game+'-ARST',status:'active'}]}]};
  return {markets:[]};
 },{eventTickers});
 assert.deepEqual(calls[0].searchParams.get('tickers').split(','),eventTickers);
 assert.deepEqual(rows.map(x=>x.state),['not_advertised','not_advertised','pending']);
 assert.deepEqual(calls.slice(1).map(x=>x.searchParams.get('event_ticker')).sort(),[spread,total].sort());
});
test('announced H1 omitted from events is queried directly',async()=>{
 const game='KXNCAAMBGAME-26DEC06BUTUNC',h1='KXNCAAMB1H-26DEC06BUTUNC';
 const rows=await readMarketSettlement(game,async input=>{
  const u=new URL(input);
  if(u.pathname.endsWith('/events'))return {events:[]};
  const ticker=u.searchParams.get('event_ticker');
  return {markets:[{event_ticker:ticker,ticker:ticker+'-A',status:'finalized'}]};
 },{eventTickers:[game,h1]});
 assert.equal(rows[0].state,'finalized');assert.equal(rows[1].state,'not_advertised');
});
test('44-44 survives empty PBP and service restart without becoming fresh evidence',async()=>{
 const match={...event,kalshi:{id:'9dae4bc9-81c4-5e3b-97fd-f8e4aba4f2ab'}};
 let current={status:'halftime',period:1,away_points:44,home_points:44,provider:'opticodds',last_updated_ts:1796592000};
 let now=1796592000000;
 const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)};
 const request=async u=>u.includes('/batch?')?{live_datas:[{milestone_id:match.kalshi.id,type:'basketball_game',details:current}]}:data(u);
 const make=()=>createBrowserService(null,request,{now:()=>now,historyStorage:storage});
 let service=make(),row=await service.scores(match,{fresh:true});
 assert.deepEqual(row.scores.kalshi.h1,[44,44]);assert.deepEqual(row.halftimeHistory.record.score,[44,44]);
 current={...current,status:'inprogress',period:2,away_points:58,home_points:61,period_remaining_time:'11:37',last_updated_ts:1796592827};now=1796592827000;
 row=await make().scores(match,{fresh:true});
 assert.equal(row.scores.kalshi.h1,null);assert.deepEqual(row.halftimeHistory.record.score,[44,44]);
 current={...current,status:'halftime',period:1,away_points:43,home_points:44,last_updated_ts:1796592900};now=1796592900000;
 row=await make().scores(match,{fresh:true});
 assert.deepEqual(row.halftimeHistory.correction,{previous:[44,44],current:[43,44]});
 current={...current,away_points:44,last_updated_ts:1796592000};
 row=await make().scores(match,{fresh:true});assert.deepEqual(row.halftimeHistory.record.score,[43,44]);
});
