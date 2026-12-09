import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const candidate = new URL('src/CBB-Espn-Fox.user.js', root);
const source = fs.readFileSync(candidate, 'utf8');
const espn = JSON.parse(fs.readFileSync(new URL('tests/fixtures/espn-final.json', root), 'utf8'));
const fox = JSON.parse(fs.readFileSync(new URL('tests/fixtures/fox-final.json', root), 'utf8'));

function load(overrides = {}) {
  const storage = new Map();
  const context = {
    console: {log(){},warn(){},error(){},table(){}}, URL, Intl, Date, Map, Set,
    setTimeout(){return 1;},clearTimeout(){},setInterval(){return 1;},clearInterval(){},
    performance, Event, CSS:{escape:x=>String(x)},
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    document:{querySelector:()=>null,querySelectorAll:()=>[]}, ...overrides
  };
  context.window=context;
  const instrumented=source.replace('    initUi();', `
    window.qa = { TEAM_MAP, normalizeGameSummary, normalizeFoxEvent, parseFoxLinescore,
      statusInfoFromCompetition, normalizeFoxStatus, firstHalfTotal, validateWritableGamePhase, parseEspnEvent,
      isHalftimeGame, isAfterHalftimeCatchUp, buildRoverResultPlan, buildRoverHalftimePlan,
      verifyFoxResult, recoverFinalSplitsFromFox, foxSeasonFromDate, easternDateFromEspnDate,
      getRoverOrderedScoreTeams, buildGameProgressNotice, buildSourcesNotice,
      fetchGameSummary, fetchFoxEvent, fetchTeamSchedule, fetchScoreboardVariant,
      findFoxScheduleMatches, getTeamMap, getContext, verifyRoverResultControls,
      updateLinkedResult, contextGate,
      normalizeTeam: typeof normalizeBasketballCompetitor === 'function'
        ? normalizeBasketballCompetitor : normalizeFootballCompetitor,
      periodLabel: typeof basketballPeriodLabel === 'function'
        ? basketballPeriodLabel : footballPeriodLabel,
      season: typeof basketballSeasonYear === 'function' ? basketballSeasonYear : date=>date.slice(0,4)
    };`);
  vm.runInNewContext(instrumented,context);
  return {q:context.qa,context,storage};
}
const clone=x=>JSON.parse(JSON.stringify(x));
function realGame(q,{reversed=false}={}) {
  const map=Object.entries(q.TEAM_MAP);
  const mich=map.find(([,x])=>x.espn_id==='130')[0];
  const duke=map.find(([,x])=>x.espn_id==='150')[0];
  return q.normalizeGameSummary(clone(espn),{espnEventId:'401817238',mode:'auto',rover:{roverEventId:'1195994',date:'2026-02-21',away:{roverCode:reversed?duke:mich},home:{roverCode:reversed?mich:duke}}});
}
function foxLink(q,game,raw=fox) {
  return {ok:true,ids:{away:q.getTeamMap(game.expected.awayRoverCode).fox_id,home:q.getTeamMap(game.expected.homeRoverCode).fox_id},foxEvent:q.normalizeFoxEvent(clone(raw))};
}
function team(q,values,status={normalized:'FINAL',period:2}) {
  return q.normalizeTeam({team:{id:'150',displayName:'Duke'},homeAway:'home',score:String(values.reduce((n,v)=>n+v,0)),linescores:values.map(displayValue=>({displayValue:String(displayValue)}))},status);
}
function halfGame(q,{period=1,clock='0:00',detail='Halftime'}={}) {
  const g=realGame(q);
  g.status={normalized:'LIVE',state:'in',period,clock,name:'STATUS_HALFTIME',detail};
  g.away=q.normalizeTeam({team:{id:'130'},score:'33',linescores:[{displayValue:'33'}]},g.status);
  g.home=q.normalizeTeam({team:{id:'150'},score:'35',linescores:[{displayValue:'35'}]},g.status);
  return g;
}

test('365 CBB identities retain special LIU and distinct Miami teams',()=>{
  const {q}=load(); assert.equal(Object.keys(q.TEAM_MAP).length,365);
  assert.equal(q.getTeamMap('856').espn_id,'112358');
  assert.equal(q.getTeamMap('856').fox_id,'1468');
  assert.notEqual(q.getTeamMap('646').fox_id,q.getTeamMap('815').fox_id);
});

for(const [code,espnId,foxId,name] of [
  ['924','2617','269','Stephen F. Austin'],['958','249','301','North Texas'],
  ['791','2565','411','SIU Edwars'],['786','2344','376','Longwood'],
  ['737','2463','67','CS North'],['922','2545','267','Southeastern Louisia'],
  ['772','233','416','South Dakota'],['877','25','222','California'],
  ['932','2449','490','ND State'],['962','2351','304','Loyola Marymount']
])test(`reported Rover ${code} ${name} resolves to its ESPN and FOX teams`,()=>{
  const {q}=load();const team=q.getTeamMap(code);
  assert.ok(team,`Missing Rover code ${code}`);
  assert.equal(team.espn_id,espnId);assert.equal(team.fox_id,foxId);assert.equal(team.rover_name,name);
});

