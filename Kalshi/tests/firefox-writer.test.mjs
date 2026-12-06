import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {firefox} from 'playwright';
async function setup(t,{rv2=false,phase='FINAL',mismatch=false,missing=false,reversed=false,alreadyFinal=false,lag=false,emptyPbp=false,holdInitial=false,editorDelayed=false,timeValid=true,polling=true,identityDelayed=false}={}){
 const source=await readFile(new URL('../dist/Kalshi.user.js',import.meta.url),'utf8');
 const master=JSON.parse(await readFile(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'));
 const a=master.teams['691'],h=master.teams['277'],id='401929280',fid='270567',kid='bc7ac172-8b8f-5586-a9ad-4bdbca6b8abb',time='2026-12-06T00:30:00Z';
 const e={id,date:time,status:{period:2,type:{name:'STATUS_FINAL',state:'post',completed:true}},competitions:[{competitors:[{homeAway:'away',team:{id:a.espn_id},score:'74',linescores:[{period:1,value:35},{period:2,value:39}]},{homeAway:'home',team:{id:h.espn_id},score:'68',linescores:[{period:1,value:30},{period:2,value:38}]}]}]};
 e.competitions[0].timeValid=timeValid;
 const f={header:{id:fid,eventStatus:3,statusLine:'FINAL',leftTeam:{uri:'basketball/cbk/teams/'+a.fox_id,name:'VILL',score:74},rightTeam:{uri:'basketball/cbk/teams/'+h.fox_id,name:'JOES',score:68}},linescore:{headers:[{columns:[{index:0},{index:1,text:'1'},{index:2,text:'2'},{index:3,text:'T'}]}],rows:[{columns:['VILL','35','39','74'].map((text,index)=>({index,text}))},{columns:['JOES','30','38','68'].map((text,index)=>({index,text}))}]}};
 const k={id:kid,type:'basketball_game',start_date:time,details:{league:'NCAAMB',main_game_event_ticker:'KXNCAAMBGAME-26DEC05JOESVILL',away_team_id:h.kalshi_id,home_team_id:a.kalshi_id}};
 const l={type:'basketball_game',milestone_id:kid,details:{status:'closed',period:2,away_points:68,home_points:74,period_remaining_time:'0:00'}};
 const p={pbp:{periods:[{period_number:1,period_type:'half',events:[{sequence:1,clock:'0:00',away_points:30,home_points:35}]},{period_number:2,period_type:'half',events:[{sequence:2,clock:'0:00',away_points:68,home_points:74}]}]}};
 const fox={sectionList:[{id:'20261205',events:[{league:'MCBB',eventTime:time,entityLink:{layout:{tokens:{id:fid,eventUri:'basketball/cbk/events/'+fid,awayUri:'basketball/cbk/teams/'+a.fox_id,homeUri:'basketball/cbk/teams/'+h.fox_id}}}}]}]};

 if(phase==='H1'){
  e.status={period:1,type:{name:'STATUS_HALFTIME',state:'in',completed:false}};
  for(const c of e.competitions[0].competitors){c.score=String(c.linescores[0].value);c.linescores=c.linescores.slice(0,1);}
  f.header.eventStatus=1;f.header.statusLine='HALFTIME';f.header.leftTeam.score=35;f.header.rightTeam.score=30;
  for(const row of f.linescore.rows){row.columns[2].text='';row.columns[3].text=row.columns[1].text;}
  l.details.status='halftime';l.details.period=1;l.details.away_points=30;l.details.home_points=35;p.pbp.periods=p.pbp.periods.slice(0,1);
 }
 if(phase==='PRE'||phase==='POSTPONED'){
  const postponed=phase==='POSTPONED';
  e.status={period:0,type:{name:postponed?'STATUS_POSTPONED':'STATUS_SCHEDULED',state:'pre',completed:false}};
  f.header.eventStatus=0;f.header.statusLine=postponed?'POSTPONED':'SCHEDULED';
  l.details.status=postponed?'postponed':'scheduled';l.details.period=0;p.pbp.periods=[];
 }
 if(mismatch)l.details.home_points+=1;
 if(lag)l.details.status='inprogress';
 if(emptyPbp)p.pbp.periods=[];
 const browser=await firefox.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({timezoneId:'America/Santo_Domingo'}),errors=[],openings=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',message=>{
  const prefix='[Kalshi] Apertura ';
  if(message.text().startsWith(prefix))openings.push(JSON.parse(message.text().slice(prefix.length)));
 });
 const filters='<select id="'+(rv2?'rv2_categoria':'categoria')+'"><option>BASKETBALL</option><option>FOOTBALL</option></select><label for="league">LEAGUE</label><span '+(rv2?'id="rv2_ligaC"':'')+'><select id="league"><option>CBB</option><option>NBA</option></select></span><input id="'+(rv2?'rv2_fecha':'fecha')+'" name="fecha" value="2026-12-05"><button id="rv2_searchBtn">Search</button>';
 const names=rv2?['Villanova','Saint Josephs']:['691 Villanova','277 Saint Josephs'];if(reversed)names.reverse();
 const list='<table id="'+(rv2?'rv2_listContainer':'tablaEventos')+'"><tr '+(rv2?'id="rv2-row-100" class="rv2-event-row'+(identityDelayed?'':' rv2-selected')+'"':'tkt="100"')+'><td>100</td><td>'+names[0]+'</td><td>'+names[1]+'</td><td>05/12/2026</td></tr></table>';
 const inputs=['T1','T2'].flatMap(side=>['Q1','Q2','Q3','Q4','OT','TOT'].map(q=>'<input id="100'+side+q+'Basq" value="9">')).join('');
 const editor='<form id="form"><div id="'+(rv2?'rv2_editor':'resEditContainer')+'"><input type="hidden" name="evento[]" value="100"><input type="hidden" id="100-Edited" value="0"><table><tr><td>'+inputs+'<select id="100-Estado">'+['0','1','2','3','4'].map(v=>'<option value="'+v+'" '+(v===(alreadyFinal?'3':'0')?'selected':'')+'>'+v+'</option>').join('')+'</select></td></tr></table></div></form>';
 await page.setContent(filters+list+(editorDelayed?'':editor));
 if(missing)await page.locator('[id="100T2Q4Basq"]').evaluate(e=>e.remove());
 await page.evaluate(({e,f,k,l,p,fox,rv2,holdInitial,polling,identityDelayed})=>{
  const realNow=Date.now;
  window.advanceClock=ms=>{Date.now=()=>realNow()+ms;};
  if(!polling)window.setInterval=()=>0;
  if(rv2){window._rv2_currentEvento=identityDelayed?'':'100';window.unsafeWindow=window;}
  window.requests=[];window.submitEvents=0;window.fieldEvents=[];window.hold=holdInitial;window.pending=[];
  document.addEventListener('submit',ev=>{ev.preventDefault();window.submitEvents++;});
  for(const type of ['input','change'])document.addEventListener(type,ev=>window.fieldEvents.push([ev.target.id,type]));
  window.GM_xmlhttpRequest=o=>{window.requests.push(o.method);window.requestDetails??=[];window.requestDetails.push({url:o.url,nocache:o.nocache});const u=o.url;const data=u.includes('scoreboard?')?{events:[e]}:u.includes('/summary?')?{header:{id:e.id,league:{id:'41'},competitions:[{...e.competitions[0],id:e.id,date:e.date,status:e.status}]}}:u.includes('scores-segment')?fox:u.includes('/milestones?')?{milestones:[k]}:u.includes('/batch?')?{live_datas:[l]}:u.includes('/game_stats')?p:f;const deliver=()=>o.onload({status:200,responseText:JSON.stringify(data),finalUrl:u});if(window.hold)window.pending.push(deliver);else queueMicrotask(deliver);};
 },{e,f,k,l,p,fox,rv2,holdInitial,polling,identityDelayed});
 await page.addScriptTag({content:source});
 const root=page.locator('#rs-kalshi-cbb-ui');
 const ready=()=>page.waitForFunction(()=>{const el=document.querySelector('#rs-kalshi-cbb-ui .rs-cbb-refresh');const bar=document.querySelector('#rs-kalshi-cbb-ui');return el&&!el.disabled&&bar?.getAttribute('aria-busy')==='false';});
 if(!editorDelayed){
  await root.locator('.rs-cbb-refresh').waitFor();
  if(!holdInitial)await ready();
 }
 const openEditor=(lateIdentity=false)=>page.evaluate(({html,lateIdentity})=>{
  if(lateIdentity){
   html=html.replace('type="hidden" name="evento[]" value="100"','type="text" hidden name="evento[]" value=""');
  }
  document.body.insertAdjacentHTML('beforeend',html);
 },{html:editor,lateIdentity});
 const values=()=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('[id^="100"]')].filter(e=>'value'in e).map(e=>[e.id,e.value])));
 const update=async()=>{await root.locator('.rs-cbb-refresh').click();await page.waitForFunction(()=>!document.querySelector('#rs-kalshi-cbb-ui .rs-cbb-refresh')?.disabled);};
 return {page,root,errors,values,update,ready,openEditor,openings};
}
for(const rv2 of [false,true])test('Firefox '+(rv2?'RV2':'classic')+' explicit final fill, original field mapping and no submission',async t=>{
 const {page,values,update,errors}=await setup(t,{rv2,reversed:rv2});
 const before=await values();assert.equal(before['100T1Q2Basq'],'9');assert.equal(before['100-Edited'],'0');
 await update();const v=await values();
 assert.equal(v['100T1Q2Basq'],rv2?'30':'35');assert.equal(v['100T1Q4Basq'],rv2?'38':'39');assert.equal(v['100T2TOTBasq'],rv2?'74':'68');
 for(const side of ['T1','T2'])for(const q of ['Q1','Q3','OT'])assert.equal(v['100'+side+q+'Basq'],'0');
 assert.equal(v['100-Estado'],'3');assert.equal(v['100-Edited'],'1');
 assert.equal(await page.evaluate(()=>window.submitEvents),0);assert.ok(await page.evaluate(()=>window.requests.every(x=>x==='GET')));assert.ok(await page.evaluate(()=>window.fieldEvents.some(x=>x[0]==='100T1Q2Basq'&&x[1]==='change')));assert.deepEqual(errors,[]);
});
test('Firefox H1 fills only Q2 and current total and clears future fields',async t=>{
 const {values,update}=await setup(t,{phase:'H1'});await update();const v=await values();assert.equal(v['100-Estado'],'2');assert.equal(v['100T1TOTBasq'],'35');assert.equal(v['100T2Q2Basq'],'30');assert.equal(v['100T1Q4Basq'],'');assert.equal(v['100T2OTBasq'],'');
});
for(const opts of [{mismatch:true},{missing:true},{phase:'H1',alreadyFinal:true},{lag:true}])test('Firefox blocks writes: '+JSON.stringify(opts),async t=>{
 const {values,update}=await setup(t,opts);const before=await values();await update();assert.deepEqual(await values(),before);
});
test('Firefox missing Kalshi PBP permits double partials when triple FT confirmed',async t=>{const {values,update}=await setup(t,{emptyPbp:true});await update();assert.equal((await values())['100-Estado'],'3');});
test('Firefox delayed response after filter change does not fill stale editor',async t=>{
 const {page,root,values}=await setup(t);const before=await values();await page.evaluate(()=>{window.advanceClock(6_000);window.hold=true;});await root.locator('.rs-cbb-refresh').click();await page.waitForFunction(()=>window.pending.length===4);await page.selectOption('#league','NBA');await root.waitFor({state:'detached'});await page.evaluate(()=>{window.hold=false;window.pending.splice(0).forEach(fn=>fn());});await page.waitForTimeout(300);assert.deepEqual(await values(),before);
});

