import test from 'node:test';
import assert from 'node:assert/strict';
import * as scores from '../src/score-normalizer.mjs';
const match={status:'MATCHED',espn:{id:'401929280',away:'222',home:'2603'},fox:{id:'270567',away:'58',home:'18'},kalshi:{id:'bc7ac172-8b8f-5586-a9ad-4bdbca6b8abb',away:'joes',home:'vill'},foxOrder:{awayIndex:0,homeIndex:1},kalshiOrder:{awayIndex:1,homeIndex:0}};
const espn={id:match.espn.id,status:{period:2,type:{name:'STATUS_FINAL',state:'post',completed:true}},competitions:[{competitors:[{team:{id:'2603'},homeAway:'home',score:'68',linescores:[{period:1,value:30},{period:2,value:38}]},{team:{id:'222'},homeAway:'away',score:'74',linescores:[{period:1,value:35},{period:2,value:39}]}]}]};
const fox={header:{id:'270567',statusLine:'FINAL',eventStatus:3,leftTeam:{uri:'basketball/cbk/teams/58',name:'VILL',score:74},rightTeam:{uri:'basketball/cbk/teams/18',name:'JOES',score:68}},linescore:{headers:[{columns:[{index:0},{index:1,text:'1'},{index:2,text:'2'},{index:3,text:'T'}]}],rows:[{columns:['VILL','35','39','74'].map((text,index)=>({index,text}))},{columns:['JOES','30','38','68'].map((text,index)=>({index,text}))}]}};
const live={type:'basketball_game',milestone_id:match.kalshi.id,details:{status:'closed',period:2,period_type:'half',away_points:68,home_points:74,period_remaining_time:'0:00'}};
const play=(sequence,clock,away_points,home_points)=>({sequence,clock,away_points,home_points});
const pbp={pbp:{periods:[{period_number:2,period_type:'half',events:[play(1128,'0:03',68,74),play(514,'19:43',30,35)]},{period_number:1,period_type:'half',events:[play(493,'0:00',30,35),play(16,'20:00',0,0)]}]}};
const expected={h1:[35,30],h2:[39,38],ot:[0,0],ft:[74,68]};
const periods=x=>Object.fromEntries(['h1','h2','ot','ft'].map(k=>[k,x[k]]));
test('real Villanova fixture maps all three sources by identity',()=>{assert.deepEqual(periods(scores.normalizeEspn(espn,match)),expected);assert.deepEqual(periods(scores.normalizeFox(fox,match)),expected);assert.deepEqual(periods(scores.normalizeKalshi(live,pbp,match)),expected);});
test('empty PBP does not invent halves or overtime',()=>{const x=scores.normalizeKalshi(live,{pbp:{}},match);assert.equal(x.h1,null);assert.equal(x.h2,null);assert.deepEqual(x.ot,[0,0]);assert.deepEqual(x.ft,[74,68]);});
test('scheduled zero is not a final',()=>{const x=scores.normalizeKalshi({...live,details:{...live.details,status:'scheduled',period:0,away_points:0,home_points:0}},pbp,match);assert.equal(x.ft,null);assert.equal(x.h1,null);});
test('double OT is separate from regulation',()=>{const l={...live,details:{...live.details,period:4,away_points:83,home_points:87}};const p={pbp:{periods:[{period_number:1,period_type:'half',events:[play(1,'0:00',27,35)]},{period_number:2,period_type:'half',events:[play(2,'0:00',65,65)]},{period_number:3,period_type:'overtime',events:[play(3,'0:00',75,75)]},{period_number:4,period_type:'overtime',events:[play(4,'0:01',83,87)]}]}};const x=scores.normalizeKalshi(l,p,match);assert.deepEqual(periods(x),{h1:[35,27],h2:[30,38],ot:[22,18],ft:[87,83]});assert.deepEqual(x.otPeriods,[[10,10],[12,8]]);});
test('wrong IDs and inconsistent totals never verify',()=>{assert.throws(()=>scores.normalizeEspn({...espn,id:'wrong'},match));assert.throws(()=>scores.normalizeFox({...fox,header:{...fox.header,leftTeam:{...fox.header.leftTeam,uri:'basketball/cbk/teams/999'}}},match));assert.throws(()=>scores.normalizeKalshi({...live,milestone_id:'wrong'},pbp,match));const broken=structuredClone(espn);broken.competitions[0].competitors[0].score='70';assert.equal(scores.normalizeEspn(broken,match).h2,null);});
test('comparison distinguishes missing from disagreement',()=>{const a=scores.normalizeEspn(espn,match),b=scores.normalizeFox(fox,match),c=scores.normalizeKalshi(live,{pbp:{}},match);assert.equal(scores.compareScores([a,b,c]).h1,'MISSING');assert.equal(scores.compareScores([a,b,c]).ft,'MATCH');assert.equal(scores.compareScores([a,b,{...c,ft:[75,68]}]).ft,'MISMATCH');});
test('in-progress second half only confirms first half',()=>{const x=scores.normalizeEspn({...espn,status:{period:2,type:{name:'STATUS_IN_PROGRESS',state:'in',completed:false}}},match);assert.deepEqual(x.h1,[35,30]);assert.equal(x.h2,null);assert.equal(x.ft,null);assert.equal(x.ot,null);});
test('no reliable boundary in incomplete PBP means unknown first half',()=>{const p=structuredClone(pbp);p.pbp.periods[1].events[0].clock='0:30';const x=scores.normalizeKalshi(live,p,match);assert.equal(x.h1,null);assert.equal(x.h2,null);});