for(const [code,espnId,foxId,name] of [
  ['277','2603','18','Saint Josephs'],
  ['843','2724','190','Wichita State'],
  ['901','2','245','Auburn']
])test(`screenshot team ${code} ${name} resolves to the correct ESPN and FOX IDs`,()=>{
  const {q}=load();const team=q.getTeamMap(code);assert.ok(team,`Missing Rover code ${code}`);
  assert.equal(team.espn_id,espnId);assert.equal(team.fox_id,foxId);assert.equal(team.rover_name,name);
});
test('all eleven screenshot encounters have both teams mapped in both providers',()=>{
  const {q}=load();
  for(const [away,home] of [['791','658'],['855','775'],['786','277'],['829','705'],['737','843'],['922','901'],['980','772'],['708','877'],['781','967'],['932','581'],['733','962']]){
    assert.ok(q.getTeamMap(away)?.espn_id&&q.getTeamMap(away)?.fox_id,`AWAY ${away}`);
    assert.ok(q.getTeamMap(home)?.espn_id&&q.getTeamMap(home)?.fox_id,`HOME ${home}`);
  }
});

// Regresión de la lista CBB de 28 encuentros de 2026-11-08.
const newNov8Teams=[["861","2529","207","Sacred Heart"],["983","2349","970","MASS Lowel"],["802","2217","148","Fairfield"],["799","163","145","Princeton"],["631","399","133","Albany"],["969","68","95","Boise State"],["778","2739","130","Green Bay"],["836","2181","183","Drake"],["832","2450","178","Norfolk"],["755","2729","112","William & Mary"],["785","2934","335","CS Bakersfield"]];
for(const [code,espnId,foxId,roverName] of newNov8Teams){
 test(`Rover ${code} new NCAA basketball mapping is verified`,()=>{
  const {q}=load(),team=q.getTeamMap(code);
  assert.ok(team);
  assert.equal(team.rover_name,roverName);
  assert.equal(team.espn_id,espnId);
  assert.equal(team.fox_id,foxId);
 });
}
test('all 28 new Rover games have mapped teams with matching names',()=>{
 const {q}=load(),games=[["1205577","803","Iona","689","St. Johns"],["1205603","805","Manhattan","635","Maine"],["1205604","861","Sacred Heart","636","New Hampshire"],["1205605","806","Marist","983","MASS Lowel"],["1205606","802","Fairfield","853","Bryant"],["1205607","900","Arkansas","649","Virginia"],["1205608","799","Princeton","809","Siena"],["1205610","254","Southeast Missouri St","996","South Carolina"],["1205666","999","Merrimack","631","Albany"],["1205667","854","Central Connecticut","796","Dartmouth"],["1205668","775","Butler","969","Boise State"],["1205669","653","Campbell","822","Western Michigan"],["1205670","859","Quinnipiac","639","Vermont"],["1205671","778","Green Bay","176","St. Thomas-Minnesota"],["1205672","793","Brown Bears","891","Lehigh"],["1205609","947","Southern","836","Drake"],["1205693","694","Idaho State","844","Air Force"],["1205694","949","Western Kentucky","873","Tennessee Tech"],["1205734","810","Saint Peters","770","NJIT Highlanders"],["1205735","808","Rider","632","Binghamton"],["1205736","581","St. Marys CA","974","Nevada"],["1205787","671","Richmond","997","Temple"],["1205813","832","Norfolk","755","William & Mary"],["1205814","932","ND State","785","CS Bakersfield"],["1205920","985","Incarnate Word","767","UTEP"],["1206005","684","Pittsburgh","720","Penn State"],["1206006","757","Houston","877","California"],["1206074","927","UT Arlington","971","Hawaii"]];
 for(const [event,a,an,h,hn] of games){for(const [code,name] of [[a,an],[h,hn]]){
   const team=q.getTeamMap(code);
   assert.ok(team,`${event} missing ${code}`);
   assert.equal(team.rover_name,name,`${event} incorrect ${code}`);
   assert.ok(team.espn_id&&team.fox_id,`${event} incomplete ${code}`);
 }}
});
test('corrected Rover identifiers do not override North Carolina A&T',()=>{
 const {q}=load();
 assert.equal(q.getTeamMap('631').espn_id,'399');
 assert.equal(q.getTeamMap('969').fox_id,'95');
 assert.equal(q.getTeamMap('831').espn_id,'2448');
 assert.equal(q.getTeamMap('831').fox_id,'179');
 assert.equal(q.getTeamMap('989'),null);
});

test('Rover 825 Delaware State and 756 East Carolina map to verified ESPN and FOX identities',()=>{
 const {q}=load();const away=q.getTeamMap('825'),home=q.getTeamMap('756');
 assert.ok(away);assert.ok(home);
 assert.equal(away.rover_name,'Delaware State');assert.equal(away.espn_id,'2169');assert.equal(away.fox_id,'172');
 assert.equal(away.espn_name,'Delaware State Hornets');assert.equal(away.fox_name,'Delaware State Hornets');
 assert.equal(home.rover_name,'East Carolina');assert.equal(home.espn_id,'151');assert.equal(home.fox_id,'105');
 assert.notEqual(away.espn_id,home.espn_id);assert.notEqual(away.fox_id,home.fox_id);
});