test('Firefox expired preparation triggers four fresh direct requests with no new schedule queries',async t=>{
 const {page,update}=await setup(t);
 const before=await page.evaluate(()=>{window.advanceClock(6_000);return window.requestDetails.length;});
 await update();
 const after=await page.evaluate(n=>window.requestDetails.slice(n),before);
 assert.equal(after.length,4);assert.ok(after.every(x=>x.nocache===true));
 assert.ok(after.some(x=>x.url.includes('/summary?')));
 assert.ok(!after.some(x=>/scoreboard\?|scores-segment|\/milestones\?/.test(x.url)));
});

test('Firefox compact animated spinner replaces linking, preview and refresh text',async t=>{
 const {page,root,values}=await setup(t,{holdInitial:true});
 await page.emulateMedia({reducedMotion:'no-preference'});
 const spinner=root.locator('.rs-cbb-spinner'),badge=root.locator('[data-role="result-notice"]');
 await spinner.waitFor({state:'visible'});
 assert.equal(await badge.getAttribute('aria-label'),'Vinculando evento');
 assert.equal(await badge.textContent(),'');
 assert.equal(await spinner.evaluate(e=>getComputedStyle(e).animationName),'rs-kalshi-spin');
 assert.equal(await root.getAttribute('aria-busy'),'true');
 assert.equal(await root.locator('.rs-cbb-refresh').isDisabled(),true);
 await page.evaluate(()=>window.pending.splice(0).forEach(fn=>fn()));
 await page.waitForFunction(()=>document.querySelector('#rs-kalshi-cbb-ui [data-role="result-notice"]')?.getAttribute('aria-label')==='Consultando marcadores');
 assert.equal(await badge.textContent(),'');
 assert.equal(await root.locator('.rs-cbb-refresh').isDisabled(),false);
 await page.waitForFunction(()=>window.pending.length===4);
 await page.evaluate(()=>{window.hold=false;window.pending.splice(0).forEach(fn=>fn());});
 await badge.filter({hasText:'Final 74-68'}).waitFor();
 assert.equal(await spinner.count(),0);
 assert.equal(await root.getAttribute('aria-busy'),'false');
 const before=await values();
 await page.evaluate(()=>{window.advanceClock(6_000);window.hold=true;});
 await root.locator('.rs-cbb-refresh').click();
 await spinner.waitFor({state:'visible'});
 assert.equal(await badge.getAttribute('aria-label'),'Actualizando resultado');
 assert.equal(await badge.textContent(),'');
 assert.equal(await root.locator('.rs-cbb-refresh').isDisabled(),true);
 assert.deepEqual(await values(),before);
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await spinner.evaluate(e=>getComputedStyle(e).animationName),'none');
 await page.waitForFunction(()=>window.pending.length===4);
 await page.evaluate(()=>{window.hold=false;window.pending.splice(0).forEach(fn=>fn());});
 await badge.filter({hasText:'Final 74-68'}).waitFor();
 assert.equal(await spinner.count(),0);
 assert.equal(await root.getAttribute('aria-busy'),'false');
 assert.equal((await values())['100-Estado'],'3');
});