test('final PBP continuity recovers H1 without exact zero and tracks provenance',()=>{
 const p=structuredClone(pbp);
 p.pbp.periods[1].events[0].clock='0:02';
 p.pbp.periods[0].events[1].event_type='rebound';
 const x=scores.normalizeKalshi(live,p,match);
 assert.deepEqual(periods(x),expected);
 assert.equal(x.evidence.h1,'PBP_CONTINUITY');
 assert.equal(x.evidence.h2,'PBP_CONTINUITY');
});
test('first scoring play is subtracted from correct team by UUID',()=>{
 const p=structuredClone(pbp);
 p.pbp.periods[1].events[0].clock='0:06';
 Object.assign(p.pbp.periods[0].events[1],{event_type:'threepointmade',attribution:'vill',home_points:38});
 const x=scores.normalizeKalshi(live,p,match);
 assert.deepEqual(x.h1,[35,30]);
 p.pbp.periods[0].events[1].attribution='joes';
 assert.equal(scores.normalizeKalshi(live,p,match).h1,null);
});
test('continuity rejects unrecognized, conflicting or excessively distant boundary',()=>{
 for(const change of [{clock:'17:59',event_type:'rebound'},{clock:'19:40',event_type:'unknown'},{clock:'19:40',event_type:'rebound',away_points:31}]){
  const p=structuredClone(pbp);p.pbp.periods[1].events[0].clock='0:02';Object.assign(p.pbp.periods[0].events[1],change);
  assert.equal(scores.normalizeKalshi(live,p,match).h1,null);
 }
});
test('real UT Martin game recovers only H1 during the second half',()=>{
 const id='646ee176-53d5-56a7-a55e-05c87ffd40b5';
 const game={status:'MATCHED',kalshi:{id,away:'f68e37a4-2c8f-45f4-8182-6695da1efff3',home:'2218c674-5650-4372-98d5-d27faca3d5a7'},kalshiOrder:{awayIndex:0,homeIndex:1}};
 const snapshot={milestone_id:id,type:'basketball_game',details:{status:'inprogress',period:2,period_type:'half',away_points:39,home_points:41,period_remaining_time:'11:53',live_data_delayed:false}};
 const boundary={pbp:{periods:[
  {period_number:2,period_type:'half',events:[{...play(513,'19:46',30,31),event_type:'turnover',attribution:game.kalshi.home}]},
  {period_number:1,period_type:'half',events:[{...play(492,'0:01',30,31),event_type:'turnover',attribution:game.kalshi.home}]}
 ]}};
 const actual=scores.normalizeKalshi(snapshot,boundary,game);
 assert.deepEqual(periods(actual),{h1:[30,31],h2:null,ot:null,ft:null});
 assert.equal(actual.evidence.h1,'PBP_CONTINUITY');
 for(const details of [{period:1},{result_pending:true},{live_data_delayed:true}]){
  assert.equal(scores.normalizeKalshi({...snapshot,details:{...snapshot.details,...details}},boundary,game).h1,null);
 }
 for(const change of [{home_points:32},{event_type:'unknown'},{clock:'17:59'}]){
  const rejected=structuredClone(boundary);
  Object.assign(rejected.pbp.periods[0].events[0],change);
  assert.equal(scores.normalizeKalshi(snapshot,rejected,game).h1,null);
 }
});

test('explicit halftime supplies H1 if the closing play is missing',()=>{
 const snapshot={...live,details:{...live.details,status:'halftime',period:1,away_points:30,home_points:35}};
 const actual=scores.normalizeKalshi(snapshot,null,match);
 assert.deepEqual(periods(actual),{h1:[35,30],h2:null,ot:null,ft:null});
 assert.equal(actual.evidence.h1,'LIVE_DATA_HALFTIME');
 for(const details of [{status:'inprogress'},{period:2},{result_pending:true},{live_data_delayed:true},{home_points:34.5}]){
  assert.equal(scores.normalizeKalshi({...snapshot,details:{...snapshot.details,...details}},null,match).h1,null);
 }
 const confirmed=scores.normalizeKalshi(snapshot,pbp,match);
 assert.equal(confirmed.evidence.h1,'PBP_END');
 const conflict=scores.normalizeKalshi({...snapshot,details:{...snapshot.details,home_points:34}},pbp,match);
 assert.equal(conflict.h1,null);
 assert.equal(conflict.issue,'HALFTIME_SCORE_MISMATCH');
});
test('closed regulation derives H2 from FT minus confirmed H1 if final PBP absent',()=>{
 const p={pbp:{periods:[pbp.pbp.periods[1]]}};
 const x=scores.normalizeKalshi(live,p,match);
 assert.deepEqual(x.h2,[39,38]);assert.equal(x.evidence.h2,'FINAL_MINUS_H1_AND_OT');
});
test('verification distinguishes double from triple and disagreement',()=>{
 const a=scores.normalizeEspn(espn,match),b=scores.normalizeFox(fox,match),c=scores.normalizeKalshi(live,{pbp:{}},match);
 assert.equal(scores.classifyVerification({espn:a,fox:b,kalshi:c}).h1,'ESPN_FOX_MATCH');
 assert.equal(scores.classifyVerification({espn:a,fox:b,kalshi:c}).ft,'TRIPLE_MATCH');
 assert.equal(scores.classifyVerification({espn:a,fox:b,kalshi:{...c,ft:[75,68]}}).ft,'MISMATCH');
 assert.equal(scores.classifyVerification({kalshi:c}).ft,'INSUFFICIENT');
});