const newNov15Teams=[["797","Harvard","108","143"],["912","Charleston","232","249"],["939","Alabama A&M","2010","272"],["735","Cal Poly","13","96"]];
for(const [rover,name,espn,fox] of newNov15Teams){
 test(`2026-11-15 new map ${rover} ${name} ESPN/FOX identity`,()=>{
  const {q}=load();const item=q.getTeamMap(rover);
  assert.ok(item);
  assert.equal(item.rover_name,name);
  assert.equal(item.espn_id,espn);
  assert.equal(item.fox_id,fox);
 });
}
test('2026-11-15 list: all 35 Rover games have both correct team codes and verified providers',()=>{
 const {q}=load();const games=[[null,"859","Quinnipiac","854","Central Connecticut"],["1215347","807","Niagara","725","Iowa State"],["1215348","969","Boise State","729","Nebraska"],["1215349","681","Louisville","759","Memphis Tigers"],["1215350","797","Harvard","885","American University"],["1215351","796","Dartmouth","633","Boston University"],["1215352","888","Colgate","744","Delaware"],["1215354","832","Norfolk","747","Georgia State"],["1215355","636","New Hampshire","640","Boston College"],["1215487","799","Princeton","670","Rhode Island"],["1215488","785","CS Bakersfield","932","ND State"],["1215489","755","William & Mary","715","Michigan"],["1215490","631","Albany","889","Holy Cross"],["1215491","896","South Carolina St","912","Charleston"],["1215492","997","Temple","668","La Salle"],["1215493","728","Missouri","682","Marquette"],["1215494","732","Texas","723","Baylor"],["1215495","705","High Point","674","Saint Louis"],["1215496","835","Creighton","714","Iowa"],["1215497","930","Purdue Fort Wayne","866","Eastern Illinois"],["1215498","776","Cleveland State","939","Alabama A&M"],["1215499","382","Mercyhurst","749","James Madison"],["1215500","768","Chicago State","962","Loyola Marymount"],["1215501","975","New Mexico State","848","S. Diego St."],["1215502","285","New Haven","720","Penn State"],["1215503","822","Western Michigan","179","Southern Indiana"],["1215524","963","Pepperdine","878","Oregon"],["1215525","801","Canisius","813","Buffalo"],["1215545","735","Cal Poly","696","Montana State"],["1215606","942","Arkansas Pine Bluff","882","USC"],["1215607","690","Syracuse","689","St. Johns"],["1215682","703","Coast Carolina","722","Wisconsin"],["1215683","826","Florida A&M","767","UTEP"],["1215684","926","Texas State","928","UTSA Roadrunners"],["1215699","940","Alabama State","976","San Jose"]];
 for(const [sn,away,awayName,home,homeName] of games){
  for(const [code,name] of [[away,awayName],[home,homeName]]){
   const item=q.getTeamMap(code);
   assert.ok(item,`missing Rover ${code} event ${sn??'not supplied'}`);
   assert.equal(item.rover_name,name,`name mismatch ${code}`);
   assert.ok(item.espn_id&&item.fox_id,`incomplete providers ${code}`);
  }
 }
});
test('new Harvard/Charleston/Alabama A&M/Cal Poly IDs are unique across the map',()=>{
 const {q}=load(); const values=Object.values(q.TEAM_MAP);
 assert.equal(new Set(values.map(x=>x.espn_id)).size,values.length);
 assert.equal(new Set(values.map(x=>x.fox_id)).size,values.length);
});

// Regresión de 22 encuentros CBB enviados el 2026-11-16.
const november16Teams=[["656","Jacksonville","294","35"],["867","Eastern Kentucky","2198","213"],["764","Tulsa","202","318"],["840","Missouri State","2623","189"]];
for(const [rover,name,espnId,foxId] of november16Teams){
 test(`Nov 16 Rover ${rover} ${name} has verified ESPN/FOX IDs`,()=>{
   const {q}=load();const team=q.getTeamMap(rover);
   assert.ok(team);
   assert.equal(team.rover_name,name);
   assert.equal(team.espn_id,espnId);
   assert.equal(team.fox_id,foxId);
 });
}
test('all 22 November 16 CBB encounters resolve exact Rover names and both source IDs',()=>{
 const {q}=load();const fixture=JSON.parse(fs.readFileSync(new URL('data/rover-22-encounters-2026-11-16.json',root),'utf8'));
 assert.equal(fixture.encounters.length,22);
 for(const encounter of fixture.encounters){
  for(const side of ['away','home']){
   const row=encounter[side];const entry=q.getTeamMap(row.rover_code);
   assert.ok(entry,`missing Rover ${row.rover_code} in ${encounter.event_id}`);
   assert.equal(entry.rover_name,row.rover_name,`wrong name in ${encounter.event_id}`);
   assert.ok(entry.espn_id&&entry.fox_id,`incomplete IDs in ${encounter.event_id}`);
  }
 }
});
test('all 356 team mappings have unique ESPN and FOX team IDs',()=>{
 const {q}=load();const teams=Object.values(q.TEAM_MAP);
 assert.equal(new Set(teams.map(t=>t.espn_id)).size,teams.length);
 assert.equal(new Set(teams.map(t=>t.fox_id)).size,teams.length);
});