test('Firefox applies a recent verified final without new network calls or remounting the controls',async t=>{
 const {page,root,values,update}=await setup(t);
 const before=await page.evaluate(()=>{
  window.originalRefresh=document.querySelector('#rs-kalshi-cbb-ui .rs-cbb-refresh');
  return window.requestDetails.length;
 });
 await update();
 assert.equal((await values())['100-Estado'],'3');
 assert.equal(await page.evaluate(()=>window.requestDetails.length),before);
 assert.equal(await root.locator('.rs-cbb-refresh').evaluate(el=>el===window.originalRefresh),true);
 assert.equal(await page.evaluate(()=>window.submitEvents),0);
 await update();
 assert.equal(await page.evaluate(()=>window.requestDetails.length),before+4);
});

test('Firefox mounts when Rover inserts the editor and shares its pending verification without polling',async t=>{
 const {page,root,values,openEditor}=await setup(t,{editorDelayed:true,polling:false});
 await page.waitForFunction(()=>window.requestDetails?.length===3);
 await page.evaluate(()=>{window.hold=true;});
 await page.locator('tr[tkt="100"]').click();
 await page.waitForFunction(()=>window.pending.length===4);
 assert.equal(await root.count(),0);
 await openEditor();
 await root.locator('.rs-cbb-spinner').waitFor({state:'visible'});
 const button=root.locator('.rs-cbb-refresh');
 await button.click();
 await page.waitForFunction(()=>document.querySelector('#rs-kalshi-cbb-ui .rs-cbb-refresh')?.disabled);
 assert.equal((await values())['100-Estado'],'0');
 const requests=await page.evaluate(()=>window.requestDetails.slice(3));
 assert.equal(requests.length,4);
 assert.ok(requests.every(request=>request.nocache===true));
 await page.evaluate(()=>{window.hold=false;window.pending.splice(0).forEach(fn=>fn());});
 await page.waitForFunction(()=>document.getElementById('100-Estado')?.value==='3');
 assert.equal(await page.evaluate(()=>window.requestDetails.length),7);
});

