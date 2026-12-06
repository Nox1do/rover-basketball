import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { firefox } from 'playwright';

test('bundled foundation starts offline in Firefox without page mutation', async () => {
  const source=await readFile(new URL('../dist/Kalshi.user.js',import.meta.url),'utf8');
  const master=JSON.parse(await readFile(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'));
  const browser=await firefox.launch({headless:true});
  try {
    const context=await browser.newContext({offline:true});
    const page=await context.newPage();
    await page.setContent('<main id="fixture">CBB</main>');
    const before=await page.content();
    const errors=[];
    const requests=[];
    const messages=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>requests.push(r.url()));
    page.on('console',m=>messages.push(m.text()));
    await page.addScriptTag({content:source});
    assert.equal(errors.length,0);
    assert.equal(requests.length,0);
    assert.ok(messages.some(m=>m.includes('Team crosswalk ready: '+Object.keys(master.teams).length)));
    assert.equal(await page.locator('main').textContent(),'CBB');
    // Playwright injects a script element; only that element may differ.
    await page.locator('script').evaluateAll(elements=>elements.forEach(e=>e.remove()));
    assert.equal(await page.content(),before);
  } finally { await browser.close(); }
});


test('original compact bar, selected event, manual guard and no score mutation in Firefox',async()=>{
 const source=await readFile(new URL('../dist/Kalshi.user.js',import.meta.url),'utf8');
 const master=JSON.parse(await readFile(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'));
 const a=master.teams['691'],h=master.teams['277'],id='401929280',fid='270567',kid='bc7ac172-8b8f-5586-a9ad-4bdbca6b8abb',time='2026-12-06T00:30:00Z';
 const e={id,date:time,status:{period:2,type:{name:'STATUS_FINAL',state:'post',completed:true}},competitions:[{competitors:[{homeAway:'away',team:{id:a.espn_id},score:'74',linescores:[{period:1,value:35},{period:2,value:39}]},{homeAway:'home',team:{id:h.espn_id},score:'68',linescores:[{period:1,value:30},{period:2,value:38}]}]}]};
 const f={header:{id:fid,eventStatus:3,statusLine:'FINAL',leftTeam:{uri:'basketball/cbk/teams/'+a.fox_id,name:'VILL',score:74},rightTeam:{uri:'basketball/cbk/teams/'+h.fox_id,name:'JOES',score:68}},linescore:{headers:[{columns:[{index:0},{index:1,text:'1'},{index:2,text:'2'},{index:3,text:'T'}]}],rows:[{columns:['VILL','35','39','74'].map((text,index)=>({index,text}))},{columns:['JOES','30','38','68'].map((text,index)=>({index,text}))}]}};
 const k={id:kid,type:'basketball_game',start_date:time,details:{league:'NCAAMB',main_game_event_ticker:'KXNCAAMBGAME-26DEC05JOESVILL',away_team_id:h.kalshi_id,home_team_id:a.kalshi_id}};
 const l={type:'basketball_game',milestone_id:kid,details:{status:'closed',period:2,away_points:68,home_points:74,period_remaining_time:'0:00'}};
 const p={pbp:{periods:[{period_number:1,period_type:'half',events:[{sequence:1,clock:'0:00',away_points:30,home_points:35}]},{period_number:2,period_type:'half',events:[{sequence:2,clock:'0:00',away_points:68,home_points:74}]}]}};
 const fox={sectionList:[{id:'20261205',events:[{league:'MCBB',eventTime:time,entityLink:{layout:{tokens:{id:fid,eventUri:'basketball/cbk/events/'+fid,awayUri:'basketball/cbk/teams/'+a.fox_id,homeUri:'basketball/cbk/teams/'+h.fox_id}}}}]}]};
 const browser=await firefox.launch({headless:true});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<select id="categoria"><option>BASKETBALL</option><option>FOOTBALL</option></select><label for="league">LEAGUE</label><select id="league"><option>CBB</option><option>NBA</option></select><input id="fecha" name="fecha" value="2026-12-05"><table id="tablaEventos"><tr tkt="100"><td>100</td><td>691 Villanova</td><td>277 Saint Josephs</td><td>05/12/2026</td></tr></table><div id="resEditContainer"><input name="evento[]" value="100"><table><tr><td><input id="100-Estado" value="0"><input id="score" value="17"></td></tr></table></div>');
  await page.evaluate(({e,f,k,l,p,fox})=>{
   window.GM_xmlhttpRequest=o=>{const u=o.url;const data=u.includes('scoreboard?')?{events:[e]}:u.includes('/summary?')?{header:{id:e.id,league:{id:'41'},competitions:[{...e.competitions[0],id:e.id,date:e.date,status:e.status}]}}:u.includes('scores-segment')?fox:u.includes('/milestones?')?{milestones:[k]}:u.includes('/batch?')?{live_datas:[l]}:u.includes('/game_stats')?p:f;queueMicrotask(()=>o.onload({status:200,responseText:JSON.stringify(data),finalUrl:u}));};
  },{e,f,k,l,p,fox});
  await page.addScriptTag({content:source});
  const root=page.locator('#rs-kalshi-cbb-ui');
  await root.locator('.rs-cbb-result-notice').filter({hasText:'Final 74-68'}).waitFor();
  assert.equal(await root.locator('.rs-cbb-refresh').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(150, 117, 206)');
  assert.equal(await root.locator('.rs-cbb-refresh').evaluate(e=>Math.round(e.getBoundingClientRect().width)),36);
  assert.equal(await page.locator('#score').inputValue(),'17');
  await root.locator('.rs-cbb-edit').click();
  await root.locator('[data-role="manual-id"]').fill('999');
  await root.locator('[data-kalshi-action="manual-id-save"]').click();
  assert.match(await root.locator('[data-role="manual-preview"]').textContent(),/no verificado/);
  await root.locator('[data-kalshi-action="manual-save"]').click();
  await root.locator('.rs-cbb-label-mode').filter({hasText:'MANUAL'}).waitFor();
  await root.locator('.rs-cbb-unlink').click();
  await root.locator('.rs-cbb-auto-btn').waitFor();
  await root.locator('.rs-cbb-auto-btn').click();
  await root.locator('.rs-cbb-result-notice').filter({hasText:'Final 74-68'}).waitFor();
  await page.selectOption('#league','NBA');
  await root.waitFor({state:'detached'});
  assert.equal(await page.locator('#score').inputValue(),'17');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