// Regresión de 54 partidos NCAA suministrados el 2026-11-17.
const november17NewTeams=[["748","Hofstra","2275","5"],["683","Notre Dame","87","61"],["868","Jacksonville State","55","36"],["837","Evansville Aces","339","184"],["760","RIce","242","314"]];
for(const [rover,name,espnId,foxId] of november17NewTeams){
 test(`Nov 17 CBB Rover ${rover} ${name} has verified ESPN and FOX IDs`,()=>{
  const {q}=load();const team=q.getTeamMap(rover);
  assert.ok(team);assert.equal(team.rover_name,name);
  assert.equal(team.espn_id,espnId);assert.equal(team.fox_id,foxId);
 });
}
test('all 54 November 17 CBB encounters have exact Rover identities and full provider mapping',()=>{
 const {q}=load();const fixture=JSON.parse(fs.readFileSync(new URL('data/rover-54-encounters-2026-11-17.json',root),'utf8'));
 assert.equal(fixture.encounters.length,54);
 for(const ev of fixture.encounters){for(const side of ['away','home']){
  const row=ev[side],team=q.getTeamMap(row.rover_code);
  assert.ok(team,`Rover ${row.rover_code} missing in ${ev.event_id}`);
  assert.equal(team.rover_name,row.rover_name,`wrong name in ${ev.event_id}`);
  assert.ok(team.espn_id&&team.fox_id,`missing IDs in ${ev.event_id}`);
 }}
});
test('all CBB mappings have unique ESPN and FOX IDs',()=>{
 const {q}=load();const teams=Object.values(q.TEAM_MAP);
 assert.equal(new Set(teams.map(t=>t.espn_id)).size,teams.length);
 assert.equal(new Set(teams.map(t=>t.fox_id)).size,teams.length);
});

test('Rover 745 Drexel and 798 Pennsylvania use verified distinct ESPN and FOX IDs',()=>{
 const {q}=load();
 const away=q.getTeamMap('745'),home=q.getTeamMap('798');
 assert.ok(away);assert.ok(home);
 assert.equal(away.rover_name,'Drexel');assert.equal(away.espn_id,'2182');assert.equal(away.fox_id,'3');
 assert.equal(home.rover_name,'Pennsylvania');assert.equal(home.espn_id,'219');assert.equal(home.fox_id,'144');
 assert.equal(home.espn_name,'Pennsylvania Quakers');assert.equal(home.fox_name,'Penn Quakers');
 const values=Object.values(q.TEAM_MAP);
 assert.equal(new Set(values.map(t=>t.espn_id)).size,values.length);
 assert.equal(new Set(values.map(t=>t.fox_id)).size,values.length);
});