test('Firefox shows a disabled bar before identity arrives through a direct input property',async t=>{
 const {page,root,values,openEditor,openings}=await setup(t,{editorDelayed:true,polling:false});
 await page.locator('tr[tkt="100"]').click();
 await openEditor(true);
 const badge=root.locator('[data-role="result-notice"]');
 const button=root.locator('.rs-cbb-refresh');
 await badge.waitFor({state:'visible',timeout:1500});
 assert.equal(await badge.getAttribute('aria-label'),'Vinculando evento');
 assert.equal(await button.isDisabled(),true);
 assert.equal(await page.evaluate(()=>{
  const identity=document.querySelector('input[name="evento[]"]');
  identity.value='100';
  return identity.getAttribute('value');
 }),'');
 await badge.filter({hasText:'Final 74-68'}).waitFor({timeout:1500});
 assert.equal(await button.isEnabled(),true);
 assert.equal((await values())['100-Estado'],'0');
 assert.equal(openings[0].evento,'100');
 const version=(await readFile(new URL('../VERSION',import.meta.url),'utf8')).trim();
 assert.equal(openings[0].version,version);
 assert.equal(openings[0].confirmacion_identidad,'fotograma');
 assert.ok(openings[0].clic_barra_ms<=openings[0].clic_identidad_ms);
});

