import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compactCrosswalk } from '../scripts/compact-map.mjs';
import { createTeamResolver } from '../src/team-resolver.js';
import { easternDate, normalizeEvents, matchDailyEvents, loadDailyEvents } from '../src/daily-events.js';
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const resolver=createTeamResolver(compactCrosswalk(read('../data/cbb-team-crosswalk.json')));
const fixture=read('./fixtures/events-2026-12-05.json');
test('real 113-event fixture',()=>{
  const r=matchDailyEvents(resolver,fixture.events,fixture.day);
  assert.deepEqual(r.counts,fixture.counts);
  assert.equal(r.events.filter(x=>x.kalshiOrder.awayIndex===1).length,2);
  assert.ok(r.events.every(x=>x.status==='MATCHED'));
});
test('Eastern date boundary and DST',()=>{
  assert.equal(easternDate('2026-12-06T04:30:00Z'),'2026-12-05');
  assert.equal(easternDate('2026-12-06T05:00:00Z'),'2026-12-06');
  assert.equal(easternDate('2026-07-06T03:59:00Z'),'2026-07-05');
  assert.equal(easternDate('2026-07-06T04:00:00Z'),'2026-07-06');
  assert.equal(easternDate('2026-12-06T04:30:00'),null);
});
test('unknown, repeated and out-of-tolerance pair fail closed',()=>{
  const original=structuredClone(fixture.events),k=original.kalshi[0];
  const run=data=>matchDailyEvents(resolver,data,fixture.day).events.find(x=>x.kalshi.id===k.id);
  const bad=structuredClone(original);bad.kalshi[0].away='unknown';assert.equal(run(bad).status,'UNKNOWN_TEAM');
  const dup=structuredClone(original);dup.kalshi.push({...k,id:'duplicate'});assert.equal(run(dup).status,'AMBIGUOUS');
  const time=structuredClone(original);time.kalshi[0].time=new Date(Date.parse(k.time)+90*60000).toISOString();assert.equal(run(time).status,'TIME_MISMATCH');
  assert.equal(run({...original,fox:[]}).status,'MISSING_PROVIDER');
});
test('FOX team URIs and Kalshi UUID normalization',()=>{
  const k=fixture.events.kalshi[0],f=fixture.events.fox[0];
  const fp={sectionList:[{id:fixture.day.replaceAll('-',''),events:[{league:'MCBB',eventTime:f.time,entityLink:{layout:{tokens:{id:f.id,eventUri:'basketball/cbk/events/'+f.id,awayUri:'basketball/cbk/teams/'+f.away,homeUri:'basketball/cbk/teams/'+f.home}}}}]}]};
  assert.deepEqual(normalizeEvents('fox',fp,fixture.day),[f]);
  const kp={milestones:[{id:k.id,type:'basketball_game',start_date:k.time,details:{league:'NCAAMB',main_game_event_ticker:k.ticker,away_team_id:k.away,home_team_id:k.home}}]};
  assert.deepEqual(normalizeEvents('kalshi',kp,fixture.day),[k]);
});
test('pagination follows cursor and stops after target date',async()=>{
  const urls=[];
  const result=await loadDailyEvents(resolver,fixture.day,{foxApiKey:'test',getJson:async url=>{
    urls.push(url);
    if(url.includes('espn.com'))return {events:[]};
    if(url.includes('foxsports.com'))return {sectionList:[]};
    if(!url.includes('&cursor='))return {milestones:[],cursor:'next'};
    return {milestones:[{start_date:'2026-12-06T05:00:00Z'}],cursor:'unused'};
  }});
  assert.equal(result.counts.matched,0);assert.equal(urls.length,4);
  assert.ok(urls.some(x=>x.includes('&cursor=next')));
});