test('California Baptist uses current Rover 984 with the same ESPN and FOX identity',()=>{
  const {q}=load();const team=q.getTeamMap('984');assert.ok(team,'Missing current Rover code 984');
  assert.equal(team.rover_name,'California Baptist');assert.equal(team.espn_id,'2856');assert.equal(team.fox_id,'648');
  assert.equal(q.getTeamMap('19210'),null);
});
test('real ESPN final normalizes two halves without manufacturing quarters',()=>{
  const {q}=load(); const g=realGame(q);
  assert.equal(g.away.h1,33);assert.equal(g.away.h2,30);assert.equal(g.away.final,63);
  assert.equal(g.home.h1,35);assert.equal(g.home.h2,33);assert.equal(g.home.ot,0);
  assert.equal(q.validateWritableGamePhase(g,'FINAL').ok,true);
});
test('real FOX final agrees with ESPN by IDs and both halves',()=>{
  const {q}=load();const g=realGame(q);const f=foxLink(q,g);
  assert.equal(f.foxEvent.left.h1,33);assert.equal(f.foxEvent.left.h2,30);
  assert.equal(q.verifyFoxResult(g,'FINAL',f).ok,true);
});
test('Rover final writes H1 to Q2, H2 to Q4, total and overtime; zeroes Q1/Q3',()=>{
  const {q}=load();const p=q.buildRoverResultPlan(realGame(q));
  assert.deepEqual(clone(p.scoreFields.map(x=>[x.id,x.value])),[
    ['1195994T1Q2Basq',33],['1195994T1Q4Basq',30],['1195994T1OTBasq',0],['1195994T1TOTBasq',63],['1195994T1Q1Basq',0],['1195994T1Q3Basq',0],
    ['1195994T2Q2Basq',35],['1195994T2Q4Basq',33],['1195994T2OTBasq',0],['1195994T2TOTBasq',68],['1195994T2Q1Basq',0],['1195994T2Q3Basq',0]]);
  assert.deepEqual(clone(p.clearFields),[]);
  assert.equal(p.statusValue,'3');assert.equal(p.editedId,'1195994-Edited');
});
test('halftime writes Q2 plus H1 total, zeroes Q1/Q3 and clears Q4/OT',()=>{
  const {q}=load();const g=halfGame(q);assert.equal(q.isHalftimeGame(g),true);
  assert.equal(q.validateWritableGamePhase(g,'HALFTIME').ok,true);
  const p=q.buildRoverHalftimePlan(g);
  assert.deepEqual(clone(p.scoreFields.map(x=>[x.id,x.value])),[['1195994T1Q2Basq',33],['1195994T1TOTBasq',33],['1195994T1Q1Basq',0],['1195994T1Q3Basq',0],['1195994T2Q2Basq',35],['1195994T2TOTBasq',35],['1195994T2Q1Basq',0],['1195994T2Q3Basq',0]]);
  assert.deepEqual(clone(p.clearFields.map(x=>x.id)),['1195994T1Q4Basq','1195994T1OTBasq','1195994T2Q4Basq','1195994T2OTBasq']);assert.equal(p.statusValue,'2');
  assert.equal(p.clearFields.some(x=>/Q2Basq/.test(x.id)),false);
});
test('H1 recovery during second half uses first-half partial instead of live total',()=>{
  const {q}=load();const g=realGame(q);g.status={normalized:'LIVE',period:2,state:'in',clock:'12:15',detail:'2nd Half'};
  assert.equal(q.isAfterHalftimeCatchUp(g),true);
  const p=q.buildRoverHalftimePlan(g,{retrospective:true});assert.equal(p.scoreFields[1].value,33);
  assert.equal(q.validateWritableGamePhase(g,'HALFTIME_CATCHUP').ok,true);
});
test('final plan remaps reversed home/away by team identity',()=>{
  const {q}=load();const g=realGame(q,{reversed:true});assert.equal(g.pairOrder,'REVERSED');
  const p=q.buildRoverResultPlan(g);assert.equal(p.scoreFields[0].value,35);assert.equal(p.scoreFields[3].value,68);
  assert.equal(q.verifyFoxResult(g,'FINAL',foxLink(q,g)).ok,true);
});
test('first-half zero remains a real zero',()=>{
  const {q}=load();const t=team(q,[0,30]);assert.equal(q.firstHalfTotal(t),0);
});
test('overtimes start at period 3 and aggregate without replacing H2',()=>{
  const {q}=load();const t=team(q,[35,33,8,5],{normalized:'FINAL',period:4});
  assert.equal(t.h2,33);assert.equal(t.ot,13);assert.equal(t.final,81);
  assert.deepEqual(clone(t.otPeriods.map(x=>[x.period,x.value])),[[3,8],[4,5]]);
});
test('missing overtime in a final-OT status is not converted to zero',()=>{
  const {q}=load();const t=team(q,[35,33],{normalized:'FINAL',period:3,detail:'Final/OT'});
  assert.equal(t.ot,'');
});
test('missing half and null line do not become zero',()=>{
  const {q}=load();const g=realGame(q);g.away.h2='';assert.equal(q.validateWritableGamePhase(g,'FINAL').ok,false);
  const t=q.normalizeTeam({team:{id:'150'},score:'35',linescores:[{value:null}]},{normalized:'FINAL',period:2});
  assert.equal(t.h1,'');assert.equal(t.ot,'');
});
test('inconsistent ESPN final blocks writing',()=>{
  const {q}=load();const g=realGame(q);g.home.final=69;assert.equal(q.validateWritableGamePhase(g,'FINAL').reason,'INCONSISTENT_ESPN_SCORE');
});
test('FOX different half or total blocks filling',()=>{
  const {q}=load();const g=realGame(q);const f=foxLink(q,g);f.foxEvent.left.h1=34;
  assert.equal(q.verifyFoxResult(g,'FINAL',f).ok,false);
});
test('FOX date mismatch blocks filling',()=>{
  const {q}=load();const g=realGame(q);const f=foxLink(q,g);f.foxEvent.date='2026-02-22';
  assert.equal(q.verifyFoxResult(g,'FINAL',f).reason,'FOX_DATE_MISMATCH');
});
test('FOX wrong pair blocks filling',()=>{
  const {q}=load();const g=realGame(q);const f=foxLink(q,g);f.foxEvent.left.foxTeamId='99999';
  assert.equal(q.verifyFoxResult(g,'FINAL',f).ok,false);
});
test('FOX still live cannot confirm final',()=>{
  const {q}=load();const g=realGame(q);const f=foxLink(q,g);f.foxEvent.status={normalized:'LIVE',period:2};
  assert.equal(q.verifyFoxResult(g,'FINAL',f).reason,'FOX_PHASE_NOT_CONFIRMED');
});
test('FOX halftime confirms only H1 even with precreated H2=0',()=>{
  const {q}=load();const g=halfGame(q);const f=foxLink(q,g);
  f.foxEvent.status={normalized:'HALFTIME',period:1};f.foxEvent.left.h2=0;f.foxEvent.right.h2=0;
  assert.equal(q.verifyFoxResult(g,'HALFTIME',f).ok,true);
});
test('FOX delayed in first half cannot confirm H1',()=>{
  const {q}=load();const g=halfGame(q);const f=foxLink(q,g);f.foxEvent.status={normalized:'DELAYED',period:1};
  assert.equal(q.verifyFoxResult(g,'HALFTIME',f).ok,false);
});
test('cancelled ESPN with completed=true is not final',()=>{
  const {q}=load();assert.equal(q.statusInfoFromCompetition({status:{type:{completed:true,state:'post',name:'STATUS_CANCELED',description:'Canceled'}}}).normalized,'CANCELED');
});
for(const status of ['CANCELED','POSTPONED','SUSPENDED']){
  test(`FOX ${status} takes priority over eventStatus=3`,()=>{
    const {q}=load();assert.notEqual(q.normalizeFoxStatus({header:{statusLine:status,eventStatus:3}}).normalized,'FINAL');
  });
}
test('only period 1 zero clock is a halftime fallback',()=>{
  const {q}=load();const g=halfGame(q,{period:1,clock:'0:00',detail:'End of 1st Half'});g.status.name='STATUS_IN_PROGRESS';
  assert.equal(q.isHalftimeGame(g),true);g.status.period=2;g.status.detail='End of 2nd Half';assert.equal(q.isHalftimeGame(g),false);
});
test('UI labels halves and multiple overtime correctly',()=>{
  const {q}=load();assert.equal(q.periodLabel({status:{period:1}}),'H1');assert.equal(q.periodLabel({status:{period:2}}),'H2');assert.equal(q.periodLabel({status:{period:4}}),'2OT');
  const g=realGame(q);g.status={normalized:'LIVE',period:2,clock:'18:00'};assert.match(q.buildGameProgressNotice(g).text,/H1 33-35.*H2/);
});
test('FOX basketball team URI works in schedule matching',()=>{
  const {q}=load();const r=q.findFoxScheduleMatches({entityLink:{webUrl:'/college-basketball/michigan-vs-duke-feb-21-2026-game-boxscore-261211',layout:{tokens:{id:'261211',eventUri:'basketball/cbk/events/261211',homeUri:'basketball/cbk/teams/23',awayUri:'basketball/cbk/teams/87'}}}},'87','23','2026-02-21');assert.equal(r.size,1);
});
for(const [date,espnSeason,foxSeason] of [['2026-11-02','2027','2026'],['2027-01-02','2027','2026'],['2027-04-05','2027','2026']]){
  test(`season years differ correctly for ${date}`,()=>{const {q}=load();assert.equal(q.season(date),espnSeason);assert.equal(q.foxSeasonFromDate(date),foxSeason);});
}
test('New York date conversion respects winter and daylight time',()=>{
  const {q}=load();assert.equal(q.easternDateFromEspnDate('2026-11-03T04:30:00Z'),'2026-11-02');assert.equal(q.easternDateFromEspnDate('2026-07-02T04:30:00Z'),'2026-07-02');
});
test('request builders use basketball endpoints and groups=50',async()=>{
  const requests=[];const {q}=load({GM:{xmlHttpRequest:async o=>{requests.push(o);return {status:200,responseText:'{"events":[]}'}}}});
  await q.fetchGameSummary('401817238');await q.fetchFoxEvent('261211');await q.fetchTeamSchedule('150','2027');await q.fetchScoreboardVariant('2026-11-02',{key:'NCAAM',group:'50'});
  assert.match(requests[0].url,/sports\/basketball\/mens-college-basketball\/summary/);
  assert.match(requests[1].url,/bifrost\/v1\/cbk\/event\/261211\/data/);
  assert.match(requests[2].url,/mens-college-basketball\/teams\/150\/schedule\?season=2027/);
  assert.equal(new URL(requests[3].url).searchParams.get('groups'),'50');
  assert.ok(requests.every(x=>x.method==='GET'));
});

