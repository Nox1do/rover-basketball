import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {firefox} from 'playwright';
async function setup(t,{rv2=false,phase='FINAL',mismatch=false,missing=false,reversed=false,alreadyFinal=false,lag=false,emptyPbp=false,holdInitial=false,editorDelayed=false,timeValid=true,polling=true,identityDelayed=false,saved=null,foxRightSecondHalf=null,livePhase=null,omitEspnClock=false,kalshiHalfBoundary=null,kalshiFinalPending=false,foxFinalPending=false,settlementEvents=[],foxHalftimeStatus='HALFTIME'}={}){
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
  f.header.eventStatus=1;f.header.statusLine=foxHalftimeStatus;f.header.leftTeam.score=35;f.header.rightTeam.score=30;
  for(const row of f.linescore.rows){row.columns[2].text='';row.columns[3].text=row.columns[1].text;}
  l.details.status='halftime';l.details.period=1;l.details.away_points=30;l.details.home_points=35;p.pbp.periods=p.pbp.periods.slice(0,1);
 }
 if(phase==='PRE'||phase==='POSTPONED'){
  const postponed=phase==='POSTPONED';
  e.status={period:0,type:{name:postponed?'STATUS_POSTPONED':'STATUS_SCHEDULED',state:'pre',completed:false}};
  f.header.eventStatus=0;f.header.statusLine=postponed?'POSTPONED':'SCHEDULED';
  l.details.status=postponed?'postponed':'scheduled';l.details.period=0;p.pbp.periods=[];
 }
 if(livePhase){
  const {period,clock,score}=livePhase;
  const halftime=phase==='H1';
  e.status={period,displayClock:omitEspnClock?undefined:clock,type:{name:halftime?'STATUS_HALFTIME':'STATUS_IN_PROGRESS',state:'in',completed:false}};
  f.header.eventStatus=1;
  f.header.statusLine=halftime?'HALFTIME':period===1?'1ST HALF':period===2?'2ND HALF':'OT';
  l.details={status:halftime?'halftime':'inprogress',period,period_remaining_time:clock,home_points:score[0],away_points:score[1]};
  e.competitions[0].competitors.forEach((c,i)=>{c.score=String(score[i]);});
 }
 if(kalshiHalfBoundary){
  const [away,home]=kalshiHalfBoundary;
  p.pbp.periods[0].events=[{sequence:492,clock:'0:01',event_type:'turnover',away_points:away,home_points:home}];
  p.pbp.periods[1].events=[{sequence:513,clock:'19:46',event_type:'turnover',away_points:away,home_points:home}];
 }
 if(mismatch)l.details.home_points+=1;
 if(lag)l.details.status='inprogress';
 if(kalshiFinalPending)l.details.result_pending=true;
 if(foxFinalPending)f.header.eventStatus=1;
 if(emptyPbp)p.pbp.periods=[];
 const browser=await firefox.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({timezoneId:'America/Santo_Domingo'}),errors=[],openings=[],corrections=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',message=>{
  const prefix='[Kalshi] Apertura ';
  if(message.text().startsWith(prefix))openings.push(JSON.parse(message.text().slice(prefix.length)));
  const difference='[Kalshi] Diferencia guardada ';
  if(message.text().startsWith(difference))corrections.push(JSON.parse(message.text().slice(difference.length)));
 });
 const filters='<select id="'+(rv2?'rv2_categoria':'categoria')+'"><option>BASKETBALL</option><option>FOOTBALL</option></select><label for="league">LEAGUE</label><span '+(rv2?'id="rv2_ligaC"':'')+'><select id="league"><option>CBB</option><option>NBA</option></select></span><input id="'+(rv2?'rv2_fecha':'fecha')+'" name="fecha" value="2026-12-05"><button id="rv2_searchBtn">Search</button>';
 const names=rv2?['Villanova','Saint Josephs']:['691 Villanova','277 Saint Josephs'];if(reversed)names.reverse();
 const list='<table id="'+(rv2?'rv2_listContainer':'tablaEventos')+'"><tr '+(rv2?'id="rv2-row-100" class="rv2-event-row'+(identityDelayed?'':' rv2-selected')+'"':'tkt="100"')+'><td>100</td><td>'+names[0]+'</td><td>'+names[1]+'</td><td>05/12/2026</td></tr></table>';
 const inputs=['T1','T2'].flatMap(side=>['Q1','Q2','Q3','Q4','OT','TOT'].map(q=>'<input id="100'+side+q+'Basq" value="9">')).join('');
 const editor='<form id="form"><div id="'+(rv2?'rv2_editor':'resEditContainer')+'"><input type="hidden" name="evento[]" value="100"><input type="hidden" id="100-Edited" value="0"><table><tr><td>'+inputs+'<select id="100-Estado">'+['0','1','2','3','4'].map(v=>'<option value="'+v+'" '+(v===(alreadyFinal?'3':'0')?'selected':'')+'>'+v+'</option>').join('')+'</select></td></tr></table></div></form>';
 await page.setContent(filters+list+(editorDelayed?'':editor));
 if(saved)await page.evaluate(saved=>{
  for(const [field,value] of Object.entries(saved)){
   document.getElementById('100'+field+(field.startsWith('-')?'':'Basq')).value=String(value);
  }
 },saved);
 if(missing)await page.locator('[id="100T2Q4Basq"]').evaluate(e=>e.remove());
 await page.evaluate(({e,f,k,l,p,fox,rv2,holdInitial,polling,identityDelayed,foxRightSecondHalf,settlementEvents})=>{
  const realNow=Date.now;
  window.advanceClock=ms=>{Date.now=()=>realNow()+ms;};
  if(!polling)window.setInterval=()=>0;
  if(rv2){window._rv2_currentEvento=identityDelayed?'':'100';window.unsafeWindow=window;}
  window.setFoxRightSecondHalf=value=>{
   f.header.rightTeam.score=30+value;
   f.linescore.rows[1].columns[2].text=String(value);
   f.linescore.rows[1].columns[3].text=String(30+value);
  };
  if(foxRightSecondHalf!==null)window.setFoxRightSecondHalf(foxRightSecondHalf);
  window.requests=[];window.submitEvents=0;window.fieldEvents=[];window.hold=holdInitial;window.pending=[];
  document.addEventListener('submit',ev=>{ev.preventDefault();window.submitEvents++;});
  for(const type of ['input','change'])document.addEventListener(type,ev=>window.fieldEvents.push([ev.target.id,type]));
  window.GM_xmlhttpRequest=o=>{
   if(new URL(o.url).pathname==='/trade-api/v2/events'){
    queueMicrotask(()=>o.onload({status:200,responseText:JSON.stringify({events:settlementEvents}),finalUrl:o.url}));
    return;
   }
   window.requests.push(o.method);window.requestDetails??=[];window.requestDetails.push({url:o.url,nocache:o.nocache});const u=o.url;const data=u.includes('scoreboard?')?{events:[e]}:u.includes('/summary?')?{header:{id:e.id,league:{id:'41'},competitions:[{...e.competitions[0],id:e.id,date:e.date,status:e.status}]}}:u.includes('scores-segment')?fox:u.includes('/milestones?')?{milestones:[k]}:u.includes('/batch?')?{live_datas:[l]}:u.includes('/game_stats')?p:f;const deliver=()=>o.onload({status:200,responseText:JSON.stringify(data),finalUrl:u});if(window.hold)window.pending.push(deliver);else queueMicrotask(deliver);};
 },{e,f,k,l,p,fox,rv2,holdInitial,polling,identityDelayed,foxRightSecondHalf,settlementEvents});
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
 return {page,root,errors,values,update,ready,openEditor,openings,corrections};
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
test('Firefox fills H1 and clears future fields when FOX reports HALF',async t=>{
 const {values,update}=await setup(t,{phase:'H1',foxHalftimeStatus:'HALF'});await update();const v=await values();assert.equal(v['100-Estado'],'2');assert.equal(v['100T1TOTBasq'],'35');assert.equal(v['100T2Q2Basq'],'30');assert.equal(v['100T1Q4Basq'],'');assert.equal(v['100T2OTBasq'],'');
});
for(const opts of [{mismatch:true},{missing:true},{phase:'H1',alreadyFinal:true},{lag:true}])test('Firefox blocks writes: '+JSON.stringify(opts),async t=>{
 const {root,values,update}=await setup(t,opts);const before=await values();await update();assert.deepEqual(await values(),before);
 if(opts.mismatch){
  assert.equal(await root.locator('.rs-cbb-field-error').count(),0);
  assert.equal(await root.locator('.rs-cbb-result-notice.is-error').textContent(),'Fuentes no coinciden');
 }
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

test('Firefox checks only saved H1 after loading and preserves the fields on refresh',async t=>{
 const {page,root,values,update,corrections}=await setup(t,{saved:{
  '-Estado':2,T1Q2:34,T2Q2:30,T1Q4:90,T2Q4:91
 }});
 const before=await values();
 const calls=await page.evaluate(()=>window.requestDetails.length);
 await root.locator('[data-role="result-notice"]').filter({hasText:'Revisar H1 guardado'}).waitFor();
 assert.equal(calls,7);
 assert.equal(corrections[0].origen,'carga');
 assert.deepEqual(await page.evaluate(()=>window.fieldEvents),[]);
 await update();
 await root.locator('[data-role="result-notice"]').filter({hasText:'Revisar H1 guardado'}).waitFor();
 assert.deepEqual(await values(),before);
 assert.deepEqual(await page.locator('.rs-kalshi-saved-difference').evaluateAll(fields=>fields.map(field=>field.id)),['100T1Q2Basq']);
 assert.match(await page.locator('[id="100T1Q2Basq"]').getAttribute('title'),/Guardado: 34.*Verificado: 35/);
 assert.equal(await page.locator('[id="100T1Q2Basq"]').evaluate(field=>getComputedStyle(field).backgroundColor),'rgba(213, 40, 40, 0.24)');
 assert.equal(await page.evaluate(()=>window.requestDetails.length),calls+4);
 assert.equal(corrections.at(-1).origen,'botón');
 assert.deepEqual(corrections[0].revisados,['H1']);
 assert.deepEqual(corrections[0].diferencias,[{id:'100T1Q2Basq',half:'H1',team:'T1',saved:'34',verified:'35'}]);
 assert.equal(await page.evaluate(()=>window.submitEvents),0);
});

test('Firefox verifies saved H1 and fills the final when H1 agrees',async t=>{
 const {page,values,update}=await setup(t,{saved:{'-Estado':2,T1Q2:35,T2Q2:30}});
 await update();
 const after=await values();
 assert.equal(after['100-Estado'],'3');
 assert.equal(after['100T1Q4Basq'],'39');
 assert.equal(after['100T2Q4Basq'],'38');
 assert.equal(await page.locator('.rs-kalshi-saved-difference').count(),0);
});

test('Firefox final reviews H1 and H2 in Rover order and clears the marks only after a saved match',async t=>{
 const {page,root,values,update,corrections}=await setup(t,{rv2:true,reversed:true,saved:{
  '-Estado':3,T1Q1:0,T1Q2:30,T1Q3:0,T1Q4:37,T1OT:0,T1TOT:68,
  T2Q1:0,T2Q2:34,T2Q3:0,T2Q4:39,T2OT:0,T2TOT:74
 }});
 const before=await values();
 const changed=page.locator('.rs-kalshi-saved-difference');
 const badge=root.locator('[data-role="result-notice"]');
 await badge.filter({hasText:'Revisar H1 y H2 guardados'}).waitFor();
 assert.equal(corrections[0].origen,'carga');
 assert.deepEqual(await page.evaluate(()=>window.fieldEvents),[]);
 await page.locator('[id="100T1Q4Basq"]').evaluate(field=>field.title='Título original');
 await update();
 assert.deepEqual(await values(),before);
 await badge.filter({hasText:'Revisar H1 y H2 guardados'}).waitFor();
 assert.deepEqual(await changed.evaluateAll(fields=>fields.map(field=>field.id)),['100T1Q4Basq','100T2Q2Basq']);
 assert.deepEqual(corrections[0].revisados,['H1','H2']);
 assert.deepEqual(corrections[0].diferencias.map(({half,team,saved,verified})=>[half,team,saved,verified]),[
  ['H1','T2','34','35'],['H2','T1','37','38']
 ]);

 await page.evaluate(()=>{
  document.getElementById('100T1Q4Basq').value='38';
  document.getElementById('100T2Q2Basq').value='35';
  document.getElementById('100-Edited').value='1';
 });
 await update();
 assert.equal(await changed.count(),0);
 assert.equal(await page.locator('[id="100T1Q4Basq"]').getAttribute('title'),'Título original');
 await page.locator('[id="100-Edited"]').evaluate(field=>field.value='0');
 await update();
 assert.equal(await changed.count(),0);
 assert.equal(await page.locator('[id="100T1Q4Basq"]').getAttribute('title'),'Título original');
 assert.equal((await values())['100-Edited'],'0');
 await page.evaluate(()=>{document.getElementById('100T1Q4Basq').value='37';});
 await update();
 assert.equal(await changed.count(),1);
 await page.selectOption('#league','NBA');
 await root.waitFor({state:'detached'});
 assert.equal(await changed.count(),0);
});

for(const [options,notice] of [
 [{saved:{'-Estado':3,'-Edited':1}},'Cambios sin guardar'],
 [{saved:{'-Estado':3},mismatch:true},'Fuentes no coinciden']
])test('Firefox avoids new saved-score alerts without a clean form and agreed sources '+notice,async t=>{
 const {page,root,values,update}=await setup(t,options);
 const before=await values();
 assert.equal(await page.locator('.rs-kalshi-saved-difference').count(),0);
 await update();
 await root.locator('[data-role="result-notice"]').filter({hasText:notice}).waitFor();
 assert.deepEqual(await values(),before);
 assert.equal(await page.locator('.rs-kalshi-saved-difference').count(),0);
});

test('Firefox audits H1 separately and marks only the disputed team in H2 on load',async t=>{
 const {page,root,values,update}=await setup(t,{foxRightSecondHalf:37,saved:{
  '-Estado':3,T1Q2:35,T2Q2:30,T1Q4:39,T2Q4:37
 }});
 const before=await values();
 const badge=root.locator('[data-role="result-notice"]');
 const pending=page.locator('.rs-kalshi-saved-pending');
 await badge.filter({hasText:'H1 verificado · H2 pendiente'}).waitFor();
 assert.deepEqual(await pending.evaluateAll(fields=>fields.map(field=>field.id)),['100T2Q4Basq']);
 assert.match(await pending.getAttribute('title'),/Rover: 37[\s\S]*ESPN 38 · FOX 37 · Kalshi 38/);
 assert.equal(await pending.evaluate(field=>getComputedStyle(field).backgroundColor),'rgba(236, 169, 21, 0.25)');
 assert.equal(await page.locator('.rs-kalshi-saved-difference').count(),0);
 await update();
 await badge.filter({hasText:'H1 verificado · H2 pendiente'}).waitFor();
 assert.deepEqual(await values(),before);
 assert.deepEqual(await page.evaluate(()=>window.fieldEvents),[]);
});

test('Firefox changes red to amber, retains the last confirmation and clears the mark when Rover agrees',async t=>{
 const {page,root,values,update}=await setup(t,{saved:{
  '-Estado':3,T1Q1:0,T1Q2:35,T1Q3:0,T1Q4:39,T1OT:0,T1TOT:74,
  T2Q1:0,T2Q2:30,T2Q3:0,T2Q4:37,T2OT:0,T2TOT:68
 }});
 const before=await values();
 const badge=root.locator('[data-role="result-notice"]');
 const field=page.locator('[id="100T2Q4Basq"]');
 await badge.filter({hasText:'Revisar H2 guardado'}).waitFor();
 assert.equal(await root.locator('.rs-cbb-field-error').count(),0);
 assert.match(await badge.getAttribute('class'),/is-error/);
 assert.match(await field.getAttribute('class'),/rs-kalshi-saved-difference/);

 await page.evaluate(()=>window.setFoxRightSecondHalf(37));
 await update();
 await badge.filter({hasText:'H1 verificado · H2 pendiente'}).waitFor();
 assert.match(await field.getAttribute('class'),/rs-kalshi-saved-pending/);
 assert.equal(await page.locator('.rs-kalshi-saved-difference').count(),0);
 assert.match(await field.getAttribute('title'),/Última confirmación: 38 · .+ ET/);
 assert.deepEqual(await values(),before);

 await page.evaluate(()=>window.setFoxRightSecondHalf(38));
 await update();
 await badge.filter({hasText:'Revisar H2 guardado'}).waitFor();
 assert.equal(await page.locator('.rs-kalshi-saved-pending').count(),0);
 await field.evaluate(field=>field.value='38');
 await update();
 assert.equal(await page.locator('.rs-kalshi-saved-difference,.rs-kalshi-saved-pending').count(),0);
 assert.equal(await field.getAttribute('title'),null);
 assert.deepEqual(await page.evaluate(()=>window.fieldEvents),[]);
});

test('Firefox clears the old red mark when an edited score is rechecked against disagreeing feeds',async t=>{
 const {page,root,values,update}=await setup(t,{saved:{'-Estado':3,T1Q2:35,T2Q2:30,T1Q4:39,T2Q4:37}});
 const badge=root.locator('[data-role="result-notice"]');
 const field=page.locator('[id="100T2Q4Basq"]');
 await badge.filter({hasText:'Revisar H2 guardado'}).waitFor();
 assert.match(await field.getAttribute('title'),/Guardado: 37 · Verificado: 38/);
 await page.evaluate(()=>{
  document.getElementById('100T2Q4Basq').value='38';
  document.getElementById('100-Edited').value='1';
  window.setFoxRightSecondHalf(37);
 });
 const before=await values();
 await update();
 await badge.filter({hasText:'Fuentes no coinciden'}).waitFor();
 assert.equal(await page.locator('.rs-kalshi-saved-difference,.rs-kalshi-saved-pending').count(),0);
 assert.equal(await field.getAttribute('title'),null);
 assert.deepEqual(await values(),before);
});

test('Firefox clears a saved-score mark at unlink and retains prior confirmation for the next audit',async t=>{
 const {page,root,values,update}=await setup(t,{saved:{'-Estado':3,T1Q2:35,T2Q2:30,T1Q4:39,T2Q4:37}});
 const badge=root.locator('[data-role="result-notice"]');
 const field=page.locator('[id="100T2Q4Basq"]');
 await badge.filter({hasText:'Revisar H2 guardado'}).waitFor();
 assert.match(await field.getAttribute('title'),/Guardado: 37 · Verificado: 38/);
 const before=await values();
 await root.locator('[data-kalshi-action="unlink"]').click();
 await badge.filter({hasText:'AUTO desactivado'}).waitFor();
 assert.equal(await page.locator('.rs-kalshi-saved-difference,.rs-kalshi-saved-pending').count(),0);
 assert.equal(await field.getAttribute('title'),null);
 assert.deepEqual(await values(),before);
 await page.evaluate(()=>{window.setFoxRightSecondHalf(37);window.advanceClock(6_000);});
 await root.locator('[data-kalshi-action="auto"]').click();
 await update();
 await badge.filter({hasText:'H1 verificado · H2 pendiente'}).waitFor();
 assert.match(await field.getAttribute('title'),/Última confirmación: 38 · .+ ET/);
 assert.deepEqual(await values(),before);
});

for(const [period,clock,score,expected,reversed,halftime,omitEspnClock] of [
 [1,'11:12',[9,18],'H1 9-18 11:12'],
 [1,'0:00',[35,30],'H1 35-30 35-30 Halftime',false,true],
 [2,'8:37',[42,55],'H1 35-30 | 42-55 8:37'],
 [3,'3:46',[72,72],'H1 35-30 | OT 72-72 3:46',false,false,true],
 [4,'2:18',[81,82],'H1 30-35 | OT2 82-81 2:18',true]
])test('Firefox live scoreboard shows '+expected,async t=>{
 const {page,root,errors,values}=await setup(t,{
  rv2:reversed,reversed,phase:halftime?'H1':'FINAL',livePhase:{period,clock,score},omitEspnClock
 });
 const badge=root.locator('[data-role="result-notice"]');
 assert.equal(await badge.textContent(),expected);
 assert.equal(await badge.locator('strong.rs-cbb-live-total').textContent(),(reversed?[...score].reverse():score).join('-'));
 assert.equal(await badge.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(255, 243, 215)');
 if(period===1&&!halftime){
  await page.setViewportSize({width:480,height:600});
  await page.addStyleTag({content:'html { font-size: 10px; }'});
  const sizes=await badge.evaluate(node=>Array.from(node.children,part=>getComputedStyle(part).fontSize));
  assert.deepEqual(sizes,['13px','16px','13px']);
  const positions=await badge.evaluate(node=>Array.from(node.children,part=>{
   const box=part.getBoundingClientRect();
   return {x:box.x,centerY:box.y+box.height/2};
  }));
  assert.equal(positions.length,3);
  assert.ok(positions.every(({centerY})=>Math.abs(centerY-positions[0].centerY)<1));
  assert.ok(positions[0].x<positions[1].x&&positions[1].x<positions[2].x);
 }
 assert.match(await badge.getAttribute('title'),omitEspnClock?/^Kalshi /:/^ESPN /);
 assert.equal((await values())['100-Edited'],'0');
 assert.deepEqual(await page.evaluate(()=>window.fieldEvents),[]);
 assert.deepEqual(errors,[]);
});

for(const mismatchH1 of [false,true])test('Firefox reconstructed H1 '+(mismatchH1?'blocks a conflicting score':'corroborates ESPN and FOX'),async t=>{
 const {page,root,values,update}=await setup(t,{
  livePhase:{period:2,clock:'8:37',score:[50,45]},
  kalshiHalfBoundary:[mismatchH1?31:30,35]
 });
 const badge=root.locator('[data-role="result-notice"]');
 assert.match(await badge.getAttribute('title'),mismatchH1?/Kalshi: H1 35-31/:/H1: TRIPLE_MATCH/);
 const before=await values();
 assert.equal(before['100-Edited'],'0');
 await update();
 const after=await values();
 if(mismatchH1){
  assert.equal(await badge.textContent(),'Fuentes no coinciden');
  assert.deepEqual(after,before);
  assert.deepEqual(await page.evaluate(()=>window.fieldEvents),[]);
 }else{
  assert.equal(after['100-Estado'],'2');
  assert.equal(after['100T1Q2Basq'],'35');
  assert.equal(after['100T2Q2Basq'],'30');
  assert.equal(after['100T1Q4Basq'],'');
 }
 assert.equal(await page.evaluate(()=>window.submitEvents),0);
});

for(const mismatch of [false,true])test('Firefox halftime snapshot '+(mismatch?'blocks an internal Kalshi conflict':'supplies the H1 without plays'),async t=>{
 const {root,values,update}=await setup(t,{phase:'H1',emptyPbp:!mismatch,mismatch});
 const badge=root.locator('[data-role="result-notice"]');
 const before=await values();
 if(mismatch)assert.equal(await badge.textContent(),'Kalshi no coincide en H1');
 else assert.match(await badge.getAttribute('title'),/H1: TRIPLE_MATCH/);
 await update();
 const after=await values();
 if(mismatch)assert.deepEqual(after,before);
 else{
  assert.equal(after['100-Estado'],'2');
  assert.equal(after['100T1Q2Basq'],'35');
  assert.equal(after['100T2Q2Basq'],'30');
 }
});

for(const foxFinalPending of [false,true])test('Firefox logs the saved H1 and the final separately when '+(foxFinalPending?'FOX and Kalshi are pending':'only Kalshi is pending'),async t=>{
 const saved={'-Estado':2,T1Q2:35,T2Q2:30};
 const contract=(series,status)=>({
  event_ticker:series+'-26DEC05JOESVILL',
  markets:[{event_ticker:series+'-26DEC05JOESVILL',ticker:series+'-26DEC05JOESVILL-VILL',status}]
 });
 const settlementEvents=[contract('KXNCAAMB1H','finalized'),contract('KXNCAAMBGAME','closed')];
 const {page,root,values,update}=await setup(t,{saved,kalshiFinalPending:!foxFinalPending,foxFinalPending,lag:foxFinalPending,settlementEvents});
 const badge=root.locator('[data-role="result-notice"]');
 assert.equal(await badge.textContent(),foxFinalPending?'H1 pendiente':'H1 35-30 | Final pendiente');
 assert.match(await badge.getAttribute('title'),/Kalshi: H1 35-30/);
 await page.evaluate(()=>{
  window.verificationTables=[];
  const nativeTable=console.table.bind(console);
  console.table=rows=>{
   window.verificationTables.push(structuredClone(rows));
   nativeTable(rows);
  };
 });
 const before=await values();
 await update();
 assert.match(await badge.getAttribute('title'),/Bloqueo: WAITING_FINAL/);
 await page.waitForFunction(()=>window.verificationTables.length>0);
 const tables=await page.evaluate(()=>window.verificationTables);
 const historyRows=tables.at(-1).filter(row=>row.Fuente==='Kalshi · H1 histórico');
 for(const row of historyRows){assert.equal(row.H1,'35-30');assert.match(row.Detalle,/No es liquidación ni fuente fresca/);}
 assert.deepEqual(tables.at(-1).filter(row=>row.Fuente!=='Kalshi · H1 histórico'),[
  {Fuente:'ESPN',Estado:'Final confirmado',H1:'35-30',H2:'39-38',OT:'0-0',Final:'74-68',Detalle:'API: STATUS_FINAL'},
  foxFinalPending
   ?{Fuente:'FOX',Estado:'Final pendiente',H1:'—',H2:'—',OT:'—',Final:'—',Detalle:'API: FINAL'}
   :{Fuente:'FOX',Estado:'Final confirmado',H1:'35-30',H2:'39-38',OT:'0-0',Final:'74-68',Detalle:'API: FINAL'},
  {Fuente:'Kalshi',Estado:foxFinalPending?'En vivo':'Final pendiente',H1:'35-30',H2:'—',OT:'—',Final:'—',Detalle:'API: '+(foxFinalPending?'inprogress':'closed')},
  {Fuente:'Kalshi · Liquidación H1',Estado:'Liquidado',Detalle:'1 de 1 contratos liquidados.'},
  {Fuente:'Kalshi · Liquidación H2',Estado:'Sin contratos encontrados',Detalle:'La API no devolvió contratos para este periodo.'},
  {Fuente:'Kalshi · Liquidación Final',Estado:'Liquidación pendiente',Detalle:'Estados de los contratos · closed'},
  foxFinalPending
   ?{Fuente:'Rover',Estado:'H1 guardado pendiente',H1:'35-30',Detalle:'Falta confirmar el H1 en FOX.'}
   :{Fuente:'Rover',Estado:'H1 guardado verificado',H1:'35-30',Detalle:'Coincide con el marcador guardado en Rover.'},
  {Fuente:'Rover',Estado:'Final pendiente',Detalle:'Falta confirmar el marcador final en '+(foxFinalPending?'FOX, Kalshi':'Kalshi')+'.'}
 ]);
 assert.deepEqual(await values(),before);
 assert.deepEqual(await page.evaluate(()=>window.fieldEvents),[]);
});