test('Firefox RV2 shows the bar while editor identity is still being confirmed',async t=>{
 const {page,root,values}=await setup(t,{rv2:true,polling:false,identityDelayed:true,holdInitial:true});
 const badge=root.locator('[data-role="result-notice"]');
 const button=root.locator('.rs-cbb-refresh');
 assert.equal(await badge.getAttribute('aria-label'),'Vinculando evento');
 assert.equal(await button.isDisabled(),true);
 assert.equal((await values())['100-Estado'],'0');

 await page.evaluate(()=>{
  window.hold=false;
  window.pending.splice(0).forEach(fn=>fn());
  window._rv2_currentEvento='100';
  document.getElementById('rv2-row-100').classList.add('rv2-selected');
 });
 await badge.filter({hasText:'Final 74-68'}).waitFor();
 assert.equal(await button.isEnabled(),true);
 assert.equal((await values())['100-Estado'],'0');
});

for(const [options,label] of [
 [{phase:'PRE'},/^Inicio 7:30.*ET$/],
 [{phase:'PRE',timeValid:false},/^Hora de inicio por confirmar$/],
 [{phase:'POSTPONED'},/^Estado sin confirmar$/]
])test('Firefox scheduled start display '+JSON.stringify(options),async t=>{
 const {root,values,update}=await setup(t,options);
 const badge=root.locator('[data-role="result-notice"]');
 await badge.filter({hasText:label}).waitFor();
 const before=await values();
 await update();
 assert.deepEqual(await values(),before);
});