test('second-half scoreboard promotes the active link as a writable H1 candidate',()=>{
  const {q}=load();const comp=clone(espn.header.competitions[0]);
  comp.status={period:2,type:{state:'in',name:'STATUS_IN_PROGRESS'}};
  const e=q.parseEspnEvent({id:'401817238',date:'2026-02-21T23:30:00Z',competitions:[comp]},'NCAAM');
  assert.equal(e.writableHint,true);
});

test('real FOX live status 2ND recognizes the second half without a HALF suffix',()=>{
  const {q}=load();const raw=JSON.parse(fs.readFileSync(new URL('tests/fixtures/fox-live.json',root),'utf8'));
  const status=q.normalizeFoxStatus(raw);assert.equal(status.normalized,'LIVE');assert.equal(status.period,2);
});

test('missing ESPN summary date blocks a result even if FOX date matches Rover',()=>{
  const {q}=load();const g=realGame(q);g.event.date='';g.event.easternDate='';
  assert.equal(q.verifyFoxResult(g,'FINAL',foxLink(q,g)).ok,false);
});
for(const state of ['CANCELED','POSTPONED','SUSPENDED'])test(`ESPN STATUS_${state} alone cannot be mistaken for Final`,()=>{
  const {q}=load();const status=q.statusInfoFromCompetition({status:{type:{name:`STATUS_${state}`,completed:true,state:'post'}}});
  assert.equal(status.normalized,state);
});

