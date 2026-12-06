import test from 'node:test';
import assert from 'node:assert/strict';
import {auditScores} from '../src/score-audit.mjs';
const match=i=>({status:'MATCHED',espn:{id:String(i),away:'1',home:'2'},fox:{id:String(i),away:'3',home:'4'},kalshi:{id:`k${i}`},foxOrder:{awayIndex:0,homeIndex:1},kalshiOrder:{awayIndex:0,homeIndex:1}});
const event=i=>({id:String(i),status:{period:2,type:{name:'STATUS_FINAL',state:'post',completed:true}},competitions:[{competitors:[{team:{id:'1'},score:'70',linescores:[{period:1,value:35},{period:2,value:35}]},{team:{id:'2'},score:'60',linescores:[{period:1,value:30},{period:2,value:30}]}]}]});
test('batch pagination, bounded per-game requests and error isolation',async()=>{
 const events=Array.from({length:113},(_,i)=>match(i+1)),espnEvents=events.map(x=>event(x.espn.id));
 let batches=0,active=0,peak=0,details=0;
 const result=await auditScores({events,espnEvents,foxApiKey:'test',concurrency:3,getJson:async url=>{
  const u=new URL(url);
  if(u.pathname.endsWith('/batch')){batches++;const ids=u.searchParams.getAll('milestone_ids');assert.ok(ids.length<=100);return {live_datas:ids.map(id=>({milestone_id:id,type:'basketball_game',details:{status:id==='k1'?'scheduled':'closed',period:id==='k1'?0:2,period_remaining_time:'0:00',away_points:70,home_points:60}}))};}
  active++;peak=Math.max(peak,active);details++;
  try{await new Promise(resolve=>setTimeout(resolve,1));if(u.hostname.includes('foxsports'))throw Error('FOX failed');return {pbp:{}};}finally{active--;}
 }});
 assert.equal(batches,2);assert.equal(result.events.length,113);assert.ok(peak<=3);assert.equal(details,225);assert.equal(result.events[0].comparison.ft,'MISSING');assert.equal(result.events[1].scores.kalshi.ft[0],70);assert.equal(result.events[1].errors.fox,'FOX failed');
});