test('current scores and clocks are kept separate from verified period scores',()=>{
 const e=structuredClone(espn);
 e.status={period:2,displayClock:'8:37',type:{name:'STATUS_IN_PROGRESS',state:'in'}};
 e.competitions[0].competitors[0].score='45';
 e.competitions[0].competitors[1].score='42';
 const a=scores.normalizeEspn(e,match);
 assert.deepEqual(a.live,{period:2,halftime:false,score:[42,45],clock:'8:37'});
 assert.deepEqual(a.h1,[35,30]);
 assert.equal(a.h2,null);
 assert.equal(a.ft,null);
 const l={...live,details:{...live.details,status:'inprogress',period:4,away_points:82,home_points:81,period_remaining_time:'2:18'}};
 const c=scores.normalizeKalshi(l,null,match);
 assert.deepEqual(c.live,{period:4,halftime:false,score:[81,82],clock:'2:18'});
 assert.equal(c.ft,null);
 assert.equal(scores.normalizeKalshi({...l,details:{...l.details,live_data_delayed:true}},null,match).live,undefined);
 assert.equal(scores.normalizeKalshi({...l,details:{...l.details,period_remaining_time:'2:99'}},null,match).live.clock,null);
});

test('real Vermont game keeps H1 while the source is confirming the final',()=>{
 const id='d6185f35-d882-5a85-acee-93a67a077791';
 const game={status:'MATCHED',kalshi:{id},kalshiOrder:{awayIndex:0,homeIndex:1}};
 const snapshot={milestone_id:id,type:'basketball_game',details:{
  status:'closed',result_pending:true,live_data_delayed:false,period:2,
  period_remaining_time:'0:00',away_points:47,home_points:87
 }};
 const stats={pbp:{periods:[
  {period_number:2,period_type:'half',events:[{...play(492,'19:44',20,47),event_type:'twopointmiss'},play(972,'0:28',47,87)]},
  {period_number:1,period_type:'half',events:[play(477,'0:00',20,47)]}
 ]}};
 const pending=scores.normalizeKalshi(snapshot,stats,game);
 assert.equal(pending.state,'FINAL_PENDING');
 assert.deepEqual(periods(pending),{h1:[20,47],h2:null,ot:null,ft:null});
 assert.equal(pending.evidence.h1,'PBP_END');
 assert.equal(scores.normalizeKalshi(snapshot,null,game).h1,null);
 assert.equal(scores.normalizeKalshi({...snapshot,details:{...snapshot.details,live_data_delayed:true}},stats,game).h1,null);
 const final=scores.normalizeKalshi({...snapshot,details:{...snapshot.details,result_pending:false}},stats,game);
 assert.equal(final.state,'FINAL');
 assert.deepEqual(periods(final),{h1:[20,47],h2:[27,40],ot:[0,0],ft:[47,87]});
});

test('FOX HALF status confirms the Marist–Iona first-half score',()=>{
 const game={status:'MATCHED',fox:{id:'267425',away:'152',home:'149'},foxOrder:{awayIndex:0,homeIndex:1}};
 const response={
  header:{id:'267425',eventStatus:1,statusLine:'HALF',
   leftTeam:{uri:'basketball/cbk/teams/152',name:'MRST',score:19},
   rightTeam:{uri:'basketball/cbk/teams/149',name:'IONA',score:22}},
  linescore:{headers:[{columns:[{index:0},{index:1,text:'1'},{index:2,text:'2'},{index:3,text:'T'}]}],
   rows:[['MRST','19','-','19'],['IONA','22','-','22']].map(row=>({columns:row.map((text,index)=>({index,text}))}))}
 };
 for(const statusLine of ['HALF',' halftime ','HALFTIME']){
  response.header.statusLine=statusLine;
  const result=scores.normalizeFox(response,game);
  assert.equal(result.state,'LIVE');
  assert.deepEqual(periods(result),{h1:[19,22],h2:null,ot:null,ft:null});
 }
 response.header.statusLine='1ST HALF';
 assert.equal(scores.normalizeFox(response,game).h1,null);
 response.header.statusLine='HALF';
 response.header.rightTeam.score=23;
 assert.equal(scores.normalizeFox(response,game).h1,null);
});