function overtimeSources(q,{aggregate=false,different=false}={}) {
  const game=realGame(q);
  game.away=team(q,[33,30,8,5],{normalized:'FINAL',period:4});game.away.teamId='130';
  game.home=team(q,[35,28,7,3],{normalized:'FINAL',period:4});game.home.teamId='150';
  const raw=clone(fox);raw.header.statusLine='FINAL/2OT';
  const labels=aggregate?['','1','2','OT','T']:['','1','2','OT','2OT','T'];
  raw.linescore.headers=[{columns:labels.map((text,index)=>({text,index}))}];
  raw.linescore.rows=(aggregate?[['MICH',33,30,13,76],['DUKE',35,28,10,73]]
    :[['MICH',33,30,different?9:8,different?4:5,76],['DUKE',35,28,7,3,73]])
    .map(row=>({columns:row.map((text,index)=>({text:String(text),index}))}));
  return {game,link:foxLink(q,game,raw)};
}
test('matching 2OT sources accept detailed periods and write OT sum to Rover',()=>{
  const {q}=load();const {game,link}=overtimeSources(q);
  assert.equal(q.validateWritableGamePhase(game,'FINAL').ok,true);
  assert.equal(q.verifyFoxResult(game,'FINAL',link).ok,true);
  assert.equal(q.buildRoverResultPlan(game).scoreFields[2].value,13);
});
test('FOX aggregated OT may match ESPN two overtime periods',()=>{
  const {q}=load();const {game,link}=overtimeSources(q,{aggregate:true});assert.equal(q.verifyFoxResult(game,'FINAL',link).ok,true);
});
test('different individual OT periods block even with the same total',()=>{
  const {q}=load();const {game,link}=overtimeSources(q,{different:true});assert.equal(q.verifyFoxResult(game,'FINAL',link).ok,false);
});
test('missing FOX OT cell is incomplete rather than a zero',()=>{
  const {q}=load();const {game,link}=overtimeSources(q);
  const raw=clone(link.foxEvent.raw);raw.linescore.rows[0].columns[3].text='';
  assert.equal(q.verifyFoxResult(game,'FINAL',foxLink(q,game,raw)).reason,'FOX_PERIODS_INCOMPLETE');
});

export {load, realGame, foxLink, clone, halfGame};

 
// Reproduction of the normalized diagnostics supplied for Samford / Georgia Tech.
function samford(q) {
  const game=q.normalizeGameSummary({header:{competitions:[{date:'2026-11-25T00:00Z',
    status:{period:0,type:{name:'STATUS_FINAL',state:'post',completed:true}},
    competitors:[{homeAway:'away',team:{id:'2535'},score:'92'},
      {homeAway:'home',team:{id:'59'},score:'81'}]}]}},
    {espnEventId:'401920309',rover:{roverEventId:'1229125',date:'2026-11-24',away:{roverCode:'905'},home:{roverCode:'644'}}});
  const team=(foxTeamId,h1,h2,final)=>({foxTeamId,h1,h2,ot:0,otPeriods:[],final});
  return {game,foxLink:{ok:true,ids:{away:'38',home:'25'},foxEvent:{foxEventId:'267332',
    date:'2026-11-24',status:{normalized:'FINAL',period:2},left:team('38',44,48,92),right:team('25',34,47,81)}}};
}
test('Samford final: recover missing splits by team ID, preserve raw ESPN and build correct Rover plan',()=>{
  const {q}=load(),{game,foxLink}=samford(q);
  assert.equal(q.validateWritableGamePhase(game,'FINAL').reason,'INCOMPLETE_ESPN_SCORE');
  const result=q.recoverFinalSplitsFromFox(game,foxLink);
  assert.equal(result.ok,true);assert.equal(result.game.scoreSource,'FOX_FALLBACK');
  assert.equal(result.recovered.length,6);assert.equal(game.away.h1,'');
  assert.equal(result.game.away.linescoresRaw.length,0);
  const plan=q.buildRoverResultPlan(result.game);
  const val=Object.fromEntries(plan.scoreFields.map(x=>[x.id,x.value]));
  assert.equal(val['1229125T1Q2Basq'],44);assert.equal(val['1229125T1Q4Basq'],48);
  assert.equal(val['1229125T2Q2Basq'],34);assert.equal(val['1229125T2Q4Basq'],47);
  assert.equal(plan.statusValue,'3');
  assert.equal(q.buildSourcesNotice({game:result.game,result:{reason:'APPLIED'}}).text,'Final · Parciales FOX');
});
for(const [label,mutate] of [
  ['total differs',(g,f)=>g.away.final=93],
  ['missing ESPN total',(g,f)=>g.away.final=''],
  ['FOX missing half',(g,f)=>f.foxEvent.left.h1=null],
  ['FOX inconsistent total',(g,f)=>f.foxEvent.left.h1=45],
  ['ESPN known half contradicts FOX',(g,f)=>g.away.h1=43],
  ['ESPN zero contradicts FOX',(g,f)=>g.away.h1=0],
  ['malformed raw ESPN value',(g,f)=>g.away.linescoresRaw=[{displayValue:'bad'}]],
  ['conflicting raw ESPN duplicate',(g,f)=>g.away.linescoresRaw=[{period:1,value:43},{period:1,value:44}]],
  ['FOX live',(g,f)=>f.foxEvent.status.normalized='LIVE'],
  ['ESPN live',(g,f)=>g.status.normalized='LIVE'],
  ['different date',(g,f)=>f.foxEvent.date='2026-11-25'],
  ['wrong FOX mapping',(g,f)=>f.ids.away='25'],
  ['OT status mismatch',(g,f)=>g.status.period=3],
  ['FOX OT without breakdown',(g,f)=>{f.foxEvent.status.period=3;f.foxEvent.left.h2=43;f.foxEvent.left.ot=5;}]
])test('final FOX fallback rejects '+label,()=>{
  const {q}=load(),{game,foxLink}=samford(q);mutate(game,foxLink);
  assert.equal(q.recoverFinalSplitsFromFox(game,foxLink).ok,false);
});
test('FOX fallback preserves a known matching ESPN half and handles reversed FOX order',()=>{
  const {q}=load(),{game,foxLink}=samford(q);
  game.away.h1=44;game.away.linescoresRaw=[{displayValue:'44'}];
  [foxLink.foxEvent.left,foxLink.foxEvent.right]=[foxLink.foxEvent.right,foxLink.foxEvent.left];
  const result=q.recoverFinalSplitsFromFox(game,foxLink);
  assert.equal(result.ok,true);assert.equal(result.recovered.length,5);
  assert.equal(result.game.away.h1,44);assert.equal(result.game.home.h2,47);
});

test('FINAL fallback supports coherent overtime and rejects inconsistent period structure',()=>{
  const {q}=load(),{game,foxLink}=samford(q);
  game.status.period=3;foxLink.foxEvent.status.period=3;
  for(const team of [foxLink.foxEvent.left,foxLink.foxEvent.right]){
    team.h2-=5;team.ot=5;team.otPeriods=[{period:3,value:5}];
  }
  const result=q.recoverFinalSplitsFromFox(game,foxLink);
  assert.equal(result.ok,true);assert.equal(result.game.away.ot,5);
  foxLink.foxEvent.right.otPeriods=[{period:4,value:5}];
  assert.equal(q.recoverFinalSplitsFromFox(game,foxLink).ok,false);
});

test('2026-12-05 Holy Cross / Stonehill Rover SN 1244543 uses verified IDs',()=>{
  const {q}=load();
  assert.equal(q.getTeamMap('889').espn_id,'107');
  assert.equal(q.getTeamMap('889').fox_id,'233');
  assert.equal(q.getTeamMap('164').espn_id,'284');
  assert.equal(q.getTeamMap('164').fox_id,'904');
  const game=q.normalizeGameSummary({header:{competitions:[{
    date:'2026-12-05T18:00Z',status:{period:3,type:{name:'STATUS_FINAL',state:'post',completed:true}},
    competitors:[{homeAway:'away',team:{id:'107'},score:'68',linescores:[25,37,6].map(value=>({value}))},
      {homeAway:'home',team:{id:'284'},score:'70',linescores:[24,38,8].map(value=>({value}))}]
  }]}},{espnEventId:'401919852',rover:{roverEventId:'1244543',date:'2026-12-05',away:{roverCode:'889'},home:{roverCode:'164'}}});
  assert.equal(game.pairMatchesRover,true);
  assert.equal(q.validateWritableGamePhase(game,'FINAL').ok,true);
  const foxLink={ok:true,ids:{away:'233',home:'904'},foxEvent:{foxEventId:'269676',date:'2026-12-05',status:{normalized:'FINAL',period:3},
    left:{foxTeamId:'233',h1:25,h2:37,ot:6,final:68},right:{foxTeamId:'904',h1:24,h2:38,ot:8,final:70}}};
  assert.equal(q.verifyFoxResult(game,'FINAL',foxLink).ok,true);
  const plan=q.buildRoverResultPlan(game);
  const v=Object.fromEntries(plan.scoreFields.map(x=>[x.id,x.value]));
  assert.equal(v['1244543T1Q2Basq'],25);assert.equal(v['1244543T1Q4Basq'],37);assert.equal(v['1244543T1OTBasq'],6);
  assert.equal(v['1244543T2Q2Basq'],24);assert.equal(v['1244543T2Q4Basq'],38);assert.equal(v['1244543T2OTBasq'],8);
  assert.equal(plan.statusValue,'3');
});
